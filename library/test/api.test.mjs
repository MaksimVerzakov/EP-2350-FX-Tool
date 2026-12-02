import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildLibraryWorker } from '../../scripts/build-library-worker.mjs';
import { generateOfficialSeedSql } from '../../scripts/seed-library-sql.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const MIGRATIONS_DIR = path.join(ROOT_DIR, 'library/migrations');

/**
 * Minimal Cloudflare D1 adapter backed by Node's built-in `node:sqlite` DatabaseSync.
 * Executes all SQL migrations in order and the parameterized SQL statements used in production.
 */
function createSqliteD1Adapter() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  const migrationFiles = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const file of migrationFiles) {
    sqlite.exec(fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  }

  const makeStatement = (query, boundValues = []) => ({
    bind(...values) {
      return makeStatement(query, values);
    },
    async first(colName) {
      const stmt = sqlite.prepare(query);
      const row = stmt.get(...boundValues);
      if (!row) return null;
      if (colName) return row[colName] ?? null;
      return { ...row };
    },
    async run() {
      const stmt = sqlite.prepare(query);
      const info = stmt.run(...boundValues);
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
      const stmt = sqlite.prepare(query);
      const rows = stmt.all(...boundValues).map((r) => ({ ...r }));
      return {
        results: rows,
        success: true,
        meta: { changes: 0 }
      };
    }
  });

  return {
    sqlite,
    db: {
      prepare(query) {
        return makeStatement(query);
      },
      async batch(statements) {
        const out = [];
        for (const stmt of statements) {
          out.push(await stmt.run());
        }
        return out;
      }
    }
  };
}

console.log('=== RUNNING EP-2350 PRESETS LIBRARY API TEST SUITE ===\n');

// 1. Bundle the actual Cloudflare Worker and import it
const { workerPath } = await buildLibraryWorker();
assert.ok(fs.existsSync(workerPath), 'library/dist/_worker.js must exist');
assert.ok(
  fs.existsSync(path.join(path.dirname(workerPath), '.assetsignore')),
  'library/dist/.assetsignore must exist'
);

const workerMod = await import(`${pathToFileURL(workerPath).href}?t=${Date.now()}`);
const worker = workerMod.default;
const handleLibraryRequest = workerMod.handleLibraryRequest;
assert.strictEqual(typeof worker.fetch, 'function', 'Worker must export default.fetch');
assert.strictEqual(typeof handleLibraryRequest, 'function', 'Worker must export handleLibraryRequest');

const { db, sqlite } = createSqliteD1Adapter();

// The library only takes whole packs (one config.json); wrap test presets in one-preset packs.
const onePresetPack = (preset, name = 'TEST PACK') => JSON.stringify({ name, presets: [preset] });
const tinyPack = onePresetPack({ pos: 0, list: [{ effect: 'DIST', amount: 10, mix: 0.5 }] });
const baseEnv = {
  DB: db,
  FX_TOOL_URL: 'https://ep2350.fans',
  ALLOW_UNVERIFIED_UPLOADS: 'true',
  USE_HASH_SALT: 'test-salt'
};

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
  assert.strictEqual(cfgJson.fxToolUrl, baseEnv.FX_TOOL_URL);
  console.log('✓ 1. Health check, /api/config & CORS preflight verified');
}

// 3. Turnstile fail-closed & verification behavior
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
  assert.strictEqual(resNoSecret.status, 503, 'Must fail closed when TURNSTILE_SECRET_KEY is missing');

  const turnstileEnv = { DB: db, TURNSTILE_SECRET_KEY: 'secret-test-key' };
  const resMissingToken = await handleLibraryRequest(
    new Request('https://library.example/api/presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'No Token', configJson: tinyPack })
    }),
    turnstileEnv
  );
  assert.strictEqual(resMissingToken.status, 403, 'Missing Turnstile token must return 403');

  const resFailedVerify = await handleLibraryRequest(
    new Request('https://library.example/api/presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Bad Token',
        turnstileToken: 'bad-token',
        configJson: tinyPack
      })
    }),
    turnstileEnv,
    {
      fetchImpl: async () =>
        new Response(JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }), { status: 200 })
    }
  );
  assert.strictEqual(resFailedVerify.status, 403, 'Failed Turnstile challenge must return 403');
  console.log('✓ 2. Turnstile fail-closed & challenge rejection verified');
}

