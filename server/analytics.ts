import crypto from 'node:crypto';
import {Router, type Request, type Response} from 'express';
import type {AuthenticatedAdminRequest} from './auth.ts';
import {getDb} from './db.ts';

const COLLECT_WINDOW_MS = 5 * 60_000;
const MAX_COLLECT_HITS_PER_WINDOW = 120;
const collectIpHits = new Map<string, number[]>();

function sanitizeLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

function normalizeTrackedPath(raw: unknown): string {
  const cleaned = sanitizeLine(raw, 240);
  if (!cleaned) return '/';
  const withoutOrigin = cleaned.replace(/^https?:\/\/[^/]+/i, '');
  const pathOnly = (withoutOrigin.split('?')[0]?.split('#')[0] || '/').trim();
  if (!pathOnly.startsWith('/')) return `/${pathOnly}`;
  if (pathOnly.length > 1 && pathOnly.endsWith('/')) {
    return pathOnly.slice(0, -1);
  }
  return pathOnly || '/';
}

function isIgnoredTrackedPath(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  return (
    lower === '/studio-control' ||
    lower.startsWith('/studio-control/') ||
    lower === '/gmail' ||
    lower.startsWith('/gmail/') ||
    lower.startsWith('/api/')
  );
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const map: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        map[key] = decodeURIComponent(val);
      } catch {
        map[key] = val;
      }
    }
  }
  return map;
}

function extractHost(urlStr: string): string {
  if (!urlStr) return '';
  try {
    const u = new URL(urlStr);
    return u.hostname.toLowerCase().slice(0, 120);
  } catch {
    return '';
  }
}

function classifyTrafficSource(params: {
  referrerHost: string;
  currentHost: string;
  utmSource: string;
  utmMedium: string;
}): string {
  const utm = params.utmSource.toLowerCase();
  const medium = params.utmMedium.toLowerCase();
  const ref = params.referrerHost.toLowerCase();

  if (utm) {
    if (utm.includes('whatsapp')) return 'WhatsApp';
    if (utm.includes('google') && medium.includes('cpc')) return 'Paid Search';
    if (utm.includes('google') || utm.includes('bing')) return 'Organic Search';
    if (utm.includes('linkedin')) return 'LinkedIn';
    if (utm.includes('instagram') || utm.includes('facebook') || utm.includes('twitter') || utm.includes('x.com') || utm.includes('youtube')) {
      return 'Social Media';
    }
    if (medium === 'email') return 'Email Campaign';
    return `Campaign (${params.utmSource.slice(0, 28)})`;
  }

  if (!ref || (params.currentHost && ref === params.currentHost.toLowerCase())) {
    return 'Direct';
  }

  if (
    ref.includes('google.') ||
    ref.includes('bing.com') ||
    ref.includes('duckduckgo.com') ||
    ref.includes('search.yahoo.') ||
    ref.includes('ecosia.org')
  ) {
    return 'Organic Search';
  }

  if (ref.includes('whatsapp.com') || ref.includes('wa.me')) {
    return 'WhatsApp';
  }

  if (ref.includes('linkedin.com') || ref.includes('lnkd.in')) {
    return 'LinkedIn';
  }

  if (
    ref.includes('instagram.com') ||
    ref.includes('facebook.com') ||
    ref.includes('fb.com') ||
    ref.includes('t.co') ||
    ref.includes('twitter.com') ||
    ref.includes('x.com') ||
    ref.includes('youtube.com')
  ) {
    return 'Social Media';
  }

  return `Referral (${ref.slice(0, 40)})`;
}

function detectDeviceType(userAgent: string): 'Mobile' | 'Tablet' | 'Desktop' {
  const ua = userAgent.toLowerCase();
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) {
    return 'Tablet';
  }
  if (/mobile|iphone|ipod|android.*mobile|blackberry|iemobile|opera mini/i.test(ua)) {
    return 'Mobile';
  }
  return 'Desktop';
}

function isLikelyBot(userAgent: string): boolean {
  const ua = userAgent.toLowerCase();
  return /bot|crawler|spider|slurp|headlesschrome|lighthouse|pingdom|uptimerobot/i.test(
    ua
  );
}

function pruneCollectHits(now: number): void {
  for (const [ip, hits] of collectIpHits.entries()) {
    const active = hits.filter((ts) => now - ts < COLLECT_WINDOW_MS);
    if (active.length === 0) {
      collectIpHits.delete(ip);
    } else {
      collectIpHits.set(ip, active);
    }
  }
}

