import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildWorker } from '../scripts/build-worker.mjs';
import { bundleTs } from '../scripts/bundle-ts.mjs';
import { generateOfficialSeedSql } from '../scripts/seed-library-sql.mjs';
import { runLiveSmoke } from '../scripts/smoke-live.mjs';
import { createSqliteD1 } from '../scripts/sqlite-d1.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const MIGRATIONS_DIR = path.join(ROOT_DIR, 'migrations');

const createSqliteD1Adapter = (opts) => createSqliteD1({ migrationsDir: MIGRATIONS_DIR, ...opts });

console.log('=== RUNNING EP-2350 PRESETS LIBRARY API TEST SUITE ===\n');

// 1. Bundle the community pack API (served by the main Worker at ep2350.fans/api) and import it
const { outFile: apiPath } = await bundleTs({
  rootDir: ROOT_DIR,
  entry: 'src/library/api.ts',
  outFile: path.join(ROOT_DIR, 'node_modules/.cache/ep2350-library-test/api.mjs'),
  platform: 'node'
});
const apiMod = await import(`${pathToFileURL(apiPath).href}?t=${Date.now()}`);
const handleLibraryRequest = apiMod.handleLibraryRequest;
assert.strictEqual(typeof handleLibraryRequest, 'function', 'src/library/api.ts must export handleLibraryRequest');
const worker = { fetch: (request, env) => handleLibraryRequest(request, env) };

const { db, sqlite } = createSqliteD1Adapter();

const REDDIT_USERNAME_RE = /^[A-Z][a-z]+-[A-Z][a-z]+-\d{4}$/;

// The library only takes whole packs (one config.json); wrap test presets in one-preset packs.
const onePresetPack = (preset, name = 'TEST PACK') => JSON.stringify({ name, presets: [preset] });
const tinyPack = onePresetPack({ pos: 0, list: [{ effect: 'DIST', amount: 10, mix: 0.5 }] });
const baseEnv = {
  DB: db,
  FX_TOOL_URL: 'https://ep2350.fans',
  ALLOW_UNVERIFIED_UPLOADS: 'true',
  ALLOW_DEV_AUTH: 'true',
  USE_HASH_SALT: 'test-salt'
};

/** Helper to sign in a user through the real OTP endpoints and return the Cookie header value. */
async function signInForTest(email, env = baseEnv, now = () => new Date('2026-11-28T00:30:00Z')) {
  let otp = '';
  const reqRes = await handleLibraryRequest(
    new Request('https://library.example/api/auth/request-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://library.example' },
      body: JSON.stringify({ email })
    }),
    env,
    {
      now,
      devEmailSink: (msg) => {
        otp = msg.code;
      }
    }
  );
  assert.strictEqual(reqRes.status, 200, `OTP request for ${email} must succeed`);
  const verifyRes = await handleLibraryRequest(
    new Request('https://library.example/api/auth/verify-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://library.example' },
      body: JSON.stringify({ email, code: otp })
    }),
    env,
    { now }
  );
  assert.strictEqual(verifyRes.status, 200, `OTP verify for ${email} must succeed`);
  return (verifyRes.headers.get('Set-Cookie') || '').split(';')[0];
}

const defaultAuthCookie = await signInForTest('uploader@example.com');
const anonAuthCookie = await signInForTest('anon@example.com');

// 2. Health check & CORS preflight
{
  const healthRes = await worker.fetch(new Request('https://library.example/api/health'), baseEnv);
  assert.strictEqual(healthRes.status, 200);
  const healthJson = await healthRes.json();
  assert.strictEqual(healthJson.ok, true);
  assert.strictEqual(healthRes.headers.get('Access-Control-Allow-Origin'), '*');

  const preflight = await worker.fetch(
    new Request('https://library.example/api/presets', { method: 'OPTIONS' }),
    baseEnv
  );
  assert.strictEqual(preflight.status, 204);
  assert.strictEqual(preflight.headers.get('Access-Control-Allow-Origin'), '*');

  const cfgRes = await worker.fetch(
    new Request('https://library.example/api/config'),
    { ...baseEnv, TURNSTILE_SITE_KEY: '0x4AAAAAA_PUBLIC_KEY', TURNSTILE_SECRET_KEY: 'secret' }
  );
  assert.strictEqual(cfgRes.status, 200);
  const cfgJson = await cfgRes.json();
  assert.strictEqual(cfgJson.turnstileSiteKey, '0x4AAAAAA_PUBLIC_KEY');
  assert.strictEqual(cfgJson.requiresTurnstile, true);
  assert.strictEqual(cfgJson.requiresTurnstileForSubmit, false);
  assert.strictEqual(cfgJson.requiresAuth, true);
  assert.strictEqual(cfgJson.fxToolUrl, baseEnv.FX_TOOL_URL);
  console.log('✓ 1. Health check, /api/config & CORS preflight verified');
}

// 3. Submit auth enforcement (fail-closed 503 when unconfigured, 401 when signed out, 403 cross-origin)
{
  const unconfiguredEnv = { DB: db };
  const resNoSecret = await handleLibraryRequest(
    new Request('https://library.example/api/presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Blocked', configJson: tinyPack })
    }),
    unconfiguredEnv
  );
  assert.strictEqual(resNoSecret.status, 503, 'Must fail closed when AUTH_SECRET is missing');

  const resUnauth = await handleLibraryRequest(
    new Request('https://library.example/api/presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'No Session', configJson: tinyPack })
    }),
    baseEnv
  );
  assert.strictEqual(resUnauth.status, 401, 'Unauthenticated submit must return 401');

  const resCrossOrigin = await handleLibraryRequest(
    new Request('https://library.example/api/presets', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.example',
        Cookie: defaultAuthCookie
      },
      body: JSON.stringify({ title: 'Cross Origin', configJson: tinyPack })
    }),
    baseEnv
  );
  assert.strictEqual(resCrossOrigin.status, 403, 'Cross-origin submit must return 403');
  console.log('✓ 2. Submit auth enforcement (503 unconfigured, 401 signed-out, 403 CSRF) verified');
}

// 4. Upload a one-preset pack (signed-in, no Turnstile needed on submit), auto-extracted effects & modulations
let preset1Id = '';
let preset1ShareUrl = '';
{
  const prodEnv = {
    DB: db,
    TURNSTILE_SECRET_KEY: 'secret-test-key',
    AUTH_SECRET: 'prod-submit-secret',
    RESEND_API_KEY: 're_test_key',
    FX_TOOL_URL: baseEnv.FX_TOOL_URL
  };
  let turnstileCalledOnRequestCode = false;
  let turnstileCalledOnSubmit = false;
  let sentOtp = '';
  const prodNow = () => new Date('2026-11-28T01:00:00Z');

  const codeRes = await handleLibraryRequest(
    new Request('https://library.example/api/auth/request-code', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://library.example',
        'CF-Connecting-IP': '203.0.113.10'
      },
      body: JSON.stringify({ email: 'dubmaster@example.com', turnstileToken: 'valid-token' })
    }),
    prodEnv,
    {
      now: prodNow,
      fetchImpl: async (url, init) => {
        if (String(url).includes('siteverify')) {
          turnstileCalledOnRequestCode = true;
          assert.ok(String(init.body).includes('secret=secret-test-key'));
          assert.ok(String(init.body).includes('response=valid-token'));
          return new Response(JSON.stringify({ success: true }), { status: 200 });
        }
        const payload = JSON.parse(init.body);
        sentOtp = String(payload.text).match(/\b(\d{6})\b/)[1];
        return new Response(JSON.stringify({ id: 'em_dub' }), { status: 200 });
      }
    }
  );
  assert.strictEqual(codeRes.status, 200);
  assert.strictEqual(turnstileCalledOnRequestCode, true, 'Turnstile must guard /api/auth/request-code');

  const verifyRes = await handleLibraryRequest(
    new Request('https://library.example/api/auth/verify-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://library.example' },
      body: JSON.stringify({ email: 'dubmaster@example.com', code: sentOtp })
    }),
    prodEnv,
    { now: prodNow }
  );
  assert.strictEqual(verifyRes.status, 200);
  const dubCookie = (verifyRes.headers.get('Set-Cookie') || '').split(';')[0];

  const res = await handleLibraryRequest(
    new Request('https://library.example/api/presets', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://library.example',
        Cookie: dubCookie,
        'CF-Connecting-IP': '203.0.113.10'
      },
      body: JSON.stringify({
        title: 'Dub Echo Scream',
        description: 'Classic tape echo with handle feedback swell',
        authorName: 'DubMaster',
        configJson: onePresetPack({
          pos: 0,
          name: 'DUB ECHO',
          list: [
            { effect: 'DELAY', time: 0.35, echo: 0.65, 'wet-level': 0.7 },
            { effect: 'REVERB', time: 0.5, 'wet-level': 0.4 },
            { effect: 'SAMPLE' }
          ],
          handle: { row: 0, param: 'echo', depth: 0.3 },
          lfo: { row: 0, param: 'time', depth: 0.05, shape: 'sine', speed: 1.5 }
        }, 'DUB ECHO PACK')
      })
    }),
    prodEnv,
    {
      now: prodNow,
      fetchImpl: async () => {
        turnstileCalledOnSubmit = true;
        throw new Error('Turnstile should not be called on authenticated submit');
      }
    }
  );

  assert.strictEqual(turnstileCalledOnSubmit, false, 'Signed-in submit must not require a second Turnstile call');
  assert.strictEqual(res.status, 201);
  const created = await res.json();
  preset1Id = created.id;
  preset1ShareUrl = created.fxToolUrl;

  assert.strictEqual(created.type, 'pack');
  assert.strictEqual(created.title, 'Dub Echo Scream');
  assert.match(
    created.authorName,
    REDDIT_USERNAME_RE,
    'Client-supplied authorName must be ignored in favor of the auto-generated Reddit-style username'
  );
  assert.notStrictEqual(created.authorName, 'DubMaster');
  assert.deepStrictEqual(created.effects, ['DELAY', 'REVERB'], 'Default trailing SAMPLE must not pollute effect tags');
  assert.strictEqual(created.hasHandle, true);
  assert.strictEqual(created.hasShake, false);
  assert.strictEqual(created.hasLfo, true);
  assert.strictEqual(created.useCount, 0);
  assert.ok(created.shareHash.startsWith('#pack='));
  assert.ok(created.fxToolUrl.startsWith('https://ep2350.fans/#pack='));

  // User profile retains its server-generated Reddit-style handle (client authorName cannot overwrite it)
  const meAfter = await (
    await handleLibraryRequest(
      new Request('https://library.example/api/auth/me', { headers: { Cookie: dubCookie } }),
      prodEnv,
      { now: prodNow }
    )
  ).json();
  assert.strictEqual(
    meAfter.user.displayName,
    created.authorName,
    'Submitted pack authorName must match the authenticated user auto-generated displayName'
  );
  console.log(`✓ 3. Authenticated pack upload, auto-generated username & metadata extraction verified (id=${preset1Id})`);
}

