function normalizeApiBase(raw: string | undefined): string {
  if (!raw) return '';
  let trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  if (
    !trimmed ||
    trimmed.toLowerCase() === 'undefined' ||
    trimmed.toLowerCase() === 'null'
  ) {
    return '';
  }
  return trimmed.replace(/\/+$/, '');
}

const RAW_API_BASE = normalizeApiBase(
  import.meta.env.VITE_API_BASE_URL as string | undefined
);

export const API_BASE_URL = RAW_API_BASE;

/**
 * Resolves a backend API path.
 * - When VITE_API_BASE_URL is unset (same-origin Express or Vercel /api rewrite), returns relative `/api/...`.
 * - When VITE_API_BASE_URL is configured (split static frontend -> external Node backend), prefixes the origin
 *   while avoiding duplicate `/api/api/...` paths if the configured base already ends with `/api`.
 */
export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path) || path.startsWith('blob:') || path.startsWith('data:')) {
    return path;
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (!API_BASE_URL) {
    return normalizedPath;
  }
  if (
    API_BASE_URL.toLowerCase().endsWith('/api') &&
    (normalizedPath === '/api' || normalizedPath.startsWith('/api/'))
  ) {
    return `${API_BASE_URL}${normalizedPath.slice(4)}`;
  }
  return `${API_BASE_URL}${normalizedPath}`;
}
