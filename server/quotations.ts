import crypto from 'node:crypto';
import {Router, type Request, type Response} from 'express';
import {
  getWritableAdminId,
  type AuthenticatedAdminRequest,
} from './auth.ts';
import {getDb} from './db.ts';
import {sendQuotationEmail} from './emailService.ts';
import {
  createQuotationDiscussionMessage,
  getQuotationDiscussionMessages,
  serveQuotationAttachmentById,
  type MessageAttachmentInput,
} from './messages.ts';
import {createNotification} from './notificationsHelper.ts';
import {resolvePublicBaseUrl} from './originSecurity.ts';
import {
  formatCurrencyMinor,
  generateQuotationPdfBuffer,
  type PdfPaymentTerms,
  type PdfStudioInfo,
} from './quotationPdf.ts';
import {
  deleteStoredQuotationPdfIfUnreferenced,
  getMaxQuotationPdfMb,
  readStoredQuotationPdfBuffer,
  sanitizePdfFilename,
  saveGeneratedQuotationPdfBuffer,
  sendQuotationPdfResponse,
  validateAndSaveQuotationPdfUpload,
  type SavedQuotationPdfInfo,
} from './quotationStorage.ts';

export const QUOTATION_STATUSES = [
  'DRAFT',
  'SENT',
  'VIEWED',
  'REVISION_REQUESTED',
  'APPROVED',
  'REJECTED',
  'EXPIRED',
  'CANCELLED',
] as const;

export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];
const VALID_QUOTATION_STATUS_SET = new Set<string>(QUOTATION_STATUSES);

const ALLOWED_CURRENCIES = new Set(['INR', 'USD', 'EUR', 'GBP']);

interface LineItemInput {
  name?: unknown;
  description?: unknown;
  quantity?: unknown;
  unitPrice?: unknown;
}

interface ComputedLineItem {
  sortOrder: number;
  name: string;
  description: string | null;
  quantity: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
}

interface UploadedPdfPayload {
  fileName?: unknown;
  mimeType?: unknown;
  dataBase64?: unknown;
}

export interface QuotationRow {
  id: string;
  quote_number: string;
  client_id: string | null;
  enquiry_id: string | null;
  current_version: number;
  client_name: string;
  client_company: string | null;
  client_email: string;
  client_phone: string | null;
  enquiry_reference: string | null;
  title: string;
  requested_service: string | null;
  project_description: string | null;
  scope_summary: string;
  expected_timeline: string | null;
  estimated_completion_date: string | null;
  assumptions: string | null;
  exclusions: string | null;
  currency: string;
  subtotal_minor: number;
  discount_type: string;
  discount_value: number;
  discount_amount_minor: number;
  tax_rate: number;
  tax_amount_minor: number;
  total_amount_minor: number;
  payment_terms_json: string | null;
  valid_until: string | null;
  status: string;
  pdf_mode: string;
  pdf_original_name: string | null;
  pdf_stored_name: string | null;
  pdf_mime_type: string | null;
  pdf_size_bytes: number | null;
  pdf_sha256: string | null;
  client_message: string | null;
  internal_notes: string | null;
  submitted_by_admin_id: string | null;
  submitted_by_email: string | null;
  submitted_at: string | null;
  created_by_admin_id: string | null;
  sent_at: string | null;
  first_viewed_at: string | null;
  responded_at: string | null;
  accepted_version: number | null;
  created_at: string;
  updated_at: string;
}

