import {renderComingSoonHtml} from '../../shared/comingSoonHtml.ts';
import {
  evaluateLaunchGateState,
  isAdminPortalPath,
  isAllowedApiDuringPreLaunch,
  isProductionStaticAssetPath,
  normalizeGatePathname,
} from '../../shared/launchConfig.ts';

interface NetlifyEdgeContext {
  next: () => Promise<Response>;
}

const NO_STORE_HEADERS: Record<string, string> = {
  'cache-control': 'no-store, no-cache, must-revalidate, max-age=0',
  pragma: 'no-cache',
  expires: '0',
  'cdn-cache-control': 'no-store',
  'netlify-cdn-cache-control': 'no-store',
};

function withNoStoreHeaders(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [key, value] of Object.entries(NO_STORE_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

export default async function launchGateEdgeHandler(
  request: Request,
  context: NetlifyEdgeContext
): Promise<Response> {
  const url = new URL(request.url);
  const pathname = normalizeGatePathname(url.pathname || '/');
  const gate = evaluateLaunchGateState(Date.now());

  // Always serve live authoritative status JSON cleanly without caching
  if (pathname === '/api/launch-status' && request.method === 'GET') {
    return new Response(JSON.stringify(gate), {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        ...NO_STORE_HEADERS,
      },
    });
  }

  // Automatic activation: once edge UTC time >= 2027-01-06T02:30:00Z, unlock full site
  if (gate.isLive) {
    return context.next();
  }

  // Permit static compiled bundle assets and favicons required by Studio Control
  if (isProductionStaticAssetPath(pathname)) {
    return context.next();
  }

  // Gate public API endpoints while preserving admin, health, and launch-status routes
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    if (isAllowedApiDuringPreLaunch(pathname)) {
      return context.next();
    }
    return new Response(
      JSON.stringify({
        error:
          'Nexora Labs Creation is currently in Coming Soon mode until 06 January 2027 at 08:00 AM IST.',
        code: 'LAUNCH_GATE_ACTIVE',
        launchTimestampUtc: gate.launchTimestampUtc,
        serverNowIso: gate.serverNowIso,
      }),
      {
        status: 503,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          ...NO_STORE_HEADERS,
        },
      }
    );
  }

  // Preserve private Studio Control administrator portal routes without edge caching
  if (isAdminPortalPath(pathname)) {
    const upstream = await context.next();
    return withNoStoreHeaders(upstream);
  }

  // Redirect all non-root public URLs (/services, /about, /contact, etc.) to Coming Soon root
  if (pathname !== '/') {
    return new Response(null, {
      status: 302,
      headers: {
        location: new URL('/', url).toString(),
        ...NO_STORE_HEADERS,
      },
    });
  }

  // Render authoritative Coming Soon page on `/` with strict no-store headers
  return new Response(renderComingSoonHtml(gate), {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      ...NO_STORE_HEADERS,
    },
  });
}

export const config = {
  path: '/*',
};