// 5. Duplicate upload detection (409 Conflict)
{
  const dupRes = await handleLibraryRequest(
    new Request('https://library.example/api/presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: defaultAuthCookie },
      body: JSON.stringify({
        title: 'Duplicate Attempt',
        shareUrl: preset1ShareUrl
      })
    }),
    baseEnv,
    { now: () => new Date('2026-11-28T01:30:00Z') }
  );
  assert.strictEqual(dupRes.status, 409, 'Exact duplicate preset must return 409 Conflict');
  const dupJson = await dupRes.json();
  assert.strictEqual(dupJson.existingId, preset1Id);
  console.log('✓ 4. Duplicate upload detection (409 Conflict) verified');
}

// 6. Reject hardware-invalid preset (two DELAY instances)
{
  const badRes = await handleLibraryRequest(
    new Request('https://library.example/api/presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: defaultAuthCookie },
      body: JSON.stringify({
        title: 'Broken Dual Delay',
        configJson: onePresetPack({
          pos: 0,
          list: [
            { effect: 'DELAY', time: 0.3 },
            { effect: 'DELAY', time: 0.6 },
            { effect: 'SAMPLE' }
          ]
        })
      })
    }),
    baseEnv,
    { now: () => new Date('2026-11-28T01:45:00Z') }
  );
  assert.strictEqual(badRes.status, 400, 'Hardware-invalid preset must return 400');
  const badJson = await badRes.json();
  assert.ok(Array.isArray(badJson.errors) && badJson.errors.length > 0, 'Must return structured validation errors');
  console.log('✓ 5. Hardware validator rejection on upload verified');
}

// 7. Upload official pack via configJson (verifying custom samples stripping & default Anonymous author)
let packId = '';
{
  const dubPackRaw = fs.readFileSync(
    path.join(ROOT_DIR, 'packs/ep-2350_preset_pack-dub/config.json'),
    'utf8'
  );
  const dubPackObj = JSON.parse(dubPackRaw);
  // Inject a custom samples block to confirm the API strips it (no external .wav files)
  dubPackObj.samples = [{ pos: 0, file: 'illegal-custom.wav', playmode: 'oneshot' }];

  const packRes = await handleLibraryRequest(
    new Request('https://library.example/api/presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: anonAuthCookie },
      body: JSON.stringify({
        title: 'Official Dub Pack',
        description: '4-slot dub sound system pack',
        configJson: JSON.stringify(dubPackObj)
      })
    }),
    baseEnv,
    { now: () => new Date('2026-11-28T02:00:00Z') }
  );

  assert.strictEqual(packRes.status, 201);
  const createdPack = await packRes.json();
  packId = createdPack.id;
  assert.strictEqual(createdPack.type, 'pack');
  assert.match(
    createdPack.authorName,
    REDDIT_USERNAME_RE,
    'Packs submitted without authorName must still be credited to the user auto-generated handle'
  );
  assert.strictEqual(createdPack.config.samples, undefined, 'Custom samples block must be stripped');
  assert.ok(createdPack.shareHash.startsWith('#pack='));
  assert.ok(createdPack.effects.includes('DELAY'));
  console.log(`✓ 6. Full 4-preset pack upload & samples stripping verified (id=${packId})`);
}

// 8. Upload via #pack= shareUrl
let preset2Id = '';
{
  const rawPreset = {
    pos: 0,
    name: 'RADIO FUZZ',
    list: [
      { effect: 'DIST', amount: 22, mix: 0.8 },
      { effect: 'HIGHPASS', cutoff: 0.45 },
      { effect: 'SAMPLE' }
    ],
    shake: { row: 0, param: 'mix', depth: 0.2 }
  };
  const toB64Url = (text) =>
    Buffer.from(text).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const shareUrl = `https://ep2350.fans/#pack=${toB64Url(onePresetPack(rawPreset, 'RADIO PACK'))}`;

  // Single presets are refused, both as a #preset= link and as a preset object
  for (const body of [
    { title: 'Lone Link', shareUrl: `https://ep2350.fans/#preset=${toB64Url(JSON.stringify(rawPreset))}` },
    { title: 'Lone Object', preset: rawPreset }
  ]) {
    const lone = await handleLibraryRequest(
      new Request('https://library.example/api/presets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: defaultAuthCookie },
        body: JSON.stringify(body)
      }),
      baseEnv,
      { now: () => new Date('2026-11-28T02:30:00Z') }
    );
    assert.strictEqual(lone.status, 400, `${body.title}: single presets must be refused`);
    assert.match((await lone.json()).error, /only takes whole packs/);
  }

  const res = await handleLibraryRequest(
    new Request('https://library.example/api/presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: defaultAuthCookie },
      body: JSON.stringify({
        title: 'Broken Radio Fuzz',
        description: 'Lo-fi megaphone distortion',
        authorName: 'LoFiKid',
        shareUrl
      })
    }),
    baseEnv,
    { now: () => new Date('2026-11-28T03:00:00Z') }
  );
  assert.strictEqual(res.status, 201);
  const created = await res.json();
  preset2Id = created.id;
  assert.strictEqual(created.type, 'pack');
  assert.deepStrictEqual(created.effects, ['DIST', 'HIGHPASS']);
  assert.strictEqual(created.hasShake, true);
  console.log(`✓ 7. Upload via #pack= shareUrl and single-preset refusal verified (id=${preset2Id})`);
}

