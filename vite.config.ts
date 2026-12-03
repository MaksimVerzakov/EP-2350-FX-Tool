import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { resolveAppVersion } from './scripts/app-version.mjs';

const GEO_ASSET_PATHS = new Set(['/robots.txt', '/sitemap.xml', '/llms.txt', '/llms-full.txt', '/guide.html', '/guide']);
/** Extensionless URLs served from a generated file, as Cloudflare and GitHub Pages do in production. */
const GEO_ASSET_ALIASES: Record<string, string> = { '/guide': '/guide.html' };

/**
 * Serves SEO/GEO discovery files (robots.txt, sitemap.xml, llms.txt, llms-full.txt) in `vite dev`
 * via ssrLoadModule so vite.config.ts stays compatible with Vite's native config loader.
 * Production files are written to dist/ by scripts/build-worker.mjs during `npm run build`.
 */
function serveDevGeoPlugin(): Plugin {
  return {
    name: 'ep2350-dev-geo',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const reqPath = (req.url || '/').split('?')[0];
        if (!GEO_ASSET_PATHS.has(reqPath)) {
          next();
          return;
        }
        try {
          const { buildGeoAssets } = await server.ssrLoadModule('/src/seo/geoDocs.ts');
          const filePath = GEO_ASSET_ALIASES[reqPath] ?? reqPath;
          const asset = buildGeoAssets().find((a: { fileName: string }) => `/${a.fileName}` === filePath);
          if (!asset) {
            next();
            return;
          }
          res.statusCode = 200;
          res.setHeader('Content-Type', asset.contentType);
          res.end(asset.source);
        } catch (err) {
          next(err);
        }
      });
    }
  };
}

/**
 * Answers the MCP endpoint (/mcp) in `vite dev` the same way the Cloudflare Worker does in
 * production. The server module is loaded through Vite so its `?raw` imports resolve.
 */
function serveDevMcpPlugin(): Plugin {
  return {
    name: 'ep2350-dev-mcp',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const reqPath = (req.url || '/').split('?')[0].replace(/\/+$/, '');
        if (reqPath !== '/mcp') {
          next();
          return;
        }
        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) chunks.push(chunk as Buffer);
          const origin = `http://${req.headers.host || 'localhost:3000'}`;
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
          const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
          const request = new Request(`${origin}${req.url}`, {
            method: req.method,
            headers,
            body: hasBody ? Buffer.concat(chunks) : undefined
          });
          const { handleMcpRequest } = await server.ssrLoadModule('/src/mcp/mcpServer.ts');
          const response: Response = await handleMcpRequest(request, {
            appUrl: origin,
            ...(process.env.EP2350_LIBRARY_URL ? { libraryUrl: process.env.EP2350_LIBRARY_URL } : {})
          });
          res.statusCode = response.status;
          response.headers.forEach((value, key) => res.setHeader(key, value));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (err) {
          next(err);
        }
      });
    }
  };
}

/**
 * Serves the static legal pages (public/privacy/, public/terms/) at their folder URLs in `vite dev`,
 * as Cloudflare and GitHub Pages do in production, instead of falling back to the app.
 */
function serveDevLegalPagesPlugin(): Plugin {
  return {
    name: 'ep2350-dev-legal-pages',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const [reqPath, query] = (req.url || '/').split('?');
        const page = reqPath.match(/^\/(privacy|terms)\/?$/)?.[1];
        if (page) req.url = `/${page}/index.html${query ? `?${query}` : ''}`;
        next();
      });
    }
  };
}

const appVersion = resolveAppVersion(process.cwd());

export default defineConfig({
  base: './',
  plugins: [react(), serveDevMcpPlugin(), serveDevGeoPlugin(), serveDevLegalPagesPlugin()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion)
  },
  server: {
    port: 3000,
    open: true,
    watch: {
      // Ignore only this checkout's nested worktrees. A '**/.worktrees/**' glob would also match
      // every file when the dev server itself runs inside a worktree, which disables HMR there.
      ignored: [path.resolve(process.cwd(), '.worktrees') + '/**']
    }
  }
});
