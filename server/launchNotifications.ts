import crypto from 'node:crypto';
import {Router, type Request, type Response} from 'express';
import {
  evaluateLaunchGateState,
  OFFICIAL_LAUNCH_CONFIG,
} from '../shared/launchConfig.ts';
import type {AuthenticatedAdminRequest} from './auth.ts';
import {getDb} from './db.ts';
import {sendLaunchLiveNotificationEmail} from './emailService.ts';
import {
  getAuthoritativeServerNowMs,
  setLaunchGateNoStoreHeaders,
} from './launchGate.ts';
import {isTrustedSameOrConfiguredOrigin} from './originSecurity.ts';

const SUBSCRIBE_RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_SUBSCRIBE_ATTEMPTS_PER_IP = 10;
const STALE_SENDING_LOCK_MS = 5 * 60 * 1000;
const MAX_DELIVERY_ATTEMPTS = 5;

const subscribeIpHits = new Map<string, number[]>();

let schedulerInterval: ReturnType<typeof setInterval> | null = null;
let exactLaunchTimeout: ReturnType<typeof setTimeout> | null = null;
let dispatchInProgress = false;

export type LaunchEmailSender = (params: {
  recipientEmail: string;
  websiteUrl?: string;
}) => Promise<{sent: boolean; messageId?: string; reason?: string}>;

export interface LaunchDispatchSummary {
  executed: boolean;
  reason?: string;
  claimed: number;
  sent: number;
  failed: number;
  counts: {
    total: number;
    pending: number;
    sending: number;
    sent: number;
    failed: number;
  };
}

export function normalizeSubscriberEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  if (/[\r\n]/.test(raw)) return '';
  return raw.trim().toLowerCase().slice(0, 160);
}

export function isValidSubscriberEmail(email: string): boolean {
  if (!email || email.length < 5 || email.length > 160) return false;
  if (/\s/.test(email) || email.includes('..')) return false;
  return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(
    email
  );
}

function pruneSubscribeRateLimiter(nowMs: number): void {
  for (const [ip, hits] of subscribeIpHits.entries()) {
    const active = hits.filter((ts) => nowMs - ts < SUBSCRIBE_RATE_WINDOW_MS);
    if (active.length === 0) {
      subscribeIpHits.delete(ip);
    } else {
      subscribeIpHits.set(ip, active);
    }
  }
}

function checkSubscribeRateLimit(req: Request, nowMs: number): boolean {
  pruneSubscribeRateLimiter(nowMs);
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const hits = subscribeIpHits.get(clientIp) ?? [];
  if (hits.length >= MAX_SUBSCRIBE_ATTEMPTS_PER_IP) {
    return false;
  }
  subscribeIpHits.set(clientIp, [...hits, nowMs]);
  return true;
}

function hashIpAddress(rawIp: string): string {
  return crypto.createHash('sha256').update(rawIp || 'unknown').digest('hex');
}

