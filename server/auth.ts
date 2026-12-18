import crypto from 'node:crypto';
import {
  Router,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import {getDb, isServerlessRuntime} from './db.ts';
import {sendAdminPasswordRecoveryEmail} from './emailService.ts';
import {
  isTrustedSameOrConfiguredOrigin,
  resolvePublicBaseUrl,
} from './originSecurity.ts';

export interface AuthenticatedAdmin {
  id: string;
  dbId?: string | null;
  email: string;
  fullName: string;
  role: string;
  passwordChangedAt?: string | null;
}

export function getWritableAdminId(
  req: AuthenticatedAdminRequest
): string | null {
  if (!req.admin) return null;
  if (req.admin.dbId !== undefined) {
    return req.admin.dbId;
  }
  return req.admin.id || null;
}

export interface AdminSessionContext {
  id: string;
  csrfToken: string;
  expiresAt: string;
}

export interface AuthenticatedAdminRequest extends Request {
  admin?: AuthenticatedAdmin;
  adminSession?: AdminSessionContext;
}

interface AdminRow {
  id: string;
  email: string;
  full_name: string;
  password_hash: string;
  role: string;
  is_active: number;
  failed_login_count: number;
  locked_until: string | null;
  password_changed_at?: string | null;
}

interface SessionJoinRow {
  session_id: string;
  csrf_token: string;
  expires_at: string;
  admin_id: string;
  email: string;
  full_name: string;
  role: string;
  is_active: number;
  password_changed_at: string | null;
}

const SESSION_COOKIE_NAME = 'nexora_admin_session';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS_PER_IP = 15;
const MAX_FAILED_ATTEMPTS_PER_ACCOUNT = 5;
const ACCOUNT_LOCKOUT_MS = 15 * 60 * 1000;

const authIpHits = new Map<string, number[]>();
const revokedServerlessSessionIds = new Set<string>();
let ephemeralSigningKey: Buffer | null = null;

function getSessionSigningKey(): Buffer {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return crypto.createHash('sha256').update(configured).digest();
  }
  if (!ephemeralSigningKey) {
    ephemeralSigningKey = crypto.randomBytes(32);
  }
  return ephemeralSigningKey;
}

export function isSessionSecretConfigured(): boolean {
  const configured = process.env.SESSION_SECRET?.trim();
  return Boolean(configured && configured.length >= 16);
}

interface SignedAdminTokenPayload {
  v: 1;
  sid: string;
  aid: string;
  email: string;
  name: string;
  role: 'admin';
  csrf: string;
  pwdAt: string | null;
  iat: number;
  exp: number;
}

function signAdminSessionToken(payload: SignedAdminTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString(
    'base64url'
  );
  const sig = crypto
    .createHmac('sha256', getSessionSigningKey())
    .update(`v1.${encoded}`)
    .digest('base64url');
  return `v1.${encoded}.${sig}`;
}

function verifyAdminSessionToken(
  rawToken: string
): SignedAdminTokenPayload | null {
  if (!rawToken || !rawToken.startsWith('v1.')) return null;
  const parts = rawToken.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSigningKey())
    .update(`v1.${encoded}`)
    .digest('base64url');

  const expectedBuf = Buffer.from(expectedSig, 'utf-8');
  const providedBuf = Buffer.from(providedSig, 'utf-8');
  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf-8')
    ) as Partial<SignedAdminTokenPayload>;

    if (
      parsed.v !== 1 ||
      typeof parsed.sid !== 'string' ||
      !parsed.sid ||
      typeof parsed.aid !== 'string' ||
      !parsed.aid ||
      typeof parsed.email !== 'string' ||
      !parsed.email ||
      parsed.role !== 'admin' ||
      typeof parsed.csrf !== 'string' ||
      !parsed.csrf ||
      typeof parsed.iat !== 'number' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }

    return {
      v: 1,
      sid: parsed.sid,
      aid: parsed.aid,
      email: parsed.email,
      name:
        typeof parsed.name === 'string' && parsed.name
          ? parsed.name
          : 'Studio Administrator',
      role: 'admin',
      csrf: parsed.csrf,
      pwdAt: typeof parsed.pwdAt === 'string' ? parsed.pwdAt : null,
      iat: parsed.iat,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function normalizeEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n]+/g, '').trim().toLowerCase().slice(0, 160);
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

export function validateAdminPasswordStrength(password: string): string | null {
  if (password.length < 10 || password.length > 128) {
    return 'Password must be between 10 and 128 characters long.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must include at least one uppercase letter.';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must include at least one lowercase letter.';
  }
  if (!/\d/.test(password)) {
    return 'Password must include at least one number.';
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return 'Password must include at least one special character (e.g. !@#$%^&*).';
  }
  return null;
}

