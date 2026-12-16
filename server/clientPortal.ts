import crypto from 'node:crypto';
import {Router, type Response} from 'express';
import {hashPassword, verifyPassword} from './auth.ts';
import {
  linkEnquiryReferenceForClient,
  type AuthenticatedClientRequest,
} from './clientAuth.ts';
import {getDb} from './db.ts';
import {
  createEnquiryReplyMessage,
  createQuotationDiscussionMessage,
  getEnquiryThreadMessages,
  getQuotationDiscussionMessages,
  serveQuotationAttachmentById,
  type MessageAttachmentInput,
} from './messages.ts';
import {syncApproachingTaskDeadlineNotifications} from './notificationsHelper.ts';
import {type PdfPaymentTerms} from './quotationPdf.ts';
import {
  expireOutdatedQuotations,
  processClientQuotationAccept,
  processClientQuotationReject,
  processClientQuotationRevision,
  recordFirstClientViewIfNeeded,
  resolveQuotationPdfBufferForVersion,
  type QuotationRow,
} from './quotations.ts';
import {sendQuotationPdfResponse} from './quotationStorage.ts';

function sanitizeLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

function buildClientTimelineStages(params: {
  status: string;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  milestonesTotal: number;
  milestonesCompleted: number;
}) {
  const s = (params.status || 'NEW_ENQUIRY').toUpperCase();
  const isCompleted = s === 'COMPLETED';
  const isReview = s === 'UNDER_REVIEW' || s === 'REVIEW' || isCompleted;
  const isStarted =
    Boolean(params.startedAt) ||
    [
      'APPROVED',
      'IN_PROGRESS',
      'ON_HOLD',
      'UNDER_REVIEW',
      'REVIEW',
      'COMPLETED',
    ].includes(s);
  const allMilestonesDone =
    params.milestonesTotal > 0 &&
    params.milestonesCompleted === params.milestonesTotal;

  return [
    {
      key: 'created',
      label: 'Project Created',
      completed: true,
      active: [
        'NOT_STARTED',
        'NEW_ENQUIRY',
        'REQUIREMENT_DISCUSSION',
        'PROPOSAL_SENT',
      ].includes(s),
      timestamp: params.createdAt,
    },
    {
      key: 'started',
      label: 'Project Started',
      completed: isStarted,
      active: isStarted && (s === 'APPROVED' || s === 'IN_PROGRESS'),
      timestamp: params.startedAt,
    },
    {
      key: 'in_progress',
      label: 'Work In Progress',
      completed: isReview || isStarted,
      active: s === 'IN_PROGRESS' || s === 'ON_HOLD',
      timestamp: params.startedAt,
    },
    {
      key: 'milestones',
      label:
        params.milestonesTotal > 0
          ? `Milestones (${params.milestonesCompleted}/${params.milestonesTotal})`
          : 'Milestones Completed',
      completed: allMilestonesDone || isCompleted,
      active:
        params.milestonesTotal > 0 &&
        params.milestonesCompleted > 0 &&
        !allMilestonesDone,
      timestamp: null,
    },
    {
      key: 'review',
      label: 'Under Review',
      completed: isCompleted,
      active: s === 'UNDER_REVIEW' || s === 'REVIEW',
      timestamp: null,
    },
    {
      key: 'completed',
      label: 'Completed',
      completed: isCompleted,
      active: isCompleted,
      timestamp: params.completedAt,
    },
  ];
}

