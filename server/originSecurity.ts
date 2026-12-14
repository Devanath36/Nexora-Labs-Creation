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

export function getConfiguredAllowedOrigins(): Set<string> {
  const allowed = new Set<string>();
  const rawList = stripQuotes(process.env.ALLOWED_ORIGINS);
  if (rawList) {
    for (const part of rawList.split(',')) {
      const normalized = normalizeOrigin(part);
      if (normalized) allowed.add(normalized);
    }
  }
  const appUrl = stripQuotes(process.env.APP_URL);
  if (appUrl && appUrl !== 'MY_APP_URL') {
    const normalized = normalizeOrigin(appUrl);
    if (normalized) allowed.add(normalized);
  }
  return allowed;
}

export function isAllowedRequestOrigin(
  req: Request,
  originHeader: string | undefined
): boolean {
  const normalizedOrigin = normalizeOrigin(originHeader);
  if (!normalizedOrigin) return false;

  const host = req.get('x-forwarded-host')?.split(',')[0].trim() || req.get('host');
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
  const host = req.get('x-forwarded-host')?.split(',')[0].trim() || req.get('host');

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
