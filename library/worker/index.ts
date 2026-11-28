import type { LibraryWorkerEnv } from './d1Types';
import { handleLibraryRequest } from './api';

/**
 * Cloudflare Worker entrypoint for the EP-2350 Presets Library.
 * Serves /api/* via D1 + shared hardware validator, and falls back to static SPA assets.
 */
export default {
  async fetch(request: Request, env: LibraryWorkerEnv = {}): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return handleLibraryRequest(request, env, {
        log: (entry) => console.log(JSON.stringify(entry))
      });
    }
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response('Not Found', { status: 404 });
  }
};

export { handleLibraryRequest };
