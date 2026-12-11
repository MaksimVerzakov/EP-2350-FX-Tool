import { test, expect, type Page, type Route } from '@playwright/test';
import { nav } from './helpers';

const communityPack = {
  name: 'NIGHT BUS',
  presets: [
    { pos: 0, name: 'LATE STOP', comment: 'long tape echo', list: [{ effect: 'DELAY', time: 0.4, echo: 0.6 }, { effect: 'SAMPLE' }] },
    { pos: 1, name: 'WET ROAD', list: [{ effect: 'REVERB', time: 0.8 }, { effect: 'SAMPLE' }] },
    { pos: 2, name: 'ENGINE', list: [{ effect: 'DIST', amount: 10, mix: 0.4 }, { effect: 'SAMPLE' }] },
    { pos: 3, name: 'SIGNAL', list: [{ effect: 'RING', frequency: 330, mix: 0.5 }, { effect: 'SAMPLE' }] }
  ]
};
const hashOf = (pack: object) => `#pack=${Buffer.from(JSON.stringify(pack)).toString('base64url')}`;

const entry = (id: string, title: string, pack: object, extra: Record<string, unknown> = {}) => ({
  id,
  type: 'pack',
  title,
  description: 'Dark city echoes for late rides.',
  authorName: 'Tess',
  effects: ['DELAY'],
  hasHandle: false,
  hasShake: false,
  hasLfo: false,
  useCount: 12,
  createdAt: 1795830070946,
  shareHash: hashOf(pack),
  fxToolUrl: '',
  ...extra
});

interface LibraryMock {
  listQueries: URLSearchParams[];
  uses: string[];
  submits: Record<string, unknown>[];
}

async function mockLibrary(
  page: Page,
  opts: { failList?: boolean; submitStatus?: number; submitBody?: Record<string, unknown> } = {}
): Promise<LibraryMock> {
  const mock: LibraryMock = { listQueries: [], uses: [], submits: [] };
  const json = (route: Route, status: number, body: unknown) =>
    route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });

  // The app calls its own /api (ep2350.fans serves the pack library)
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === 'OPTIONS') return json(route, 204, {});
    if (url.pathname === '/api/config') return json(route, 200, { turnstileSiteKey: null, requiresTurnstile: false });
    if (url.pathname.endsWith('/use')) {
      mock.uses.push(url.pathname.split('/')[3]);
      return json(route, 200, { counted: true });
    }
    if (url.pathname === '/api/presets' && req.method() === 'GET') {
      mock.listQueries.push(url.searchParams);
      if (opts.failList) return json(route, 500, { error: 'Library is down' });
      const q = (url.searchParams.get('q') || '').toLowerCase();
      const items = [entry('te-dub-pack', 'Dub Sound System Pack', { name: 'DUB PACK', presets: communityPack.presets }), entry('night-bus', 'Night Bus', communityPack)];
      const shown = q ? items.filter((i) => i.title.toLowerCase().includes(q)) : items;
      return json(route, 200, { items: shown, total: shown.length, libraryTotal: 2, limit: 24, offset: 0, sort: 'popular' });
    }
    const item = /^\/api\/presets\/([\w-]+)$/.exec(url.pathname);
    if (item && req.method() === 'GET') {
      return item[1] === 'night-bus' ? json(route, 200, entry('night-bus', 'Night Bus', communityPack)) : json(route, 404, { error: 'Preset not found.' });
    }
    if (url.pathname === '/api/presets' && req.method() === 'POST') {
      mock.submits.push(req.postDataJSON());
      return json(route, opts.submitStatus ?? 201, opts.submitBody ?? { id: 'my-new-pack', title: 'Broken Radio Pack' });
    }
    return json(route, 404, { error: 'not found' });
  });
  return mock;
}

const packs = (page: Page) => page.getByTestId('packs');
const nightBus = (page: Page) => packs(page).locator('article').filter({ hasText: 'Night Bus' });

