import crypto from 'node:crypto';
import {Router, type Response} from 'express';
import type {AuthenticatedAdminRequest} from './auth.ts';
import {getDatabaseStatus, getDb} from './db.ts';
import {isSmtpConfigured} from './emailService.ts';
import {
  createEnquiryReplyMessage,
  getEnquiryThreadMessages,
  type MessageAttachmentInput,
} from './messages.ts';
import {
  createNotification,
  syncApproachingTaskDeadlineNotifications,
} from './notificationsHelper.ts';
import {createAdminClientInviteHandler} from './projects.ts';
import {computeRevenueSummaryByCurrency} from './revenue.ts';

export const CLIENT_STATUSES = [
  'LEAD',
  'ACTIVE',
  'COMPLETED',
  'INACTIVE',
] as const;

const VALID_CLIENT_STATUS_SET = new Set<string>(CLIENT_STATUSES);

export const ENQUIRY_STATUSES = [
  'NEW',
  'REVIEWED',
  'IN_DISCUSSION',
  'QUOTATION_PENDING',
  'QUOTATION_SENT',
  'APPROVED',
  'REJECTED',
  'CLOSED',
] as const;

export type EnquiryWorkflowStatus = (typeof ENQUIRY_STATUSES)[number];

const VALID_ENQUIRY_STATUS_SET = new Set<string>(ENQUIRY_STATUSES);

function sanitizeSingleLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeMultiline(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function getDefaultStudioSettings() {
  return {
    businessName: 'Nexora Labs Creation',
    parentBrand: 'D Hub Studios',
    contactEmail: 'devanathdevanath36@gmail.com',
    contactPhone: '6380866798',
    defaultCurrency: 'INR',
    notifyNewEnquiry: true,
    notifyEnquiryStatusChange: true,
    notifyQuotationActivity: true,
  };
}

export function createAdminWorkspaceRouter(): Router {
  const router = Router();

  // ===========================================================================
  // A. OVERVIEW DASHBOARD
  // ===========================================================================
  router.get('/overview', (_req: AuthenticatedAdminRequest, res: Response) => {
    syncApproachingTaskDeadlineNotifications();
    const db = getDb();

    const enquiryStats = db
      .prepare(
        `SELECT
           COUNT(*) AS totalEnquiries,
           SUM(CASE WHEN UPPER(status) = 'NEW' THEN 1 ELSE 0 END) AS newEnquiries,
           SUM(CASE WHEN UPPER(status) = 'REVIEWED' THEN 1 ELSE 0 END) AS reviewedEnquiries,
           SUM(CASE WHEN UPPER(status) IN ('NEW', 'REVIEWED', 'IN_DISCUSSION', 'QUOTATION_PENDING') THEN 1 ELSE 0 END) AS pendingEnquiries
         FROM enquiries`
      )
      .get() as {
      totalEnquiries: number;
      newEnquiries: number | null;
      reviewedEnquiries: number | null;
      pendingEnquiries: number | null;
    };

    const clientStats = db
      .prepare(
        `SELECT
           COUNT(*) AS totalClients,
           SUM(CASE WHEN UPPER(COALESCE(status, 'LEAD')) = 'ACTIVE' THEN 1 ELSE 0 END) AS activeClients
         FROM clients`
      )
      .get() as {totalClients: number; activeClients: number | null};

    const quotationStats = db
      .prepare(
        `SELECT
           COUNT(*) AS totalQuotations,
           SUM(CASE WHEN UPPER(status) = 'DRAFT' THEN 1 ELSE 0 END) AS draftQuotations,
           SUM(CASE WHEN UPPER(status) IN ('SENT', 'VIEWED') THEN 1 ELSE 0 END) AS sentQuotations,
           SUM(CASE WHEN UPPER(status) IN ('SENT', 'VIEWED') THEN 1 ELSE 0 END) AS pendingClientResponses,
           SUM(CASE WHEN UPPER(status) = 'APPROVED' THEN 1 ELSE 0 END) AS approvedQuotations,
           SUM(CASE WHEN UPPER(status) = 'REJECTED' THEN 1 ELSE 0 END) AS rejectedQuotations,
           SUM(CASE WHEN UPPER(status) = 'REVISION_REQUESTED' THEN 1 ELSE 0 END) AS revisionRequestedQuotations
         FROM quotations`
      )
      .get() as {
      totalQuotations: number;
      draftQuotations: number | null;
      sentQuotations: number | null;
      pendingClientResponses: number | null;
      approvedQuotations: number | null;
      rejectedQuotations: number | null;
      revisionRequestedQuotations: number | null;
    };

    const projectStats = db
      .prepare(
        `SELECT
           COUNT(*) AS totalProjects,
           SUM(CASE WHEN UPPER(status) IN ('NEW_ENQUIRY', 'REQUIREMENT_DISCUSSION', 'PROPOSAL_SENT', 'APPROVED', 'IN_PROGRESS', 'REVIEW', 'UNDER_REVIEW', 'NOT_STARTED', 'ON_HOLD') THEN 1 ELSE 0 END) AS activeProjects,
           SUM(CASE WHEN UPPER(status) = 'COMPLETED' THEN 1 ELSE 0 END) AS completedProjects
         FROM projects`
      )
      .get() as {
      totalProjects: number;
      activeProjects: number | null;
      completedProjects: number | null;
    };

    const visitorStats = db
      .prepare(
        `SELECT
           COUNT(DISTINCT session_id) AS totalWebsiteVisitors,
           COUNT(DISTINCT visitor_hash) AS uniqueWebsiteVisitors
         FROM site_analytics_events
         WHERE event_type = 'pageview'`
      )
      .get() as {
      totalWebsiteVisitors: number;
      uniqueWebsiteVisitors: number;
    };

    const revenueByCurrency = computeRevenueSummaryByCurrency();
    const defaultCurrencyRow = db
      .prepare("SELECT value_json FROM studio_settings WHERE key = 'workspace'")
      .get() as {value_json: string} | undefined;
    let defaultCurrency = 'INR';
    if (defaultCurrencyRow?.value_json) {
      try {
        const parsed = JSON.parse(defaultCurrencyRow.value_json) as {
          defaultCurrency?: string;
        };
        if (parsed.defaultCurrency) defaultCurrency = parsed.defaultCurrency;
      } catch {
        // fallback to INR
      }
    }

    const unreadMessagesRow = db
      .prepare(
        `SELECT COUNT(*) AS unreadMessages
         FROM messages
         WHERE sender_type = 'client' AND read_by_admin = 0`
      )
      .get() as {unreadMessages: number};

    const notificationStats = db
      .prepare(
        `SELECT COUNT(*) AS unreadNotifications
         FROM notifications
         WHERE recipient_type = 'admin'
           AND is_read = 0
           AND LOWER(COALESCE(type, '')) NOT LIKE 'launch%'`
      )
      .get() as {unreadNotifications: number};

    const latestSubmissions = db
      .prepare(
        `SELECT
           id, reference_id, client_id, full_name, email, company_or_organization,
           project_name, service_interest, budget_range, target_timeline, status, submitted_at
         FROM enquiries
         ORDER BY submitted_at DESC
         LIMIT 6`
      )
      .all();

    const recentActivity = db
      .prepare(
        `SELECT id, type, title, message, entity_type, entity_id, is_read, created_at
         FROM notifications
         WHERE recipient_type = 'admin'
           AND LOWER(COALESCE(type, '')) NOT LIKE 'launch%'
         ORDER BY created_at DESC
         LIMIT 10`
      )
      .all();

    const recentFeedback = db
      .prepare(
        `SELECT id, client_name, project_name, rating, feedback_text, review_date,
                permission_to_publish, UPPER(publication_status) AS publication_status
         FROM client_reviews
         ORDER BY review_date DESC, created_at DESC
         LIMIT 5`
      )
      .all();

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      stats: {
        totalEnquiries: enquiryStats.totalEnquiries || 0,
        newEnquiries: enquiryStats.newEnquiries || 0,
        reviewedEnquiries: enquiryStats.reviewedEnquiries || 0,
        pendingEnquiries: enquiryStats.pendingEnquiries || 0,
        totalClients: clientStats.totalClients || 0,
        activeClients: clientStats.activeClients || 0,
        totalQuotations: quotationStats.totalQuotations || 0,
        draftQuotations: quotationStats.draftQuotations || 0,
        sentQuotations: quotationStats.sentQuotations || 0,
        pendingClientResponses: quotationStats.pendingClientResponses || 0,
        approvedQuotations: quotationStats.approvedQuotations || 0,
        rejectedQuotations: quotationStats.rejectedQuotations || 0,
        revisionRequestedQuotations:
          quotationStats.revisionRequestedQuotations || 0,
        totalProjects: projectStats.totalProjects || 0,
        activeProjects: projectStats.activeProjects || 0,
        completedProjects: projectStats.completedProjects || 0,
        totalWebsiteVisitors: visitorStats?.totalWebsiteVisitors || 0,
        uniqueWebsiteVisitors: visitorStats?.uniqueWebsiteVisitors || 0,
        unreadMessages: unreadMessagesRow?.unreadMessages || 0,
        unreadNotifications: notificationStats.unreadNotifications || 0,
        defaultCurrency,
        revenueByCurrency,
      },
      latestSubmissions,
      recentActivity,
      recentFeedback,
    });
  });

  // ===========================================================================
  // B. ENQUIRY MANAGEMENT
  // ===========================================================================
  router.get('/enquiries', (req: AuthenticatedAdminRequest, res: Response) => {
    const db = getDb();
    const q = sanitizeSingleLine(req.query.q, 120).toLowerCase();
    const status = sanitizeSingleLine(req.query.status, 40).toUpperCase();
    const dateFrom = sanitizeSingleLine(req.query.dateFrom, 40);
    const dateTo = sanitizeSingleLine(req.query.dateTo, 40);

    const conditions: string[] = [];
    const params: string[] = [];

    if (q) {
      conditions.push(
        `(LOWER(e.reference_id) LIKE ? OR LOWER(e.full_name) LIKE ? OR LOWER(e.email) LIKE ? OR LOWER(COALESCE(e.company_or_organization, '')) LIKE ? OR LOWER(COALESCE(e.project_name, '')) LIKE ? OR LOWER(e.service_interest) LIKE ?)`
      );
      const pattern = `%${q}%`;
      params.push(pattern, pattern, pattern, pattern, pattern, pattern);
    }

    if (status && status !== 'ALL' && VALID_ENQUIRY_STATUS_SET.has(status)) {
      conditions.push('UPPER(e.status) = ?');
      params.push(status);
    }

    if (dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      conditions.push('e.submitted_at >= ?');
      params.push(`${dateFrom}T00:00:00.000Z`);
    }

    if (dateTo && /^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      conditions.push('e.submitted_at <= ?');
      params.push(`${dateTo}T23:59:59.999Z`);
    }

    const whereSql =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const rows = db
      .prepare(
        `SELECT
           e.id, e.reference_id, e.client_id, e.full_name, e.email,
           e.phone, e.company_or_organization, e.project_name,
           e.service_interest, e.budget_range, e.target_timeline,
           e.project_summary, UPPER(e.status) AS status,
           e.smtp_message_id, e.client_ack_sent, e.submitted_at, e.updated_at,
           c.full_name AS client_record_name,
           (SELECT COUNT(*) FROM messages m WHERE m.enquiry_id = e.id) AS total_messages,
           (SELECT COUNT(*) FROM messages m WHERE m.enquiry_id = e.id AND m.sender_type = 'client' AND m.read_by_admin = 0) AS unread_messages,
           (SELECT body FROM messages m WHERE m.enquiry_id = e.id ORDER BY m.created_at DESC LIMIT 1) AS last_message_preview,
           (SELECT MAX(created_at) FROM messages m WHERE m.enquiry_id = e.id) AS last_message_at
         FROM enquiries e
         LEFT JOIN clients c ON c.id = e.client_id
         ${whereSql}
         ORDER BY COALESCE((SELECT MAX(created_at) FROM messages m WHERE m.enquiry_id = e.id), e.submitted_at) DESC
         LIMIT 200`
      )
      .all(...params);

    res.setHeader('Cache-Control', 'no-store');
    res.json({enquiries: rows});
  });

  router.get(
    '/enquiries/:id',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const id = sanitizeSingleLine(req.params.id, 80);
      const enquiry = db
        .prepare(
          `SELECT
             e.id, e.reference_id, e.client_id, e.full_name, e.email,
             e.phone, e.company_or_organization, e.project_name,
             e.service_interest, e.budget_range, e.target_timeline,
             e.project_summary, UPPER(e.status) AS status,
             e.smtp_message_id, e.client_ack_sent, e.submitted_at, e.updated_at
           FROM enquiries e
           WHERE e.id = ? OR e.reference_id = ?`
        )
        .get(id, id) as
        | {
            id: string;
            reference_id: string;
            client_id: string | null;
          }
        | undefined;

      if (!enquiry) {
        res.status(404).json({error: 'Enquiry not found.'});
        return;
      }

      const client = enquiry.client_id
        ? db
            .prepare(
              `SELECT id, full_name, email, phone, company, notes, created_at
               FROM clients WHERE id = ?`
            )
            .get(enquiry.client_id)
        : null;

      const statusHistory = db
        .prepare(
          `SELECT id, from_status, to_status, note, changed_by_email, created_at
           FROM enquiry_status_history
           WHERE enquiry_id = ?
           ORDER BY created_at DESC`
        )
        .all(enquiry.id);

      const quotations = db
        .prepare(
          `SELECT id, quote_number, title, status, total_amount_minor, currency, current_version, valid_until, created_at
           FROM quotations
           WHERE enquiry_id = ?
           ORDER BY created_at DESC`
        )
        .all(enquiry.id);

      const messages = getEnquiryThreadMessages({
        enquiryId: enquiry.id,
        viewer: 'admin',
        downloadPrefix: '/api/admin/messages/attachments',
        markAsRead: true,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        enquiry,
        client,
        statusHistory,
        quotations,
        messages,
      });
    }
  );

  router.post(
    '/enquiries/:id/messages',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const id = sanitizeSingleLine(req.params.id, 80);
      const enquiry = db
        .prepare(
          'SELECT id FROM enquiries WHERE id = ? OR UPPER(reference_id) = UPPER(?)'
        )
        .get(id, id) as {id: string} | undefined;

      if (!enquiry) {
        res.status(404).json({error: 'Enquiry not found.'});
        return;
      }

      const body = (req.body ?? {}) as {
        body?: unknown;
        attachment?: MessageAttachmentInput;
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
        enquiryId: enquiry.id,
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

  router.patch(
    '/enquiries/:id/status',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const id = sanitizeSingleLine(req.params.id, 80);
      const body = (req.body ?? {}) as {status?: unknown; note?: unknown};
      const nextStatus = sanitizeSingleLine(body.status, 40).toUpperCase();
      const note = sanitizeMultiline(body.note, 500);

      if (!VALID_ENQUIRY_STATUS_SET.has(nextStatus)) {
        res.status(400).json({error: 'Invalid enquiry status value.'});
        return;
      }

      const existing = db
        .prepare(
          'SELECT id, reference_id, client_id, full_name, UPPER(status) AS status FROM enquiries WHERE id = ?'
        )
        .get(id) as
        | {
            id: string;
            reference_id: string;
            client_id: string | null;
            full_name: string;
            status: string;
          }
        | undefined;

      if (!existing) {
        res.status(404).json({error: 'Enquiry not found.'});
        return;
      }

      const nowIso = new Date().toISOString();
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          'UPDATE enquiries SET status = ?, updated_at = ? WHERE id = ?'
        ).run(nextStatus, nowIso, existing.id);

        db.prepare(
          `INSERT INTO enquiry_status_history
             (id, enquiry_id, from_status, to_status, note, changed_by_admin_id, changed_by_email, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `ehs_${crypto.randomUUID()}`,
          existing.id,
          existing.status,
          nextStatus,
          note || null,
          req.admin?.id ?? null,
          req.admin?.email ?? null,
          nowIso
        );

        db.prepare(
          `INSERT INTO notifications
             (id, type, title, message, entity_type, entity_id, is_read, created_at)
           VALUES (?, 'enquiry_status', ?, ?, 'enquiry', ?, 0, ?)`
        ).run(
          `ntf_${crypto.randomUUID()}`,
          `Enquiry ${existing.reference_id} → ${nextStatus}`,
          `${existing.full_name} enquiry updated from ${existing.status} to ${nextStatus}.`,
          existing.id,
          nowIso
        );

        if (existing.client_id) {
          createNotification({
            recipientType: 'client',
            clientId: existing.client_id,
            type: 'enquiry_status',
            title: `Enquiry ${existing.reference_id} Status Updated`,
            message: `Your enquiry status is now ${nextStatus.replace(/_/g, ' ')}.`,
            entityType: 'enquiry',
            entityId: existing.reference_id,
            createdAt: nowIso,
          });
        }

        db.prepare(
          `INSERT INTO admin_audit_logs
             (id, admin_id, action, ip_address, metadata_json, created_at)
           VALUES (?, ?, 'enquiry.status_updated', ?, ?, ?)`
        ).run(
          `aud_${crypto.randomUUID()}`,
          req.admin?.id ?? null,
          sanitizeSingleLine(req.ip || '', 80),
          JSON.stringify({
            enquiryId: existing.id,
            fromStatus: existing.status,
            toStatus: nextStatus,
          }),
          nowIso
        );

        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({ok: true, status: nextStatus, updatedAt: nowIso});
    }
  );

  router.patch(
    '/enquiries/:id/assign-client',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const id = sanitizeSingleLine(req.params.id, 80);
      const clientId = sanitizeSingleLine((req.body ?? {}).clientId, 80);

      if (!clientId) {
        res.status(400).json({error: 'Client ID is required.'});
        return;
      }

      const enquiry = db
        .prepare('SELECT id FROM enquiries WHERE id = ?')
        .get(id) as {id: string} | undefined;
      if (!enquiry) {
        res.status(404).json({error: 'Enquiry not found.'});
        return;
      }

      const client = db
        .prepare('SELECT id, full_name, email FROM clients WHERE id = ?')
        .get(clientId) as
        | {id: string; full_name: string; email: string}
        | undefined;
      if (!client) {
        res.status(404).json({error: 'Selected client does not exist.'});
        return;
      }

      const nowIso = new Date().toISOString();
      db.prepare(
        'UPDATE enquiries SET client_id = ?, updated_at = ? WHERE id = ?'
      ).run(client.id, nowIso, enquiry.id);

      res.setHeader('Cache-Control', 'no-store');
      res.json({ok: true, client});
    }
  );

  // ===========================================================================
  // C. CLIENT MANAGEMENT
  // ===========================================================================
  router.get('/clients', (req: AuthenticatedAdminRequest, res: Response) => {
    const db = getDb();
    const q = sanitizeSingleLine(req.query.q, 120).toLowerCase();
    const statusFilter = sanitizeSingleLine(req.query.status, 30).toUpperCase();

    const conditions: string[] = [];
    const params: string[] = [];

    if (q) {
      conditions.push(
        `(LOWER(c.full_name) LIKE ? OR LOWER(c.email) LIKE ? OR LOWER(COALESCE(c.company, '')) LIKE ? OR LOWER(COALESCE(c.phone, '')) LIKE ?)`
      );
      const pattern = `%${q}%`;
      params.push(pattern, pattern, pattern, pattern);
    }

    if (
      statusFilter &&
      statusFilter !== 'ALL' &&
      VALID_CLIENT_STATUS_SET.has(statusFilter)
    ) {
      conditions.push("UPPER(COALESCE(c.status, 'LEAD')) = ?");
      params.push(statusFilter);
    }

    const whereSql =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const clients = db
      .prepare(
        `SELECT
           c.id, c.full_name, c.email, c.phone, c.secondary_contact, c.company,
           UPPER(COALESCE(c.status, 'LEAD')) AS status,
           c.project_requirements, c.communication_notes, c.notes,
           c.created_at, c.updated_at,
           COUNT(DISTINCT e.id) AS total_enquiries,
           MIN(e.submitted_at) AS first_enquiry_date,
           MAX(e.submitted_at) AS last_enquiry_date,
           COUNT(DISTINCT q.id) AS total_quotations,
           COUNT(DISTINCT p.id) AS total_projects,
           CASE
             WHEN MAX(ca.password_hash) IS NOT NULL THEN 'ACTIVE'
             WHEN MAX(ca.invite_token_hash) IS NOT NULL THEN 'INVITED'
             ELSE 'NOT_INVITED'
           END AS portal_status
         FROM clients c
         LEFT JOIN enquiries e ON e.client_id = c.id
         LEFT JOIN quotations q ON q.client_id = c.id
         LEFT JOIN projects p ON p.client_id = c.id
         LEFT JOIN client_accounts ca ON ca.client_id = c.id
         ${whereSql}
         GROUP BY c.id
         ORDER BY COALESCE(MAX(e.submitted_at), c.created_at) DESC
         LIMIT 200`
      )
      .all(...params);

    res.setHeader('Cache-Control', 'no-store');
    res.json({clients});
  });

  router.post('/clients', (req: AuthenticatedAdminRequest, res: Response) => {
    const db = getDb();
    const body = (req.body ?? {}) as {
      fullName?: unknown;
      email?: unknown;
      phone?: unknown;
      secondaryContact?: unknown;
      company?: unknown;
      status?: unknown;
      projectRequirements?: unknown;
      communicationNotes?: unknown;
      notes?: unknown;
    };

    const fullName = sanitizeSingleLine(body.fullName, 120);
    if (fullName.length < 2) {
      res
        .status(400)
        .json({error: 'Client name must be at least 2 characters.'});
      return;
    }

    const email = sanitizeSingleLine(body.email, 160).toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || !emailRegex.test(email)) {
      res.status(400).json({error: 'Please provide a valid email address.'});
      return;
    }

    const existing = db
      .prepare('SELECT id FROM clients WHERE LOWER(email) = LOWER(?)')
      .get(email) as {id: string} | undefined;
    if (existing) {
      res.status(409).json({
        error: 'A client profile with this email address already exists.',
      });
      return;
    }

    const phone = sanitizeSingleLine(body.phone, 40) || null;
    const secondaryContact =
      sanitizeSingleLine(body.secondaryContact, 120) || null;
    const company = sanitizeSingleLine(body.company, 160) || null;
    const rawStatus = sanitizeSingleLine(body.status, 30).toUpperCase() || 'LEAD';
    const status = VALID_CLIENT_STATUS_SET.has(rawStatus) ? rawStatus : 'LEAD';
    const projectRequirements =
      sanitizeMultiline(body.projectRequirements, 3000) || null;
    const communicationNotes =
      sanitizeMultiline(body.communicationNotes, 3000) || null;
    const notes = sanitizeMultiline(body.notes, 2000) || null;

    const nowIso = new Date().toISOString();
    const clientId = `cli_${crypto.randomUUID()}`;

    db.prepare(
      `INSERT INTO clients (
         id, full_name, email, phone, secondary_contact, company,
         status, project_requirements, communication_notes, notes,
         created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      clientId,
      fullName,
      email,
      phone,
      secondaryContact,
      company,
      status,
      projectRequirements,
      communicationNotes,
      notes,
      nowIso,
      nowIso
    );

    db.prepare(
      `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
       VALUES (?, ?, 'client.created', ?, ?, ?)`
    ).run(
      `aud_${crypto.randomUUID()}`,
      req.admin?.id ?? null,
      sanitizeSingleLine(req.ip || '', 80),
      JSON.stringify({clientId, email, status}),
      nowIso
    );

    const created = db
      .prepare(
        `SELECT id, full_name, email, phone, secondary_contact, company,
                UPPER(COALESCE(status, 'LEAD')) AS status,
                project_requirements, communication_notes, notes,
                created_at, updated_at
         FROM clients WHERE id = ?`
      )
      .get(clientId);

    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json({client: created});
  });

  router.get('/clients/:id', (req: AuthenticatedAdminRequest, res: Response) => {
    const db = getDb();
    const id = sanitizeSingleLine(req.params.id, 80);

    const client = db
      .prepare(
        `SELECT
           c.id, c.full_name, c.email, c.phone, c.secondary_contact, c.company,
           UPPER(COALESCE(c.status, 'LEAD')) AS status,
           c.project_requirements, c.communication_notes, c.notes,
           c.created_at, c.updated_at,
           MIN(e.submitted_at) AS first_enquiry_date,
           COUNT(DISTINCT e.id) AS total_enquiries,
           CASE
             WHEN MAX(ca.password_hash) IS NOT NULL THEN 'ACTIVE'
             WHEN MAX(ca.invite_token_hash) IS NOT NULL THEN 'INVITED'
             ELSE 'NOT_INVITED'
           END AS portal_status,
           MAX(ca.last_login_at) AS last_portal_login_at
         FROM clients c
         LEFT JOIN enquiries e ON e.client_id = c.id
         LEFT JOIN client_accounts ca ON ca.client_id = c.id
         WHERE c.id = ?
         GROUP BY c.id`
      )
      .get(id) as {id: string} | undefined;

    if (!client) {
      res.status(404).json({error: 'Client not found.'});
      return;
    }

    const enquiries = db
      .prepare(
        `SELECT
           id, reference_id, project_name, service_interest, budget_range,
           target_timeline, UPPER(status) AS status, submitted_at
         FROM enquiries
         WHERE client_id = ?
         ORDER BY submitted_at DESC`
      )
      .all(client.id);

    const quotations = db
      .prepare(
        `SELECT
           id, quote_number, title, status, total_amount_minor, currency,
           current_version, valid_until, created_at
         FROM quotations
         WHERE client_id = ?
         ORDER BY created_at DESC`
      )
      .all(client.id);

    const projects = db
      .prepare(
        `SELECT
           id, project_ref, title, UPPER(status) AS status, progress_percent,
           deadline, completed_at, budget_minor, currency, created_at
         FROM projects
         WHERE client_id = ?
         ORDER BY updated_at DESC`
      )
      .all(client.id);

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      client,
      enquiries,
      quotations,
      projects,
    });
  });

  router.post('/clients/:id/invite', createAdminClientInviteHandler());

  router.patch(
    '/clients/:id',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const id = sanitizeSingleLine(req.params.id, 80);
      const body = (req.body ?? {}) as {
        fullName?: unknown;
        phone?: unknown;
        secondaryContact?: unknown;
        company?: unknown;
        status?: unknown;
        projectRequirements?: unknown;
        communicationNotes?: unknown;
        notes?: unknown;
      };

      const existing = db
        .prepare(
          "SELECT id, UPPER(COALESCE(status, 'LEAD')) AS status FROM clients WHERE id = ?"
        )
        .get(id) as {id: string; status: string} | undefined;

      if (!existing) {
        res.status(404).json({error: 'Client not found.'});
        return;
      }

      const fullName = sanitizeSingleLine(body.fullName, 120);
      if (fullName.length < 2) {
        res.status(400).json({error: 'Client name must be at least 2 characters.'});
        return;
      }

      const phone = sanitizeSingleLine(body.phone, 40) || null;
      const secondaryContact =
        body.secondaryContact !== undefined
          ? sanitizeSingleLine(body.secondaryContact, 120) || null
          : undefined;
      const company = sanitizeSingleLine(body.company, 160) || null;
      const requestedStatus = sanitizeSingleLine(body.status, 30).toUpperCase();
      const nextStatus = VALID_CLIENT_STATUS_SET.has(requestedStatus)
        ? requestedStatus
        : existing.status;
      const projectRequirements =
        body.projectRequirements !== undefined
          ? sanitizeMultiline(body.projectRequirements, 3000) || null
          : undefined;
      const communicationNotes =
        body.communicationNotes !== undefined
          ? sanitizeMultiline(body.communicationNotes, 3000) || null
          : undefined;
      const notes = sanitizeMultiline(body.notes, 2000) || null;
      const nowIso = new Date().toISOString();

      db.prepare(
        `UPDATE clients
         SET full_name = ?,
             phone = ?,
             secondary_contact = COALESCE(?, secondary_contact),
             company = ?,
             status = ?,
             project_requirements = COALESCE(?, project_requirements),
             communication_notes = COALESCE(?, communication_notes),
             notes = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(
        fullName,
        phone,
        secondaryContact === undefined ? null : secondaryContact,
        company,
        nextStatus,
        projectRequirements === undefined ? null : projectRequirements,
        communicationNotes === undefined ? null : communicationNotes,
        notes,
        nowIso,
        existing.id
      );

      const updated = db
        .prepare(
          `SELECT id, full_name, email, phone, secondary_contact, company,
                  UPPER(COALESCE(status, 'LEAD')) AS status,
                  project_requirements, communication_notes, notes,
                  created_at, updated_at
           FROM clients WHERE id = ?`
        )
        .get(existing.id);

      res.setHeader('Cache-Control', 'no-store');
      res.json({client: updated});
    }
  );

  // ===========================================================================
  // D. NOTIFICATION CENTRE (launch/timer notifications excluded from active UI)
  // ===========================================================================
  router.get(
    '/notifications',
    (_req: AuthenticatedAdminRequest, res: Response) => {
      syncApproachingTaskDeadlineNotifications();
      const db = getDb();
      const notifications = db
        .prepare(
          `SELECT id, type, title, message, entity_type, entity_id, is_read, created_at
           FROM notifications
           WHERE recipient_type = 'admin'
             AND LOWER(COALESCE(type, '')) NOT LIKE 'launch%'
           ORDER BY created_at DESC
           LIMIT 100`
        )
        .all();

      const unreadRow = db
        .prepare(
          `SELECT COUNT(*) AS unreadCount
           FROM notifications
           WHERE recipient_type = 'admin'
             AND is_read = 0
             AND LOWER(COALESCE(type, '')) NOT LIKE 'launch%'`
        )
        .get() as {unreadCount: number};

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        notifications,
        unreadCount: unreadRow?.unreadCount ?? 0,
      });
    }
  );

  router.patch(
    '/notifications/:id/read',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const id = sanitizeSingleLine(req.params.id, 80);
      const info = db
        .prepare(
          "UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_type = 'admin'"
        )
        .run(id);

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
    (_req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      db.prepare(
        "UPDATE notifications SET is_read = 1 WHERE recipient_type = 'admin' AND is_read = 0"
      ).run();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ok: true});
    }
  );

  // ===========================================================================
  // E. SETTINGS & SESSION MANAGEMENT
  // ===========================================================================
  router.get(
    '/settings',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const row = db
        .prepare("SELECT value_json FROM studio_settings WHERE key = 'workspace'")
        .get() as {value_json: string} | undefined;

      const defaults = getDefaultStudioSettings();
      let workspaceSettings = defaults;
      if (row?.value_json) {
        try {
          workspaceSettings = {...defaults, ...JSON.parse(row.value_json)};
        } catch {
          workspaceSettings = defaults;
        }
      }

      const sessions = db
        .prepare(
          `SELECT id, ip_address, user_agent, expires_at, created_at, last_seen_at
           FROM admin_sessions
           WHERE admin_id = ? AND expires_at > ?
           ORDER BY last_seen_at DESC`
        )
        .all(req.admin?.id ?? '', new Date().toISOString()) as Array<{
        id: string;
        ip_address: string | null;
        user_agent: string | null;
        expires_at: string;
        created_at: string;
        last_seen_at: string;
      }>;

      const securityEvents = db
        .prepare(
          `SELECT id, action, ip_address, created_at
           FROM admin_audit_logs
           WHERE admin_id = ?
             AND action IN (
               'admin.login_success',
               'admin.login_failed',
               'admin.email_changed',
               'admin.email_change_failed',
               'admin.password_changed',
               'admin.password_change_failed',
               'admin.password_recovered',
               'admin.recovery_requested',
               'admin.other_sessions_revoked',
               'admin.session_revoked'
             )
           ORDER BY created_at DESC
           LIMIT 10`
        )
        .all(req.admin?.id ?? '');

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        profile: req.admin,
        workspaceSettings,
        sessions: sessions.map((s) => ({
          ...s,
          isCurrent: s.id === req.adminSession?.id,
        })),
        securityEvents,
        database: getDatabaseStatus(),
        smtpConfigured: isSmtpConfigured(),
      });
    }
  );

  router.patch(
    '/settings',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const body = (req.body ?? {}) as {
        fullName?: unknown;
        businessName?: unknown;
        parentBrand?: unknown;
        contactEmail?: unknown;
        contactPhone?: unknown;
        defaultCurrency?: unknown;
        notifyNewEnquiry?: unknown;
        notifyEnquiryStatusChange?: unknown;
        notifyQuotationActivity?: unknown;
      };

      const fullName = sanitizeSingleLine(body.fullName, 120);
      if (fullName && fullName.length < 2) {
        res.status(400).json({error: 'Full name must be at least 2 characters.'});
        return;
      }

      const defaults = getDefaultStudioSettings();
      const nextSettings = {
        businessName:
          sanitizeSingleLine(body.businessName, 120) || defaults.businessName,
        parentBrand:
          sanitizeSingleLine(body.parentBrand, 120) || defaults.parentBrand,
        contactEmail:
          sanitizeSingleLine(body.contactEmail, 160) || defaults.contactEmail,
        contactPhone:
          sanitizeSingleLine(body.contactPhone, 40) || defaults.contactPhone,
        defaultCurrency: ['INR', 'USD', 'EUR', 'GBP'].includes(
          sanitizeSingleLine(body.defaultCurrency, 10).toUpperCase()
        )
          ? sanitizeSingleLine(body.defaultCurrency, 10).toUpperCase()
          : defaults.defaultCurrency,
        notifyNewEnquiry:
          typeof body.notifyNewEnquiry === 'boolean'
            ? body.notifyNewEnquiry
            : defaults.notifyNewEnquiry,
        notifyEnquiryStatusChange:
          typeof body.notifyEnquiryStatusChange === 'boolean'
            ? body.notifyEnquiryStatusChange
            : defaults.notifyEnquiryStatusChange,
        notifyQuotationActivity:
          typeof body.notifyQuotationActivity === 'boolean'
            ? body.notifyQuotationActivity
            : defaults.notifyQuotationActivity,
      };

      const nowIso = new Date().toISOString();
      db.exec('BEGIN IMMEDIATE');
      try {
        if (fullName && req.admin?.id) {
          db.prepare(
            'UPDATE admins SET full_name = ?, updated_at = ? WHERE id = ?'
          ).run(fullName, nowIso, req.admin.id);
        }

        db.prepare(
          `INSERT INTO studio_settings (key, value_json, updated_by_admin_id, updated_at)
           VALUES ('workspace', ?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET
             value_json = excluded.value_json,
             updated_by_admin_id = excluded.updated_by_admin_id,
             updated_at = excluded.updated_at`
        ).run(JSON.stringify(nextSettings), req.admin?.id ?? null, nowIso);

        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        profile: {
          ...req.admin,
          ...(fullName ? {fullName} : {}),
        },
        workspaceSettings: nextSettings,
      });
    }
  );

  router.post(
    '/settings/sessions/revoke-others',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const adminId = req.admin?.id ?? '';
      const currentSessionId = req.adminSession?.id ?? '';
      const info = db
        .prepare('DELETE FROM admin_sessions WHERE admin_id = ? AND id != ?')
        .run(adminId, currentSessionId);

      const revokedCount = Number(info.changes ?? 0);
      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, 'admin.other_sessions_revoked', ?, ?, ?)`
      ).run(
        `aud_${crypto.randomUUID()}`,
        adminId,
        sanitizeSingleLine(req.ip || req.socket.remoteAddress || '', 80),
        JSON.stringify({revokedCount}),
        new Date().toISOString()
      );

      res.setHeader('Cache-Control', 'no-store');
      res.json({ok: true, revokedCount});
    }
  );

  router.delete(
    '/settings/sessions/:sessionId',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const sessionId = sanitizeSingleLine(req.params.sessionId, 80);
      if (sessionId === req.adminSession?.id) {
        res.status(400).json({
          error: 'Use Sign Out to end your active current session.',
        });
        return;
      }

      const info = db
        .prepare(
          'DELETE FROM admin_sessions WHERE id = ? AND admin_id = ?'
        )
        .run(sessionId, req.admin?.id ?? '');

      if (info.changes === 0) {
        res.status(404).json({error: 'Session not found.'});
        return;
      }

      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, 'admin.session_revoked', ?, ?, ?)`
      ).run(
        `aud_${crypto.randomUUID()}`,
        req.admin?.id ?? '',
        sanitizeSingleLine(req.ip || req.socket.remoteAddress || '', 80),
        JSON.stringify({sessionId}),
        new Date().toISOString()
      );

      res.setHeader('Cache-Control', 'no-store');
      res.json({ok: true});
    }
  );

  return router;
}