// Uses shared resolvePublicBaseUrl from ./originSecurity.ts

function maskEmail(email: string): string {
  const parts = email.split('@');
  if (parts.length !== 2) return '***';
  const [local, domain] = parts;
  const head = local.slice(0, 2);
  return `${head}${'*'.repeat(Math.max(2, local.length - 2))}@${domain}`;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, {
    N: 16384,
    r: 8,
    p: 1,
  });
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;

  try {
    const expected = Buffer.from(hexDigest, 'hex');
    const actual = crypto.scryptSync(password, salt, 64, {
      N: 16384,
      r: 8,
      p: 1,
    });
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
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

function setSessionCookie(req: Request, res: Response, rawToken: string): void {
  const secure = isSecureTransport(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
    'HttpOnly',
    `SameSite=${secure ? 'None' : 'Lax'}`,
  ];
  if (secure) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const secure = isSecureTransport(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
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

function verifySameOrigin(req: Request): boolean {
  return isTrustedSameOrConfiguredOrigin(req);
}

function pruneIpLimiter(now: number): void {
  for (const [ip, hits] of authIpHits.entries()) {
    const active = hits.filter((ts) => now - ts < LOGIN_WINDOW_MS);
    if (active.length === 0) {
      authIpHits.delete(ip);
    } else {
      authIpHits.set(ip, active);
    }
  }
}

function recordAuthAttemptAndCheckLimit(req: Request): boolean {
  const now = Date.now();
  pruneIpLimiter(now);
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const hits = authIpHits.get(clientIp) ?? [];
  if (hits.length >= MAX_LOGIN_ATTEMPTS_PER_IP) {
    return false;
  }
  authIpHits.set(clientIp, [...hits, now]);
  return true;
}

export function hasAnyAdmin(): boolean {
  const db = getDb();
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM admins').get() as {
    cnt: number;
  };
  return (row?.cnt ?? 0) > 0;
}

export function seedAdminFromEnvIfConfigured(): boolean {
  if (hasAnyAdmin()) {
    return false;
  }

  const rawEmail = normalizeEmail(process.env.ADMIN_EMAIL);
  const rawPassword =
    typeof process.env.ADMIN_PASSWORD === 'string'
      ? process.env.ADMIN_PASSWORD.trim()
      : '';
  const rawName =
    sanitizeText(process.env.ADMIN_FULL_NAME, 120) || 'Studio Administrator';

  if (!rawEmail || !isValidEmail(rawEmail) || rawPassword.length < 10) {
    return false;
  }

  const db = getDb();
  const now = new Date().toISOString();
  const adminId = `adm_env_${crypto
    .createHash('sha256')
    .update(rawEmail)
    .digest('hex')
    .slice(0, 24)}`;
  const passwordHash = hashPassword(rawPassword);

  db.exec('BEGIN IMMEDIATE');
  try {
    const check = db.prepare('SELECT COUNT(*) AS cnt FROM admins').get() as {
      cnt: number;
    };
    if ((check?.cnt ?? 0) > 0) {
      db.exec('ROLLBACK');
      return false;
    }

    db.prepare(
      `INSERT INTO admins (id, email, full_name, password_hash, role, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'admin', 1, ?, ?)`
    ).run(adminId, rawEmail, rawName, passwordHash, now, now);

    db.prepare(
      `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
       VALUES (?, ?, 'admin.provisioned_env', 'system', NULL, ?)`
    ).run(`aud_${crypto.randomUUID()}`, adminId, now);

    db.exec('COMMIT');
    console.log('[studio-auth] Initial administrator provisioned from server environment.');
    return true;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function createSessionForAdmin(
  req: Request,
  res: Response,
  admin: {
    id: string;
    email: string;
    fullName: string;
    role?: string;
    passwordChangedAt?: string | null;
  }
): {csrfToken: string; expiresAt: string} {
  const db = getDb();
  const csrfToken = crypto.randomBytes(32).toString('base64url');
  const nowDate = new Date();
  const nowIso = nowDate.toISOString();
  const expiresMs = nowDate.getTime() + SESSION_TTL_MS;
  const expiresAt = new Date(expiresMs).toISOString();
  const sessionId = `ses_${crypto.randomUUID()}`;
  const rawToken = signAdminSessionToken({
    v: 1,
    sid: sessionId,
    aid: admin.id,
    email: admin.email,
    name: admin.fullName || 'Studio Administrator',
    role: 'admin',
    csrf: csrfToken,
    pwdAt: admin.passwordChangedAt ?? null,
    iat: nowDate.getTime(),
    exp: expiresMs,
  });
  const tokenHash = hashToken(rawToken);
  const clientIp = sanitizeText(req.ip || req.socket.remoteAddress || '', 80);
  const userAgent = sanitizeText(req.get('user-agent') || '', 240);

  // Clean up expired sessions opportunistically
  db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?').run(nowIso);

  db.prepare(
    `INSERT INTO admin_sessions (id, admin_id, token_hash, csrf_token, ip_address, user_agent, expires_at, created_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    sessionId,
    admin.id,
    tokenHash,
    csrfToken,
    clientIp,
    userAgent,
    expiresAt,
    nowIso,
    nowIso
  );

  setSessionCookie(req, res, rawToken);
  return {csrfToken, expiresAt};
}

export function requireAuth(
  req: AuthenticatedAdminRequest,
  res: Response,
  next: NextFunction
): void {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) {
    res.status(401).json({error: 'Administrator authentication required.'});
    return;
  }

  const db = getDb();
  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT
         s.id AS session_id,
         s.csrf_token,
         s.expires_at,
         a.id AS admin_id,
         a.email,
         a.full_name,
         a.role,
         a.is_active,
         a.password_changed_at
       FROM admin_sessions s
       INNER JOIN admins a ON a.id = s.admin_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as SessionJoinRow | undefined;

  const nowIso = new Date().toISOString();

  if (row) {
    if (
      revokedServerlessSessionIds.has(row.session_id) ||
      row.expires_at <= nowIso ||
      row.is_active !== 1 ||
      row.role !== 'admin'
    ) {
      db.prepare('DELETE FROM admin_sessions WHERE id = ?').run(row.session_id);
      clearSessionCookie(req, res);
      res.status(401).json({error: 'Administrator session has expired.'});
      return;
    }

    db.prepare('UPDATE admin_sessions SET last_seen_at = ? WHERE id = ?').run(
      nowIso,
      row.session_id
    );

    req.admin = {
      id: row.admin_id,
      dbId: row.admin_id,
      email: row.email,
      fullName: row.full_name,
      role: row.role,
      passwordChangedAt: row.password_changed_at ?? null,
    };
    req.adminSession = {
      id: row.session_id,
      csrfToken: row.csrf_token,
      expiresAt: row.expires_at,
    };
    next();
    return;
  }

  // On stateless multi-instance serverless deployments (e.g. Vercel), another
  // Lambda container will not have this container's local /tmp SQLite session
  // row. Verify the HMAC-signed session token + local admin state if present.
  if (isServerlessRuntime()) {
    const signed = verifyAdminSessionToken(rawToken);
    if (signed && !revokedServerlessSessionIds.has(signed.sid)) {
      const adminRow = db
        .prepare(
          `SELECT id, email, full_name, role, is_active, password_changed_at
           FROM admins
           WHERE id = ? OR LOWER(email) = LOWER(?)
           LIMIT 1`
        )
        .get(signed.aid, signed.email) as
        | {
            id: string;
            email: string;
            full_name: string;
            role: string;
            is_active: number;
            password_changed_at: string | null;
          }
        | undefined;

      if (adminRow) {
        const tokenCutoffIso = signed.pwdAt || new Date(signed.iat).toISOString();
        const passwordInvalidated =
          Boolean(adminRow.password_changed_at) &&
          adminRow.password_changed_at! > tokenCutoffIso;

        if (
          adminRow.is_active !== 1 ||
          adminRow.role !== 'admin' ||
          passwordInvalidated
        ) {
          clearSessionCookie(req, res);
          res.status(401).json({error: 'Administrator session has expired.'});
          return;
        }

        req.admin = {
          id: adminRow.id,
          dbId: adminRow.id,
          email: adminRow.email,
          fullName: adminRow.full_name,
          role: adminRow.role,
          passwordChangedAt: adminRow.password_changed_at ?? null,
        };
      } else {
        req.admin = {
          id: signed.aid,
          dbId: null,
          email: signed.email,
          fullName: signed.name,
          role: signed.role,
          passwordChangedAt: signed.pwdAt,
        };
      }

      req.adminSession = {
        id: signed.sid,
        csrfToken: signed.csrf,
        expiresAt: new Date(signed.exp).toISOString(),
      };
      next();
      return;
    }
  }

  clearSessionCookie(req, res);
  res.status(401).json({error: 'Invalid or expired administrator session.'});
}

export function requireAdmin(
  req: AuthenticatedAdminRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.admin) {
    res.status(401).json({error: 'Administrator authentication required.'});
    return;
  }
  if (req.admin.role !== 'admin') {
    res
      .status(403)
      .json({error: 'Forbidden: administrator privileges required.'});
    return;
  }
  next();
}

export function requireCsrf(
  req: AuthenticatedAdminRequest,
  res: Response,
  next: NextFunction
): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  if (!verifySameOrigin(req)) {
    res.status(403).json({error: 'Cross-origin request rejected.'});
    return;
  }

  const sessionToken = req.adminSession?.csrfToken;
  const headerToken = req.get('x-csrf-token')?.trim() || '';
  if (!sessionToken || !headerToken) {
    res.status(403).json({error: 'Missing or invalid CSRF token.'});
    return;
  }

  const expectedBuf = Buffer.from(sessionToken, 'utf-8');
  const providedBuf = Buffer.from(headerToken, 'utf-8');
  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    res.status(403).json({error: 'Missing or invalid CSRF token.'});
    return;
  }

  next();
}

export function createAdminAuthRouter(): Router {
  const router = Router();

  // Public bootstrap check: reveals only whether initial setup is still required
  router.get('/status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      setupRequired: !hasAnyAdmin(),
    });
  });

  // One-time initial administrator setup: permanently disabled once an admin exists
  router.post('/setup', (req: Request, res: Response) => {
    if (!verifySameOrigin(req)) {
      res.status(403).json({error: 'Cross-origin setup request rejected.'});
      return;
    }

    if (!recordAuthAttemptAndCheckLimit(req)) {
      res.status(429).json({
        error: 'Too many authentication attempts. Please try again later.',
      });
      return;
    }

    if (hasAnyAdmin()) {
      res.status(403).json({
        error:
          'Initial administrator provisioning is permanently disabled because an administrator already exists.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      email?: unknown;
      fullName?: unknown;
      password?: unknown;
    };

    const email = normalizeEmail(body.email);
    const fullName = sanitizeText(body.fullName, 120) || 'Studio Administrator';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !isValidEmail(email)) {
      res.status(400).json({error: 'Please enter a valid administrator email.'});
      return;
    }

    const passwordError = validateAdminPasswordStrength(password);
    if (passwordError) {
      res.status(400).json({error: passwordError});
      return;
    }

    const db = getDb();
    const now = new Date().toISOString();
    const adminId = `adm_${crypto.randomUUID()}`;
    const passwordHash = hashPassword(password);

    db.exec('BEGIN IMMEDIATE');
    try {
      const check = db.prepare('SELECT COUNT(*) AS cnt FROM admins').get() as {
        cnt: number;
      };
      if ((check?.cnt ?? 0) > 0) {
        db.exec('ROLLBACK');
        res.status(403).json({
          error:
            'Initial administrator provisioning is permanently disabled because an administrator already exists.',
        });
        return;
      }

      db.prepare(
        `INSERT INTO admins (id, email, full_name, password_hash, role, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'admin', 1, ?, ?)`
      ).run(adminId, email, fullName, passwordHash, now, now);

      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, 'admin.setup_completed', ?, NULL, ?)`
      ).run(
        `aud_${crypto.randomUUID()}`,
        adminId,
        sanitizeText(req.ip || req.socket.remoteAddress || '', 80),
        now
      );

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const session = createSessionForAdmin(req, res, {
      id: adminId,
      email,
      fullName,
      role: 'admin',
      passwordChangedAt: null,
    });
    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json({
      admin: {
        id: adminId,
        email,
        fullName,
        role: 'admin',
      },
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
    });
  });

  // Administrator login
  router.post('/login', (req: Request, res: Response) => {
    if (!verifySameOrigin(req)) {
      res.status(403).json({error: 'Cross-origin login request rejected.'});
      return;
    }

    if (!recordAuthAttemptAndCheckLimit(req)) {
      res.status(429).json({
        error: 'Too many login attempts. Please wait 15 minutes and try again.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      email?: unknown;
      password?: unknown;
    };

    const email = normalizeEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !isValidEmail(email) || !password) {
      res
        .status(400)
        .json({error: 'Valid administrator email and password are required.'});
      return;
    }

    const db = getDb();
    const admin = db
      .prepare(
        `SELECT id, email, full_name, password_hash, role, is_active, failed_login_count, locked_until, password_changed_at
         FROM admins
         WHERE email = ?`
      )
      .get(email) as AdminRow | undefined;

    const nowDate = new Date();
    const nowIso = nowDate.toISOString();

    if (!admin) {
      // Constant-work dummy hash verification to avoid timing leaks on unknown email
      verifyPassword(password, hashPassword('dummy-timing-guard-password'));
      res.status(401).json({error: 'Invalid email or password.'});
      return;
    }

    if (admin.locked_until && admin.locked_until > nowIso) {
      res.status(429).json({
        error:
          'Account temporarily locked due to repeated failed login attempts. Please wait 15 minutes.',
      });
      return;
    }

    const passwordMatches = verifyPassword(password, admin.password_hash);
    if (!passwordMatches || admin.is_active !== 1) {
      const nextCount = (admin.failed_login_count ?? 0) + 1;
      const shouldLock = nextCount >= MAX_FAILED_ATTEMPTS_PER_ACCOUNT;
      const lockedUntil = shouldLock
        ? new Date(nowDate.getTime() + ACCOUNT_LOCKOUT_MS).toISOString()
        : null;

      db.prepare(
        `UPDATE admins
         SET failed_login_count = ?, locked_until = ?, updated_at = ?
         WHERE id = ?`
      ).run(nextCount, lockedUntil, nowIso, admin.id);

      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, 'admin.login_failed', ?, NULL, ?)`
      ).run(
        `aud_${crypto.randomUUID()}`,
        admin.id,
        sanitizeText(req.ip || req.socket.remoteAddress || '', 80),
        nowIso
      );

      res.status(shouldLock ? 429 : 401).json({
        error: shouldLock
          ? 'Too many failed login attempts. Account temporarily locked for 15 minutes.'
          : 'Invalid email or password.',
      });
      return;
    }

    if (admin.role !== 'admin') {
      res
        .status(403)
        .json({error: 'Forbidden: administrator privileges required.'});
      return;
    }

    db.prepare(
      `UPDATE admins
       SET failed_login_count = 0, locked_until = NULL, last_login_at = ?, updated_at = ?
       WHERE id = ?`
    ).run(nowIso, nowIso, admin.id);

    db.prepare(
      `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
       VALUES (?, ?, 'admin.login_success', ?, NULL, ?)`
    ).run(
      `aud_${crypto.randomUUID()}`,
      admin.id,
      sanitizeText(req.ip || req.socket.remoteAddress || '', 80),
      nowIso
    );

    const session = createSessionForAdmin(req, res, {
      id: admin.id,
      email: admin.email,
      fullName: admin.full_name,
      role: admin.role,
      passwordChangedAt: admin.password_changed_at ?? null,
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      admin: {
        id: admin.id,
        email: admin.email,
        fullName: admin.full_name,
        role: admin.role,
        passwordChangedAt: admin.password_changed_at ?? null,
      },
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
    });
  });

  // Current authenticated session check
  router.get(
    '/me',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedAdminRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        authenticated: true,
        admin: req.admin,
        csrfToken: req.adminSession?.csrfToken,
        expiresAt: req.adminSession?.expiresAt,
      });
    }
  );

  // Logout & invalidate server-side session
  router.post(
    '/logout',
    requireAuth,
    requireCsrf,
    (req: AuthenticatedAdminRequest, res: Response) => {
      const db = getDb();
      if (req.adminSession?.id) {
        revokedServerlessSessionIds.add(req.adminSession.id);
        db.prepare('DELETE FROM admin_sessions WHERE id = ?').run(
          req.adminSession.id
        );
      }
      const writableAdminId = getWritableAdminId(req);
      if (req.admin?.id) {
        db.prepare(
          `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
           VALUES (?, ?, 'admin.logout', ?, NULL, ?)`
        ).run(
          `aud_${crypto.randomUUID()}`,
          writableAdminId,
          sanitizeText(req.ip || req.socket.remoteAddress || '', 80),
          new Date().toISOString()
        );
      }
      clearSessionCookie(req, res);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ok: true});
    }
  );

  // Change administrator login email (authenticated + current password + CSRF)
  router.patch(
    '/change-email',
    requireAuth,
    requireAdmin,
    requireCsrf,
    (req: AuthenticatedAdminRequest, res: Response) => {
      const adminCtx = req.admin!;
      const body = (req.body ?? {}) as {
        newEmail?: unknown;
        currentPassword?: unknown;
      };

      const newEmail = normalizeEmail(body.newEmail);
      const currentPassword =
        typeof body.currentPassword === 'string' ? body.currentPassword : '';

      if (!newEmail || !isValidEmail(newEmail)) {
        res.status(400).json({error: 'Please enter a valid new email address.'});
        return;
      }

      if (!currentPassword) {
        res.status(400).json({
          error: 'Current administrator password is required to change login email.',
        });
        return;
      }

      const db = getDb();
      const admin = db
        .prepare(
          `SELECT id, email, full_name, password_hash, role, is_active, failed_login_count, locked_until
           FROM admins
           WHERE id = ?`
        )
        .get(adminCtx.id) as AdminRow | undefined;

      if (!admin || admin.is_active !== 1 || admin.role !== 'admin') {
        res.status(403).json({error: 'Administrator account is unavailable.'});
        return;
      }

      if (newEmail === admin.email.toLowerCase()) {
        res.status(400).json({
          error: 'New email address must differ from the current registered email.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const clientIp = sanitizeText(req.ip || req.socket.remoteAddress || '', 80);

      if (!verifyPassword(currentPassword, admin.password_hash)) {
        db.prepare(
          `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
           VALUES (?, ?, 'admin.email_change_failed', ?, ?, ?)`
        ).run(
          `aud_${crypto.randomUUID()}`,
          admin.id,
          clientIp,
          JSON.stringify({reason: 'invalid_current_password'}),
          nowIso
        );
        res.status(401).json({error: 'Current password is incorrect.'});
        return;
      }

      const conflict = db
        .prepare('SELECT id FROM admins WHERE email = ? AND id != ?')
        .get(newEmail, admin.id) as {id: string} | undefined;
      if (conflict) {
        res.status(409).json({
          error: 'That email address is already registered to another account.',
        });
        return;
      }

      const oldEmail = admin.email;
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          'UPDATE admins SET email = ?, updated_at = ? WHERE id = ?'
        ).run(newEmail, nowIso, admin.id);

        db.prepare(
          `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
           VALUES (?, ?, 'admin.email_changed', ?, ?, ?)`
        ).run(
          `aud_${crypto.randomUUID()}`,
          admin.id,
          clientIp,
          JSON.stringify({oldEmail, newEmail}),
          nowIso
        );

        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        admin: {
          id: admin.id,
          email: newEmail,
          fullName: admin.full_name,
          role: admin.role,
        },
        message: `Administrator login email updated to ${newEmail}.`,
      });
    }
  );

  // Change administrator password (authenticated + current password + CSRF + session rotation)
  router.patch(
    '/change-password',
    requireAuth,
    requireAdmin,
    requireCsrf,
    (req: AuthenticatedAdminRequest, res: Response) => {
      const adminCtx = req.admin!;
      const sessionCtx = req.adminSession!;
      const body = (req.body ?? {}) as {
        currentPassword?: unknown;
        newPassword?: unknown;
        confirmPassword?: unknown;
      };

      const currentPassword =
        typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword =
        typeof body.newPassword === 'string' ? body.newPassword : '';
      const confirmPassword =
        typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

      if (!currentPassword || !newPassword || !confirmPassword) {
        res.status(400).json({
          error: 'Current password, new password, and confirmation are all required.',
        });
        return;
      }

      if (newPassword !== confirmPassword) {
        res.status(400).json({
          error: 'New password and confirmation do not match.',
        });
        return;
      }

      const strengthError = validateAdminPasswordStrength(newPassword);
      if (strengthError) {
        res.status(400).json({error: strengthError});
        return;
      }

      if (newPassword === currentPassword) {
        res.status(400).json({
          error: 'New password must be different from your current password.',
        });
        return;
      }

      const db = getDb();
      const admin = db
        .prepare(
          `SELECT id, email, full_name, password_hash, role, is_active
           FROM admins
           WHERE id = ?`
        )
        .get(adminCtx.id) as AdminRow | undefined;

      if (!admin || admin.is_active !== 1 || admin.role !== 'admin') {
        res.status(403).json({error: 'Administrator account is unavailable.'});
        return;
      }

      const nowDate = new Date();
      const nowIso = nowDate.toISOString();
      const clientIp = sanitizeText(req.ip || req.socket.remoteAddress || '', 80);

      if (!verifyPassword(currentPassword, admin.password_hash)) {
        db.prepare(
          `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
           VALUES (?, ?, 'admin.password_change_failed', ?, ?, ?)`
        ).run(
          `aud_${crypto.randomUUID()}`,
          admin.id,
          clientIp,
          JSON.stringify({reason: 'invalid_current_password'}),
          nowIso
        );
        res.status(401).json({error: 'Current password is incorrect.'});
        return;
      }

      const newHash = hashPassword(newPassword);
      const nextCsrfToken = crypto.randomBytes(32).toString('base64url');
      const nextExpiresMs = nowDate.getTime() + SESSION_TTL_MS;
      const nextExpiresAt = new Date(nextExpiresMs).toISOString();
      const nextRawToken = signAdminSessionToken({
        v: 1,
        sid: sessionCtx.id,
        aid: admin.id,
        email: admin.email,
        name: admin.full_name,
        role: 'admin',
        csrf: nextCsrfToken,
        pwdAt: nowIso,
        iat: nowDate.getTime(),
        exp: nextExpiresMs,
      });
      const nextTokenHash = hashToken(nextRawToken);

      let revokedOtherSessions = 0;

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          `UPDATE admins
           SET password_hash = ?, password_changed_at = ?, failed_login_count = 0, locked_until = NULL, updated_at = ?
           WHERE id = ?`
        ).run(newHash, nowIso, nowIso, admin.id);

        // Revoke all other active sessions for this administrator
        const revokeInfo = db
          .prepare('DELETE FROM admin_sessions WHERE admin_id = ? AND id != ?')
          .run(admin.id, sessionCtx.id);
        revokedOtherSessions = Number(revokeInfo.changes ?? 0);

        // Rotate current session token & CSRF token safely
        db.prepare(
          `UPDATE admin_sessions
           SET token_hash = ?, csrf_token = ?, expires_at = ?, last_seen_at = ?
           WHERE id = ? AND admin_id = ?`
        ).run(
          nextTokenHash,
          nextCsrfToken,
          nextExpiresAt,
          nowIso,
          sessionCtx.id,
          admin.id
        );

        // Invalidate any outstanding recovery tokens
        db.prepare(
          'UPDATE admin_recovery_tokens SET used_at = ? WHERE admin_id = ? AND used_at IS NULL'
        ).run(nowIso, admin.id);

        db.prepare(
          `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
           VALUES (?, ?, 'admin.password_changed', ?, ?, ?)`
        ).run(
          `aud_${crypto.randomUUID()}`,
          admin.id,
          clientIp,
          JSON.stringify({revokedOtherSessions}),
          nowIso
        );

        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      setSessionCookie(req, res, nextRawToken);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        csrfToken: nextCsrfToken,
        expiresAt: nextExpiresAt,
        passwordChangedAt: nowIso,
        revokedOtherSessions,
        message:
          revokedOtherSessions > 0
            ? `Password updated and ${revokedOtherSessions} other active session(s) signed out.`
            : 'Administrator password updated securely.',
      });
    }
  );

  // Request one-time administrator password recovery email
  router.post('/forgot-password', async (req: Request, res: Response) => {
    if (!verifySameOrigin(req)) {
      res.status(403).json({error: 'Cross-origin recovery request rejected.'});
      return;
    }

    if (!recordAuthAttemptAndCheckLimit(req)) {
      res.status(429).json({
        error: 'Too many recovery requests. Please wait 15 minutes and try again.',
      });
      return;
    }

    const body = (req.body ?? {}) as {email?: unknown};
    const email = normalizeEmail(body.email);
    if (!email || !isValidEmail(email)) {
      res.status(400).json({error: 'Please enter a valid administrator email.'});
      return;
    }

    const db = getDb();
    const admin = db
      .prepare(
        `SELECT id, email, full_name, is_active, role
         FROM admins
         WHERE email = ?`
      )
      .get(email) as
      | {id: string; email: string; full_name: string; is_active: number; role: string}
      | undefined;

    const genericMessage =
      'If that email matches the registered Studio Control administrator and SMTP email delivery is configured, a one-time recovery link has been sent.';

    if (!admin || admin.is_active !== 1 || admin.role !== 'admin') {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ok: true, message: genericMessage});
      return;
    }

    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashToken(rawToken);
    const nowDate = new Date();
    const nowIso = nowDate.toISOString();
    const expiresAtIso = new Date(
      nowDate.getTime() + 20 * 60 * 1000
    ).toISOString();
    const clientIp = sanitizeText(req.ip || req.socket.remoteAddress || '', 80);

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('DELETE FROM admin_recovery_tokens WHERE expires_at <= ?').run(
        nowIso
      );
      db.prepare(
        'UPDATE admin_recovery_tokens SET used_at = ? WHERE admin_id = ? AND used_at IS NULL'
      ).run(nowIso, admin.id);

      db.prepare(
        `INSERT INTO admin_recovery_tokens
           (id, admin_id, token_hash, expires_at, used_at, requested_ip, created_at)
         VALUES (?, ?, ?, ?, NULL, ?, ?)`
      ).run(
        `art_${crypto.randomUUID()}`,
        admin.id,
        tokenHash,
        expiresAtIso,
        clientIp,
        nowIso
      );

      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, 'admin.recovery_requested', ?, NULL, ?)`
      ).run(`aud_${crypto.randomUUID()}`, admin.id, clientIp, nowIso);

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const recoveryUrl = `${resolvePublicBaseUrl(req)}/studio-control/recover/${encodeURIComponent(rawToken)}`;
    await sendAdminPasswordRecoveryEmail({
      recipientEmail: admin.email,
      adminName: admin.full_name,
      recoveryUrl,
      expiresAt: expiresAtIso,
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({ok: true, message: genericMessage});
  });

  // Validate one-time recovery token before rendering reset form
  router.get('/recovery/:token', (req: Request, res: Response) => {
    if (!recordAuthAttemptAndCheckLimit(req)) {
      res.status(429).json({
        error: 'Too many verification attempts. Please wait 15 minutes.',
      });
      return;
    }

    const rawToken = sanitizeText(req.params.token, 256);
    if (!rawToken) {
      res.status(400).json({error: 'Invalid or expired recovery link.'});
      return;
    }

    const db = getDb();
    const nowIso = new Date().toISOString();
    const row = db
      .prepare(
        `SELECT t.id, t.expires_at, t.used_at, a.email, a.is_active, a.role
         FROM admin_recovery_tokens t
         INNER JOIN admins a ON a.id = t.admin_id
         WHERE t.token_hash = ?`
      )
      .get(hashToken(rawToken)) as
      | {
          id: string;
          expires_at: string;
          used_at: string | null;
          email: string;
          is_active: number;
          role: string;
        }
      | undefined;

    if (
      !row ||
      row.used_at !== null ||
      row.expires_at <= nowIso ||
      row.is_active !== 1 ||
      row.role !== 'admin'
    ) {
      res.status(400).json({
        error: 'This recovery link is invalid, expired, or has already been used.',
      });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      valid: true,
      maskedEmail: maskEmail(row.email),
      expiresAt: row.expires_at,
    });
  });

  // Complete one-time administrator password reset & revoke all active sessions
  router.post('/recovery/reset', (req: Request, res: Response) => {
    if (!verifySameOrigin(req)) {
      res.status(403).json({error: 'Cross-origin reset request rejected.'});
      return;
    }

    if (!recordAuthAttemptAndCheckLimit(req)) {
      res.status(429).json({
        error: 'Too many reset attempts. Please wait 15 minutes and try again.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      token?: unknown;
      newPassword?: unknown;
      confirmPassword?: unknown;
    };

    const rawToken = sanitizeText(body.token, 256);
    const newPassword =
      typeof body.newPassword === 'string' ? body.newPassword : '';
    const confirmPassword =
      typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

    if (!rawToken) {
      res.status(400).json({error: 'Missing or invalid recovery token.'});
      return;
    }

    if (newPassword !== confirmPassword) {
      res.status(400).json({
        error: 'New password and confirmation do not match.',
      });
      return;
    }

    const strengthError = validateAdminPasswordStrength(newPassword);
    if (strengthError) {
      res.status(400).json({error: strengthError});
      return;
    }

    const db = getDb();
    const tokenHash = hashToken(rawToken);
    const nowIso = new Date().toISOString();
    const clientIp = sanitizeText(req.ip || req.socket.remoteAddress || '', 80);
    const newHash = hashPassword(newPassword);

    db.exec('BEGIN IMMEDIATE');
    try {
      const row = db
        .prepare(
          `SELECT t.id AS token_id, t.admin_id, t.expires_at, t.used_at, a.is_active, a.role
           FROM admin_recovery_tokens t
           INNER JOIN admins a ON a.id = t.admin_id
           WHERE t.token_hash = ?`
        )
        .get(tokenHash) as
        | {
            token_id: string;
            admin_id: string;
            expires_at: string;
            used_at: string | null;
            is_active: number;
            role: string;
          }
        | undefined;

      if (
        !row ||
        row.used_at !== null ||
        row.expires_at <= nowIso ||
        row.is_active !== 1 ||
        row.role !== 'admin'
      ) {
        db.exec('ROLLBACK');
        res.status(400).json({
          error:
            'This recovery link is invalid, expired, or has already been used.',
        });
        return;
      }

      const consumeInfo = db
        .prepare(
          `UPDATE admin_recovery_tokens
           SET used_at = ?
           WHERE id = ? AND used_at IS NULL AND expires_at > ?`
        )
        .run(nowIso, row.token_id, nowIso);

      if (consumeInfo.changes === 0) {
        db.exec('ROLLBACK');
        res.status(400).json({
          error:
            'This recovery link is invalid, expired, or has already been used.',
        });
        return;
      }

      db.prepare(
        `UPDATE admins
         SET password_hash = ?, password_changed_at = ?, failed_login_count = 0, locked_until = NULL, updated_at = ?
         WHERE id = ?`
      ).run(newHash, nowIso, nowIso, row.admin_id);

      // Invalidate all existing admin sessions & any other unused recovery tokens
      db.prepare('DELETE FROM admin_sessions WHERE admin_id = ?').run(
        row.admin_id
      );
      db.prepare(
        'UPDATE admin_recovery_tokens SET used_at = ? WHERE admin_id = ? AND used_at IS NULL'
      ).run(nowIso, row.admin_id);

      db.prepare(
        `INSERT INTO admin_audit_logs (id, admin_id, action, ip_address, metadata_json, created_at)
         VALUES (?, ?, 'admin.password_recovered', ?, NULL, ?)`
      ).run(`aud_${crypto.randomUUID()}`, row.admin_id, clientIp, nowIso);

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    clearSessionCookie(req, res);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      message:
        'Administrator password reset successfully. Please sign in with your new password.',
    });
  });

  return router;
}
