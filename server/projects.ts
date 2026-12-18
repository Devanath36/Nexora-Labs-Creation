import crypto from 'node:crypto';
import {Router, type Response} from 'express';
import {
  getWritableAdminId,
  type AuthenticatedAdminRequest,
} from './auth.ts';
import {issueClientPortalInvite} from './clientAuth.ts';
import {getDb} from './db.ts';
import {sendProjectNotificationEmail} from './emailService.ts';
import {
  createNotification,
  syncApproachingTaskDeadlineNotifications,
} from './notificationsHelper.ts';

export const PROJECT_STATUSES = [
  'NEW_ENQUIRY',
  'REQUIREMENT_DISCUSSION',
  'PROPOSAL_SENT',
  'APPROVED',
  'IN_PROGRESS',
  'REVIEW',
  'COMPLETED',
  'CANCELLED',
] as const;

export const LEGACY_PROJECT_STATUSES = [
  'NOT_STARTED',
  'ON_HOLD',
  'UNDER_REVIEW',
] as const;

export const MILESTONE_STATUSES = [
  'PENDING',
  'IN_PROGRESS',
  'COMPLETED',
  'SKIPPED',
] as const;

export const TASK_STATUSES = [
  'TODO',
  'IN_PROGRESS',
  'REVIEW',
  'COMPLETED',
] as const;

export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;

const VALID_PROJECT_STATUS_SET = new Set<string>([
  ...PROJECT_STATUSES,
  ...LEGACY_PROJECT_STATUSES,
]);
const VALID_MILESTONE_STATUS_SET = new Set<string>(MILESTONE_STATUSES);
const VALID_TASK_STATUS_SET = new Set<string>(TASK_STATUSES);
const VALID_TASK_PRIORITY_SET = new Set<string>(TASK_PRIORITIES);
const ALLOWED_CURRENCIES = new Set(['INR', 'USD', 'EUR', 'GBP']);

function sanitizeLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeMultiline(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function sanitizeDateInput(value: unknown): string | null {
  const raw = sanitizeLine(value, 30);
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }
  return null;
}

function toMinorUnits(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

function generateNextProjectRef(): string {
  const db = getDb();
  const year = new Date().getUTCFullYear();
  db.prepare(
    `INSERT INTO project_sequences (year, last_seq)
     VALUES (?, 0)
     ON CONFLICT(year) DO NOTHING`
  ).run(year);
  db.prepare(
    'UPDATE project_sequences SET last_seq = last_seq + 1 WHERE year = ?'
  ).run(year);
  const row = db
    .prepare('SELECT last_seq FROM project_sequences WHERE year = ?')
    .get(year) as {last_seq: number};
  const seq = String(row.last_seq).padStart(4, '0');
  return `NLC-PRJ-${year}-${seq}`;
}

function logProjectActivity(params: {
  projectId: string;
  entityType: 'project' | 'milestone' | 'task' | 'message';
  entityId?: string | null;
  action: string;
  summary: string;
  details?: Record<string, unknown>;
  isClientVisible?: boolean;
  actorType: 'admin' | 'client' | 'system';
  actorLabel?: string | null;
  createdAt?: string;
}): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO project_activity_logs
       (id, project_id, entity_type, entity_id, action, summary, details_json, is_client_visible, actor_type, actor_label, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    `pal_${crypto.randomUUID()}`,
    params.projectId,
    params.entityType,
    params.entityId ?? null,
    params.action,
    params.summary,
    params.details ? JSON.stringify(params.details) : null,
    params.isClientVisible === false ? 0 : 1,
    params.actorType,
    params.actorLabel ?? null,
    params.createdAt || new Date().toISOString()
  );
}