test.describe('Community packs in the Library', () => {
  test("a pack's page (/packs/<id>) opens the pack in the editor and counts a use", async ({ page }) => {
    const mock = await mockLibrary(page);
    await page.goto('/packs/night-bus');
    await expect(page.getByPlaceholder('PACK NAME')).toHaveValue('NIGHT BUS');
    await expect(page).toHaveURL(/\/#\/editor$/);
    expect(mock.uses).toEqual(['night-bus']);
    await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'LIBRARY' }).click();
    await expect(page.getByTestId('library-view').getByRole('heading', { name: 'NIGHT BUS', exact: true })).toBeVisible();

    // An unknown pack lands in the Library with a message
    await page.goto('/packs/nope');
    await expect(page.getByTestId('library-view')).toBeVisible();
    await expect(page).toHaveURL(/\/#\/library$/);
    await expect(page.getByText('Pack not found')).toBeVisible();
  });

  test('lists community packs next to the official ones, without repeating them', async ({ page }) => {
    await mockLibrary(page);
    await page.goto('/');
    await expect(packs(page).locator('article')).toHaveCount(4);
    await expect(packs(page).locator('article').filter({ hasText: 'By Teenage Engineering' })).toHaveCount(3);
    const card = nightBus(page);
    await expect(card).toContainText('Night Bus');
    await expect(card).toContainText(/by tess · 12 uses/i);
    await expect(card).toContainText('Dark city echoes for late rides.');
    await expect(card.getByRole('list', { name: /Presets in/ }).locator('li')).toHaveCount(4);
    await expect(card).toContainText('LATE STOP');
    await expect(card.getByRole('button', { name: 'Save to mic' })).toBeDisabled();
  });

  test('VIEW IN EDITOR adds the pack to YOUR PACKS, opens it and counts a use', async ({ page }) => {
    const mock = await mockLibrary(page);
    await page.goto('/');
    await nightBus(page).getByRole('button', { name: 'View in editor' }).click();
    await expect(page.getByPlaceholder('PACK NAME')).toHaveValue('NIGHT BUS');
    await expect(page.getByPlaceholder('PRESET NAME')).toHaveValue('LATE STOP');
    await expect.poll(() => mock.uses).toEqual(['night-bus']);
    await nav(page, 'LIBRARY');
    await expect(page.getByTestId('your-packs')).toContainText('NIGHT BUS');
  });

  test('one search covers every pack; sort goes to the library', async ({ page }) => {
    const mock = await mockLibrary(page);
    await page.goto('/');
    await expect(nightBus(page)).toBeVisible();
    // An official pack matches by a preset name, the community list by the library's search
    await page.getByLabel('Search packs').fill('space echo');
    await expect(packs(page).locator('article').filter({ hasText: 'By Teenage Engineering' })).toHaveCount(1);
    await expect.poll(() => mock.listQueries.at(-1)?.get('q')).toBe('space echo');
    await page.getByLabel('Search packs').fill('nothing like this');
    await expect(page.getByTestId('library-view')).toContainText(/no packs match this search/i);
    await page.getByRole('group', { name: 'Sort packs' }).getByRole('button', { name: 'Newest' }).click();
    await expect.poll(() => mock.listQueries.at(-1)?.get('sort')).toBe('newest');
  });

  test('a library that does not answer shows an error and TRY AGAIN', async ({ page }) => {
    await mockLibrary(page, { failList: true });
    await page.goto('/');
    await expect(packs(page)).toContainText(/did not answer/i);
    await expect(packs(page).getByRole('button', { name: 'Try again' })).toBeVisible();
    // The official packs are bundled, so they still show
    await expect(packs(page).locator('article').filter({ hasText: 'By Teenage Engineering' })).toHaveCount(3);
  });
});

test.describe('Submit to library', () => {
  const openDialog = async (page: Page) => {
    await page.goto('/');
    await nav(page, 'EDITOR');
    await page.getByRole('button', { name: 'Submit to library' }).click();
    return page.getByTestId('submit-pack-dialog');
  };

  test('sends the open pack with its details and confirms', async ({ page }) => {
    const mock = await mockLibrary(page);
    const dialog = await openDialog(page);
    await expect(dialog.getByTestId('submit-source')).toContainText('BROKEN RADIO PACK');
    await expect(dialog.getByLabel('Name')).toHaveValue('Broken Radio Pack');
    await dialog.getByLabel('Author').fill('Tess');
    await dialog.getByLabel('Description').fill('Radio noise for every take.');
    await dialog.getByRole('button', { name: 'Submit' }).click();

    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('toast')).toContainText(/submitted to the library/i);
    expect(mock.submits).toHaveLength(1);
    const sent = mock.submits[0];
    expect(sent).toMatchObject({ title: 'Broken Radio Pack', authorName: 'Tess', description: 'Radio noise for every take.' });
    expect(JSON.parse(sent.configJson as string).name).toBe('BROKEN RADIO PACK');
  });

  test('a pack already in the library links to it instead', async ({ page }) => {
    await mockLibrary(page, {
      submitStatus: 409,
      submitBody: { error: 'Already there', existingId: 'te-broken-radio', existingTitle: 'Broken Radio Pack' }
    });
    const dialog = await openDialog(page);
    await dialog.getByRole('button', { name: 'Submit' }).click();
    const link = dialog.getByRole('link', { name: /Broken Radio Pack/ });
    await expect(link).toHaveAttribute('href', '/packs/te-broken-radio');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
  });

  test('validation errors from the library are listed', async ({ page }) => {
    await mockLibrary(page, {
      submitStatus: 400,
      submitBody: { error: 'This pack has problems.', errors: [{ message: 'Preset 2 has no effects.', fix: 'Add one.' }] }
    });
    const dialog = await openDialog(page);
    await dialog.getByRole('button', { name: 'Submit' }).click();
    await expect(dialog.getByRole('alert')).toContainText('This pack has problems.');
    await expect(dialog.getByRole('alert')).toContainText('Preset 2 has no effects. Add one.');
  });
});
