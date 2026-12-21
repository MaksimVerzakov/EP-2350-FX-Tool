import { test, expect, type Page, type Locator } from '@playwright/test';

const yourPacks = (page: Page) => page.getByTestId('your-packs');
const storedPacks = (page: Page) => page.evaluate(() => localStorage.getItem('ep2350_user_packs') ?? '');
const toLibrary = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'LIBRARY' }).click();
const toEditor = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'EDITOR' }).click();
const card = (scope: Locator, name: string | RegExp) =>
  scope.locator('article').filter({ has: scope.page().getByRole('heading', { name, exact: typeof name === 'string' }) });
const newPack = async (page: Page) => {
  await toLibrary(page);
  await page.getByRole('button', { name: 'New pack', exact: true }).click();
};
const openPack = async (page: Page, name: string | RegExp, scope: Locator = page.getByTestId('library-view')) => {
  await toLibrary(page);
  await card(scope, name).getByRole('button', { name: 'View in editor' }).click();
};

const sharedPackJson = JSON.stringify({
  name: 'MCP SHARED PACK',
  presets: [
    { pos: 0, name: 'SHARED ONE', list: [{ effect: 'DELAY', time: 0.3, echo: 0.4 }, { effect: 'SAMPLE' }] },
    { pos: 1, name: 'SHARED TWO', list: [{ effect: 'REVERB', time: 0.6 }, { effect: 'SAMPLE' }] },
    { pos: 2, name: 'SHARED THREE', list: [{ effect: 'DIST', amount: 8, mix: 0.4 }, { effect: 'SAMPLE' }] },
    { pos: 3, name: 'SHARED FOUR', list: [{ effect: 'RING', frequency: 440, mix: 0.5 }, { effect: 'SAMPLE' }] }
  ]
});
const packHash = `#pack=${Buffer.from(sharedPackJson).toString('base64url')}`;

