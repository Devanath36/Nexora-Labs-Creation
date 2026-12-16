import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {Router, type Response} from 'express';
import type {AuthenticatedAdminRequest} from './auth.ts';
import type {AuthenticatedClientRequest} from './clientAuth.ts';
import {getDb, resolveWritableDataDir} from './db.ts';
import {sendProjectNotificationEmail} from './emailService.ts';
import {createNotification} from './notificationsHelper.ts';

const UPLOAD_ROOT_DIR = path.resolve(resolveWritableDataDir(), 'uploads');
const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024; // 4 MB decoded binary max

const ALLOWED_ATTACHMENT_TYPES = new Map<string, string[]>([
  ['application/pdf', ['pdf']],
  ['image/png', ['png']],
  ['image/jpeg', ['jpg', 'jpeg']],
  ['image/webp', ['webp']],
  ['text/plain', ['txt', 'md']],
  ['text/csv', ['csv']],
  ['application/zip', ['zip']],
  ['application/x-zip-compressed', ['zip']],
]);

interface AttachmentPayload {
  fileName?: unknown;
  mimeType?: unknown;
  dataBase64?: unknown;
}

interface AttachmentRow {
  id: string;
  message_id: string;
  project_id: string | null;
  enquiry_id: string | null;
  client_id: string;
  original_name: string;
  stored_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
}

function sanitizeLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeMultiline(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export type MessageAttachmentInput = AttachmentPayload;

function validateAndPersistAttachment(params: {
  raw: AttachmentPayload | undefined;
  messageId: string;
  projectId?: string | null;
  enquiryId?: string | null;
  clientId: string;
}): {
  error?: string;
  attachment?: {
    id: string;
    originalName: string;
    storedName: string;
    mimeType: string;
    sizeBytes: number;
  };
} {
  if (!params.raw) return {};

  const originalName = sanitizeLine(params.raw.fileName, 160).replace(
    /[/\\<>:"|?*]/g,
    '_'
  );
  const mimeType = sanitizeLine(params.raw.mimeType, 100).toLowerCase();
  const rawBase64 =
    typeof params.raw.dataBase64 === 'string' ? params.raw.dataBase64.trim() : '';

  if (!originalName || !mimeType || !rawBase64) {
    return {error: 'Attachment requires file name, MIME type, and file data.'};
  }

  const allowedExts = ALLOWED_ATTACHMENT_TYPES.get(mimeType);
  if (!allowedExts) {
    return {
      error:
        'Unsupported attachment format. Allowed: PDF, PNG, JPG, WEBP, TXT, CSV, ZIP.',
    };
  }

  const ext = path.extname(originalName).replace(/^\./, '').toLowerCase();
  if (!allowedExts.includes(ext)) {
    return {
      error: `File extension (.${ext || 'unknown'}) does not match MIME type ${mimeType}.`,
    };
  }

  // Strip optional data URI prefix if supplied
  const stripped = rawBase64.replace(/^data:[^;]+;base64,/i, '');
  const buffer = Buffer.from(stripped, 'base64');

  if (!buffer.length) {
    return {error: 'Uploaded attachment is empty.'};
  }
  if (buffer.length > MAX_ATTACHMENT_BYTES) {
    return {error: 'Attachment exceeds the 4 MB maximum file size limit.'};
  }

  if (
    (mimeType === 'application/pdf' || ext === 'pdf') &&
    buffer.subarray(0, 5).toString('ascii') !== '%PDF-'
  ) {
    return {
      error:
        'Invalid PDF attachment. File header failed %PDF- signature verification.',
    };
  }

  fs.mkdirSync(UPLOAD_ROOT_DIR, {recursive: true});
  const storedName = `${crypto.randomUUID()}.${ext}`;
  const targetPath = path.resolve(UPLOAD_ROOT_DIR, storedName);

  if (!targetPath.startsWith(UPLOAD_ROOT_DIR + path.sep)) {
    return {error: 'Invalid attachment destination path.'};
  }

  fs.writeFileSync(targetPath, buffer);

  return {
    attachment: {
      id: `att_${crypto.randomUUID()}`,
      originalName,
      storedName,
      mimeType,
      sizeBytes: buffer.length,
    },
  };
}

function attachFilesToMessages(
  messages: Array<Record<string, unknown>>,
  downloadPrefix: string
) {
  if (messages.length === 0) return [];
  const db = getDb();
  const messageIds = messages.map((m) => String(m.id));
  const placeholders = messageIds.map(() => '?').join(',');
  const attRows = db
    .prepare(
      `SELECT id, message_id, original_name, mime_type, size_bytes, created_at
       FROM message_attachments
       WHERE message_id IN (${placeholders})
       ORDER BY created_at ASC`
    )
    .all(...messageIds) as Array<{
    id: string;
    message_id: string;
    original_name: string;
    mime_type: string;
    size_bytes: number;
    created_at: string;
  }>;

  const byMsg = new Map<
    string,
    Array<{
      id: string;
      originalName: string;
      mimeType: string;
      sizeBytes: number;
      downloadUrl: string;
      createdAt: string;
    }>
  >();

  for (const row of attRows) {
    const list = byMsg.get(row.message_id) ?? [];
    list.push({
      id: row.id,
      originalName: row.original_name,
      mimeType: row.mime_type,
      sizeBytes: row.size_bytes,
      downloadUrl: `${downloadPrefix}/${encodeURIComponent(row.id)}`,
      createdAt: row.created_at,
    });
    byMsg.set(row.message_id, list);
  }

  return messages.map((m) => ({
    ...m,
    attachments: byMsg.get(String(m.id)) ?? [],
  }));
}

function ensureConversationForProject(projectId: string): {
  id: string;
  project_id: string;
  client_id: string;
  subject: string;
} | null {
  const db = getDb();
  const existing = db
    .prepare(
      'SELECT id, project_id, client_id, subject FROM conversations WHERE project_id = ?'
    )
    .get(projectId) as
    | {id: string; project_id: string; client_id: string; subject: string}
    | undefined;
  if (existing) return existing;

  const project = db
    .prepare('SELECT id, project_ref, title, client_id FROM projects WHERE id = ?')
    .get(projectId) as
    | {id: string; project_ref: string; title: string; client_id: string | null}
    | undefined;
  if (!project || !project.client_id) return null;

  const nowIso = new Date().toISOString();
  const id = `cnv_${crypto.randomUUID()}`;
  const subject = `${project.project_ref} — ${project.title}`;
  db.prepare(
    `INSERT INTO conversations (id, conversation_type, project_id, enquiry_id, client_id, subject, last_message_at, created_at, updated_at)
     VALUES (?, 'project', ?, NULL, ?, ?, NULL, ?, ?)`
  ).run(id, project.id, project.client_id, subject, nowIso, nowIso);

  return {id, project_id: project.id, client_id: project.client_id, subject};
}

export function ensureConversationForEnquiry(enquiryId: string): {
  id: string;
  enquiry_id: string;
  client_id: string;
  subject: string;
} | null {
  const db = getDb();
  const existing = db
    .prepare(
      'SELECT id, enquiry_id, client_id, subject FROM conversations WHERE enquiry_id = ?'
    )
    .get(enquiryId) as
    | {id: string; enquiry_id: string; client_id: string; subject: string}
    | undefined;
  if (existing) return existing;

  const enquiry = db
    .prepare(
      `SELECT id, reference_id, client_id, full_name, email, phone, company_or_organization, project_name, service_interest
       FROM enquiries WHERE id = ?`
    )
    .get(enquiryId) as
    | {
        id: string;
        reference_id: string;
        client_id: string | null;
        full_name: string;
        email: string;
        phone: string | null;
        company_or_organization: string | null;
        project_name: string | null;
        service_interest: string;
      }
    | undefined;
  if (!enquiry) return null;

  let clientId = enquiry.client_id;
  const nowIso = new Date().toISOString();
  if (!clientId) {
    const normalizedEmail = enquiry.email.trim().toLowerCase();
    const matchedClient = db
      .prepare('SELECT id FROM clients WHERE email = ?')
      .get(normalizedEmail) as {id: string} | undefined;
    if (matchedClient) {
      clientId = matchedClient.id;
    } else {
      clientId = `cli_${crypto.randomUUID()}`;
      db.prepare(
        `INSERT INTO clients (id, full_name, email, phone, company, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`
      ).run(
        clientId,
        enquiry.full_name,
        normalizedEmail,
        enquiry.phone || null,
        enquiry.company_or_organization || null,
        nowIso,
        nowIso
      );
    }
    db.prepare(
      'UPDATE enquiries SET client_id = ?, updated_at = ? WHERE id = ?'
    ).run(clientId, nowIso, enquiry.id);
  }

  const id = `cnv_${crypto.randomUUID()}`;
  const label = enquiry.project_name || enquiry.service_interest;
  const subject = `${enquiry.reference_id} — ${label}`;
  db.prepare(
    `INSERT INTO conversations (id, conversation_type, project_id, enquiry_id, client_id, subject, last_message_at, created_at, updated_at)
     VALUES (?, 'enquiry', NULL, ?, ?, ?, NULL, ?, ?)`
  ).run(id, enquiry.id, clientId, subject, nowIso, nowIso);

  return {id, enquiry_id: enquiry.id, client_id: clientId, subject};
}

export function getEnquiryThreadMessages(params: {
  enquiryId: string;
  viewer: 'admin' | 'client';
  downloadPrefix: string;
  markAsRead?: boolean;
}) {
  const db = getDb();
  if (params.markAsRead !== false) {
    if (params.viewer === 'admin') {
      db.prepare(
        `UPDATE messages
         SET read_by_admin = 1, is_read = 1
         WHERE enquiry_id = ? AND sender_type = 'client' AND read_by_admin = 0`
      ).run(params.enquiryId);
    } else {
      db.prepare(
        `UPDATE messages
         SET read_by_client = 1
         WHERE enquiry_id = ? AND sender_type = 'admin' AND read_by_client = 0`
      ).run(params.enquiryId);
    }
  }

  const selectCols =
    params.viewer === 'admin'
      ? `id, conversation_id, client_id, enquiry_id, sender_type, sender_label,
         body, read_by_admin, read_by_client, created_at`
      : `id, sender_type, sender_label, body, read_by_admin, read_by_client, created_at`;

  const rows = db
    .prepare(
      `SELECT ${selectCols}
       FROM messages
       WHERE enquiry_id = ?
       ORDER BY created_at ASC`
    )
    .all(params.enquiryId) as Array<Record<string, unknown>>;

  return attachFilesToMessages(rows, params.downloadPrefix);
}

export function createEnquiryReplyMessage(params: {
  enquiryId: string;
  senderType: 'admin' | 'client';
  senderAccountId: string | null;
  senderLabel: string;
  bodyText: unknown;
  attachment?: AttachmentPayload;
  downloadPrefix: string;
  portalOrigin?: string;
}): {
  error?: string;
  statusCode?: number;
  message?: Record<string, unknown>;
} {
  const db = getDb();
  const enquiry = db
    .prepare(
      `SELECT id, reference_id, client_id, full_name, email, project_name, service_interest
       FROM enquiries WHERE id = ?`
    )
    .get(params.enquiryId) as
    | {
        id: string;
        reference_id: string;
        client_id: string | null;
        full_name: string;
        email: string;
        project_name: string | null;
        service_interest: string;
      }
    | undefined;

  if (!enquiry) {
    return {error: 'Enquiry not found.', statusCode: 404};
  }

  const messageBody = sanitizeMultiline(params.bodyText, 4000);
  if (!messageBody && !params.attachment) {
    return {
      error: 'Message text or attachment is required.',
      statusCode: 400,
    };
  }

  const conversation = ensureConversationForEnquiry(enquiry.id);
  if (!conversation) {
    return {
      error: 'Unable to initialize enquiry conversation.',
      statusCode: 500,
    };
  }

  const clientId = conversation.client_id;
  const messageId = `msg_${crypto.randomUUID()}`;
  const attResult = validateAndPersistAttachment({
    raw: params.attachment,
    messageId,
    projectId: null,
    enquiryId: enquiry.id,
    clientId,
  });

  if (attResult.error) {
    return {error: attResult.error, statusCode: 400};
  }

  const nowIso = new Date().toISOString();
  const finalText =
    messageBody || `Shared attachment: ${attResult.attachment?.originalName}`;
  const readByAdmin = params.senderType === 'admin' ? 1 : 0;
  const readByClient = params.senderType === 'client' ? 1 : 0;

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `INSERT INTO messages
         (id, conversation_id, client_id, project_id, enquiry_id, sender_type, sender_account_id, sender_label, body, is_read, read_by_admin, read_by_client, created_at)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
    ).run(
      messageId,
      conversation.id,
      clientId,
      enquiry.id,
      params.senderType,
      params.senderAccountId,
      params.senderLabel,
      finalText,
      readByAdmin,
      readByClient,
      nowIso
    );

    if (attResult.attachment) {
      db.prepare(
        `INSERT INTO message_attachments
           (id, message_id, project_id, enquiry_id, client_id, original_name, stored_name, mime_type, size_bytes, created_at)
         VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        attResult.attachment.id,
        messageId,
        enquiry.id,
        clientId,
        attResult.attachment.originalName,
        attResult.attachment.storedName,
        attResult.attachment.mimeType,
        attResult.attachment.sizeBytes,
        nowIso
      );
    }

    db.prepare(
      'UPDATE conversations SET last_message_at = ?, updated_at = ? WHERE id = ?'
    ).run(nowIso, nowIso, conversation.id);

    db.prepare('UPDATE enquiries SET updated_at = ? WHERE id = ?').run(
      nowIso,
      enquiry.id
    );

    if (params.senderType === 'admin') {
      createNotification({
        recipientType: 'client',
        clientId,
        type: 'admin_enquiry_reply',
        title: `Studio Reply on Enquiry (${enquiry.reference_id})`,
        message: `${params.senderLabel}: "${finalText.slice(0, 110)}"`,
        entityType: 'enquiry_message',
        entityId: enquiry.reference_id,
        createdAt: nowIso,
      });
    } else {
      createNotification({
        recipientType: 'admin',
        type: 'client_enquiry_reply',
        title: `Client Reply (${enquiry.reference_id})`,
        message: `${params.senderLabel}: "${finalText.slice(0, 110)}"`,
        entityType: 'enquiry',
        entityId: enquiry.id,
        createdAt: nowIso,
      });
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  if (params.senderType === 'admin') {
    const portalUrl = params.portalOrigin
      ? `${params.portalOrigin.replace(/\/+$/, '')}/track-enquiry/${encodeURIComponent(enquiry.reference_id)}`
      : undefined;
    void sendProjectNotificationEmail({
      recipientEmail: enquiry.email,
      recipientName: enquiry.full_name,
      subject: `Studio Reply on Enquiry ${enquiry.reference_id} – Nexora Labs Creation`,
      heading: `New Reply on ${enquiry.project_name || enquiry.service_interest}`,
      bodyText: `${params.senderLabel} replied to your enquiry (${enquiry.reference_id}):\n\n"${finalText.slice(0, 320)}"`,
      portalUrl,
    });
  }

  const selectCols =
    params.senderType === 'admin'
      ? `id, conversation_id, client_id, enquiry_id, sender_type, sender_label,
         body, read_by_admin, read_by_client, created_at`
      : `id, sender_type, sender_label, body, read_by_admin, read_by_client, created_at`;

  const createdMsg = db
    .prepare(`SELECT ${selectCols} FROM messages WHERE id = ?`)
    .get(messageId) as Record<string, unknown>;

  return {
    message: attachFilesToMessages([createdMsg], params.downloadPrefix)[0],
  };
}

function sendAttachmentFile(res: Response, row: AttachmentRow): void {
  const safePath = path.resolve(UPLOAD_ROOT_DIR, row.stored_name);
  if (
    !safePath.startsWith(UPLOAD_ROOT_DIR + path.sep) ||
    !fs.existsSync(safePath)
  ) {
    res.status(404).json({error: 'Attachment file is no longer available.'});
    return;
  }

  const safeDownloadName = row.original_name.replace(/["\r\n]/g, '_');
  res.setHeader('Content-Type', row.mime_type);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${safeDownloadName}"`
  );
  res.sendFile(safePath);
}

export function ensureConversationForQuotation(quotationId: string): {
  id: string;
  quotation_id: string;
  enquiry_id: string | null;
  client_id: string;
  subject: string;
} | null {
  const db = getDb();
  const existing = db
    .prepare(
      'SELECT id, quotation_id, enquiry_id, client_id, subject FROM conversations WHERE quotation_id = ?'
    )
    .get(quotationId) as
    | {
        id: string;
        quotation_id: string;
        enquiry_id: string | null;
        client_id: string;
        subject: string;
      }
    | undefined;
  if (existing) return existing;

  const quotation = db
    .prepare(
      `SELECT id, quote_number, title, client_id, client_name, client_email, client_phone, client_company, enquiry_id
       FROM quotations WHERE id = ?`
    )
    .get(quotationId) as
    | {
        id: string;
        quote_number: string;
        title: string;
        client_id: string | null;
        client_name: string;
        client_email: string;
        client_phone: string | null;
        client_company: string | null;
        enquiry_id: string | null;
      }
    | undefined;
  if (!quotation) return null;

  let clientId = quotation.client_id;
  const nowIso = new Date().toISOString();
  if (!clientId) {
    const normalizedEmail = quotation.client_email.trim().toLowerCase();
    const matched = db
      .prepare('SELECT id FROM clients WHERE email = ?')
      .get(normalizedEmail) as {id: string} | undefined;
    if (matched) {
      clientId = matched.id;
    } else {
      clientId = `cli_${crypto.randomUUID()}`;
      db.prepare(
        `INSERT INTO clients (id, full_name, email, phone, company, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`
      ).run(
        clientId,
        quotation.client_name,
        normalizedEmail,
        quotation.client_phone || null,
        quotation.client_company || null,
        nowIso,
        nowIso
      );
    }
    db.prepare('UPDATE quotations SET client_id = ?, updated_at = ? WHERE id = ?').run(
      clientId,
      nowIso,
      quotation.id
    );
  }

  const id = `cnv_${crypto.randomUUID()}`;
  const subject = `${quotation.quote_number} — ${quotation.title}`;
  db.prepare(
    `INSERT INTO conversations (id, conversation_type, project_id, enquiry_id, quotation_id, client_id, subject, last_message_at, created_at, updated_at)
     VALUES (?, 'quotation', NULL, NULL, ?, ?, ?, NULL, ?, ?)`
  ).run(id, quotation.id, clientId, subject, nowIso, nowIso);

  return {
    id,
    quotation_id: quotation.id,
    enquiry_id: quotation.enquiry_id,
    client_id: clientId,
    subject,
  };
}

export function getQuotationDiscussionMessages(params: {
  quotationId: string;
  viewer: 'admin' | 'client';
  downloadPrefix: string;
  markAsRead?: boolean;
}) {
  const db = getDb();
  if (params.markAsRead !== false) {
    if (params.viewer === 'admin') {
      db.prepare(
        `UPDATE messages
         SET read_by_admin = 1, is_read = 1
         WHERE quotation_id = ? AND sender_type = 'client' AND read_by_admin = 0`
      ).run(params.quotationId);
    } else {
      db.prepare(
        `UPDATE messages
         SET read_by_client = 1
         WHERE quotation_id = ? AND sender_type = 'admin' AND read_by_client = 0`
      ).run(params.quotationId);
    }
  }

  const selectCols =
    params.viewer === 'admin'
      ? `id, conversation_id, client_id, enquiry_id, quotation_id, sender_type, sender_label,
         body, read_by_admin, read_by_client, created_at`
      : `id, sender_type, sender_label, body, read_by_admin, read_by_client, created_at`;

  const rows = db
    .prepare(
      `SELECT ${selectCols}
       FROM messages
       WHERE quotation_id = ?
       ORDER BY created_at ASC`
    )
    .all(params.quotationId) as Array<Record<string, unknown>>;

  return attachFilesToMessages(rows, params.downloadPrefix);
}

export function createQuotationDiscussionMessage(params: {
  quotationId: string;
  senderType: 'admin' | 'client';
  senderAccountId: string | null;
  senderLabel: string;
  bodyText: unknown;
  attachment?: AttachmentPayload;
  downloadPrefix: string;
  portalOrigin?: string;
}): {
  error?: string;
  statusCode?: number;
  message?: Record<string, unknown>;
} {
  const db = getDb();
  const quotation = db
    .prepare(
      `SELECT id, quote_number, title, client_id, enquiry_id, client_name, client_email, UPPER(status) AS status
       FROM quotations WHERE id = ?`
    )
    .get(params.quotationId) as
    | {
        id: string;
        quote_number: string;
        title: string;
        client_id: string | null;
        enquiry_id: string | null;
        client_name: string;
        client_email: string;
        status: string;
      }
    | undefined;

  if (!quotation) {
    return {error: 'Quotation not found.', statusCode: 404};
  }

  if (params.senderType === 'client' && quotation.status === 'DRAFT') {
    return {error: 'Quotation is not available for discussion yet.', statusCode: 403};
  }

  const messageBody = sanitizeMultiline(params.bodyText, 4000);
  if (!messageBody && !params.attachment) {
    return {
      error: 'Message text or attachment is required.',
      statusCode: 400,
    };
  }

  const conversation = ensureConversationForQuotation(quotation.id);
  if (!conversation) {
    return {
      error: 'Unable to initialize quotation discussion.',
      statusCode: 500,
    };
  }

  const clientId = conversation.client_id;
  const messageId = `msg_${crypto.randomUUID()}`;
  const attResult = validateAndPersistAttachment({
    raw: params.attachment,
    messageId,
    projectId: null,
    enquiryId: quotation.enquiry_id,
    clientId,
  });

  if (attResult.error) {
    return {error: attResult.error, statusCode: 400};
  }

  const nowIso = new Date().toISOString();
  const finalText =
    messageBody || `Shared attachment: ${attResult.attachment?.originalName}`;
  const readByAdmin = params.senderType === 'admin' ? 1 : 0;
  const readByClient = params.senderType === 'client' ? 1 : 0;

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `INSERT INTO messages
         (id, conversation_id, client_id, project_id, enquiry_id, quotation_id, sender_type, sender_account_id, sender_label, body, is_read, read_by_admin, read_by_client, created_at)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
    ).run(
      messageId,
      conversation.id,
      clientId,
      quotation.enquiry_id,
      quotation.id,
      params.senderType,
      params.senderAccountId,
      params.senderLabel,
      finalText,
      readByAdmin,
      readByClient,
      nowIso
    );

    if (attResult.attachment) {
      db.prepare(
        `INSERT INTO message_attachments
           (id, message_id, project_id, enquiry_id, quotation_id, client_id, original_name, stored_name, mime_type, size_bytes, created_at)
         VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        attResult.attachment.id,
        messageId,
        quotation.enquiry_id,
        quotation.id,
        clientId,
        attResult.attachment.originalName,
        attResult.attachment.storedName,
        attResult.attachment.mimeType,
        attResult.attachment.sizeBytes,
        nowIso
      );
    }

    db.prepare(
      'UPDATE conversations SET last_message_at = ?, updated_at = ? WHERE id = ?'
    ).run(nowIso, nowIso, conversation.id);

    db.prepare('UPDATE quotations SET updated_at = ? WHERE id = ?').run(
      nowIso,
      quotation.id
    );

    if (params.senderType === 'admin') {
      createNotification({
        recipientType: 'client',
        clientId,
        type: 'admin_quotation_reply',
        title: `Studio Reply on Quotation ${quotation.quote_number}`,
        message: `${params.senderLabel}: "${finalText.slice(0, 110)}"`,
        entityType: 'quotation',
        entityId: quotation.id,
        createdAt: nowIso,
      });
    } else {
      createNotification({
        recipientType: 'admin',
        type: 'client_quotation_message',
        title: `Client Question on ${quotation.quote_number}`,
        message: `${params.senderLabel}: "${finalText.slice(0, 110)}"`,
        entityType: 'quotation',
        entityId: quotation.id,
        createdAt: nowIso,
      });
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  if (params.senderType === 'admin') {
    const portalUrl = params.portalOrigin
      ? `${params.portalOrigin.replace(/\/+$/, '')}/client-portal?section=quotations`
      : undefined;
    void sendProjectNotificationEmail({
      recipientEmail: quotation.client_email,
      recipientName: quotation.client_name,
      subject: `Studio Reply on Quotation ${quotation.quote_number} – Nexora Labs Creation`,
      heading: `New Message on Quotation ${quotation.quote_number}`,
      bodyText: `${params.senderLabel} replied regarding "${quotation.title}":\n\n"${finalText.slice(0, 320)}"`,
      portalUrl,
    });
  }

  const selectCols =
    params.senderType === 'admin'
      ? `id, conversation_id, client_id, enquiry_id, quotation_id, sender_type, sender_label,
         body, read_by_admin, read_by_client, created_at`
      : `id, sender_type, sender_label, body, read_by_admin, read_by_client, created_at`;

  const createdMsg = db
    .prepare(`SELECT ${selectCols} FROM messages WHERE id = ?`)
    .get(messageId) as Record<string, unknown>;

  return {
    message: attachFilesToMessages([createdMsg], params.downloadPrefix)[0],
  };
}

export function serveQuotationAttachmentById(params: {
  res: Response;
  attachmentId: string;
  clientId?: string;
}): void {
  const db = getDb();
  const id = sanitizeLine(params.attachmentId, 80);
  const row = params.clientId
    ? (db
        .prepare(
          `SELECT * FROM message_attachments
           WHERE id = ? AND client_id = ? AND quotation_id IS NOT NULL`
        )
        .get(id, params.clientId) as AttachmentRow | undefined)
    : (db
        .prepare('SELECT * FROM message_attachments WHERE id = ?')
        .get(id) as AttachmentRow | undefined);

  if (!row) {
    params.res.status(404).json({error: 'Attachment not found.'});
    return;
  }

  sendAttachmentFile(params.res, row);
}

// =============================================================================
// ADMIN MESSAGING ROUTER (/api/admin/messages)
// =============================================================================
export function createAdminMessagesRouter(): Router {
  const router = Router();

  router.get('/conversations', (_req: AuthenticatedAdminRequest, res: Response) => {
    const db = getDb();
    const projectThreads = db
      .prepare(
        `SELECT
           'project' AS thread_type,
           p.id AS thread_id,
           p.id AS project_id,
           NULL AS enquiry_id,
           p.project_ref,
           p.title AS project_title,
           UPPER(p.status) AS project_status,
           p.project_ref AS reference_code,
           p.title AS thread_title,
           UPPER(p.status) AS thread_status,
           p.client_id,
           c.full_name AS client_name,
           c.email AS client_email,
           c.company AS client_company,
           cnv.id AS conversation_id,
           cnv.last_message_at,
           COALESCE(cnv.last_message_at, p.updated_at) AS sort_at,
           (SELECT COUNT(*) FROM messages m WHERE m.project_id = p.id) AS total_messages,
           (SELECT COUNT(*) FROM messages m WHERE m.project_id = p.id AND m.sender_type = 'client' AND m.read_by_admin = 0) AS unread_count,
           (SELECT body FROM messages m WHERE m.project_id = p.id ORDER BY m.created_at DESC LIMIT 1) AS last_message_preview
         FROM projects p
         INNER JOIN clients c ON c.id = p.client_id
         LEFT JOIN conversations cnv ON cnv.project_id = p.id
         LIMIT 150`
      )
      .all() as Array<Record<string, unknown>>;

    const enquiryThreads = db
      .prepare(
        `SELECT
           'enquiry' AS thread_type,
           e.id AS thread_id,
           NULL AS project_id,
           e.id AS enquiry_id,
           e.reference_id AS project_ref,
           COALESCE(NULLIF(e.project_name, ''), e.service_interest) AS project_title,
           UPPER(e.status) AS project_status,
           e.reference_id AS reference_code,
           COALESCE(NULLIF(e.project_name, ''), e.service_interest) AS thread_title,
           UPPER(e.status) AS thread_status,
           e.client_id,
           COALESCE(c.full_name, e.full_name) AS client_name,
           COALESCE(c.email, e.email) AS client_email,
           COALESCE(c.company, e.company_or_organization) AS client_company,
           cnv.id AS conversation_id,
           cnv.last_message_at,
           COALESCE(cnv.last_message_at, e.updated_at, e.submitted_at) AS sort_at,
           (SELECT COUNT(*) FROM messages m WHERE m.enquiry_id = e.id) AS total_messages,
           (SELECT COUNT(*) FROM messages m WHERE m.enquiry_id = e.id AND m.sender_type = 'client' AND m.read_by_admin = 0) AS unread_count,
           (SELECT body FROM messages m WHERE m.enquiry_id = e.id ORDER BY m.created_at DESC LIMIT 1) AS last_message_preview
         FROM enquiries e
         LEFT JOIN clients c ON c.id = e.client_id
         LEFT JOIN conversations cnv ON cnv.enquiry_id = e.id
         LIMIT 150`
      )
      .all() as Array<Record<string, unknown>>;

    const conversations = [...projectThreads, ...enquiryThreads].sort((a, b) =>
      String(b.sort_at || '').localeCompare(String(a.sort_at || ''))
    );

    res.setHeader('Cache-Control', 'no-store');
    res.json({conversations});
  });

  router.get(
    '/enquiries/:enquiryId',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const enquiryId = sanitizeLine(req.params.enquiryId, 80);
      const enquiry = db
        .prepare(
          `SELECT e.id, e.reference_id,
                  COALESCE(NULLIF(e.project_name, ''), e.service_interest) AS title,
                  UPPER(e.status) AS status,
                  e.service_interest, e.project_summary, e.submitted_at,
                  e.client_id,
                  COALESCE(c.full_name, e.full_name) AS client_name,
                  COALESCE(c.email, e.email) AS client_email,
                  COALESCE(c.company, e.company_or_organization) AS client_company
           FROM enquiries e
           LEFT JOIN clients c ON c.id = e.client_id
           WHERE e.id = ? OR UPPER(e.reference_id) = UPPER(?)`
        )
        .get(enquiryId, enquiryId) as
        | {
            id: string;
            reference_id: string;
            title: string;
            status: string;
            service_interest: string;
            project_summary: string;
            submitted_at: string;
            client_id: string | null;
            client_name: string;
            client_email: string;
            client_company: string | null;
          }
        | undefined;

      if (!enquiry) {
        res.status(404).json({error: 'Enquiry conversation not found.'});
        return;
      }

      const conversation = ensureConversationForEnquiry(enquiry.id);
      const messages = getEnquiryThreadMessages({
        enquiryId: enquiry.id,
        viewer: 'admin',
        downloadPrefix: '/api/admin/messages/attachments',
        markAsRead: true,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        enquiry,
        conversation,
        messages,
      });
    }
  );

  router.post(
    '/enquiries/:enquiryId',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const enquiryId = sanitizeLine(req.params.enquiryId, 80);
      const row = db
        .prepare(
          'SELECT id FROM enquiries WHERE id = ? OR UPPER(reference_id) = UPPER(?)'
        )
        .get(enquiryId, enquiryId) as {id: string} | undefined;

      if (!row) {
        res.status(404).json({error: 'Enquiry not found.'});
        return;
      }

      const body = (req.body ?? {}) as {
        body?: unknown;
        attachment?: AttachmentPayload;
      };
      const proto =
        req.get('x-forwarded-proto')?.split(',')[0].trim() ||
        req.protocol ||
        'http';
      const host =
        req.get('x-forwarded-host') || req.get('host') || 'localhost:3000';
      const portalOrigin =
        process.env.APP_URL?.trim() || `${proto}://${host}`;

      const result = createEnquiryReplyMessage({
        enquiryId: row.id,
        senderType: 'admin',
        senderAccountId: req.admin?.id ?? null,
        senderLabel: req.admin?.fullName || 'Nexora Labs Studio',
        bodyText: body.body,
        attachment: body.attachment,
        downloadPrefix: '/api/admin/messages/attachments',
        portalOrigin,
      });

      if (result.error) {
        res.status(result.statusCode || 400).json({error: result.error});
        return;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({message: result.message});
    }
  );

  router.get(
    '/projects/:projectId',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const projectId = sanitizeLine(req.params.projectId, 80);
      const project = db
        .prepare(
          `SELECT p.id, p.project_ref, p.title, UPPER(p.status) AS status,
                  p.client_id, c.full_name AS client_name, c.email AS client_email
           FROM projects p
           LEFT JOIN clients c ON c.id = p.client_id
           WHERE p.id = ?`
        )
        .get(projectId) as
        | {
            id: string;
            project_ref: string;
            title: string;
            status: string;
            client_id: string | null;
            client_name: string | null;
            client_email: string | null;
          }
        | undefined;

      if (!project) {
        res.status(404).json({error: 'Project not found.'});
        return;
      }

      const conversation = ensureConversationForProject(project.id);

      // Mark client messages read by admin when opened
      db.prepare(
        `UPDATE messages
         SET read_by_admin = 1, is_read = 1
         WHERE project_id = ? AND sender_type = 'client' AND read_by_admin = 0`
      ).run(project.id);

      const rows = db
        .prepare(
          `SELECT id, conversation_id, client_id, project_id, sender_type, sender_label,
                  body, read_by_admin, read_by_client, created_at
           FROM messages
           WHERE project_id = ?
           ORDER BY created_at ASC`
        )
        .all(project.id) as Array<Record<string, unknown>>;

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        project,
        conversation,
        messages: attachFilesToMessages(rows, '/api/admin/messages/attachments'),
      });
    }
  );

  router.post(
    '/projects/:projectId',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const projectId = sanitizeLine(req.params.projectId, 80);
      const project = db
        .prepare(
          `SELECT p.id, p.project_ref, p.title, p.client_id,
                  c.full_name AS client_name, c.email AS client_email
           FROM projects p
           INNER JOIN clients c ON c.id = p.client_id
           WHERE p.id = ?`
        )
        .get(projectId) as
        | {
            id: string;
            project_ref: string;
            title: string;
            client_id: string;
            client_name: string;
            client_email: string;
          }
        | undefined;

      if (!project) {
        res.status(404).json({error: 'Project not found.'});
        return;
      }

      const body = (req.body ?? {}) as {
        body?: unknown;
        attachment?: AttachmentPayload;
      };
      const messageBody = sanitizeMultiline(body.body, 4000);
      if (!messageBody && !body.attachment) {
        res.status(400).json({error: 'Message text or attachment is required.'});
        return;
      }

      const messageId = `msg_${crypto.randomUUID()}`;
      const attResult = validateAndPersistAttachment({
        raw: body.attachment,
        messageId,
        projectId: project.id,
        clientId: project.client_id,
      });

      if (attResult.error) {
        res.status(400).json({error: attResult.error});
        return;
      }

      const conversation = ensureConversationForProject(project.id);
      const nowIso = new Date().toISOString();
      const senderLabel = req.admin?.fullName || 'Nexora Labs Studio';
      const finalText =
        messageBody || `Shared attachment: ${attResult.attachment?.originalName}`;

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          `INSERT INTO messages
             (id, conversation_id, client_id, project_id, sender_type, sender_account_id, sender_label, body, is_read, read_by_admin, read_by_client, created_at)
           VALUES (?, ?, ?, ?, 'admin', ?, ?, ?, 0, 1, 0, ?)`
        ).run(
          messageId,
          conversation?.id ?? null,
          project.client_id,
          project.id,
          req.admin?.id ?? null,
          senderLabel,
          finalText,
          nowIso
        );

        if (attResult.attachment) {
          db.prepare(
            `INSERT INTO message_attachments
               (id, message_id, project_id, enquiry_id, client_id, original_name, stored_name, mime_type, size_bytes, created_at)
             VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`
          ).run(
            attResult.attachment.id,
            messageId,
            project.id,
            project.client_id,
            attResult.attachment.originalName,
            attResult.attachment.storedName,
            attResult.attachment.mimeType,
            attResult.attachment.sizeBytes,
            nowIso
          );
        }

        if (conversation) {
          db.prepare(
            'UPDATE conversations SET last_message_at = ?, updated_at = ? WHERE id = ?'
          ).run(nowIso, nowIso, conversation.id);
        }

        createNotification({
          recipientType: 'client',
          clientId: project.client_id,
          type: 'admin_reply_received',
          title: `New Studio Reply (${project.project_ref})`,
          message: `${senderLabel}: "${finalText.slice(0, 110)}"`,
          entityType: 'message',
          entityId: project.id,
          createdAt: nowIso,
        });

        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      void sendProjectNotificationEmail({
        recipientEmail: project.client_email,
        recipientName: project.client_name,
        subject: `New Message on ${project.project_ref} – Nexora Labs Creation`,
        heading: `Studio Update on ${project.title}`,
        bodyText: `${senderLabel} sent a message regarding ${project.project_ref}:\n\n"${finalText.slice(0, 300)}"`,
      });

      const createdMsg = db
        .prepare('SELECT * FROM messages WHERE id = ?')
        .get(messageId) as Record<string, unknown>;

      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({
        message: attachFilesToMessages(
          [createdMsg],
          '/api/admin/messages/attachments'
        )[0],
      });
    }
  );

  router.get(
    '/attachments/:attachmentId',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const attachmentId = sanitizeLine(req.params.attachmentId, 80);
      const row = db
        .prepare('SELECT * FROM message_attachments WHERE id = ?')
        .get(attachmentId) as AttachmentRow | undefined;

      if (!row) {
        res.status(404).json({error: 'Attachment not found.'});
        return;
      }

      sendAttachmentFile(res, row);
    }
  );

  return router;
}

