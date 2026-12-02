import type { LibraryWorkerEnv } from './d1Types';
import { handleLibraryRequest } from './api';
import {
  enrichLibraryHtmlResponse,
  handleLibraryLlmsTxt,
  handleLibraryRobotsTxt,
  handleLibrarySitemapXml,
  resolveFxToolBaseUrl,
  resolveLibraryBaseUrl
} from './seo';

/**
 * Cloudflare Worker entrypoint for the EP-2350 Presets Library.
 * Serves /api/* via D1 + shared hardware validator, dynamic SEO/GEO endpoints
 * (/robots.txt, /sitemap.xml, /llms.txt), and enriches / & /?preset=<id> HTML
 * with live pack metadata for search engines, social cards, and LLM crawlers.
 */
export default {
  async fetch(request: Request, env: LibraryWorkerEnv = {}): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return handleLibraryRequest(request, env, {
        log: (entry) => console.log(JSON.stringify(entry))
      });
    }

    const libraryBaseUrl = resolveLibraryBaseUrl(url, env);
    const fxToolBaseUrl = resolveFxToolBaseUrl(env);

    if (url.pathname === '/robots.txt' && (request.method === 'GET' || request.method === 'HEAD')) {
      return handleLibraryRobotsTxt(libraryBaseUrl);
    }
    if (url.pathname === '/sitemap.xml' && (request.method === 'GET' || request.method === 'HEAD')) {
      return handleLibrarySitemapXml(libraryBaseUrl, env.DB);
    }
    if (url.pathname === '/llms.txt' && (request.method === 'GET' || request.method === 'HEAD')) {
      return handleLibraryLlmsTxt(libraryBaseUrl, fxToolBaseUrl, env.DB);
    }

    if (env.ASSETS) {
      const assetRes = await env.ASSETS.fetch(request);
      if (
        (url.pathname === '/' || url.pathname === '/index.html') &&
        (request.method === 'GET' || request.method === 'HEAD')
      ) {
        return enrichLibraryHtmlResponse(assetRes, url, env);
      }
      return assetRes;
    }

    return new Response('Not Found', { status: 404 });
  }
};

export { handleLibraryRequest };
