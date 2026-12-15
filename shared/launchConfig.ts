export interface LaunchConfig {
  readonly projectName: string;
  readonly launchDateDisplay: string;
  readonly launchDateNatural: string;
  readonly launchTimeDisplay: string;
  readonly launchTimeShort: string;
  readonly timezoneName: string;
  readonly timezoneAbbreviation: string;
  readonly ianaTimezone: string;
  readonly utcOffset: string;
  readonly launchType: string;
  readonly targetTimestampDisplay: string;
  readonly countdownStartIso: string;
  readonly countdownStartMs: number;
  readonly targetIsoUtc: string;
  readonly targetIso: string;
  readonly targetTimestampMs: number;
}

export interface LaunchCountdownSnapshot {
  readonly isLive: boolean;
  readonly totalRemainingMs: number;
  readonly days: number;
  readonly hours: number;
  readonly minutes: number;
  readonly seconds: number;
}

export interface LaunchProgressSnapshot {
  readonly startIsoUtc: string;
  readonly startTimestampMs: number;
  readonly totalWindowMs: number;
  readonly elapsedMs: number;
  readonly percentExact: number;
  readonly percentRounded: number;
  readonly displayPercent: string;
}

export interface LaunchGateState {
  readonly isLive: boolean;
  readonly projectName: string;
  readonly launchDateDisplay: string;
  readonly launchTimeDisplay: string;
  readonly timezone: string;
  readonly launchTimestampUtc: string;
  readonly countdownStartIso: string;
  readonly countdownStartMs: number;
  readonly targetTimestampMs: number;
  readonly serverNowMs: number;
  readonly serverNowIso: string;
  readonly remainingMs: number;
  readonly countdown: LaunchCountdownSnapshot;
  readonly progress: LaunchProgressSnapshot;
}

/**
 * Canonical launch window & target timestamp:
 * Window start: 01 December 2026 00:00:00Z
 * Target launch: 06 January 2027 at 08:00 AM IST (Asia/Kolkata, UTC+05:30) = 2027-01-06T02:30:00Z.
 */
const LAUNCH_COUNTDOWN_START_UTC_ISO = '2026-12-01T00:00:00Z';
const LAUNCH_COUNTDOWN_START_MS = Date.parse(LAUNCH_COUNTDOWN_START_UTC_ISO);
const LAUNCH_TARGET_UTC_ISO = '2027-01-06T02:30:00Z';
const LAUNCH_TARGET_IST_ISO = '2027-01-06T08:00:00+05:30';
const LAUNCH_TARGET_MS = Date.parse(LAUNCH_TARGET_UTC_ISO);

export const OFFICIAL_LAUNCH_CONFIG: LaunchConfig = {
  projectName: 'Nexora Labs Creation',
  launchDateDisplay: '06 January 2027',
  launchDateNatural: '6 January 2027',
  launchTimeDisplay: '08:00 AM',
  launchTimeShort: '8:00 AM',
  timezoneName: 'India Standard Time (IST)',
  timezoneAbbreviation: 'IST',
  ianaTimezone: 'Asia/Kolkata',
  utcOffset: '+05:30',
  launchType: 'Official Live Launch',
  targetTimestampDisplay: '2027-01-06 08:00:00 Asia/Kolkata',
  countdownStartIso: LAUNCH_COUNTDOWN_START_UTC_ISO,
  countdownStartMs: LAUNCH_COUNTDOWN_START_MS,
  targetIsoUtc: LAUNCH_TARGET_UTC_ISO,
  targetIso: LAUNCH_TARGET_IST_ISO,
  targetTimestampMs: LAUNCH_TARGET_MS,
} as const;

const MS_PER_SECOND = 1000;

export function calculateLaunchCountdown(
  nowMs: number = Date.now(),
  targetMs: number = OFFICIAL_LAUNCH_CONFIG.targetTimestampMs
): LaunchCountdownSnapshot {
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const safeTargetMs = Number.isFinite(targetMs) ? targetMs : LAUNCH_TARGET_MS;
  const remainingMs = Math.max(0, safeTargetMs - safeNowMs);

  if (remainingMs <= 0) {
    return {
      isLive: true,
      totalRemainingMs: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
    };
  }

  const totalRemainingSeconds = Math.ceil(remainingMs / MS_PER_SECOND);
  const days = Math.floor(totalRemainingSeconds / 86_400);
  const hours = Math.floor((totalRemainingSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalRemainingSeconds % 3_600) / 60);
  const seconds = totalRemainingSeconds % 60;

  return {
    isLive: false,
    totalRemainingMs: remainingMs,
    days,
    hours,
    minutes,
    seconds,
  };
}

export function calculateLaunchProgress(
  nowMs: number = Date.now(),
  startMs: number = OFFICIAL_LAUNCH_CONFIG.countdownStartMs,
  targetMs: number = OFFICIAL_LAUNCH_CONFIG.targetTimestampMs
): LaunchProgressSnapshot {
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const safeTargetMs = Number.isFinite(targetMs) ? targetMs : LAUNCH_TARGET_MS;
  const safeStartMs =
    Number.isFinite(startMs) && startMs < safeTargetMs
      ? startMs
      : LAUNCH_COUNTDOWN_START_MS;

  const totalWindowMs = Math.max(1, safeTargetMs - safeStartMs);
  const rawElapsed = safeNowMs - safeStartMs;
  const elapsedMs = Math.min(totalWindowMs, Math.max(0, rawElapsed));
  const percentExact = Math.min(
    100,
    Math.max(0, (elapsedMs / totalWindowMs) * 100)
  );
  const percentRounded = Math.round(percentExact);
  const displayPercent =
    percentExact >= 100
      ? '100%'
      : `${percentExact.toFixed(1)}%`;

  return {
    startIsoUtc: new Date(safeStartMs).toISOString(),
    startTimestampMs: safeStartMs,
    totalWindowMs,
    elapsedMs,
    percentExact,
    percentRounded,
    displayPercent,
  };
}

