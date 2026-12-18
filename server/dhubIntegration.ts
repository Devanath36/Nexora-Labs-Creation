import crypto from 'node:crypto';
import {
  Router,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import {
  requireAdmin,
  requireAuth,
  requireCsrf,
  type AuthenticatedAdminRequest,
} from './auth.ts';
import {createAdminSystemRouter} from './adminSystem.ts';
import {createAdminWorkspaceRouter} from './adminWorkspace.ts';
import {createAdminAnalyticsRouter} from './analytics.ts';
import {getDb} from './db.ts';
import {createAdminMessagesRouter} from './messages.ts';
import {createAdminProjectsRouter} from './projects.ts';
import {createAdminQuotationRouter} from './quotations.ts';
import {createAdminRevenueRouter} from './revenue.ts';
import {createAdminReviewsRouter} from './reviews.ts';

export const DHUB_MODULES = [
  'overview',
  'enquiries',
  'clients',
  'projects',
  'quotations',
  'messages',
  'revenue',
  'analytics',
  'reviews',
  'notifications',
  'settings',
  'system',
] as const;

export type DhubModuleName = (typeof DHUB_MODULES)[number];

export const DHUB_ALLOWED_SCOPES = new Set<string>(
  DHUB_MODULES.flatMap((mod) => [`${mod}:read`, `${mod}:write`])
);

const AUTH_CODE_TTL_MS = 60_000; // 60 seconds
const DEFAULT_TOKEN_TTL_SECONDS = 900; // 15 minutes
const MAX_TIMESTAMP_SKEW_MS = 300_000; // 5 minutes
const MAX_NONCE_CACHE_SIZE = 2000;

interface AuthCodeRecord {
  id: string;
  codeHash: string;
  grantId: string;
  clientId: string;
  adminId: string;
  adminEmail: string;
  adminFullName: string;
  codeChallenge: string;
  scopes: string[];
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

interface TokenRecord {
  jti: string;
  tokenHash: string;
  grantId: string;
  clientId: string;
  adminId: string;
  adminEmail: string;
  adminFullName: string;
  scopes: string[];
  expiresAt: string;
  revokedAt: string | null;
  revokedReason: string | null;
  createdAt: string;
}

interface SignedDhubTokenPayload {
  v: 1;
  jti: string;
  gid: string;
  cid: string;
  aid: string;
  email: string;
  name: string;
  scopes: string[];
  iat: number;
  exp: number;
}

export interface DhubRequest extends AuthenticatedAdminRequest {
  rawBody?: Buffer;
  dhubAuth?: {
    clientId: string;
    tokenId: string;
    grantId: string;
    scopes: string[];
  };
}

let ephemeralTokenSigningKey: Buffer | null = null;

// Isolated runtime fallback used ONLY when proposed migration 011 tables have not yet been applied
const memoryAuthCodes = new Map<string, AuthCodeRecord>();
const memoryTokensByJti = new Map<string, TokenRecord>();
const memoryRevokedGrants = new Set<string>();
const memoryNonces = new Map<string, number>();
const memoryAuditLog: Array<Record<string, unknown>> = [];

function getConfiguredClientId(): string {
  return process.env.DHUB_INTEGRATION_CLIENT_ID?.trim() || 'dhub-studios';
}

function getConfiguredHmacSecret(): string {
  return process.env.DHUB_INTEGRATION_HMAC_SECRET?.trim() || '';
}

function getTokenSigningKey(): Buffer {
  const configured = process.env.DHUB_TOKEN_SIGNING_SECRET?.trim();
  if (configured && configured.length >= 32) {
    return crypto.createHash('sha256').update(configured).digest();
  }
  if (!ephemeralTokenSigningKey) {
    ephemeralTokenSigningKey = crypto.randomBytes(32);
  }
  return ephemeralTokenSigningKey;
}

function getTokenTtlSeconds(): number {
  const raw = Number(
    process.env.DHUB_TOKEN_TTL_SECONDS ?? DEFAULT_TOKEN_TTL_SECONDS
  );
  if (!Number.isFinite(raw)) return DEFAULT_TOKEN_TTL_SECONDS;
  return Math.max(60, Math.min(3600, Math.floor(raw)));
}

function sha256Hex(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sanitizeLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

function hasMigration011Tables(): boolean {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT name FROM sqlite_master
       WHERE type = 'table'
         AND name IN (
           'dhub_integration_auth_codes',
           'dhub_integration_tokens',
           'dhub_integration_nonces',
           'dhub_integration_audit_logs'
         )`
    )
    .all() as Array<{name: string}>;
  return rows.length === 4;
}

function pruneExpiredMemoryRecords(nowMs: number): void {
  const nowIso = new Date(nowMs).toISOString();
  for (const [k, rec] of memoryAuthCodes.entries()) {
    if (rec.expiresAt <= nowIso && rec.usedAt !== null) {
      memoryAuthCodes.delete(k);
    }
  }
  for (const [nonce, expMs] of memoryNonces.entries()) {
    if (expMs <= nowMs) {
      memoryNonces.delete(nonce);
    }
  }
  if (memoryNonces.size > MAX_NONCE_CACHE_SIZE) {
    const overflow = memoryNonces.size - MAX_NONCE_CACHE_SIZE;
    let deleted = 0;
    for (const key of memoryNonces.keys()) {
      memoryNonces.delete(key);
      deleted++;
      if (deleted >= overflow) break;
    }
  }
}

function recordIntegrationAudit(params: {
  eventType: string;
  actorType: 'admin' | 'dhub_server';
  actorId?: string | null;
  grantId?: string | null;
  tokenId?: string | null;
  clientId?: string | null;
  moduleName?: string | null;
  outcome: 'SUCCESS' | 'DENIED' | 'ERROR';
  ipAddress?: string;
  details?: Record<string, unknown>;
}): void {
  const id = `dhb_aud_${crypto.randomUUID()}`;
  const createdAt = new Date().toISOString();
  const detailsJson = params.details ? JSON.stringify(params.details) : null;

  if (hasMigration011Tables()) {
    const db = getDb();
    db.prepare(
      `INSERT INTO dhub_integration_audit_logs (
         id, event_type, actor_type, actor_id, grant_id, token_id,
         client_id, module_name, outcome, ip_address, details_json, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      params.eventType,
      params.actorType,
      params.actorId ?? null,
      params.grantId ?? null,
      params.tokenId ?? null,
      params.clientId ?? null,
      params.moduleName ?? null,
      params.outcome,
      sanitizeLine(params.ipAddress || '', 80) || null,
      detailsJson,
      createdAt
    );
    return;
  }

  memoryAuditLog.push({
    id,
    eventType: params.eventType,
    actorType: params.actorType,
    actorId: params.actorId ?? null,
    grantId: params.grantId ?? null,
    tokenId: params.tokenId ?? null,
    clientId: params.clientId ?? null,
    moduleName: params.moduleName ?? null,
    outcome: params.outcome,
    ipAddress: sanitizeLine(params.ipAddress || '', 80) || null,
    createdAt,
  });
  if (memoryAuditLog.length > 500) {
    memoryAuditLog.shift();
  }
}

function storeAuthCode(record: AuthCodeRecord): void {
  if (hasMigration011Tables()) {
    const db = getDb();
    db.prepare(
      `INSERT INTO dhub_integration_auth_codes (
         id, code_hash, grant_id, client_id, admin_id, admin_email,
         admin_full_name, code_challenge, scopes_json, expires_at, used_at, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`
    ).run(
      record.id,
      record.codeHash,
      record.grantId,
      record.clientId,
      record.adminId,
      record.adminEmail,
      record.adminFullName,
      record.codeChallenge,
      JSON.stringify(record.scopes),
      record.expiresAt,
      record.createdAt
    );
    return;
  }

  memoryAuthCodes.set(record.codeHash, record);
}

function findAuthCodeByHash(codeHash: string): AuthCodeRecord | null {
  if (hasMigration011Tables()) {
    const db = getDb();
    const row = db
      .prepare(
        `SELECT id, code_hash, grant_id, client_id, admin_id, admin_email,
                admin_full_name, code_challenge, scopes_json, expires_at, used_at, created_at
         FROM dhub_integration_auth_codes
         WHERE code_hash = ?`
      )
      .get(codeHash) as
      | {
          id: string;
          code_hash: string;
          grant_id: string;
          client_id: string;
          admin_id: string;
          admin_email: string;
          admin_full_name: string;
          code_challenge: string;
          scopes_json: string;
          expires_at: string;
          used_at: string | null;
          created_at: string;
        }
      | undefined;

    if (!row) return null;
    let scopes: string[] = [];
    try {
      const parsed = JSON.parse(row.scopes_json);
      if (Array.isArray(parsed)) {
        scopes = parsed.filter((s): s is string => typeof s === 'string');
      }
    } catch {
      scopes = [];
    }
    return {
      id: row.id,
      codeHash: row.code_hash,
      grantId: row.grant_id,
      clientId: row.client_id,
      adminId: row.admin_id,
      adminEmail: row.admin_email,
      adminFullName: row.admin_full_name,
      codeChallenge: row.code_challenge,
      scopes,
      expiresAt: row.expires_at,
      usedAt: row.used_at,
      createdAt: row.created_at,
    };
  }

  return memoryAuthCodes.get(codeHash) ?? null;
}

function consumeAuthCodeAtomically(codeHash: string, nowIso: string): boolean {
  if (hasMigration011Tables()) {
    const db = getDb();
    const info = db
      .prepare(
        `UPDATE dhub_integration_auth_codes
         SET used_at = ?
         WHERE code_hash = ? AND used_at IS NULL AND expires_at > ?`
      )
      .run(nowIso, codeHash, nowIso);
    return Number(info.changes ?? 0) === 1;
  }

  const existing = memoryAuthCodes.get(codeHash);
  if (!existing || existing.usedAt !== null || existing.expiresAt <= nowIso) {
    return false;
  }
  existing.usedAt = nowIso;
  return true;
}

function storeIssuedToken(record: TokenRecord): void {
  if (hasMigration011Tables()) {
    const db = getDb();
    db.prepare(
      `INSERT INTO dhub_integration_tokens (
         jti, token_hash, grant_id, client_id, admin_id, admin_email,
         admin_full_name, scopes_json, expires_at, revoked_at, revoked_reason, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?)`
    ).run(
      record.jti,
      record.tokenHash,
      record.grantId,
      record.clientId,
      record.adminId,
      record.adminEmail,
      record.adminFullName,
      JSON.stringify(record.scopes),
      record.expiresAt,
      record.createdAt
    );
    return;
  }

  memoryTokensByJti.set(record.jti, record);
}

function checkTokenRevocationStatus(jti: string, grantId: string): boolean {
  if (hasMigration011Tables()) {
    const db = getDb();
    const row = db
      .prepare(
        `SELECT revoked_at FROM dhub_integration_tokens
         WHERE jti = ? OR grant_id = ?
         ORDER BY CASE WHEN revoked_at IS NOT NULL THEN 0 ELSE 1 END
         LIMIT 1`
      )
      .get(jti, grantId) as {revoked_at: string | null} | undefined;
    if (!row) return false;
    return row.revoked_at === null;
  }

  if (memoryRevokedGrants.has(grantId)) return false;
  const rec = memoryTokensByJti.get(jti);
  if (!rec) return false;
  return rec.revokedAt === null;
}

function revokeMatchingTokens(params: {
  tokenHash?: string;
  tokenId?: string;
  grantId?: string;
  reason: string;
}): number {
  const nowIso = new Date().toISOString();

  if (hasMigration011Tables()) {
    const db = getDb();
    if (params.tokenHash) {
      const info = db
        .prepare(
          `UPDATE dhub_integration_tokens
           SET revoked_at = ?, revoked_reason = ?
           WHERE token_hash = ? AND revoked_at IS NULL`
        )
        .run(nowIso, params.reason, params.tokenHash);
      return Number(info.changes ?? 0);
    }
    if (params.tokenId) {
      const info = db
        .prepare(
          `UPDATE dhub_integration_tokens
           SET revoked_at = ?, revoked_reason = ?
           WHERE jti = ? AND revoked_at IS NULL`
        )
        .run(nowIso, params.reason, params.tokenId);
      return Number(info.changes ?? 0);
    }
    if (params.grantId) {
      const info = db
        .prepare(
          `UPDATE dhub_integration_tokens
           SET revoked_at = ?, revoked_reason = ?
           WHERE grant_id = ? AND revoked_at IS NULL`
        )
        .run(nowIso, params.reason, params.grantId);
      return Number(info.changes ?? 0);
    }
    return 0;
  }

  let revoked = 0;
  if (params.grantId) {
    memoryRevokedGrants.add(params.grantId);
  }
  for (const rec of memoryTokensByJti.values()) {
    const matched =
      (params.tokenHash && rec.tokenHash === params.tokenHash) ||
      (params.tokenId && rec.jti === params.tokenId) ||
      (params.grantId && rec.grantId === params.grantId);
    if (matched && rec.revokedAt === null) {
      rec.revokedAt = nowIso;
      rec.revokedReason = params.reason;
      revoked++;
    }
  }
  return revoked;
}

function consumeNonceOnce(
  nonce: string,
  clientId: string,
  expiresAtMs: number
): boolean {
  const nowIso = new Date().toISOString();
  const expiresAtIso = new Date(expiresAtMs).toISOString();

  if (hasMigration011Tables()) {
    const db = getDb();
    db.prepare('DELETE FROM dhub_integration_nonces WHERE expires_at <= ?').run(
      nowIso
    );
    try {
      db.prepare(
        `INSERT INTO dhub_integration_nonces (nonce_hash, client_id, expires_at, created_at)
         VALUES (?, ?, ?, ?)`
      ).run(sha256Hex(`${clientId}:${nonce}`), clientId, expiresAtIso, nowIso);
      return true;
    } catch {
      return false;
    }
  }

  const key = `${clientId}:${nonce}`;
  if (memoryNonces.has(key)) {
    return false;
  }
  memoryNonces.set(key, expiresAtMs);
  return true;
}

function signIntegrationToken(payload: SignedDhubTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString(
    'base64url'
  );
  const sig = crypto
    .createHmac('sha256', getTokenSigningKey())
    .update(`dhb1.${encoded}`)
    .digest('base64url');
  return `dhb_int_${encoded}.${sig}`;
}

function verifyIntegrationTokenSignature(
  rawToken: string
): SignedDhubTokenPayload | null {
  if (!rawToken || !rawToken.startsWith('dhb_int_')) return null;
  const body = rawToken.slice('dhb_int_'.length);
  const dotIdx = body.indexOf('.');
  if (dotIdx <= 0) return null;

  const encoded = body.slice(0, dotIdx);
  const providedSig = body.slice(dotIdx + 1);
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getTokenSigningKey())
    .update(`dhb1.${encoded}`)
    .digest('base64url');

  if (!timingSafeEqualStr(expectedSig, providedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf-8')
    ) as Partial<SignedDhubTokenPayload>;

    if (
      parsed.v !== 1 ||
      typeof parsed.jti !== 'string' ||
      typeof parsed.gid !== 'string' ||
      typeof parsed.cid !== 'string' ||
      typeof parsed.aid !== 'string' ||
      typeof parsed.email !== 'string' ||
      !Array.isArray(parsed.scopes) ||
      typeof parsed.iat !== 'number' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }

    return {
      v: 1,
      jti: parsed.jti,
      gid: parsed.gid,
      cid: parsed.cid,
      aid: parsed.aid,
      email: parsed.email,
      name:
        typeof parsed.name === 'string' && parsed.name
          ? parsed.name
          : 'Nexora Studio Admin',
      scopes: parsed.scopes.filter((s): s is string => typeof s === 'string'),
      iat: parsed.iat,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function verifyDhubHmacRequest(
  req: DhubRequest,
  res: Response,
  next: NextFunction
): void {
  const secret = getConfiguredHmacSecret();
  if (secret.length < 32) {
    res.status(503).json({
      error:
        'DHub server-to-server integration HMAC secret is not configured.',
    });
    return;
  }

  const nowMs = Date.now();
  pruneExpiredMemoryRecords(nowMs);

  const expectedClientId = getConfiguredClientId();
  const clientId = sanitizeLine(req.get('x-dhub-client-id'), 80);
  const rawTimestamp = sanitizeLine(req.get('x-dhub-timestamp'), 40);
  const nonce = sanitizeLine(req.get('x-dhub-nonce'), 128);
  const rawSig = sanitizeLine(req.get('x-dhub-signature'), 160);
  const ip = sanitizeLine(req.ip || req.socket.remoteAddress || '', 80);

  if (!clientId || clientId !== expectedClientId) {
    recordIntegrationAudit({
      eventType: 'dhub.hmac_rejected',
      actorType: 'dhub_server',
      clientId,
      outcome: 'DENIED',
      ipAddress: ip,
      details: {reason: 'invalid_client_id'},
    });
    res.status(401).json({error: 'Invalid integration client identifier.'});
    return;
  }

  const parsedTs = Number(rawTimestamp);
  if (!Number.isFinite(parsedTs)) {
    res.status(401).json({error: 'Missing or invalid X-DHub-Timestamp.'});
    return;
  }
  const timestampMs = parsedTs < 1e11 ? parsedTs * 1000 : parsedTs;
  if (Math.abs(nowMs - timestampMs) > MAX_TIMESTAMP_SKEW_MS) {
    recordIntegrationAudit({
      eventType: 'dhub.hmac_rejected',
      actorType: 'dhub_server',
      clientId,
      outcome: 'DENIED',
      ipAddress: ip,
      details: {reason: 'timestamp_expired'},
    });
    res.status(401).json({error: 'Integration request timestamp expired.'});
    return;
  }

  if (!/^[A-Za-z0-9._-]{16,128}$/.test(nonce)) {
    res.status(401).json({error: 'Missing or invalid X-DHub-Nonce.'});
    return;
  }

  const normalizedSig = rawSig.startsWith('sha256=')
    ? rawSig.slice('sha256='.length).toLowerCase()
    : rawSig.toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normalizedSig)) {
    res.status(401).json({error: 'Missing or malformed X-DHub-Signature.'});
    return;
  }

  const bodyBuf = Buffer.isBuffer(req.rawBody)
    ? req.rawBody
    : Buffer.from('', 'utf-8');
  const bodyHash = sha256Hex(bodyBuf);
  const canonical = [
    'v1',
    rawTimestamp,
    nonce,
    clientId,
    req.method.toUpperCase(),
    req.originalUrl,
    bodyHash,
  ].join('\n');

  const expectedHmac = crypto
    .createHmac('sha256', secret)
    .update(canonical)
    .digest('hex');

  if (!timingSafeEqualStr(expectedHmac, normalizedSig)) {
    recordIntegrationAudit({
      eventType: 'dhub.hmac_rejected',
      actorType: 'dhub_server',
      clientId,
      outcome: 'DENIED',
      ipAddress: ip,
      details: {reason: 'signature_mismatch'},
    });
    res.status(401).json({error: 'Invalid HMAC-SHA256 request signature.'});
    return;
  }

  if (!consumeNonceOnce(nonce, clientId, nowMs + MAX_TIMESTAMP_SKEW_MS)) {
    recordIntegrationAudit({
      eventType: 'dhub.replay_blocked',
      actorType: 'dhub_server',
      clientId,
      outcome: 'DENIED',
      ipAddress: ip,
      details: {reason: 'nonce_reused'},
    });
    res.status(401).json({error: 'Integration request nonce already used.'});
    return;
  }

  next();
}

function verifyDhubBearerToken(
  req: DhubRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({error: 'Missing integration Bearer token.'});
    return;
  }

  const rawToken = authHeader.slice('Bearer '.length).trim();
  const decoded = verifyIntegrationTokenSignature(rawToken);
  if (!decoded) {
    res.status(401).json({error: 'Invalid or expired integration token.'});
    return;
  }

  if (decoded.cid !== getConfiguredClientId()) {
    res.status(401).json({error: 'Integration token client mismatch.'});
    return;
  }

  if (!checkTokenRevocationStatus(decoded.jti, decoded.gid)) {
    res.status(401).json({error: 'Integration token has been revoked.'});
    return;
  }

  req.dhubAuth = {
    clientId: decoded.cid,
    tokenId: decoded.jti,
    grantId: decoded.gid,
    scopes: decoded.scopes,
  };
  req.admin = {
    id: decoded.aid,
    dbId: decoded.aid,
    email: decoded.email,
    fullName: decoded.name,
    role: 'admin',
  };
  next();
}

function requireModuleScope(moduleName: DhubModuleName) {
  return (req: DhubRequest, res: Response, next: NextFunction): void => {
    const scopes = req.dhubAuth?.scopes || [];
    const method = req.method.toUpperCase();
    const isRead = method === 'GET' || method === 'HEAD';
    const hasAccess = isRead
      ? scopes.includes(`${moduleName}:read`) ||
        scopes.includes(`${moduleName}:write`)
      : scopes.includes(`${moduleName}:write`);

    if (!hasAccess) {
      recordIntegrationAudit({
        eventType: 'dhub.scope_denied',
        actorType: 'dhub_server',
        actorId: req.admin?.id ?? null,
        grantId: req.dhubAuth?.grantId ?? null,
        tokenId: req.dhubAuth?.tokenId ?? null,
        clientId: req.dhubAuth?.clientId ?? null,
        moduleName,
        outcome: 'DENIED',
        ipAddress: req.ip || req.socket.remoteAddress || '',
        details: {method},
      });
      res.status(403).json({
        error: `Integration token lacks required ${isRead ? 'read' : 'write'} scope for ${moduleName}.`,
      });
      return;
    }

    recordIntegrationAudit({
      eventType: 'dhub.module_access',
      actorType: 'dhub_server',
      actorId: req.admin?.id ?? null,
      grantId: req.dhubAuth?.grantId ?? null,
      tokenId: req.dhubAuth?.tokenId ?? null,
      clientId: req.dhubAuth?.clientId ?? null,
      moduleName,
      outcome: 'SUCCESS',
      ipAddress: req.ip || req.socket.remoteAddress || '',
      details: {method, path: req.originalUrl},
    });
    next();
  };
}

function resolveWorkspaceModuleFromPath(path: string): DhubModuleName | null {
  const clean = path.toLowerCase();
  if (clean === '/overview') return 'overview';
  if (clean === '/enquiries' || clean.startsWith('/enquiries/')) {
    return 'enquiries';
  }
  if (clean === '/clients' || clean.startsWith('/clients/')) return 'clients';
  if (clean === '/notifications' || clean.startsWith('/notifications/')) {
    return 'notifications';
  }
  // Never expose interactive Nexora admin session revocation to external servers
  if (clean.startsWith('/settings/sessions')) return null;
  if (clean === '/settings') return 'settings';
  return null;
}

export function createDhubIntegrationRouter(): Router {
  const router = Router();

  // 1. Explicit Nexora Administrator Consent -> One-time PKCE authorization code
  router.post(
    '/authorize',
    requireAuth,
    requireAdmin,
    requireCsrf,
    (req: AuthenticatedAdminRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const nowMs = Date.now();
      pruneExpiredMemoryRecords(nowMs);

      const body = (req.body ?? {}) as {
        clientId?: unknown;
        codeChallenge?: unknown;
        codeChallengeMethod?: unknown;
        scopes?: unknown;
        consentConfirmed?: unknown;
      };

      const expectedClientId = getConfiguredClientId();
      const clientId = sanitizeLine(body.clientId, 80);
      if (!clientId || clientId !== expectedClientId) {
        res.status(400).json({error: 'Invalid or unrecognized clientId.'});
        return;
      }

      if (body.consentConfirmed !== true) {
        res.status(400).json({
          error: 'Explicit administrator consent confirmation is required.',
        });
        return;
      }

      const method = sanitizeLine(body.codeChallengeMethod, 16).toUpperCase();
      const codeChallenge = sanitizeLine(body.codeChallenge, 160);
      if (
        method !== 'S256' ||
        !/^[A-Za-z0-9_-]{43,128}$/.test(codeChallenge)
      ) {
        res.status(400).json({
          error: 'Valid PKCE S256 codeChallenge is required.',
        });
        return;
      }

      const rawScopes = Array.isArray(body.scopes) ? body.scopes : [];
      const scopes = Array.from(
        new Set(
          rawScopes
            .filter((s): s is string => typeof s === 'string')
            .map((s) => s.trim())
            .filter((s) => DHUB_ALLOWED_SCOPES.has(s))
        )
      );
      if (scopes.length === 0 || scopes.length !== rawScopes.length) {
        res.status(400).json({
          error: 'One or more requested integration scopes are invalid.',
        });
        return;
      }

      if (!req.admin) {
        res.status(401).json({error: 'Nexora administrator login required.'});
        return;
      }

      const rawCode = crypto.randomBytes(32).toString('base64url');
      const codeHash = sha256Hex(rawCode);
      const grantId = `dhb_grt_${crypto.randomUUID()}`;
      const expiresAt = new Date(nowMs + AUTH_CODE_TTL_MS).toISOString();
      const createdAt = new Date(nowMs).toISOString();

      storeAuthCode({
        id: `dhb_cod_${crypto.randomUUID()}`,
        codeHash,
        grantId,
        clientId,
        adminId: req.admin.id,
        adminEmail: req.admin.email,
        adminFullName: req.admin.fullName,
        codeChallenge,
        scopes,
        expiresAt,
        usedAt: null,
        createdAt,
      });

      recordIntegrationAudit({
        eventType: 'dhub.authorize_granted',
        actorType: 'admin',
        actorId: req.admin.id,
        grantId,
        clientId,
        outcome: 'SUCCESS',
        ipAddress: req.ip || req.socket.remoteAddress || '',
        details: {scopes},
      });

      res.status(201).json({
        code: rawCode,
        grantId,
        clientId,
        scopes,
        expiresAt,
        storageMode: hasMigration011Tables()
          ? 'sqlite'
          : 'memory_pending_migration_011',
      });
    }
  );

  // 2. Server-to-Server PKCE + HMAC-SHA256 Token Exchange
  router.post(
    '/token',
    verifyDhubHmacRequest,
    (req: DhubRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const clientId = sanitizeLine(req.get('x-dhub-client-id'), 80);
      const ip = sanitizeLine(req.ip || req.socket.remoteAddress || '', 80);

      const body = (req.body ?? {}) as {
        grantType?: unknown;
        code?: unknown;
        codeVerifier?: unknown;
      };

      if (sanitizeLine(body.grantType, 40) !== 'authorization_code') {
        res.status(400).json({error: 'Unsupported grantType.'});
        return;
      }

      const rawCode = typeof body.code === 'string' ? body.code.trim() : '';
      const codeVerifier =
        typeof body.codeVerifier === 'string' ? body.codeVerifier.trim() : '';

      if (
        !rawCode ||
        !/^[A-Za-z0-9._~-]{43,128}$/.test(codeVerifier)
      ) {
        res.status(400).json({
          error: 'Valid authorization code and PKCE codeVerifier are required.',
        });
        return;
      }

      const codeHash = sha256Hex(rawCode);
      const codeRecord = findAuthCodeByHash(codeHash);

      if (
        !codeRecord ||
        codeRecord.clientId !== clientId ||
        codeRecord.usedAt !== null ||
        codeRecord.expiresAt <= nowIso
      ) {
        recordIntegrationAudit({
          eventType: 'dhub.token_denied',
          actorType: 'dhub_server',
          clientId,
          grantId: codeRecord?.grantId ?? null,
          outcome: 'DENIED',
          ipAddress: ip,
          details: {reason: 'invalid_or_used_code'},
        });
        res.status(400).json({
          error: 'Invalid, expired, or already used authorization code.',
        });
        return;
      }

      const computedChallenge = crypto
        .createHash('sha256')
        .update(codeVerifier)
        .digest('base64url');

      if (!timingSafeEqualStr(computedChallenge, codeRecord.codeChallenge)) {
        recordIntegrationAudit({
          eventType: 'dhub.token_denied',
          actorType: 'dhub_server',
          clientId,
          grantId: codeRecord.grantId,
          outcome: 'DENIED',
          ipAddress: ip,
          details: {reason: 'pkce_verifier_mismatch'},
        });
        res.status(401).json({error: 'PKCE codeVerifier verification failed.'});
        return;
      }

      if (!consumeAuthCodeAtomically(codeHash, nowIso)) {
        res.status(400).json({
          error: 'Authorization code was already consumed.',
        });
        return;
      }

      const ttlSeconds = getTokenTtlSeconds();
      const expMs = nowMs + ttlSeconds * 1000;
      const expiresAt = new Date(expMs).toISOString();
      const jti = `dhb_tok_${crypto.randomUUID()}`;

      const accessToken = signIntegrationToken({
        v: 1,
        jti,
        gid: codeRecord.grantId,
        cid: codeRecord.clientId,
        aid: codeRecord.adminId,
        email: codeRecord.adminEmail,
        name: codeRecord.adminFullName,
        scopes: codeRecord.scopes,
        iat: nowMs,
        exp: expMs,
      });

      storeIssuedToken({
        jti,
        tokenHash: sha256Hex(accessToken),
        grantId: codeRecord.grantId,
        clientId: codeRecord.clientId,
        adminId: codeRecord.adminId,
        adminEmail: codeRecord.adminEmail,
        adminFullName: codeRecord.adminFullName,
        scopes: codeRecord.scopes,
        expiresAt,
        revokedAt: null,
        revokedReason: null,
        createdAt: nowIso,
      });

      recordIntegrationAudit({
        eventType: 'dhub.token_issued',
        actorType: 'dhub_server',
        actorId: codeRecord.adminId,
        grantId: codeRecord.grantId,
        tokenId: jti,
        clientId: codeRecord.clientId,
        outcome: 'SUCCESS',
        ipAddress: ip,
        details: {scopes: codeRecord.scopes, expiresIn: ttlSeconds},
      });

      res.status(200).json({
        tokenType: 'Bearer',
        accessToken,
        tokenId: jti,
        grantId: codeRecord.grantId,
        expiresIn: ttlSeconds,
        expiresAt,
        scopes: codeRecord.scopes,
        storageMode: hasMigration011Tables()
          ? 'sqlite'
          : 'memory_pending_migration_011',
      });
    }
  );

  // 3. Token / Grant Revocation (Admin session OR signed DHub server request)
  router.post('/revoke', (req: DhubRequest, res: Response, next: NextFunction) => {
    const hasDhubSig = Boolean(req.get('x-dhub-signature'));
    if (hasDhubSig) {
      verifyDhubHmacRequest(req, res, () => {
        handleRevoke(req, res, 'dhub_server');
      });
      return;
    }

    requireAuth(req, res, () => {
      requireAdmin(req, res, () => {
        requireCsrf(req, res, () => {
          handleRevoke(req, res, 'admin');
        });
      });
    });
    void next;
  });

  function handleRevoke(
    req: DhubRequest,
    res: Response,
    actorType: 'admin' | 'dhub_server'
  ): void {
    res.setHeader('Cache-Control', 'no-store');
    const body = (req.body ?? {}) as {
      token?: unknown;
      tokenId?: unknown;
      grantId?: unknown;
      reason?: unknown;
    };

    const rawToken = typeof body.token === 'string' ? body.token.trim() : '';
    const tokenId = sanitizeLine(body.tokenId, 120);
    const grantId = sanitizeLine(body.grantId, 120);
    const reason =
      sanitizeLine(body.reason, 200) ||
      (actorType === 'admin' ? 'admin_revoked' : 'dhub_revoked');

    if (!rawToken && !tokenId && !grantId) {
      res.status(400).json({
        error: 'Provide token, tokenId, or grantId to revoke.',
      });
      return;
    }

    const revokedCount = revokeMatchingTokens({
      ...(rawToken ? {tokenHash: sha256Hex(rawToken)} : {}),
      ...(tokenId ? {tokenId} : {}),
      ...(grantId ? {grantId} : {}),
      reason,
    });

    recordIntegrationAudit({
      eventType: 'dhub.token_revoked',
      actorType,
      actorId: req.admin?.id ?? null,
      grantId: grantId || null,
      tokenId: tokenId || null,
      clientId: getConfiguredClientId(),
      outcome: 'SUCCESS',
      ipAddress: req.ip || req.socket.remoteAddress || '',
      details: {revokedCount, reason},
    });

    res.status(200).json({
      ok: true,
      revokedCount,
    });
  }

  // 4. Scoped Module Gateway Reusing Existing Nexora Admin Routers
  const modulesRouter = Router();
  modulesRouter.use(verifyDhubHmacRequest, verifyDhubBearerToken);

  modulesRouter.use(
    '/projects',
    requireModuleScope('projects'),
    createAdminProjectsRouter()
  );
  modulesRouter.use(
    '/quotations',
    requireModuleScope('quotations'),
    createAdminQuotationRouter()
  );
  modulesRouter.use(
    '/messages',
    requireModuleScope('messages'),
    createAdminMessagesRouter()
  );
  modulesRouter.use(
    '/revenue',
    requireModuleScope('revenue'),
    createAdminRevenueRouter()
  );
  modulesRouter.use(
    '/analytics',
    requireModuleScope('analytics'),
    createAdminAnalyticsRouter()
  );
  modulesRouter.use(
    '/reviews',
    requireModuleScope('reviews'),
    createAdminReviewsRouter()
  );
  modulesRouter.use(
    '/system',
    requireModuleScope('system'),
    createAdminSystemRouter()
  );

  // Overview, Enquiries, Clients, Notifications, Settings via existing AdminWorkspaceRouter
  const workspaceRouter = createAdminWorkspaceRouter();
  modulesRouter.use('/', (req: DhubRequest, res: Response, next: NextFunction) => {
    const mod = resolveWorkspaceModuleFromPath(req.path);
    if (!mod) {
      next();
      return;
    }
    requireModuleScope(mod)(req, res, () => {
      workspaceRouter(req, res, next);
    });
  });

  router.use('/modules', modulesRouter);
  return router;
}