interface QuotationVersionRow {
  id: string;
  quotation_id: string;
  version_number: number;
  snapshot_json: string;
  change_summary: string | null;
  pdf_mode: string;
  pdf_original_name: string | null;
  pdf_stored_name: string | null;
  pdf_mime_type: string | null;
  pdf_size_bytes: number | null;
  pdf_sha256: string | null;
  client_message: string | null;
  internal_notes: string | null;
  submitted_by_admin_id: string | null;
  submitted_by_email: string | null;
  submitted_at: string | null;
  created_by_email: string | null;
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

function toMinorUnits(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

function toSafeNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

export function getStudioContactInfo(): PdfStudioInfo {
  const db = getDb();
  const row = db
    .prepare(
      "SELECT value_json FROM studio_settings WHERE key IN ('workspace', 'studio') ORDER BY CASE key WHEN 'workspace' THEN 0 ELSE 1 END LIMIT 1"
    )
    .get() as {value_json: string} | undefined;
  if (row?.value_json) {
    try {
      const parsed = JSON.parse(row.value_json) as Record<string, unknown>;
      return {
        businessName:
          typeof parsed.businessName === 'string' && parsed.businessName.trim()
            ? parsed.businessName.trim()
            : 'Nexora Labs Creation',
        parentBrand:
          typeof parsed.parentBrand === 'string' && parsed.parentBrand.trim()
            ? parsed.parentBrand.trim()
            : 'D Hub Studios',
        contactEmail:
          typeof parsed.contactEmail === 'string' && parsed.contactEmail.trim()
            ? parsed.contactEmail.trim()
            : 'devanathdevanath36@gmail.com',
        contactPhone:
          typeof parsed.contactPhone === 'string' && parsed.contactPhone.trim()
            ? parsed.contactPhone.trim()
            : '6380866798',
      };
    } catch {
      // fall through
    }
  }
  return {
    businessName: 'Nexora Labs Creation',
    parentBrand: 'D Hub Studios',
    contactEmail: 'devanathdevanath36@gmail.com',
    contactPhone: '6380866798',
  };
}

function computeQuotationPricing(params: {
  items: unknown;
  discountType: unknown;
  discountValue: unknown;
  taxRate: unknown;
  allowEmptyItems?: boolean;
  quotedTotal?: unknown;
}): {
  error?: string;
  items?: ComputedLineItem[];
  subtotalMinor?: number;
  discountType?: 'NONE' | 'FIXED' | 'PERCENT';
  discountValue?: number;
  discountAmountMinor?: number;
  taxRate?: number;
  taxAmountMinor?: number;
  totalAmountMinor?: number;
} {
  const itemsArray = Array.isArray(params.items) ? params.items : [];
  if (itemsArray.length === 0) {
    if (!params.allowEmptyItems) {
      return {error: 'At least one deliverable line item is required.'};
    }
    const quotedTotalMinor = toMinorUnits(params.quotedTotal);
    return {
      items: [],
      subtotalMinor: quotedTotalMinor,
      discountType: 'NONE',
      discountValue: 0,
      discountAmountMinor: 0,
      taxRate: 0,
      taxAmountMinor: 0,
      totalAmountMinor: quotedTotalMinor,
    };
  }
  if (itemsArray.length > 50) {
    return {error: 'Maximum 50 deliverable items allowed per quotation.'};
  }

  const computedItems: ComputedLineItem[] = [];
  let subtotalMinor = 0;

  for (let i = 0; i < itemsArray.length; i++) {
    const raw = (itemsArray[i] ?? {}) as LineItemInput;
    const name = sanitizeLine(raw.name, 160);
    const description = sanitizeMultiline(raw.description, 600) || null;
    const quantity = Math.round(toSafeNumber(raw.quantity, 1) * 100) / 100;
    const unitPriceMinor = toMinorUnits(raw.unitPrice);

    if (!name) {
      return {error: `Deliverable item #${i + 1} requires a name.`};
    }
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 100_000) {
      return {
        error: `Deliverable item #${i + 1} requires a valid positive quantity.`,
      };
    }
    if (unitPriceMinor < 0 || unitPriceMinor > 100_000_000_00) {
      return {
        error: `Deliverable item #${i + 1} requires a valid unit price.`,
      };
    }

    const lineTotalMinor = Math.round(quantity * unitPriceMinor);
    subtotalMinor += lineTotalMinor;
    computedItems.push({
      sortOrder: i + 1,
      name,
      description,
      quantity,
      unitPriceMinor,
      lineTotalMinor,
    });
  }

  const rawDiscountType = sanitizeLine(params.discountType, 20).toUpperCase();
  const discountType: 'NONE' | 'FIXED' | 'PERCENT' =
    rawDiscountType === 'FIXED' || rawDiscountType === 'PERCENT'
      ? rawDiscountType
      : 'NONE';

  let discountValue = Math.max(0, toSafeNumber(params.discountValue, 0));
  let discountAmountMinor = 0;

  if (discountType === 'PERCENT') {
    discountValue = Math.min(100, Math.round(discountValue * 100) / 100);
    discountAmountMinor = Math.round((subtotalMinor * discountValue) / 100);
  } else if (discountType === 'FIXED') {
    const requestedMinor = toMinorUnits(discountValue);
    discountAmountMinor = Math.min(subtotalMinor, requestedMinor);
    discountValue = discountAmountMinor / 100;
  } else {
    discountValue = 0;
  }

  const taxableMinor = Math.max(0, subtotalMinor - discountAmountMinor);
  const taxRate = Math.min(
    100,
    Math.max(0, Math.round(toSafeNumber(params.taxRate, 0) * 100) / 100)
  );
  const taxAmountMinor = Math.round((taxableMinor * taxRate) / 100);
  const totalAmountMinor = taxableMinor + taxAmountMinor;

  return {
    items: computedItems,
    subtotalMinor,
    discountType,
    discountValue,
    discountAmountMinor,
    taxRate,
    taxAmountMinor,
    totalAmountMinor,
  };
}

function parsePaymentTerms(raw: unknown): PdfPaymentTerms {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const advPct = toSafeNumber(obj.advancePercent, -1);
  return {
    ...(advPct >= 0 && advPct <= 100
      ? {advancePercent: Math.round(advPct * 100) / 100}
      : {}),
    ...(sanitizeLine(obj.advanceAmountNote, 160)
      ? {advanceAmountNote: sanitizeLine(obj.advanceAmountNote, 160)}
      : {}),
    ...(sanitizeLine(obj.remainingTerms, 240)
      ? {remainingTerms: sanitizeLine(obj.remainingTerms, 240)}
      : {}),
    ...(sanitizeMultiline(obj.milestones, 800)
      ? {milestones: sanitizeMultiline(obj.milestones, 800)}
      : {}),
    ...(sanitizeMultiline(obj.paymentInstructions, 800)
      ? {paymentInstructions: sanitizeMultiline(obj.paymentInstructions, 800)}
      : {}),
    ...(sanitizeMultiline(obj.conditions, 1200)
      ? {conditions: sanitizeMultiline(obj.conditions, 1200)}
      : {}),
  };
}

function generateNextQuoteNumber(): string {
  const db = getDb();
  const year = new Date().getUTCFullYear();
  db.prepare(
    `INSERT INTO quotation_sequences (year, last_seq)
     VALUES (?, 0)
     ON CONFLICT(year) DO NOTHING`
  ).run(year);
  db.prepare(
    'UPDATE quotation_sequences SET last_seq = last_seq + 1 WHERE year = ?'
  ).run(year);
  const row = db
    .prepare('SELECT last_seq FROM quotation_sequences WHERE year = ?')
    .get(year) as {last_seq: number};
  const seq = String(row.last_seq).padStart(4, '0');
  return `NLC-QUO-${year}-${seq}`;
}

export function expireOutdatedQuotations(): void {
  const db = getDb();
  const todayIsoDate = new Date().toISOString().slice(0, 10);
  const outdated = db
    .prepare(
      `SELECT id, quote_number, client_name, client_id, UPPER(status) AS status
       FROM quotations
       WHERE UPPER(status) IN ('SENT', 'VIEWED')
         AND valid_until IS NOT NULL
         AND valid_until != ''
         AND valid_until < ?`
    )
    .all(todayIsoDate) as Array<{
    id: string;
    quote_number: string;
    client_name: string;
    client_id: string | null;
    status: string;
  }>;

  if (outdated.length === 0) return;

  const nowIso = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const q of outdated) {
      db.prepare(
        "UPDATE quotations SET status = 'EXPIRED', updated_at = ? WHERE id = ?"
      ).run(nowIso, q.id);

      db.prepare(
        `INSERT INTO quotation_status_history
           (id, quotation_id, from_status, to_status, note, actor_type, actor_label, created_at)
         VALUES (?, ?, ?, 'EXPIRED', 'Validity date elapsed automatically.', 'system', 'system', ?)`
      ).run(`qsh_${crypto.randomUUID()}`, q.id, q.status, nowIso);

      createNotification({
        recipientType: 'admin',
        type: 'quotation_expired',
        title: `Quotation Expired (${q.quote_number})`,
        message: `Quotation for ${q.client_name} passed its validity date.`,
        entityType: 'quotation',
        entityId: q.id,
        createdAt: nowIso,
      });

      if (q.client_id) {
        createNotification({
          recipientType: 'client',
          clientId: q.client_id,
          type: 'quotation_expired',
          title: `Quotation Expired (${q.quote_number})`,
          message: `Quotation ${q.quote_number} passed its validity date.`,
          entityType: 'quotation',
          entityId: q.id,
          createdAt: nowIso,
        });
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    console.log(
      '[quotation-expiry] error:',
      err instanceof Error ? err.message : 'unknown'
    );
  }
}

export async function resolveQuotationPdfBufferForVersion(params: {
  quotationId: string;
  versionNumber?: number;
}): Promise<{
  buffer: Buffer;
  downloadFileName: string;
  quoteNumber: string;
  versionNumber: number;
} | null> {
  const db = getDb();
  const q = db
    .prepare('SELECT * FROM quotations WHERE id = ?')
    .get(params.quotationId) as QuotationRow | undefined;
  if (!q) return null;

  const targetVersion =
    params.versionNumber && params.versionNumber > 0
      ? params.versionNumber
      : q.current_version;

  const versionRow = db
    .prepare(
      `SELECT * FROM quotation_versions
       WHERE quotation_id = ? AND version_number = ?`
    )
    .get(q.id, targetVersion) as QuotationVersionRow | undefined;

  if (!versionRow && targetVersion !== q.current_version) {
    return null;
  }

  const storedName =
    versionRow?.pdf_stored_name ||
    (targetVersion === q.current_version ? q.pdf_stored_name : null);

  if (storedName) {
    const storedBuf = readStoredQuotationPdfBuffer(storedName);
    if (storedBuf) {
      const origName =
        versionRow?.pdf_original_name ||
        (targetVersion === q.current_version ? q.pdf_original_name : null) ||
        `${q.quote_number}-v${targetVersion}.pdf`;
      return {
        buffer: storedBuf,
        downloadFileName: sanitizePdfFilename(
          origName,
          `${q.quote_number}-v${targetVersion}.pdf`
        ),
        quoteNumber: q.quote_number,
        versionNumber: targetVersion,
      };
    }
  }

  // Fallback: generate from version snapshot or quotation tables
  const studio = getStudioContactInfo();
  let snapshot: Record<string, unknown> | null = null;
  if (versionRow?.snapshot_json) {
    try {
      snapshot = JSON.parse(versionRow.snapshot_json) as Record<string, unknown>;
    } catch {
      snapshot = null;
    }
  }

  const items = db
    .prepare(
      `SELECT name, description, quantity, unit_price_minor, line_total_minor
       FROM quotation_items
       WHERE quotation_id = ? AND version_number = ?
       ORDER BY sort_order ASC`
    )
    .all(q.id, targetVersion) as Array<{
    name: string;
    description: string | null;
    quantity: number;
    unit_price_minor: number;
    line_total_minor: number;
  }>;

  let paymentTerms: PdfPaymentTerms = {};
  if (snapshot?.paymentTerms && typeof snapshot.paymentTerms === 'object') {
    paymentTerms = snapshot.paymentTerms as PdfPaymentTerms;
  } else if (q.payment_terms_json) {
    try {
      paymentTerms = JSON.parse(q.payment_terms_json) as PdfPaymentTerms;
    } catch {
      paymentTerms = {};
    }
  }

  const snapItems = Array.isArray(snapshot?.items)
    ? (snapshot!.items as ComputedLineItem[]).map((it) => ({
        name: it.name,
        description: it.description ?? null,
        quantity: it.quantity,
        unit_price_minor: it.unitPriceMinor,
        line_total_minor: it.lineTotalMinor,
      }))
    : items;

  const pdfBuffer = await generateQuotationPdfBuffer({
    quote_number: q.quote_number,
    current_version: targetVersion,
    status:
      targetVersion === q.current_version
        ? q.status.toUpperCase()
        : versionRow?.submitted_at
          ? 'ARCHIVED'
          : q.status.toUpperCase(),
    created_at: versionRow?.created_at || q.created_at,
    submitted_at: versionRow?.submitted_at || q.submitted_at || q.sent_at,
    valid_until:
      (snapshot?.validUntil as string | null | undefined) ?? q.valid_until,
    client_name: (snapshot?.clientName as string) || q.client_name,
    client_company:
      (snapshot?.clientCompany as string | null) ?? q.client_company,
    client_email: (snapshot?.clientEmail as string) || q.client_email,
    client_phone: (snapshot?.clientPhone as string | null) ?? q.client_phone,
    enquiry_reference: q.enquiry_reference,
    title: (snapshot?.title as string) || q.title,
    requested_service:
      (snapshot?.requestedService as string | null) ?? q.requested_service,
    project_description:
      (snapshot?.projectDescription as string | null) ?? q.project_description,
    scope_summary: (snapshot?.scopeSummary as string) || q.scope_summary,
    expected_timeline:
      (snapshot?.expectedTimeline as string | null) ?? q.expected_timeline,
    estimated_completion_date:
      (snapshot?.estimatedCompletionDate as string | null) ??
      q.estimated_completion_date,
    assumptions: (snapshot?.assumptions as string | null) ?? q.assumptions,
    exclusions: (snapshot?.exclusions as string | null) ?? q.exclusions,
    client_message: versionRow?.client_message || q.client_message,
    currency: (snapshot?.currency as string) || q.currency,
    subtotal_minor:
      typeof snapshot?.subtotalMinor === 'number'
        ? snapshot.subtotalMinor
        : q.subtotal_minor,
    discount_type: (snapshot?.discountType as string) || q.discount_type,
    discount_value:
      typeof snapshot?.discountValue === 'number'
        ? snapshot.discountValue
        : q.discount_value,
    discount_amount_minor:
      typeof snapshot?.discountAmountMinor === 'number'
        ? snapshot.discountAmountMinor
        : q.discount_amount_minor,
    tax_rate:
      typeof snapshot?.taxRate === 'number' ? snapshot.taxRate : q.tax_rate,
    tax_amount_minor:
      typeof snapshot?.taxAmountMinor === 'number'
        ? snapshot.taxAmountMinor
        : q.tax_amount_minor,
    total_amount_minor:
      typeof snapshot?.totalAmountMinor === 'number'
        ? snapshot.totalAmountMinor
        : q.total_amount_minor,
    payment_terms: paymentTerms,
    items: snapItems,
    studio,
  });

  return {
    buffer: pdfBuffer,
    downloadFileName: `${q.quote_number}-v${targetVersion}.pdf`,
    quoteNumber: q.quote_number,
    versionNumber: targetVersion,
  };
}

function buildVersionSnapshot(params: {
  q: Record<string, unknown>;
  items: ComputedLineItem[];
  paymentTerms: PdfPaymentTerms;
}) {
  return JSON.stringify({
    ...params.q,
    items: params.items,
    paymentTerms: params.paymentTerms,
  });
}

// Uses shared resolvePublicBaseUrl from ./originSecurity.ts

export function recordFirstClientViewIfNeeded(params: {
  quotationId: string;
  actorIdentity: string;
  ipAddress: string;
}): void {
  const db = getDb();
  const q = db
    .prepare(
      'SELECT id, quote_number, client_name, current_version, UPPER(status) AS status FROM quotations WHERE id = ?'
    )
    .get(params.quotationId) as
    | {
        id: string;
        quote_number: string;
        client_name: string;
        current_version: number;
        status: string;
      }
    | undefined;

  if (!q || q.status !== 'SENT') return;

  const nowIso = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    const info = db
      .prepare(
        `UPDATE quotations
         SET status = 'VIEWED',
             first_viewed_at = COALESCE(first_viewed_at, ?),
             updated_at = ?
         WHERE id = ? AND UPPER(status) = 'SENT'`
      )
      .run(nowIso, nowIso, q.id);

    if (info.changes > 0) {
      db.prepare(
        `INSERT INTO quotation_responses
           (id, quotation_id, version_number, action, message, actor_identity, ip_address, created_at)
         VALUES (?, ?, ?, 'VIEWED', 'Client opened quotation for review.', ?, ?, ?)`
      ).run(
        `qrs_${crypto.randomUUID()}`,
        q.id,
        q.current_version,
        params.actorIdentity,
        sanitizeLine(params.ipAddress, 80),
        nowIso
      );

      db.prepare(
        `INSERT INTO quotation_status_history
           (id, quotation_id, from_status, to_status, note, actor_type, actor_label, created_at)
         VALUES (?, ?, 'SENT', 'VIEWED', 'Client viewed quotation.', 'client', ?, ?)`
      ).run(`qsh_${crypto.randomUUID()}`, q.id, params.actorIdentity, nowIso);

      createNotification({
        recipientType: 'admin',
        type: 'quotation_viewed',
        title: `Quotation Viewed (${q.quote_number})`,
        message: `${q.client_name} opened quotation v${q.current_version}.`,
        entityType: 'quotation',
        entityId: q.id,
        createdAt: nowIso,
      });
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function processClientQuotationAccept(params: {
  quotation: QuotationRow;
  confirmed: boolean;
  noteRaw: unknown;
  actorIdentity: string;
  ipAddress: string;
}): {
  errorStatus?: number;
  error?: string;
  status?: 'APPROVED';
  acceptedVersion?: number;
  respondedAt?: string;
} {
  const q = params.quotation;
  const upperStatus = q.status.toUpperCase();
  if (upperStatus === 'APPROVED') {
    return {errorStatus: 409, error: 'This quotation has already been accepted.'};
  }
  if (upperStatus !== 'SENT' && upperStatus !== 'VIEWED') {
    return {
      errorStatus: 409,
      error: `Quotation in status ${upperStatus} cannot be accepted.`,
    };
  }
  if (!params.confirmed) {
    return {
      errorStatus: 400,
      error: 'Explicit acceptance confirmation is required.',
    };
  }

  const note =
    sanitizeMultiline(params.noteRaw, 500) ||
    `Accepted quotation v${q.current_version}.`;
  const nowIso = new Date().toISOString();

  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const updated = db
      .prepare(
        `UPDATE quotations
         SET status = 'APPROVED',
             accepted_version = current_version,
             responded_at = ?,
             updated_at = ?
         WHERE id = ? AND UPPER(status) IN ('SENT', 'VIEWED')`
      )
      .run(nowIso, nowIso, q.id);

    if (updated.changes === 0) {
      db.exec('ROLLBACK');
      return {errorStatus: 409, error: 'Quotation was already updated.'};
    }

    db.prepare(
      `INSERT INTO quotation_responses
         (id, quotation_id, version_number, action, message, actor_identity, ip_address, created_at)
       VALUES (?, ?, ?, 'APPROVED', ?, ?, ?, ?)`
    ).run(
      `qrs_${crypto.randomUUID()}`,
      q.id,
      q.current_version,
      note,
      params.actorIdentity,
      sanitizeLine(params.ipAddress, 80),
      nowIso
    );

    db.prepare(
      `INSERT INTO quotation_status_history
         (id, quotation_id, from_status, to_status, note, actor_type, actor_label, created_at)
       VALUES (?, ?, ?, 'APPROVED', ?, 'client', ?, ?)`
    ).run(
      `qsh_${crypto.randomUUID()}`,
      q.id,
      upperStatus,
      note,
      params.actorIdentity,
      nowIso
    );

    createNotification({
      recipientType: 'admin',
      type: 'quotation_approved',
      title: `Quotation Accepted (${q.quote_number})`,
      message: `${q.client_name} accepted quotation v${q.current_version}.`,
      entityType: 'quotation',
      entityId: q.id,
      createdAt: nowIso,
    });

    if (q.enquiry_id) {
      db.prepare(
        "UPDATE enquiries SET status = 'APPROVED', updated_at = ? WHERE id = ?"
      ).run(nowIso, q.enquiry_id);
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    status: 'APPROVED',
    acceptedVersion: q.current_version,
    respondedAt: nowIso,
  };
}

export function processClientQuotationRevision(params: {
  quotation: QuotationRow;
  messageRaw: unknown;
  actorIdentity: string;
  ipAddress: string;
}): {
  errorStatus?: number;
  error?: string;
  status?: 'REVISION_REQUESTED';
  respondedAt?: string;
} {
  const q = params.quotation;
  const upperStatus = q.status.toUpperCase();
  if (upperStatus !== 'SENT' && upperStatus !== 'VIEWED') {
    return {
      errorStatus: 409,
      error: `Quotation in status ${upperStatus} cannot accept a revision request right now.`,
    };
  }

  const message = sanitizeMultiline(params.messageRaw, 1500);
  if (message.length < 5) {
    return {
      errorStatus: 400,
      error: 'Please enter revision details (at least 5 characters).',
    };
  }

  const nowIso = new Date().toISOString();
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `UPDATE quotations
       SET status = 'REVISION_REQUESTED',
           responded_at = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(nowIso, nowIso, q.id);

    db.prepare(
      `INSERT INTO quotation_responses
         (id, quotation_id, version_number, action, message, actor_identity, ip_address, created_at)
       VALUES (?, ?, ?, 'REVISION_REQUESTED', ?, ?, ?, ?)`
    ).run(
      `qrs_${crypto.randomUUID()}`,
      q.id,
      q.current_version,
      message,
      params.actorIdentity,
      sanitizeLine(params.ipAddress, 80),
      nowIso
    );

    db.prepare(
      `INSERT INTO quotation_status_history
         (id, quotation_id, from_status, to_status, note, actor_type, actor_label, created_at)
       VALUES (?, ?, ?, 'REVISION_REQUESTED', ?, 'client', ?, ?)`
    ).run(
      `qsh_${crypto.randomUUID()}`,
      q.id,
      upperStatus,
      message,
      params.actorIdentity,
      nowIso
    );

    createNotification({
      recipientType: 'admin',
      type: 'quotation_revision',
      title: `Revision Requested (${q.quote_number})`,
      message: `${q.client_name} requested changes on v${q.current_version}: "${message.slice(0, 110)}"`,
      entityType: 'quotation',
      entityId: q.id,
      createdAt: nowIso,
    });

    if (q.enquiry_id) {
      db.prepare(
        "UPDATE enquiries SET status = 'IN_DISCUSSION', updated_at = ? WHERE id = ?"
      ).run(nowIso, q.enquiry_id);
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    status: 'REVISION_REQUESTED',
    respondedAt: nowIso,
  };
}

export function processClientQuotationReject(params: {
  quotation: QuotationRow;
  reasonRaw: unknown;
  actorIdentity: string;
  ipAddress: string;
}): {
  errorStatus?: number;
  error?: string;
  status?: 'REJECTED';
  respondedAt?: string;
} {
  const q = params.quotation;
  const upperStatus = q.status.toUpperCase();
  if (
    upperStatus !== 'SENT' &&
    upperStatus !== 'VIEWED' &&
    upperStatus !== 'REVISION_REQUESTED'
  ) {
    return {
      errorStatus: 409,
      error: `Quotation in status ${upperStatus} cannot be rejected.`,
    };
  }

  const reason = sanitizeMultiline(params.reasonRaw, 1500);
  if (reason.length < 3) {
    return {
      errorStatus: 400,
      error: 'Please provide a brief rejection reason.',
    };
  }

  const nowIso = new Date().toISOString();
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `UPDATE quotations
       SET status = 'REJECTED',
           responded_at = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(nowIso, nowIso, q.id);

    db.prepare(
      `INSERT INTO quotation_responses
         (id, quotation_id, version_number, action, message, actor_identity, ip_address, created_at)
       VALUES (?, ?, ?, 'REJECTED', ?, ?, ?, ?)`
    ).run(
      `qrs_${crypto.randomUUID()}`,
      q.id,
      q.current_version,
      reason,
      params.actorIdentity,
      sanitizeLine(params.ipAddress, 80),
      nowIso
    );

    db.prepare(
      `INSERT INTO quotation_status_history
         (id, quotation_id, from_status, to_status, note, actor_type, actor_label, created_at)
       VALUES (?, ?, ?, 'REJECTED', ?, 'client', ?, ?)`
    ).run(
      `qsh_${crypto.randomUUID()}`,
      q.id,
      upperStatus,
      reason,
      params.actorIdentity,
      nowIso
    );

    createNotification({
      recipientType: 'admin',
      type: 'quotation_rejected',
      title: `Quotation Rejected (${q.quote_number})`,
      message: `${q.client_name} declined v${q.current_version}: "${reason.slice(0, 110)}"`,
      entityType: 'quotation',
      entityId: q.id,
      createdAt: nowIso,
    });

    if (q.enquiry_id) {
      db.prepare(
        "UPDATE enquiries SET status = 'REJECTED', updated_at = ? WHERE id = ?"
      ).run(nowIso, q.enquiry_id);
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    status: 'REJECTED',
    respondedAt: nowIso,
  };
}

export function createAdminQuotationRouter(): Router {
  const router = Router();

  // LIST + DASHBOARD STATS + FILTERS
  router.get('/', (req: AuthenticatedAdminRequest, res: Response) => {
    expireOutdatedQuotations();
    const db = getDb();

    const q = sanitizeLine(req.query.q, 120).toLowerCase();
    const status = sanitizeLine(req.query.status, 40).toUpperCase();
    const enquiryIdFilter = sanitizeLine(req.query.enquiryId, 80);
    const createdFrom = sanitizeLine(req.query.createdFrom, 30);
    const createdTo = sanitizeLine(req.query.createdTo, 30);
    const expiresBefore = sanitizeLine(req.query.expiresBefore, 30);

    const conditions: string[] = [];
    const params: string[] = [];

    if (q) {
      conditions.push(
        `(LOWER(quote_number) LIKE ? OR LOWER(client_name) LIKE ? OR LOWER(client_email) LIKE ? OR LOWER(title) LIKE ? OR LOWER(COALESCE(enquiry_reference, '')) LIKE ?)`
      );
      const pat = `%${q}%`;
      params.push(pat, pat, pat, pat, pat);
    }

    if (status && status !== 'ALL' && VALID_QUOTATION_STATUS_SET.has(status)) {
      conditions.push('UPPER(status) = ?');
      params.push(status);
    }

    if (enquiryIdFilter) {
      conditions.push('(enquiry_id = ? OR UPPER(enquiry_reference) = UPPER(?))');
      params.push(enquiryIdFilter, enquiryIdFilter);
    }

    if (createdFrom && /^\d{4}-\d{2}-\d{2}$/.test(createdFrom)) {
      conditions.push('created_at >= ?');
      params.push(`${createdFrom}T00:00:00.000Z`);
    }

    if (createdTo && /^\d{4}-\d{2}-\d{2}$/.test(createdTo)) {
      conditions.push('created_at <= ?');
      params.push(`${createdTo}T23:59:59.999Z`);
    }

    if (expiresBefore && /^\d{4}-\d{2}-\d{2}$/.test(expiresBefore)) {
      conditions.push(
        "valid_until IS NOT NULL AND valid_until != '' AND valid_until <= ?"
      );
      params.push(expiresBefore);
    }

    const whereSql =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const quotations = db
      .prepare(
        `SELECT
           id, quote_number, client_id, enquiry_id, enquiry_reference,
           current_version, client_name, client_company, client_email,
           title, requested_service, currency,
           subtotal_minor, discount_amount_minor, tax_amount_minor, total_amount_minor,
           valid_until, UPPER(status) AS status,
           pdf_mode, pdf_original_name, pdf_size_bytes,
           client_message, submitted_by_email, submitted_at,
           sent_at, first_viewed_at, responded_at, accepted_version,
           created_at, updated_at,
           (SELECT COUNT(*) FROM messages m WHERE m.quotation_id = quotations.id) AS total_messages,
           (SELECT COUNT(*) FROM messages m WHERE m.quotation_id = quotations.id AND m.sender_type = 'client' AND m.read_by_admin = 0) AS unread_client_messages
         FROM quotations
         ${whereSql}
         ORDER BY created_at DESC
         LIMIT 200`
      )
      .all(...params);

    const stats = db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN UPPER(status) = 'DRAFT' THEN 1 ELSE 0 END) AS draft,
           SUM(CASE WHEN UPPER(status) IN ('SENT', 'VIEWED') THEN 1 ELSE 0 END) AS sent,
           SUM(CASE WHEN UPPER(status) IN ('SENT', 'VIEWED') THEN 1 ELSE 0 END) AS pendingClientResponse,
           SUM(CASE WHEN UPPER(status) = 'APPROVED' THEN 1 ELSE 0 END) AS approved,
           SUM(CASE WHEN UPPER(status) = 'REJECTED' THEN 1 ELSE 0 END) AS rejected,
           SUM(CASE WHEN UPPER(status) = 'REVISION_REQUESTED' THEN 1 ELSE 0 END) AS revisionRequested
         FROM quotations`
      )
      .get() as Record<string, number | null>;

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      maxPdfMb: getMaxQuotationPdfMb(),
      stats: {
        total: stats.total || 0,
        draft: stats.draft || 0,
        sent: stats.sent || 0,
        pendingClientResponse: stats.pendingClientResponse || 0,
        approved: stats.approved || 0,
        rejected: stats.rejected || 0,
        revisionRequested: stats.revisionRequested || 0,
      },
      quotations,
    });
  });

  // DOWNLOAD QUOTATION DISCUSSION ATTACHMENT (registered BEFORE /:id!)
  router.get(
    '/attachments/:attachmentId',
    (req: AuthenticatedAdminRequest, res: Response) => {
      serveQuotationAttachmentById({
        res,
        attachmentId: req.params.attachmentId,
      });
    }
  );

  // CREATE DRAFT QUOTATION (GENERATED OR UPLOADED PDF, optionally from enquiryId)
  router.post('/', (req: AuthenticatedAdminRequest, res: Response) => {
    const db = getDb();
    const body = (req.body ?? {}) as Record<string, unknown>;

    let enquiryId = sanitizeLine(body.enquiryId, 80) || null;
    let clientId = sanitizeLine(body.clientId, 80) || null;
    let enquiryRef = sanitizeLine(body.enquiryReference, 80) || null;

    if (enquiryId) {
      const enq = db
        .prepare(
          'SELECT id, reference_id, client_id FROM enquiries WHERE id = ? OR reference_id = ?'
        )
        .get(enquiryId, enquiryId) as
        | {id: string; reference_id: string; client_id: string | null}
        | undefined;
      if (!enq) {
        res.status(404).json({error: 'Linked enquiry not found.'});
        return;
      }
      enquiryId = enq.id;
      enquiryRef = enq.reference_id;
      if (!clientId && enq.client_id) {
        clientId = enq.client_id;
      }
    }

    const pdfMode =
      sanitizeLine(body.pdfMode, 20).toUpperCase() === 'UPLOADED'
        ? 'UPLOADED'
        : 'GENERATED';

    const clientName = sanitizeLine(body.clientName, 120);
    const clientCompany = sanitizeLine(body.clientCompany, 160) || null;
    const clientEmail = sanitizeLine(body.clientEmail, 160).toLowerCase();
    const clientPhone = sanitizeLine(body.clientPhone, 40) || null;
    const title = sanitizeLine(body.title, 180);
    const requestedService = sanitizeLine(body.requestedService, 140) || null;
    const projectDescription =
      sanitizeMultiline(body.projectDescription, 3000) || null;
    const rawScopeSummary = sanitizeMultiline(body.scopeSummary, 4000);
    const expectedTimeline = sanitizeLine(body.expectedTimeline, 120) || null;
    const estimatedCompletionDate =
      sanitizeLine(body.estimatedCompletionDate, 30) || null;
    const assumptions = sanitizeMultiline(body.assumptions, 2000) || null;
    const exclusions = sanitizeMultiline(body.exclusions, 2000) || null;
    const validUntil = sanitizeLine(body.validUntil, 30) || null;
    const clientMessage = sanitizeMultiline(body.clientMessage, 2000) || null;
    const internalNotes = sanitizeMultiline(body.internalNotes, 2000) || null;

    const rawCurrency = sanitizeLine(body.currency, 10).toUpperCase() || 'INR';
    const currency = ALLOWED_CURRENCIES.has(rawCurrency) ? rawCurrency : 'INR';

    if (clientName.length < 2) {
      res.status(400).json({error: 'Client name is required.'});
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail)) {
      res.status(400).json({error: 'Valid client email is required.'});
      return;
    }
    if (title.length < 3) {
      res.status(400).json({error: 'Project / quotation title is required.'});
      return;
    }
    if (pdfMode === 'GENERATED' && rawScopeSummary.length < 10) {
      res.status(400).json({error: 'Project scope summary is required.'});
      return;
    }
    if (validUntil && !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) {
      res
        .status(400)
        .json({error: 'Valid Until date must use YYYY-MM-DD format.'});
      return;
    }

    let uploadedPdfInfo: SavedQuotationPdfInfo | null = null;
    if (body.uploadedPdf && typeof body.uploadedPdf === 'object') {
      const pdfRes = validateAndSaveQuotationPdfUpload(
        body.uploadedPdf as UploadedPdfPayload
      );
      if (pdfRes.error || !pdfRes.pdf) {
        res.status(400).json({error: pdfRes.error || 'Invalid PDF upload.'});
        return;
      }
      uploadedPdfInfo = pdfRes.pdf;
    } else if (pdfMode === 'UPLOADED') {
      res.status(400).json({
        error: 'Please upload a valid .pdf quotation file.',
      });
      return;
    }

    const pricing = computeQuotationPricing({
      items: body.items,
      discountType: body.discountType,
      discountValue: body.discountValue,
      taxRate: body.taxRate,
      allowEmptyItems: pdfMode === 'UPLOADED',
      quotedTotal: body.quotedTotal,
    });
    if (pricing.error || !pricing.items) {
      if (uploadedPdfInfo) {
        deleteStoredQuotationPdfIfUnreferenced(db, uploadedPdfInfo.storedName);
      }
      res.status(400).json({error: pricing.error || 'Invalid line items.'});
      return;
    }

    const scopeSummary =
      rawScopeSummary ||
      (uploadedPdfInfo
        ? `Prepared quotation PDF attached (${uploadedPdfInfo.originalName}).`
        : '');

    const paymentTerms = parsePaymentTerms(body.paymentTerms);
    const nowIso = new Date().toISOString();
    const quotationId = `quo_${crypto.randomUUID()}`;
    let quoteNumber = '';

    db.exec('BEGIN IMMEDIATE');
    try {
      if (!clientId) {
        const matchedClient = db
          .prepare('SELECT id FROM clients WHERE email = ?')
          .get(clientEmail) as {id: string} | undefined;
        if (matchedClient) {
          clientId = matchedClient.id;
        } else {
          clientId = `cli_${crypto.randomUUID()}`;
          db.prepare(
            `INSERT INTO clients (id, full_name, email, phone, company, notes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`
          ).run(
            clientId,
            clientName,
            clientEmail,
            clientPhone,
            clientCompany,
            nowIso,
            nowIso
          );
        }
      }

      quoteNumber = generateNextQuoteNumber();

      db.prepare(
        `INSERT INTO quotations (
           id, quote_number, client_id, enquiry_id, enquiry_reference, current_version,
           client_name, client_company, client_email, client_phone,
           title, requested_service, project_description, scope_summary, deliverables_json,
           expected_timeline, estimated_completion_date, assumptions, exclusions,
           amount, currency, timeline,
           subtotal_minor, discount_type, discount_value, discount_amount_minor,
           tax_rate, tax_amount_minor, total_amount_minor,
           payment_terms_json, valid_until, status,
           pdf_mode, pdf_original_name, pdf_stored_name, pdf_mime_type, pdf_size_bytes, pdf_sha256,
           client_message, internal_notes,
           created_by_admin_id, created_at, updated_at
         ) VALUES (
           ?, ?, ?, ?, ?, 1,
           ?, ?, ?, ?,
           ?, ?, ?, ?, ?,
           ?, ?, ?, ?,
           ?, ?, ?,
           ?, ?, ?, ?,
           ?, ?, ?,
           ?, ?, 'DRAFT',
           ?, ?, ?, ?, ?, ?,
           ?, ?,
           ?, ?, ?
         )`
      ).run(
        quotationId,
        quoteNumber,
        clientId,
        enquiryId,
        enquiryRef,
        clientName,
        clientCompany,
        clientEmail,
        clientPhone,
        title,
        requestedService,
        projectDescription,
        scopeSummary,
        JSON.stringify(pricing.items),
        expectedTimeline,
        estimatedCompletionDate,
        assumptions,
        exclusions,
        pricing.totalAmountMinor! / 100,
        currency,
        expectedTimeline || 'Custom Schedule',
        pricing.subtotalMinor!,
        pricing.discountType!,
        pricing.discountValue!,
        pricing.discountAmountMinor!,
        pricing.taxRate!,
        pricing.taxAmountMinor!,
        pricing.totalAmountMinor!,
        JSON.stringify(paymentTerms),
        validUntil,
        pdfMode,
        uploadedPdfInfo?.originalName ?? null,
        uploadedPdfInfo?.storedName ?? null,
        uploadedPdfInfo?.mimeType ?? null,
        uploadedPdfInfo?.sizeBytes ?? null,
        uploadedPdfInfo?.sha256 ?? null,
        clientMessage,
        internalNotes,
        req.admin?.id ? getWritableAdminId(req) : null,
        nowIso,
        nowIso
      );

      for (const item of pricing.items) {
        db.prepare(
          `INSERT INTO quotation_items
             (id, quotation_id, version_number, sort_order, name, description, quantity, unit_price_minor, line_total_minor, created_at)
           VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `qit_${crypto.randomUUID()}`,
          quotationId,
          item.sortOrder,
          item.name,
          item.description,
          item.quantity,
          item.unitPriceMinor,
          item.lineTotalMinor,
          nowIso
        );
      }

      const snapshotJson = buildVersionSnapshot({
        q: {
          quoteNumber,
          versionNumber: 1,
          pdfMode,
          clientName,
          clientCompany,
          clientEmail,
          clientPhone,
          title,
          requestedService,
          projectDescription,
          scopeSummary,
          expectedTimeline,
          estimatedCompletionDate,
          assumptions,
          exclusions,
          currency,
          subtotalMinor: pricing.subtotalMinor!,
          discountType: pricing.discountType!,
          discountValue: pricing.discountValue!,
          discountAmountMinor: pricing.discountAmountMinor!,
          taxRate: pricing.taxRate!,
          taxAmountMinor: pricing.taxAmountMinor!,
          totalAmountMinor: pricing.totalAmountMinor!,
          validUntil,
        },
        items: pricing.items,
        paymentTerms,
      });

      db.prepare(
        `INSERT INTO quotation_versions
           (id, quotation_id, version_number, snapshot_json, change_summary,
            pdf_mode, pdf_original_name, pdf_stored_name, pdf_mime_type, pdf_size_bytes, pdf_sha256,
            client_message, internal_notes,
            created_by_admin_id, created_by_email, created_at)
         VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `qvr_${crypto.randomUUID()}`,
        quotationId,
        snapshotJson,
        pdfMode === 'UPLOADED'
          ? `Initial uploaded quotation PDF (${uploadedPdfInfo?.originalName || 'quotation.pdf'})`
          : 'Initial draft created',
        pdfMode,
        uploadedPdfInfo?.originalName ?? null,
        uploadedPdfInfo?.storedName ?? null,
        uploadedPdfInfo?.mimeType ?? null,
        uploadedPdfInfo?.sizeBytes ?? null,
        uploadedPdfInfo?.sha256 ?? null,
        clientMessage,
        internalNotes,
        getWritableAdminId(req),
        req.admin?.email ?? null,
        nowIso
      );

      db.prepare(
        `INSERT INTO quotation_status_history
           (id, quotation_id, from_status, to_status, note, actor_type, actor_label, created_at)
         VALUES (?, ?, NULL, 'DRAFT', ?, 'admin', ?, ?)`
      ).run(
        `qsh_${crypto.randomUUID()}`,
        quotationId,
        pdfMode === 'UPLOADED'
          ? `Uploaded quotation PDF draft created (${uploadedPdfInfo?.originalName || 'quotation.pdf'}).`
          : 'Initial quotation draft created.',
        req.admin?.email ?? 'admin',
        nowIso
      );

      if (enquiryId) {
        db.prepare(
          `UPDATE enquiries
           SET status = CASE WHEN UPPER(status) = 'NEW' OR UPPER(status) = 'REVIEWED' THEN 'QUOTATION_PENDING' ELSE status END,
               updated_at = ?
           WHERE id = ?`
        ).run(nowIso, enquiryId);
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      if (uploadedPdfInfo) {
        deleteStoredQuotationPdfIfUnreferenced(db, uploadedPdfInfo.storedName);
      }
      throw err;
    }

    const created = db
      .prepare('SELECT * FROM quotations WHERE id = ?')
      .get(quotationId);

    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json({quotation: created});
  });

  // GET SINGLE QUOTATION DETAIL + ITEMS + VERSIONS + RESPONSES + HISTORY + MESSAGES
  router.get('/:id', (req: AuthenticatedAdminRequest, res: Response) => {
    expireOutdatedQuotations();
    const db = getDb();
    const id = sanitizeLine(req.params.id, 80);

    const quotation = db
      .prepare('SELECT * FROM quotations WHERE id = ? OR quote_number = ?')
      .get(id, id) as QuotationRow | undefined;

    if (!quotation) {
      res.status(404).json({error: 'Quotation not found.'});
      return;
    }

    const items = db
      .prepare(
        `SELECT id, version_number, sort_order, name, description, quantity, unit_price_minor, line_total_minor
         FROM quotation_items
         WHERE quotation_id = ? AND version_number = ?
         ORDER BY sort_order ASC`
      )
      .all(quotation.id, quotation.current_version);

    const versions = db
      .prepare(
        `SELECT id, version_number, snapshot_json, change_summary,
                pdf_mode, pdf_original_name, pdf_size_bytes, client_message,
                internal_notes, submitted_by_email, submitted_at, created_by_email, created_at
         FROM quotation_versions
         WHERE quotation_id = ?
         ORDER BY version_number DESC`
      )
      .all(quotation.id);

    const responses = db
      .prepare(
        `SELECT id, version_number, action, message, actor_identity, created_at
         FROM quotation_responses
         WHERE quotation_id = ?
         ORDER BY created_at DESC`
      )
      .all(quotation.id);

    const statusHistory = db
      .prepare(
        `SELECT id, from_status, to_status, note, actor_type, actor_label, created_at
         FROM quotation_status_history
         WHERE quotation_id = ?
         ORDER BY created_at DESC`
      )
      .all(quotation.id);

    const activeTokenCount = (
      db
        .prepare(
          `SELECT COUNT(*) AS cnt
           FROM quotation_access_tokens
           WHERE quotation_id = ? AND revoked_at IS NULL AND expires_at > ?`
        )
        .get(quotation.id, new Date().toISOString()) as {cnt: number}
    ).cnt;

    const messages = getQuotationDiscussionMessages({
      quotationId: quotation.id,
      viewer: 'admin',
      downloadPrefix: '/api/admin/quotations/attachments',
      markAsRead: false,
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      maxPdfMb: getMaxQuotationPdfMb(),
      quotation,
      items,
      versions,
      responses,
      statusHistory,
      messages,
      hasActiveClientLink: activeTokenCount > 0,
    });
  });

  // UPLOAD / REPLACE PDF ON A DRAFT QUOTATION
  router.post(
    '/:id/upload-pdf',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const id = sanitizeLine(req.params.id, 80);
      const existing = db
        .prepare('SELECT * FROM quotations WHERE id = ?')
        .get(id) as QuotationRow | undefined;

      if (!existing) {
        res.status(404).json({error: 'Quotation not found.'});
        return;
      }
      if (existing.status.toUpperCase() !== 'DRAFT') {
        res.status(409).json({
          error:
            'Only DRAFT quotations can replace their PDF directly. Create a new revision to attach an updated PDF.',
        });
        return;
      }

      const body = (req.body ?? {}) as UploadedPdfPayload;
      const pdfRes = validateAndSaveQuotationPdfUpload(body);
      if (pdfRes.error || !pdfRes.pdf) {
        res.status(400).json({error: pdfRes.error || 'Invalid PDF upload.'});
        return;
      }

      const previousStored = existing.pdf_stored_name;
      const nowIso = new Date().toISOString();

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          `UPDATE quotations
           SET pdf_mode = 'UPLOADED',
               pdf_original_name = ?,
               pdf_stored_name = ?,
               pdf_mime_type = ?,
               pdf_size_bytes = ?,
               pdf_sha256 = ?,
               updated_at = ?
           WHERE id = ?`
        ).run(
          pdfRes.pdf.originalName,
          pdfRes.pdf.storedName,
          pdfRes.pdf.mimeType,
          pdfRes.pdf.sizeBytes,
          pdfRes.pdf.sha256,
          nowIso,
          existing.id
        );

        db.prepare(
          `UPDATE quotation_versions
           SET pdf_mode = 'UPLOADED',
               pdf_original_name = ?,
               pdf_stored_name = ?,
               pdf_mime_type = ?,
               pdf_size_bytes = ?,
               pdf_sha256 = ?
           WHERE quotation_id = ? AND version_number = ?`
        ).run(
          pdfRes.pdf.originalName,
          pdfRes.pdf.storedName,
          pdfRes.pdf.mimeType,
          pdfRes.pdf.sizeBytes,
          pdfRes.pdf.sha256,
          existing.id,
          existing.current_version
        );

        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        deleteStoredQuotationPdfIfUnreferenced(db, pdfRes.pdf.storedName);
        throw err;
      }

      if (previousStored && previousStored !== pdfRes.pdf.storedName) {
        deleteStoredQuotationPdfIfUnreferenced(db, previousStored);
      }

      const updated = db
        .prepare('SELECT * FROM quotations WHERE id = ?')
        .get(existing.id);

      res.setHeader('Cache-Control', 'no-store');
      res.json({quotation: updated});
    }
  );

  // REMOVE UPLOADED PDF FROM A DRAFT QUOTATION (reverts draft back to GENERATED mode)
  router.delete(
    '/:id/upload-pdf',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const id = sanitizeLine(req.params.id, 80);
      const existing = db
        .prepare('SELECT * FROM quotations WHERE id = ?')
        .get(id) as QuotationRow | undefined;

      if (!existing) {
        res.status(404).json({error: 'Quotation not found.'});
        return;
      }
      if (existing.status.toUpperCase() !== 'DRAFT') {
        res.status(409).json({
          error: 'Only DRAFT quotations can remove their attached PDF.',
        });
        return;
      }

      const previousStored = existing.pdf_stored_name;
      const nowIso = new Date().toISOString();

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          `UPDATE quotations
           SET pdf_mode = 'GENERATED',
               pdf_original_name = NULL,
               pdf_stored_name = NULL,
               pdf_mime_type = NULL,
               pdf_size_bytes = NULL,
               pdf_sha256 = NULL,
               updated_at = ?
           WHERE id = ?`
        ).run(nowIso, existing.id);

        db.prepare(
          `UPDATE quotation_versions
           SET pdf_mode = 'GENERATED',
               pdf_original_name = NULL,
               pdf_stored_name = NULL,
               pdf_mime_type = NULL,
               pdf_size_bytes = NULL,
               pdf_sha256 = NULL
           WHERE quotation_id = ? AND version_number = ?`
        ).run(existing.id, existing.current_version);

        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      if (previousStored) {
        deleteStoredQuotationPdfIfUnreferenced(db, previousStored);
      }

      const updated = db
        .prepare('SELECT * FROM quotations WHERE id = ?')
        .get(existing.id);

      res.setHeader('Cache-Control', 'no-store');
      res.json({quotation: updated});
    }
  );

  // UPDATE DRAFT QUOTATION ONLY (never overwrites sent versions)
  router.put('/:id', (req: AuthenticatedAdminRequest, res: Response) => {
    const db = getDb();
    const id = sanitizeLine(req.params.id, 80);
    const existing = db
      .prepare('SELECT * FROM quotations WHERE id = ?')
      .get(id) as QuotationRow | undefined;

    if (!existing) {
      res.status(404).json({error: 'Quotation not found.'});
      return;
    }

    if (existing.status.toUpperCase() !== 'DRAFT') {
      res.status(409).json({
        error:
          'Sent or finalized quotations cannot be edited directly. Create a new quotation revision to preserve version history.',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const pdfMode =
      body.pdfMode !== undefined
        ? sanitizeLine(body.pdfMode, 20).toUpperCase() === 'UPLOADED'
          ? 'UPLOADED'
          : 'GENERATED'
        : existing.pdf_mode === 'UPLOADED'
          ? 'UPLOADED'
          : 'GENERATED';

    const clientName = sanitizeLine(body.clientName, 120);
    const clientCompany = sanitizeLine(body.clientCompany, 160) || null;
    const clientEmail = sanitizeLine(body.clientEmail, 160).toLowerCase();
    const clientPhone = sanitizeLine(body.clientPhone, 40) || null;
    const title = sanitizeLine(body.title, 180);
    const requestedService = sanitizeLine(body.requestedService, 140) || null;
    const projectDescription =
      sanitizeMultiline(body.projectDescription, 3000) || null;
    const rawScopeSummary = sanitizeMultiline(body.scopeSummary, 4000);
    const expectedTimeline = sanitizeLine(body.expectedTimeline, 120) || null;
    const estimatedCompletionDate =
      sanitizeLine(body.estimatedCompletionDate, 30) || null;
    const assumptions = sanitizeMultiline(body.assumptions, 2000) || null;
    const exclusions = sanitizeMultiline(body.exclusions, 2000) || null;
    const validUntil = sanitizeLine(body.validUntil, 30) || null;
    const clientMessage =
      body.clientMessage !== undefined
        ? sanitizeMultiline(body.clientMessage, 2000) || null
        : existing.client_message;
    const internalNotes =
      body.internalNotes !== undefined
        ? sanitizeMultiline(body.internalNotes, 2000) || null
        : existing.internal_notes;

    const rawCurrency = sanitizeLine(body.currency, 10).toUpperCase() || 'INR';
    const currency = ALLOWED_CURRENCIES.has(rawCurrency) ? rawCurrency : 'INR';

    if (
      clientName.length < 2 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail)
    ) {
      res.status(400).json({error: 'Valid client name and email are required.'});
      return;
    }
    if (title.length < 3) {
      res.status(400).json({error: 'Project / quotation title is required.'});
      return;
    }
    if (pdfMode === 'GENERATED' && rawScopeSummary.length < 10) {
      res.status(400).json({error: 'Project scope summary is required.'});
      return;
    }
    if (validUntil && !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) {
      res
        .status(400)
        .json({error: 'Valid Until date must use YYYY-MM-DD format.'});
      return;
    }

    let uploadedPdfInfo: SavedQuotationPdfInfo | null = null;
    let shouldClearStoredPdf = pdfMode === 'GENERATED';

    if (body.uploadedPdf && typeof body.uploadedPdf === 'object') {
      const pdfRes = validateAndSaveQuotationPdfUpload(
        body.uploadedPdf as UploadedPdfPayload
      );
      if (pdfRes.error || !pdfRes.pdf) {
        res.status(400).json({error: pdfRes.error || 'Invalid PDF upload.'});
        return;
      }
      uploadedPdfInfo = pdfRes.pdf;
      shouldClearStoredPdf = false;
    } else if (pdfMode === 'UPLOADED' && !existing.pdf_stored_name) {
      res.status(400).json({
        error: 'Please upload a valid .pdf quotation file.',
      });
      return;
    }

    const pricing = computeQuotationPricing({
      items: body.items,
      discountType: body.discountType,
      discountValue: body.discountValue,
      taxRate: body.taxRate,
      allowEmptyItems: pdfMode === 'UPLOADED',
      quotedTotal: body.quotedTotal,
    });
    if (pricing.error || !pricing.items) {
      if (uploadedPdfInfo) {
        deleteStoredQuotationPdfIfUnreferenced(db, uploadedPdfInfo.storedName);
      }
      res.status(400).json({error: pricing.error || 'Invalid line items.'});
      return;
    }

    const nextPdfOriginalName = uploadedPdfInfo
      ? uploadedPdfInfo.originalName
      : shouldClearStoredPdf
        ? null
        : existing.pdf_original_name;
    const nextPdfStoredName = uploadedPdfInfo
      ? uploadedPdfInfo.storedName
      : shouldClearStoredPdf
        ? null
        : existing.pdf_stored_name;
    const nextPdfMimeType = uploadedPdfInfo
      ? uploadedPdfInfo.mimeType
      : shouldClearStoredPdf
        ? null
        : existing.pdf_mime_type;
    const nextPdfSizeBytes = uploadedPdfInfo
      ? uploadedPdfInfo.sizeBytes
      : shouldClearStoredPdf
        ? null
        : existing.pdf_size_bytes;
    const nextPdfSha256 = uploadedPdfInfo
      ? uploadedPdfInfo.sha256
      : shouldClearStoredPdf
        ? null
        : existing.pdf_sha256;

    const scopeSummary =
      rawScopeSummary ||
      (nextPdfOriginalName
        ? `Prepared quotation PDF attached (${nextPdfOriginalName}).`
        : existing.scope_summary);

    const paymentTerms = parsePaymentTerms(body.paymentTerms);
    const nowIso = new Date().toISOString();
    const previousStored = existing.pdf_stored_name;

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `UPDATE quotations
         SET client_name = ?, client_company = ?, client_email = ?, client_phone = ?,
             title = ?, requested_service = ?, project_description = ?, scope_summary = ?,
             deliverables_json = ?, expected_timeline = ?, estimated_completion_date = ?,
             assumptions = ?, exclusions = ?, amount = ?, currency = ?, timeline = ?,
             subtotal_minor = ?, discount_type = ?, discount_value = ?, discount_amount_minor = ?,
             tax_rate = ?, tax_amount_minor = ?, total_amount_minor = ?,
             payment_terms_json = ?, valid_until = ?,
             pdf_mode = ?, pdf_original_name = ?, pdf_stored_name = ?, pdf_mime_type = ?, pdf_size_bytes = ?, pdf_sha256 = ?,
             client_message = ?, internal_notes = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(
        clientName,
        clientCompany,
        clientEmail,
        clientPhone,
        title,
        requestedService,
        projectDescription,
        scopeSummary,
        JSON.stringify(pricing.items),
        expectedTimeline,
        estimatedCompletionDate,
        assumptions,
        exclusions,
        pricing.totalAmountMinor! / 100,
        currency,
        expectedTimeline || 'Custom Schedule',
        pricing.subtotalMinor!,
        pricing.discountType!,
        pricing.discountValue!,
        pricing.discountAmountMinor!,
        pricing.taxRate!,
        pricing.taxAmountMinor!,
        pricing.totalAmountMinor!,
        JSON.stringify(paymentTerms),
        validUntil,
        pdfMode,
        nextPdfOriginalName,
        nextPdfStoredName,
        nextPdfMimeType,
        nextPdfSizeBytes,
        nextPdfSha256,
        clientMessage,
        internalNotes,
        nowIso,
        existing.id
      );

      db.prepare(
        'DELETE FROM quotation_items WHERE quotation_id = ? AND version_number = ?'
      ).run(existing.id, existing.current_version);

      for (const item of pricing.items) {
        db.prepare(
          `INSERT INTO quotation_items
             (id, quotation_id, version_number, sort_order, name, description, quantity, unit_price_minor, line_total_minor, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `qit_${crypto.randomUUID()}`,
          existing.id,
          existing.current_version,
          item.sortOrder,
          item.name,
          item.description,
          item.quantity,
          item.unitPriceMinor,
          item.lineTotalMinor,
          nowIso
        );
      }

      const snapshotJson = buildVersionSnapshot({
        q: {
          quoteNumber: existing.quote_number,
          versionNumber: existing.current_version,
          pdfMode,
          clientName,
          clientCompany,
          clientEmail,
          clientPhone,
          title,
          requestedService,
          projectDescription,
          scopeSummary,
          expectedTimeline,
          estimatedCompletionDate,
          assumptions,
          exclusions,
          currency,
          subtotalMinor: pricing.subtotalMinor!,
          discountType: pricing.discountType!,
          discountValue: pricing.discountValue!,
          discountAmountMinor: pricing.discountAmountMinor!,
          taxRate: pricing.taxRate!,
          taxAmountMinor: pricing.taxAmountMinor!,
          totalAmountMinor: pricing.totalAmountMinor!,
          validUntil,
        },
        items: pricing.items,
        paymentTerms,
      });

      db.prepare(
        `UPDATE quotation_versions
         SET snapshot_json = ?,
             pdf_mode = ?,
             pdf_original_name = ?,
             pdf_stored_name = ?,
             pdf_mime_type = ?,
             pdf_size_bytes = ?,
             pdf_sha256 = ?,
             client_message = ?,
             internal_notes = ?,
             created_by_admin_id = ?,
             created_by_email = ?
         WHERE quotation_id = ? AND version_number = ?`
      ).run(
        snapshotJson,
        pdfMode,
        nextPdfOriginalName,
        nextPdfStoredName,
        nextPdfMimeType,
        nextPdfSizeBytes,
        nextPdfSha256,
        clientMessage,
        internalNotes,
        getWritableAdminId(req),
        req.admin?.email ?? null,
        existing.id,
        existing.current_version
      );

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      if (uploadedPdfInfo) {
        deleteStoredQuotationPdfIfUnreferenced(db, uploadedPdfInfo.storedName);
      }
      throw err;
    }

    if (previousStored && previousStored !== nextPdfStoredName) {
      deleteStoredQuotationPdfIfUnreferenced(db, previousStored);
    }

    const updated = db
      .prepare('SELECT * FROM quotations WHERE id = ?')
      .get(existing.id);
    res.setHeader('Cache-Control', 'no-store');
    res.json({quotation: updated});
  });

  // CREATE NEW QUOTATION REVISION (preserves previous versions and PDFs immutably)
  router.post(
    '/:id/revisions',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const id = sanitizeLine(req.params.id, 80);
      const existing = db
        .prepare('SELECT * FROM quotations WHERE id = ?')
        .get(id) as QuotationRow | undefined;

      if (!existing) {
        res.status(404).json({error: 'Quotation not found.'});
        return;
      }

      const currentStatus = existing.status.toUpperCase();
      if (currentStatus === 'APPROVED' || currentStatus === 'CANCELLED') {
        res.status(409).json({
          error: `Cannot create a revision from an ${currentStatus} quotation.`,
        });
        return;
      }
      if (currentStatus === 'DRAFT') {
        res.status(409).json({
          error: 'Current version is still a DRAFT and can be edited directly.',
        });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const pdfMode =
        body.pdfMode !== undefined
          ? sanitizeLine(body.pdfMode, 20).toUpperCase() === 'UPLOADED'
            ? 'UPLOADED'
            : 'GENERATED'
          : existing.pdf_mode === 'UPLOADED'
            ? 'UPLOADED'
            : 'GENERATED';

      const changeSummary =
        sanitizeLine(body.changeSummary, 240) ||
        `Revision v${existing.current_version + 1} prepared by studio`;

      const existingItems = db
        .prepare(
          `SELECT name, description, quantity, unit_price_minor
           FROM quotation_items
           WHERE quotation_id = ? AND version_number = ?
           ORDER BY sort_order ASC`
        )
        .all(existing.id, existing.current_version) as Array<{
        name: string;
        description: string | null;
        quantity: number;
        unit_price_minor: number;
      }>;

      const itemsSource = Array.isArray(body.items)
        ? body.items
        : existingItems.map((it) => ({
            name: it.name,
            description: it.description,
            quantity: it.quantity,
            unitPrice: it.unit_price_minor / 100,
          }));

      let uploadedPdfInfo: SavedQuotationPdfInfo | null = null;
      if (body.uploadedPdf && typeof body.uploadedPdf === 'object') {
        const pdfRes = validateAndSaveQuotationPdfUpload(
          body.uploadedPdf as UploadedPdfPayload
        );
        if (pdfRes.error || !pdfRes.pdf) {
          res.status(400).json({error: pdfRes.error || 'Invalid PDF upload.'});
          return;
        }
        uploadedPdfInfo = pdfRes.pdf;
      }

      const pricing = computeQuotationPricing({
        items: itemsSource,
        discountType: body.discountType ?? existing.discount_type,
        discountValue: body.discountValue ?? existing.discount_value,
        taxRate: body.taxRate ?? existing.tax_rate,
        allowEmptyItems: pdfMode === 'UPLOADED',
        quotedTotal:
          body.quotedTotal !== undefined
            ? body.quotedTotal
            : existing.total_amount_minor / 100,
      });
      if (pricing.error || !pricing.items) {
        if (uploadedPdfInfo) {
          deleteStoredQuotationPdfIfUnreferenced(db, uploadedPdfInfo.storedName);
        }
        res.status(400).json({error: pricing.error || 'Invalid line items.'});
        return;
      }

      const clientName =
        sanitizeLine(body.clientName, 120) || existing.client_name;
      const clientCompany =
        body.clientCompany !== undefined
          ? sanitizeLine(body.clientCompany, 160) || null
          : existing.client_company;
      const clientEmail =
        sanitizeLine(body.clientEmail, 160).toLowerCase() ||
        existing.client_email;
      const clientPhone =
        body.clientPhone !== undefined
          ? sanitizeLine(body.clientPhone, 40) || null
          : existing.client_phone;
      const title = sanitizeLine(body.title, 180) || existing.title;
      const requestedService =
        body.requestedService !== undefined
          ? sanitizeLine(body.requestedService, 140) || null
          : existing.requested_service;
      const projectDescription =
        body.projectDescription !== undefined
          ? sanitizeMultiline(body.projectDescription, 3000) || null
          : existing.project_description;
      const scopeSummary =
        sanitizeMultiline(body.scopeSummary, 4000) ||
        (uploadedPdfInfo
          ? `Revised quotation PDF attached (${uploadedPdfInfo.originalName}).`
          : existing.scope_summary);
      const expectedTimeline =
        body.expectedTimeline !== undefined
          ? sanitizeLine(body.expectedTimeline, 120) || null
          : existing.expected_timeline;
      const estimatedCompletionDate =
        body.estimatedCompletionDate !== undefined
          ? sanitizeLine(body.estimatedCompletionDate, 30) || null
          : existing.estimated_completion_date;
      const assumptions =
        body.assumptions !== undefined
          ? sanitizeMultiline(body.assumptions, 2000) || null
          : existing.assumptions;
      const exclusions =
        body.exclusions !== undefined
          ? sanitizeMultiline(body.exclusions, 2000) || null
          : existing.exclusions;
      const validUntil =
        body.validUntil !== undefined
          ? sanitizeLine(body.validUntil, 30) || null
          : existing.valid_until;
      const clientMessage =
        body.clientMessage !== undefined
          ? sanitizeMultiline(body.clientMessage, 2000) || null
          : null;
      const internalNotes =
        body.internalNotes !== undefined
          ? sanitizeMultiline(body.internalNotes, 2000) || null
          : existing.internal_notes;

      const rawCurrency =
        sanitizeLine(body.currency, 10).toUpperCase() || existing.currency;
      const currency = ALLOWED_CURRENCIES.has(rawCurrency)
        ? rawCurrency
        : existing.currency;

      let existingPaymentTerms: PdfPaymentTerms = {};
      if (existing.payment_terms_json) {
        try {
          existingPaymentTerms = JSON.parse(
            existing.payment_terms_json
          ) as PdfPaymentTerms;
        } catch {
          existingPaymentTerms = {};
        }
      }
      const paymentTerms =
        body.paymentTerms !== undefined
          ? parsePaymentTerms(body.paymentTerms)
          : existingPaymentTerms;

      const nextVersion = existing.current_version + 1;
      const nowIso = new Date().toISOString();

      // Notice: Do NOT inherit previous version's stored PDF path unless a new uploadedPdf was sent!
      // Each revision must have its own newly uploaded PDF or generated PDF.
      const nextPdfOriginalName = uploadedPdfInfo
        ? uploadedPdfInfo.originalName
        : null;
      const nextPdfStoredName = uploadedPdfInfo
        ? uploadedPdfInfo.storedName
        : null;
      const nextPdfMimeType = uploadedPdfInfo ? uploadedPdfInfo.mimeType : null;
      const nextPdfSizeBytes = uploadedPdfInfo
        ? uploadedPdfInfo.sizeBytes
        : null;
      const nextPdfSha256 = uploadedPdfInfo ? uploadedPdfInfo.sha256 : null;

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          `UPDATE quotation_access_tokens
           SET revoked_at = ?
           WHERE quotation_id = ? AND revoked_at IS NULL`
        ).run(nowIso, existing.id);

        db.prepare(
          `UPDATE quotations
           SET current_version = ?,
               client_name = ?, client_company = ?, client_email = ?, client_phone = ?,
               title = ?, requested_service = ?, project_description = ?, scope_summary = ?,
               deliverables_json = ?, expected_timeline = ?, estimated_completion_date = ?,
               assumptions = ?, exclusions = ?, amount = ?, currency = ?, timeline = ?,
               subtotal_minor = ?, discount_type = ?, discount_value = ?, discount_amount_minor = ?,
               tax_rate = ?, tax_amount_minor = ?, total_amount_minor = ?,
               payment_terms_json = ?, valid_until = ?, status = 'DRAFT',
               pdf_mode = ?, pdf_original_name = ?, pdf_stored_name = ?, pdf_mime_type = ?, pdf_size_bytes = ?, pdf_sha256 = ?,
               client_message = ?, internal_notes = ?,
               submitted_by_admin_id = NULL, submitted_by_email = NULL, submitted_at = NULL,
               updated_at = ?
           WHERE id = ?`
        ).run(
          nextVersion,
          clientName,
          clientCompany,
          clientEmail,
          clientPhone,
          title,
          requestedService,
          projectDescription,
          scopeSummary,
          JSON.stringify(pricing.items),
          expectedTimeline,
          estimatedCompletionDate,
          assumptions,
          exclusions,
          pricing.totalAmountMinor! / 100,
          currency,
          expectedTimeline || 'Custom Schedule',
          pricing.subtotalMinor!,
          pricing.discountType!,
          pricing.discountValue!,
          pricing.discountAmountMinor!,
          pricing.taxRate!,
          pricing.taxAmountMinor!,
          pricing.totalAmountMinor!,
          JSON.stringify(paymentTerms),
          validUntil,
          pdfMode,
          nextPdfOriginalName,
          nextPdfStoredName,
          nextPdfMimeType,
          nextPdfSizeBytes,
          nextPdfSha256,
          clientMessage,
          internalNotes,
          nowIso,
          existing.id
        );

        for (const item of pricing.items) {
          db.prepare(
            `INSERT INTO quotation_items
               (id, quotation_id, version_number, sort_order, name, description, quantity, unit_price_minor, line_total_minor, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            `qit_${crypto.randomUUID()}`,
            existing.id,
            nextVersion,
            item.sortOrder,
            item.name,
            item.description,
            item.quantity,
            item.unitPriceMinor,
            item.lineTotalMinor,
            nowIso
          );
        }

        const snapshotJson = buildVersionSnapshot({
          q: {
            quoteNumber: existing.quote_number,
            versionNumber: nextVersion,
            pdfMode,
            clientName,
            clientCompany,
            clientEmail,
            clientPhone,
            title,
            requestedService,
            projectDescription,
            scopeSummary,
            expectedTimeline,
            estimatedCompletionDate,
            assumptions,
            exclusions,
            currency,
            subtotalMinor: pricing.subtotalMinor!,
            discountType: pricing.discountType!,
            discountValue: pricing.discountValue!,
            discountAmountMinor: pricing.discountAmountMinor!,
            taxRate: pricing.taxRate!,
            taxAmountMinor: pricing.taxAmountMinor!,
            totalAmountMinor: pricing.totalAmountMinor!,
            validUntil,
          },
          items: pricing.items,
          paymentTerms,
        });

        db.prepare(
          `INSERT INTO quotation_versions
             (id, quotation_id, version_number, snapshot_json, change_summary,
              pdf_mode, pdf_original_name, pdf_stored_name, pdf_mime_type, pdf_size_bytes, pdf_sha256,
              client_message, internal_notes,
              created_by_admin_id, created_by_email, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `qvr_${crypto.randomUUID()}`,
          existing.id,
          nextVersion,
          snapshotJson,
          changeSummary,
          pdfMode,
          nextPdfOriginalName,
          nextPdfStoredName,
          nextPdfMimeType,
          nextPdfSizeBytes,
          nextPdfSha256,
          clientMessage,
          internalNotes,
          getWritableAdminId(req),
          req.admin?.email ?? null,
          nowIso
        );

        db.prepare(
          `INSERT INTO quotation_status_history
             (id, quotation_id, from_status, to_status, note, actor_type, actor_label, created_at)
           VALUES (?, ?, ?, 'DRAFT', ?, 'admin', ?, ?)`
        ).run(
          `qsh_${crypto.randomUUID()}`,
          existing.id,
          currentStatus,
          `Created revision v${nextVersion}: ${changeSummary}`,
          req.admin?.email ?? 'admin',
          nowIso
        );

        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        if (uploadedPdfInfo) {
          deleteStoredQuotationPdfIfUnreferenced(db, uploadedPdfInfo.storedName);
        }
        throw err;
      }

      const updated = db
        .prepare('SELECT * FROM quotations WHERE id = ?')
        .get(existing.id);
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({quotation: updated});
    }
  );

  // SUBMIT / SEND QUOTATION TO CLIENT (supports both /submit and /send)
  const handleSubmitQuotation = async (
    req: AuthenticatedAdminRequest,
    res: Response
  ) => {
    const db = getDb();
    const id = sanitizeLine(req.params.id, 80);
    const body = (req.body ?? {}) as {
      sendEmail?: unknown;
      clientMessage?: unknown;
      internalNotes?: unknown;
    };

    const existing = db
      .prepare('SELECT * FROM quotations WHERE id = ?')
      .get(id) as QuotationRow | undefined;

    if (!existing) {
      res.status(404).json({error: 'Quotation not found.'});
      return;
    }

    const currentStatus = existing.status.toUpperCase();
    if (
      currentStatus === 'APPROVED' ||
      currentStatus === 'CANCELLED' ||
      currentStatus === 'REJECTED'
    ) {
      res.status(409).json({
        error: `Cannot submit a quotation with status ${currentStatus}. Create a new revision first.`,
      });
      return;
    }

    const clientMessage =
      body.clientMessage !== undefined
        ? sanitizeMultiline(body.clientMessage, 2000) || null
        : existing.client_message;
    const internalNotes =
      body.internalNotes !== undefined
        ? sanitizeMultiline(body.internalNotes, 2000) || null
        : existing.internal_notes;

    const pdfMode = existing.pdf_mode === 'UPLOADED' ? 'UPLOADED' : 'GENERATED';
    if (pdfMode === 'UPLOADED') {
      const existingFile = readStoredQuotationPdfBuffer(
        existing.pdf_stored_name
      );
      if (!existingFile) {
        res.status(400).json({
          error:
            'Uploaded quotation PDF file is missing for this draft. Please upload a valid .pdf before submitting.',
        });
        return;
      }
    }

    const nowDate = new Date();
    const nowIso = nowDate.toISOString();
    const defaultExpiry = new Date(
      nowDate.getTime() + 14 * 24 * 60 * 60 * 1000
    );
    let expiresAtIso = defaultExpiry.toISOString();

    if (
      existing.valid_until &&
      /^\d{4}-\d{2}-\d{2}$/.test(existing.valid_until)
    ) {
      const endOfValidDay = new Date(`${existing.valid_until}T23:59:59.999Z`);
      if (endOfValidDay.getTime() <= nowDate.getTime()) {
        res.status(400).json({
          error:
            'Valid Until date is in the past. Please update the validity date before submitting.',
        });
        return;
      }
      expiresAtIso = endOfValidDay.toISOString();
    }

    // For GENERATED mode without a pinned PDF yet, generate & archive an immutable PDF for this version
    let pinnedPdfInfo: SavedQuotationPdfInfo | null = null;
    if (pdfMode === 'GENERATED' && !existing.pdf_stored_name) {
      const studio = getStudioContactInfo();
      const items = db
        .prepare(
          `SELECT name, description, quantity, unit_price_minor, line_total_minor
           FROM quotation_items
           WHERE quotation_id = ? AND version_number = ?
           ORDER BY sort_order ASC`
        )
        .all(existing.id, existing.current_version) as Array<{
        name: string;
        description: string | null;
        quantity: number;
        unit_price_minor: number;
        line_total_minor: number;
      }>;
      let paymentTerms: PdfPaymentTerms = {};
      if (existing.payment_terms_json) {
        try {
          paymentTerms = JSON.parse(
            existing.payment_terms_json
          ) as PdfPaymentTerms;
        } catch {
          paymentTerms = {};
        }
      }
      const generatedBuf = await generateQuotationPdfBuffer({
        quote_number: existing.quote_number,
        current_version: existing.current_version,
        status: 'SENT',
        created_at: existing.created_at,
        submitted_at: nowIso,
        valid_until: existing.valid_until,
        client_name: existing.client_name,
        client_company: existing.client_company,
        client_email: existing.client_email,
        client_phone: existing.client_phone,
        enquiry_reference: existing.enquiry_reference,
        title: existing.title,
        requested_service: existing.requested_service,
        project_description: existing.project_description,
        scope_summary: existing.scope_summary,
        expected_timeline: existing.expected_timeline,
        estimated_completion_date: existing.estimated_completion_date,
        assumptions: existing.assumptions,
        exclusions: existing.exclusions,
        client_message: clientMessage,
        currency: existing.currency,
        subtotal_minor: existing.subtotal_minor,
        discount_type: existing.discount_type,
        discount_value: existing.discount_value,
        discount_amount_minor: existing.discount_amount_minor,
        tax_rate: existing.tax_rate,
        tax_amount_minor: existing.tax_amount_minor,
        total_amount_minor: existing.total_amount_minor,
        payment_terms: paymentTerms,
        items,
        studio,
      });
      pinnedPdfInfo = saveGeneratedQuotationPdfBuffer({
        buffer: generatedBuf,
        quoteNumber: existing.quote_number,
        versionNumber: existing.current_version,
      });
    }

    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = crypto
      .createHash('sha256')
      .update(rawToken)
      .digest('hex');

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `UPDATE quotation_access_tokens
         SET revoked_at = ?
         WHERE quotation_id = ? AND revoked_at IS NULL`
      ).run(nowIso, existing.id);

      db.prepare(
        `INSERT INTO quotation_access_tokens
           (id, quotation_id, client_id, token_hash, expires_at, revoked_at, last_used_at, created_by_admin_id, created_at)
         VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, ?)`
      ).run(
        `qtk_${crypto.randomUUID()}`,
        existing.id,
        existing.client_id,
        tokenHash,
        expiresAtIso,
        getWritableAdminId(req),
        nowIso
      );

      db.prepare(
        `UPDATE quotations
         SET status = 'SENT',
             sent_at = COALESCE(sent_at, ?),
             submitted_at = ?,
             submitted_by_admin_id = ?,
             submitted_by_email = ?,
             client_message = ?,
             internal_notes = ?,
             pdf_original_name = COALESCE(?, pdf_original_name),
             pdf_stored_name = COALESCE(?, pdf_stored_name),
             pdf_mime_type = COALESCE(?, pdf_mime_type),
             pdf_size_bytes = COALESCE(?, pdf_size_bytes),
             pdf_sha256 = COALESCE(?, pdf_sha256),
             updated_at = ?
         WHERE id = ?`
      ).run(
        nowIso,
        nowIso,
        getWritableAdminId(req),
        req.admin?.email ?? null,
        clientMessage,
        internalNotes,
        pinnedPdfInfo?.originalName ?? null,
        pinnedPdfInfo?.storedName ?? null,
        pinnedPdfInfo?.mimeType ?? null,
        pinnedPdfInfo?.sizeBytes ?? null,
        pinnedPdfInfo?.sha256 ?? null,
        nowIso,
        existing.id
      );

      db.prepare(
        `UPDATE quotation_versions
         SET submitted_at = ?,
             submitted_by_admin_id = ?,
             submitted_by_email = ?,
             client_message = ?,
             internal_notes = ?,
             pdf_original_name = COALESCE(?, pdf_original_name),
             pdf_stored_name = COALESCE(?, pdf_stored_name),
             pdf_mime_type = COALESCE(?, pdf_mime_type),
             pdf_size_bytes = COALESCE(?, pdf_size_bytes),
             pdf_sha256 = COALESCE(?, pdf_sha256)
         WHERE quotation_id = ? AND version_number = ?`
      ).run(
        nowIso,
        getWritableAdminId(req),
        req.admin?.email ?? null,
        clientMessage,
        internalNotes,
        pinnedPdfInfo?.originalName ?? null,
        pinnedPdfInfo?.storedName ?? null,
        pinnedPdfInfo?.mimeType ?? null,
        pinnedPdfInfo?.sizeBytes ?? null,
        pinnedPdfInfo?.sha256 ?? null,
        existing.id,
        existing.current_version
      );

      db.prepare(
        `INSERT INTO quotation_status_history
           (id, quotation_id, from_status, to_status, note, actor_type, actor_label, created_at)
         VALUES (?, ?, ?, 'SENT', ?, 'admin', ?, ?)`
      ).run(
        `qsh_${crypto.randomUUID()}`,
        existing.id,
        currentStatus,
        `Quotation v${existing.current_version} (${pdfMode}) submitted to Client Portal for ${existing.client_email}.`,
        req.admin?.email ?? 'admin',
        nowIso
      );

      createNotification({
        recipientType: 'admin',
        type: 'quotation_sent',
        title: `Quotation Submitted (${existing.quote_number})`,
        message: `Quotation v${existing.current_version} for ${existing.client_name} is now live in the Client Portal.`,
        entityType: 'quotation',
        entityId: existing.id,
        createdAt: nowIso,
      });

      if (existing.client_id) {
        const isRevision = existing.current_version > 1;
        createNotification({
          recipientType: 'client',
          clientId: existing.client_id,
          type: isRevision ? 'quotation_revised' : 'new_quotation_submitted',
          title: isRevision
            ? `Updated Quotation Ready (${existing.quote_number} v${existing.current_version})`
            : `New Quotation Received (${existing.quote_number})`,
          message: clientMessage
            ? clientMessage.slice(0, 140)
            : `${existing.title} is ready to view and download in My Quotations.`,
          entityType: 'quotation',
          entityId: existing.id,
          createdAt: nowIso,
        });
      }

      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        `aud_${crypto.randomUUID()}`,
        getWritableAdminId(req),
        existing.current_version > 1
          ? 'quotation.revision_submitted'
          : 'quotation.submitted',
        sanitizeLine(req.ip || '', 80),
        JSON.stringify({
          quotationId: existing.id,
          quoteNumber: existing.quote_number,
          version: existing.current_version,
          pdfMode,
        }),
        nowIso
      );

      if (existing.enquiry_id) {
        db.prepare(
          "UPDATE enquiries SET status = 'QUOTATION_SENT', updated_at = ? WHERE id = ?"
        ).run(nowIso, existing.enquiry_id);
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      if (pinnedPdfInfo) {
        deleteStoredQuotationPdfIfUnreferenced(db, pinnedPdfInfo.storedName);
      }
      throw err;
    }

    const portalUrl = `${resolvePublicBaseUrl(req)}/client-portal?section=quotations`;
    const accessPath = `/quotation/${rawToken}`;

    let emailResult: {sent: boolean; reason?: string} = {
      sent: false,
      reason: 'Email delivery skipped by administrator option.',
    };
    if (body.sendEmail !== false) {
      emailResult = await sendQuotationEmail({
        recipientEmail: existing.client_email,
        clientName: existing.client_name,
        quoteNumber: existing.quote_number,
        versionNumber: existing.current_version,
        projectTitle: existing.title,
        formattedTotal:
          existing.total_amount_minor > 0
            ? formatCurrencyMinor(existing.total_amount_minor, existing.currency)
            : 'See attached Quotation PDF',
        validUntil: existing.valid_until,
        accessUrl: portalUrl,
        clientMessage,
      });
    }

    const updated = db
      .prepare('SELECT * FROM quotations WHERE id = ?')
      .get(existing.id);

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      quotation: updated,
      accessPath,
      accessUrl: `${resolvePublicBaseUrl(req)}${accessPath}`,
      portalUrl,
      expiresAt: expiresAtIso,
      emailSent: emailResult.sent,
      emailNote: emailResult.reason || null,
    });
  };

  router.post('/:id/submit', handleSubmitQuotation);
  router.post('/:id/send', handleSubmitQuotation);

  // CANCEL QUOTATION & REVOKE CLIENT TOKENS
  router.post('/:id/cancel', (req: AuthenticatedAdminRequest, res: Response) => {
    const db = getDb();
    const id = sanitizeLine(req.params.id, 80);
    const reason =
      sanitizeLine((req.body ?? {}).reason, 240) || 'Cancelled by studio';

    const existing = db
      .prepare(
        'SELECT id, quote_number, UPPER(status) AS status FROM quotations WHERE id = ?'
      )
      .get(id) as {id: string; quote_number: string; status: string} | undefined;

    if (!existing) {
      res.status(404).json({error: 'Quotation not found.'});
      return;
    }
    if (existing.status === 'APPROVED') {
      res
        .status(409)
        .json({error: 'Approved quotations cannot be cancelled.'});
      return;
    }
    if (existing.status === 'CANCELLED') {
      res.status(409).json({error: 'Quotation is already cancelled.'});
      return;
    }

    const nowIso = new Date().toISOString();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        "UPDATE quotations SET status = 'CANCELLED', updated_at = ? WHERE id = ?"
      ).run(nowIso, existing.id);
      db.prepare(
        `UPDATE quotation_access_tokens
         SET revoked_at = ?
         WHERE quotation_id = ? AND revoked_at IS NULL`
      ).run(nowIso, existing.id);
      db.prepare(
        `INSERT INTO quotation_status_history
           (id, quotation_id, from_status, to_status, note, actor_type, actor_label, created_at)
         VALUES (?, ?, ?, 'CANCELLED', ?, 'admin', ?, ?)`
      ).run(
        `qsh_${crypto.randomUUID()}`,
        existing.id,
        existing.status,
        reason,
        req.admin?.email ?? 'admin',
        nowIso
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({ok: true, status: 'CANCELLED'});
  });

  // DELETE DRAFT OR CANCELLED QUOTATION (preserving active/approved/linked records)
  router.delete('/:id', (req: AuthenticatedAdminRequest, res: Response) => {
    const db = getDb();
    const id = sanitizeLine(req.params.id, 80);

    const existing = db
      .prepare(
        'SELECT id, quote_number, UPPER(status) AS status, pdf_stored_name FROM quotations WHERE id = ?'
      )
      .get(id) as
      | {
          id: string;
          quote_number: string;
          status: string;
          pdf_stored_name: string | null;
        }
      | undefined;

    if (!existing) {
      res.status(404).json({error: 'Quotation not found.'});
      return;
    }

    if (existing.status !== 'DRAFT' && existing.status !== 'CANCELLED') {
      res.status(409).json({
        error:
          'Only DRAFT or CANCELLED quotations can be deleted. Cancel an active quotation first before removing it.',
      });
      return;
    }

    const linkedProject = db
      .prepare('SELECT id FROM projects WHERE quotation_id = ? LIMIT 1')
      .get(existing.id) as {id: string} | undefined;
    if (linkedProject) {
      res.status(409).json({
        error:
          'This quotation is linked to a project and cannot be deleted.',
      });
      return;
    }

    const linkedInvoice = db
      .prepare('SELECT id FROM project_invoices WHERE quotation_id = ? LIMIT 1')
      .get(existing.id) as {id: string} | undefined;
    if (linkedInvoice) {
      res.status(409).json({
        error:
          'This quotation is linked to an invoice and cannot be deleted.',
      });
      return;
    }

    const versionFiles = db
      .prepare(
        'SELECT DISTINCT pdf_stored_name FROM quotation_versions WHERE quotation_id = ? AND pdf_stored_name IS NOT NULL'
      )
      .all(existing.id) as Array<{pdf_stored_name: string}>;

    const storedToClean = new Set<string>();
    if (existing.pdf_stored_name) storedToClean.add(existing.pdf_stored_name);
    for (const vf of versionFiles) {
      if (vf.pdf_stored_name) storedToClean.add(vf.pdf_stored_name);
    }

    const nowIso = new Date().toISOString();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('DELETE FROM quotations WHERE id = ?').run(existing.id);
      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, 'quotation.deleted', ?, ?, ?)`
      ).run(
        `aud_${crypto.randomUUID()}`,
        getWritableAdminId(req),
        sanitizeLine(req.ip || '', 80),
        JSON.stringify({
          quotationId: existing.id,
          quoteNumber: existing.quote_number,
        }),
        nowIso
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    for (const storedName of storedToClean) {
      deleteStoredQuotationPdfIfUnreferenced(db, storedName);
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({ok: true, deletedId: existing.id});
  });

  // VIEW OR DOWNLOAD QUOTATION PDF (supports ?version=N & ?disposition=inline|attachment)
  router.get(
    '/:id/pdf',
    async (req: AuthenticatedAdminRequest, res: Response) => {
      const id = sanitizeLine(req.params.id, 80);
      const rawVersion = Number(req.query.version);
      const versionNumber =
        Number.isInteger(rawVersion) && rawVersion > 0 ? rawVersion : undefined;
      const disposition =
        sanitizeLine(req.query.disposition, 20).toLowerCase() === 'inline'
          ? 'inline'
          : 'attachment';

      const resolved = await resolveQuotationPdfBufferForVersion({
        quotationId: id,
        versionNumber,
      });

      if (!resolved) {
        res.status(404).json({error: 'Quotation PDF not found.'});
        return;
      }

      sendQuotationPdfResponse(res, {
        buffer: resolved.buffer,
        downloadFileName: resolved.downloadFileName,
        disposition,
      });
    }
  );

  // ADMIN QUOTATION DISCUSSION THREAD
  router.get(
    '/:id/messages',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const id = sanitizeLine(req.params.id, 80);
      const quotation = db
        .prepare('SELECT id, quote_number, title FROM quotations WHERE id = ?')
        .get(id) as
        | {id: string; quote_number: string; title: string}
        | undefined;

      if (!quotation) {
        res.status(404).json({error: 'Quotation not found.'});
        return;
      }

      const messages = getQuotationDiscussionMessages({
        quotationId: quotation.id,
        viewer: 'admin',
        downloadPrefix: '/api/admin/quotations/attachments',
        markAsRead: true,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({quotation, messages});
    }
  );

  router.post(
    '/:id/messages',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const id = sanitizeLine(req.params.id, 80);
      const body = (req.body ?? {}) as {
        body?: unknown;
        attachment?: MessageAttachmentInput;
      };

      const result = createQuotationDiscussionMessage({
        quotationId: id,
        senderType: 'admin',
        senderAccountId: req.admin?.id ?? null,
        senderLabel: req.admin?.fullName || 'Nexora Labs Studio',
        bodyText: body.body,
        attachment: body.attachment,
        downloadPrefix: '/api/admin/quotations/attachments',
        portalOrigin: resolvePublicBaseUrl(req),
      });

      if (result.error) {
        res.status(result.statusCode || 400).json({error: result.error});
        return;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({message: result.message});
    }
  );

  return router;
}

// =============================================================================
// CLIENT TOKEN-AUTHORIZED QUOTATION ROUTER (/api/client/quotations/:token)
// =============================================================================
function resolveAuthorizedClientToken(rawToken: string): {
  errorStatus?: number;
  error?: string;
  tokenRow?: {
    id: string;
    quotation_id: string;
    expires_at: string;
    revoked_at: string | null;
  };
  quotation?: QuotationRow;
} {
  if (!rawToken || rawToken.length < 16 || rawToken.length > 256) {
    return {errorStatus: 404, error: 'Quotation link is invalid.'};
  }

  const db = getDb();
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const tokenRow = db
    .prepare(
      `SELECT id, quotation_id, expires_at, revoked_at
       FROM quotation_access_tokens
       WHERE token_hash = ?`
    )
    .get(tokenHash) as
    | {
        id: string;
        quotation_id: string;
        expires_at: string;
        revoked_at: string | null;
      }
    | undefined;

  if (!tokenRow) {
    return {errorStatus: 404, error: 'Quotation link was not found.'};
  }
  if (tokenRow.revoked_at) {
    return {
      errorStatus: 410,
      error: 'This quotation link is no longer active.',
    };
  }

  const nowIso = new Date().toISOString();
  if (tokenRow.expires_at <= nowIso) {
    return {errorStatus: 410, error: 'This quotation link has expired.'};
  }

  expireOutdatedQuotations();
  const quotation = db
    .prepare('SELECT * FROM quotations WHERE id = ?')
    .get(tokenRow.quotation_id) as QuotationRow | undefined;

  if (!quotation) {
    return {errorStatus: 404, error: 'Quotation was not found.'};
  }

  const upperStatus = quotation.status.toUpperCase();
  if (upperStatus === 'CANCELLED') {
    return {
      errorStatus: 410,
      error: 'This quotation has been cancelled by the studio.',
    };
  }
  if (upperStatus === 'EXPIRED') {
    return {
      errorStatus: 410,
      error: 'This quotation has expired.',
    };
  }

  return {tokenRow, quotation};
}

export function createClientQuotationRouter(): Router {
  const router = Router();

  // VIEW CLIENT QUOTATION (records first view automatically)
  router.get('/:token', (req: Request, res: Response) => {
    const rawToken = sanitizeLine(req.params.token, 256);
    const resolved = resolveAuthorizedClientToken(rawToken);
    if (!resolved.quotation || !resolved.tokenRow) {
      res
        .status(resolved.errorStatus || 404)
        .json({error: resolved.error || 'Quotation unavailable.'});
      return;
    }

    const db = getDb();
    const q = resolved.quotation;
    const nowIso = new Date().toISOString();

    db.prepare(
      'UPDATE quotation_access_tokens SET last_used_at = ? WHERE id = ?'
    ).run(nowIso, resolved.tokenRow.id);

    recordFirstClientViewIfNeeded({
      quotationId: q.id,
      actorIdentity: q.client_email,
      ipAddress: sanitizeLine(req.ip || '', 80),
    });

    const fresh = db
      .prepare('SELECT * FROM quotations WHERE id = ?')
      .get(q.id) as unknown as QuotationRow;

    const items = db
      .prepare(
        `SELECT sort_order, name, description, quantity, unit_price_minor, line_total_minor
         FROM quotation_items
         WHERE quotation_id = ? AND version_number = ?
         ORDER BY sort_order ASC`
      )
      .all(fresh.id, fresh.current_version);

    const responses = db
      .prepare(
        `SELECT version_number, action, message, created_at
         FROM quotation_responses
         WHERE quotation_id = ? AND action != 'VIEWED'
         ORDER BY created_at DESC`
      )
      .all(fresh.id);

    let paymentTerms: PdfPaymentTerms = {};
    if (fresh.payment_terms_json) {
      try {
        paymentTerms = JSON.parse(fresh.payment_terms_json) as PdfPaymentTerms;
      } catch {
        paymentTerms = {};
      }
    }

    // Never return internal DB IDs or internal_notes to public client view
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      quotation: {
        quoteNumber: fresh.quote_number,
        version: fresh.current_version,
        status: fresh.status.toUpperCase(),
        pdfMode: fresh.pdf_mode,
        pdfOriginalName: fresh.pdf_original_name,
        pdfSizeBytes: fresh.pdf_size_bytes,
        clientMessage: fresh.client_message,
        issuedAt: fresh.created_at,
        sentAt: fresh.sent_at,
        submittedAt: fresh.submitted_at,
        validUntil: fresh.valid_until,
        respondedAt: fresh.responded_at,
        acceptedVersion: fresh.accepted_version,
        clientName: fresh.client_name,
        clientCompany: fresh.client_company,
        clientEmail: fresh.client_email,
        clientPhone: fresh.client_phone,
        enquiryReference: fresh.enquiry_reference,
        title: fresh.title,
        requestedService: fresh.requested_service,
        projectDescription: fresh.project_description,
        scopeSummary: fresh.scope_summary,
        expectedTimeline: fresh.expected_timeline,
        estimatedCompletionDate: fresh.estimated_completion_date,
        assumptions: fresh.assumptions,
        exclusions: fresh.exclusions,
        currency: fresh.currency,
        subtotalMinor: fresh.subtotal_minor,
        discountType: fresh.discount_type,
        discountValue: fresh.discount_value,
        discountAmountMinor: fresh.discount_amount_minor,
        taxRate: fresh.tax_rate,
        taxAmountMinor: fresh.tax_amount_minor,
        totalAmountMinor: fresh.total_amount_minor,
        paymentTerms,
        items,
        responses,
      },
      business: {
        brandName: 'Nexora Labs Creation',
        parentBrand: 'D Hub Studios',
        tagline: 'Design. Develop. Deliver.',
        email: 'devanathdevanath36@gmail.com',
        phone: '6380866798',
      },
    });
  });

  // CLIENT PDF VIEW / DOWNLOAD
  router.get('/:token/pdf', async (req: Request, res: Response) => {
    const rawToken = sanitizeLine(req.params.token, 256);
    const resolved = resolveAuthorizedClientToken(rawToken);
    if (!resolved.quotation) {
      res
        .status(resolved.errorStatus || 404)
        .json({error: resolved.error || 'Quotation unavailable.'});
      return;
    }

    const disposition =
      sanitizeLine(req.query.disposition, 20).toLowerCase() === 'inline'
        ? 'inline'
        : 'attachment';

    const pdf = await resolveQuotationPdfBufferForVersion({
      quotationId: resolved.quotation.id,
      versionNumber: resolved.quotation.current_version,
    });

    if (!pdf) {
      res.status(404).json({error: 'Quotation PDF not found.'});
      return;
    }

    sendQuotationPdfResponse(res, {
      buffer: pdf.buffer,
      downloadFileName: pdf.downloadFileName,
      disposition,
    });
  });

  // ACCEPT QUOTATION
  router.post('/:token/accept', (req: Request, res: Response) => {
    const rawToken = sanitizeLine(req.params.token, 256);
    const resolved = resolveAuthorizedClientToken(rawToken);
    if (!resolved.quotation) {
      res
        .status(resolved.errorStatus || 404)
        .json({error: resolved.error || 'Quotation unavailable.'});
      return;
    }

    const body = (req.body ?? {}) as {confirmed?: unknown; note?: unknown};
    const result = processClientQuotationAccept({
      quotation: resolved.quotation,
      confirmed: body.confirmed === true,
      noteRaw: body.note,
      actorIdentity: resolved.quotation.client_email,
      ipAddress: sanitizeLine(req.ip || '', 80),
    });

    if (result.error) {
      res.status(result.errorStatus || 400).json({error: result.error});
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      status: result.status,
      acceptedVersion: result.acceptedVersion,
      respondedAt: result.respondedAt,
    });
  });

  // REQUEST REVISION
  router.post('/:token/revision', (req: Request, res: Response) => {
    const rawToken = sanitizeLine(req.params.token, 256);
    const resolved = resolveAuthorizedClientToken(rawToken);
    if (!resolved.quotation) {
      res
        .status(resolved.errorStatus || 404)
        .json({error: resolved.error || 'Quotation unavailable.'});
      return;
    }

    const result = processClientQuotationRevision({
      quotation: resolved.quotation,
      messageRaw: (req.body ?? {}).message,
      actorIdentity: resolved.quotation.client_email,
      ipAddress: sanitizeLine(req.ip || '', 80),
    });

    if (result.error) {
      res.status(result.errorStatus || 400).json({error: result.error});
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      status: result.status,
      respondedAt: result.respondedAt,
    });
  });

  // REJECT QUOTATION
  router.post('/:token/reject', (req: Request, res: Response) => {
    const rawToken = sanitizeLine(req.params.token, 256);
    const resolved = resolveAuthorizedClientToken(rawToken);
    if (!resolved.quotation) {
      res
        .status(resolved.errorStatus || 404)
        .json({error: resolved.error || 'Quotation unavailable.'});
      return;
    }

    const result = processClientQuotationReject({
      quotation: resolved.quotation,
      reasonRaw: (req.body ?? {}).reason,
      actorIdentity: resolved.quotation.client_email,
      ipAddress: sanitizeLine(req.ip || '', 80),
    });

    if (result.error) {
      res.status(result.errorStatus || 400).json({error: result.error});
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      status: result.status,
      respondedAt: result.respondedAt,
    });
  });

  return router;
}