export function evaluateLaunchGateState(
  nowMs: number = Date.now(),
  targetMs: number = OFFICIAL_LAUNCH_CONFIG.targetTimestampMs
): LaunchGateState {
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const safeTargetMs = Number.isFinite(targetMs) ? targetMs : LAUNCH_TARGET_MS;
  const countdown = calculateLaunchCountdown(safeNowMs, safeTargetMs);
  const progress = calculateLaunchProgress(
    safeNowMs,
    OFFICIAL_LAUNCH_CONFIG.countdownStartMs,
    safeTargetMs
  );

  return {
    isLive: countdown.isLive,
    projectName: OFFICIAL_LAUNCH_CONFIG.projectName,
    launchDateDisplay: OFFICIAL_LAUNCH_CONFIG.launchDateDisplay,
    launchTimeDisplay: `${OFFICIAL_LAUNCH_CONFIG.launchTimeDisplay} ${OFFICIAL_LAUNCH_CONFIG.timezoneAbbreviation}`,
    timezone: OFFICIAL_LAUNCH_CONFIG.ianaTimezone,
    launchTimestampUtc: OFFICIAL_LAUNCH_CONFIG.targetIsoUtc,
    countdownStartIso: OFFICIAL_LAUNCH_CONFIG.countdownStartIso,
    countdownStartMs: OFFICIAL_LAUNCH_CONFIG.countdownStartMs,
    targetTimestampMs: safeTargetMs,
    serverNowMs: safeNowMs,
    serverNowIso: new Date(safeNowMs).toISOString(),
    remainingMs: countdown.totalRemainingMs,
    countdown,
    progress,
  };
}

export function padCountdownUnit(value: number): string {
  const clamped = Math.max(0, Math.floor(value));
  return String(clamped).padStart(2, '0');
}

export function formatLaunchScheduleInIst(
  timestampMs: number = OFFICIAL_LAUNCH_CONFIG.targetTimestampMs
): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: OFFICIAL_LAUNCH_CONFIG.ianaTimezone,
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(timestampMs));
}

export function normalizeGatePathname(rawPath: string): string {
  const withoutQuery = rawPath.split('?')[0]?.split('#')[0] || '/';
  const collapsed = withoutQuery.replace(/\/{2,}/g, '/');
  if (collapsed.length > 1 && collapsed.endsWith('/')) {
    return collapsed.slice(0, -1);
  }
  return collapsed || '/';
}

/**
 * Private owner/administrator SPA routes preserved before launch.
 * Unauthenticated visitors on these routes still hit Studio Control's strict login gate.
 */
export function isAdminPortalPath(rawPath: string): boolean {
  const pathname = normalizeGatePathname(rawPath).toLowerCase();
  return (
    pathname === '/studio-control' ||
    pathname === '/gmail' ||
    pathname.startsWith('/studio-control/recover/')
  );
}

/**
 * Static bundle assets & icons required to load Studio Control or browser icons.
 * Never includes HTML documents (`/index.html` stays gated).
 */
export function isProductionStaticAssetPath(rawPath: string): boolean {
  const pathname = normalizeGatePathname(rawPath);
  const lower = pathname.toLowerCase();
  if (lower === '/index.html') return false;
  if (
    lower.startsWith('/assets/') ||
    lower.startsWith('/src/assets/') ||
    lower === '/favicon.svg' ||
    lower === '/robots.txt'
  ) {
    return true;
  }
  return false;
}

export function isDevAssetPath(rawPath: string): boolean {
  const pathname = normalizeGatePathname(rawPath).toLowerCase();
  return (
    isProductionStaticAssetPath(pathname) ||
    pathname.startsWith('/@vite/') ||
    pathname.startsWith('/@fs/') ||
    pathname.startsWith('/@id/') ||
    pathname === '/@react-refresh' ||
    pathname.startsWith('/node_modules/') ||
    pathname.startsWith('/src/')
  );
}

/**
 * Backend API endpoints permitted before launch:
 * - Launch status check
 * - Health & SMTP readiness checks
 * - Private administrator authentication, workspace, and Gmail endpoints
 *   (all data endpoints independently enforce requireAuth + requireAdmin + requireCsrf)
 */
export function isAllowedApiDuringPreLaunch(rawPath: string): boolean {
  const pathname = normalizeGatePathname(rawPath).toLowerCase();
  return (
    pathname === '/api/launch-status' ||
    pathname === '/api/launch-notifications/subscribe' ||
    pathname === '/api/launch-notifications/unsubscribe' ||
    pathname === '/api/launch-notifications/cron' ||
    pathname === '/api/health' ||
    pathname === '/api/smtp/verify' ||
    pathname === '/api/admin' ||
    pathname.startsWith('/api/admin/') ||
    pathname === '/api/gmail' ||
    pathname.startsWith('/api/gmail/')
  );
}
