#!/usr/bin/env node
/**
 * Non-destructive live/preview deployment smoke check for EP-2350 FX Tool.
 *
 * Verifies that a deployed Cloudflare Worker (or preview URL) actually has:
 *  - Required secrets configured (AUTH_SECRET, RESEND_API_KEY, TURNSTILE_SECRET_KEY)
 *  - D1 auth migrations (0002_auth.sql: users, sessions, auth_otps) applied
 *  - Security headers (CSP, X-Frame-Options, nosniff, no-store, no ACAO:* on auth)
 *  - Core API, SEO/static, and MCP routes healthy
 *
 * Usage:
 *   npm run smoke:live -- https://ep2350.fans
 *   LIVE_URL=https://preview.ep-2350-fx-tool.workers.dev npm run smoke:live
 *   npm run smoke:live -- --allow-no-turnstile http://localhost:8787
 */
import { pathToFileURL } from 'node:url';

const DEFAULT_BASE_URL = 'https://ep2350.fans';

/**
 * Run all read-only / non-destructive smoke checks against `baseUrl`.
 * Accepts a custom `fetchImpl` so tests can invoke it directly against the bundled Worker.
 */
export async function runLiveSmoke({
  baseUrl = DEFAULT_BASE_URL,
  fetchImpl = fetch,
  expectAuthConfigured = true,
  expectTurnstile = true,
  expectSecurityHeaders = true
} = {}) {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const origin = new URL(normalizedBase).origin;
  const results = [];

  const check = async (name, fn) => {
    try {
      const detail = await fn();
      results.push({ name, ok: true, detail: detail || '' });
    } catch (err) {
      results.push({
        name,
        ok: false,
        error: err instanceof Error ? err.message : String(err)
      });
    }
  };

  const assertCond = (cond, msg) => {
    if (!cond) throw new Error(msg);
  };

  // 1. Homepage HTML + security headers
  await check('GET / (app shell & security headers)', async () => {
    const res = await fetchImpl(`${normalizedBase}/`, { redirect: 'follow' });
    assertCond(res.status === 200, `Expected 200, got ${res.status}`);
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    assertCond(ct.includes('text/html'), `Expected text/html, got ${ct || '(missing)'}`);
    if (expectSecurityHeaders) {
      assertCond(res.headers.get('x-content-type-options') === 'nosniff', 'Missing X-Content-Type-Options: nosniff');
      assertCond(res.headers.get('x-frame-options') === 'DENY', 'Missing X-Frame-Options: DENY');
      const csp = res.headers.get('content-security-policy') || '';
      assertCond(csp.includes("frame-ancestors 'none'"), "Missing Content-Security-Policy frame-ancestors 'none'");
    }
    return 'HTML + headers ok';
  });

  // 2. API health
  await check('GET /api/health', async () => {
    const res = await fetchImpl(`${normalizedBase}/api/health`);
    assertCond(res.status === 200, `Expected 200, got ${res.status}`);
    const body = await res.json();
    assertCond(body?.ok === true, `Expected { ok: true }, got ${JSON.stringify(body)}`);
    if (expectSecurityHeaders) {
      assertCond(res.headers.get('x-content-type-options') === 'nosniff', 'Missing X-Content-Type-Options: nosniff');
    }
    return body.service || 'ok';
  });

  // 3. API config (proves AUTH_SECRET, RESEND_API_KEY, and Turnstile config)
  await check('GET /api/config (secrets & auth config)', async () => {
    const res = await fetchImpl(`${normalizedBase}/api/config`);
    assertCond(res.status === 200, `Expected 200, got ${res.status}`);
    const body = await res.json();
    assertCond(body?.requiresAuth === true, `Expected requiresAuth=true, got ${JSON.stringify(body?.requiresAuth)}`);
    assertCond(
      body?.requiresTurnstileForSubmit === false,
      `Expected requiresTurnstileForSubmit=false, got ${JSON.stringify(body?.requiresTurnstileForSubmit)}`
    );
    if (expectAuthConfigured) {
      assertCond(
        body?.authConfigured === true,
        'authConfigured is false — set Worker secrets AUTH_SECRET and RESEND_API_KEY'
      );
    }
    if (expectTurnstile) {
      assertCond(
        body?.requiresTurnstile === true,
        'requiresTurnstile is false — set Worker secret TURNSTILE_SECRET_KEY'
      );
      assertCond(
        typeof body?.turnstileSiteKey === 'string' && body.turnstileSiteKey.length > 0,
        'turnstileSiteKey is missing in wrangler vars'
      );
    }
    return `authConfigured=${body.authConfigured}, turnstile=${body.requiresTurnstile}`;
  });

  // 4. D1 sessions/users schema probe (read-only: dummy cookie triggers JOIN on sessions & users)
  await check('GET /api/auth/me (D1 sessions/users migration probe)', async () => {
    const res = await fetchImpl(`${normalizedBase}/api/auth/me`, {
      headers: { Cookie: 'ep2350_session=smoke-schema-probe-token-00000000' }
    });
    assertCond(
      res.status === 200,
      `Expected 200, got ${res.status} (500 usually means D1 migration 0002_auth.sql was not applied)`
    );
    assertCond(
      (res.headers.get('cache-control') || '').includes('no-store'),
      'Expected Cache-Control: no-store on /api/auth/me'
    );
    const body = await res.json();
    assertCond(
      body?.authenticated === false && body?.user === null,
      `Expected signed-out response, got ${JSON.stringify(body)}`
    );
    return 'sessions/users tables reachable';
  });

  // 5. D1 auth_otps schema probe + AUTH_SECRET enforcement (read-only: unknown email returns 401 with zero writes)
  await check('POST /api/auth/verify-code (D1 auth_otps migration & secret probe)', async () => {
    const res = await fetchImpl(`${normalizedBase}/api/auth/verify-code`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: origin
      },
      body: JSON.stringify({ email: 'smoke-probe@example.invalid', code: '000000' })
    });
    assertCond(
      res.status !== 503,
      'Got 503 — AUTH_SECRET is not configured on the Worker'
    );
    assertCond(
      res.status === 401,
      `Expected 401 for unknown probe code, got ${res.status} (500 usually means D1 migration 0002_auth.sql was not applied)`
    );
    assertCond(
      res.headers.get('access-control-allow-origin') === null,
      'Auth endpoint must not emit Access-Control-Allow-Origin: *'
    );
    return 'auth_otps table reachable, 401 ok';
  });

  // 6. Authenticated submit guard (unauthenticated POST /api/presets -> 401, no ACAO:*)
  await check('POST /api/presets (unauthenticated 401 & no ACAO:*)', async () => {
    const res = await fetchImpl(`${normalizedBase}/api/presets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: origin
      },
      body: JSON.stringify({})
    });
    assertCond(res.status !== 503, 'Got 503 — AUTH_SECRET is not configured on the Worker');
    assertCond(res.status === 401, `Expected 401 for unauthenticated submit, got ${res.status}`);
    assertCond(
      res.headers.get('access-control-allow-origin') === null,
      'Authenticated POST /api/presets must not emit Access-Control-Allow-Origin: *'
    );
    assertCond(
      (res.headers.get('cache-control') || '').includes('no-store'),
      'Expected Cache-Control: no-store on POST /api/presets'
    );
    return '401 + headers ok';
  });

  // 7. Content-Type & CSRF Origin guards (read-only)
  await check('POST /api/auth/request-code (415 Content-Type & 403 CSRF guards)', async () => {
    const ctRes = await fetchImpl(`${normalizedBase}/api/auth/request-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain', Origin: origin },
      body: 'not-json'
    });
    assertCond(ctRes.status === 415, `Expected 415 for text/plain, got ${ctRes.status}`);

    const csrfRes = await fetchImpl(`${normalizedBase}/api/auth/logout`, {
      method: 'POST',
      headers: { Origin: 'https://evil.example' }
    });
    assertCond(csrfRes.status === 403, `Expected 403 for cross-origin Origin, got ${csrfRes.status}`);
    return '415 & 403 ok';
  });

  // 8. Community presets list
  await check('GET /api/presets', async () => {
    const res = await fetchImpl(`${normalizedBase}/api/presets?limit=5`);
    assertCond(res.status === 200, `Expected 200, got ${res.status}`);
    const body = await res.json();
    assertCond(Array.isArray(body?.items), 'Expected items array');
    assertCond(typeof body?.total === 'number', 'Expected numeric total');
    return `${body.total} total packs`;
  });

  // 9. SEO & static discovery endpoints
  await check('GET /guide, /robots.txt, /sitemap.xml', async () => {
    const [guide, robots, sitemap] = await Promise.all([
      fetchImpl(`${normalizedBase}/guide`, { redirect: 'follow' }),
      fetchImpl(`${normalizedBase}/robots.txt`),
      fetchImpl(`${normalizedBase}/sitemap.xml`)
    ]);
    assertCond(guide.status === 200, `GET /guide returned ${guide.status}`);
    assertCond(robots.status === 200, `GET /robots.txt returned ${robots.status}`);
    assertCond(sitemap.status === 200, `GET /sitemap.xml returned ${sitemap.status}`);
    const sitemapText = await sitemap.text();
    assertCond(sitemapText.includes('<urlset'), 'sitemap.xml missing <urlset');
    return 'guide, robots.txt, sitemap.xml ok';
  });

  // 10. MCP JSON-RPC initialize
  await check('POST /mcp (initialize)', async () => {
    const res = await fetchImpl(`${normalizedBase}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'ep2350-live-smoke', version: '1.0.0' }
        }
      })
    });
    assertCond(res.status === 200, `Expected 200, got ${res.status}`);
    const body = await res.json();
    assertCond(Boolean(body?.result?.protocolVersion), `Missing protocolVersion in ${JSON.stringify(body)}`);
    assertCond(Boolean(body?.result?.capabilities?.tools), 'Missing capabilities.tools');
    return `protocol ${body.result.protocolVersion}`;
  });

  const failed = results.filter((r) => !r.ok);
  return {
    ok: failed.length === 0,
    baseUrl: normalizedBase,
    results,
    failed
  };
}

function parseCliArgs(argv) {
  let baseUrl = process.env.LIVE_URL || DEFAULT_BASE_URL;
  let expectAuthConfigured = true;
  let expectTurnstile = true;
  let expectSecurityHeaders = true;

  for (const arg of argv) {
    if (arg === '--allow-unconfigured') expectAuthConfigured = false;
    else if (arg === '--allow-no-turnstile') expectTurnstile = false;
    else if (arg === '--allow-no-security-headers') expectSecurityHeaders = false;
    else if (!arg.startsWith('--')) baseUrl = arg;
  }

  return { baseUrl, expectAuthConfigured, expectTurnstile, expectSecurityHeaders };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const opts = parseCliArgs(process.argv.slice(2));
  console.log(`=== EP-2350 LIVE SMOKE CHECK (${opts.baseUrl}) ===\n`);
  const summary = await runLiveSmoke(opts);
  for (const r of summary.results) {
    if (r.ok) {
      console.log(`✓ ${r.name}${r.detail ? ` — ${r.detail}` : ''}`);
    } else {
      console.error(`✗ ${r.name} — ${r.error}`);
    }
  }
  console.log('');
  if (summary.ok) {
    console.log(`✅ ALL ${summary.results.length} LIVE SMOKE CHECKS PASSED!`);
    process.exit(0);
  } else {
    console.error(`❌ ${summary.failed.length}/${summary.results.length} LIVE SMOKE CHECKS FAILED.`);
    process.exit(1);
  }
}