// 9. Usage counter with daily per-visitor deduplication
{
  const day1 = () => new Date('2026-11-28T10:00:00Z');
  const day2 = () => new Date('2026-11-29T10:00:00Z');

  // Visitor A uses preset2 (counted -> 1)
  const use1 = await handleLibraryRequest(
    new Request(`https://library.example/api/presets/${preset2Id}/use`, {
      method: 'POST',
      headers: { 'CF-Connecting-IP': '198.51.100.1', 'User-Agent': 'BrowserA' }
    }),
    baseEnv,
    { now: day1 }
  );
  assert.strictEqual(use1.status, 200);
  assert.deepStrictEqual(await use1.json(), { id: preset2Id, useCount: 1, counted: true });

  // Visitor A clicks again same day (deduped -> still 1)
  const use1Dup = await handleLibraryRequest(
    new Request(`https://library.example/api/presets/${preset2Id}/use`, {
      method: 'POST',
      headers: { 'CF-Connecting-IP': '198.51.100.1', 'User-Agent': 'BrowserA' }
    }),
    baseEnv,
    { now: day1 }
  );
  assert.deepStrictEqual(await use1Dup.json(), { id: preset2Id, useCount: 1, counted: false });

  // Visitor B uses preset2 same day (counted -> 2)
  const use2 = await handleLibraryRequest(
    new Request(`https://library.example/api/presets/${preset2Id}/use`, {
      method: 'POST',
      headers: { 'CF-Connecting-IP': '198.51.100.2', 'User-Agent': 'BrowserB' }
    }),
    baseEnv,
    { now: day1 }
  );
  assert.deepStrictEqual(await use2.json(), { id: preset2Id, useCount: 2, counted: true });

  // Visitor A returns next day (counted -> 3)
  const use3 = await handleLibraryRequest(
    new Request(`https://library.example/api/presets/${preset2Id}/use`, {
      method: 'POST',
      headers: { 'CF-Connecting-IP': '198.51.100.1', 'User-Agent': 'BrowserA' }
    }),
    baseEnv,
    { now: day2 }
  );
  assert.deepStrictEqual(await use3.json(), { id: preset2Id, useCount: 3, counted: true });

  // Unknown preset returns 404
  const useMissing = await handleLibraryRequest(
    new Request('https://library.example/api/presets/does-not-exist/use', { method: 'POST' }),
    baseEnv
  );
  assert.strictEqual(useMissing.status, 404);
  console.log('✓ 8. Daily-deduped use_count tracking verified');
}

// 10. Listing, search, effect/type/mod filters, sorting & detail view
{
  // Popular sort puts preset2 (3 uses) first
  const popularRes = await worker.fetch(
    new Request('https://library.example/api/presets?sort=popular'),
    baseEnv
  );
  assert.strictEqual(popularRes.status, 200);
  const popular = await popularRes.json();
  assert.strictEqual(popular.total, 3);
  assert.strictEqual(popular.items[0].id, preset2Id);
  assert.strictEqual(popular.items[0].useCount, 3);

  // Everything new is a pack
  assert.ok(popular.items.every((i) => i.type === 'pack'));
  assert.ok(popular.items.some((i) => i.id === packId));

  // Filter by effect=DIST
  const distOnly = await (
    await worker.fetch(new Request('https://library.example/api/presets?effect=DIST'), baseEnv)
  ).json();
  assert.ok(distOnly.items.some((i) => i.id === preset2Id));
  assert.ok(!distOnly.items.some((i) => i.id === preset1Id));

  // Filter by mod=shake
  const shakeOnly = await (
    await worker.fetch(new Request('https://library.example/api/presets?mod=shake'), baseEnv)
  ).json();
  assert.ok(shakeOnly.items.some((i) => i.id === preset2Id));
  assert.ok(!shakeOnly.items.some((i) => i.id === preset1Id));

  // Search query q=megaphone
  const searchRes = await (
    await worker.fetch(new Request('https://library.example/api/presets?q=megaphone'), baseEnv)
  ).json();
  assert.strictEqual(searchRes.total, 1);
  assert.strictEqual(searchRes.items[0].id, preset2Id);
  // Filtered responses still report the size of the whole library
  assert.strictEqual(searchRes.libraryTotal, 3);
  assert.strictEqual(popular.libraryTotal, 3);

  // Literal SQLite LIKE wildcard (%) must not match all rows
  const pctSearch = await (
    await worker.fetch(new Request('https://library.example/api/presets?q=%25'), baseEnv)
  ).json();
  assert.strictEqual(pctSearch.total, 0, 'Literal % in q must be escaped in SQLite LIKE');

  // Search also matches effect names
  const fxSearch = await (
    await worker.fetch(new Request('https://library.example/api/presets?q=highpass'), baseEnv)
  ).json();
  assert.ok(fxSearch.items.some((i) => i.id === preset2Id));
  assert.ok(!fxSearch.items.some((i) => i.id === preset1Id));

  // Detail endpoint
  const detailRes = await worker.fetch(
    new Request(`https://library.example/api/presets/${preset1Id}`),
    baseEnv
  );
  assert.strictEqual(detailRes.status, 200);
  const detail = await detailRes.json();
  assert.strictEqual(detail.id, preset1Id);
  assert.ok(detail.config && typeof detail.config === 'object');
  assert.ok(typeof detail.configJson === 'string');

  // Unknown detail -> 404
  const notFoundRes = await worker.fetch(
    new Request('https://library.example/api/presets/nope123456'),
    baseEnv
  );
  assert.strictEqual(notFoundRes.status, 404);
  console.log('✓ 9. Listing, filtering, search, sorting & detail endpoints verified');
}

sqlite.close();

// 10. Official packs D1 seed SQL executes cleanly & idempotently
{
  const { sqlite: seedSqlite, db: seedDb } = createSqliteD1Adapter();
  const sql = generateOfficialSeedSql(1700000000000);
  seedSqlite.exec(sql);
  // Running twice must be idempotent (INSERT OR IGNORE)
  seedSqlite.exec(sql);
  const res = await worker.fetch(new Request('https://library.example/api/presets'), {
    DB: seedDb,
    FX_TOOL_URL: baseEnv.FX_TOOL_URL
  });
  const body = await res.json();
  assert.strictEqual(body.total, 3, 'Seed SQL must insert exactly 3 official packs');
  seedSqlite.close();
  console.log('✓ 10. Official packs D1 seed SQL idempotency verified');
}

// 11. Auth endpoints: fail-closed config, Turnstile & same-origin CSRF checks
{
  const { sqlite: authSqlite, db: authDb } = createSqliteD1Adapter();

  // Missing AUTH_SECRET -> 503
  const noSecretRes = await handleLibraryRequest(
    new Request('https://ep2350.fans/api/auth/request-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'user@example.com' })
    }),
    { DB: authDb }
  );
  assert.strictEqual(noSecretRes.status, 503, 'Missing AUTH_SECRET must fail closed with 503');

  // Missing RESEND_API_KEY -> 503
  const noEmailRes = await handleLibraryRequest(
    new Request('https://ep2350.fans/api/auth/request-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'user@example.com' })
    }),
    { DB: authDb, AUTH_SECRET: 'secret-key' }
  );
  assert.strictEqual(noEmailRes.status, 503, 'Missing RESEND_API_KEY must fail closed with 503');

  // Cross-origin Origin header -> 403
  const csrfRes = await handleLibraryRequest(
    new Request('https://ep2350.fans/api/auth/request-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
      body: JSON.stringify({ email: 'user@example.com' })
    }),
    { DB: authDb, AUTH_SECRET: 'secret-key', RESEND_API_KEY: 're_test', TURNSTILE_SECRET_KEY: 'ts_secret' }
  );
  assert.strictEqual(csrfRes.status, 403, 'Cross-origin Origin must be rejected on auth endpoints');

  // Cross-site Fetch Metadata without Origin header -> 403
  const fetchSiteRes = await handleLibraryRequest(
    new Request('https://ep2350.fans/api/auth/logout', {
      method: 'POST',
      headers: { 'Sec-Fetch-Site': 'cross-site' }
    }),
    { DB: authDb, AUTH_SECRET: 'secret-key' }
  );
  assert.strictEqual(fetchSiteRes.status, 403, 'Sec-Fetch-Site: cross-site must be rejected');

  // Non-JSON Content-Type -> 415
  const textPlainRes = await handleLibraryRequest(
    new Request('https://ep2350.fans/api/auth/request-code', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain', Origin: 'https://ep2350.fans' },
      body: JSON.stringify({ email: 'user@example.com' })
    }),
    { DB: authDb, AUTH_SECRET: 'secret-key', RESEND_API_KEY: 're_test', ALLOW_UNVERIFIED_UPLOADS: 'true' }
  );
  assert.strictEqual(textPlainRes.status, 415, 'Non-JSON Content-Type must return 415');

  // Missing Turnstile token -> 403
  const noTurnstileRes = await handleLibraryRequest(
    new Request('https://ep2350.fans/api/auth/request-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://ep2350.fans' },
      body: JSON.stringify({ email: 'user@example.com' })
    }),
    { DB: authDb, AUTH_SECRET: 'secret-key', RESEND_API_KEY: 're_test', TURNSTILE_SECRET_KEY: 'ts_secret' }
  );
  assert.strictEqual(noTurnstileRes.status, 403, 'Missing Turnstile token must return 403');

  // /api/config reflects authConfigured accurately
  const cfgUnconfigured = await (
    await handleLibraryRequest(new Request('https://ep2350.fans/api/config'), { DB: authDb })
  ).json();
  assert.strictEqual(cfgUnconfigured.authConfigured, false);

  const cfgConfigured = await (
    await handleLibraryRequest(new Request('https://ep2350.fans/api/config'), {
      DB: authDb,
      AUTH_SECRET: 'secret-key',
      RESEND_API_KEY: 're_test'
    })
  ).json();
  assert.strictEqual(cfgConfigured.authConfigured, true);

  authSqlite.close();
  console.log('✓ 11. Auth fail-closed config, Turnstile & CSRF checks verified');
}