export function getGa4Configuration(): {
  configured: boolean;
  measurementId: string | null;
} {
  const raw =
    process.env.GA4_MEASUREMENT_ID?.trim() ||
    process.env.VITE_GA4_MEASUREMENT_ID?.trim() ||
    '';
  const valid = /^G-[A-Z0-9]{4,20}$/i.test(raw) ? raw.toUpperCase() : null;
  return {
    configured: Boolean(valid),
    measurementId: valid,
  };
}

export function createPublicAnalyticsRouter(): Router {
  const router = Router();

  router.post('/collect', (req: Request, res: Response) => {
    const now = Date.now();
    pruneCollectHits(now);
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const hits = collectIpHits.get(clientIp) ?? [];
    if (hits.length >= MAX_COLLECT_HITS_PER_WINDOW) {
      res.status(429).json({ok: false, error: 'Rate limit exceeded.'});
      return;
    }
    collectIpHits.set(clientIp, [...hits, now]);

    const ua = sanitizeLine(req.get('user-agent') || '', 300);
    if (isLikelyBot(ua)) {
      res.status(204).end();
      return;
    }

    const body = (req.body ?? {}) as {
      eventType?: unknown;
      path?: unknown;
      pageTitle?: unknown;
      referrer?: unknown;
      utmSource?: unknown;
      utmMedium?: unknown;
      sessionId?: unknown;
      durationMs?: unknown;
    };

    const eventType =
      sanitizeLine(body.eventType, 20).toLowerCase() === 'engagement'
        ? 'engagement'
        : 'pageview';
    const pathname = normalizeTrackedPath(body.path);

    if (isIgnoredTrackedPath(pathname)) {
      res.status(204).end();
      return;
    }

    const cookies = parseCookies(req);
    let visitorCookie = sanitizeLine(cookies.nlc_vid, 80);
    const hadCookie = Boolean(visitorCookie && /^[a-z0-9_-]{12,72}$/i.test(visitorCookie));
    if (!hadCookie) {
      visitorCookie = crypto.randomUUID();
      res.cookie('nlc_vid', visitorCookie, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 365 * 24 * 60 * 60 * 1000,
      });
    }

    const visitorHash = crypto
      .createHash('sha256')
      .update(`nlc_vid:${visitorCookie}`)
      .digest('hex')
      .slice(0, 32);

    const rawSessionId = sanitizeLine(body.sessionId, 80);
    const sessionId =
      rawSessionId && /^[a-z0-9_-]{8,72}$/i.test(rawSessionId)
        ? rawSessionId
        : `ses_${crypto.createHash('sha256').update(`${visitorHash}:${new Date(now).toISOString().slice(0, 13)}`).digest('hex').slice(0, 20)}`;

    const pageTitle = sanitizeLine(body.pageTitle, 180) || null;
    const referrerHost = extractHost(sanitizeLine(body.referrer, 400));
    const currentHost = sanitizeLine(req.get('host') || '', 120).split(':')[0] || '';
    const utmSource = sanitizeLine(body.utmSource, 60);
    const utmMedium = sanitizeLine(body.utmMedium, 60);
    const trafficSource = classifyTrafficSource({
      referrerHost,
      currentHost,
      utmSource,
      utmMedium,
    });
    const deviceType = detectDeviceType(ua);

    const parsedDuration = Number(body.durationMs);
    const durationMs =
      Number.isFinite(parsedDuration) && parsedDuration > 0
        ? Math.min(3_600_000, Math.round(parsedDuration))
        : 0;

    const db = getDb();
    let isReturning = 0;
    if (hadCookie) {
      const prior = db
        .prepare(
          `SELECT id FROM site_analytics_events
           WHERE visitor_hash = ? AND session_id != ?
           LIMIT 1`
        )
        .get(visitorHash, sessionId) as {id: string} | undefined;
      if (prior) {
        isReturning = 1;
      }
    }

    db.prepare(
      `INSERT INTO site_analytics_events (
         id, visitor_hash, session_id, event_type, path, page_title,
         referrer_host, traffic_source, utm_source, utm_medium,
         device_type, duration_ms, is_returning, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `evt_${crypto.randomUUID()}`,
      visitorHash,
      sessionId,
      eventType,
      pathname,
      pageTitle,
      referrerHost || null,
      trafficSource,
      utmSource || null,
      utmMedium || null,
      deviceType,
      durationMs,
      isReturning,
      new Date(now).toISOString()
    );

    res.setHeader('Cache-Control', 'no-store');
    res.status(202).json({ok: true});
  });

  return router;
}

function getIsoWeekKey(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function createAdminAnalyticsRouter(): Router {
  const router = Router();

  router.get('/', (req: AuthenticatedAdminRequest, res: Response) => {
    const db = getDb();
    const requestedDays = Number(req.query.days);
    const days = [7, 30, 90, 365].includes(requestedDays) ? requestedDays : 30;

    const now = new Date();
    const cutoffIso = new Date(
      now.getTime() - days * 24 * 60 * 60 * 1000
    ).toISOString();

    const summaryRow = db
      .prepare(
        `SELECT
           COUNT(DISTINCT session_id) AS totalVisitors,
           COUNT(DISTINCT visitor_hash) AS uniqueVisitors,
           COUNT(*) AS pageViews,
           COUNT(DISTINCT CASE WHEN is_returning = 1 THEN visitor_hash ELSE NULL END) AS returningVisitors
         FROM site_analytics_events
         WHERE event_type = 'pageview' AND created_at >= ?`
      )
      .get(cutoffIso) as {
      totalVisitors: number;
      uniqueVisitors: number;
      pageViews: number;
      returningVisitors: number;
    };

    // Also include all-time unique visitors who had >1 distinct session as returning if flagged in period
    const returningMultiSessionRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM (
           SELECT visitor_hash
           FROM site_analytics_events
           WHERE event_type = 'pageview' AND created_at >= ?
           GROUP BY visitor_hash
           HAVING COUNT(DISTINCT session_id) > 1 OR MAX(is_returning) = 1
         )`
      )
      .get(cutoffIso) as {cnt: number};

    const engagementRow = db
      .prepare(
        `SELECT AVG(session_duration) AS avgDurationMs
         FROM (
           SELECT session_id, SUM(duration_ms) AS session_duration
           FROM site_analytics_events
           WHERE created_at >= ? AND duration_ms > 0
           GROUP BY session_id
         )`
      )
      .get(cutoffIso) as {avgDurationMs: number | null};

    const enquiriesRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM enquiries WHERE submitted_at >= ?`
      )
      .get(cutoffIso) as {cnt: number};

    const totalAllTimeVisitorsRow = db
      .prepare(
        `SELECT
           COUNT(DISTINCT session_id) AS totalVisitors,
           COUNT(DISTINCT visitor_hash) AS uniqueVisitors,
           COUNT(*) AS pageViews
         FROM site_analytics_events
         WHERE event_type = 'pageview'`
      )
      .get() as {
      totalVisitors: number;
      uniqueVisitors: number;
      pageViews: number;
    };

    const totalVisitors = summaryRow?.totalVisitors || 0;
    const uniqueVisitors = summaryRow?.uniqueVisitors || 0;
    const pageViews = summaryRow?.pageViews || 0;
    const returningVisitors = returningMultiSessionRow?.cnt || 0;
    const avgEngagementSeconds = engagementRow?.avgDurationMs
      ? Math.round(engagementRow.avgDurationMs / 1000)
      : 0;
    const avgPagesPerVisit =
      totalVisitors > 0 ? Number((pageViews / totalVisitors).toFixed(2)) : 0;
    const periodEnquiries = enquiriesRow?.cnt || 0;
    const enquiryConversionRate =
      uniqueVisitors > 0
        ? Number(((periodEnquiries / uniqueVisitors) * 100).toFixed(2))
        : 0;

    // Daily trend (last 14 days within window)
    const dailyStart = new Date(now.getTime() - 13 * 24 * 60 * 60 * 1000);
    const dailyStartIso = `${dailyStart.toISOString().slice(0, 10)}T00:00:00.000Z`;
    const dailyRows = db
      .prepare(
        `SELECT
           SUBSTR(created_at, 1, 10) AS day,
           COUNT(DISTINCT session_id) AS visitors,
           COUNT(DISTINCT visitor_hash) AS uniqueVisitors,
           COUNT(*) AS pageViews
         FROM site_analytics_events
         WHERE event_type = 'pageview' AND created_at >= ?
         GROUP BY SUBSTR(created_at, 1, 10)
         ORDER BY day ASC`
      )
      .all(dailyStartIso) as Array<{
      day: string;
      visitors: number;
      uniqueVisitors: number;
      pageViews: number;
    }>;

    const dailyEnquiryRows = db
      .prepare(
        `SELECT SUBSTR(submitted_at, 1, 10) AS day, COUNT(*) AS cnt
         FROM enquiries
         WHERE submitted_at >= ?
         GROUP BY SUBSTR(submitted_at, 1, 10)`
      )
      .all(dailyStartIso) as Array<{day: string; cnt: number}>;

    const dailyMap = new Map(dailyRows.map((r) => [r.day, r]));
    const dailyEnqMap = new Map(dailyEnquiryRows.map((r) => [r.day, r.cnt]));
    const dailyTrends: Array<{
      key: string;
      label: string;
      visitors: number;
      uniqueVisitors: number;
      pageViews: number;
      enquiries: number;
    }> = [];

    for (let i = 13; i >= 0; i -= 1) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      const hit = dailyMap.get(key);
      dailyTrends.push({
        key,
        label: d.toLocaleDateString('en-IN', {day: '2-digit', month: 'short'}),
        visitors: hit?.visitors || 0,
        uniqueVisitors: hit?.uniqueVisitors || 0,
        pageViews: hit?.pageViews || 0,
        enquiries: dailyEnqMap.get(key) || 0,
      });
    }

    // Weekly trend (last 8 weeks)
    const weeklyStart = new Date(now.getTime() - 56 * 24 * 60 * 60 * 1000);
    const weeklyRaw = db
      .prepare(
        `SELECT SUBSTR(created_at, 1, 10) AS day, session_id, visitor_hash
         FROM site_analytics_events
         WHERE event_type = 'pageview' AND created_at >= ?`
      )
      .all(weeklyStart.toISOString()) as Array<{
      day: string;
      session_id: string;
      visitor_hash: string;
    }>;
    const weeklyEnqRaw = db
      .prepare(
        `SELECT SUBSTR(submitted_at, 1, 10) AS day
         FROM enquiries WHERE submitted_at >= ?`
      )
      .all(weeklyStart.toISOString()) as Array<{day: string}>;

    const weekBuckets = new Map<
      string,
      {sessions: Set<string>; visitors: Set<string>; pageViews: number; enquiries: number}
    >();
    for (let i = 7; i >= 0; i -= 1) {
      const d = new Date(now.getTime() - i * 7 * 24 * 60 * 60 * 1000);
      const wk = getIsoWeekKey(d.toISOString().slice(0, 10));
      if (!weekBuckets.has(wk)) {
        weekBuckets.set(wk, {
          sessions: new Set(),
          visitors: new Set(),
          pageViews: 0,
          enquiries: 0,
        });
      }
    }
    for (const row of weeklyRaw) {
      const wk = getIsoWeekKey(row.day);
      const bucket = weekBuckets.get(wk);
      if (bucket) {
        bucket.sessions.add(row.session_id);
        bucket.visitors.add(row.visitor_hash);
        bucket.pageViews += 1;
      }
    }
    for (const row of weeklyEnqRaw) {
      const wk = getIsoWeekKey(row.day);
      const bucket = weekBuckets.get(wk);
      if (bucket) bucket.enquiries += 1;
    }
    const weeklyTrends = Array.from(weekBuckets.entries()).map(([wk, b]) => ({
      key: wk,
      label: wk,
      visitors: b.sessions.size,
      uniqueVisitors: b.visitors.size,
      pageViews: b.pageViews,
      enquiries: b.enquiries,
    }));

    // Monthly trend (last 6 months)
    const monthBuckets = new Map<
      string,
      {label: string; visitors: number; uniqueVisitors: number; pageViews: number; enquiries: number}
    >();
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const mk = d.toISOString().slice(0, 7);
      monthBuckets.set(mk, {
        label: d.toLocaleDateString('en-IN', {month: 'short', year: '2-digit'}),
        visitors: 0,
        uniqueVisitors: 0,
        pageViews: 0,
        enquiries: 0,
      });
    }
    const monthlyStartKey = Array.from(monthBuckets.keys())[0] || now.toISOString().slice(0, 7);
    const monthlyRows = db
      .prepare(
        `SELECT
           SUBSTR(created_at, 1, 7) AS month,
           COUNT(DISTINCT session_id) AS visitors,
           COUNT(DISTINCT visitor_hash) AS uniqueVisitors,
           COUNT(*) AS pageViews
         FROM site_analytics_events
         WHERE event_type = 'pageview' AND SUBSTR(created_at, 1, 7) >= ?
         GROUP BY SUBSTR(created_at, 1, 7)`
      )
      .all(monthlyStartKey) as Array<{
      month: string;
      visitors: number;
      uniqueVisitors: number;
      pageViews: number;
    }>;
    const monthlyEnqRows = db
      .prepare(
        `SELECT SUBSTR(submitted_at, 1, 7) AS month, COUNT(*) AS cnt
         FROM enquiries
         WHERE SUBSTR(submitted_at, 1, 7) >= ?
         GROUP BY SUBSTR(submitted_at, 1, 7)`
      )
      .all(monthlyStartKey) as Array<{month: string; cnt: number}>;

    for (const r of monthlyRows) {
      const b = monthBuckets.get(r.month);
      if (b) {
        b.visitors = r.visitors;
        b.uniqueVisitors = r.uniqueVisitors;
        b.pageViews = r.pageViews;
      }
    }
    for (const r of monthlyEnqRows) {
      const b = monthBuckets.get(r.month);
      if (b) b.enquiries = r.cnt;
    }
    const monthlyTrends = Array.from(monthBuckets.entries()).map(([key, b]) => ({
      key,
      ...b,
    }));

    // Traffic Sources
    const sourceRows = db
      .prepare(
        `SELECT
           traffic_source AS source,
           COUNT(DISTINCT session_id) AS visitors,
           COUNT(DISTINCT visitor_hash) AS uniqueVisitors,
           COUNT(*) AS pageViews
         FROM site_analytics_events
         WHERE event_type = 'pageview' AND created_at >= ?
         GROUP BY traffic_source
         ORDER BY visitors DESC, pageViews DESC
         LIMIT 12`
      )
      .all(cutoffIso) as Array<{
      source: string;
      visitors: number;
      uniqueVisitors: number;
      pageViews: number;
    }>;

    const trafficSources = sourceRows.map((s) => ({
      ...s,
      sharePercent:
        totalVisitors > 0 ? Math.round((s.visitors / totalVisitors) * 100) : 0,
    }));

    // Most Visited Pages
    const topPagesRaw = db
      .prepare(
        `SELECT
           path,
           COUNT(*) AS pageViews,
           COUNT(DISTINCT visitor_hash) AS uniqueVisitors
         FROM site_analytics_events
         WHERE event_type = 'pageview' AND created_at >= ?
         GROUP BY path
         ORDER BY pageViews DESC, uniqueVisitors DESC
         LIMIT 15`
      )
      .all(cutoffIso) as Array<{
      path: string;
      pageViews: number;
      uniqueVisitors: number;
    }>;

    const pageDurationRows = db
      .prepare(
        `SELECT path, AVG(duration_ms) AS avgMs
         FROM site_analytics_events
         WHERE event_type = 'engagement' AND duration_ms > 0 AND created_at >= ?
         GROUP BY path`
      )
      .all(cutoffIso) as Array<{path: string; avgMs: number}>;
    const durationByPath = new Map(
      pageDurationRows.map((d) => [d.path, Math.round(d.avgMs / 1000)])
    );

    const topPages = topPagesRaw.map((p) => ({
      ...p,
      avgEngagementSeconds: durationByPath.get(p.path) || 0,
    }));

    // Device breakdown
    const deviceBreakdown = db
      .prepare(
        `SELECT
           COALESCE(device_type, 'Desktop') AS device,
           COUNT(DISTINCT session_id) AS visitors
         FROM site_analytics_events
         WHERE event_type = 'pageview' AND created_at >= ?
         GROUP BY COALESCE(device_type, 'Desktop')
         ORDER BY visitors DESC`
      )
      .all(cutoffIso) as Array<{device: string; visitors: number}>;

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      rangeDays: days,
      ga4: getGa4Configuration(),
      summary: {
        totalVisitors,
        uniqueVisitors,
        returningVisitors,
        pageViews,
        avgEngagementSeconds,
        avgPagesPerVisit,
        enquiriesInRange: periodEnquiries,
        enquiryConversionRate,
        allTimeTotalVisitors: totalAllTimeVisitorsRow?.totalVisitors || 0,
        allTimeUniqueVisitors: totalAllTimeVisitorsRow?.uniqueVisitors || 0,
        allTimePageViews: totalAllTimeVisitorsRow?.pageViews || 0,
      },
      trends: {
        daily: dailyTrends,
        weekly: weeklyTrends,
        monthly: monthlyTrends,
      },
      trafficSources,
      topPages,
      deviceBreakdown,
    });
  });

  return router;
}
