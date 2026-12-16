import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, {type NextFunction, type Request, type Response} from 'express';
import {
  classifySmtpError,
  getSmtpConfig,
  isSmtpConfigured,
  sendEnquiryEmail,
  verifySmtpConnection,
  type ValidatedEnquiry,
} from './server/emailService.ts';
import {
  createAdminAuthRouter,
  requireAdmin,
  requireAuth,
  requireCsrf,
  seedAdminFromEnvIfConfigured,
} from './server/auth.ts';
import {createAdminSystemRouter} from './server/adminSystem.ts';
import {createAdminWorkspaceRouter} from './server/adminWorkspace.ts';
import {
  createClientAuthRouter,
  requireClientAuth,
  requireClientCsrf,
} from './server/clientAuth.ts';
import {createClientPortalRouter} from './server/clientPortal.ts';
import {getDb, initializeDatabase} from './server/db.ts';
import {createGmailRouter} from './server/gmailProxy.ts';
import {
  createAdminMessagesRouter,
  createClientMessagesRouter,
} from './server/messages.ts';
import {createAdminProjectsRouter} from './server/projects.ts';
import {
  createAdminQuotationRouter,
  createClientQuotationRouter,
} from './server/quotations.ts';
import {isAllowedRequestOrigin} from './server/originSecurity.ts';
import {
  createAdminAnalyticsRouter,
  createPublicAnalyticsRouter,
} from './server/analytics.ts';
import {createAdminRevenueRouter} from './server/revenue.ts';
import {
  createAdminReviewsRouter,
  createPublicReviewsRouter,
} from './server/reviews.ts';

interface EnquiryPayloadBody {
  fullName?: unknown;
  email?: unknown;
  phone?: unknown;
  companyOrOrganization?: unknown;
  projectName?: unknown;
  serviceInterest?: unknown;
  budgetRange?: unknown;
  targetTimeline?: unknown;
  projectSummary?: unknown;
  idempotencyKey?: unknown;
  companyWebsite?: unknown; // Honeypot field
}

// In-memory duplicate & spam protection
const recentFingerprints = new Map<string, number>();
const ipWindowHits = new Map<string, number[]>();
const DEDUP_WINDOW_MS = 60_000;
const RATE_WINDOW_MS = 10 * 60_000;
const MAX_REQUESTS_PER_WINDOW = 20;

function sanitizeSingleLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeMultiline(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function validatePayload(body: EnquiryPayloadBody): {
  data?: ValidatedEnquiry;
  phone?: string;
  error?: string;
} {
  const fullName = sanitizeSingleLine(body.fullName, 120);
  const email = sanitizeSingleLine(body.email, 160);
  const phone = sanitizeSingleLine(body.phone, 40);
  const companyOrOrganization = sanitizeSingleLine(
    body.companyOrOrganization,
    160
  );
  const projectName = sanitizeSingleLine(body.projectName, 160);
  const serviceInterest = sanitizeSingleLine(body.serviceInterest, 120);
  const budgetRange = sanitizeSingleLine(body.budgetRange, 160);
  const targetTimeline = sanitizeSingleLine(body.targetTimeline, 120);
  const projectSummary = sanitizeMultiline(body.projectSummary, 4000);

  if (fullName.length < 2) {
    return {error: 'Full Name must be at least 2 characters.'};
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!email || !emailRegex.test(email)) {
    return {error: 'Please provide a valid email address.'};
  }

  if (!serviceInterest) {
    return {error: 'Please select a primary service.'};
  }

  if (!budgetRange) {
    return {error: 'Please select a scope or budget preference.'};
  }

  if (projectSummary.length < 20) {
    return {
      error:
        'Project Scope & Goals must contain at least 20 characters describing your project.',
    };
  }

  return {
    data: {
      fullName,
      email,
      companyOrOrganization,
      projectName,
      serviceInterest,
      budgetRange,
      targetTimeline: targetTimeline || 'Not specified',
      projectSummary,
    },
    phone,
  };
}

function pruneMaps(now: number): void {
  for (const [key, timestamp] of recentFingerprints.entries()) {
    if (now - timestamp > DEDUP_WINDOW_MS) {
      recentFingerprints.delete(key);
    }
  }
  for (const [ip, hits] of ipWindowHits.entries()) {
    const active = hits.filter((ts) => now - ts < RATE_WINDOW_MS);
    if (active.length === 0) {
      ipWindowHits.delete(ip);
    } else {
      ipWindowHits.set(ip, active);
    }
  }
}

async function handleEnquiryPost(req: Request, res: Response): Promise<void> {
  const now = Date.now();
  pruneMaps(now);

  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const hits = ipWindowHits.get(clientIp) ?? [];
  if (hits.length >= MAX_REQUESTS_PER_WINDOW) {
    res.status(429).json({
      error:
        'Too many enquiry requests in a short period. Please wait a few minutes or contact us directly by phone, WhatsApp, or email.',
    });
    return;
  }

  const body = (req.body ?? {}) as EnquiryPayloadBody;

  // Reject automated spam bots that populate hidden honeypot input
  if (
    typeof body.companyWebsite === 'string' &&
    body.companyWebsite.trim().length > 0
  ) {
    res.status(400).json({
      error: 'Unable to validate enquiry submission.',
    });
    return;
  }

  const validation = validatePayload(body);
  if (!validation.data) {
    res.status(400).json({error: validation.error});
    return;
  }

  const enquiry = validation.data;
  const visitorPhone = validation.phone || '';
  const contentFingerprint = crypto
    .createHash('sha256')
    .update(
      `content:${enquiry.email.toLowerCase()}|${enquiry.serviceInterest}|${enquiry.projectSummary}`
    )
    .digest('hex');

  const requestKey =
    typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()
      ? crypto
          .createHash('sha256')
          .update(`key:${body.idempotencyKey.trim()}`)
          .digest('hex')
      : null;

  if (
    recentFingerprints.has(contentFingerprint) ||
    (requestKey && recentFingerprints.has(requestKey))
  ) {
    res.status(409).json({
      error:
        'This enquiry was already submitted moments ago. If you need to add more details, please modify your summary or contact us directly.',
    });
    return;
  }

  const referenceId = `ENQ-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomBytes(2)
    .toString('hex')
    .toUpperCase()}`;
  const submittedDate = new Date(now);
  const nowIso = submittedDate.toISOString();
  const normalizedVisitorEmail = enquiry.email.trim().toLowerCase();

  let enquiryId = '';
  try {
    const db = getDb();
    db.exec('BEGIN IMMEDIATE');
    try {
      const existingClient = db
        .prepare('SELECT id, company, phone FROM clients WHERE email = ?')
        .get(normalizedVisitorEmail) as
        | {id: string; company: string | null; phone: string | null}
        | undefined;

      let clientId = existingClient?.id;
      const isReturning = Boolean(existingClient);

      if (!clientId) {
        clientId = `cli_${crypto.randomUUID()}`;
        db.prepare(
          `INSERT INTO clients (id, full_name, email, phone, company, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`
        ).run(
          clientId,
          enquiry.fullName,
          normalizedVisitorEmail,
          visitorPhone || null,
          enquiry.companyOrOrganization || null,
          nowIso,
          nowIso
        );
      } else if (
        (!existingClient?.company && enquiry.companyOrOrganization) ||
        (!existingClient?.phone && visitorPhone)
      ) {
        db.prepare(
          `UPDATE clients
           SET company = COALESCE(NULLIF(company, ''), ?),
               phone = COALESCE(NULLIF(phone, ''), ?),
               updated_at = ?
           WHERE id = ?`
        ).run(
          enquiry.companyOrOrganization || null,
          visitorPhone || null,
          nowIso,
          clientId
        );
      }

      enquiryId = `enq_${crypto.randomUUID()}`;
      db.prepare(
        `INSERT INTO enquiries (
           id, reference_id, client_id, full_name, email, phone, company_or_organization,
           project_name, service_interest, budget_range, target_timeline, project_summary,
           status, smtp_message_id, client_ack_sent, submitted_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NEW', NULL, 0, ?, ?)`
      ).run(
        enquiryId,
        referenceId,
        clientId,
        enquiry.fullName,
        normalizedVisitorEmail,
        visitorPhone || null,
        enquiry.companyOrOrganization || null,
        enquiry.projectName || null,
        enquiry.serviceInterest,
        enquiry.budgetRange,
        enquiry.targetTimeline,
        enquiry.projectSummary,
        nowIso,
        nowIso
      );

      db.prepare(
        `INSERT INTO enquiry_status_history
           (id, enquiry_id, from_status, to_status, note, changed_by_admin_id, changed_by_email, created_at)
         VALUES (?, ?, NULL, 'NEW', 'Enquiry submitted via public website form.', NULL, ?, ?)`
      ).run(
        `ehs_${crypto.randomUUID()}`,
        enquiryId,
        normalizedVisitorEmail,
        nowIso
      );

      db.prepare(
        `INSERT INTO notifications (id, type, title, message, entity_type, entity_id, is_read, created_at)
         VALUES (?, ?, ?, ?, 'enquiry', ?, 0, ?)`
      ).run(
        `ntf_${crypto.randomUUID()}`,
        isReturning ? 'enquiry_returning' : 'enquiry_new',
        isReturning
          ? `Returning Client Enquiry (${referenceId})`
          : `New Enquiry (${referenceId})`,
        `${enquiry.fullName} requested ${enquiry.serviceInterest}.`,
        enquiryId,
        nowIso
      );

      db.exec('COMMIT');
    } catch (dbErr) {
      db.exec('ROLLBACK');
      throw dbErr;
    }
  } catch (dbErr) {
    console.log(
      '[enquiry-db] persistence failed:',
      dbErr instanceof Error ? dbErr.message : 'unknown'
    );
    res.status(500).json({
      error:
        'We could not record your enquiry right now. Please try again or reach us directly via phone, WhatsApp, or email.',
    });
    return;
  }

  recentFingerprints.set(contentFingerprint, now);
  if (requestKey) {
    recentFingerprints.set(requestKey, now);
  }
  ipWindowHits.set(clientIp, [...hits, now]);

  // Best-effort SMTP notification — never fails database persistence
  let emailDelivered = false;
  let clientAcknowledgementSent = false;
  let messageId: string | undefined;

  if (isSmtpConfigured()) {
    try {
      const emailResult = await sendEnquiryEmail(
        enquiry,
        referenceId,
        submittedDate
      );
      emailDelivered = true;
      clientAcknowledgementSent = emailResult.clientAcknowledgementSent;
      messageId = emailResult.messageId;

      const db = getDb();
      db.prepare(
        `UPDATE enquiries
         SET smtp_message_id = ?, client_ack_sent = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        emailResult.messageId,
        emailResult.clientAcknowledgementSent ? 1 : 0,
        new Date().toISOString(),
        enquiryId
      );
    } catch (err) {
      const details = classifySmtpError(err);
      console.log(
        `[enquiry-smtp] saved in SQLite (ref=${referenceId}); email skipped (code=${details.code}, responseCode=${details.responseCode ?? 'none'})`
      );
    }
  }

  res.status(201).json({
    id: referenceId,
    status: 'NEW',
    submittedAt: nowIso,
    emailDelivered,
    clientAcknowledgementSent,
    ...(messageId ? {messageId} : {}),
  });
}

async function startServer(): Promise<void> {
  initializeDatabase();
  seedAdminFromEnvIfConfigured();

  const app = express();
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.use('/api', (req, res, next) => {
    const originHeader = req.get('origin');
    if (originHeader && isAllowedRequestOrigin(req, originHeader)) {
      res.setHeader('Access-Control-Allow-Origin', originHeader);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-CSRF-Token'
      );
      res.setHeader(
        'Access-Control-Allow-Methods',
        'GET, POST, PUT, PATCH, DELETE, OPTIONS'
      );
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Allow larger JSON bodies strictly on routes carrying base64 attachments or quotation PDFs
  const quotationPdfLimitMb = Math.min(
    75,
    Math.max(16, Math.ceil((Number(process.env.QUOTATION_PDF_MAX_MB ?? 10) || 10) * 1.6) + 2)
  );
  const quotationJsonParser = express.json({limit: `${quotationPdfLimitMb}mb`});
  const attachmentJsonParser = express.json({limit: '7mb'});
  app.use('/api/admin/quotations', quotationJsonParser);
  app.use('/api/portal/quotations', quotationJsonParser);
  app.use('/api/admin/messages', attachmentJsonParser);
  app.use('/api/admin/enquiries', attachmentJsonParser);
  app.use('/api/portal/messages', attachmentJsonParser);
  app.use('/api/portal/enquiries', attachmentJsonParser);
  app.use(express.json({limit: '32kb'}));

  const isProd = process.env.NODE_ENV === 'production';

  let lastStartupVerify:
    | (Awaited<ReturnType<typeof verifySmtpConnection>> & {checkedAt: string})
    | null = null;

  app.get('/api/health', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const shouldVerify = req.query.verify === 'true';
    if (!shouldVerify) {
      res.json({
        ok: true,
        emailConfigured: isSmtpConfigured(),
        transport: 'smtp.gmail.com',
        ...(lastStartupVerify
          ? {
              smtpVerified: lastStartupVerify.ok,
              smtpCheckedAt: lastStartupVerify.checkedAt,
            }
          : {}),
      });
      return;
    }

    const result = await verifySmtpConnection();
    const checkedAt = new Date().toISOString();
    lastStartupVerify = {...result, checkedAt};
    res.status(result.ok ? 200 : 503).json({
      ok: result.ok,
      emailConfigured: result.configured,
      smtpVerified: result.ok,
      checkedAt,
      ...(result.errorCode ? {errorCode: result.errorCode} : {}),
      ...(result.responseCode ? {responseCode: result.responseCode} : {}),
    });
  });

  app.get(
    '/api/smtp/verify',
    requireAuth,
    requireAdmin,
    async (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const result = await verifySmtpConnection();
      const checkedAt = new Date().toISOString();
      lastStartupVerify = {...result, checkedAt};

      res.status(result.ok ? 200 : 503).json({
        ok: result.ok,
        emailConfigured: result.configured,
        smtpVerified: result.ok,
        host: result.host,
        port: result.port,
        secure: result.secure,
        requireTLS: Boolean(result.requireTLS),
        smtpUser: result.user,
        recipientEmail: result.recipientEmail,
        userSource: result.userSource || 'default',
        passwordSource: result.passwordSource || 'unset',
        passwordLength: result.passwordLength ?? 0,
        has16CharAppPassword: Boolean(result.has16CharAppPassword),
        looksLikeGoogleAppPassword: Boolean(result.looksLikeGoogleAppPassword),
        checkedAt,
        ...(result.errorCode ? {errorCode: result.errorCode} : {}),
        ...(result.responseCode ? {responseCode: result.responseCode} : {}),
        ...(result.command ? {command: result.command} : {}),
        message: result.ok
          ? 'Gmail SMTP connection and authentication verified.'
          : result.safeMessage || 'Gmail SMTP verification failed.',
      });
    }
  );

  app.use('/api/analytics', createPublicAnalyticsRouter());
  app.use('/api/reviews', createPublicReviewsRouter());
  app.post('/api/enquiries', handleEnquiryPost);
  app.use('/api/admin/auth', createAdminAuthRouter());
  app.use(
    '/api/admin/system',
    requireAuth,
    requireAdmin,
    requireCsrf,
    createAdminSystemRouter()
  );
  app.use(
    '/api/admin/analytics',
    requireAuth,
    requireAdmin,
    requireCsrf,
    createAdminAnalyticsRouter()
  );
  app.use(
    '/api/admin/revenue',
    requireAuth,
    requireAdmin,
    requireCsrf,
    createAdminRevenueRouter()
  );
  app.use(
    '/api/admin/reviews',
    requireAuth,
    requireAdmin,
    requireCsrf,
    createAdminReviewsRouter()
  );
  app.use(
    '/api/admin/quotations',
    requireAuth,
    requireAdmin,
    requireCsrf,
    createAdminQuotationRouter()
  );
  app.use(
    '/api/admin/projects',
    requireAuth,
    requireAdmin,
    requireCsrf,
    createAdminProjectsRouter()
  );
  app.use(
    '/api/admin/messages',
    requireAuth,
    requireAdmin,
    requireCsrf,
    createAdminMessagesRouter()
  );
  app.use(
    '/api/admin',
    requireAuth,
    requireAdmin,
    requireCsrf,
    createAdminWorkspaceRouter()
  );
  app.use('/api/client/quotations', createClientQuotationRouter());
  app.use('/api/portal/auth', createClientAuthRouter());
  app.use(
    '/api/portal/messages',
    requireClientAuth,
    requireClientCsrf,
    createClientMessagesRouter()
  );
  app.use(
    '/api/portal',
    requireClientAuth,
    requireClientCsrf,
    createClientPortalRouter()
  );
  app.use(
    '/api/gmail',
    requireAuth,
    requireAdmin,
    requireCsrf,
    createGmailRouter()
  );

  // Ensure unmatched /api/* routes return JSON instead of SPA HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).json({
      ok: false,
      code: 'API_NOT_FOUND',
      error: 'Requested API endpoint was not found.',
    });
  });

  // Ensure JSON body-parser errors and unhandled /api exceptions always return structured JSON
  app.use(
    '/api',
    (
      err: unknown,
      _req: Request,
      res: Response,
      next: NextFunction
    ): void => {
      if (res.headersSent) {
        next(err);
        return;
      }
      const typed = err as {type?: string; status?: number; statusCode?: number; message?: string};
      const status =
        typeof typed.status === 'number'
          ? typed.status
          : typeof typed.statusCode === 'number'
            ? typed.statusCode
            : 500;

      if (typed.type === 'entity.parse.failed') {
        res.status(400).json({
          ok: false,
          code: 'INVALID_JSON',
          error: 'Invalid JSON request payload.',
        });
        return;
      }
      if (typed.type === 'entity.too.large') {
        res.status(413).json({
          ok: false,
          code: 'PAYLOAD_TOO_LARGE',
          error: 'Request payload is too large.',
        });
        return;
      }

      console.error('[api-error]', typed.message || 'Unhandled API error');
      res.status(status >= 400 && status < 600 ? status : 500).json({
        ok: false,
        code: 'INTERNAL_API_ERROR',
        error:
          status === 400
            ? 'Invalid request payload.'
            : 'Internal server error while processing your request.',
      });
    }
  );

  const rootDir = process.cwd();

  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(rootDir, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Production build not found.');
      }
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Nexora Labs Creation server running on port ${port}`);
    void verifySmtpConnection().then((status) => {
      lastStartupVerify = {...status, checkedAt: new Date().toISOString()};
      if (status.ok) {
        console.log(
          `[smtp-startup-verify] verified (${status.host}:${status.port})`
        );
      } else {
        console.log(
          `[smtp-startup-verify] pending secret update (check GET /api/smtp/verify)`
        );
      }
    });
  });
}

void startServer();