export function getLaunchSubscriberCounts(): {
  total: number;
  pending: number;
  sending: number;
  sent: number;
  failed: number;
} {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT status, COUNT(*) AS cnt
       FROM launch_subscribers
       GROUP BY status`
    )
    .all() as Array<{status: string; cnt: number}>;

  const counts = {
    total: 0,
    pending: 0,
    sending: 0,
    sent: 0,
    failed: 0,
  };

  for (const row of rows) {
    const n = Number(row.cnt || 0);
    counts.total += n;
    if (row.status === 'PENDING') counts.pending = n;
    else if (row.status === 'SENDING') counts.sending = n;
    else if (row.status === 'SENT') counts.sent = n;
    else if (row.status === 'FAILED') counts.failed = n;
  }

  return counts;
}

function resolveWebsiteLaunchUrl(): string | undefined {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, '');
  if (configured && /^https?:\/\//i.test(configured) && configured !== 'MY_APP_URL') {
    return configured;
  }
  return undefined;
}

/**
 * Atomically claims and dispatches due launch notification emails ONLY when the
 * authoritative server clock is at or past the official launch timestamp.
 */
export async function dispatchDueLaunchNotifications(options?: {
  nowMs?: number;
  websiteUrl?: string;
  emailSender?: LaunchEmailSender;
}): Promise<LaunchDispatchSummary> {
  const nowMs = options?.nowMs ?? getAuthoritativeServerNowMs();
  const gate = evaluateLaunchGateState(nowMs);

  if (!gate.isLive) {
    return {
      executed: false,
      reason: `Scheduled launch (${OFFICIAL_LAUNCH_CONFIG.targetTimestampDisplay}) has not arrived yet.`,
      claimed: 0,
      sent: 0,
      failed: 0,
      counts: getLaunchSubscriberCounts(),
    };
  }

  if (dispatchInProgress) {
    return {
      executed: false,
      reason: 'Launch notification dispatch is already running.',
      claimed: 0,
      sent: 0,
      failed: 0,
      counts: getLaunchSubscriberCounts(),
    };
  }

  dispatchInProgress = true;
  let claimed = 0;
  let sentCount = 0;
  let failedCount = 0;

  try {
    const db = getDb();
    const nowIso = new Date(nowMs).toISOString();
    const staleBeforeIso = new Date(nowMs - STALE_SENDING_LOCK_MS).toISOString();

    // Recover orphaned locks left by unexpected restarts mid-send
    db.prepare(
      `UPDATE launch_subscribers
       SET status = 'FAILED', last_error = COALESCE(last_error, 'Interrupted before completion; queued for retry.')
       WHERE status = 'SENDING' AND notified_at IS NULL AND (last_attempt_at IS NULL OR last_attempt_at <= ?)`
    ).run(staleBeforeIso);

    const candidates = db
      .prepare(
        `SELECT id, email
         FROM launch_subscribers
         WHERE status IN ('PENDING', 'FAILED')
           AND notified_at IS NULL
           AND attempt_count < ?
         ORDER BY subscribed_at ASC
         LIMIT 50`
      )
      .all(MAX_DELIVERY_ATTEMPTS) as Array<{id: string; email: string}>;

    const claimStmt = db.prepare(
      `UPDATE launch_subscribers
       SET status = 'SENDING', last_attempt_at = ?, attempt_count = attempt_count + 1
       WHERE id = ? AND status IN ('PENDING', 'FAILED') AND notified_at IS NULL`
    );
    const markSentStmt = db.prepare(
      `UPDATE launch_subscribers
       SET status = 'SENT', notified_at = ?, smtp_message_id = ?, last_error = NULL
       WHERE id = ?`
    );
    const markFailedStmt = db.prepare(
      `UPDATE launch_subscribers
       SET status = 'FAILED', last_error = ?
       WHERE id = ?`
    );

    const sender = options?.emailSender ?? sendLaunchLiveNotificationEmail;
    const websiteUrl = options?.websiteUrl ?? resolveWebsiteLaunchUrl();

    for (const candidate of candidates) {
      const claimInfo = claimStmt.run(nowIso, candidate.id);
      if (Number(claimInfo.changes ?? 0) === 0) {
        continue;
      }
      claimed += 1;

      const result = await sender({
        recipientEmail: candidate.email,
        websiteUrl,
      });

      if (result.sent) {
        sentCount += 1;
        markSentStmt.run(
          new Date().toISOString(),
          result.messageId || null,
          candidate.id
        );
      } else {
        failedCount += 1;
        markFailedStmt.run(
          (result.reason || 'SMTP delivery failed.').slice(0, 400),
          candidate.id
        );
      }
    }

    return {
      executed: true,
      claimed,
      sent: sentCount,
      failed: failedCount,
      counts: getLaunchSubscriberCounts(),
    };
  } finally {
    dispatchInProgress = false;
  }
}

export function startLaunchNotificationScheduler(): void {
  if (schedulerInterval) {
    return;
  }

  const checkAndTrigger = () => {
    const nowMs = getAuthoritativeServerNowMs();
    const remainingMs = OFFICIAL_LAUNCH_CONFIG.targetTimestampMs - nowMs;

    if (remainingMs <= 0) {
      if (exactLaunchTimeout) {
        clearTimeout(exactLaunchTimeout);
        exactLaunchTimeout = null;
      }
      const counts = getLaunchSubscriberCounts();
      if (counts.pending > 0 || counts.failed > 0) {
        void dispatchDueLaunchNotifications({nowMs});
      }
      return;
    }

    // Schedule exact millisecond wake-up once within the final 60 seconds
    if (remainingMs <= 60_000 && !exactLaunchTimeout) {
      exactLaunchTimeout = setTimeout(() => {
        exactLaunchTimeout = null;
        void dispatchDueLaunchNotifications();
      }, remainingMs + 50);
      exactLaunchTimeout.unref?.();
    }
  };

  checkAndTrigger();
  schedulerInterval = setInterval(checkAndTrigger, 60_000);
  schedulerInterval.unref?.();
}

export function createPublicLaunchNotificationsRouter(): Router {
  const router = Router();

  router.post('/subscribe', (req: Request, res: Response) => {
    setLaunchGateNoStoreHeaders(res);

    if (req.get('origin') && !isTrustedSameOrConfiguredOrigin(req)) {
      res.status(403).json({
        error: 'Cross-origin subscription request rejected.',
      });
      return;
    }

    const nowMs = getAuthoritativeServerNowMs();
    if (!checkSubscribeRateLimit(req, nowMs)) {
      res.status(429).json({
        error:
          'Too many subscription attempts from this network. Please wait a few minutes and try again.',
      });
      return;
    }

    const body = (req.body ?? {}) as {email?: unknown};
    const normalizedEmail = normalizeSubscriberEmail(body.email);

    if (!isValidSubscriberEmail(normalizedEmail)) {
      res.status(400).json({
        error: 'Please enter a valid email address.',
      });
      return;
    }

    const db = getDb();
    const existing = db
      .prepare('SELECT id FROM launch_subscribers WHERE email = ?')
      .get(normalizedEmail) as {id: string} | undefined;

    if (existing) {
      res.status(409).json({
        ok: false,
        alreadySubscribed: true,
        launchDateDisplay: OFFICIAL_LAUNCH_CONFIG.launchDateDisplay,
        launchTimeDisplay: `${OFFICIAL_LAUNCH_CONFIG.launchTimeDisplay} ${OFFICIAL_LAUNCH_CONFIG.timezoneAbbreviation}`,
        message:
          'This email address is already registered for our launch notification.',
      });
      return;
    }

    const nowIso = new Date(nowMs).toISOString();
    const ipHash = hashIpAddress(req.ip || req.socket.remoteAddress || '');
    const id = `lsub_${crypto.randomUUID()}`;

    try {
      db.prepare(
        `INSERT INTO launch_subscribers (
           id, email, launch_timestamp_utc, status, source, ip_hash, subscribed_at
         ) VALUES (?, ?, ?, 'PENDING', 'coming_soon_gate', ?, ?)`
      ).run(
        id,
        normalizedEmail,
        OFFICIAL_LAUNCH_CONFIG.targetIsoUtc,
        ipHash,
        nowIso
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/unique/i.test(msg)) {
        res.status(409).json({
          ok: false,
          alreadySubscribed: true,
          launchDateDisplay: OFFICIAL_LAUNCH_CONFIG.launchDateDisplay,
          launchTimeDisplay: `${OFFICIAL_LAUNCH_CONFIG.launchTimeDisplay} ${OFFICIAL_LAUNCH_CONFIG.timezoneAbbreviation}`,
          message:
            'This email address is already registered for our launch notification.',
        });
        return;
      }
      throw err;
    }

    // Do NOT dispatch launch email immediately on registration; stored as PENDING for 2027-01-06T02:30:00Z
    res.status(201).json({
      ok: true,
      subscribed: true,
      alreadySubscribed: false,
      launchDateDisplay: OFFICIAL_LAUNCH_CONFIG.launchDateDisplay,
      launchTimeDisplay: `${OFFICIAL_LAUNCH_CONFIG.launchTimeDisplay} ${OFFICIAL_LAUNCH_CONFIG.timezoneAbbreviation}`,
      message: `You're registered! We'll notify you on ${OFFICIAL_LAUNCH_CONFIG.launchDateDisplay} at ${OFFICIAL_LAUNCH_CONFIG.launchTimeDisplay} ${OFFICIAL_LAUNCH_CONFIG.timezoneAbbreviation} when ${OFFICIAL_LAUNCH_CONFIG.projectName} goes live.`,
    });
  });

  // Optional external cron trigger (e.g. Netlify Scheduled Function or GitHub Actions) protected by LAUNCH_CRON_SECRET
  router.post('/cron', async (req: Request, res: Response) => {
    setLaunchGateNoStoreHeaders(res);

    const configuredSecret = process.env.LAUNCH_CRON_SECRET?.trim() || '';
    if (!configuredSecret) {
      res.status(503).json({
        error: 'Scheduled cron secret is not configured on the server.',
      });
      return;
    }

    const authHeader = req.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const expectedBuf = Buffer.from(configuredSecret, 'utf8');
    const providedBuf = Buffer.from(token, 'utf8');

    if (
      !token ||
      expectedBuf.length !== providedBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, providedBuf)
    ) {
      res.status(401).json({error: 'Invalid or missing cron authorization token.'});
      return;
    }

    const summary = await dispatchDueLaunchNotifications();
    res.status(summary.executed ? 200 : 202).json(summary);
  });

  return router;
}

export function createAdminLaunchNotificationsRouter(): Router {
  const router = Router();

  router.get('/', (_req: AuthenticatedAdminRequest, res: Response) => {
    setLaunchGateNoStoreHeaders(res);
    const gate = evaluateLaunchGateState(getAuthoritativeServerNowMs());
    res.json({
      isLive: gate.isLive,
      launchTimestampUtc: gate.launchTimestampUtc,
      counts: getLaunchSubscriberCounts(),
    });
  });

  router.post('/dispatch', async (_req: AuthenticatedAdminRequest, res: Response) => {
    setLaunchGateNoStoreHeaders(res);
    const summary = await dispatchDueLaunchNotifications();
    if (!summary.executed && summary.reason?.includes('not arrived')) {
      res.status(409).json(summary);
      return;
    }
    res.json(summary);
  });

  return router;
}