// 12. Full HTTP email OTP login -> session cookie -> /api/auth/me -> pack submit user_id -> logout
{
  const { sqlite: authSqlite, db: authDb } = createSqliteD1Adapter();
  const authEnv = {
    DB: authDb,
    FX_TOOL_URL: 'https://ep2350.fans',
    AUTH_SECRET: 'prod-auth-secret-example',
    RESEND_API_KEY: 're_test_key',
    TURNSTILE_SECRET_KEY: 'ts_secret'
  };
  let nowMs = new Date('2026-12-20T00:00:00Z').getTime();
  const now = () => new Date(nowMs);
  let sentCode = '';

  const mockFetch = async (url, init) => {
    const target = String(url);
    if (target.includes('siteverify')) {
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    }
    if (target.includes('api.resend.com/emails')) {
      const payload = JSON.parse(init.body);
      const match = String(payload.text).match(/\b(\d{6})\b/);
      sentCode = match ? match[1] : '';
      return new Response(JSON.stringify({ id: 'em_123' }), { status: 200 });
    }
    throw new Error(`Unexpected fetch URL: ${target}`);
  };

  // Signed-out /api/auth/me
  const meOut = await handleLibraryRequest(new Request('https://ep2350.fans/api/auth/me'), authEnv, { now });
  assert.strictEqual(meOut.status, 200);
  assert.deepStrictEqual(await meOut.json(), { authenticated: false, user: null });

  // Request OTP code
  const reqCodeRes = await handleLibraryRequest(
    new Request('https://ep2350.fans/api/auth/request-code', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://ep2350.fans',
        'CF-Connecting-IP': '203.0.113.55'
      },
      body: JSON.stringify({ email: 'Tess@Example.com', turnstileToken: 'valid-ts' })
    }),
    authEnv,
    { now, fetchImpl: mockFetch }
  );
  assert.strictEqual(reqCodeRes.status, 200);
  const reqCodeBody = await reqCodeRes.json();
  assert.strictEqual(reqCodeBody.ok, true);
  assert.strictEqual(reqCodeBody.cooldownSeconds, 60);
  assert.match(sentCode, /^\d{6}$/, 'Resend must receive a 6-digit OTP');

  // Immediate retry hits 60s cooldown (429 + Retry-After)
  const cooldownRes = await handleLibraryRequest(
    new Request('https://ep2350.fans/api/auth/request-code', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://ep2350.fans',
        'CF-Connecting-IP': '203.0.113.55'
      },
      body: JSON.stringify({ email: 'tess@example.com', turnstileToken: 'valid-ts' })
    }),
    authEnv,
    { now, fetchImpl: mockFetch }
  );
  assert.strictEqual(cooldownRes.status, 429);
  assert.ok(Number(cooldownRes.headers.get('Retry-After')) > 0);

  // Wrong code -> 401
  const wrongCode = sentCode === '000000' ? '999999' : '000000';
  const badVerifyRes = await handleLibraryRequest(
    new Request('https://ep2350.fans/api/auth/verify-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://ep2350.fans' },
      body: JSON.stringify({ email: 'tess@example.com', code: wrongCode })
    }),
    authEnv,
    { now }
  );
  assert.strictEqual(badVerifyRes.status, 401);

  // Valid code -> 200 + Set-Cookie (HttpOnly, SameSite=Lax, Secure)
  const verifyRes = await handleLibraryRequest(
    new Request('https://ep2350.fans/api/auth/verify-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://ep2350.fans' },
      body: JSON.stringify({ email: 'tess@example.com', code: sentCode })
    }),
    authEnv,
    { now }
  );
  assert.strictEqual(verifyRes.status, 200);
  const setCookie = verifyRes.headers.get('Set-Cookie') || '';
  assert.ok(setCookie.includes('ep2350_session='), 'Verify must set session cookie');
  assert.ok(setCookie.includes('HttpOnly'));
  assert.ok(setCookie.includes('SameSite=Lax'));
  assert.ok(setCookie.includes('Secure'));
  const verifyBody = await verifyRes.json();
  assert.strictEqual(verifyBody.ok, true);
  assert.strictEqual(verifyBody.user.email, 'tess@example.com');
  const cookiePair = setCookie.split(';')[0];

  // Signed-in /api/auth/me
  const meIn = await handleLibraryRequest(
    new Request('https://ep2350.fans/api/auth/me', { headers: { Cookie: cookiePair } }),
    authEnv,
    { now }
  );
  assert.strictEqual(meIn.status, 200);
  const meInBody = await meIn.json();
  assert.strictEqual(meInBody.authenticated, true);
  assert.strictEqual(meInBody.user.id, verifyBody.user.id);

  // POST /api/presets with session cookie attaches user_id in D1
  const createRes = await handleLibraryRequest(
    new Request('https://ep2350.fans/api/presets', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://ep2350.fans',
        Cookie: cookiePair
      },
      body: JSON.stringify({
        title: 'Authenticated Pack',
        authorName: 'Tess',
        turnstileToken: 'valid-ts',
        configJson: tinyPack
      })
    }),
    authEnv,
    { now, fetchImpl: mockFetch }
  );
  assert.strictEqual(createRes.status, 201);
  assert.strictEqual(createRes.headers.get('Access-Control-Allow-Origin'), null, 'Authenticated POST /api/presets must not send ACAO: *');
  assert.strictEqual(createRes.headers.get('Cache-Control'), 'no-store');
  const createdPack = await createRes.json();
  const storedRow = authSqlite.prepare('SELECT user_id FROM presets WHERE id = ?').get(createdPack.id);
  assert.strictEqual(storedRow.user_id, verifyBody.user.id, 'Authenticated upload must store user_id');

  // Logout revokes session and clears cookie
  const logoutRes = await handleLibraryRequest(
    new Request('https://ep2350.fans/api/auth/logout', {
      method: 'POST',
      headers: { Origin: 'https://ep2350.fans', Cookie: cookiePair }
    }),
    authEnv,
    { now }
  );
  assert.strictEqual(logoutRes.status, 200);
  assert.ok((logoutRes.headers.get('Set-Cookie') || '').includes('Max-Age=0'));

  const meAfterLogout = await handleLibraryRequest(
    new Request('https://ep2350.fans/api/auth/me', { headers: { Cookie: cookiePair } }),
    authEnv,
    { now }
  );
  assert.deepStrictEqual(await meAfterLogout.json(), { authenticated: false, user: null });

  authSqlite.close();
  console.log('✓ 12. Full HTTP OTP login, session cookie, user_id attachment & logout verified');
}

// 13. Email send failure rolls back OTP challenge so user can retry immediately
{
  const { sqlite: authSqlite, db: authDb } = createSqliteD1Adapter();
  const authEnv = {
    DB: authDb,
    AUTH_SECRET: 'prod-auth-secret-example',
    RESEND_API_KEY: 're_test_key',
    ALLOW_UNVERIFIED_UPLOADS: 'true'
  };

  const failRes = await handleLibraryRequest(
    new Request('https://ep2350.fans/api/auth/request-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://ep2350.fans' },
      body: JSON.stringify({ email: 'retry@example.com' })
    }),
    authEnv,
    {
      fetchImpl: async () => new Response('Upstream error', { status: 500 })
    }
  );
  assert.strictEqual(failRes.status, 502);
  assert.strictEqual(authSqlite.prepare('SELECT COUNT(*) AS c FROM auth_otps').get().c, 0);

  // Immediate retry succeeds without cooldown
  const retryRes = await handleLibraryRequest(
    new Request('https://ep2350.fans/api/auth/request-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://ep2350.fans' },
      body: JSON.stringify({ email: 'retry@example.com' })
    }),
    authEnv,
    {
      fetchImpl: async () => new Response(JSON.stringify({ id: 'em_ok' }), { status: 200 })
    }
  );
  assert.strictEqual(retryRes.status, 200);

  authSqlite.close();
  console.log('✓ 13. Failed email delivery rolls back OTP challenge for immediate retry');
}

