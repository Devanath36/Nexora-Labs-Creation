import crypto from 'node:crypto';
import {
  Router,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import {hashPassword, verifyPassword} from './auth.ts';
import {getDb} from './db.ts';
import {
  sendClientInviteEmail,
  sendClientPasswordResetEmail,
} from './emailService.ts';

export interface AuthenticatedClient {
  accountId: string;
  clientId: string;
  email: string;
  fullName: string;
  phone: string | null;
  company: string | null;
}

export interface ClientSessionContext {
  id: string;
  csrfToken: string;
  expiresAt: string;
}

export interface AuthenticatedClientRequest extends Request {
  client?: AuthenticatedClient;
  clientSession?: ClientSessionContext;
}

interface ClientAccountRow {
  id: string;
  client_id: string;
  email: string;
  password_hash: string | null;
  is_active: number;
  failed_login_count: number;
  locked_until: string | null;
  full_name: string;
  phone: string | null;
  company: string | null;
}

interface ClientSessionJoinRow {
  session_id: string;
  csrf_token: string;
  expires_at: string;
  account_id: string;
  client_id: string;
  email: string;
  is_active: number;
  full_name: string;
  phone: string | null;
  company: string | null;
}

const CLIENT_SESSION_COOKIE_NAME = 'nexora_client_session';
const CLIENT_SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS_PER_IP = 20;
const MAX_FAILED_ATTEMPTS_PER_ACCOUNT = 5;
const ACCOUNT_LOCKOUT_MS = 15 * 60 * 1000;

const clientAuthIpHits = new Map<string, number[]>();

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function normalizeEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n]+/g, '').trim().toLowerCase().slice(0, 160);
}

