import { test, expect } from '@playwright/test';
import { nav } from './helpers';

/**
 * Production-build E2E tests against the real built `dist/` bundle, `dist/_headers`,
 * and `dist/_worker.js` served by `scripts/serve-prod-preview.mjs`.
 *
 * Catches build/bundling/CSP/routing bugs that `vite dev` cannot detect:
 *  - CSP violations blocking bundled scripts, styles, fonts, or AudioWorklet blobs
 *  - Relative `./assets/` resolution on nested routes like `/packs/<id>`
 *  - Pre-rendered `dist/guide.html` hydration and static legal pages (`/privacy/`, `/terms/`)
 *  - Built `dist/_worker.js` routing for `/api/*`, `/packs/*`, `/sitemap.xml`, and `/mcp`
 */
test.describe('Production build (dist/ + dist/_worker.js + dist/_headers)', () => {
  test('serves built routes with dist/_headers security headers and zero console/CSP/404 errors', async ({
    page,
    request
  }) => {
    const pageErrors: string[] = [];
    const cspErrors: string[] = [];
    const failedResponses: string[] = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && /content security policy|csp|refused to/i.test(msg.text())) {
        cspErrors.push(msg.text());
      }
    });
    page.on('response', (res) => {
      // Ignore optional external third-party scripts (Google Analytics / Fonts) in headless CI
      if (res.url().startsWith('http://localhost:4173') && res.status() >= 400) {
        failedResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. Static HTML routes include security headers from dist/_headers and load cleanly
    for (const route of ['/', '/library', '/editor', '/guide', '/privacy/', '/terms/']) {
      const res = await request.get(route);
      expect(res.status(), `GET ${route} status`).toBe(200);
      expect(res.headers()['x-content-type-options'], `${route} nosniff`).toBe('nosniff');
      expect(res.headers()['x-frame-options'], `${route} X-Frame-Options`).toBe('DENY');
      expect(res.headers()['content-security-policy'], `${route} CSP`).toContain("frame-ancestors 'none'");
    }

    // 2. Worker internal files and unknown paths stay 404
    for (const blocked of ['/_worker.js', '/_headers', '/.assetsignore', '/does-not-exist']) {
      const res = await request.get(blocked);
      expect(res.status(), `GET ${blocked} must be 404`).toBe(404);
    }

    // 3. Hydrate the built app on / and navigate to /editor and pre-rendered /guide
    await page.goto('/');
    await expect(page.getByTestId('library-view')).toBeVisible();
    await expect(page.getByTestId('packs').locator('article').filter({ hasText: 'By Teenage Engineering' })).toHaveCount(3);

    await page.goto('/guide');
    await expect(page.getByTestId('help-view')).toBeVisible();
    await expect(page.locator('#fx-delay')).toBeVisible();
    await page.getByRole('button', { name: 'Open library' }).click();
    await expect(page.getByTestId('library-view')).toBeVisible();

    await page.goto('/privacy/');
    await expect(page.locator('h1')).toContainText(/privacy/i);
    await page.goto('/terms/');
    await expect(page.locator('h1')).toContainText(/terms/i);

    expect(pageErrors, 'Uncaught page errors').toEqual([]);
    expect(cspErrors, 'CSP violations').toEqual([]);
    expect(failedResponses, 'Failed same-origin asset requests').toEqual([]);
  });

  test('built dist/_worker.js serves discovery files, MCP, auth, pack upload, SSR /packs/<id>, and dynamic sitemap', async ({
    page,
    request
  }) => {
    const failedResponses: string[] = [];
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.url().startsWith('http://localhost:4173') && res.status() >= 400) {
        failedResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. Discovery files & MCP initialize through built Worker
    const [robots, llms, llmsFull, health, cfg] = await Promise.all([
      request.get('/robots.txt'),
      request.get('/llms.txt'),
      request.get('/llms-full.txt'),
      request.get('/api/health'),
      request.get('/api/config')
    ]);
    expect(robots.status()).toBe(200);
    expect(await robots.text()).toContain('Sitemap:');
    expect(llms.status()).toBe(200);
    expect(llmsFull.status()).toBe(200);
    expect((await health.json()).ok).toBe(true);
    expect((await cfg.json()).authConfigured).toBe(true);

    const mcpRes = await request.post('/mcp', {
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      data: {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'prod-e2e', version: '1.0.0' } }
      }
    });
    expect(mcpRes.status()).toBe(200);
    expect((await mcpRes.json()).result.capabilities.tools).toBeTruthy();

    // 2. Real OTP sign-in and pack submission through dist/_worker.js
    const tag = Date.now().toString(36);
    const email = `prod-${tag}@example.com`;
    const packName = `PROD PACK ${tag.toUpperCase()}`;

    await page.goto('/');
    await page.getByRole('button', { name: 'New pack', exact: true }).click();
    await page.getByPlaceholder('PACK NAME').fill(packName);
    await page.getByPlaceholder('PRESET NAME').fill('PROD ECHO');
    await page.getByRole('button', { name: /ADD EFFECT/i }).first().click();
    await page.getByRole('button', { name: /DELAY/i }).first().click();

    await page.getByRole('button', { name: 'Submit to library' }).click();
    const dialog = page.getByTestId('submit-pack-dialog');
    await dialog.getByLabel('Email').fill(email);
    await dialog.getByRole('button', { name: 'Send code' }).click();
    await expect(dialog.getByTestId('auth-step-code')).toBeVisible();

    const otpRes = await request.get(`/__dev/last-otp?email=${encodeURIComponent(email)}`);
    expect(otpRes.status()).toBe(200);
    const { code } = (await otpRes.json()) as { code: string };

    await dialog.getByLabel('6-digit code').fill(code);
    await dialog.getByRole('button', { name: 'Verify' }).click();
    await expect(dialog.getByTestId('auth-signed-in-bar')).toContainText(email);
    await expect(dialog.getByTestId('auth-username')).toContainText(/[A-Z][a-z]+-[A-Z][a-z]+-\d{4}/);
    await expect(dialog.getByLabel('Author')).toHaveCount(0);

    await dialog.getByRole('button', { name: 'Submit' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('toast')).toContainText(/submitted to the library/i);

    // Find the created pack id from real GET /api/presets
    const listRes = await request.get(`/api/presets?q=${encodeURIComponent(tag)}`);
    const list = (await listRes.json()) as { items: Array<{ id: string; title: string }> };
    expect(list.items.length).toBeGreaterThanOrEqual(1);
    const createdId = list.items[0].id;

    // 3. Dynamic /sitemap.xml includes the new pack page
    const sitemapRes = await request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    expect(await sitemapRes.text()).toContain(`/packs/${createdId}</loc>`);

    // 4. SSR /packs/<id> renders cleanly AND loads all relative ./assets/* files via <base href="/" />
    const ssrRes = await request.get(`/packs/${createdId}`);
    expect(ssrRes.status()).toBe(200);
    expect(ssrRes.headers()['x-frame-options']).toBe('DENY');
    expect(await ssrRes.text()).toContain('<base href="/" />');

    await page.goto(`/packs/${createdId}`);
    await expect(page.getByPlaceholder('PACK NAME')).toHaveValue(packName);
    await expect(page).toHaveURL(/\/editor$/);
    await nav(page, 'LIBRARY');
    await expect(page.getByTestId('library-view')).toBeVisible();

    expect(pageErrors, 'Uncaught page errors on production build').toEqual([]);
    expect(failedResponses, 'Failed same-origin asset requests (check <base href="/"> on /packs/<id>)').toEqual([]);
  });
});