// =============================================================================
// CLIENT MESSAGING ROUTER (/api/portal/messages) — STRICTLY CLIENT-SCOPED
// =============================================================================
export function createClientMessagesRouter(): Router {
  const router = Router();

  router.get(
    '/conversations',
    (req: AuthenticatedClientRequest, res: Response) => {
      const client = req.client!;
      const db = getDb();

      const projectConversations = db
        .prepare(
          `SELECT
             'project' AS thread_type,
             p.id AS thread_id,
             p.id AS project_id,
             NULL AS enquiry_reference,
             p.project_ref,
             p.title AS project_title,
             UPPER(p.status) AS project_status,
             p.project_ref AS reference_code,
             p.title AS thread_title,
             UPPER(p.status) AS thread_status,
             cnv.last_message_at,
             COALESCE(cnv.last_message_at, p.updated_at) AS sort_at,
             (SELECT COUNT(*) FROM messages m WHERE m.project_id = p.id) AS total_messages,
             (SELECT COUNT(*) FROM messages m WHERE m.project_id = p.id AND m.sender_type = 'admin' AND m.read_by_client = 0) AS unread_count,
             (SELECT body FROM messages m WHERE m.project_id = p.id ORDER BY m.created_at DESC LIMIT 1) AS last_message_preview
           FROM projects p
           LEFT JOIN conversations cnv ON cnv.project_id = p.id
           WHERE p.client_id = ?`
        )
        .all(client.clientId) as Array<Record<string, unknown>>;

      const enquiryConversations = db
        .prepare(
          `SELECT
             'enquiry' AS thread_type,
             e.reference_id AS thread_id,
             NULL AS project_id,
             e.reference_id AS enquiry_reference,
             e.reference_id AS project_ref,
             COALESCE(NULLIF(e.project_name, ''), e.service_interest) AS project_title,
             UPPER(e.status) AS project_status,
             e.reference_id AS reference_code,
             COALESCE(NULLIF(e.project_name, ''), e.service_interest) AS thread_title,
             UPPER(e.status) AS thread_status,
             cnv.last_message_at,
             COALESCE(cnv.last_message_at, e.updated_at, e.submitted_at) AS sort_at,
             (SELECT COUNT(*) FROM messages m WHERE m.enquiry_id = e.id) AS total_messages,
             (SELECT COUNT(*) FROM messages m WHERE m.enquiry_id = e.id AND m.sender_type = 'admin' AND m.read_by_client = 0) AS unread_count,
             (SELECT body FROM messages m WHERE m.enquiry_id = e.id ORDER BY m.created_at DESC LIMIT 1) AS last_message_preview
           FROM enquiries e
           LEFT JOIN conversations cnv ON cnv.enquiry_id = e.id
           WHERE e.client_id = ? AND LOWER(e.email) = LOWER(?)`
        )
        .all(client.clientId, client.email) as Array<Record<string, unknown>>;

      const conversations = [
        ...projectConversations,
        ...enquiryConversations,
      ].sort((a, b) =>
        String(b.sort_at || '').localeCompare(String(a.sort_at || ''))
      );

      res.setHeader('Cache-Control', 'no-store');
      res.json({conversations});
    }
  );

  router.get(
    '/enquiries/:referenceId',
    (req: AuthenticatedClientRequest, res: Response) => {
      const client = req.client!;
      const referenceId = sanitizeLine(req.params.referenceId, 64);
      const db = getDb();

      const enquiry = db
        .prepare(
          `SELECT id, reference_id,
                  COALESCE(NULLIF(project_name, ''), service_interest) AS title,
                  UPPER(status) AS status,
                  service_interest, project_summary, submitted_at
           FROM enquiries
           WHERE UPPER(reference_id) = UPPER(?)
             AND client_id = ?
             AND LOWER(email) = LOWER(?)`
        )
        .get(referenceId, client.clientId, client.email) as
        | {
            id: string;
            reference_id: string;
            title: string;
            status: string;
            service_interest: string;
            project_summary: string;
            submitted_at: string;
          }
        | undefined;

      if (!enquiry) {
        res.status(404).json({error: 'Enquiry conversation not found.'});
        return;
      }

      const messages = getEnquiryThreadMessages({
        enquiryId: enquiry.id,
        viewer: 'client',
        downloadPrefix: '/api/portal/messages/attachments',
        markAsRead: true,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        enquiry: {
          reference_id: enquiry.reference_id,
          title: enquiry.title,
          status: enquiry.status,
          service_interest: enquiry.service_interest,
          project_summary: enquiry.project_summary,
          submitted_at: enquiry.submitted_at,
        },
        messages,
      });
    }
  );

  router.post(
    '/enquiries/:referenceId',
    (req: AuthenticatedClientRequest, res: Response) => {
      const client = req.client!;
      const referenceId = sanitizeLine(req.params.referenceId, 64);
      const db = getDb();

      const enquiry = db
        .prepare(
          `SELECT id FROM enquiries
           WHERE UPPER(reference_id) = UPPER(?)
             AND client_id = ?
             AND LOWER(email) = LOWER(?)`
        )
        .get(referenceId, client.clientId, client.email) as
        | {id: string}
        | undefined;

      if (!enquiry) {
        res.status(404).json({error: 'Enquiry not found.'});
        return;
      }

      const body = (req.body ?? {}) as {
        body?: unknown;
        attachment?: AttachmentPayload;
      };
      const result = createEnquiryReplyMessage({
        enquiryId: enquiry.id,
        senderType: 'client',
        senderAccountId: client.accountId,
        senderLabel: client.fullName,
        bodyText: body.body,
        attachment: body.attachment,
        downloadPrefix: '/api/portal/messages/attachments',
      });

      if (result.error) {
        res.status(result.statusCode || 400).json({error: result.error});
        return;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({message: result.message});
    }
  );

  router.get(
    '/projects/:projectId',
    (req: AuthenticatedClientRequest, res: Response) => {
      const clientId = req.client!.clientId;
      const projectId = sanitizeLine(req.params.projectId, 80);
      const db = getDb();

      const project = db
        .prepare(
          `SELECT id, project_ref, title, UPPER(status) AS status, client_id
           FROM projects
           WHERE id = ? AND client_id = ?`
        )
        .get(projectId, clientId) as
        | {id: string; project_ref: string; title: string; status: string; client_id: string}
        | undefined;

      if (!project) {
        res.status(404).json({error: 'Project conversation not found.'});
        return;
      }

      const conversation = ensureConversationForProject(project.id);

      // Mark admin replies read by client when opened
      db.prepare(
        `UPDATE messages
         SET read_by_client = 1
         WHERE project_id = ? AND client_id = ? AND sender_type = 'admin' AND read_by_client = 0`
      ).run(project.id, clientId);

      const rows = db
        .prepare(
          `SELECT id, conversation_id, project_id, sender_type, sender_label,
                  body, read_by_admin, read_by_client, created_at
           FROM messages
           WHERE project_id = ? AND client_id = ?
           ORDER BY created_at ASC`
        )
        .all(project.id, clientId) as Array<Record<string, unknown>>;

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        project,
        conversation,
        messages: attachFilesToMessages(
          rows,
          '/api/portal/messages/attachments'
        ),
      });
    }
  );

  router.post(
    '/projects/:projectId',
    (req: AuthenticatedClientRequest, res: Response) => {
      const client = req.client!;
      const projectId = sanitizeLine(req.params.projectId, 80);
      const db = getDb();

      const project = db
        .prepare(
          `SELECT id, project_ref, title, client_id
           FROM projects
           WHERE id = ? AND client_id = ?`
        )
        .get(projectId, client.clientId) as
        | {id: string; project_ref: string; title: string; client_id: string}
        | undefined;

      if (!project) {
        res.status(404).json({error: 'Project not found.'});
        return;
      }

      const body = (req.body ?? {}) as {
        body?: unknown;
        attachment?: AttachmentPayload;
      };
      const messageBody = sanitizeMultiline(body.body, 4000);
      if (!messageBody && !body.attachment) {
        res.status(400).json({error: 'Message text or attachment is required.'});
        return;
      }

      const messageId = `msg_${crypto.randomUUID()}`;
      const attResult = validateAndPersistAttachment({
        raw: body.attachment,
        messageId,
        projectId: project.id,
        clientId: client.clientId,
      });

      if (attResult.error) {
        res.status(400).json({error: attResult.error});
        return;
      }

      const conversation = ensureConversationForProject(project.id);
      const nowIso = new Date().toISOString();
      const finalText =
        messageBody || `Shared attachment: ${attResult.attachment?.originalName}`;

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          `INSERT INTO messages
             (id, conversation_id, client_id, project_id, sender_type, sender_account_id, sender_label, body, is_read, read_by_admin, read_by_client, created_at)
           VALUES (?, ?, ?, ?, 'client', ?, ?, ?, 0, 0, 1, ?)`
        ).run(
          messageId,
          conversation?.id ?? null,
          client.clientId,
          project.id,
          client.accountId,
          client.fullName,
          finalText,
          nowIso
        );

        if (attResult.attachment) {
          db.prepare(
            `INSERT INTO message_attachments
               (id, message_id, project_id, enquiry_id, client_id, original_name, stored_name, mime_type, size_bytes, created_at)
             VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`
          ).run(
            attResult.attachment.id,
            messageId,
            project.id,
            client.clientId,
            attResult.attachment.originalName,
            attResult.attachment.storedName,
            attResult.attachment.mimeType,
            attResult.attachment.sizeBytes,
            nowIso
          );
        }

        if (conversation) {
          db.prepare(
            'UPDATE conversations SET last_message_at = ?, updated_at = ? WHERE id = ?'
          ).run(nowIso, nowIso, conversation.id);
        }

        createNotification({
          recipientType: 'admin',
          type: 'new_client_message',
          title: `New Client Message (${project.project_ref})`,
          message: `${client.fullName}: "${finalText.slice(0, 110)}"`,
          entityType: 'message',
          entityId: project.id,
          createdAt: nowIso,
        });

        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      const createdMsg = db
        .prepare('SELECT * FROM messages WHERE id = ?')
        .get(messageId) as Record<string, unknown>;

      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({
        message: attachFilesToMessages(
          [createdMsg],
          '/api/portal/messages/attachments'
        )[0],
      });
    }
  );

  router.get(
    '/attachments/:attachmentId',
    (req: AuthenticatedClientRequest, res: Response) => {
      const clientId = req.client!.clientId;
      const attachmentId = sanitizeLine(req.params.attachmentId, 80);
      const db = getDb();

      // Strict IDOR protection: attachment must belong to authenticated client_id
      const row = db
        .prepare(
          'SELECT * FROM message_attachments WHERE id = ? AND client_id = ?'
        )
        .get(attachmentId, clientId) as AttachmentRow | undefined;

      if (!row) {
        res.status(404).json({error: 'Attachment not found.'});
        return;
      }

      sendAttachmentFile(res, row);
    }
  );

  return router;
}
