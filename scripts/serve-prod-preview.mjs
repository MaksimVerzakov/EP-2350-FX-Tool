#!/usr/bin/env node
/**
 * Local production preview server that mirrors Cloudflare Workers Static Assets + `_worker.js`:
 *  - Serves built static assets from `dist/` with clean URLs (`/guide` -> `guide.html`, `/privacy/` -> `privacy/index.html`)
 *  - Applies header rules from `dist/_headers`
 *  - Routes `/mcp`, `/mcp/*`, `/api`, `/api/*`, `/packs/*`, and `/sitemap.xml` through the real built `dist/_worker.js`
 *  - Backs `env.DB` with an in-memory `node:sqlite` D1 adapter migrated from `migrations/` and seeded with official packs
 *
 * Run `npm run build` first, then `node --no-warnings scripts/serve-prod-preview.mjs`.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { generateOfficialSeedSql } from './seed-library-sql.mjs';

const __filename = fileURLToPath(import.meta.url);
const ROOT_DIR = path.resolve(path.dirname(__filename), '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const MIGRATIONS_DIR = path.join(ROOT_DIR, 'migrations');
const PORT = Number(process.env.PORT || 4173);

const WORKER_PATH = path.join(DIST_DIR, '_worker.js');
if (!fs.existsSync(WORKER_PATH) || !fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  console.error('dist/_worker.js or dist/index.html not found. Run `npm run build` first.');
  process.exit(1);
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

const HIDDEN_ASSET_NAMES = new Set(['_worker.js', '_headers', '.assetsignore']);

function parseCloudflareHeadersFile(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const rules = [];
  let current = null;
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (!/^\s/.test(rawLine)) {
      current = { pattern: trimmed, headers: [] };
      rules.push(current);
    } else if (current) {
      const idx = trimmed.indexOf(':');
      if (idx > 0) {
        current.headers.push([trimmed.slice(0, idx).trim(), trimmed.slice(idx + 1).trim()]);
      }
    }
  }
  return rules;
}

function matchesHeaderPattern(pattern, pathname) {
  if (pattern === '/*') return true;
  if (pattern.endsWith('/*')) return pathname.startsWith(pattern.slice(0, -1));
  return pathname === pattern;
}

function isRunWorkerFirst(pathname) {
  return (
    pathname === '/mcp' ||
    pathname.startsWith('/mcp/') ||
    pathname === '/api' ||
    pathname.startsWith('/api/') ||
    pathname.startsWith('/packs/') ||
    pathname === '/sitemap.xml'
  );
}

function resolveStaticAssetFile(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const normalized = path.posix.normalize(decoded);
  if (normalized.includes('..')) return null;

  const rel = normalized.replace(/^\/+/, '');
  const candidates = [];
  if (!rel) {
    candidates.push('index.html');
  } else {
    candidates.push(rel);
    if (rel.endsWith('/')) {
      candidates.push(`${rel}index.html`);
    } else {
      candidates.push(`${rel}.html`, `${rel}/index.html`);
    }
  }

  for (const candidate of candidates) {
    const baseName = path.posix.basename(candidate);
    if (HIDDEN_ASSET_NAMES.has(baseName)) continue;
    const abs = path.resolve(DIST_DIR, candidate);
    if (!abs.startsWith(DIST_DIR + path.sep) && abs !== DIST_DIR) continue;
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      return abs;
    }
  }
  return null;
}

function createSqliteD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  const migrationFiles = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const file of migrationFiles) {
    sqlite.exec(fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  }
  sqlite.exec(generateOfficialSeedSql());

  const makeStatement = (query, boundValues = []) => ({
    bind(...values) {
      return makeStatement(query, values);
    },
    async first(colName) {
      const row = sqlite.prepare(query).get(...boundValues);
      if (!row) return null;
      if (colName) return row[colName] ?? null;
      return { ...row };
    },
    async run() {
      const info = sqlite.prepare(query).run(...boundValues);
      return {
        results: [],
        success: true,
        meta: {
          changes: Number(info.changes ?? 0),
          last_row_id: Number(info.lastInsertRowid ?? 0)
        }
      };
    },
    async all() {
      const rows = sqlite.prepare(query).all(...boundValues).map((r) => ({ ...r }));
      return { results: rows, success: true, meta: { changes: 0 } };
    }
  });

  return {
    prepare: (query) => makeStatement(query),
    batch: async (stmts) => {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    }
  };
}

const headerRules = parseCloudflareHeadersFile(path.join(DIST_DIR, '_headers'));
const worker = (await import(pathToFileURL(WORKER_PATH).href)).default;
const db = createSqliteD1();

const enableTestOtpEndpoint = process.env.EP2350_E2E_DEV_OTP === '1';
const lastOtpByEmail = new Map();
if (enableTestOtpEndpoint) {
  const origLog = console.log;
  console.log = (...args) => {
    if (typeof args[0] === 'string' && args[0].includes('"auth_dev_otp"')) {
      try {
        const parsed = JSON.parse(args[0]);
        if (parsed.email && parsed.code) {
          lastOtpByEmail.set(String(parsed.email).toLowerCase(), String(parsed.code));
        }
      } catch {
        // ignore
      }
    }
    origLog(...args);
  };
}

function serveStaticAssetResponse(pathname) {
  const filePath = resolveStaticAssetFile(pathname);
  if (!filePath) return new Response('Not Found', { status: 404 });
  const ext = path.extname(filePath).toLowerCase();
  const headers = new Headers({
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream'
  });
  for (const rule of headerRules) {
    if (matchesHeaderPattern(rule.pattern, pathname)) {
      for (const [k, v] of rule.headers) headers.set(k, v);
    }
  }
  return new Response(fs.readFileSync(filePath), { status: 200, headers });
}

const assetsBinding = {
  fetch: async (request) => {
    const pathname = new URL(request.url).pathname;
    return serveStaticAssetResponse(pathname);
  }
};

const env = {
  DB: db,
  ASSETS: assetsBinding,
  FX_TOOL_URL: `http://localhost:${PORT}`,
  ALLOW_DEV_AUTH: 'true',
  ALLOW_UNVERIFIED_UPLOADS: 'true',
  USE_HASH_SALT: 'prod-preview-salt'
};

const server = http.createServer(async (req, res) => {
  try {
    const host = req.headers.host || `localhost:${PORT}`;
    const url = new URL(req.url || '/', `http://${host}`);

    if (enableTestOtpEndpoint && url.pathname === '/__dev/last-otp' && req.method === 'GET') {
      const email = (url.searchParams.get('email') || '').trim().toLowerCase();
      const code = email ? lastOtpByEmail.get(email) : undefined;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.statusCode = code ? 200 : 404;
      res.end(JSON.stringify(code ? { email, code } : { error: 'No OTP recorded for email' }));
      return;
    }

    let webRes;
    if (isRunWorkerFirst(url.pathname)) {
      const chunks = [];
      if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
        for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') headers.set(k, v);
      }
      const webReq = new Request(url.href, {
        method: req.method || 'GET',
        headers,
        body: chunks.length > 0 ? Buffer.concat(chunks) : undefined
      });
      webRes = await worker.fetch(webReq, env);
    } else {
      webRes = serveStaticAssetResponse(url.pathname);
    }

    res.statusCode = webRes.status;
    const setCookies =
      typeof webRes.headers.getSetCookie === 'function' ? webRes.headers.getSetCookie() : [];
    webRes.headers.forEach((value, key) => {
      if (key.toLowerCase() !== 'set-cookie') res.setHeader(key, value);
    });
    if (setCookies.length > 0) {
      res.setHeader('Set-Cookie', setCookies);
    } else {
      const single = webRes.headers.get('set-cookie');
      if (single) res.setHeader('Set-Cookie', single);
    }
    res.end(Buffer.from(await webRes.arrayBuffer()));
  } catch (err) {
    res.statusCode = 500;
    res.end(err instanceof Error ? err.message : String(err));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`EP-2350 production preview ready at http://localhost:${PORT}`);
});
