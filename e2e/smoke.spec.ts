import { test, expect, type Page } from '@playwright/test';
import { nav, openPack } from './helpers';

/** '/' opens the Library; most checks here are about the editor with the default pack. */
const gotoEditor = async (page: Page) => {
  await page.goto('/');
  await nav(page, 'EDITOR');
};

test.describe('EP-2350 FX Tool Smoke Tests', () => {
  test('loads application and displays initial official pack', async ({ page }) => {
    await page.goto('/');

    // Check title and top banner branding
    await expect(page).toHaveTitle(/EP-2350 FX Tool — Unofficial/i);
    // Teenage Engineering's terms: never look like their product
    await expect(page.getByTestId('app-disclaimer')).toContainText('Not made by, affiliated with or endorsed by Teenage Engineering');
    await expect(page.getByText('EP', { exact: true })).toBeVisible();
    await expect(page.getByText('TOOL', { exact: true })).toBeVisible();

    // Opens on the Library with the official packs; the editor holds BROKEN RADIO PACK
    await expect(page.getByTestId('library-view')).toBeVisible();
    await expect(page.getByTestId('packs').locator('article').filter({ hasText: 'By Teenage Engineering' })).toHaveCount(3);
    // Nothing saved yet: no YOUR PACKS section
    await expect(page.getByTestId('your-packs')).toHaveCount(0);
    await nav(page, 'EDITOR');
    const packInput = page.getByPlaceholder('PACK NAME');
    await expect(packInput).toHaveValue('BROKEN RADIO PACK');
  });

  test('serves SEO and GEO discovery endpoints', async ({ request, page }) => {
    const robots = await request.get('/robots.txt');
    expect(robots.status()).toBe(200);
    expect(await robots.text()).toContain('Sitemap: https://ep2350.fans/sitemap.xml');

    const sitemap = await request.get('/sitemap.xml');
    expect(sitemap.status()).toBe(200);
    const sitemapText = await sitemap.text();
    expect(sitemapText).toContain('<loc>https://ep2350.fans/</loc>');
    expect(sitemapText).toContain('<loc>https://ep2350.fans/guide</loc>');

    const llms = await request.get('/llms.txt');
    expect(llms.status()).toBe(200);
    expect(await llms.text()).toContain('# EP-2350 FX Tool');

    const llmsFull = await request.get('/llms-full.txt');
    expect(llmsFull.status()).toBe(200);
    expect(await llmsFull.text()).toContain('# EP-2350 format guide');

    const ogImage = await request.get('/og-image.png');
    expect(ogImage.status()).toBe(200);
    expect(ogImage.headers()['content-type']).toContain('image/png');

    await page.goto('/guide');
    await expect(page).toHaveTitle(/EP-2350 FX Tool Guide/i);
    await expect(page.getByRole('heading', { name: 'EP-2350 FX Tool guide' })).toBeVisible();
    await expect(page.locator('#fx-delay')).toBeVisible();
    await expect(page.locator('#fx-equaliser')).toBeVisible();
    await expect(page.locator('#bus')).toBeVisible();
    await expect(page.locator('#connect')).toBeVisible();
  });

  test('can switch between official Teenage Engineering packs', async ({ page }) => {
    await page.goto('/');

    const packInput = page.getByPlaceholder('PACK NAME');

    // Each card lists its four presets with their notes
    const dub = page.getByTestId('packs').locator('article').filter({ hasText: 'By Teenage Engineering' }).filter({ hasText: 'DUB PACK' });
    await expect(dub.getByRole('list', { name: /Presets in/ }).locator('li')).toHaveCount(4);
    await expect(dub).toContainText('SPACE ECHO');

    // VIEW IN EDITOR opens DUB PACK
    await openPack(page, /DUB PACK/);
    await expect(page.getByRole('button', { name: 'EDITOR', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(packInput).toHaveValue('DUB PACK');

    // Preset 1 in DUB PACK should be SPACE ECHO
    await expect(page.getByPlaceholder('PRESET NAME')).toHaveValue('SPACE ECHO');

    // Switch to MYSTERIOUS PACK
    await openPack(page, /MYSTERIOUS PACK/);
    await expect(packInput).toHaveValue('MYSTERIOUS PACK');

    // Preset 1 in MYSTERIOUS PACK should be MANUAL PITCHER
    await expect(page.getByPlaceholder('PRESET NAME')).toHaveValue('MANUAL PITCHER');

    // Start an empty pack via NEW PACK
    await nav(page, 'LIBRARY');
    await page.getByRole('button', { name: 'New pack', exact: true }).click();
    await expect(packInput).toHaveValue('NEW PACK');
    await expect(page.getByPlaceholder('PRESET NAME')).toHaveValue('PRESET 1');
  });

  test('can switch between FX and TING themes', async ({ page }) => {
    await page.goto('/');

    const tingButton = page.getByRole('button', { name: 'TING', exact: true });
    const fxButton = page.getByRole('button', { name: 'FX', exact: true });

    await tingButton.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'ting');

    await fxButton.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'fx');
  });

  test('exports valid config.json that matches official structure', async ({ page }) => {
    await gotoEditor(page);

    // Set up download listener
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download config.json' }).click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe('config.json');

    // Read exported json and verify structure
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    const content = Buffer.concat(chunks).toString('utf8');
    const parsed = JSON.parse(content);

    expect(parsed).toHaveProperty('name', 'BROKEN RADIO PACK');
    expect(parsed).toHaveProperty('presets');
    expect(parsed.presets).toHaveLength(4);
    expect(parsed.presets[0]).toHaveProperty('pos', 0);
    expect(parsed.presets[0]).toHaveProperty('name', 'WALKIE TALKIE');
  });

  test('edits knob numeric inputs accurately (including 1% and clamping) and resets on double-click', async ({ page }) => {
    await gotoEditor(page);

    // In WALKIE TALKIE (Preset 1), DIST has WET MIX (default 50%)
    const mixKnobGroup = page.locator('div[title^="WET MIX:"]').first();
    const mixInput = mixKnobGroup.locator('input[type="text"]');
    await expect(mixInput).toHaveValue('50%');

    // Type 1 and press Enter -> must become 1% (not 100%)
    await mixInput.click();
    await mixInput.fill('1');
    await mixInput.press('Enter');
    await expect(mixInput).toHaveValue('1%');

    // Type 999 and press Enter -> must clamp to 100%
    await mixInput.click();
    await mixInput.fill('999');
    await mixInput.press('Enter');
    await expect(mixInput).toHaveValue('100%');

    // Double-click dial cap to reset to default (50%)
    const dialCap = mixKnobGroup.locator('.cursor-ns-resize');
    await dialCap.dblclick();
    await expect(mixInput).toHaveValue('50%');
  });

  test('top nav switches the whole view, and the HELP tab shows the whole guide at /guide', async ({ page }) => {
    await page.goto('/');
    const tabs = page.getByRole('navigation', { name: 'Main' });
    await expect(tabs.getByRole('button', { name: 'LIBRARY' })).toHaveAttribute('aria-current', 'page');
    await expect(tabs.getByRole('button', { name: 'SAMPLES' })).toBeDisabled();

    await tabs.getByRole('button', { name: 'EDITOR' }).click();
    await expect(tabs.getByRole('button', { name: 'EDITOR' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('library-view')).toHaveCount(0);
    await expect(page.getByTestId('pack-header')).toBeVisible();
    await expect(page.getByPlaceholder('PRESET NAME')).toHaveValue('WALKIE TALKIE');

    // The pack header is one block on the FX card: name, then download, submit and save
    const header = page.getByTestId('pack-header');
    await expect(header.getByRole('button', { name: 'Download config.json' })).toBeVisible();
    await expect(header.getByRole('button', { name: 'Submit to library' })).toBeVisible();
    await expect(header.getByRole('button', { name: 'Save to the mic' })).toBeDisabled();

    // HELP is a 4th tab with the same header style; it holds the whole guide, at /guide
    await tabs.getByRole('button', { name: 'HELP' }).click();
    await expect(tabs.getByRole('button', { name: 'HELP' })).toHaveAttribute('aria-current', 'page');
    await expect(page).toHaveURL(/\/guide$/);
    await expect(page).toHaveTitle(/EP-2350 FX Tool Guide/i);
    const help = page.getByTestId('help-view');
    await expect(help.getByRole('heading', { name: 'Help', level: 1 })).toBeVisible();
    await expect(help.locator('#fx-reverb')).toContainText('REVERB');
    await expect(help.getByTestId('mcp-url').locator('code')).toHaveText(/^http:\/\/[^/]+\/mcp$/);
    await expect(help.getByRole('button', { name: 'Needs the mic' })).toBeDisabled();

    // Contents float beside the guide: links scroll within it, keep the HELP tab and mark the section
    const contents = page.getByTestId('help-contents');
    await contents.getByRole('link', { name: /AI design/ }).click();
    await expect(page).toHaveURL(/\/guide#mcp$/);
    await expect(help.locator('#mcp')).toBeInViewport();
    await expect(contents).toBeInViewport();
    await expect(contents.locator('[aria-current="location"]')).toContainText('AI design');
    await expect(tabs.getByRole('button', { name: 'HELP' })).toHaveAttribute('aria-current', 'page');

    // Buttons in the guide jump to their tab
    await help.getByRole('button', { name: 'Open library' }).click();
    await expect(page.getByTestId('library-view')).toBeVisible();
    await expect(page).toHaveURL(/\/library$/);
    await expect(page).not.toHaveTitle(/Guide/);
  });

  test('each view has its own address, and Back returns to the previous view', async ({ page }) => {
    // The app root is the Library's home page and keeps its address
    await page.goto('/');
    await expect(page).toHaveURL(/:\d+\/$/);
    await nav(page, 'EDITOR');
    await expect(page).toHaveURL(/\/editor$/);
    await nav(page, 'HELP');
    await expect(page).toHaveURL(/\/guide$/);
    await page.goBack();
    await expect(page.getByTestId('pack-header')).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId('library-view')).toBeVisible();
    await page.goForward();
    await page.goForward();
    await expect(page.getByTestId('help-view')).toBeVisible();

    // /guide and its sections open directly, also after a reload
    await page.goto('/guide#limits');
    await expect(page.getByTestId('help-view')).toBeVisible();
    await expect(page.locator('#limits')).toBeInViewport();
    await page.reload();
    await expect(page.getByTestId('help-view')).toBeVisible();

    // A view's address opens it directly, also after a reload
    await page.goto('/editor');
    await expect(page.getByTestId('pack-header')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('pack-header')).toBeVisible();
    await page.goto('/library');
    await expect(page.getByTestId('library-view')).toBeVisible();

    // An old #/view address opens its tab and moves to the path
    await page.goto('/#/editor');
    await expect(page.getByTestId('pack-header')).toBeVisible();
    await expect(page).toHaveURL(/\/editor$/);

    // SAMPLES needs the mic, so its address falls back to the Library
    await page.goto('/samples');
    await expect(page.getByTestId('library-view')).toBeVisible();
    await expect(page).toHaveURL(/\/library$/);
  });

  test('switches between BUS 1 and BUS 2 using the 3D bus switcher with FX counts underneath', async ({ page }) => {
    await gotoEditor(page);

    const busGroup = page.getByRole('group', { name: 'Bus selector' });
    const bus1Btn = busGroup.getByRole('button', { name: 'BUS 1', exact: true });
    const bus2Btn = busGroup.getByRole('button', { name: 'BUS 2', exact: true });
    await expect(bus1Btn).toHaveAttribute('aria-pressed', 'true');
    await expect(bus2Btn).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('[id^="effect-card-"].te-card-3d').first()).toBeVisible();

    await bus2Btn.click();
    await expect(bus2Btn).toHaveAttribute('aria-pressed', 'true');
    await expect(bus1Btn).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByText('NO EFFECTS IN BUS 2')).toBeVisible();
  });

  test('phone layout: top blocks at FX card width, stacked header, tall FX board', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await gotoEditor(page);

    // No version number in the banner
    await expect(page.getByText(/^V \d+\.\d+/)).toHaveCount(0);

    // Logo, nav and the connector line up with the FX card's face
    const boxes = await page.evaluate(() =>
      [
        document.querySelector('[aria-label="Theme selector"]')!.closest('.h-\\[76px\\]')!,
        document.querySelector('nav[aria-label="Main"]')!,
        document.querySelector('[data-testid="device-connector"] > div.border')!
      ].map((el) => {
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.x), y: Math.round(r.y), r: Math.round(r.right) };
      })
    );
    const card = await page.locator('.te-ledger-card').first().boundingBox();
    const [left, right] = [Math.round(card!.x), Math.round(card!.x + card!.width)];
    expect(boxes[0]).toMatchObject({ x: left, r: right });
    expect(boxes[1]).toMatchObject({ x: left, r: right });
    expect(boxes[2]).toMatchObject({ x: left, r: right });

    // Pack header buttons stay on one line
    for (const name of ['Submit to library', 'Save to the mic']) {
      expect(Math.round((await page.getByRole('button', { name }).boundingBox())!.height)).toBe(28);
    }

    // Header: full-width preset selector with the notes field on its own row below
    const selector = await page.getByRole('group', { name: 'Preset selector' }).boundingBox();
    const notes = await page.getByPlaceholder('PRESET NOTES / COMMENT...').boundingBox();
    expect(selector!.width).toBeGreaterThan(card!.width - 40);
    expect(notes!.y).toBeGreaterThan(selector!.y + selector!.height);

    // The FX board grows with its effects instead of the fixed desktop height
    expect(card!.height).toBeGreaterThan(900);
  });

  test('effect arrows show tooltips, and imports report through the in-app toast instead of alert()', async ({ page }) => {
    const dialogs: string[] = [];
    page.on('dialog', (d) => { dialogs.push(d.message()); void d.dismiss(); });
    await gotoEditor(page);

    const later = page.getByRole('button', { name: 'Move later in signal path' }).first();
    await later.hover();
    const tip = page.getByRole('tooltip');
    await expect(tip).toHaveText('Move later in chain');
    const [tipBox, btnBox] = [await tip.boundingBox(), await later.boundingBox()];
    expect(tipBox!.y + tipBox!.height).toBeLessThanOrEqual(btnBox!.y);
    await page.mouse.move(0, 0);
    await expect(tip).toHaveCount(0);

    await nav(page, 'LIBRARY');
    const input = page.getByTestId('library-view').locator('input[type="file"]');
    await input.setInputFiles({ name: 'config.json', mimeType: 'application/json', buffer: Buffer.from('{ not json') });
    const toast = page.getByTestId('toast');
    await expect(toast).toHaveAttribute('data-kind', 'error');
    await expect(toast).toContainText('IMPORT FAILED', { ignoreCase: true });
    await page.getByRole('button', { name: 'Close message' }).click();
    await expect(toast).toHaveCount(0);
    expect(dialogs).toEqual([]);
  });
});
