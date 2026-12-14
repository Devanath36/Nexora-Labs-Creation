const RAW_API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || '';

export const API_BASE_URL = RAW_API_BASE.replace(/\/+$/, '');

/**
 * Resolves a backend API path.
 * - When VITE_API_BASE_URL is unset (default full-stack Node / Netlify proxy), returns relative `/api/...`.
 * - When VITE_API_BASE_URL is configured (split static frontend -> external Node backend), prefixes the origin.
 */
export function apiUrl(path: string): string {
  if (!API_BASE_URL) return path;
  if (/^https?:\/\//i.test(path) || path.startsWith('blob:') || path.startsWith('data:')) {
    return path;
  }
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalized}`;
}
