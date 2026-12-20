import type { Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { bundleTs } from './bundle-ts.mjs';
import { generateOfficialSeedSql } from './seed-library-sql.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const MIGRATIONS_DIR = path.resolve(ROOT_DIR, 'migrations');

/**
 * Local dev middleware that mounts the real community pack API (src/library/api.ts) on `/api/*`,
 * backed by an in-memory `node:sqlite` database seeded with the official packs and example packs.
 * Not included in production builds.
 */
export function localLibraryApiPlugin(): Plugin {
  return {
    name: 'ep2350-local-library-api',
    async configureServer(server) {
      const { DatabaseSync } = await import('node:sqlite');
      const cacheDir = path.resolve(ROOT_DIR, 'node_modules/.cache/ep2350-library-dev');
      const { outFile } = await bundleTs({ rootDir: ROOT_DIR, entry: 'src/library/api.ts', outFile: path.join(cacheDir, 'api.mjs'), platform: 'node' });
      const workerMod = await import(`${pathToFileURL(outFile).href}?t=${Date.now()}`);
      const handleLibraryRequest = workerMod.handleLibraryRequest as (
        request: Request,
        env?: Record<string, unknown>,
        options?: {
          devEmailSink?: (msg: { to: string; code: string }) => void;
        }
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
      // The official TE packs, seeded exactly as in production (`te-` ids)
      sqlite.exec(generateOfficialSeedSql());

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
        ALLOW_DEV_AUTH: 'true',
        USE_HASH_SALT: 'local-dev-salt'
      };
      const enableTestOtpEndpoint = process.env.EP2350_E2E_DEV_OTP === '1';
      const lastOtpByEmail = new Map<string, string>();
      const devOptions = {
        devEmailSink: (msg: { to: string; code: string }) => {
          if (enableTestOtpEndpoint) {
            lastOtpByEmail.set(msg.to.toLowerCase(), msg.code);
          }
          console.log(`\n[ep2350-dev-auth] One-time sign-in code for ${msg.to}: ${msg.code}\n`);
        }
      };

      // The library only takes whole packs; wrap the example community presets in one-preset packs.
      const asPack = (name: string, preset: Record<string, unknown>) =>
        JSON.stringify({ name, presets: [preset] });

      // Seed official packs + example community packs for local browsing
      const seeds: Array<{ payload: Record<string, unknown>; uses: number }> = [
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

      // Authenticate a dev seed user through the real OTP flow to insert example community packs
      let seedCode = '';
      await handleLibraryRequest(
        new Request('http://localhost/api/auth/request-code', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'seed@ep2350.local' })
        }),
        devEnv,
        {
          devEmailSink: (msg) => {
            seedCode = msg.code;
          }
        }
      );
      const seedVerify = await handleLibraryRequest(
        new Request('http://localhost/api/auth/verify-code', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'seed@ep2350.local', code: seedCode })
        }),
        devEnv
      );
      const seedCookie = (seedVerify.headers.get('set-cookie') || '').split(';')[0];

      for (const seed of seeds) {
        const res = await handleLibraryRequest(
          new Request('http://localhost/api/presets', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(seedCookie ? { Cookie: seedCookie } : {})
            },
            body: JSON.stringify(seed.payload)
          }),
          devEnv
        );
        if (res.status === 201) {
          const created = (await res.json()) as { id: string };
          sqlite.prepare('UPDATE presets SET use_count = ? WHERE id = ?').run(seed.uses, created.id);
        }
      }

      server.middlewares.use(async (req, res, next) => {
        const reqPath = (req.url || '').split('?')[0];
        if (enableTestOtpEndpoint && reqPath === '/__dev/last-otp' && req.method === 'GET') {
          const parsedUrl = new URL(req.url || '/', 'http://localhost');
          const email = (parsedUrl.searchParams.get('email') || '').trim().toLowerCase();
          const code = email ? lastOtpByEmail.get(email) : undefined;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          if (!code) {
            res.statusCode = 404;
            res.end(JSON.stringify({ error: 'No OTP recorded for email' }));
            return;
          }
          res.statusCode = 200;
          res.end(JSON.stringify({ email, code }));
          return;
        }
        const isApi = reqPath === '/api' || reqPath.startsWith('/api/');
        if (!isApi) {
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
          const webRes = await handleLibraryRequest(webReq, devEnv, devOptions);
          res.statusCode = webRes.status;
          const setCookies =
            typeof (webRes.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie === 'function'
              ? (webRes.headers as Headers & { getSetCookie: () => string[] }).getSetCookie()
              : [];
          webRes.headers.forEach((value, key) => {
            if (key.toLowerCase() !== 'set-cookie') res.setHeader(key, value);
          });
          if (setCookies.length > 0) {
            res.setHeader('Set-Cookie', setCookies);
          } else {
            const singleCookie = webRes.headers.get('set-cookie');
            if (singleCookie) res.setHeader('Set-Cookie', singleCookie);
          }
          const buf = Buffer.from(await webRes.arrayBuffer());
          res.end(buf);
        } catch (err) {
          next(err);
        }
      });
    }
  };
}
