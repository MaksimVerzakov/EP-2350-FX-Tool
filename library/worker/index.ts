/**
 * library.ep2350.fans is retired: the community packs live in the EP-2350 FX Tool at ep2350.fans.
 * This Worker keeps the old addresses working and passes their search ranking on:
 *   - /?preset=<id>      → 301 https://ep2350.fans/packs/<id>   (each pack's own page)
 *   - /api/*             → 308 https://ep2350.fans/api/*         (same method and body, for old clients)
 *   - /robots.txt, /sitemap.xml, /llms.txt → 301 the FX Tool's files
 *   - anything else      → 301 https://ep2350.fans/
 */

export interface RedirectEnv {
  /** Where everything goes. Defaults to https://ep2350.fans. */
  FX_TOOL_URL?: string;
}

const ID = /^[a-zA-Z0-9_-]{1,64}$/;

export function redirectTarget(requestUrl: string, fxToolUrl = 'https://ep2350.fans'): { location: string; status: 301 | 308 } {
  const url = new URL(requestUrl);
  const base = fxToolUrl.replace(/\/+$/, '');
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  if (pathname === '/api' || pathname.startsWith('/api/')) {
    return { location: `${base}${url.pathname}${url.search}`, status: 308 };
  }
  if (pathname === '/robots.txt' || pathname === '/sitemap.xml' || pathname === '/llms.txt') {
    return { location: `${base}${pathname}`, status: 301 };
  }
  const preset = url.searchParams.get('preset');
  if (pathname === '/' && preset && ID.test(preset)) {
    return { location: `${base}/packs/${preset}`, status: 301 };
  }
  return { location: `${base}/`, status: 301 };
}

export default {
  async fetch(request: Request, env: RedirectEnv = {}): Promise<Response> {
    const { location, status } = redirectTarget(request.url, env.FX_TOOL_URL);
    return new Response(null, {
      status,
      headers: { Location: location, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=86400' }
    });
  }
};
