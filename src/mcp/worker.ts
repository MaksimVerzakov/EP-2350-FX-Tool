import { MCP_PATH, handleMcpRequest } from './mcpServer';
import { handleLibraryRequest } from '../library/api';
import type { LibraryWorkerEnv } from '../library/d1Types';
import { PACK_PATH, handlePackPage, handleSitemap } from './packPages';

/**
 * Cloudflare Worker: serves the built web app (dist/) as static assets, the MCP endpoint at /mcp,
 * and the community pack library API at /api/* (D1 binding DB), all on the same domain. Share links
 * point back at this domain unless EP2350_UI_URL is set.
 */

export interface WorkerEnv extends LibraryWorkerEnv {
  EP2350_UI_URL?: string;
}

const HTML_CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: https://www.google-analytics.com https://www.googletagmanager.com",
  "media-src 'self' blob: data:",
  "connect-src 'self' https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://challenges.cloudflare.com",
  'frame-src https://challenges.cloudflare.com',
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ');

function withSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), geolocation=(), payment=(), microphone=(self), serial=(self)');
  const contentType = (headers.get('Content-Type') || '').toLowerCase();
  if (contentType.includes('text/html') && !headers.has('Content-Security-Policy')) {
    headers.set('Content-Security-Policy', HTML_CONTENT_SECURITY_POLICY);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

async function routeRequest(request: Request, env: WorkerEnv): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  if (pathname === MCP_PATH) {
    const appUrl = (env.EP2350_UI_URL || url.origin).replace(/\/+$/, '');
    // One JSON line per MCP message; Workers Logs indexes the fields (see observability in wrangler.jsonc).
    return handleMcpRequest(request, { appUrl, log: (entry) => console.log(JSON.stringify(entry)) });
  }
  const isRead = request.method === 'GET' || request.method === 'HEAD';
  const packMatch = isRead ? PACK_PATH.exec(url.pathname) : null;
  if (packMatch) return handlePackPage(request, packMatch[1], env, env.FX_TOOL_URL || url.origin);
  if (isRead && pathname === '/sitemap.xml') return handleSitemap(request, env, env.FX_TOOL_URL || url.origin);
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    return handleLibraryRequest(request, env, { log: (entry) => console.log(JSON.stringify(entry)) });
  }
  if (env.ASSETS) return env.ASSETS.fetch(request);
  return new Response('Not Found', { status: 404 });
}

export default {
  async fetch(request: Request, env: WorkerEnv = {}): Promise<Response> {
    const response = await routeRequest(request, env);
    return withSecurityHeaders(response);
  }
};