function sanitizeLine(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

export const GENERIC_ENQUIRY_LINK_ERROR =
  'Unable to link this enquiry reference. Please confirm the reference code and ensure your signed-in email matches the email used when submitting the enquiry.';

export function linkEnquiryReferenceForClient(params: {
  clientId: string;
  clientEmail: string;
  referenceId: unknown;
}): {
  linked: boolean;
  referenceId?: string;
  error?: string;
} {
  const normalizedRef = sanitizeLine(params.referenceId, 64).toUpperCase();
  if (!normalizedRef) {
    return {linked: false};
  }

  const normalizedClientEmail = normalizeEmail(params.clientEmail);
  if (!normalizedClientEmail) {
    return {linked: false, error: GENERIC_ENQUIRY_LINK_ERROR};
  }

  const db = getDb();
  const enquiry = db
    .prepare(
      `SELECT id, reference_id, email, client_id
       FROM enquiries
       WHERE UPPER(reference_id) = ?`
    )
    .get(normalizedRef) as
    | {
        id: string;
        reference_id: string;
        email: string;
        client_id: string | null;
      }
    | undefined;

  if (!enquiry) {
    return {linked: false, error: GENERIC_ENQUIRY_LINK_ERROR};
  }

  // Strictly verify email matches and prevent claiming another client's record
  if (normalizeEmail(enquiry.email) !== normalizedClientEmail) {
    return {linked: false, error: GENERIC_ENQUIRY_LINK_ERROR};
  }

  if (enquiry.client_id && enquiry.client_id !== params.clientId) {
    return {linked: false, error: GENERIC_ENQUIRY_LINK_ERROR};
  }

  if (!enquiry.client_id) {
    db.prepare(
      'UPDATE enquiries SET client_id = ?, updated_at = ? WHERE id = ?'
    ).run(params.clientId, new Date().toISOString(), enquiry.id);
  }

  return {
    linked: true,
    referenceId: enquiry.reference_id,
  };
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function isSecureTransport(req: Request): boolean {
  const forwardedProto = req.get('x-forwarded-proto');
  if (forwardedProto) {
    return forwardedProto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return req.secure || process.env.NODE_ENV === 'production';
}

function setClientSessionCookie(
  req: Request,
  res: Response,
  rawToken: string
): void {
  const secure = isSecureTransport(req);
  const parts = [
    `${CLIENT_SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    `Max-Age=${Math.floor(CLIENT_SESSION_TTL_MS / 1000)}`,
    'HttpOnly',
    `SameSite=${secure ? 'None' : 'Lax'}`,
  ];
  if (secure) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearClientSessionCookie(req: Request, res: Response): void {
  const secure = isSecureTransport(req);
  const parts = [
    `${CLIENT_SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    `SameSite=${secure ? 'None' : 'Lax'}`,
  ];
  if (secure) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function verifyClientSameOrigin(req: Request): boolean {
  const origin = req.get('origin');
  const referer = req.get('referer');
  const host = req.get('x-forwarded-host') || req.get('host');
  if (!host) return false;

  const checkUrlHost = (urlString: string): boolean => {
    try {
      const parsed = new URL(urlString);
      return parsed.host === host;
    } catch {
      return false;
    }
  };

  if (origin) return checkUrlHost(origin);
  if (referer) return checkUrlHost(referer);
  return true;
}

function checkClientRateLimit(ip: string): {allowed: boolean; retrySeconds: number} {
  const now = Date.now();
  const existing = (clientAuthIpHits.get(ip) ?? []).filter(
    (ts) => now - ts < LOGIN_WINDOW_MS
  );
  if (existing.length >= MAX_LOGIN_ATTEMPTS_PER_IP) {
    const oldest = existing[0];
    const retrySeconds = Math.max(
      1,
      Math.ceil((LOGIN_WINDOW_MS - (now - oldest)) / 1000)
    );
    clientAuthIpHits.set(ip, existing);
    return {allowed: false, retrySeconds};
  }
  clientAuthIpHits.set(ip, [...existing, now]);
  return {allowed: true, retrySeconds: 0};
}

function getClientIp(req: Request): string {
  return (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 80);
}

function resolveClientOrigin(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const proto =
    req.get('x-forwarded-proto')?.split(',')[0].trim() || req.protocol || 'http';
  const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

function createClientSession(
  req: Request,
  res: Response,
  accountId: string,
  clientId: string
): {csrfToken: string; expiresAt: string} {
  const db = getDb();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const csrfToken = crypto.randomBytes(24).toString('hex');
  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + CLIENT_SESSION_TTL_MS).toISOString();

  // Prune expired client sessions opportunistically
  db.prepare('DELETE FROM client_sessions WHERE expires_at <= ?').run(nowIso);

  db.prepare(
    `INSERT INTO client_sessions
       (id, client_account_id, client_id, token_hash, csrf_token, ip_address, user_agent, expires_at, created_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    `csess_${crypto.randomUUID()}`,
    accountId,
    clientId,
    tokenHash,
    csrfToken,
    getClientIp(req),
    (req.get('user-agent') || '').slice(0, 240),
    expiresAt,
    nowIso,
    nowIso
  );

  setClientSessionCookie(req, res, rawToken);
  return {csrfToken, expiresAt};
}

function resolveActiveClientSession(req: Request): {
  client: AuthenticatedClient;
  session: ClientSessionContext;
} | null {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[CLIENT_SESSION_COOKIE_NAME];
  if (!rawToken) return null;

  const db = getDb();
  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT
         s.id AS session_id, s.csrf_token, s.expires_at,
         a.id AS account_id, a.client_id, a.email, a.is_active,
         c.full_name, c.phone, c.company
       FROM client_sessions s
       INNER JOIN client_accounts a ON a.id = s.client_account_id
       INNER JOIN clients c ON c.id = a.client_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as ClientSessionJoinRow | undefined;

  if (!row) return null;

  const nowIso = new Date().toISOString();
  if (row.expires_at <= nowIso || row.is_active !== 1) {
    db.prepare('DELETE FROM client_sessions WHERE id = ?').run(row.session_id);
    return null;
  }

  db.prepare('UPDATE client_sessions SET last_seen_at = ? WHERE id = ?').run(
    nowIso,
    row.session_id
  );

  return {
    client: {
      accountId: row.account_id,
      clientId: row.client_id,
      email: row.email,
      fullName: row.full_name,
      phone: row.phone,
      company: row.company,
    },
    session: {
      id: row.session_id,
      csrfToken: row.csrf_token,
      expiresAt: row.expires_at,
    },
  };
}

export function requireClientAuth(
  req: AuthenticatedClientRequest,
  res: Response,
  next: NextFunction
): void {
  const resolved = resolveActiveClientSession(req);
  if (!resolved) {
    clearClientSessionCookie(req, res);
    res.status(401).json({
      error: 'Client Portal authentication required. Please sign in.',
    });
    return;
  }

  req.client = resolved.client;
  req.clientSession = resolved.session;
  next();
}

export function requireClientCsrf(
  req: AuthenticatedClientRequest,
  res: Response,
  next: NextFunction
): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  if (!verifyClientSameOrigin(req)) {
    res.status(403).json({error: 'Cross-origin request rejected.'});
    return;
  }

  const headerToken = req.get('x-csrf-token') || '';
  const sessionToken = req.clientSession?.csrfToken || '';
  if (
    !headerToken ||
    !sessionToken ||
    headerToken.length !== sessionToken.length ||
    !crypto.timingSafeEqual(
      Buffer.from(headerToken),
      Buffer.from(sessionToken)
    )
  ) {
    res.status(403).json({error: 'Invalid or missing CSRF token.'});
    return;
  }

  next();
}

export async function issueClientPortalInvite(params: {
  clientId: string;
  req: Request;
  sendEmail?: boolean;
}): Promise<{
  inviteUrl: string;
  invitePath: string;
  expiresAt: string;
  emailSent: boolean;
  emailNote: string | null;
  clientEmail: string;
}> {
  const db = getDb();
  const client = db
    .prepare('SELECT id, full_name, email FROM clients WHERE id = ?')
    .get(params.clientId) as
    | {id: string; full_name: string; email: string}
    | undefined;

  if (!client) {
    throw new Error('Client record not found.');
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const existingAccount = db
    .prepare('SELECT id, password_hash FROM client_accounts WHERE client_id = ?')
    .get(client.id) as {id: string; password_hash: string | null} | undefined;

  if (existingAccount) {
    db.prepare(
      `UPDATE client_accounts
       SET email = ?, invite_token_hash = ?, invite_expires_at = ?, is_active = 1, updated_at = ?
       WHERE id = ?`
    ).run(client.email, tokenHash, expiresAt, nowIso, existingAccount.id);
  } else {
    db.prepare(
      `INSERT INTO client_accounts
         (id, client_id, email, password_hash, is_active, invite_token_hash, invite_expires_at, created_at, updated_at)
       VALUES (?, ?, ?, NULL, 1, ?, ?, ?, ?)`
    ).run(
      `ca_${crypto.randomUUID()}`,
      client.id,
      client.email,
      tokenHash,
      expiresAt,
      nowIso,
      nowIso
    );
  }

  const invitePath = `/client-portal/invite/${encodeURIComponent(rawToken)}`;
  const inviteUrl = `${resolveClientOrigin(params.req)}${invitePath}`;

  let emailSent = false;
  let emailNote: string | null = null;
  if (params.sendEmail !== false) {
    const mail = await sendClientInviteEmail({
      recipientEmail: client.email,
      clientName: client.full_name,
      inviteUrl,
      expiresAt: expiresAt.slice(0, 10),
    });
    emailSent = mail.sent;
    emailNote = mail.sent
      ? `Portal invitation emailed to ${client.email}.`
      : mail.reason || 'SMTP delivery skipped; share the invite link directly.';
  }

  return {
    inviteUrl,
    invitePath,
    expiresAt,
    emailSent,
    emailNote,
    clientEmail: client.email,
  };
}

export function createClientAuthRouter(): Router {
  const router = Router();

  router.get('/session', (req: Request, res: Response) => {
    const resolved = resolveActiveClientSession(req);
    res.setHeader('Cache-Control', 'no-store');
    if (!resolved) {
      res.json({authenticated: false});
      return;
    }
    res.json({
      authenticated: true,
      client: resolved.client,
      csrfToken: resolved.session.csrfToken,
      expiresAt: resolved.session.expiresAt,
    });
  });

  // Self-registration or claiming an unactivated client profile without duplicating clients
  router.post('/register', (req: Request, res: Response) => {
    if (!verifyClientSameOrigin(req)) {
      res.status(403).json({error: 'Cross-origin registration rejected.'});
      return;
    }

    const rate = checkClientRateLimit(getClientIp(req));
    if (!rate.allowed) {
      res.status(429).json({
        error: `Too many authentication attempts. Try again in ${rate.retrySeconds} seconds.`,
      });
      return;
    }

    const body = (req.body ?? {}) as {
      fullName?: unknown;
      email?: unknown;
      password?: unknown;
      phone?: unknown;
      company?: unknown;
      enquiryReference?: unknown;
    };

    const fullName = sanitizeLine(body.fullName, 120);
    const email = normalizeEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';
    const phone = sanitizeLine(body.phone, 40) || null;
    const company = sanitizeLine(body.company, 160) || null;
    const enquiryReference = sanitizeLine(body.enquiryReference, 64);

    if (fullName.length < 2) {
      res.status(400).json({error: 'Full name must be at least 2 characters.'});
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({error: 'Please enter a valid email address.'});
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({
        error: 'Password must be between 8 and 128 characters.',
      });
      return;
    }

    const db = getDb();
    const nowIso = new Date().toISOString();
    const passwordHash = hashPassword(password);

    let accountId = '';
    let clientId = '';

    db.exec('BEGIN IMMEDIATE');
    try {
      const existingAccount = db
        .prepare(
          'SELECT id, client_id, password_hash FROM client_accounts WHERE email = ?'
        )
        .get(email) as
        | {id: string; client_id: string; password_hash: string | null}
        | undefined;

      if (existingAccount && existingAccount.password_hash) {
        db.exec('ROLLBACK');
        res.status(409).json({
          error:
            'A Client Portal account already exists for this email. Please sign in or use Forgot Password.',
        });
        return;
      }

      const existingClient = db
        .prepare('SELECT id, full_name, phone, company FROM clients WHERE email = ?')
        .get(email) as
        | {
            id: string;
            full_name: string;
            phone: string | null;
            company: string | null;
          }
        | undefined;

      if (existingClient) {
        clientId = existingClient.id;
        db.prepare(
          `UPDATE clients
           SET full_name = COALESCE(NULLIF(full_name, ''), ?),
               phone = COALESCE(NULLIF(phone, ''), ?),
               company = COALESCE(NULLIF(company, ''), ?),
               updated_at = ?
           WHERE id = ?`
        ).run(fullName, phone, company, nowIso, clientId);
      } else {
        clientId = `cli_${crypto.randomUUID()}`;
        db.prepare(
          `INSERT INTO clients (id, full_name, email, phone, company, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`
        ).run(clientId, fullName, email, phone, company, nowIso, nowIso);
      }

      if (existingAccount) {
        accountId = existingAccount.id;
        db.prepare(
          `UPDATE client_accounts
           SET password_hash = ?, is_active = 1, invite_token_hash = NULL, invite_expires_at = NULL, updated_at = ?
           WHERE id = ?`
        ).run(passwordHash, nowIso, accountId);
      } else {
        accountId = `ca_${crypto.randomUUID()}`;
        db.prepare(
          `INSERT INTO client_accounts
             (id, client_id, email, password_hash, is_active, created_at, updated_at)
           VALUES (?, ?, ?, ?, 1, ?, ?)`
        ).run(accountId, clientId, email, passwordHash, nowIso, nowIso);
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const clientRecord = db
      .prepare('SELECT id, full_name, email, phone, company FROM clients WHERE id = ?')
      .get(clientId) as {
      id: string;
      full_name: string;
      email: string;
      phone: string | null;
      company: string | null;
    };

    const session = createClientSession(req, res, accountId, clientId);
    const linkResult = enquiryReference
      ? linkEnquiryReferenceForClient({
          clientId: clientRecord.id,
          clientEmail: clientRecord.email,
          referenceId: enquiryReference,
        })
      : {linked: false};

    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json({
      authenticated: true,
      client: {
        accountId,
        clientId: clientRecord.id,
        email: clientRecord.email,
        fullName: clientRecord.full_name,
        phone: clientRecord.phone,
        company: clientRecord.company,
      },
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      ...(linkResult.linked
        ? {linkedEnquiryReference: linkResult.referenceId}
        : {}),
      ...(linkResult.error ? {enquiryLinkError: linkResult.error} : {}),
    });
  });

  router.get('/invite/:token', (req: Request, res: Response) => {
    const rawToken = sanitizeLine(req.params.token, 256);
    if (!rawToken) {
      res.status(400).json({error: 'Invitation token is required.'});
      return;
    }

    const db = getDb();
    const tokenHash = hashToken(rawToken);
    const nowIso = new Date().toISOString();

    const row = db
      .prepare(
        `SELECT a.id, a.email, a.invite_expires_at, a.password_hash, c.full_name, c.company, c.phone
         FROM client_accounts a
         INNER JOIN clients c ON c.id = a.client_id
         WHERE a.invite_token_hash = ?`
      )
      .get(tokenHash) as
      | {
          id: string;
          email: string;
          invite_expires_at: string | null;
          password_hash: string | null;
          full_name: string;
          company: string | null;
          phone: string | null;
        }
      | undefined;

    if (!row || (row.invite_expires_at && row.invite_expires_at <= nowIso)) {
      res.status(404).json({
        error: 'This Client Portal invitation link is invalid or has expired.',
      });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      valid: true,
      email: row.email,
      fullName: row.full_name,
      company: row.company,
      phone: row.phone,
      expiresAt: row.invite_expires_at,
    });
  });

  router.post('/invite/accept', (req: Request, res: Response) => {
    if (!verifyClientSameOrigin(req)) {
      res.status(403).json({error: 'Cross-origin request rejected.'});
      return;
    }

    const body = (req.body ?? {}) as {
      token?: unknown;
      password?: unknown;
      fullName?: unknown;
      phone?: unknown;
      company?: unknown;
      enquiryReference?: unknown;
    };
    const rawToken = sanitizeLine(body.token, 256);
    const password = typeof body.password === 'string' ? body.password : '';
    const fullName = sanitizeLine(body.fullName, 120);
    const phone = sanitizeLine(body.phone, 40);
    const company = sanitizeLine(body.company, 160);
    const enquiryReference = sanitizeLine(body.enquiryReference, 64);

    if (!rawToken) {
      res.status(400).json({error: 'Invitation token is required.'});
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({
        error: 'Password must be between 8 and 128 characters.',
      });
      return;
    }

    const db = getDb();
    const tokenHash = hashToken(rawToken);
    const nowIso = new Date().toISOString();

    const row = db
      .prepare(
        `SELECT a.id, a.client_id, a.email, a.invite_expires_at, c.full_name, c.phone, c.company
         FROM client_accounts a
         INNER JOIN clients c ON c.id = a.client_id
         WHERE a.invite_token_hash = ?`
      )
      .get(tokenHash) as
      | {
          id: string;
          client_id: string;
          email: string;
          invite_expires_at: string | null;
          full_name: string;
          phone: string | null;
          company: string | null;
        }
      | undefined;

    if (!row || (row.invite_expires_at && row.invite_expires_at <= nowIso)) {
      res.status(404).json({
        error: 'This invitation link is invalid or has expired.',
      });
      return;
    }

    const passwordHash = hashPassword(password);

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `UPDATE client_accounts
         SET password_hash = ?,
             is_active = 1,
             invite_token_hash = NULL,
             invite_expires_at = NULL,
             failed_login_count = 0,
             locked_until = NULL,
             last_login_at = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(passwordHash, nowIso, nowIso, row.id);

      if (fullName || phone || company) {
        db.prepare(
          `UPDATE clients
           SET full_name = COALESCE(NULLIF(?, ''), full_name),
               phone = COALESCE(NULLIF(?, ''), phone),
               company = COALESCE(NULLIF(?, ''), company),
               updated_at = ?
           WHERE id = ?`
        ).run(fullName, phone, company, nowIso, row.client_id);
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const updatedClient = db
      .prepare('SELECT id, full_name, email, phone, company FROM clients WHERE id = ?')
      .get(row.client_id) as {
      id: string;
      full_name: string;
      email: string;
      phone: string | null;
      company: string | null;
    };

    const session = createClientSession(req, res, row.id, row.client_id);
    const linkResult = enquiryReference
      ? linkEnquiryReferenceForClient({
          clientId: updatedClient.id,
          clientEmail: updatedClient.email,
          referenceId: enquiryReference,
        })
      : {linked: false};

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      authenticated: true,
      client: {
        accountId: row.id,
        clientId: updatedClient.id,
        email: updatedClient.email,
        fullName: updatedClient.full_name,
        phone: updatedClient.phone,
        company: updatedClient.company,
      },
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      ...(linkResult.linked
        ? {linkedEnquiryReference: linkResult.referenceId}
        : {}),
      ...(linkResult.error ? {enquiryLinkError: linkResult.error} : {}),
    });
  });

  router.post('/login', (req: Request, res: Response) => {
    if (!verifyClientSameOrigin(req)) {
      res.status(403).json({error: 'Cross-origin sign-in rejected.'});
      return;
    }

    const ip = getClientIp(req);
    const rate = checkClientRateLimit(ip);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Too many sign-in attempts. Wait ${rate.retrySeconds} seconds before retrying.`,
      });
      return;
    }

    const body = (req.body ?? {}) as {
      email?: unknown;
      password?: unknown;
      enquiryReference?: unknown;
    };
    const email = normalizeEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';
    const enquiryReference = sanitizeLine(body.enquiryReference, 64);

    if (!isValidEmail(email) || !password) {
      res.status(400).json({error: 'Valid email and password are required.'});
      return;
    }

    const db = getDb();
    const account = db
      .prepare(
        `SELECT a.id, a.client_id, a.email, a.password_hash, a.is_active,
                a.failed_login_count, a.locked_until,
                c.full_name, c.phone, c.company
         FROM client_accounts a
         INNER JOIN clients c ON c.id = a.client_id
         WHERE a.email = ?`
      )
      .get(email) as ClientAccountRow | undefined;

    if (!account || !account.password_hash || account.is_active !== 1) {
      res.status(401).json({error: 'Invalid email or password.'});
      return;
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    if (account.locked_until && account.locked_until > nowIso) {
      const waitSec = Math.max(
        1,
        Math.ceil((new Date(account.locked_until).getTime() - nowMs) / 1000)
      );
      res.status(429).json({
        error: `Account temporarily locked due to repeated failed logins. Try again in ${Math.ceil(waitSec / 60)} minute(s).`,
      });
      return;
    }

    if (!verifyPassword(password, account.password_hash)) {
      const nextCount = account.failed_login_count + 1;
      const shouldLock = nextCount >= MAX_FAILED_ATTEMPTS_PER_ACCOUNT;
      const lockedUntil = shouldLock
        ? new Date(nowMs + ACCOUNT_LOCKOUT_MS).toISOString()
        : null;
      db.prepare(
        `UPDATE client_accounts
         SET failed_login_count = ?, locked_until = ?, updated_at = ?
         WHERE id = ?`
      ).run(shouldLock ? 0 : nextCount, lockedUntil, nowIso, account.id);

      res.status(401).json({error: 'Invalid email or password.'});
      return;
    }

    db.prepare(
      `UPDATE client_accounts
       SET failed_login_count = 0, locked_until = NULL, last_login_at = ?, updated_at = ?
       WHERE id = ?`
    ).run(nowIso, nowIso, account.id);

    const session = createClientSession(
      req,
      res,
      account.id,
      account.client_id
    );
    const linkResult = enquiryReference
      ? linkEnquiryReferenceForClient({
          clientId: account.client_id,
          clientEmail: account.email,
          referenceId: enquiryReference,
        })
      : {linked: false};

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      authenticated: true,
      client: {
        accountId: account.id,
        clientId: account.client_id,
        email: account.email,
        fullName: account.full_name,
        phone: account.phone,
        company: account.company,
      },
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      ...(linkResult.linked
        ? {linkedEnquiryReference: linkResult.referenceId}
        : {}),
      ...(linkResult.error ? {enquiryLinkError: linkResult.error} : {}),
    });
  });

  router.post('/logout', (req: Request, res: Response) => {
    if (!verifyClientSameOrigin(req)) {
      res.status(403).json({error: 'Cross-origin logout rejected.'});
      return;
    }

    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies[CLIENT_SESSION_COOKIE_NAME];
    if (rawToken) {
      const db = getDb();
      db.prepare('DELETE FROM client_sessions WHERE token_hash = ?').run(
        hashToken(rawToken)
      );
    }

    clearClientSessionCookie(req, res);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ok: true});
  });

  router.post('/forgot-password', async (req: Request, res: Response) => {
    if (!verifyClientSameOrigin(req)) {
      res.status(403).json({error: 'Cross-origin request rejected.'});
      return;
    }

    const rate = checkClientRateLimit(getClientIp(req));
    if (!rate.allowed) {
      res.status(429).json({
        error: `Too many requests. Wait ${rate.retrySeconds} seconds.`,
      });
      return;
    }

    const email = normalizeEmail((req.body ?? {}).email);
    if (!isValidEmail(email)) {
      res.status(400).json({error: 'Please provide a valid email address.'});
      return;
    }

    const db = getDb();
    const account = db
      .prepare(
        `SELECT a.id, a.email, a.is_active, c.full_name
         FROM client_accounts a
         INNER JOIN clients c ON c.id = a.client_id
         WHERE a.email = ?`
      )
      .get(email) as
      | {id: string; email: string; is_active: number; full_name: string}
      | undefined;

    if (account && account.is_active === 1) {
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = hashToken(rawToken);
      const now = new Date();
      const nowIso = now.toISOString();
      const expiresAt = new Date(now.getTime() + 60 * 60 * 1000).toISOString();

      db.prepare(
        `UPDATE client_accounts
         SET reset_token_hash = ?, reset_expires_at = ?, updated_at = ?
         WHERE id = ?`
      ).run(tokenHash, expiresAt, nowIso, account.id);

      const resetUrl = `${resolveClientOrigin(req)}/client-portal/reset/${encodeURIComponent(rawToken)}`;
      void sendClientPasswordResetEmail({
        recipientEmail: account.email,
        clientName: account.full_name,
        resetUrl,
        expiresAt: expiresAt.slice(0, 16).replace('T', ' ') + ' UTC',
      });
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      message:
        'If an active Client Portal account matches this email, password reset instructions have been sent.',
    });
  });

  router.post('/reset-password', (req: Request, res: Response) => {
    if (!verifyClientSameOrigin(req)) {
      res.status(403).json({error: 'Cross-origin request rejected.'});
      return;
    }

    const body = (req.body ?? {}) as {token?: unknown; newPassword?: unknown};
    const rawToken = sanitizeLine(body.token, 256);
    const newPassword =
      typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!rawToken) {
      res.status(400).json({error: 'Password reset token is required.'});
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({
        error: 'New password must be between 8 and 128 characters.',
      });
      return;
    }

    const db = getDb();
    const tokenHash = hashToken(rawToken);
    const nowIso = new Date().toISOString();

    const account = db
      .prepare(
        `SELECT id, reset_expires_at
         FROM client_accounts
         WHERE reset_token_hash = ? AND is_active = 1`
      )
      .get(tokenHash) as {id: string; reset_expires_at: string | null} | undefined;

    if (!account || !account.reset_expires_at || account.reset_expires_at <= nowIso) {
      res.status(400).json({
        error: 'This password reset token is invalid or has expired.',
      });
      return;
    }

    const passwordHash = hashPassword(newPassword);
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `UPDATE client_accounts
         SET password_hash = ?,
             reset_token_hash = NULL,
             reset_expires_at = NULL,
             failed_login_count = 0,
             locked_until = NULL,
             updated_at = ?
         WHERE id = ?`
      ).run(passwordHash, nowIso, account.id);

      // Invalidate all existing sessions on password reset
      db.prepare('DELETE FROM client_sessions WHERE client_account_id = ?').run(
        account.id
      );

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      message: 'Your password has been updated. Please sign in.',
    });
  });

  return router;
}
