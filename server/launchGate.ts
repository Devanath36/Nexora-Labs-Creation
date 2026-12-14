import type {NextFunction, Request, Response} from 'express';
import {renderComingSoonHtml} from '../shared/comingSoonHtml.ts';
import {
  evaluateLaunchGateState,
  isAdminPortalPath,
  isAllowedApiDuringPreLaunch,
  isDevAssetPath,
  isProductionStaticAssetPath,
  normalizeGatePathname,
  type LaunchGateState,
} from '../shared/launchConfig.ts';

/**
 * Authoritative server clock for launch-gate evaluation.
 * Never reads client headers or query strings.
 * Test override is strictly restricted to controlled server environment tests.
 */
export function getAuthoritativeServerNowMs(): number {
  if (
    process.env.ALLOW_LAUNCH_CLOCK_OVERRIDE === 'true' &&
    process.env.LAUNCH_GATE_TEST_NOW_ISO
  ) {
    const parsed = Date.parse(process.env.LAUNCH_GATE_TEST_NOW_ISO.trim());
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return Date.now();
}

export function getCurrentLaunchGateState(): LaunchGateState {
  return evaluateLaunchGateState(getAuthoritativeServerNowMs());
}

export function setLaunchGateNoStoreHeaders(res: Response): void {
  res.setHeader(
    'Cache-Control',
    'no-store, no-cache, must-revalidate, max-age=0'
  );
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Netlify-CDN-Cache-Control', 'no-store');
}

export function handleLaunchStatusGet(_req: Request, res: Response): void {
  setLaunchGateNoStoreHeaders(res);
  res.json(getCurrentLaunchGateState());
}

export function createLaunchGateMiddleware(options: {isProd: boolean}) {
  return function launchGateMiddleware(
    req: Request,
    res: Response,
    next: NextFunction
  ): void {
    const gate = getCurrentLaunchGateState();
    if (gate.isLive) {
      next();
      return;
    }

    const pathname = normalizeGatePathname(req.path || '/');

    // 1. Permit launch-status, health, SMTP verify, and admin-only API routes
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      if (isAllowedApiDuringPreLaunch(pathname)) {
        next();
        return;
      }
      setLaunchGateNoStoreHeaders(res);
      res.status(503).json({
        error:
          'Nexora Labs Creation is currently in Coming Soon mode until 06 January 2027 at 08:00 AM IST.',
        code: 'LAUNCH_GATE_ACTIVE',
        launchTimestampUtc: gate.launchTimestampUtc,
        serverNowIso: gate.serverNowIso,
      });
      return;
    }

    // 2. Permit static build assets (and Vite dev internals during development)
    const isAsset = options.isProd
      ? isProductionStaticAssetPath(pathname)
      : isDevAssetPath(pathname);
    if (isAsset) {
      next();
      return;
    }

    // 3. Preserve private Studio Control administrator portal routes
    if (isAdminPortalPath(pathname)) {
      setLaunchGateNoStoreHeaders(res);
      next();
      return;
    }

    // 4. Gate all public pages and direct internal URLs with zero caching
    setLaunchGateNoStoreHeaders(res);
    if (pathname !== '/') {
      res.redirect(302, '/');
      return;
    }

    res
      .status(200)
      .type('text/html; charset=utf-8')
      .send(renderComingSoonHtml(gate));
  };
}