// 4. Upload a one-preset pack (with Turnstile success), auto-extracted effects & modulations
let preset1Id = '';
let preset1ShareUrl = '';
{
  const turnstileEnv = { DB: db, TURNSTILE_SECRET_KEY: 'secret-test-key', FX_TOOL_URL: baseEnv.FX_TOOL_URL };
  let verifyCalled = false;
  const res = await handleLibraryRequest(
    new Request('https://library.example/api/presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.10' },
      body: JSON.stringify({
        title: 'Dub Echo Scream',
        description: 'Classic tape echo with handle feedback swell',
        authorName: 'DubMaster',
        turnstileToken: 'valid-token',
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
    turnstileEnv,
    {
      now: () => new Date('2026-11-28T01:00:00Z'),
      fetchImpl: async (url, init) => {
        verifyCalled = true;
        assert.ok(String(url).includes('siteverify'));
        assert.ok(String(init.body).includes('secret=secret-test-key'));
        assert.ok(String(init.body).includes('response=valid-token'));
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
    }
  );

  assert.strictEqual(verifyCalled, true, 'Turnstile Siteverify must be called');
  assert.strictEqual(res.status, 201);
  const created = await res.json();
  preset1Id = created.id;
  preset1ShareUrl = created.fxToolUrl;

  assert.strictEqual(created.type, 'pack');
  assert.strictEqual(created.title, 'Dub Echo Scream');
  assert.strictEqual(created.authorName, 'DubMaster');
  assert.deepStrictEqual(created.effects, ['DELAY', 'REVERB'], 'Default trailing SAMPLE must not pollute effect tags');
  assert.strictEqual(created.hasHandle, true);
  assert.strictEqual(created.hasShake, false);
  assert.strictEqual(created.hasLfo, true);
  assert.strictEqual(created.useCount, 0);
  assert.ok(created.shareHash.startsWith('#pack='));
  assert.ok(created.fxToolUrl.startsWith('https://ep2350.fans/#pack='));
  console.log(`✓ 3. Pack upload & metadata extraction verified (id=${preset1Id})`);
}

// 5. Duplicate upload detection (409 Conflict)
{
  const dupRes = await handleLibraryRequest(
    new Request('https://library.example/api/presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Duplicate Attempt',
        shareUrl: preset1ShareUrl
      })
    }),
    baseEnv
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
      headers: { 'Content-Type': 'application/json' },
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
    baseEnv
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
      headers: { 'Content-Type': 'application/json' },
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
  assert.strictEqual(createdPack.authorName, 'Anonymous');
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
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }),
      baseEnv
    );
    assert.strictEqual(lone.status, 400, `${body.title}: single presets must be refused`);
    assert.match((await lone.json()).error, /only takes whole packs/);
  }

  const res = await handleLibraryRequest(
    new Request('https://library.example/api/presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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

  // Verified filter: website shows all packs, while ?verified=1 exposes only approved packs (for MCP)
  assert.strictEqual(detail.verified, false, 'Community uploads default to verified=false');
  const verifiedEmpty = await (
    await worker.fetch(new Request('https://library.example/api/presets?verified=1'), baseEnv)
  ).json();
  assert.strictEqual(verifiedEmpty.total, 0);
  assert.strictEqual(verifiedEmpty.libraryTotal, 0);
  assert.deepStrictEqual(verifiedEmpty.items, []);
  const unverifiedDetailRes = await worker.fetch(
    new Request(`https://library.example/api/presets/${preset1Id}?verified=1`),
    baseEnv
  );
  assert.strictEqual(unverifiedDetailRes.status, 404, '?verified=1 detail must hide unverified packs');

  // Approving one pack makes it visible to ?verified=1 while leaving other community packs hidden from it
  sqlite.prepare('UPDATE presets SET verified = 1 WHERE id = ?').run(preset2Id);
  const verifiedOne = await (
    await worker.fetch(new Request('https://library.example/api/presets?verified=1'), baseEnv)
  ).json();
  assert.strictEqual(verifiedOne.total, 1);
  assert.strictEqual(verifiedOne.libraryTotal, 1);
  assert.strictEqual(verifiedOne.items[0].id, preset2Id);
  assert.strictEqual(verifiedOne.items[0].verified, true);
  const verifiedDetailRes = await worker.fetch(
    new Request(`https://library.example/api/presets/${preset2Id}?verified=1`),
    baseEnv
  );
  assert.strictEqual(verifiedDetailRes.status, 200);
  assert.strictEqual((await verifiedDetailRes.json()).verified, true);
  // Website (without ?verified=1) still shows all 3 packs
  const websiteAll = await (
    await worker.fetch(new Request('https://library.example/api/presets'), baseEnv)
  ).json();
  assert.strictEqual(websiteAll.total, 3);
  console.log('✓ 9. Listing, filtering, search, sorting, verified-only filter & detail endpoints verified');
}

// 10. Dynamic SEO & GEO endpoints (/robots.txt, /sitemap.xml, /llms.txt) and HTML metadata enrichment
{
  const libraryOrigin = 'https://library.ep2350.fans';
  const rawIndexHtml = fs.readFileSync(path.join(ROOT_DIR, 'library/index.html'), 'utf8');
  const seoEnv = {
    ...baseEnv,
    LIBRARY_URL: libraryOrigin,
    ASSETS: {
      async fetch() {
        return new Response(rawIndexHtml, {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' }
        });
      }
    }
  };

  // Static OG image must exist and be a valid PNG
  const ogBytes = fs.readFileSync(path.join(ROOT_DIR, 'library/public/og-image.png'));
  assert.deepStrictEqual([...ogBytes.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], 'library/public/og-image.png must be a valid PNG');

  // /robots.txt
  const robotsRes = await worker.fetch(new Request(`${libraryOrigin}/robots.txt`), seoEnv);
  assert.strictEqual(robotsRes.status, 200);
  const robotsText = await robotsRes.text();
  for (const agent of ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'ClaudeBot']) {
    assert.ok(robotsText.includes(`User-agent: ${agent}`), `library robots.txt must welcome ${agent}`);
  }
  assert.ok(robotsText.includes(`Sitemap: ${libraryOrigin}/sitemap.xml`));

  // /sitemap.xml dynamically includes homepage and D1 packs
  const sitemapRes = await worker.fetch(new Request(`${libraryOrigin}/sitemap.xml`), seoEnv);
  assert.strictEqual(sitemapRes.status, 200);
  assert.ok((sitemapRes.headers.get('content-type') || '').includes('application/xml'));
  const sitemapXml = await sitemapRes.text();
  assert.ok(sitemapXml.includes(`<loc>${libraryOrigin}/</loc>`));
  assert.ok(sitemapXml.includes(`<loc>${libraryOrigin}/?preset=${preset1Id}</loc>`));
  assert.ok(sitemapXml.includes(`<loc>${libraryOrigin}/?preset=${preset2Id}</loc>`));
  const lastmods = [...sitemapXml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]);
  assert.ok(lastmods.length >= 2, 'sitemap.xml must include <lastmod> dates for packs');
  for (const d of lastmods) {
    assert.match(d, /^20\d{2}-\d{2}-\d{2}$/, `sitemap <lastmod> must be YYYY-MM-DD (got ${d})`);
  }

  // /llms.txt dynamically lists published packs & API endpoints
  const llmsRes = await worker.fetch(new Request(`${libraryOrigin}/llms.txt`), seoEnv);
  assert.strictEqual(llmsRes.status, 200);
  const llmsTxt = await llmsRes.text();
  assert.ok(llmsTxt.startsWith('# EP-2350 Presets Library'));
  assert.ok(llmsTxt.includes(`${libraryOrigin}/api/presets`));
  assert.ok(llmsTxt.includes(`${baseEnv.FX_TOOL_URL}/guide.html`));
  assert.ok(llmsTxt.includes(`${libraryOrigin}/?preset=${preset1Id}`));

  // Homepage / enriches <noscript> with featured packs from D1
  const homeRes = await worker.fetch(new Request(`${libraryOrigin}/`), seoEnv);
  assert.strictEqual(homeRes.status, 200);
  const homeHtml = await homeRes.text();
  assert.ok(homeHtml.includes('Featured Community Packs'), 'Homepage <noscript> must include featured packs');
  assert.ok(homeHtml.includes(`${libraryOrigin}/?preset=${preset1Id}`), 'Homepage <noscript> must link packs');

  // Shared pack URL /?preset=<id> rewrites title, canonical, OG, Twitter, JSON-LD, and <noscript>
  const packPageRes = await worker.fetch(new Request(`${libraryOrigin}/?preset=${preset1Id}`), seoEnv);
  assert.strictEqual(packPageRes.status, 200);
  const packHtml = await packPageRes.text();
  assert.ok(packHtml.includes(`<link rel="canonical" href="${libraryOrigin}/?preset=${preset1Id}" />`));
  assert.ok(packHtml.includes(`<meta property="og:url" content="${libraryOrigin}/?preset=${preset1Id}" />`));
  assert.ok(packHtml.includes('— EP-2350 Presets Library</title>'));
  assert.ok(packHtml.includes('Open this pack in EP-2350 FX Tool'));
  const ldMatch = packHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(ldMatch, 'Pack HTML must include JSON-LD');
  const packLd = JSON.parse(ldMatch[1]);
  assert.strictEqual(packLd['@type'], 'CreativeWork');
  assert.strictEqual(packLd.url, `${libraryOrigin}/?preset=${preset1Id}`);

  console.log('✓ 10. Dynamic SEO & GEO (/robots.txt, /sitemap.xml, /llms.txt & pack HTML injection) verified');
}

sqlite.close();

// 11. Official packs D1 seed SQL executes cleanly & idempotently
{
  const { sqlite: seedSqlite, db: seedDb } = createSqliteD1Adapter();
  const sql = generateOfficialSeedSql(1700000000000);
  seedSqlite.exec(sql);
  // Running twice must be idempotent (INSERT OR IGNORE)
  seedSqlite.exec(sql);
  const res = await worker.fetch(new Request('https://library.example/api/presets?verified=1'), {
    DB: seedDb,
    FX_TOOL_URL: baseEnv.FX_TOOL_URL
  });
  const body = await res.json();
  assert.strictEqual(body.total, 3, 'Seed SQL must insert 3 official packs marked verified=1');
  assert.ok(body.items.every((p) => p.verified === true), 'All seeded official packs must be verified');
  seedSqlite.close();
  console.log('✓ 11. Official packs D1 seed SQL idempotency verified');
}

console.log('\n✅ ALL PRESETS LIBRARY API TESTS PASSED!');
