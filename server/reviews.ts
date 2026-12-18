import crypto from 'node:crypto';
import {Router, type Request, type Response} from 'express';
import {
  getWritableAdminId,
  type AuthenticatedAdminRequest,
} from './auth.ts';
import {getDb} from './db.ts';

export const REVIEW_PUBLICATION_STATUSES = [
  'DRAFT',
  'PUBLISHED',
  'ARCHIVED',
] as const;

const VALID_PUBLICATION_SET = new Set<string>(REVIEW_PUBLICATION_STATUSES);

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

export function createPublicReviewsRouter(): Router {
  const router = Router();

  router.get('/public', (_req: Request, res: Response) => {
    const db = getDb();
    const reviews = db
      .prepare(
        `SELECT id, client_name, project_name, rating, feedback_text, review_date, published_at
         FROM client_reviews
         WHERE UPPER(publication_status) = 'PUBLISHED' AND permission_to_publish = 1
         ORDER BY review_date DESC, published_at DESC
         LIMIT 50`
      )
      .all();

    res.setHeader('Cache-Control', 'no-store');
    res.json({reviews});
  });

  return router;
}

export function createAdminReviewsRouter(): Router {
  const router = Router();

  router.get('/', (req: AuthenticatedAdminRequest, res: Response) => {
    const db = getDb();
    const statusFilter = sanitizeLine(req.query.status, 30).toUpperCase();

    const whereSql =
      statusFilter &&
      statusFilter !== 'ALL' &&
      VALID_PUBLICATION_SET.has(statusFilter)
        ? 'WHERE UPPER(r.publication_status) = ?'
        : '';
    const params = whereSql ? [statusFilter] : [];

    const reviews = db
      .prepare(
        `SELECT
           r.*,
           UPPER(r.publication_status) AS publication_status,
           p.project_ref,
           c.email AS client_email,
           c.company AS client_company
         FROM client_reviews r
         LEFT JOIN projects p ON p.id = r.project_id
         LEFT JOIN clients c ON c.id = r.client_id
         ${whereSql}
         ORDER BY r.review_date DESC, r.created_at DESC
         LIMIT 200`
      )
      .all(...params);

    const summary = db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN UPPER(publication_status) = 'PUBLISHED' AND permission_to_publish = 1 THEN 1 ELSE 0 END) AS published,
           SUM(CASE WHEN UPPER(publication_status) = 'DRAFT' THEN 1 ELSE 0 END) AS draft,
           SUM(CASE WHEN UPPER(publication_status) = 'ARCHIVED' THEN 1 ELSE 0 END) AS archived,
           SUM(CASE WHEN permission_to_publish = 1 THEN 1 ELSE 0 END) AS withPermission,
           AVG(rating) AS averageRating
         FROM client_reviews`
      )
      .get() as {
      total: number;
      published: number | null;
      draft: number | null;
      archived: number | null;
      withPermission: number | null;
      averageRating: number | null;
    };

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      stats: {
        total: summary?.total || 0,
        published: summary?.published || 0,
        draft: summary?.draft || 0,
        archived: summary?.archived || 0,
        withPermission: summary?.withPermission || 0,
        averageRating: summary?.averageRating
          ? Number(summary.averageRating.toFixed(1))
          : 0,
      },
      reviews,
    });
  });

  router.post('/', (req: AuthenticatedAdminRequest, res: Response) => {
    const db = getDb();
    const body = (req.body ?? {}) as {
      clientId?: unknown;
      projectId?: unknown;
      clientName?: unknown;
      projectName?: unknown;
      rating?: unknown;
      feedbackText?: unknown;
      reviewDate?: unknown;
      permissionToPublish?: unknown;
      publicationStatus?: unknown;
    };

    const clientId = sanitizeLine(body.clientId, 80) || null;
    const projectId = sanitizeLine(body.projectId, 80) || null;
    let clientName = sanitizeLine(body.clientName, 140);
    let projectName = sanitizeLine(body.projectName, 180);

    if (projectId) {
      const p = db
        .prepare(
          `SELECT p.title, p.client_id, c.full_name AS client_name
           FROM projects p
           LEFT JOIN clients c ON c.id = p.client_id
           WHERE p.id = ?`
        )
        .get(projectId) as
        | {title: string; client_id: string | null; client_name: string | null}
        | undefined;
      if (p) {
        if (!projectName) projectName = p.title;
        if (!clientName && p.client_name) clientName = p.client_name;
      }
    }

    if (clientId && !clientName) {
      const c = db
        .prepare('SELECT full_name FROM clients WHERE id = ?')
        .get(clientId) as {full_name: string} | undefined;
      if (c) clientName = c.full_name;
    }

    if (clientName.length < 2) {
      res.status(400).json({error: 'Client name must be at least 2 characters.'});
      return;
    }
    if (projectName.length < 2) {
      res.status(400).json({error: 'Project name must be at least 2 characters.'});
      return;
    }

    const rating = Math.round(Number(body.rating));
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      res.status(400).json({error: 'Rating must be an integer between 1 and 5.'});
      return;
    }

    const feedbackText = sanitizeMultiline(body.feedbackText, 3000);
    if (feedbackText.length < 10) {
      res.status(400).json({
        error: 'Written feedback must be at least 10 characters.',
      });
      return;
    }

    const permissionToPublish = body.permissionToPublish === true;
    const rawStatus =
      sanitizeLine(body.publicationStatus, 20).toUpperCase() || 'DRAFT';
    const publicationStatus = VALID_PUBLICATION_SET.has(rawStatus)
      ? rawStatus
      : 'DRAFT';

    if (publicationStatus === 'PUBLISHED' && !permissionToPublish) {
      res.status(400).json({
        error:
          'Reviews cannot be published without explicit client permission to publish.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const reviewDate = sanitizeDateInput(body.reviewDate) || nowIso.slice(0, 10);
    const reviewId = `rev_${crypto.randomUUID()}`;

    db.prepare(
      `INSERT INTO client_reviews (
         id, client_id, project_id, client_name, project_name,
         rating, feedback_text, review_date, permission_to_publish,
         publication_status, published_at, created_by_admin_id, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      reviewId,
      clientId,
      projectId,
      clientName,
      projectName,
      rating,
      feedbackText,
      reviewDate,
      permissionToPublish ? 1 : 0,
      publicationStatus,
      publicationStatus === 'PUBLISHED' ? nowIso : null,
      getWritableAdminId(req),
      nowIso,
      nowIso
    );

    const created = db
      .prepare('SELECT * FROM client_reviews WHERE id = ?')
      .get(reviewId);
    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json({review: created});
  });

  router.patch('/:id', (req: AuthenticatedAdminRequest, res: Response) => {
    const db = getDb();
    const id = sanitizeLine(req.params.id, 80);

    const existing = db
      .prepare(
        `SELECT id, client_name, project_name, rating, feedback_text, review_date,
                permission_to_publish, UPPER(publication_status) AS publication_status, published_at
         FROM client_reviews WHERE id = ?`
      )
      .get(id) as
      | {
          id: string;
          client_name: string;
          project_name: string;
          rating: number;
          feedback_text: string;
          review_date: string;
          permission_to_publish: number;
          publication_status: string;
          published_at: string | null;
        }
      | undefined;

    if (!existing) {
      res.status(404).json({error: 'Client review not found.'});
      return;
    }

    const body = (req.body ?? {}) as {
      clientName?: unknown;
      projectName?: unknown;
      rating?: unknown;
      feedbackText?: unknown;
      reviewDate?: unknown;
      permissionToPublish?: unknown;
      publicationStatus?: unknown;
    };

    const clientName =
      body.clientName !== undefined
        ? sanitizeLine(body.clientName, 140)
        : existing.client_name;
    const projectName =
      body.projectName !== undefined
        ? sanitizeLine(body.projectName, 180)
        : existing.project_name;
    if (clientName.length < 2 || projectName.length < 2) {
      res
        .status(400)
        .json({error: 'Client name and project name are required.'});
      return;
    }

    const rating =
      body.rating !== undefined ? Math.round(Number(body.rating)) : existing.rating;
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      res.status(400).json({error: 'Rating must be between 1 and 5.'});
      return;
    }

    const feedbackText =
      body.feedbackText !== undefined
        ? sanitizeMultiline(body.feedbackText, 3000)
        : existing.feedback_text;
    if (feedbackText.length < 10) {
      res
        .status(400)
        .json({error: 'Written feedback must be at least 10 characters.'});
      return;
    }

    const permissionToPublish =
      typeof body.permissionToPublish === 'boolean'
        ? body.permissionToPublish
        : existing.permission_to_publish === 1;

    const requestedStatus = sanitizeLine(body.publicationStatus, 20).toUpperCase();
    let publicationStatus = VALID_PUBLICATION_SET.has(requestedStatus)
      ? requestedStatus
      : existing.publication_status;

    if (requestedStatus === 'PUBLISHED' && !permissionToPublish) {
      res.status(400).json({
        error:
          'Reviews cannot be published without explicit client permission to publish.',
      });
      return;
    }

    // Auto-unpublish if client permission was revoked
    if (!permissionToPublish && publicationStatus === 'PUBLISHED') {
      publicationStatus = 'DRAFT';
    }

    const nowIso = new Date().toISOString();
    const reviewDate =
      body.reviewDate !== undefined
        ? sanitizeDateInput(body.reviewDate) || existing.review_date
        : existing.review_date;
    const publishedAt =
      publicationStatus === 'PUBLISHED'
        ? existing.published_at || nowIso
        : null;

    db.prepare(
      `UPDATE client_reviews
       SET client_name = ?,
           project_name = ?,
           rating = ?,
           feedback_text = ?,
           review_date = ?,
           permission_to_publish = ?,
           publication_status = ?,
           published_at = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(
      clientName,
      projectName,
      rating,
      feedbackText,
      reviewDate,
      permissionToPublish ? 1 : 0,
      publicationStatus,
      publishedAt,
      nowIso,
      existing.id
    );

    const updated = db
      .prepare('SELECT * FROM client_reviews WHERE id = ?')
      .get(existing.id);

    res.setHeader('Cache-Control', 'no-store');
    res.json({review: updated});
  });

  router.delete('/:id', (req: AuthenticatedAdminRequest, res: Response) => {
    const db = getDb();
    const id = sanitizeLine(req.params.id, 80);
    const info = db.prepare('DELETE FROM client_reviews WHERE id = ?').run(id);
    if (info.changes === 0) {
      res.status(404).json({error: 'Review not found.'});
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ok: true});
  });

  return router;
}