export function recalculateProjectProgress(projectId: string): number {
  const db = getDb();
  const project = db
    .prepare('SELECT status, progress_percent FROM projects WHERE id = ?')
    .get(projectId) as {status: string; progress_percent: number} | undefined;
  if (!project) return 0;

  if (project.status.toUpperCase() === 'COMPLETED') {
    db.prepare('UPDATE projects SET progress_percent = 100 WHERE id = ?').run(
      projectId
    );
    return 100;
  }

  const milestones = db
    .prepare(
      `SELECT UPPER(status) AS status, completion_percent
       FROM project_milestones
       WHERE project_id = ? AND UPPER(status) != 'SKIPPED'`
    )
    .all(projectId) as Array<{status: string; completion_percent: number}>;

  let nextPercent = project.progress_percent;
  if (milestones.length > 0) {
    const sum = milestones.reduce((acc, m) => {
      if (m.status === 'COMPLETED') return acc + 100;
      const pct = Math.max(0, Math.min(100, Number(m.completion_percent) || 0));
      return acc + pct;
    }, 0);
    nextPercent = Math.round(sum / milestones.length);
  } else {
    const taskCounts = db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN UPPER(status) = 'COMPLETED' THEN 1 ELSE 0 END) AS done
         FROM project_tasks
         WHERE project_id = ?`
      )
      .get(projectId) as {total: number; done: number | null};
    if ((taskCounts.total || 0) > 0) {
      nextPercent = Math.round(
        ((taskCounts.done || 0) / taskCounts.total) * 100
      );
    }
  }

  const clamped = Math.max(0, Math.min(100, nextPercent));
  db.prepare(
    'UPDATE projects SET progress_percent = ?, updated_at = ? WHERE id = ?'
  ).run(clamped, new Date().toISOString(), projectId);
  return clamped;
}

export function createAdminProjectsRouter(): Router {
  const router = Router();

  // ===========================================================================
  // 1. PROJECT DASHBOARD & LISTING
  // ===========================================================================
  router.get('/', (req: AuthenticatedAdminRequest, res: Response) => {
    syncApproachingTaskDeadlineNotifications();
    const db = getDb();

    const q = sanitizeLine(req.query.q, 120).toLowerCase();
    const status = sanitizeLine(req.query.status, 40).toUpperCase();
    const clientId = sanitizeLine(req.query.clientId, 80);
    const overdueOnly = req.query.overdueOnly === 'true';
    const todayIso = new Date().toISOString().slice(0, 10);

    const conditions: string[] = [];
    const params: string[] = [];

    if (q) {
      conditions.push(
        `(LOWER(p.project_ref) LIKE ? OR LOWER(p.title) LIKE ? OR LOWER(COALESCE(c.full_name, '')) LIKE ? OR LOWER(COALESCE(c.company, '')) LIKE ? OR LOWER(COALESCE(q.quote_number, '')) LIKE ?)`
      );
      const pattern = `%${q}%`;
      params.push(pattern, pattern, pattern, pattern, pattern);
    }

    if (status && status !== 'ALL' && VALID_PROJECT_STATUS_SET.has(status)) {
      conditions.push('UPPER(p.status) = ?');
      params.push(status);
    }

    if (clientId) {
      conditions.push('p.client_id = ?');
      params.push(clientId);
    }

    if (overdueOnly) {
      conditions.push(
        `p.deadline IS NOT NULL AND p.deadline != '' AND p.deadline < ? AND UPPER(p.status) NOT IN ('COMPLETED', 'CANCELLED')`
      );
      params.push(todayIso);
    }

    const whereSql =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const projects = db
      .prepare(
        `SELECT
           p.id, p.project_ref, p.client_id, p.quotation_id, p.enquiry_id,
           p.title, p.description, p.scope, p.requirements, p.technologies,
           UPPER(p.status) AS status,
           p.progress_percent, p.start_date, p.deadline, p.budget_minor, p.currency,
           p.started_at, p.completed_at, p.created_at, p.updated_at,
           c.full_name AS client_name, c.email AS client_email, c.company AS client_company,
           q.quote_number,
           (SELECT COUNT(*) FROM project_milestones m WHERE m.project_id = p.id AND UPPER(m.status) != 'SKIPPED') AS milestone_count,
           (SELECT COUNT(*) FROM project_milestones m WHERE m.project_id = p.id AND UPPER(m.status) = 'COMPLETED') AS completed_milestones,
           (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id) AS task_count,
           (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id AND UPPER(t.status) = 'COMPLETED') AS completed_tasks,
           (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id AND UPPER(t.status) != 'COMPLETED' AND t.due_date IS NOT NULL AND t.due_date != '' AND t.due_date < ?) AS overdue_tasks,
           (SELECT COUNT(*) FROM messages msg WHERE msg.project_id = p.id AND msg.sender_type = 'client' AND msg.read_by_admin = 0) AS unread_messages
         FROM projects p
         LEFT JOIN clients c ON c.id = p.client_id
         LEFT JOIN quotations q ON q.id = p.quotation_id
         ${whereSql}
         ORDER BY p.updated_at DESC
         LIMIT 200`
      )
      .all(todayIso, ...params);

    const aggStats = db
      .prepare(
        `SELECT
           COUNT(*) AS totalProjects,
           SUM(CASE WHEN UPPER(status) IN ('NEW_ENQUIRY', 'REQUIREMENT_DISCUSSION', 'PROPOSAL_SENT', 'APPROVED', 'IN_PROGRESS', 'REVIEW', 'UNDER_REVIEW') THEN 1 ELSE 0 END) AS activeProjects,
           SUM(CASE WHEN UPPER(status) IN ('NOT_STARTED', 'NEW_ENQUIRY') THEN 1 ELSE 0 END) AS notStartedProjects,
           SUM(CASE WHEN UPPER(status) = 'ON_HOLD' THEN 1 ELSE 0 END) AS onHoldProjects,
           SUM(CASE WHEN UPPER(status) = 'COMPLETED' THEN 1 ELSE 0 END) AS completedProjects,
           SUM(CASE WHEN UPPER(status) = 'CANCELLED' THEN 1 ELSE 0 END) AS cancelledProjects,
           SUM(CASE WHEN deadline IS NOT NULL AND deadline != '' AND deadline < ? AND UPPER(status) NOT IN ('COMPLETED', 'CANCELLED') THEN 1 ELSE 0 END) AS overdueProjects,
           AVG(CASE WHEN UPPER(status) != 'CANCELLED' THEN progress_percent ELSE NULL END) AS avgCompletion
         FROM projects`
      )
      .get(todayIso) as {
      totalProjects: number;
      activeProjects: number | null;
      notStartedProjects: number | null;
      onHoldProjects: number | null;
      completedProjects: number | null;
      cancelledProjects: number | null;
      overdueProjects: number | null;
      avgCompletion: number | null;
    };

    const upcomingMilestones = db
      .prepare(
        `SELECT
           m.id, m.project_id, m.title, m.due_date, UPPER(m.status) AS status,
           m.completion_percent, p.project_ref, p.title AS project_title, c.full_name AS client_name
         FROM project_milestones m
         INNER JOIN projects p ON p.id = m.project_id
         LEFT JOIN clients c ON c.id = p.client_id
         WHERE UPPER(m.status) IN ('PENDING', 'IN_PROGRESS')
           AND UPPER(p.status) NOT IN ('COMPLETED', 'CANCELLED')
           AND m.due_date IS NOT NULL AND m.due_date != ''
         ORDER BY m.due_date ASC
         LIMIT 10`
      )
      .all();

    const overdueTasksCountRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM project_tasks t
         INNER JOIN projects p ON p.id = t.project_id
         WHERE UPPER(t.status) != 'COMPLETED'
           AND UPPER(p.status) NOT IN ('COMPLETED', 'CANCELLED')
           AND t.due_date IS NOT NULL AND t.due_date != '' AND t.due_date < ?`
      )
      .get(todayIso) as {cnt: number};

    const approvedQuotationsAvailable = db
      .prepare(
        `SELECT
           q.id, q.quote_number, q.client_id, q.enquiry_id, q.title,
           q.client_name, q.client_company, q.scope_summary,
           q.total_amount_minor, q.currency, q.estimated_completion_date
         FROM quotations q
         LEFT JOIN projects p ON p.quotation_id = q.id
         WHERE UPPER(q.status) = 'APPROVED' AND p.id IS NULL
         ORDER BY q.responded_at DESC, q.created_at DESC`
      )
      .all();

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      stats: {
        totalProjects: aggStats.totalProjects || 0,
        activeProjects: aggStats.activeProjects || 0,
        notStartedProjects: aggStats.notStartedProjects || 0,
        onHoldProjects: aggStats.onHoldProjects || 0,
        completedProjects: aggStats.completedProjects || 0,
        cancelledProjects: aggStats.cancelledProjects || 0,
        overdueProjects: aggStats.overdueProjects || 0,
        overallCompletionPercent: Math.round(aggStats.avgCompletion || 0),
        upcomingMilestonesCount: upcomingMilestones.length,
        overdueTasksCount: overdueTasksCountRow?.cnt || 0,
      },
      upcomingMilestones,
      approvedQuotationsAvailable,
      projects,
    });
  });

  // ===========================================================================
  // 2. CREATE PROJECT (FROM APPROVED QUOTATION OR EXISTING CLIENT)
  // ===========================================================================
  router.post('/', (req: AuthenticatedAdminRequest, res: Response) => {
    const body = (req.body ?? {}) as {
      quotationId?: unknown;
      clientId?: unknown;
      title?: unknown;
      description?: unknown;
      scope?: unknown;
      requirements?: unknown;
      technologies?: unknown;
      startDate?: unknown;
      deadline?: unknown;
      completedAt?: unknown;
      budget?: unknown;
      currency?: unknown;
      status?: unknown;
      deliveryNotes?: unknown;
      internalNotes?: unknown;
      initialMilestones?: unknown;
    };

    const db = getDb();
    const quotationId = sanitizeLine(body.quotationId, 80) || null;
    let clientId = sanitizeLine(body.clientId, 80) || null;
    let enquiryId: string | null = null;
    let defaultTitle = sanitizeLine(body.title, 180);
    let defaultScope = sanitizeMultiline(body.scope, 5000);
    let defaultDescription = sanitizeMultiline(body.description, 3000);
    let defaultDeadline = sanitizeDateInput(body.deadline);
    let budgetMinor =
      body.budget !== undefined && body.budget !== '' && body.budget !== null
        ? toMinorUnits(body.budget)
        : 0;
    let currency = sanitizeLine(body.currency, 10).toUpperCase() || 'INR';
    if (!ALLOWED_CURRENCIES.has(currency)) currency = 'INR';

    if (quotationId) {
      const quotation = db
        .prepare(
          `SELECT id, quote_number, client_id, enquiry_id, title, project_description,
                  scope_summary, total_amount_minor, currency, estimated_completion_date,
                  UPPER(status) AS status
           FROM quotations WHERE id = ?`
        )
        .get(quotationId) as
        | {
            id: string;
            quote_number: string;
            client_id: string | null;
            enquiry_id: string | null;
            title: string;
            project_description: string | null;
            scope_summary: string;
            total_amount_minor: number;
            currency: string;
            estimated_completion_date: string | null;
            status: string;
          }
        | undefined;

      if (!quotation) {
        res.status(404).json({error: 'Selected quotation not found.'});
        return;
      }
      if (quotation.status !== 'APPROVED') {
        res.status(409).json({
          error:
            'Projects can only be created from quotations with APPROVED status.',
        });
        return;
      }

      const existingForQuote = db
        .prepare('SELECT id, project_ref FROM projects WHERE quotation_id = ?')
        .get(quotation.id) as {id: string; project_ref: string} | undefined;
      if (existingForQuote) {
        res.status(409).json({
          error: `A project (${existingForQuote.project_ref}) already exists for quotation ${quotation.quote_number}.`,
        });
        return;
      }

      if (!clientId) clientId = quotation.client_id;
      enquiryId = quotation.enquiry_id;
      if (!defaultTitle) defaultTitle = quotation.title;
      if (!defaultScope) defaultScope = quotation.scope_summary;
      if (!defaultDescription && quotation.project_description) {
        defaultDescription = quotation.project_description;
      }
      if (!defaultDeadline && quotation.estimated_completion_date) {
        defaultDeadline = sanitizeDateInput(quotation.estimated_completion_date);
      }
      if (body.budget === undefined || body.budget === '' || body.budget === null) {
        budgetMinor = quotation.total_amount_minor;
      }
      if (!body.currency && ALLOWED_CURRENCIES.has(quotation.currency)) {
        currency = quotation.currency;
      }
    }

    if (!clientId) {
      res.status(400).json({error: 'A client must be associated with the project.'});
      return;
    }

    const client = db
      .prepare('SELECT id, full_name, email FROM clients WHERE id = ?')
      .get(clientId) as
      | {id: string; full_name: string; email: string}
      | undefined;
    if (!client) {
      res.status(404).json({error: 'Associated client record not found.'});
      return;
    }

    if (defaultTitle.length < 3) {
      res.status(400).json({error: 'Project title must be at least 3 characters.'});
      return;
    }

    const rawStatus = sanitizeLine(body.status, 30).toUpperCase() || 'NEW_ENQUIRY';
    const status = VALID_PROJECT_STATUS_SET.has(rawStatus)
      ? rawStatus
      : 'NEW_ENQUIRY';
    const startDate =
      sanitizeDateInput(body.startDate) || new Date().toISOString().slice(0, 10);
    const requirements =
      sanitizeMultiline(body.requirements, 5000) || defaultScope || null;
    const technologies = sanitizeLine(body.technologies, 600) || null;
    const deliveryNotes = sanitizeMultiline(body.deliveryNotes, 2000) || null;
    const internalNotes = sanitizeMultiline(body.internalNotes, 3000) || null;

    const rawMilestones = Array.isArray(body.initialMilestones)
      ? body.initialMilestones.slice(0, 20)
      : [];

    const nowIso = new Date().toISOString();
    const explicitCompletedAt = sanitizeDateInput(body.completedAt);
    const completedAt =
      status === 'COMPLETED' ? explicitCompletedAt || nowIso : null;
    const projectId = `prj_${crypto.randomUUID()}`;
    let projectRef = '';

    db.exec('BEGIN IMMEDIATE');
    try {
      projectRef = generateNextProjectRef();

      db.prepare(
        `INSERT INTO projects (
           id, project_ref, client_id, quotation_id, enquiry_id, title, description, scope,
           requirements, technologies,
           status, progress_percent, delivery_notes, internal_notes, start_date, deadline,
           budget_minor, currency, created_by_admin_id, started_at, completed_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        projectId,
        projectRef,
        client.id,
        quotationId,
        enquiryId,
        defaultTitle,
        defaultDescription || null,
        defaultScope || requirements || null,
        requirements,
        technologies,
        status,
        status === 'COMPLETED' ? 100 : 0,
        deliveryNotes,
        internalNotes,
        startDate,
        defaultDeadline,
        budgetMinor,
        currency,
        getWritableAdminId(req),
        ['IN_PROGRESS', 'APPROVED', 'REVIEW', 'UNDER_REVIEW'].includes(status)
          ? nowIso
          : null,
        completedAt,
        nowIso,
        nowIso
      );

      let sortIdx = 1;
      for (const mRaw of rawMilestones) {
        const m = (mRaw ?? {}) as {
          title?: unknown;
          description?: unknown;
          startDate?: unknown;
          dueDate?: unknown;
        };
        const mTitle = sanitizeLine(m.title, 160);
        if (!mTitle) continue;
        db.prepare(
          `INSERT INTO project_milestones
             (id, project_id, title, description, start_date, due_date, status, completion_percent, sort_order, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'PENDING', 0, ?, NULL, ?, ?)`
        ).run(
          `mls_${crypto.randomUUID()}`,
          projectId,
          mTitle,
          sanitizeMultiline(m.description, 1000) || null,
          sanitizeDateInput(m.startDate) || startDate,
          sanitizeDateInput(m.dueDate) || defaultDeadline,
          sortIdx++,
          nowIso,
          nowIso
        );
      }

      // Ensure conversation thread exists for this project
      db.prepare(
        `INSERT INTO conversations (id, project_id, client_id, subject, last_message_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, NULL, ?, ?)`
      ).run(
        `cnv_${crypto.randomUUID()}`,
        projectId,
        client.id,
        `${projectRef} — ${defaultTitle}`,
        nowIso,
        nowIso
      );

      logProjectActivity({
        projectId,
        entityType: 'project',
        entityId: projectId,
        action: 'project.created',
        summary: `Project ${projectRef} created (${status.replace(/_/g, ' ')}).`,
        details: {quotationId, clientId: client.id},
        isClientVisible: true,
        actorType: 'admin',
        actorLabel: req.admin?.email ?? 'admin',
        createdAt: nowIso,
      });

      createNotification({
        recipientType: 'admin',
        type: 'project_created',
        title: `Project Created (${projectRef})`,
        message: `${defaultTitle} initialized for ${client.full_name}.`,
        entityType: 'project',
        entityId: projectId,
        createdAt: nowIso,
      });

      createNotification({
        recipientType: 'client',
        clientId: client.id,
        type: 'project_created',
        title: `New Project Started (${projectRef})`,
        message: `Your project "${defaultTitle}" has been created in the Client Portal.`,
        entityType: 'project',
        entityId: projectId,
        createdAt: nowIso,
      });

      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, 'project.created', ?, ?, ?)`
      ).run(
        `aud_${crypto.randomUUID()}`,
        getWritableAdminId(req),
        sanitizeLine(req.ip || '', 80),
        JSON.stringify({projectId, projectRef, clientId: client.id, quotationId}),
        nowIso
      );

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    // Best-effort optional email notification
    void sendProjectNotificationEmail({
      recipientEmail: client.email,
      recipientName: client.full_name,
      subject: `New Project Created (${projectRef}) – Nexora Labs Creation`,
      heading: `Project ${projectRef} Initialized`,
      bodyText: `Your project "${defaultTitle}" is now active in the Nexora Labs Creation Client Portal. You can track milestones, deadlines, and communicate directly with our studio.`,
    });

    const created = db
      .prepare('SELECT * FROM projects WHERE id = ?')
      .get(projectId);

    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json({project: created});
  });

  // ===========================================================================
  // 3. PROJECT DETAIL
  // ===========================================================================
  router.get('/:id', (req: AuthenticatedAdminRequest, res: Response) => {
    const db = getDb();
    const id = sanitizeLine(req.params.id, 80);
    const todayIso = new Date().toISOString().slice(0, 10);

    const project = db
      .prepare(
        `SELECT
           p.id, p.project_ref, p.client_id, p.quotation_id, p.enquiry_id,
           p.title, p.description, p.scope, p.requirements, p.technologies,
           UPPER(p.status) AS status,
           p.progress_percent, p.delivery_notes, p.internal_notes,
           p.start_date, p.deadline, p.budget_minor, p.currency,
           p.started_at, p.completed_at, p.created_at, p.updated_at
         FROM projects p
         WHERE p.id = ? OR p.project_ref = ?`
      )
      .get(id, id) as
      | {
          id: string;
          project_ref: string;
          client_id: string | null;
          quotation_id: string | null;
        }
      | undefined;

    if (!project) {
      res.status(404).json({error: 'Project not found.'});
      return;
    }

    const client = project.client_id
      ? db
          .prepare(
            `SELECT c.id, c.full_name, c.email, c.phone, c.company,
                    CASE WHEN ca.password_hash IS NOT NULL THEN 1 ELSE 0 END AS portal_active
             FROM clients c
             LEFT JOIN client_accounts ca ON ca.client_id = c.id
             WHERE c.id = ?`
          )
          .get(project.client_id)
      : null;

    const quotation = project.quotation_id
      ? db
          .prepare(
            `SELECT id, quote_number, title, UPPER(status) AS status, total_amount_minor, currency, current_version
             FROM quotations WHERE id = ?`
          )
          .get(project.quotation_id)
      : null;

    const milestones = db
      .prepare(
        `SELECT id, project_id, title, description, start_date, due_date,
                UPPER(status) AS status, completion_percent, sort_order, notes,
                completed_at, created_at, updated_at
         FROM project_milestones
         WHERE project_id = ?
         ORDER BY sort_order ASC, created_at ASC`
      )
      .all(project.id);

    const tasks = (
      db
        .prepare(
          `SELECT id, project_id, title, description, UPPER(priority) AS priority,
                  assigned_to, due_date, UPPER(status) AS status, is_client_visible,
                  completed_at, created_at, updated_at
           FROM project_tasks
           WHERE project_id = ?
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

    const activityLogs = db
      .prepare(
        `SELECT id, entity_type, entity_id, action, summary, is_client_visible,
                actor_type, actor_label, created_at
         FROM project_activity_logs
         WHERE project_id = ?
         ORDER BY created_at DESC
         LIMIT 60`
      )
      .all(project.id);

    const conversation = db
      .prepare(
        `SELECT c.id, c.subject, c.last_message_at,
                (SELECT COUNT(*) FROM messages m WHERE m.project_id = c.project_id) AS message_count,
                (SELECT COUNT(*) FROM messages m WHERE m.project_id = c.project_id AND m.sender_type = 'client' AND m.read_by_admin = 0) AS unread_count
         FROM conversations c
         WHERE c.project_id = ?`
      )
      .get(project.id);

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      project,
      client,
      quotation,
      milestones,
      tasks,
      activityLogs,
      conversation,
    });
  });

  // ===========================================================================
  // 4. UPDATE PROJECT METADATA & STATUS
  // ===========================================================================
  router.patch('/:id', (req: AuthenticatedAdminRequest, res: Response) => {
    const db = getDb();
    const id = sanitizeLine(req.params.id, 80);
    const existing = db
      .prepare(
        `SELECT id, project_ref, client_id, title, UPPER(status) AS status, started_at, completed_at
         FROM projects WHERE id = ?`
      )
      .get(id) as
      | {
          id: string;
          project_ref: string;
          client_id: string | null;
          title: string;
          status: string;
          started_at: string | null;
          completed_at: string | null;
        }
      | undefined;

    if (!existing) {
      res.status(404).json({error: 'Project not found.'});
      return;
    }

    const body = (req.body ?? {}) as {
      title?: unknown;
      description?: unknown;
      scope?: unknown;
      requirements?: unknown;
      technologies?: unknown;
      status?: unknown;
      startDate?: unknown;
      deadline?: unknown;
      completedAt?: unknown;
      budget?: unknown;
      currency?: unknown;
      deliveryNotes?: unknown;
      internalNotes?: unknown;
      progressPercent?: unknown;
    };

    const title = sanitizeLine(body.title, 180) || existing.title;
    if (title.length < 3) {
      res.status(400).json({error: 'Project title must be at least 3 characters.'});
      return;
    }

    const requestedStatus = sanitizeLine(body.status, 30).toUpperCase();
    const nextStatus = VALID_PROJECT_STATUS_SET.has(requestedStatus)
      ? requestedStatus
      : existing.status;

    const nowIso = new Date().toISOString();
    const startedAt =
      existing.started_at ||
      (['IN_PROGRESS', 'APPROVED', 'REVIEW', 'UNDER_REVIEW'].includes(nextStatus)
        ? nowIso
        : null);
    const explicitCompletedAt =
      body.completedAt !== undefined ? sanitizeDateInput(body.completedAt) : undefined;
    const completedAt =
      explicitCompletedAt !== undefined
        ? explicitCompletedAt
        : nextStatus === 'COMPLETED'
          ? existing.completed_at || nowIso
          : null;

    const currencyRaw = sanitizeLine(body.currency, 10).toUpperCase();
    const currency = ALLOWED_CURRENCIES.has(currencyRaw) ? currencyRaw : undefined;

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `UPDATE projects
         SET title = ?,
             description = COALESCE(?, description),
             scope = COALESCE(?, scope),
             requirements = ?,
             technologies = ?,
             status = ?,
             start_date = COALESCE(?, start_date),
             deadline = ?,
             budget_minor = COALESCE(?, budget_minor),
             currency = COALESCE(?, currency),
             delivery_notes = ?,
             internal_notes = ?,
             started_at = ?,
             completed_at = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(
        title,
        body.description !== undefined
          ? sanitizeMultiline(body.description, 3000) || null
          : null,
        body.scope !== undefined
          ? sanitizeMultiline(body.scope, 5000) || null
          : null,
        body.requirements !== undefined
          ? sanitizeMultiline(body.requirements, 5000) || null
          : (db.prepare('SELECT requirements FROM projects WHERE id = ?').get(existing.id) as {requirements?: string | null} | undefined)?.requirements ?? null,
        body.technologies !== undefined
          ? sanitizeLine(body.technologies, 600) || null
          : (db.prepare('SELECT technologies FROM projects WHERE id = ?').get(existing.id) as {technologies?: string | null} | undefined)?.technologies ?? null,
        nextStatus,
        body.startDate !== undefined ? sanitizeDateInput(body.startDate) : null,
        body.deadline !== undefined ? sanitizeDateInput(body.deadline) : null,
        body.budget !== undefined ? toMinorUnits(body.budget) : null,
        currency ?? null,
        body.deliveryNotes !== undefined
          ? sanitizeMultiline(body.deliveryNotes, 2000) || null
          : null,
        body.internalNotes !== undefined
          ? sanitizeMultiline(body.internalNotes, 3000) || null
          : null,
        startedAt,
        completedAt,
        nowIso,
        existing.id
      );

      if (
        body.progressPercent !== undefined &&
        Number.isFinite(Number(body.progressPercent))
      ) {
        const manualPct = Math.max(
          0,
          Math.min(100, Math.round(Number(body.progressPercent)))
        );
        db.prepare('UPDATE projects SET progress_percent = ? WHERE id = ?').run(
          nextStatus === 'COMPLETED' ? 100 : manualPct,
          existing.id
        );
      } else {
        recalculateProjectProgress(existing.id);
      }

      if (nextStatus !== existing.status) {
        const statusReadable = nextStatus.replace(/_/g, ' ');
        logProjectActivity({
          projectId: existing.id,
          entityType: 'project',
          entityId: existing.id,
          action: 'project.status_changed',
          summary: `Project status updated from ${existing.status.replace(/_/g, ' ')} to ${statusReadable}.`,
          isClientVisible: true,
          actorType: 'admin',
          actorLabel: req.admin?.email ?? 'admin',
          createdAt: nowIso,
        });

        createNotification({
          recipientType: 'admin',
          type:
            nextStatus === 'COMPLETED'
              ? 'project_completed'
              : 'project_status_changed',
          title:
            nextStatus === 'COMPLETED'
              ? `Project Completed (${existing.project_ref})`
              : `Project ${existing.project_ref} → ${statusReadable}`,
          message: `"${title}" status changed to ${statusReadable}.`,
          entityType: 'project',
          entityId: existing.id,
          createdAt: nowIso,
        });

        if (existing.client_id) {
          createNotification({
            recipientType: 'client',
            clientId: existing.client_id,
            type:
              nextStatus === 'COMPLETED'
                ? 'project_completed'
                : 'project_status_changed',
            title:
              nextStatus === 'COMPLETED'
                ? `Project Completed (${existing.project_ref})`
                : `Project Status Updated (${existing.project_ref})`,
            message: `Your project "${title}" is now ${statusReadable}.`,
            entityType: 'project',
            entityId: existing.id,
            createdAt: nowIso,
          });
        }
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const updated = db
      .prepare('SELECT * FROM projects WHERE id = ?')
      .get(existing.id);

    res.setHeader('Cache-Control', 'no-store');
    res.json({project: updated});
  });

  // ===========================================================================
  // 5. MILESTONE CRUD & COMPLETION
  // ===========================================================================
  router.post(
    '/:id/milestones',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const projectId = sanitizeLine(req.params.id, 80);
      const project = db
        .prepare('SELECT id, project_ref, client_id, title FROM projects WHERE id = ?')
        .get(projectId) as
        | {id: string; project_ref: string; client_id: string | null; title: string}
        | undefined;
      if (!project) {
        res.status(404).json({error: 'Project not found.'});
        return;
      }

      const body = (req.body ?? {}) as {
        title?: unknown;
        description?: unknown;
        startDate?: unknown;
        dueDate?: unknown;
        completionPercent?: unknown;
        status?: unknown;
        notes?: unknown;
      };

      const title = sanitizeLine(body.title, 160);
      if (title.length < 2) {
        res.status(400).json({error: 'Milestone title is required.'});
        return;
      }

      const rawStatus = sanitizeLine(body.status, 30).toUpperCase() || 'PENDING';
      const status = VALID_MILESTONE_STATUS_SET.has(rawStatus)
        ? rawStatus
        : 'PENDING';
      let completionPercent = Math.max(
        0,
        Math.min(100, Math.round(Number(body.completionPercent ?? 0) || 0))
      );
      if (status === 'COMPLETED') completionPercent = 100;

      const maxOrderRow = db
        .prepare(
          'SELECT COALESCE(MAX(sort_order), 0) AS maxOrder FROM project_milestones WHERE project_id = ?'
        )
        .get(project.id) as {maxOrder: number};

      const nowIso = new Date().toISOString();
      const milestoneId = `mls_${crypto.randomUUID()}`;

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          `INSERT INTO project_milestones
             (id, project_id, title, description, start_date, due_date, status, completion_percent, sort_order, notes, completed_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          milestoneId,
          project.id,
          title,
          sanitizeMultiline(body.description, 1500) || null,
          sanitizeDateInput(body.startDate),
          sanitizeDateInput(body.dueDate),
          status,
          completionPercent,
          (maxOrderRow?.maxOrder || 0) + 1,
          sanitizeMultiline(body.notes, 1000) || null,
          status === 'COMPLETED' ? nowIso : null,
          nowIso,
          nowIso
        );

        const nextProgress = recalculateProjectProgress(project.id);

        logProjectActivity({
          projectId: project.id,
          entityType: 'milestone',
          entityId: milestoneId,
          action: 'milestone.created',
          summary: `Milestone "${title}" added (${completionPercent}%).`,
          isClientVisible: true,
          actorType: 'admin',
          actorLabel: req.admin?.email ?? 'admin',
          createdAt: nowIso,
        });

        db.exec('COMMIT');

        const milestone = db
          .prepare('SELECT * FROM project_milestones WHERE id = ?')
          .get(milestoneId);
        res.setHeader('Cache-Control', 'no-store');
        res.status(201).json({milestone, projectProgress: nextProgress});
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    }
  );

  router.patch(
    '/:id/milestones/:milestoneId',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const projectId = sanitizeLine(req.params.id, 80);
      const milestoneId = sanitizeLine(req.params.milestoneId, 80);

      const project = db
        .prepare('SELECT id, project_ref, client_id, title FROM projects WHERE id = ?')
        .get(projectId) as
        | {id: string; project_ref: string; client_id: string | null; title: string}
        | undefined;
      if (!project) {
        res.status(404).json({error: 'Project not found.'});
        return;
      }

      const existing = db
        .prepare(
          `SELECT id, title, UPPER(status) AS status, completion_percent, completed_at
           FROM project_milestones WHERE id = ? AND project_id = ?`
        )
        .get(milestoneId, project.id) as
        | {
            id: string;
            title: string;
            status: string;
            completion_percent: number;
            completed_at: string | null;
          }
        | undefined;

      if (!existing) {
        res.status(404).json({error: 'Milestone not found.'});
        return;
      }

      const body = (req.body ?? {}) as {
        title?: unknown;
        description?: unknown;
        startDate?: unknown;
        dueDate?: unknown;
        status?: unknown;
        completionPercent?: unknown;
        notes?: unknown;
      };

      const title = sanitizeLine(body.title, 160) || existing.title;
      const requestedStatus = sanitizeLine(body.status, 30).toUpperCase();
      const nextStatus = VALID_MILESTONE_STATUS_SET.has(requestedStatus)
        ? requestedStatus
        : existing.status;

      let completionPercent =
        body.completionPercent !== undefined
          ? Math.max(
              0,
              Math.min(100, Math.round(Number(body.completionPercent) || 0))
            )
          : existing.completion_percent;

      if (nextStatus === 'COMPLETED') {
        completionPercent = 100;
      } else if (
        nextStatus === 'PENDING' &&
        body.completionPercent === undefined &&
        existing.status === 'COMPLETED'
      ) {
        completionPercent = 0;
      }

      const nowIso = new Date().toISOString();
      const completedAt =
        nextStatus === 'COMPLETED'
          ? existing.completed_at || nowIso
          : null;

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          `UPDATE project_milestones
           SET title = ?,
               description = COALESCE(?, description),
               start_date = COALESCE(?, start_date),
               due_date = COALESCE(?, due_date),
               status = ?,
               completion_percent = ?,
               notes = COALESCE(?, notes),
               completed_at = ?,
               updated_at = ?
           WHERE id = ? AND project_id = ?`
        ).run(
          title,
          body.description !== undefined
            ? sanitizeMultiline(body.description, 1500) || null
            : null,
          body.startDate !== undefined
            ? sanitizeDateInput(body.startDate)
            : null,
          body.dueDate !== undefined ? sanitizeDateInput(body.dueDate) : null,
          nextStatus,
          completionPercent,
          body.notes !== undefined
            ? sanitizeMultiline(body.notes, 1000) || null
            : null,
          completedAt,
          nowIso,
          existing.id,
          project.id
        );

        const nextProgress = recalculateProjectProgress(project.id);

        logProjectActivity({
          projectId: project.id,
          entityType: 'milestone',
          entityId: existing.id,
          action:
            nextStatus === 'COMPLETED' && existing.status !== 'COMPLETED'
              ? 'milestone.completed'
              : 'milestone.updated',
          summary: `Milestone "${title}" updated to ${nextStatus.replace(/_/g, ' ')} (${completionPercent}%).`,
          isClientVisible: true,
          actorType: 'admin',
          actorLabel: req.admin?.email ?? 'admin',
          createdAt: nowIso,
        });

        if (nextStatus === 'COMPLETED' && existing.status !== 'COMPLETED') {
          createNotification({
            recipientType: 'admin',
            type: 'milestone_completed',
            title: `Milestone Completed (${project.project_ref})`,
            message: `Milestone "${title}" completed in ${project.title}.`,
            entityType: 'project',
            entityId: project.id,
            createdAt: nowIso,
          });

          if (project.client_id) {
            createNotification({
              recipientType: 'client',
              clientId: project.client_id,
              type: 'milestone_completed',
              title: `Milestone Completed (${project.project_ref})`,
              message: `Milestone "${title}" for "${project.title}" has been marked complete (${nextProgress}% project progress).`,
              entityType: 'project',
              entityId: project.id,
              createdAt: nowIso,
            });
          }
        }

        db.exec('COMMIT');

        const updated = db
          .prepare('SELECT * FROM project_milestones WHERE id = ?')
          .get(existing.id);
        res.setHeader('Cache-Control', 'no-store');
        res.json({milestone: updated, projectProgress: nextProgress});
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    }
  );

  router.delete(
    '/:id/milestones/:milestoneId',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const projectId = sanitizeLine(req.params.id, 80);
      const milestoneId = sanitizeLine(req.params.milestoneId, 80);

      const existing = db
        .prepare(
          'SELECT id, title FROM project_milestones WHERE id = ? AND project_id = ?'
        )
        .get(milestoneId, projectId) as {id: string; title: string} | undefined;
      if (!existing) {
        res.status(404).json({error: 'Milestone not found.'});
        return;
      }

      db.prepare('DELETE FROM project_milestones WHERE id = ?').run(existing.id);
      const nextProgress = recalculateProjectProgress(projectId);
      logProjectActivity({
        projectId,
        entityType: 'milestone',
        entityId: existing.id,
        action: 'milestone.deleted',
        summary: `Milestone "${existing.title}" removed.`,
        isClientVisible: false,
        actorType: 'admin',
        actorLabel: req.admin?.email ?? 'admin',
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({ok: true, projectProgress: nextProgress});
    }
  );

  // ===========================================================================
  // 6. TASK MANAGEMENT
  // ===========================================================================
  router.post('/:id/tasks', (req: AuthenticatedAdminRequest, res: Response) => {
    const db = getDb();
    const projectId = sanitizeLine(req.params.id, 80);
    const project = db
      .prepare('SELECT id, project_ref, client_id, title FROM projects WHERE id = ?')
      .get(projectId) as
      | {id: string; project_ref: string; client_id: string | null; title: string}
      | undefined;
    if (!project) {
      res.status(404).json({error: 'Project not found.'});
      return;
    }

    const body = (req.body ?? {}) as {
      title?: unknown;
      description?: unknown;
      priority?: unknown;
      assignedTo?: unknown;
      dueDate?: unknown;
      status?: unknown;
      isClientVisible?: unknown;
    };

    const title = sanitizeLine(body.title, 180);
    if (title.length < 2) {
      res.status(400).json({error: 'Task title is required.'});
      return;
    }

    const rawPriority = sanitizeLine(body.priority, 20).toUpperCase() || 'MEDIUM';
    const priority = VALID_TASK_PRIORITY_SET.has(rawPriority)
      ? rawPriority
      : 'MEDIUM';
    const rawStatus = sanitizeLine(body.status, 20).toUpperCase() || 'TODO';
    const status = VALID_TASK_STATUS_SET.has(rawStatus) ? rawStatus : 'TODO';
    const isClientVisible = body.isClientVisible === false ? 0 : 1;
    const assignedTo = sanitizeLine(body.assignedTo, 120) || null;
    const dueDate = sanitizeDateInput(body.dueDate);
    const nowIso = new Date().toISOString();
    const taskId = `tsk_${crypto.randomUUID()}`;

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `INSERT INTO project_tasks
           (id, project_id, title, description, priority, assigned_to, due_date, status, is_client_visible, completed_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        taskId,
        project.id,
        title,
        sanitizeMultiline(body.description, 2000) || null,
        priority,
        assignedTo,
        dueDate,
        status,
        isClientVisible,
        status === 'COMPLETED' ? nowIso : null,
        nowIso,
        nowIso
      );

      const nextProgress = recalculateProjectProgress(project.id);

      logProjectActivity({
        projectId: project.id,
        entityType: 'task',
        entityId: taskId,
        action: 'task.created',
        summary: `Task "${title}" created${assignedTo ? ` (${assignedTo})` : ''}${dueDate ? ` · due ${dueDate}` : ''}.`,
        isClientVisible: isClientVisible === 1,
        actorType: 'admin',
        actorLabel: req.admin?.email ?? 'admin',
        createdAt: nowIso,
      });

      if (assignedTo) {
        createNotification({
          recipientType: 'admin',
          type: 'task_assigned',
          title: `Task Assigned (${project.project_ref})`,
          message: `"${title}" assigned to ${assignedTo}.`,
          entityType: 'project',
          entityId: project.id,
          createdAt: nowIso,
        });
      }

      if (project.client_id && isClientVisible === 1) {
        createNotification({
          recipientType: 'client',
          clientId: project.client_id,
          type: 'task_assigned',
          title: `New Deliverable Scheduled (${project.project_ref})`,
          message: `"${title}" added to "${project.title}"${dueDate ? ` (target ${dueDate})` : ''}.`,
          entityType: 'project',
          entityId: project.id,
          createdAt: nowIso,
        });
      }

      db.exec('COMMIT');
      syncApproachingTaskDeadlineNotifications();

      const task = db
        .prepare('SELECT * FROM project_tasks WHERE id = ?')
        .get(taskId);
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({task, projectProgress: nextProgress});
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  router.patch(
    '/:id/tasks/:taskId',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const projectId = sanitizeLine(req.params.id, 80);
      const taskId = sanitizeLine(req.params.taskId, 80);

      const existing = db
        .prepare(
          `SELECT id, title, UPPER(status) AS status, UPPER(priority) AS priority,
                  assigned_to, due_date, is_client_visible, completed_at
           FROM project_tasks WHERE id = ? AND project_id = ?`
        )
        .get(taskId, projectId) as
        | {
            id: string;
            title: string;
            status: string;
            priority: string;
            assigned_to: string | null;
            due_date: string | null;
            is_client_visible: number;
            completed_at: string | null;
          }
        | undefined;
      if (!existing) {
        res.status(404).json({error: 'Task not found.'});
        return;
      }

      const body = (req.body ?? {}) as {
        title?: unknown;
        description?: unknown;
        priority?: unknown;
        assignedTo?: unknown;
        dueDate?: unknown;
        status?: unknown;
        isClientVisible?: unknown;
      };

      const title = sanitizeLine(body.title, 180) || existing.title;
      const requestedPriority = sanitizeLine(body.priority, 20).toUpperCase();
      const priority = VALID_TASK_PRIORITY_SET.has(requestedPriority)
        ? requestedPriority
        : existing.priority;
      const requestedStatus = sanitizeLine(body.status, 20).toUpperCase();
      const status = VALID_TASK_STATUS_SET.has(requestedStatus)
        ? requestedStatus
        : existing.status;
      const isClientVisible =
        typeof body.isClientVisible === 'boolean'
          ? body.isClientVisible
            ? 1
            : 0
          : existing.is_client_visible;

      const nowIso = new Date().toISOString();
      const completedAt =
        status === 'COMPLETED' ? existing.completed_at || nowIso : null;

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          `UPDATE project_tasks
           SET title = ?,
               description = COALESCE(?, description),
               priority = ?,
               assigned_to = ?,
               due_date = ?,
               status = ?,
               is_client_visible = ?,
               completed_at = ?,
               updated_at = ?
           WHERE id = ? AND project_id = ?`
        ).run(
          title,
          body.description !== undefined
            ? sanitizeMultiline(body.description, 2000) || null
            : null,
          priority,
          body.assignedTo !== undefined
            ? sanitizeLine(body.assignedTo, 120) || null
            : existing.assigned_to,
          body.dueDate !== undefined
            ? sanitizeDateInput(body.dueDate)
            : existing.due_date,
          status,
          isClientVisible,
          completedAt,
          nowIso,
          existing.id,
          projectId
        );

        const nextProgress = recalculateProjectProgress(projectId);

        logProjectActivity({
          projectId,
          entityType: 'task',
          entityId: existing.id,
          action:
            status !== existing.status ? 'task.status_changed' : 'task.updated',
          summary: `Task "${title}" updated (${status.replace(/_/g, ' ')}).`,
          isClientVisible: isClientVisible === 1,
          actorType: 'admin',
          actorLabel: req.admin?.email ?? 'admin',
          createdAt: nowIso,
        });

        db.exec('COMMIT');
        syncApproachingTaskDeadlineNotifications();

        const updated = db
          .prepare('SELECT * FROM project_tasks WHERE id = ?')
          .get(existing.id);
        res.setHeader('Cache-Control', 'no-store');
        res.json({task: updated, projectProgress: nextProgress});
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    }
  );

  router.delete(
    '/:id/tasks/:taskId',
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      const projectId = sanitizeLine(req.params.id, 80);
      const taskId = sanitizeLine(req.params.taskId, 80);

      const existing = db
        .prepare(
          'SELECT id, title FROM project_tasks WHERE id = ? AND project_id = ?'
        )
        .get(taskId, projectId) as {id: string; title: string} | undefined;
      if (!existing) {
        res.status(404).json({error: 'Task not found.'});
        return;
      }

      db.prepare('DELETE FROM project_tasks WHERE id = ?').run(existing.id);
      const nextProgress = recalculateProjectProgress(projectId);

      logProjectActivity({
        projectId,
        entityType: 'task',
        entityId: existing.id,
        action: 'task.deleted',
        summary: `Task "${existing.title}" removed.`,
        isClientVisible: false,
        actorType: 'admin',
        actorLabel: req.admin?.email ?? 'admin',
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({ok: true, projectProgress: nextProgress});
    }
  );

  return router;
}

export function createAdminClientInviteHandler() {
  return async (req: AuthenticatedAdminRequest, res: Response) => {
    const clientId = sanitizeLine(req.params.id, 80);
    if (!clientId) {
      res.status(400).json({error: 'Client ID is required.'});
      return;
    }

    const sendEmail = (req.body as {sendEmail?: unknown} | undefined)?.sendEmail !== false;
    try {
      const invite = await issueClientPortalInvite({
        clientId,
        req,
        sendEmail,
      });

      const db = getDb();
      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, 'client.portal_invited', ?, ?, ?)`
      ).run(
        `aud_${crypto.randomUUID()}`,
        getWritableAdminId(req),
        sanitizeLine(req.ip || '', 80),
        JSON.stringify({clientId, emailSent: invite.emailSent}),
        new Date().toISOString()
      );

      res.setHeader('Cache-Control', 'no-store');
      res.json(invite);
    } catch (err) {
      res.status(404).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to create client portal invite.',
      });
    }
  };
}