test.describe('YOUR PACKS', () => {
  test('NEW PACK adds packs that persist across reloads', async ({ page }) => {
    await page.goto('/');
    const packName = page.getByPlaceholder('PACK NAME');

    await expect(yourPacks(page)).toHaveCount(0);
    await newPack(page);
    await packName.fill('FIRST MINE');

    await newPack(page);
    await packName.fill('SECOND MINE');

    await toLibrary(page);
    await expect(card(yourPacks(page), 'FIRST MINE')).toBeVisible();
    await expect(card(yourPacks(page), 'SECOND MINE')).toBeVisible();

    await expect.poll(() => storedPacks(page)).toContain('SECOND MINE');
    await page.reload();
    await toEditor(page);
    await expect(packName).toHaveValue('SECOND MINE');
    await openPack(page, 'FIRST MINE', yourPacks(page));
    await expect(packName).toHaveValue('FIRST MINE');
  });

  test('a pack link lands in YOUR PACKS once, even after reloading', async ({ page }) => {
    await page.goto(`/${packHash}`);
    await expect(page.getByPlaceholder('PACK NAME')).toHaveValue('MCP SHARED PACK');
    await expect.poll(() => page.evaluate(() => window.location.pathname + window.location.hash)).toBe('/editor');
    await expect.poll(() => storedPacks(page)).toContain('MCP SHARED PACK');

    await page.reload();
    await page.goto(`/${packHash}`);
    await toLibrary(page);
    await expect(card(yourPacks(page), 'MCP SHARED PACK')).toHaveCount(1);
  });

  test('a preset link becomes its own pack named after the preset', async ({ page }) => {
    const preset = { pos: 2, name: 'LINKED PRESET', list: [{ effect: 'DELAY', time: 0.1 }, { effect: 'SAMPLE' }] };
    await page.goto(`/#preset=${Buffer.from(JSON.stringify(preset)).toString('base64url')}&slot=2`);
    await expect(page.getByPlaceholder('PACK NAME')).toHaveValue('LINKED PRESET');
    await expect(page.getByPlaceholder('PRESET NAME')).toHaveValue('LINKED PRESET');
    await toLibrary(page);
    await expect(card(yourPacks(page), 'LINKED PRESET')).toBeVisible();
  });

  test('edits to an official pack are not kept when switching packs', async ({ page }) => {
    await page.goto('/');
    await openPack(page, /BROKEN RADIO PACK/);
    const presetName = page.getByPlaceholder('PRESET NAME');
    const original = await presetName.inputValue();
    await presetName.fill('THROWAWAY EDIT');

    await openPack(page, /DUB PACK/);
    await openPack(page, /BROKEN RADIO PACK/);
    await expect(presetName).toHaveValue(original);
    await toLibrary(page);
    await expect(yourPacks(page)).toHaveCount(0);
  });

  test('exporting an edited official pack keeps a copy in YOUR PACKS', async ({ page }) => {
    await page.goto('/');
    await openPack(page, /BROKEN RADIO PACK/);
    await page.getByPlaceholder('PACK NAME').fill('MY RADIO');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download config.json' }).click();
    await download;

    await toLibrary(page);
    await expect(card(yourPacks(page), 'MY RADIO')).toBeVisible();
    await expect(card(page.getByTestId('packs'), 'BROKEN RADIO PACK')).toBeVisible();
  });

  test('a pack can be deleted', async ({ page }) => {
    await page.goto('/');
    await newPack(page);
    await page.getByPlaceholder('PACK NAME').fill('DOOMED');

    await toLibrary(page);
    await page.getByRole('button', { name: 'Delete DOOMED' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Delete pack?' });
    await expect(dialog).toContainText(/DOOMED will be removed from this browser/i);
    await expect(card(yourPacks(page), 'DOOMED')).toBeVisible();
    await dialog.getByRole('button', { name: 'Delete' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(yourPacks(page)).toHaveCount(0);
    await toEditor(page);
    await expect(page.getByPlaceholder('PACK NAME')).toHaveValue('BROKEN RADIO PACK');
  });

  test('cancelling a delete keeps the pack', async ({ page }) => {
    await page.goto('/');
    await newPack(page);
    await page.getByPlaceholder('PACK NAME').fill('KEEPER');

    await toLibrary(page);
    const trash = page.getByRole('button', { name: 'Delete KEEPER' });
    const dialog = page.getByRole('alertdialog', { name: 'Delete pack?' });
    const cancel = dialog.getByRole('button', { name: 'Cancel' });

    await trash.click();
    await expect(cancel).toBeFocused();
    await cancel.click();
    await expect(dialog).toHaveCount(0);
    await expect(trash).toBeFocused();

    await trash.click();
    await expect(cancel).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trash).toBeFocused();

    await expect(card(yourPacks(page), 'KEEPER')).toBeVisible();
    await expect.poll(() => storedPacks(page)).toContain('KEEPER');
  });

  test('the pack saved by an older version becomes the first of YOUR PACKS', async ({ page }) => {
    await page.addInitScript((cfg) => {
      if (!localStorage.getItem('ep2350_user_packs')) localStorage.setItem('ep2350_pack_config', cfg);
    }, sharedPackJson.replace('MCP SHARED PACK', 'OLD SAVED PACK'));
    await page.goto('/');
    await expect(card(yourPacks(page), 'OLD SAVED PACK')).toBeVisible();
    await toEditor(page);
    await expect(page.getByPlaceholder('PACK NAME')).toHaveValue('OLD SAVED PACK');
  });

  test.describe('same-name pack from a link', () => {
    const linkFor = (presetName: string) =>
      `/#pack=${Buffer.from(sharedPackJson.replace('SHARED ONE', presetName)).toString('base64url')}`;
    const dialog = (page: Page) => page.getByTestId('pack-conflict-dialog');

    test.beforeEach(async ({ page }) => {
      await page.goto(linkFor('BROKEN TAKE'));
      await expect(page.getByPlaceholder('PRESET NAME')).toHaveValue('BROKEN TAKE');
      await expect.poll(() => storedPacks(page)).toContain('BROKEN TAKE');
    });

    test('REPLACE swaps the stored pack for the new one', async ({ page }) => {
      await page.goto(linkFor('FIXED TAKE'));
      await expect(dialog(page)).toContainText('MCP SHARED PACK');
      await dialog(page).getByRole('button', { name: 'REPLACE' }).click();
      await expect(dialog(page)).toHaveCount(0);
      await expect(page.getByPlaceholder('PRESET NAME')).toHaveValue('FIXED TAKE');
      await toLibrary(page);
      await expect(card(yourPacks(page), 'MCP SHARED PACK')).toHaveCount(1);
      await expect.poll(() => storedPacks(page)).not.toContain('BROKEN TAKE');
    });

    test('SAVE AS COPY keeps both packs', async ({ page }) => {
      await page.goto(linkFor('FIXED TAKE'));
      await dialog(page).getByRole('button', { name: 'SAVE AS COPY' }).click();
      await expect(page.getByPlaceholder('PACK NAME')).toHaveValue('MCP SHARED PACK 2');
      await expect(page.getByPlaceholder('PRESET NAME')).toHaveValue('FIXED TAKE');
      await openPack(page, 'MCP SHARED PACK', yourPacks(page));
      await expect(page.getByPlaceholder('PRESET NAME')).toHaveValue('BROKEN TAKE');
    });

    test('CANCEL leaves YOUR PACKS untouched', async ({ page }) => {
      await page.goto(linkFor('FIXED TAKE'));
      await dialog(page).getByRole('button', { name: 'CANCEL' }).click();
      await expect(dialog(page)).toHaveCount(0);
      await expect.poll(() => storedPacks(page)).toContain('BROKEN TAKE');
      await expect.poll(() => storedPacks(page)).not.toContain('FIXED TAKE');
    });

    test('a re-sent preset link with the same name asks too', async ({ page }) => {
      const presetLink = (fx: string) =>
        `/#preset=${Buffer.from(JSON.stringify({ name: 'ROBOT', list: [{ effect: fx }, { effect: 'SAMPLE' }] })).toString('base64url')}`;
      await page.goto(presetLink('DELAY'));
      await expect(page.getByPlaceholder('PACK NAME')).toHaveValue('ROBOT');
      await expect.poll(() => storedPacks(page)).toContain('ROBOT');
      await page.goto(presetLink('REVERB'));
      await expect(dialog(page)).toContainText('ROBOT');
    });
  });
});
