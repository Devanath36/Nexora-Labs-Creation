import type {Request} from 'express';

function stripQuotes(val: string | undefined): string {
  if (!val) return '';
  const trimmed = val.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function normalizeOrigin(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

const DEFAULT_PRODUCTION_ORIGINS = [
  'https://nexoracreation.vercel.app',
  'https://nexora-labs-creation.vercel.app',
];

export function getConfiguredAllowedOrigins(): Set<string> {
  const allowed = new Set<string>(DEFAULT_PRODUCTION_ORIGINS);
  const rawList = stripQuotes(process.env.ALLOWED_ORIGINS);
  if (rawList) {
    for (const part of rawList.split(',')) {
      const normalized = normalizeOrigin(part);
      if (normalized) allowed.add(normalized);
    }
  }
  const frontendUrl = stripQuotes(process.env.FRONTEND_URL);
  if (frontendUrl) {
    const normalized = normalizeOrigin(frontendUrl);
    if (normalized) allowed.add(normalized);
  }
  const appUrl = stripQuotes(process.env.APP_URL);
  if (appUrl && appUrl !== 'MY_APP_URL') {
    const normalized = normalizeOrigin(appUrl);
    if (normalized) allowed.add(normalized);
  }
  return allowed;
}

function getConfiguredAllowedHosts(): Set<string> {
  const hosts = new Set<string>();
  for (const origin of getConfiguredAllowedOrigins()) {
    try {
      hosts.add(new URL(origin).host.toLowerCase());
    } catch {
      // ignore malformed origin
    }
  }
  return hosts;
}

function isTrustedForwardedHost(candidate: string, directHost?: string): boolean {
  if (!candidate || /[\s/\\@?#]/.test(candidate)) return false;
  if (process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV)) {
    return true;
  }
  const lower = candidate.toLowerCase();
  if (directHost && lower === directHost.toLowerCase()) {
    return true;
  }
  return getConfiguredAllowedHosts().has(lower);
}

function resolveRequestHost(req: Request): string | undefined {
  const directHost = req.get('host')?.trim() || undefined;
  const xForwardedHost = req.get('x-forwarded-host')?.split(',')[0]?.trim();
  if (xForwardedHost && isTrustedForwardedHost(xForwardedHost, directHost)) {
    return xForwardedHost;
  }

  const forwarded = req.get('forwarded');
  if (forwarded) {
    const match = forwarded.match(/(?:^|[;,\s])host=(?:"([^"]+)"|([^;,\s]+))/i);
    const forwardedHost = (match?.[1] || match?.[2] || '').trim();
    if (forwardedHost && isTrustedForwardedHost(forwardedHost, directHost)) {
      return forwardedHost;
    }
  }

  return directHost;
}

export function isAllowedRequestOrigin(
  req: Request,
  originHeader: string | undefined
): boolean {
  const normalizedOrigin = normalizeOrigin(originHeader);
  if (!normalizedOrigin) return false;

  const host = resolveRequestHost(req);
  if (host) {
    try {
      if (new URL(normalizedOrigin).host.toLowerCase() === host.toLowerCase()) {
        return true;
      }
    } catch {
      return false;
    }
  }

  return getConfiguredAllowedOrigins().has(normalizedOrigin);
}

export function isTrustedSameOrConfiguredOrigin(req: Request): boolean {
  const origin = req.get('origin');
  const referer = req.get('referer');
  const host = resolveRequestHost(req);

  if (origin) {
    return isAllowedRequestOrigin(req, origin);
  }

  if (referer) {
    const refOrigin = normalizeOrigin(referer);
    if (!refOrigin) return false;
    if (host) {
      try {
        if (new URL(refOrigin).host.toLowerCase() === host.toLowerCase()) {
          return true;
        }
      } catch {
        return false;
      }
    }
    return getConfiguredAllowedOrigins().has(refOrigin);
  }

  return Boolean(host);
}

export function resolvePublicBaseUrl(req: Request): string {
  const configuredFrontend = stripQuotes(process.env.FRONTEND_URL);
  const normalizedFrontend = normalizeOrigin(configuredFrontend);
  if (normalizedFrontend) return normalizedFrontend;

  const requestOrigin = req.get('origin');
  if (requestOrigin && isAllowedRequestOrigin(req, requestOrigin)) {
    const normalizedOrigin = normalizeOrigin(requestOrigin);
    if (normalizedOrigin) return normalizedOrigin;
  }

  const configuredApp = stripQuotes(process.env.APP_URL);
  if (configuredApp && configuredApp !== 'MY_APP_URL') {
    const normalizedApp = normalizeOrigin(configuredApp);
    if (normalizedApp) return normalizedApp;
  }

  const rawProto = (
    req.get('x-forwarded-proto')?.split(',')[0]?.trim() ||
    req.protocol ||
    'http'
  ).toLowerCase();
  const proto = rawProto === 'https' ? 'https' : 'http';
  const host = resolveRequestHost(req) || 'localhost:3000';
  return `${proto}://${host}`;
}