// 14. Per-user daily submission cap (10 packs per 24h) and remembered displayName fallback
{
  const { sqlite: capSqlite, db: capDb } = createSqliteD1Adapter();
  const capEnv = {
    DB: capDb,
    FX_TOOL_URL: 'https://ep2350.fans',
    ALLOW_DEV_AUTH: 'true',
    ALLOW_UNVERIFIED_UPLOADS: 'true'
  };
  const t0 = new Date('2026-12-20T00:00:00Z').getTime();
  const capCookie = await signInForTest('prolific@example.com', capEnv, () => new Date(t0));
  const capMe = await (
    await handleLibraryRequest(
      new Request('https://library.example/api/auth/me', { headers: { Cookie: capCookie } }),
      capEnv,
      { now: () => new Date(t0) }
    )
  ).json();
  assert.match(capMe.user.displayName, REDDIT_USERNAME_RE);

  for (let i = 0; i < 10; i++) {
    const packJson = onePresetPack(
      { pos: 0, name: `PACK ${i}`, list: [{ effect: 'DIST', amount: 5 + i, mix: 0.5 }, { effect: 'SAMPLE' }] },
      `CAP PACK ${i}`
    );
    const res = await handleLibraryRequest(
      new Request('https://library.example/api/presets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://library.example', Cookie: capCookie },
        body: JSON.stringify({
          title: `Cap Pack ${i}`,
          // Attempt to spoof authorName on first submission; server must always use auto-generated displayName
          ...(i === 0 ? { authorName: 'ProlificMaker' } : {}),
          configJson: packJson
        })
      }),
      capEnv,
      { now: () => new Date(t0 + i * 60_000) }
    );
    assert.strictEqual(res.status, 201, `Submission ${i + 1}/10 must succeed`);
    const created = await res.json();
    assert.strictEqual(created.authorName, capMe.user.displayName);
  }

  // 11th submission within 24 hours is rate-limited (429)
  const eleventh = await handleLibraryRequest(
    new Request('https://library.example/api/presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://library.example', Cookie: capCookie },
      body: JSON.stringify({
        title: 'Cap Pack 11',
        configJson: onePresetPack(
          { pos: 0, name: 'PACK 11', list: [{ effect: 'DIST', amount: 25, mix: 0.5 }, { effect: 'SAMPLE' }] },
          'CAP PACK 11'
        )
      })
    }),
    capEnv,
    { now: () => new Date(t0 + 11 * 60_000) }
  );
  assert.strictEqual(eleventh.status, 429, '11th submission within 24h must return 429');

  capSqlite.close();
  console.log('✓ 14. Per-user daily submission cap (10/24h) & displayName fallback verified');
}

// 15. Live smoke script (scripts/smoke-live.mjs) against the real bundled Cloudflare Worker
{
  const { outFile: workerPath } = await bundleTs({
    rootDir: ROOT_DIR,
    entry: 'src/mcp/worker.ts',
    outFile: path.join(ROOT_DIR, 'node_modules/.cache/ep2350-library-test/worker.mjs'),
    platform: 'neutral'
  });
  const fullWorker = (await import(`${pathToFileURL(workerPath).href}?t=${Date.now()}`)).default;

  const mockAssets = {
    fetch: async (req) => {
      const p = new URL(req.url).pathname;
      if (p === '/robots.txt') return new Response('User-agent: *\nAllow: /\n', { headers: { 'Content-Type': 'text/plain' } });
      if (p === '/sitemap.xml') {
        return new Response('<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>', {
          headers: { 'Content-Type': 'application/xml' }
        });
      }
      return new Response('<!doctype html><html><body><div id="root"></div></body></html>', {
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    }
  };

  const makeWorkerFetch = (env) => async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init);
    return fullWorker.fetch(req, env);
  };

  // 15a. Fully configured Worker + migrated D1 -> all 10 smoke checks pass
  const { sqlite: okSqlite, db: okDb } = createSqliteD1Adapter();
  const okSummary = await runLiveSmoke({
    baseUrl: 'https://ep2350.fans',
    fetchImpl: makeWorkerFetch({
      DB: okDb,
      ASSETS: mockAssets,
      FX_TOOL_URL: 'https://ep2350.fans',
      AUTH_SECRET: 'smoke-test-secret',
      RESEND_API_KEY: 're_smoke_test',
      TURNSTILE_SITE_KEY: '0x4AAAAAA_SMOKE',
      TURNSTILE_SECRET_KEY: 'ts_smoke_secret'
    })
  });
  assert.strictEqual(okSummary.ok, true, `Expected all live smoke checks to pass, failed: ${JSON.stringify(okSummary.failed)}`);
  assert.strictEqual(okSummary.results.length, 10);
  okSqlite.close();

  // 15b. Missing secrets -> smoke check fails cleanly with actionable diagnostics
  const { sqlite: noSecSqlite, db: noSecDb } = createSqliteD1Adapter();
  const noSecSummary = await runLiveSmoke({
    baseUrl: 'https://ep2350.fans',
    fetchImpl: makeWorkerFetch({
      DB: noSecDb,
      ASSETS: mockAssets,
      FX_TOOL_URL: 'https://ep2350.fans'
    })
  });
  assert.strictEqual(noSecSummary.ok, false, 'Smoke check must fail when Worker secrets are missing');
  const failedNamesNoSec = noSecSummary.failed.map((f) => f.name);
  assert.ok(failedNamesNoSec.some((n) => n.includes('/api/config')), 'Must flag /api/config when secrets missing');
  assert.ok(failedNamesNoSec.some((n) => n.includes('/api/auth/verify-code')), 'Must flag /api/auth/verify-code when AUTH_SECRET missing');
  assert.ok(failedNamesNoSec.some((n) => n.includes('POST /api/presets')), 'Must flag POST /api/presets when AUTH_SECRET missing');
  noSecSqlite.close();

  // 15c. Unapplied 0002_auth.sql migration (0001_init.sql only) -> schema probes catch 500s
  const { sqlite: oldSqlite, db: oldDb } = createSqliteD1Adapter({
    migrationFilter: (f) => f === '0001_init.sql'
  });
  const oldSummary = await runLiveSmoke({
    baseUrl: 'https://ep2350.fans',
    fetchImpl: makeWorkerFetch({
      DB: oldDb,
      ASSETS: mockAssets,
      FX_TOOL_URL: 'https://ep2350.fans',
      AUTH_SECRET: 'smoke-test-secret',
      RESEND_API_KEY: 're_smoke_test',
      TURNSTILE_SITE_KEY: '0x4AAAAAA_SMOKE',
      TURNSTILE_SECRET_KEY: 'ts_smoke_secret'
    })
  });
  assert.strictEqual(oldSummary.ok, false, 'Smoke check must fail when 0002_auth.sql migration is missing');
  const failedNamesOld = oldSummary.failed.map((f) => f.name);
  assert.ok(failedNamesOld.some((n) => n.includes('/api/auth/me')), 'Must catch missing sessions/users tables via /api/auth/me probe');
  assert.ok(failedNamesOld.some((n) => n.includes('/api/auth/verify-code')), 'Must catch missing auth_otps table via /api/auth/verify-code probe');
  oldSqlite.close();

  console.log('✓ 15. Live smoke script (healthy Worker, missing secrets & missing 0002_auth.sql detection) verified');
}