export function createClientPortalRouter(): Router {
  const router = Router();

  // ===========================================================================
  // 1. CLIENT PORTAL DASHBOARD SUMMARY
  // ===========================================================================
  router.get('/dashboard', (req: AuthenticatedClientRequest, res: Response) => {
    syncApproachingTaskDeadlineNotifications();
    const client = req.client!;
    const db = getDb();
    const todayIso = new Date().toISOString().slice(0, 10);

    const projectStats = db
      .prepare(
        `SELECT
           COUNT(*) AS totalProjects,
           SUM(CASE WHEN UPPER(status) NOT IN ('COMPLETED', 'CANCELLED') THEN 1 ELSE 0 END) AS activeProjects,
           SUM(CASE WHEN UPPER(status) = 'COMPLETED' THEN 1 ELSE 0 END) AS completedProjects
         FROM projects
         WHERE client_id = ?`
      )
      .get(client.clientId) as {
      totalProjects: number;
      activeProjects: number | null;
      completedProjects: number | null;
    };

    const quotationStats = db
      .prepare(
        `SELECT COUNT(*) AS totalQuotations
         FROM quotations
         WHERE client_id = ? AND UPPER(status) != 'DRAFT'`
      )
      .get(client.clientId) as {totalQuotations: number};

    const unreadMessagesRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM messages
         WHERE client_id = ? AND sender_type = 'admin' AND read_by_client = 0`
      )
      .get(client.clientId) as {cnt: number};

    const unreadNotificationsRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM notifications
         WHERE recipient_type = 'client' AND client_id = ? AND is_read = 0`
      )
      .get(client.clientId) as {cnt: number};

    const projects = db
      .prepare(
        `SELECT
           p.id, p.project_ref, p.title, p.description, UPPER(p.status) AS status,
           p.progress_percent, p.start_date, p.deadline, p.budget_minor, p.currency,
           p.started_at, p.completed_at, p.created_at, p.updated_at,
           q.quote_number,
           (SELECT COUNT(*) FROM project_milestones m WHERE m.project_id = p.id AND UPPER(m.status) != 'SKIPPED') AS milestone_count,
           (SELECT COUNT(*) FROM project_milestones m WHERE m.project_id = p.id AND UPPER(m.status) = 'COMPLETED') AS completed_milestones,
           (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id AND t.is_client_visible = 1 AND UPPER(t.status) != 'COMPLETED' AND t.due_date IS NOT NULL AND t.due_date != '' AND t.due_date < ?) AS overdue_tasks,
           (SELECT COUNT(*) FROM messages msg WHERE msg.project_id = p.id AND msg.sender_type = 'admin' AND msg.read_by_client = 0) AS unread_messages
         FROM projects p
         LEFT JOIN quotations q ON q.id = p.quotation_id
         WHERE p.client_id = ?
         ORDER BY p.updated_at DESC`
      )
      .all(todayIso, client.clientId);

    const enquiryStats = db
      .prepare(
        `SELECT COUNT(*) AS totalEnquiries
         FROM enquiries
         WHERE client_id = ? AND LOWER(email) = LOWER(?)`
      )
      .get(client.clientId, client.email) as {totalEnquiries: number};

    const unreadEnquiryRepliesRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM messages m
         INNER JOIN enquiries e ON e.id = m.enquiry_id
         WHERE m.client_id = ?
           AND LOWER(e.email) = LOWER(?)
           AND m.sender_type = 'admin'
           AND m.read_by_client = 0`
      )
      .get(client.clientId, client.email) as {cnt: number};

    const enquiries = db
      .prepare(
        `SELECT
           e.reference_id,
           e.full_name,
           e.email,
           e.phone,
           e.company_or_organization,
           e.project_name,
           e.service_interest,
           e.budget_range,
           e.target_timeline,
           e.project_summary,
           UPPER(e.status) AS status,
           e.submitted_at,
           e.updated_at,
           (SELECT COUNT(*) FROM messages m WHERE m.enquiry_id = e.id) AS total_messages,
           (SELECT COUNT(*) FROM messages m WHERE m.enquiry_id = e.id AND m.sender_type = 'admin' AND m.read_by_client = 0) AS unread_messages,
           (SELECT body FROM messages m WHERE m.enquiry_id = e.id ORDER BY m.created_at DESC LIMIT 1) AS last_message_preview,
           (SELECT MAX(created_at) FROM messages m WHERE m.enquiry_id = e.id) AS last_message_at
         FROM enquiries e
         WHERE e.client_id = ? AND LOWER(e.email) = LOWER(?)
         ORDER BY COALESCE((SELECT MAX(created_at) FROM messages m WHERE m.enquiry_id = e.id), e.submitted_at) DESC`
      )
      .all(client.clientId, client.email);

    const recentNotifications = db
      .prepare(
        `SELECT id, type, title, message, entity_type, entity_id, is_read, created_at
         FROM notifications
         WHERE recipient_type = 'client' AND client_id = ?
         ORDER BY created_at DESC
         LIMIT 8`
      )
      .all(client.clientId);

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      client,
      stats: {
        totalEnquiries: enquiryStats?.totalEnquiries || 0,
        totalProjects: projectStats.totalProjects || 0,
        activeProjects: projectStats.activeProjects || 0,
        completedProjects: projectStats.completedProjects || 0,
        totalQuotations: quotationStats.totalQuotations || 0,
        unreadMessages: unreadMessagesRow?.cnt || 0,
        unreadEnquiryReplies: unreadEnquiryRepliesRow?.cnt || 0,
        unreadNotifications: unreadNotificationsRow?.cnt || 0,
      },
      enquiries,
      projects,
      recentNotifications,
    });
  });

  // ===========================================================================
  // 1B. CLIENT-SCOPED ENQUIRIES & TRACKING WORKFLOW (KEYED BY REFERENCE_ID)
  // ===========================================================================
  router.post(
    '/enquiries/link',
    (req: AuthenticatedClientRequest, res: Response) => {
      const client = req.client!;
      const body = (req.body ?? {}) as {referenceId?: unknown};
      const rawRef = sanitizeLine(body.referenceId, 64);

      if (!rawRef) {
        res.status(400).json({error: 'Enquiry reference number is required.'});
        return;
      }

      const result = linkEnquiryReferenceForClient({
        clientId: client.clientId,
        clientEmail: client.email,
        referenceId: rawRef,
      });

      if (!result.linked || !result.referenceId) {
        res.status(403).json({error: result.error});
        return;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({ok: true, referenceId: result.referenceId});
    }
  );

  router.get('/enquiries', (req: AuthenticatedClientRequest, res: Response) => {
    const client = req.client!;
    const db = getDb();

    const enquiries = db
      .prepare(
        `SELECT
           e.reference_id,
           e.full_name,
           e.email,
           e.phone,
           e.company_or_organization,
           e.project_name,
           e.service_interest,
           e.budget_range,
           e.target_timeline,
           e.project_summary,
           UPPER(e.status) AS status,
           e.submitted_at,
           e.updated_at,
           (SELECT COUNT(*) FROM messages m WHERE m.enquiry_id = e.id) AS total_messages,
           (SELECT COUNT(*) FROM messages m WHERE m.enquiry_id = e.id AND m.sender_type = 'admin' AND m.read_by_client = 0) AS unread_messages,
           (SELECT body FROM messages m WHERE m.enquiry_id = e.id ORDER BY m.created_at DESC LIMIT 1) AS last_message_preview,
           (SELECT MAX(created_at) FROM messages m WHERE m.enquiry_id = e.id) AS last_message_at
         FROM enquiries e
         WHERE e.client_id = ? AND LOWER(e.email) = LOWER(?)
         ORDER BY COALESCE((SELECT MAX(created_at) FROM messages m WHERE m.enquiry_id = e.id), e.submitted_at) DESC`
      )
      .all(client.clientId, client.email);

    res.setHeader('Cache-Control', 'no-store');
    res.json({enquiries});
  });

  router.get(
    '/enquiries/:referenceId',
    (req: AuthenticatedClientRequest, res: Response) => {
      const client = req.client!;
      const referenceId = sanitizeLine(req.params.referenceId, 64);
      const db = getDb();

      const enquiry = db
        .prepare(
          `SELECT
             id,
             reference_id,
             full_name,
             email,
             phone,
             company_or_organization,
             project_name,
             service_interest,
             budget_range,
             target_timeline,
             project_summary,
             UPPER(status) AS status,
             submitted_at,
             updated_at
           FROM enquiries
           WHERE UPPER(reference_id) = UPPER(?)
             AND client_id = ?
             AND LOWER(email) = LOWER(?)`
        )
        .get(referenceId, client.clientId, client.email) as
        | {
            id: string;
            reference_id: string;
            full_name: string;
            email: string;
            phone: string | null;
            company_or_organization: string | null;
            project_name: string | null;
            service_interest: string;
            budget_range: string;
            target_timeline: string;
            project_summary: string;
            status: string;
            submitted_at: string;
            updated_at: string;
          }
        | undefined;

      if (!enquiry) {
        res
          .status(404)
          .json({error: 'Unable to find that enquiry under your account.'});
        return;
      }

      const statusHistory = db
        .prepare(
          `SELECT from_status, to_status, note, created_at
           FROM enquiry_status_history
           WHERE enquiry_id = ?
           ORDER BY created_at DESC`
        )
        .all(enquiry.id);

      const messages = getEnquiryThreadMessages({
        enquiryId: enquiry.id,
        viewer: 'client',
        downloadPrefix: '/api/portal/messages/attachments',
        markAsRead: true,
      });

      const {id: _internalEnquiryId, ...publicEnquiry} = enquiry;
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        enquiry: publicEnquiry,
        statusHistory,
        messages,
      });
    }
  );

  router.post(
    '/enquiries/:referenceId/messages',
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
        res
          .status(404)
          .json({error: 'Unable to find that enquiry under your account.'});
        return;
      }

      const body = (req.body ?? {}) as {
        body?: unknown;
        attachment?: MessageAttachmentInput;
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

  // ===========================================================================
  // 2. PROFILE & ACCOUNT SETTINGS
  // ===========================================================================
  router.get('/profile', (req: AuthenticatedClientRequest, res: Response) => {
    const db = getDb();
    const row = db
      .prepare(
        `SELECT c.id, c.full_name, c.email, c.phone, c.company, c.created_at,
                a.last_login_at
         FROM clients c
         INNER JOIN client_accounts a ON a.client_id = c.id
         WHERE c.id = ?`
      )
      .get(req.client!.clientId);

    res.setHeader('Cache-Control', 'no-store');
    res.json({profile: row});
  });

  router.patch('/profile', (req: AuthenticatedClientRequest, res: Response) => {
    const client = req.client!;
    const body = (req.body ?? {}) as {
      fullName?: unknown;
      phone?: unknown;
      company?: unknown;
    };

    const fullName = sanitizeLine(body.fullName, 120);
    if (fullName.length < 2) {
      res.status(400).json({error: 'Full name must be at least 2 characters.'});
      return;
    }

    const phone = sanitizeLine(body.phone, 40) || null;
    const company = sanitizeLine(body.company, 160) || null;
    const nowIso = new Date().toISOString();

    const db = getDb();
    db.prepare(
      `UPDATE clients
       SET full_name = ?, phone = ?, company = ?, updated_at = ?
       WHERE id = ?`
    ).run(fullName, phone, company, nowIso, client.clientId);

    const updated = db
      .prepare(
        `SELECT id, full_name, email, phone, company, created_at
         FROM clients WHERE id = ?`
      )
      .get(client.clientId);

    res.setHeader('Cache-Control', 'no-store');
    res.json({profile: updated});
  });

  router.post(
    '/profile/change-password',
    (req: AuthenticatedClientRequest, res: Response) => {
      const client = req.client!;
      const body = (req.body ?? {}) as {
        currentPassword?: unknown;
        newPassword?: unknown;
      };
      const currentPassword =
        typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword =
        typeof body.newPassword === 'string' ? body.newPassword : '';

      if (!currentPassword || newPassword.length < 8 || newPassword.length > 128) {
        res.status(400).json({
          error:
            'Current password is required and new password must be between 8 and 128 characters.',
        });
        return;
      }

      const db = getDb();
      const account = db
        .prepare('SELECT id, password_hash FROM client_accounts WHERE id = ?')
        .get(client.accountId) as
        | {id: string; password_hash: string | null}
        | undefined;

      if (
        !account ||
        !account.password_hash ||
        !verifyPassword(currentPassword, account.password_hash)
      ) {
        res.status(401).json({error: 'Current password is incorrect.'});
        return;
      }

      const nextHash = hashPassword(newPassword);
      const nowIso = new Date().toISOString();

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          'UPDATE client_accounts SET password_hash = ?, updated_at = ? WHERE id = ?'
        ).run(nextHash, nowIso, account.id);

        // Keep current session active while revoking other sessions
        db.prepare(
          'DELETE FROM client_sessions WHERE client_account_id = ? AND id != ?'
        ).run(account.id, req.clientSession?.id ?? '');
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({ok: true, message: 'Password updated successfully.'});
    }
  );

  // ===========================================================================
  // 3. CLIENT-SCOPED QUOTATIONS (NON-DRAFT ONLY)
  // ===========================================================================
  router.get('/quotations', (req: AuthenticatedClientRequest, res: Response) => {
    expireOutdatedQuotations();
    const db = getDb();
    const quotations = db
      .prepare(
        `SELECT
           q.id, q.quote_number, q.enquiry_reference, q.title, q.requested_service,
           q.current_version, UPPER(q.status) AS status,
           q.pdf_mode, q.pdf_original_name, q.pdf_size_bytes, q.client_message,
           q.currency, q.total_amount_minor,
           q.valid_until, q.sent_at, q.submitted_at, q.responded_at, q.accepted_version,
           q.created_at, q.updated_at,
           (SELECT COUNT(*) FROM messages m WHERE m.quotation_id = q.id) AS total_messages,
           (SELECT COUNT(*) FROM messages m WHERE m.quotation_id = q.id AND m.sender_type = 'admin' AND m.read_by_client = 0) AS unread_messages
         FROM quotations q
         WHERE q.client_id = ? AND UPPER(q.status) != 'DRAFT'
         ORDER BY COALESCE(q.submitted_at, q.sent_at, q.created_at) DESC`
      )
      .all(req.client!.clientId);

    res.setHeader('Cache-Control', 'no-store');
    res.json({quotations});
  });

  // Strict IDOR protection for quotation discussion attachments (must precede /:id)
  router.get(
    '/quotations/attachments/:attachmentId',
    (req: AuthenticatedClientRequest, res: Response) => {
      serveQuotationAttachmentById({
        res,
        attachmentId: req.params.attachmentId,
        clientId: req.client!.clientId,
      });
    }
  );

  router.get(
    '/quotations/:id',
    (req: AuthenticatedClientRequest, res: Response) => {
      expireOutdatedQuotations();
      const db = getDb();
      const client = req.client!;
      const id = sanitizeLine(req.params.id, 80);

      const initial = db
        .prepare(
          `SELECT id, UPPER(status) AS status
           FROM quotations
           WHERE id = ? AND client_id = ? AND UPPER(status) != 'DRAFT'`
        )
        .get(id, client.clientId) as {id: string; status: string} | undefined;

      if (!initial) {
        res.status(404).json({error: 'Quotation not found.'});
        return;
      }

      if (initial.status === 'SENT') {
        recordFirstClientViewIfNeeded({
          quotationId: initial.id,
          actorIdentity: client.email,
          ipAddress: sanitizeLine(req.ip || '', 80),
        });
      }

      // Strictly excludes internal_notes, pdf_stored_name, pdf_sha256, and admin IDs
      const q = db
        .prepare(
          `SELECT id, quote_number, enquiry_reference, title, requested_service,
                  project_description, scope_summary, expected_timeline,
                  estimated_completion_date, assumptions, exclusions,
                  current_version, UPPER(status) AS status,
                  pdf_mode, pdf_original_name, pdf_size_bytes, client_message,
                  currency, subtotal_minor, discount_type, discount_value,
                  discount_amount_minor, tax_rate, tax_amount_minor, total_amount_minor,
                  payment_terms_json, valid_until, sent_at, submitted_at, first_viewed_at,
                  responded_at, accepted_version, created_at, updated_at
           FROM quotations
           WHERE id = ? AND client_id = ? AND UPPER(status) != 'DRAFT'`
        )
        .get(initial.id, client.clientId) as
        | {
            id: string;
            current_version: number;
            payment_terms_json: string | null;
          }
        | undefined;

      if (!q) {
        res.status(404).json({error: 'Quotation not found.'});
        return;
      }

      const items = db
        .prepare(
          `SELECT sort_order, name, description, quantity, unit_price_minor, line_total_minor
           FROM quotation_items
           WHERE quotation_id = ? AND version_number = ?
           ORDER BY sort_order ASC`
        )
        .all(q.id, q.current_version);

      const responses = db
        .prepare(
          `SELECT version_number, action, message, created_at
           FROM quotation_responses
           WHERE quotation_id = ? AND action != 'VIEWED'
           ORDER BY created_at DESC`
        )
        .all(q.id);

      const rawVersions = db
        .prepare(
          `SELECT version_number, change_summary, pdf_mode, pdf_original_name,
                  pdf_size_bytes, client_message, submitted_at, created_at, snapshot_json
           FROM quotation_versions
           WHERE quotation_id = ?
             AND (submitted_at IS NOT NULL OR version_number <= ?)
           ORDER BY version_number DESC`
        )
        .all(q.id, q.current_version) as Array<{
        version_number: number;
        change_summary: string | null;
        pdf_mode: string;
        pdf_original_name: string | null;
        pdf_size_bytes: number | null;
        client_message: string | null;
        submitted_at: string | null;
        created_at: string;
        snapshot_json: string;
      }>;

      const versions = rawVersions.map((v) => {
        let totalAmountMinor: number | null = null;
        let currency: string | null = null;
        try {
          const parsed = JSON.parse(v.snapshot_json) as Record<string, unknown>;
          if (typeof parsed.totalAmountMinor === 'number') {
            totalAmountMinor = parsed.totalAmountMinor;
          }
          if (typeof parsed.currency === 'string') {
            currency = parsed.currency;
          }
        } catch {
          // ignore
        }
        return {
          version_number: v.version_number,
          change_summary: v.change_summary,
          pdf_mode: v.pdf_mode,
          pdf_original_name: v.pdf_original_name,
          pdf_size_bytes: v.pdf_size_bytes,
          client_message: v.client_message,
          submitted_at: v.submitted_at,
          created_at: v.created_at,
          total_amount_minor: totalAmountMinor,
          currency,
        };
      });

      const messages = getQuotationDiscussionMessages({
        quotationId: q.id,
        viewer: 'client',
        downloadPrefix: '/api/portal/quotations/attachments',
        markAsRead: true,
      });

      let paymentTerms: PdfPaymentTerms = {};
      if (q.payment_terms_json) {
        try {
          paymentTerms = JSON.parse(q.payment_terms_json) as PdfPaymentTerms;
        } catch {
          paymentTerms = {};
        }
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        quotation: {...q, paymentTerms},
        items,
        responses,
        versions,
        messages,
      });
    }
  );

  router.get(
    '/quotations/:id/pdf',
    async (req: AuthenticatedClientRequest, res: Response) => {
      const db = getDb();
      const client = req.client!;
      const id = sanitizeLine(req.params.id, 80);
      const rawVersion = Number(req.query.version);
      const requestedVersion =
        Number.isInteger(rawVersion) && rawVersion > 0 ? rawVersion : undefined;
      const disposition =
        sanitizeLine(req.query.disposition, 20).toLowerCase() === 'inline'
          ? 'inline'
          : 'attachment';

      const row = db
        .prepare(
          `SELECT id, current_version, UPPER(status) AS status
           FROM quotations
           WHERE id = ? AND client_id = ? AND UPPER(status) != 'DRAFT'`
        )
        .get(id, client.clientId) as
        | {id: string; current_version: number; status: string}
        | undefined;

      if (!row) {
        res.status(404).json({error: 'Quotation not found.'});
        return;
      }

      if (requestedVersion && requestedVersion > row.current_version) {
        res.status(404).json({error: 'Quotation version not found.'});
        return;
      }

      if (row.status === 'SENT') {
        recordFirstClientViewIfNeeded({
          quotationId: row.id,
          actorIdentity: client.email,
          ipAddress: sanitizeLine(req.ip || '', 80),
        });
      }

      const pdf = await resolveQuotationPdfBufferForVersion({
        quotationId: row.id,
        versionNumber: requestedVersion || row.current_version,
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
    }
  );

  router.post(
    '/quotations/:id/messages',
    (req: AuthenticatedClientRequest, res: Response) => {
      const client = req.client!;
      const id = sanitizeLine(req.params.id, 80);
      const db = getDb();

      const row = db
        .prepare(
          `SELECT id FROM quotations
           WHERE id = ? AND client_id = ? AND UPPER(status) != 'DRAFT'`
        )
        .get(id, client.clientId) as {id: string} | undefined;

      if (!row) {
        res.status(404).json({error: 'Quotation not found.'});
        return;
      }

      const body = (req.body ?? {}) as {
        body?: unknown;
        attachment?: MessageAttachmentInput;
      };

      const result = createQuotationDiscussionMessage({
        quotationId: row.id,
        senderType: 'client',
        senderAccountId: client.accountId,
        senderLabel: client.fullName,
        bodyText: body.body,
        attachment: body.attachment,
        downloadPrefix: '/api/portal/quotations/attachments',
      });

      if (result.error) {
        res.status(result.statusCode || 400).json({error: result.error});
        return;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({message: result.message});
    }
  );

  router.post(
    '/quotations/:id/accept',
    (req: AuthenticatedClientRequest, res: Response) => {
      expireOutdatedQuotations();
      const client = req.client!;
      const id = sanitizeLine(req.params.id, 80);
      const db = getDb();
      const row = db
        .prepare(
          `SELECT * FROM quotations
           WHERE id = ? AND client_id = ? AND UPPER(status) != 'DRAFT'`
        )
        .get(id, client.clientId) as QuotationRow | undefined;

      if (!row) {
        res.status(404).json({error: 'Quotation not found.'});
        return;
      }

      const body = (req.body ?? {}) as {confirmed?: unknown; note?: unknown};
      const result = processClientQuotationAccept({
        quotation: row,
        confirmed: body.confirmed === true,
        noteRaw: body.note,
        actorIdentity: client.email,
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
    }
  );

  router.post(
    '/quotations/:id/revision',
    (req: AuthenticatedClientRequest, res: Response) => {
      expireOutdatedQuotations();
      const client = req.client!;
      const id = sanitizeLine(req.params.id, 80);
      const db = getDb();
      const row = db
        .prepare(
          `SELECT * FROM quotations
           WHERE id = ? AND client_id = ? AND UPPER(status) != 'DRAFT'`
        )
        .get(id, client.clientId) as QuotationRow | undefined;

      if (!row) {
        res.status(404).json({error: 'Quotation not found.'});
        return;
      }

      const result = processClientQuotationRevision({
        quotation: row,
        messageRaw: (req.body ?? {}).message,
        actorIdentity: client.email,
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
    }
  );

  router.post(
    '/quotations/:id/reject',
    (req: AuthenticatedClientRequest, res: Response) => {
      expireOutdatedQuotations();
      const client = req.client!;
      const id = sanitizeLine(req.params.id, 80);
      const db = getDb();
      const row = db
        .prepare(
          `SELECT * FROM quotations
           WHERE id = ? AND client_id = ? AND UPPER(status) != 'DRAFT'`
        )
        .get(id, client.clientId) as QuotationRow | undefined;

      if (!row) {
        res.status(404).json({error: 'Quotation not found.'});
        return;
      }

      const result = processClientQuotationReject({
        quotation: row,
        reasonRaw: (req.body ?? {}).reason,
        actorIdentity: client.email,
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
    }
  );

  // ===========================================================================
  // 4. CLIENT-SCOPED PROJECTS, MILESTONES, TIMELINE & CLIENT-VISIBLE TASKS
  // ===========================================================================
  router.get('/projects', (req: AuthenticatedClientRequest, res: Response) => {
    const db = getDb();
    const todayIso = new Date().toISOString().slice(0, 10);

    const projects = db
      .prepare(
        `SELECT
           p.id, p.project_ref, p.quotation_id, p.title, p.description, p.scope,
           UPPER(p.status) AS status, p.progress_percent, p.start_date, p.deadline,
           p.budget_minor, p.currency, p.started_at, p.completed_at, p.created_at, p.updated_at,
           q.quote_number,
           (SELECT COUNT(*) FROM project_milestones m WHERE m.project_id = p.id AND UPPER(m.status) != 'SKIPPED') AS milestone_count,
           (SELECT COUNT(*) FROM project_milestones m WHERE m.project_id = p.id AND UPPER(m.status) = 'COMPLETED') AS completed_milestones,
           (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id AND t.is_client_visible = 1) AS task_count,
           (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id AND t.is_client_visible = 1 AND UPPER(t.status) = 'COMPLETED') AS completed_tasks,
           (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id AND t.is_client_visible = 1 AND UPPER(t.status) != 'COMPLETED' AND t.due_date IS NOT NULL AND t.due_date != '' AND t.due_date < ?) AS overdue_tasks,
           (SELECT COUNT(*) FROM messages msg WHERE msg.project_id = p.id AND msg.sender_type = 'admin' AND msg.read_by_client = 0) AS unread_messages
         FROM projects p
         LEFT JOIN quotations q ON q.id = p.quotation_id
         WHERE p.client_id = ?
         ORDER BY p.updated_at DESC`
      )
      .all(todayIso, req.client!.clientId);

    res.setHeader('Cache-Control', 'no-store');
    res.json({projects});
  });

  router.get('/projects/:id', (req: AuthenticatedClientRequest, res: Response) => {
    const db = getDb();
    const id = sanitizeLine(req.params.id, 80);
    const todayIso = new Date().toISOString().slice(0, 10);

    // Explicitly excludes internal_notes and created_by_admin_id!
    const project = db
      .prepare(
        `SELECT
           p.id, p.project_ref, p.quotation_id, p.title, p.description, p.scope,
           UPPER(p.status) AS status, p.progress_percent, p.delivery_notes,
           p.start_date, p.deadline, p.budget_minor, p.currency,
           p.started_at, p.completed_at, p.created_at, p.updated_at,
           q.quote_number
         FROM projects p
         LEFT JOIN quotations q ON q.id = p.quotation_id
         WHERE p.id = ? AND p.client_id = ?`
      )
      .get(id, req.client!.clientId) as
      | {
          id: string;
          status: string;
          created_at: string;
          started_at: string | null;
          completed_at: string | null;
        }
      | undefined;

    if (!project) {
      res.status(404).json({error: 'Project not found.'});
      return;
    }

    const milestones = db
      .prepare(
        `SELECT id, title, description, start_date, due_date,
                UPPER(status) AS status, completion_percent, sort_order,
                completed_at, created_at
         FROM project_milestones
         WHERE project_id = ?
         ORDER BY sort_order ASC, created_at ASC`
      )
      .all(project.id) as Array<{status: string}>;

    // Strictly return ONLY client-visible tasks
    const tasks = (
      db
        .prepare(
          `SELECT id, title, description, UPPER(priority) AS priority,
                  assigned_to, due_date, UPPER(status) AS status,
                  completed_at, created_at, updated_at
           FROM project_tasks
           WHERE project_id = ? AND is_client_visible = 1
           ORDER BY
             CASE WHEN UPPER(status) = 'COMPLETED' THEN 1 ELSE 0 END ASC,
             COALESCE(due_date, '9999-12-31') ASC,
             created_at DESC`
        )
        .all(project.id) as Array<{
        id: string;
        due_date: string | null;
        status: string;
      }>
    ).map((t) => ({
      ...t,
      is_overdue:
        Boolean(t.due_date) &&
        t.due_date! < todayIso &&
        t.status !== 'COMPLETED',
    }));

    // Strictly return ONLY client-visible activity logs
    const activityLogs = db
      .prepare(
        `SELECT id, entity_type, action, summary, actor_type, created_at
         FROM project_activity_logs
         WHERE project_id = ? AND is_client_visible = 1
         ORDER BY created_at DESC
         LIMIT 40`
      )
      .all(project.id);

    const activeMilestones = milestones.filter((m) => m.status !== 'SKIPPED');
    const completedMilestones = activeMilestones.filter(
      (m) => m.status === 'COMPLETED'
    );

    const timelineStages = buildClientTimelineStages({
      status: project.status,
      createdAt: project.created_at,
      startedAt: project.started_at,
      completedAt: project.completed_at,
      milestonesTotal: activeMilestones.length,
      milestonesCompleted: completedMilestones.length,
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      project,
      milestones,
      tasks,
      activityLogs,
      timelineStages,
    });
  });

  // ===========================================================================
  // 5. CLIENT-SCOPED NOTIFICATIONS
  // ===========================================================================
  router.get(
    '/notifications',
    (req: AuthenticatedClientRequest, res: Response) => {
      syncApproachingTaskDeadlineNotifications();
      const db = getDb();
      const notifications = db
        .prepare(
          `SELECT id, type, title, message, entity_type, entity_id, is_read, created_at
           FROM notifications
           WHERE recipient_type = 'client' AND client_id = ?
           ORDER BY created_at DESC
           LIMIT 80`
        )
        .all(req.client!.clientId);

      const unreadRow = db
        .prepare(
          `SELECT COUNT(*) AS unreadCount
           FROM notifications
           WHERE recipient_type = 'client' AND client_id = ? AND is_read = 0`
        )
        .get(req.client!.clientId) as {unreadCount: number};

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        notifications,
        unreadCount: unreadRow?.unreadCount ?? 0,
      });
    }
  );

  router.patch(
    '/notifications/:id/read',
    (req: AuthenticatedClientRequest, res: Response) => {
      const db = getDb();
      const id = sanitizeLine(req.params.id, 80);
      const info = db
        .prepare(
          `UPDATE notifications
           SET is_read = 1
           WHERE id = ? AND recipient_type = 'client' AND client_id = ?`
        )
        .run(id, req.client!.clientId);

      if (info.changes === 0) {
        res.status(404).json({error: 'Notification not found.'});
        return;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({ok: true});
    }
  );

  router.post(
    '/notifications/read-all',
    (req: AuthenticatedClientRequest, res: Response) => {
      const db = getDb();
      db.prepare(
        `UPDATE notifications
         SET is_read = 1
         WHERE recipient_type = 'client' AND client_id = ? AND is_read = 0`
      ).run(req.client!.clientId);

      res.setHeader('Cache-Control', 'no-store');
      res.json({ok: true});
    }
  );

  return router;
}
