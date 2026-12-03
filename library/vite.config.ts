import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveAppVersion } from '../scripts/app-version.mjs';
import { buildLibraryWorker } from '../scripts/build-library-worker.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const MIGRATIONS_DIR = path.resolve(__dirname, 'migrations');

/**
 * Local dev middleware that mounts the real Library Worker API on `/api/*`
 * backed by an in-memory `node:sqlite` database seeded with the official packs
 * and example presets. Not included in production builds.
 */
function localLibraryApiPlugin(): Plugin {
  return {
    name: 'ep2350-local-library-api',
    async configureServer(server) {
      const { DatabaseSync } = await import('node:sqlite');
      const cacheDir = path.resolve(ROOT_DIR, 'node_modules/.cache/ep2350-library-dev');
      const { workerPath } = await buildLibraryWorker(cacheDir);
      const workerMod = await import(`${pathToFileURL(workerPath).href}?t=${Date.now()}`);
      const workerDefault = workerMod.default as {
        fetch: (request: Request, env?: Record<string, unknown>) => Promise<Response>;
      };
      const handleLibraryRequest = workerMod.handleLibraryRequest as (
        request: Request,
        env?: Record<string, unknown>
      ) => Promise<Response>;

      const sqlite = new DatabaseSync(':memory:');
      sqlite.exec('PRAGMA foreign_keys = ON;');
      const migrationFiles = fs
        .readdirSync(MIGRATIONS_DIR)
        .filter((f) => f.endsWith('.sql'))
        .sort();
      for (const file of migrationFiles) {
        sqlite.exec(fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
      }

      const makeStatement = (query: string, boundValues: unknown[] = []) => ({
        bind(...values: unknown[]) {
          return makeStatement(query, values);
        },
        async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
          const stmt = sqlite.prepare(query);
          const row = stmt.get(...(boundValues as any[])) as Record<string, unknown> | undefined;
          if (!row) return null;
          if (colName) return (row[colName] ?? null) as T | null;
          return { ...row } as T;
        },
        async run() {
          const stmt = sqlite.prepare(query);
          const info = stmt.run(...(boundValues as any[]));
          return {
            results: [],
            success: true,
            meta: {
              changes: Number(info.changes ?? 0),
              last_row_id: Number(info.lastInsertRowid ?? 0)
            }
          };
        },
        async all<T = Record<string, unknown>>() {
          const stmt = sqlite.prepare(query);
          const rows = stmt.all(...(boundValues as any[])).map((r) => ({ ...(r as Record<string, unknown>) }));
          return {
            results: rows as T[],
            success: true,
            meta: { changes: 0 }
          };
        }
      });

      const db = {
        prepare: (query: string) => makeStatement(query),
        batch: async (statements: ReturnType<typeof makeStatement>[]) => {
          const out = [];
          for (const stmt of statements) out.push(await stmt.run());
          return out;
        }
      };

      const devEnv = {
        DB: db,
        FX_TOOL_URL: 'https://ep2350.fans',
        ALLOW_UNVERIFIED_UPLOADS: 'true',
        USE_HASH_SALT: 'local-dev-salt'
      };

      // The library only takes whole packs; wrap the example community presets in one-preset packs.
      const asPack = (name: string, preset: Record<string, unknown>) =>
        JSON.stringify({ name, presets: [preset] });

      // Seed official packs + example community packs for local browsing
      const seeds: Array<{ payload: Record<string, unknown>; uses: number }> = [
        {
          uses: 42,
          payload: {
            title: 'Dub Sound System Pack',
            description: 'Official 4-slot dub pack featuring tape echo, spring reverb, and sub-heavy filter sweeps.',
            authorName: 'teenage engineering',
            configJson: fs.readFileSync(path.join(ROOT_DIR, 'packs/ep-2350_preset_pack-dub/config.json'), 'utf8')
          }
        },
        {
          uses: 31,
          payload: {
            title: 'Broken Radio Pack',
            description: 'Official lo-fi radio static, ring modulation, and crushed megaphone vocal chains.',
            authorName: 'teenage engineering',
            configJson: fs.readFileSync(
              path.join(ROOT_DIR, 'packs/ep-2350_preset_pack-broken_radio/config.json'),
              'utf8'
            )
          }
        },
        {
          uses: 19,
          payload: {
            title: 'Mysterious Pack',
            description: 'Official dark pitch-shifted harmonies, eerie SSB frequency shifts, and cavernous reverb.',
            authorName: 'teenage engineering',
            configJson: fs.readFileSync(
              path.join(ROOT_DIR, 'packs/ep-2350_preset_pack-mysterious/config.json'),
              'utf8'
            )
          }
        },
        {
          uses: 27,
          payload: {
            title: 'Squeeze Tape Dub',
            description: 'Punchy vocal dub delay where squeezing the handle ramps echo feedback into self-oscillation.',
            authorName: 'xam_vz',
            configJson: asPack('SQUEEZE TAPE DUB', {
              pos: 0,
              name: 'SQUEEZE TAPE DUB',
              list: [
                { effect: 'HIGHPASS', cutoff: 0.25 },
                { effect: 'DELAY', time: 0.34, echo: 0.52, 'wet-level': 0.65, 'dry-level': 0.9 },
                { effect: 'REVERB', time: 0.45, 'spring-mix': 0.6, 'wet-level': 0.3 },
                { effect: 'SAMPLE' }
              ],
              handle: { row: 1, param: 'echo', depth: 0.42 },
              lfo: { row: 1, param: 'time', depth: 0.02, shape: 'sine', speed: 0.8 }
            })
          }
        },
        {
          uses: 15,
          payload: {
            title: 'Shake Megaphone Crunch',
            description: 'Band-limited megaphone distortion; shake the mic to push drive into heavy clipping.',
            authorName: 'radio_ops',
            configJson: asPack('SHAKE MEGAPHONE', {
              pos: 0,
              name: 'SHAKE MEGAPHONE',
              list: [
                { effect: 'HIGHPASS', cutoff: 0.42 },
                { effect: 'LOWPASS', cutoff: 0.68 },
                { effect: 'DIST', amount: 18, mix: 0.75 },
                { effect: 'SAMPLE' }
              ],
              shake: { row: 2, param: 'amount', depth: 15 }
            })
          }
        },
        {
          uses: 8,
          payload: {
            title: 'Alien Ring Vocoder',
            description: 'Sci-fi metallic ring modulation with LFO sweep and pitched harmony undertone.',
            authorName: 'synth_pilot',
            configJson: asPack('ALIEN RING', {
              pos: 0,
              name: 'ALIEN RING',
              list: [
                { effect: 'HARMONY', pitch: 0.75, 'dry-level': 0.5 },
                { effect: 'RING', frequency: 240, mix: 0.65 },
                { effect: 'REVERB', time: 0.7, 'wet-level': 0.45 },
                { effect: 'SAMPLE' }
              ],
              handle: { row: 1, param: 'frequency', depth: 600 },
              lfo: { row: 1, param: 'frequency', depth: 80, shape: 'sawtooth', speed: 2.4 }
            })
          }
        }
      ];

      for (const seed of seeds) {
        const res = await handleLibraryRequest(
          new Request('http://localhost/api/presets', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(seed.payload)
          }),
          devEnv
        );
        if (res.status === 201) {
          const created = (await res.json()) as { id: string };
          const isOfficial = seed.payload.authorName === 'teenage engineering' ? 1 : 0;
          sqlite
            .prepare('UPDATE presets SET use_count = ?, verified = ? WHERE id = ?')
            .run(seed.uses, isOfficial, created.id);
        }
      }

      const SEO_DEV_PATHS = new Set(['/robots.txt', '/sitemap.xml', '/llms.txt']);
      server.middlewares.use(async (req, res, next) => {
        const reqPath = (req.url || '').split('?')[0];
        const isApi = reqPath === '/api' || reqPath.startsWith('/api/');
        const isSeo = SEO_DEV_PATHS.has(reqPath);
        if (!isApi && !isSeo) {
          next();
          return;
        }
        try {
          const chunks: Buffer[] = [];
          if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
            for await (const chunk of req) {
              chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            }
          }
          const origin = `http://${req.headers.host || 'localhost:3001'}`;
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) {
            if (typeof v === 'string') headers.set(k, v);
          }
          const webReq = new Request(`${origin}${req.url}`, {
            method: req.method || 'GET',
            headers,
            body: chunks.length > 0 ? Buffer.concat(chunks) : undefined
          });
          const webRes = isSeo
            ? await workerDefault.fetch(webReq, devEnv)
            : await handleLibraryRequest(webReq, devEnv);
          res.statusCode = webRes.status;
          webRes.headers.forEach((value, key) => res.setHeader(key, value));
          const buf = Buffer.from(await webRes.arrayBuffer());
          res.end(buf);
        } catch (err) {
          next(err);
        }
      });
    }
  };
}

const appVersion = resolveAppVersion(ROOT_DIR);

export default defineConfig({
  root: __dirname,
  base: '/',
  plugins: [react(), localLibraryApiPlugin()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion)
  },
  css: {
    postcss: path.resolve(__dirname, 'postcss.config.js')
  },
  build: {
    outDir: path.resolve(__dirname, 'dist'),
    emptyOutDir: true
  },
  server: {
    port: 3001,
    strictPort: false
  }
});