// 16. D1 migration upgrade path (0001_init.sql populated -> apply 0002_auth.sql -> legacy + auth coexistence + FK rules)
{
  const { sqlite: migSqlite, db: migDb } = createSqliteD1Adapter({
    migrationFilter: (f) => f === '0001_init.sql'
  });

  // Populate pre-auth database: 3 official TE packs + 1 legacy community pack + 1 preset_uses row
  migSqlite.exec(generateOfficialSeedSql(1_700_000_000_000));
  const legacyPackJson = onePresetPack(
    { pos: 0, name: 'LEGACY ECHO', list: [{ effect: 'DELAY', time: 0.4, echo: 0.5 }, { effect: 'SAMPLE' }] },
    'LEGACY DUB'
  );
  migSqlite
    .prepare(
      `INSERT INTO presets (
        id, type, title, description, author_name, config_json, content_hash,
        effects_json, has_handle, has_shake, has_lfo, use_count, created_at
      ) VALUES (?, 'pack', ?, ?, ?, ?, ?, ?, 0, 0, 0, 4, ?)`
    )
    .run('legacy-dub', 'Legacy Dub', 'Uploaded before auth existed', 'OldTimer', legacyPackJson, 'legacyhash001', '["DELAY"]', 1_700_000_500_000);
  migSqlite
    .prepare('INSERT INTO preset_uses (preset_id, visitor_hash, day) VALUES (?, ?, ?)')
    .run('legacy-dub', 'vis-001', '2026-11-01');

  // Upgrade live database to 0002_auth.sql
  migSqlite.exec(fs.readFileSync(path.join(MIGRATIONS_DIR, '0002_auth.sql'), 'utf8'));

  // Legacy rows keep user_id = NULL and remain readable and usable
  const legacyRow = migSqlite.prepare('SELECT id, user_id, use_count FROM presets WHERE id = ?').get('legacy-dub');
  assert.strictEqual(legacyRow.user_id, null, 'Pre-migration packs must have user_id = NULL');
  assert.strictEqual(legacyRow.use_count, 4);

  const migEnv = {
    DB: migDb,
    FX_TOOL_URL: 'https://ep2350.fans',
    ALLOW_DEV_AUTH: 'true',
    ALLOW_UNVERIFIED_UPLOADS: 'true'
  };

  const listAfterUpgrade = await (
    await handleLibraryRequest(new Request('https://ep2350.fans/api/presets'), migEnv)
  ).json();
  assert.strictEqual(listAfterUpgrade.total, 4, 'All 3 official + 1 legacy pack must survive 0002_auth.sql upgrade');

  const legacyDetail = await handleLibraryRequest(new Request('https://ep2350.fans/api/presets/legacy-dub'), migEnv);
  assert.strictEqual(legacyDetail.status, 200);

  const legacyUse = await (
    await handleLibraryRequest(
      new Request('https://ep2350.fans/api/presets/legacy-dub/use', {
        method: 'POST',
        headers: { 'CF-Connecting-IP': '198.51.100.9', 'User-Agent': 'UpgradeTest' }
      }),
      migEnv,
      { now: () => new Date('2026-12-20T00:00:00Z') }
    )
  ).json();
  assert.strictEqual(legacyUse.useCount, 5, 'Legacy pack use_count must continue incrementing post-migration');

  // New user signs in, submits a pack with user_id, and deleting the user cascades sessions while preserving the pack (ON DELETE SET NULL)
  const migCookie = await signInForTest('migrated@example.com', migEnv, () => new Date('2026-12-20T00:00:00Z'));
  const newPackRes = await handleLibraryRequest(
    new Request('https://ep2350.fans/api/presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://ep2350.fans', Cookie: migCookie },
      body: JSON.stringify({
        title: 'Post-Migration Pack',
        configJson: onePresetPack({ pos: 0, name: 'FRESH', list: [{ effect: 'REVERB', time: 0.5 }, { effect: 'SAMPLE' }] }, 'FRESH PACK')
      })
    }),
    migEnv,
    { now: () => new Date('2026-12-20T00:01:00Z') }
  );
  assert.strictEqual(newPackRes.status, 201);
  const newPack = await newPackRes.json();
  const ownerRow = migSqlite.prepare('SELECT user_id FROM presets WHERE id = ?').get(newPack.id);
  assert.ok(ownerRow.user_id && ownerRow.user_id.startsWith('usr_'));
  assert.strictEqual(migSqlite.prepare('SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?').get(ownerRow.user_id).c, 1);

  migSqlite.prepare('DELETE FROM users WHERE id = ?').run(ownerRow.user_id);
  assert.strictEqual(
    migSqlite.prepare('SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?').get(ownerRow.user_id).c,
    0,
    'Deleting user must cascade-delete sessions'
  );
  assert.strictEqual(
    migSqlite.prepare('SELECT user_id FROM presets WHERE id = ?').get(newPack.id).user_id,
    null,
    'Deleting user must preserve pack with user_id = NULL (ON DELETE SET NULL)'
  );

  migSqlite.close();
  console.log('✓ 16. D1 migration upgrade (0001 -> 0002, legacy packs, FK cascade & set-null) verified');
}

// 17. Built Cloudflare Worker (dist/_worker.js) full lifecycle: auth -> submit -> SSR /packs/<id> -> /sitemap.xml -> logout
{
  const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), 'ep2350-built-worker-'));
  try {
    fs.copyFileSync(path.join(ROOT_DIR, 'index.html'), path.join(tmpDist, 'index.html'));
    const { workerPath } = await buildWorker(tmpDist);
    const builtWorker = (await import(`${pathToFileURL(workerPath).href}?t=${Date.now()}`)).default;

    const { sqlite: wSqlite, db: wDb } = createSqliteD1Adapter();
    wSqlite.exec(generateOfficialSeedSql(1_700_000_000_000));

    const distAssets = {
      fetch: async (req) => {
        const pathname = new URL(req.url).pathname;
        const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
        const file = path.join(tmpDist, rel);
        if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
          return new Response('Not Found', { status: 404 });
        }
        const ct = rel.endsWith('.xml')
          ? 'application/xml; charset=utf-8'
          : rel.endsWith('.txt')
            ? 'text/plain; charset=utf-8'
            : 'text/html; charset=utf-8';
        return new Response(fs.readFileSync(file, 'utf8'), { headers: { 'Content-Type': ct } });
      }
    };

    const wEnv = {
      DB: wDb,
      ASSETS: distAssets,
      FX_TOOL_URL: 'https://ep2350.fans',
      AUTH_SECRET: 'built-worker-secret',
      ALLOW_DEV_AUTH: 'true',
      ALLOW_UNVERIFIED_UPLOADS: 'true'
    };

    // Intercept console.log during ALLOW_DEV_AUTH OTP request to capture the dev OTP JSON log
    let capturedOtp = '';
    const origLog = console.log;
    console.log = (...args) => {
      if (typeof args[0] === 'string' && args[0].includes('"auth_dev_otp"')) {
        try {
          capturedOtp = JSON.parse(args[0]).code || '';
        } catch {
          // ignore
        }
      } else {
        origLog(...args);
      }
    };

    try {
      const reqOtpRes = await builtWorker.fetch(
        new Request('https://ep2350.fans/api/auth/request-code', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: 'https://ep2350.fans' },
          body: JSON.stringify({ email: 'worker-e2e@example.com' })
        }),
        wEnv
      );
      assert.strictEqual(reqOtpRes.status, 200);
      assert.strictEqual(reqOtpRes.headers.get('X-Content-Type-Options'), 'nosniff');
      assert.match(capturedOtp, /^\d{6}$/, 'Built Worker must issue a 6-digit OTP');

      const verifyRes = await builtWorker.fetch(
        new Request('https://ep2350.fans/api/auth/verify-code', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: 'https://ep2350.fans' },
          body: JSON.stringify({ email: 'worker-e2e@example.com', code: capturedOtp })
        }),
        wEnv
      );
      assert.strictEqual(verifyRes.status, 200);
      const cookie = (verifyRes.headers.get('Set-Cookie') || '').split(';')[0];
      assert.ok(cookie.startsWith('ep2350_session='));

      const uploadRes = await builtWorker.fetch(
        new Request('https://ep2350.fans/api/presets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: 'https://ep2350.fans', Cookie: cookie },
          body: JSON.stringify({
            title: 'Built Worker Dub',
            description: 'Uploaded through real dist/_worker.js',
            authorName: 'WorkerTester',
            configJson: onePresetPack(
              { pos: 0, name: 'WORKER ECHO', list: [{ effect: 'DELAY', time: 0.3, echo: 0.6 }, { effect: 'SAMPLE' }] },
              'BUILT WORKER DUB'
            )
          })
        }),
        wEnv
      );
      assert.strictEqual(uploadRes.status, 201);
      assert.strictEqual(uploadRes.headers.get('Access-Control-Allow-Origin'), null);
      const uploaded = await uploadRes.json();

      // SSR pack page renders the newly uploaded pack with security headers & <base href="/" />
      const ssrRes = await builtWorker.fetch(new Request(`https://ep2350.fans/packs/${uploaded.id}`), wEnv);
      assert.strictEqual(ssrRes.status, 200);
      assert.strictEqual(ssrRes.headers.get('X-Frame-Options'), 'DENY');
      assert.ok((ssrRes.headers.get('Content-Security-Policy') || '').includes("frame-ancestors 'none'"));
      const ssrHtml = await ssrRes.text();
      assert.ok(ssrHtml.includes('<base href="/" />'));
      assert.ok(ssrHtml.includes('Built Worker Dub') && ssrHtml.includes('WORKER ECHO'));

      // Dynamic sitemap includes the newly uploaded pack (and excludes seeded te-* packs)
      const smRes = await builtWorker.fetch(new Request('https://ep2350.fans/sitemap.xml'), wEnv);
      assert.strictEqual(smRes.status, 200);
      const smXml = await smRes.text();
      assert.ok(smXml.includes(`<loc>https://ep2350.fans/packs/${uploaded.id}</loc>`), 'Sitemap must include newly uploaded pack');
      assert.ok(!smXml.includes('/packs/te-'), 'Sitemap must not include official te-* packs');

      // Logout revokes session
      const outRes = await builtWorker.fetch(
        new Request('https://ep2350.fans/api/auth/logout', {
          method: 'POST',
          headers: { Origin: 'https://ep2350.fans', Cookie: cookie }
        }),
        wEnv
      );
      assert.strictEqual(outRes.status, 200);
      const meAfter = await (
        await builtWorker.fetch(new Request('https://ep2350.fans/api/auth/me', { headers: { Cookie: cookie } }), wEnv)
      ).json();
      assert.strictEqual(meAfter.authenticated, false);
    } finally {
      console.log = origLog;
      wSqlite.close();
    }
  } finally {
    fs.rmSync(tmpDist, { recursive: true, force: true });
  }
  console.log('✓ 17. Built Cloudflare Worker (dist/_worker.js) auth -> submit -> SSR /packs/<id> -> sitemap -> logout verified');
}

// 18. Pack ownership API: GET /api/presets/mine, PUT /api/presets/:id, DELETE /api/presets/:id + IDOR & CSRF protection
{
  const { sqlite: ownSqlite, db: ownDb } = createSqliteD1Adapter();
  ownSqlite.exec(generateOfficialSeedSql(1_700_000_000_000));
  // Seed a legacy pack (user_id = NULL) to verify nobody can edit or delete pre-auth packs
  const legacyJson = onePresetPack(
    { pos: 0, name: 'LEGACY', list: [{ effect: 'HIGHPASS', cutoff: 0.3 }, { effect: 'SAMPLE' }] },
    'LEGACY PACK'
  );
  ownSqlite
    .prepare(
      `INSERT INTO presets (
        id, type, title, description, author_name, config_json, content_hash,
        effects_json, has_handle, has_shake, has_lfo, use_count, created_at
      ) VALUES (?, 'pack', ?, ?, ?, ?, ?, ?, 0, 0, 0, 2, ?)`
    )
    .run('legacy-null-owner', 'Legacy Null Owner', 'Pre-auth pack', 'OldUser', legacyJson, 'legacy-hash-18', '["HIGHPASS"]', 1_700_000_100_000);

  const ownEnv = {
    DB: ownDb,
    FX_TOOL_URL: 'https://ep2350.fans',
    ALLOW_DEV_AUTH: 'true',
    ALLOW_UNVERIFIED_UPLOADS: 'true'
  };
  const unconfiguredEnv = { DB: ownDb, FX_TOOL_URL: 'https://ep2350.fans' };
  const t0 = new Date('2026-12-20T12:00:00Z').getTime();

  const aliceCookie = await signInForTest('alice-own@example.com', ownEnv, () => new Date(t0));
  const bobCookie = await signInForTest('bob-own@example.com', ownEnv, () => new Date(t0 + 1000));

  const aliceMe = await (
    await handleLibraryRequest(
      new Request('https://ep2350.fans/api/auth/me', { headers: { Cookie: aliceCookie } }),
      ownEnv,
      { now: () => new Date(t0 + 2000) }
    )
  ).json();
  assert.match(aliceMe.user.displayName, REDDIT_USERNAME_RE);

  // 18a. GET /api/presets/mine auth & unconfigured guards
  const mineUnconf = await handleLibraryRequest(
    new Request('https://ep2350.fans/api/presets/mine', { headers: { Cookie: aliceCookie } }),
    unconfiguredEnv
  );
  assert.strictEqual(mineUnconf.status, 503);

  const mineAnon = await handleLibraryRequest(new Request('https://ep2350.fans/api/presets/mine'), ownEnv);
  assert.strictEqual(mineAnon.status, 401);
  assert.strictEqual(mineAnon.headers.get('Access-Control-Allow-Origin'), null);
  assert.strictEqual(mineAnon.headers.get('Cache-Control'), 'no-store');

  // Create two packs: one by Alice, one by Bob
  const alicePackV1 = onePresetPack(
    { pos: 0, name: 'ALICE ECHO', list: [{ effect: 'DELAY', time: 0.25, echo: 0.5 }, { effect: 'SAMPLE' }] },
    'ALICE PACK'
  );
  const bobPack = onePresetPack(
    { pos: 0, name: 'BOB FUZZ', list: [{ effect: 'DIST', amount: 18, mix: 0.7 }, { effect: 'SAMPLE' }] },
    'BOB PACK'
  );

  const aliceCreateRes = await handleLibraryRequest(
    new Request('https://ep2350.fans/api/presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://ep2350.fans', Cookie: aliceCookie },
      body: JSON.stringify({ title: 'Alice Pack', description: 'Original note', configJson: alicePackV1 })
    }),
    ownEnv,
    { now: () => new Date(t0 + 3000) }
  );
  assert.strictEqual(aliceCreateRes.status, 201);
  const aliceCreated = await aliceCreateRes.json();

  const bobCreateRes = await handleLibraryRequest(
    new Request('https://ep2350.fans/api/presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://ep2350.fans', Cookie: bobCookie },
      body: JSON.stringify({ title: 'Bob Pack', description: 'Bob note', configJson: bobPack })
    }),
    ownEnv,
    { now: () => new Date(t0 + 4000) }
  );
  assert.strictEqual(bobCreateRes.status, 201);
  const bobCreated = await bobCreateRes.json();

  // Record a use on Alice's pack so we can verify use_count survives PUT and preset_uses cascades on DELETE
  const useRes = await handleLibraryRequest(
    new Request(`https://ep2350.fans/api/presets/${aliceCreated.id}/use`, {
      method: 'POST',
      headers: { 'CF-Connecting-IP': '203.0.113.99', 'User-Agent': 'OwnershipTest/1.0' }
    }),
    ownEnv,
    { now: () => new Date(t0 + 5000) }
  );
  assert.strictEqual(useRes.status, 200);
  assert.strictEqual((await useRes.json()).useCount, 1);

  // 18b. GET /api/presets/mine returns ONLY caller's packs (no-store, no ACAO: *)
  const aliceMineRes = await handleLibraryRequest(
    new Request('https://ep2350.fans/api/presets/mine', { headers: { Cookie: aliceCookie } }),
    ownEnv,
    { now: () => new Date(t0 + 6000) }
  );
  assert.strictEqual(aliceMineRes.status, 200);
  assert.strictEqual(aliceMineRes.headers.get('Access-Control-Allow-Origin'), null);
  assert.strictEqual(aliceMineRes.headers.get('Cache-Control'), 'no-store');
  const aliceMine = await aliceMineRes.json();
  assert.strictEqual(aliceMine.total, 1);
  assert.deepStrictEqual(
    aliceMine.items.map((p) => p.id),
    [aliceCreated.id],
    'GET /api/presets/mine must return only Alice packs'
  );

  // 18c. PUT /api/presets/:id security & error cases
  assert.strictEqual(
    (
      await handleLibraryRequest(
        new Request(`https://ep2350.fans/api/presets/${aliceCreated.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Origin: 'https://ep2350.fans' },
          body: JSON.stringify({ title: 'No Session' })
        }),
        ownEnv
      )
    ).status,
    401,
    'Signed-out PUT must return 401'
  );

  assert.strictEqual(
    (
      await handleLibraryRequest(
        new Request(`https://ep2350.fans/api/presets/${aliceCreated.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example', Cookie: aliceCookie },
          body: JSON.stringify({ title: 'Cross Origin' })
        }),
        ownEnv
      )
    ).status,
    403,
    'Cross-origin PUT must return 403'
  );

  assert.strictEqual(
    (
      await handleLibraryRequest(
        new Request(`https://ep2350.fans/api/presets/${aliceCreated.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'text/plain', Origin: 'https://ep2350.fans', Cookie: aliceCookie },
          body: '{"title":"Wrong Content Type"}'
        }),
        ownEnv
      )
    ).status,
    415,
    'Non-JSON Content-Type PUT must return 415'
  );

  assert.strictEqual(
    (
      await handleLibraryRequest(
        new Request('https://ep2350.fans/api/presets/does-not-exist', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Origin: 'https://ep2350.fans', Cookie: aliceCookie },
          body: JSON.stringify({ title: 'Ghost Pack' })
        }),
        ownEnv
      )
    ).status,
    404,
    'PUT on nonexistent pack must return 404'
  );

  // IDOR: Bob cannot edit Alice's pack; Alice cannot edit official te-* or legacy NULL-owner packs
  for (const [label, targetId, cookie] of [
    ['other user pack', aliceCreated.id, bobCookie],
    ['official te-* pack', 'te-dub-pack', aliceCookie],
    ['legacy NULL-owner pack', 'legacy-null-owner', aliceCookie]
  ]) {
    const res = await handleLibraryRequest(
      new Request(`https://ep2350.fans/api/presets/${targetId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Origin: 'https://ep2350.fans', Cookie: cookie },
        body: JSON.stringify({ title: 'Hijacked' })
      }),
      ownEnv
    );
    assert.strictEqual(res.status, 403, `PUT on ${label} must return 403`);
  }

  // 18d. PUT metadata-only edit preserves config_json & use_count and ignores spoofed authorName
  const metaEditRes = await handleLibraryRequest(
    new Request(`https://ep2350.fans/api/presets/${aliceCreated.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Origin: 'https://ep2350.fans', Cookie: aliceCookie },
      body: JSON.stringify({
        title: 'Alice Pack Renamed',
        description: 'Updated description',
        authorName: 'SpoofedName'
      })
    }),
    ownEnv,
    { now: () => new Date(t0 + 7000) }
  );
  assert.strictEqual(metaEditRes.status, 200);
  const metaEdited = await metaEditRes.json();
  assert.strictEqual(metaEdited.title, 'Alice Pack Renamed');
  assert.strictEqual(metaEdited.description, 'Updated description');
  assert.strictEqual(metaEdited.authorName, aliceMe.user.displayName, 'PUT must ignore client-supplied authorName');
  assert.strictEqual(metaEdited.useCount, 1, 'PUT must preserve useCount');
  assert.deepStrictEqual(metaEdited.effects, ['DELAY']);

  // Empty title rejected with 400
  const emptyTitleRes = await handleLibraryRequest(
    new Request(`https://ep2350.fans/api/presets/${aliceCreated.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Origin: 'https://ep2350.fans', Cookie: aliceCookie },
      body: JSON.stringify({ title: '   ' })
    }),
    ownEnv
  );
  assert.strictEqual(emptyTitleRes.status, 400);

  // Hardware-invalid config update rejected with 400
  const badConfigRes = await handleLibraryRequest(
    new Request(`https://ep2350.fans/api/presets/${aliceCreated.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Origin: 'https://ep2350.fans', Cookie: aliceCookie },
      body: JSON.stringify({
        title: 'Broken Update',
        configJson: onePresetPack({
          pos: 0,
          list: [{ effect: 'DELAY', time: 0.2 }, { effect: 'DELAY', time: 0.5 }, { effect: 'SAMPLE' }]
        })
      })
    }),
    ownEnv
  );
  assert.strictEqual(badConfigRes.status, 400);

  // Re-submitting identical configJson on self must NOT self-conflict with 409
  const sameConfigRes = await handleLibraryRequest(
    new Request(`https://ep2350.fans/api/presets/${aliceCreated.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Origin: 'https://ep2350.fans', Cookie: aliceCookie },
      body: JSON.stringify({ title: 'Alice Pack Same Config', configJson: alicePackV1 })
    }),
    ownEnv
  );
  assert.strictEqual(sameConfigRes.status, 200, 'Re-submitting own unchanged configJson must not return 409');

  // Updating configJson to collide with Bob's pack returns 409
  const dupConfigRes = await handleLibraryRequest(
    new Request(`https://ep2350.fans/api/presets/${aliceCreated.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Origin: 'https://ep2350.fans', Cookie: aliceCookie },
      body: JSON.stringify({ title: 'Copy Bob', configJson: bobPack })
    }),
    ownEnv
  );
  assert.strictEqual(dupConfigRes.status, 409, 'Colliding with another pack config_hash must return 409');
  assert.strictEqual((await dupConfigRes.json()).existingId, bobCreated.id);

  // Valid configJson update recalculates effects, handle/shake/lfo flags, and content_hash
  const alicePackV2 = onePresetPack(
    {
      pos: 0,
      name: 'ALICE REVERB',
      list: [{ effect: 'REVERB', time: 0.6, 'wet-level': 0.5 }, { effect: 'SAMPLE' }],
      handle: { row: 0, param: 'time', depth: 0.2 }
    },
    'ALICE PACK V2'
  );
  const configEditRes = await handleLibraryRequest(
    new Request(`https://ep2350.fans/api/presets/${aliceCreated.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Origin: 'https://ep2350.fans', Cookie: aliceCookie },
      body: JSON.stringify({ title: 'Alice Pack V2', configJson: alicePackV2 })
    }),
    ownEnv
  );
  assert.strictEqual(configEditRes.status, 200);
  const configEdited = await configEditRes.json();
  assert.deepStrictEqual(configEdited.effects, ['REVERB']);
  assert.strictEqual(configEdited.hasHandle, true);

  // 18e. DELETE /api/presets/:id security, IDOR & cascade
  assert.strictEqual(
    (
      await handleLibraryRequest(
        new Request(`https://ep2350.fans/api/presets/${aliceCreated.id}`, {
          method: 'DELETE',
          headers: { Origin: 'https://ep2350.fans' }
        }),
        ownEnv
      )
    ).status,
    401,
    'Signed-out DELETE must return 401'
  );

  assert.strictEqual(
    (
      await handleLibraryRequest(
        new Request(`https://ep2350.fans/api/presets/${aliceCreated.id}`, {
          method: 'DELETE',
          headers: { Origin: 'https://evil.example', Cookie: aliceCookie }
        }),
        ownEnv
      )
    ).status,
    403,
    'Cross-origin DELETE must return 403'
  );

  assert.strictEqual(
    (
      await handleLibraryRequest(
        new Request('https://ep2350.fans/api/presets/does-not-exist', {
          method: 'DELETE',
          headers: { Origin: 'https://ep2350.fans', Cookie: aliceCookie }
        }),
        ownEnv
      )
    ).status,
    404,
    'DELETE on nonexistent pack must return 404'
  );

  for (const [label, targetId, cookie] of [
    ['other user pack', aliceCreated.id, bobCookie],
    ['official te-* pack', 'te-dub-pack', aliceCookie],
    ['legacy NULL-owner pack', 'legacy-null-owner', aliceCookie]
  ]) {
    const res = await handleLibraryRequest(
      new Request(`https://ep2350.fans/api/presets/${targetId}`, {
        method: 'DELETE',
        headers: { Origin: 'https://ep2350.fans', Cookie: cookie }
      }),
      ownEnv
    );
    assert.strictEqual(res.status, 403, `DELETE on ${label} must return 403`);
  }

  // Owner DELETE removes preset, cascades preset_uses, and removes from GET /api/presets/mine & detail
  const delRes = await handleLibraryRequest(
    new Request(`https://ep2350.fans/api/presets/${aliceCreated.id}`, {
      method: 'DELETE',
      headers: { Origin: 'https://ep2350.fans', Cookie: aliceCookie }
    }),
    ownEnv
  );
  assert.strictEqual(delRes.status, 200);
  assert.strictEqual(delRes.headers.get('Access-Control-Allow-Origin'), null);
  assert.strictEqual(delRes.headers.get('Cache-Control'), 'no-store');
  assert.deepStrictEqual(await delRes.json(), { ok: true, id: aliceCreated.id });

  const afterDelDetail = await handleLibraryRequest(
    new Request(`https://ep2350.fans/api/presets/${aliceCreated.id}`),
    ownEnv
  );
  assert.strictEqual(afterDelDetail.status, 404, 'Deleted pack must return 404 on detail lookup');

  const remainingUses = ownSqlite
    .prepare('SELECT COUNT(*) AS c FROM preset_uses WHERE preset_id = ?')
    .get(aliceCreated.id).c;
  assert.strictEqual(remainingUses, 0, 'Deleting a pack must cascade-delete its preset_uses rows');

  const aliceMineAfterDel = await (
    await handleLibraryRequest(
      new Request('https://ep2350.fans/api/presets/mine', { headers: { Cookie: aliceCookie } }),
      ownEnv
    )
  ).json();
  assert.strictEqual(aliceMineAfterDel.total, 0);

  ownSqlite.close();
  console.log('✓ 18. Pack ownership API (GET /mine, PUT, DELETE, IDOR, CSRF & FK cascade) verified');
}

console.log('\n✅ ALL PRESETS LIBRARY API TESTS PASSED!');
