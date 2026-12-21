import { test, expect, type Page, type Route } from '@playwright/test';
import { installMockSerial, nav, packCard } from './helpers';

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
  updates: Array<{ id: string; body: Record<string, unknown> }>;
  deletes: string[];
  mineCalls: number;
  authMeCalls: number;
  codeRequests: Record<string, unknown>[];
  codeVerifies: Record<string, unknown>[];
  logouts: number;
}

interface MockAuthUser {
  id: string;
  email: string;
  displayName: string;
}

async function mockLibrary(
  page: Page,
  opts: {
    failList?: boolean;
    submitStatus?: number;
    submitBody?: Record<string, unknown>;
    /** Signed-in user at start (defaults to null = signed out). */
    initialUser?: MockAuthUser | null;
    /** OTP code accepted by /api/auth/verify-code (default "482910"). */
    validCode?: string;
    /** User returned after verifying the OTP code. */
    verifiedUser?: MockAuthUser;
    /** Whether /api/config reports authConfigured (defaults to true). */
    authConfigured?: boolean;
    /** Turnstile config returned by /api/config. */
    turnstileSiteKey?: string | null;
    requiresTurnstile?: boolean;
    /** Cooldown seconds returned by /api/auth/request-code (defaults to 60). */
    cooldownSeconds?: number;
    /** Optional sequence of responses for POST /api/auth/request-code. */
    requestCodeResponses?: Array<{ status: number; body: Record<string, unknown> }>;
    /** Optional sequence of responses for POST /api/presets. */
    submitResponses?: Array<{ status: number; body: Record<string, unknown> }>;
  } = {}
): Promise<LibraryMock> {
  const mock: LibraryMock = {
    listQueries: [],
    uses: [],
    submits: [],
    updates: [],
    deletes: [],
    mineCalls: 0,
    authMeCalls: 0,
    codeRequests: [],
    codeVerifies: [],
    logouts: 0
  };
  let currentUser: MockAuthUser | null = opts.initialUser ?? null;
  let nightBusEntry = entry('night-bus', 'Night Bus', communityPack);
  let nightBusDeleted = false;
  let requestCodeIndex = 0;
  let submitIndex = 0;
  const validCode = opts.validCode ?? '482910';
  const json = (route: Route, status: number, body: unknown) =>
    route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });

  // The app calls its own /api (ep2350.fans serves the pack library)
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === 'OPTIONS') return json(route, 204, {});
    if (url.pathname === '/api/config') {
      return json(route, 200, {
        turnstileSiteKey: opts.turnstileSiteKey ?? null,
        requiresTurnstile: opts.requiresTurnstile ?? false,
        requiresTurnstileForSubmit: false,
        authConfigured: opts.authConfigured ?? true
      });
    }
    if (url.pathname === '/api/auth/me' && req.method() === 'GET') {
      mock.authMeCalls += 1;
      return json(route, 200, currentUser ? { authenticated: true, user: currentUser } : { authenticated: false, user: null });
    }
    if (url.pathname === '/api/auth/request-code' && req.method() === 'POST') {
      mock.codeRequests.push(req.postDataJSON());
      const scripted = opts.requestCodeResponses?.[requestCodeIndex++];
      if (scripted) return json(route, scripted.status, scripted.body);
      return json(route, 200, { ok: true, cooldownSeconds: opts.cooldownSeconds ?? 60, expiresMinutes: 10 });
    }
    if (url.pathname === '/api/auth/verify-code' && req.method() === 'POST') {
      const payload = req.postDataJSON() as { email?: string; code?: string };
      mock.codeVerifies.push(payload);
      if (payload.code !== validCode) {
        return json(route, 401, { error: 'Invalid or expired code. Request a new code and try again.' });
      }
      currentUser = opts.verifiedUser ?? {
        id: 'usr_tess',
        email: payload.email || 'tess@example.com',
        displayName: 'Warm-Tape-4821'
      };
      return json(route, 200, { ok: true, user: currentUser });
    }
    if (url.pathname === '/api/auth/logout' && req.method() === 'POST') {
      mock.logouts += 1;
      currentUser = null;
      return json(route, 200, { ok: true });
    }
    if (url.pathname.endsWith('/use')) {
      mock.uses.push(url.pathname.split('/')[3]);
      return json(route, 200, { counted: true });
    }
    if (url.pathname === '/api/presets' && req.method() === 'GET') {
      mock.listQueries.push(url.searchParams);
      if (opts.failList) return json(route, 500, { error: 'Library is down' });
      const q = (url.searchParams.get('q') || '').toLowerCase();
      const items = [
        entry('te-dub-pack', 'Dub Sound System Pack', { name: 'DUB PACK', presets: communityPack.presets }),
        ...(nightBusDeleted ? [] : [nightBusEntry])
      ];
      const shown = q ? items.filter((i) => i.title.toLowerCase().includes(q)) : items;
      return json(route, 200, { items: shown, total: shown.length, libraryTotal: items.length, limit: 24, offset: 0, sort: 'popular' });
    }
    if (url.pathname === '/api/presets/mine' && req.method() === 'GET') {
      mock.mineCalls += 1;
      if (!currentUser) return json(route, 401, { error: 'Sign in required.' });
      const mine = nightBusDeleted ? [] : [nightBusEntry];
      return json(route, 200, { items: mine, total: mine.length });
    }
    const item = /^\/api\/presets\/([\w-]+)$/.exec(url.pathname);
    if (item && req.method() === 'GET') {
      return item[1] === 'night-bus' && !nightBusDeleted ? json(route, 200, nightBusEntry) : json(route, 404, { error: 'Preset not found.' });
    }
    if (item && req.method() === 'PUT') {
      if (!currentUser) return json(route, 401, { error: 'Sign in required.' });
      const payload = req.postDataJSON() as { title?: string; description?: string };
      mock.updates.push({ id: item[1], body: payload });
      nightBusEntry = {
        ...nightBusEntry,
        title: payload.title ?? nightBusEntry.title,
        description: payload.description ?? nightBusEntry.description
      };
      return json(route, 200, { ...nightBusEntry, warnings: [] });
    }
    if (item && req.method() === 'DELETE') {
      if (!currentUser) return json(route, 401, { error: 'Sign in required.' });
      mock.deletes.push(item[1]);
      if (item[1] === 'night-bus') nightBusDeleted = true;
      return json(route, 200, { ok: true, id: item[1] });
    }
    if (url.pathname === '/api/presets' && req.method() === 'POST') {
      mock.submits.push(req.postDataJSON());
      const scripted = opts.submitResponses?.[submitIndex++];
      if (scripted) return json(route, scripted.status, scripted.body);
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
    await expect(page).toHaveURL(/\/editor$/);
    expect(mock.uses).toEqual(['night-bus']);
    await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'LIBRARY' }).click();
    await expect(page.getByTestId('library-view').getByRole('heading', { name: 'NIGHT BUS', exact: true })).toBeVisible();

    // An unknown pack lands in the Library with a message
    await page.goto('/packs/nope');
    await expect(page.getByTestId('library-view')).toBeVisible();
    await expect(page).toHaveURL(/\/library$/);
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
  const signedInUser: MockAuthUser = { id: 'usr_tess', email: 'tess@example.com', displayName: 'Warm-Tape-4821' };

  const openDialog = async (page: Page) => {
    await page.goto('/');
    await nav(page, 'EDITOR');
    await page.getByRole('button', { name: 'Submit to library' }).click();
    return page.getByTestId('submit-pack-dialog');
  };

  test('signed-out user completes passwordless email OTP sign-in and submits', async ({ page }) => {
    const mock = await mockLibrary(page, { initialUser: null });
    await page.goto('/');
    // Login is optional overall: browsing the Library never even hits /api/auth/me or /api/presets/mine
    await expect(nightBus(page)).toBeVisible();
    expect(mock.authMeCalls).toBe(0);
    expect(mock.mineCalls).toBe(0);

    await nav(page, 'EDITOR');
    await page.getByRole('button', { name: 'Submit to library' }).click();
    const dialog = page.getByTestId('submit-pack-dialog');

    // Step 1: Email entry
    await expect(dialog.getByTestId('auth-step-email')).toBeVisible();
    await dialog.getByLabel('Email').fill('tess@example.com');
    await dialog.getByRole('button', { name: 'Send code' }).click();
    expect(mock.codeRequests).toEqual([{ email: 'tess@example.com' }]);

    // Step 2: 6-digit OTP verification (wrong code rejected, right code proceeds)
    await expect(dialog.getByTestId('auth-step-code')).toContainText('tess@example.com');
    await dialog.getByLabel('6-digit code').fill('000000');
    await dialog.getByRole('button', { name: 'Verify' }).click();
    await expect(dialog.getByRole('alert')).toContainText(/invalid or expired code/i);

    await dialog.getByLabel('6-digit code').fill('482 910');
    await dialog.getByRole('button', { name: 'Verify' }).click();

    // Transitions immediately to submit form with signed-in bar showing the auto-generated username (no Author input)
    await expect(dialog.getByTestId('auth-signed-in-bar')).toContainText('tess@example.com');
    await expect(dialog.getByTestId('auth-username')).toContainText('Warm-Tape-4821');
    await expect(dialog.getByLabel('Author')).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Submit' }).click();

    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('toast')).toContainText(/submitted to the library/i);
    expect(mock.submits).toHaveLength(1);
  });

  test('shows unavailable notice instead of email form when auth is not configured', async ({ page }) => {
    await mockLibrary(page, { authConfigured: false });
    const dialog = await openDialog(page);
    await expect(dialog.getByTestId('auth-unconfigured')).toContainText(/sign-in is not configured/i);
    await expect(dialog.getByTestId('auth-step-email')).toHaveCount(0);
    await dialog.locator('button', { hasText: /^Close$/ }).click();
    await expect(dialog).toHaveCount(0);
  });

  test('sign out inside the submit dialog returns to email sign-in', async ({ page }) => {
    const mock = await mockLibrary(page, { initialUser: signedInUser });
    const dialog = await openDialog(page);
    await expect(dialog.getByTestId('auth-signed-in-bar')).toContainText('tess@example.com');
    await dialog.getByRole('button', { name: 'Sign out' }).click();
    await expect(dialog.getByTestId('auth-step-email')).toBeVisible();
    expect(mock.logouts).toBe(1);
  });

  test('expired session (401) returns to sign-in without losing entered form fields', async ({ page }) => {
    const mock = await mockLibrary(page, {
      initialUser: signedInUser,
      submitResponses: [
        { status: 401, body: { error: 'Sign in required.' } },
        { status: 201, body: { id: 'kept-pack', title: 'Custom Title' } }
      ]
    });
    const dialog = await openDialog(page);
    await dialog.getByLabel('Name').fill('Custom Title');
    await dialog.getByLabel('Description').fill('Keep this text.');
    await dialog.getByRole('button', { name: 'Submit' }).click();

    await expect(dialog.getByTestId('auth-step-email')).toBeVisible();
    await expect(dialog.getByRole('alert')).toContainText(/session expired/i);

    // Sign back in and confirm all entered form fields survived intact
    await dialog.getByLabel('Email').fill('tess@example.com');
    await dialog.getByRole('button', { name: 'Send code' }).click();
    await dialog.getByLabel('6-digit code').fill('482910');
    await dialog.getByRole('button', { name: 'Verify' }).click();

    await expect(dialog.getByLabel('Name')).toHaveValue('Custom Title');
    await expect(dialog.getByLabel('Description')).toHaveValue('Keep this text.');

    await dialog.getByRole('button', { name: 'Submit' }).click();
    await expect(dialog).toHaveCount(0);
    expect(mock.submits).toHaveLength(2);
    expect(mock.submits[1]).toMatchObject({
      title: 'Custom Title',
      description: 'Keep this text.'
    });
    expect(mock.submits[1]).not.toHaveProperty('authorName');
  });

  test('Turnstile gates Send code, sends token, and returns to step 1 on Resend', async ({ page }) => {
    await page.addInitScript(() => {
      let nextId = 1;
      const callbacks = new Map<string, (token: string) => void>();
      const w = window as unknown as {
        turnstile: {
          render: (el: HTMLElement, opts: { sitekey: string; callback?: (t: string) => void }) => string;
          remove: (id: string) => void;
          reset: (id: string) => void;
        };
        __emitTurnstileToken: (token: string) => void;
        __turnstileRenders: string[];
      };
      w.__turnstileRenders = [];
      w.turnstile = {
        render: (_el, opts) => {
          const id = `ts-${nextId++}`;
          w.__turnstileRenders.push(opts.sitekey);
          if (opts.callback) callbacks.set(id, opts.callback);
          return id;
        },
        remove: (id) => {
          callbacks.delete(id);
        },
        reset: () => {}
      };
      w.__emitTurnstileToken = (token) => {
        const latest = Array.from(callbacks.values()).at(-1);
        latest?.(token);
      };
    });

    const mock = await mockLibrary(page, {
      initialUser: null,
      requiresTurnstile: true,
      turnstileSiteKey: '0x4TEST_SITE_KEY',
      cooldownSeconds: 0
    });

    const dialog = await openDialog(page);
    await dialog.getByLabel('Email').fill('tess@example.com');
    const sendBtn = dialog.getByRole('button', { name: 'Send code' });

    // Disabled until Turnstile emits a token
    await expect(sendBtn).toBeDisabled();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __turnstileRenders: string[] }).__turnstileRenders)).toEqual([
      '0x4TEST_SITE_KEY'
    ]);

    await page.evaluate(() => (window as unknown as { __emitTurnstileToken: (t: string) => void }).__emitTurnstileToken('ts-tok-1'));
    await expect(sendBtn).toBeEnabled();
    await sendBtn.click();

    expect(mock.codeRequests).toEqual([{ email: 'tess@example.com', turnstileToken: 'ts-tok-1' }]);
    await expect(dialog.getByTestId('auth-step-code')).toBeVisible();

    // Resend with Turnstile active returns to step 1 for a fresh single-use token
    await dialog.getByRole('button', { name: 'Resend code' }).click();
    await expect(dialog.getByTestId('auth-step-email')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Send code' })).toBeDisabled();
  });

  test('rate-limit (429) shows alert and Change email returns to step 1', async ({ page }) => {
    await mockLibrary(page, {
      initialUser: null,
      requestCodeResponses: [
        { status: 429, body: { error: 'Please wait 45s before requesting another code.', retryAfterSeconds: 45 } },
        { status: 200, body: { ok: true, cooldownSeconds: 60, expiresMinutes: 10 } }
      ]
    });

    const dialog = await openDialog(page);
    await dialog.getByLabel('Email').fill('first@example.com');
    await dialog.getByRole('button', { name: 'Send code' }).click();
    await expect(dialog.getByRole('alert')).toContainText(/wait 45s/i);

    await dialog.getByLabel('Email').fill('second@example.com');
    await dialog.getByRole('button', { name: 'Send code' }).click();
    await expect(dialog.getByTestId('auth-step-code')).toContainText('second@example.com');
    await expect(dialog.getByRole('button', { name: /Resend \(\d+s\)/ })).toBeDisabled();

    await dialog.getByRole('button', { name: 'Change email' }).click();
    await expect(dialog.getByTestId('auth-step-email')).toBeVisible();
  });

  test('shows custom WAV exclusion notice when the open pack has custom samples', async ({ page }) => {
    await page.addInitScript(installMockSerial);
    await mockLibrary(page, { initialUser: signedInUser });
    await page.goto('/');
    await page.getByRole('button', { name: 'Connect the mic' }).click();
    await expect(page.getByRole('button', { name: 'Eject the mic' })).toBeVisible();
    await page.getByRole('button', { name: 'New pack', exact: true }).click();
    await nav(page, 'SAMPLES');

    const wav = Buffer.alloc(44 + 200);
    wav.write('RIFF', 0);
    wav.writeUInt32LE(36 + 200, 4);
    wav.write('WAVE', 8);
    wav.write('fmt ', 12);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(22050, 24);
    wav.writeUInt32LE(44100, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write('data', 36);
    wav.writeUInt32LE(200, 40);

    await page.getByTestId('sample-file-0').setInputFiles({ name: 'custom.wav', mimeType: 'audio/wav', buffer: wav });
    await expect(page.getByTestId('sample-slot-0')).toHaveAttribute('data-state', 'custom');

    await nav(page, 'EDITOR');
    await page.getByRole('button', { name: 'Submit to library' }).click();
    const dialog = page.getByTestId('submit-pack-dialog');
    await expect(dialog).toContainText(/your own wavs are not uploaded/i);
  });

  test('sends the open pack with its details and confirms', async ({ page }) => {
    const mock = await mockLibrary(page, { initialUser: signedInUser });
    const dialog = await openDialog(page);
    await expect(dialog.getByTestId('submit-source')).toContainText('BROKEN RADIO PACK');
    await expect(dialog.getByLabel('Name')).toHaveValue('Broken Radio Pack');
    await expect(dialog.getByTestId('auth-username')).toContainText('Warm-Tape-4821');
    await expect(dialog.getByLabel('Author')).toHaveCount(0);
    await dialog.getByLabel('Description').fill('Radio noise for every take.');
    await dialog.getByRole('button', { name: 'Submit' }).click();

    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('toast')).toContainText(/submitted to the library/i);
    expect(mock.submits).toHaveLength(1);
    const sent = mock.submits[0];
    expect(sent).toMatchObject({ title: 'Broken Radio Pack', description: 'Radio noise for every take.' });
    expect(sent).not.toHaveProperty('authorName');
    expect(JSON.parse(sent.configJson as string).name).toBe('BROKEN RADIO PACK');
  });

  test('a pack already in the library links to it instead', async ({ page }) => {
    await mockLibrary(page, {
      initialUser: signedInUser,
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
      initialUser: signedInUser,
      submitStatus: 400,
      submitBody: { error: 'This pack has problems.', errors: [{ message: 'Preset 2 has no effects.', fix: 'Add one.' }] }
    });
    const dialog = await openDialog(page);
    await dialog.getByRole('button', { name: 'Submit' }).click();
    await expect(dialog.getByRole('alert')).toContainText('This pack has problems.');
    await expect(dialog.getByRole('alert')).toContainText('Preset 2 has no effects. Add one.');
  });

  test('manage own published packs from the Library: sign in via My packs, edit, delete, and sign out', async ({ page }) => {
    const mock = await mockLibrary(page, { initialUser: null });
    await page.goto('/');
    await expect(nightBus(page)).toBeVisible();
    // Anonymous browsing makes zero auth calls and hides Edit/Delete on community cards
    expect(mock.authMeCalls).toBe(0);
    expect(mock.mineCalls).toBe(0);
    await expect(nightBus(page).getByRole('button', { name: 'Edit Night Bus' })).toHaveCount(0);

    // Click My packs -> sign in with OTP
    await page.getByRole('button', { name: 'My packs' }).click();
    const authDialog = page.getByTestId('submit-pack-dialog');
    await authDialog.getByLabel('Email').fill('tess@example.com');
    await authDialog.getByRole('button', { name: 'Send code' }).click();
    await authDialog.getByLabel('6-digit code').fill('482910');
    await authDialog.getByRole('button', { name: 'Verify' }).click();
    await expect(authDialog).toHaveCount(0);

    // Owned card now shows YOURS badge + Edit & Delete buttons
    await expect(nightBus(page)).toContainText(/yours/i);
    await nightBus(page).getByRole('button', { name: 'Edit Night Bus' }).click();
    const editDialog = page.getByTestId('edit-community-pack-dialog');
    await editDialog.getByLabel('Name').fill('Night Bus Remix');
    await editDialog.getByLabel('Description').fill('Freshly tweaked delays.');
    await editDialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(editDialog).toHaveCount(0);
    expect(mock.updates).toEqual([
      { id: 'night-bus', body: { title: 'Night Bus Remix', description: 'Freshly tweaked delays.' } }
    ]);

    const renamedCard = packs(page).locator('article').filter({ hasText: 'Night Bus Remix' });
    await expect(renamedCard).toBeVisible();
    await renamedCard.getByRole('button', { name: 'Delete Night Bus Remix' }).click();
    const deleteDialog = page.getByRole('alertdialog', { name: 'Delete pack?' });
    await expect(deleteDialog).toContainText(/Night Bus Remix will be removed from the community library for everyone/i);
    expect(mock.deletes).toEqual([]);
    await deleteDialog.getByRole('button', { name: 'Delete' }).click();
    await expect(renamedCard).toHaveCount(0);
    expect(mock.deletes).toEqual(['night-bus']);

    // Sign out from Library header restores My packs button
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('button', { name: 'My packs' })).toBeVisible();
    expect(mock.logouts).toBe(1);
  });

  /** The first DELETE hangs until the returned function is called, then fails; the next one reaches the mock library. */
  const holdFirstDelete = async (page: Page, status: number, error: string) => {
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    await page.route(
      '**/api/presets/night-bus',
      async (route) => {
        await released;
        await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ error }) });
      },
      { times: 1 }
    );
    return release;
  };
  const deleteDialog = (page: Page) => page.getByRole('alertdialog', { name: 'Delete pack?' });

  test('a failed delete keeps the published pack and shows why in the dialog', async ({ page }) => {
    const mock = await mockLibrary(page, { initialUser: signedInUser });
    const failFirst = await holdFirstDelete(page, 500, 'Library is down');
    await page.goto('/');
    await page.getByRole('button', { name: 'New pack', exact: true }).click();
    await page.getByPlaceholder('PACK NAME').fill('OTHER PACK');
    await nav(page, 'LIBRARY');
    await page.getByRole('button', { name: 'My packs' }).click();
    await nightBus(page).getByRole('button', { name: 'Delete Night Bus' }).click();
    const dialog = deleteDialog(page);
    await dialog.getByRole('button', { name: 'Delete' }).click();

    // While it runs, the dialog can't be submitted twice, closed or switched to another pack
    await expect(dialog.getByRole('button', { name: 'Deleting…' })).toBeDisabled();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Delete OTHER PACK' }).press('Enter');
    await expect(dialog).toContainText('Night Bus');

    failFirst();
    await expect(dialog.getByRole('alert')).toContainText('Library is down');
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await expect(nightBus(page)).toBeVisible();

    await dialog.getByRole('button', { name: 'Delete' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(nightBus(page)).toHaveCount(0);
    expect(mock.deletes).toEqual(['night-bus']);
  });

  test('a delete that fails after leaving the Library is reported in a toast', async ({ page }) => {
    await mockLibrary(page, { initialUser: signedInUser });
    const failFirst = await holdFirstDelete(page, 500, 'Library is down');
    await page.goto('/editor');
    await nav(page, 'LIBRARY');
    await page.getByRole('button', { name: 'My packs' }).click();
    await nightBus(page).getByRole('button', { name: 'Delete Night Bus' }).click();
    await deleteDialog(page).getByRole('button', { name: 'Delete' }).click();
    await expect(deleteDialog(page).getByRole('button', { name: 'Deleting…' })).toBeVisible();

    await page.goBack();
    await expect(page.getByPlaceholder('PACK NAME')).toBeVisible();
    failFirst();
    await expect(page.getByTestId('toast').filter({ hasText: /could not delete pack/i })).toContainText('Library is down');
  });

  test('a session that expired before a delete asks to sign in again and keeps the pack', async ({ page }) => {
    const mock = await mockLibrary(page, { initialUser: signedInUser });
    await page.goto('/');
    await page.getByRole('button', { name: 'My packs' }).click();
    await nightBus(page).getByRole('button', { name: 'Delete Night Bus' }).click();
    // The server forgets the session while the dialog is open
    await page.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }));
    await deleteDialog(page).getByRole('button', { name: 'Delete' }).click();

    await expect(deleteDialog(page)).toHaveCount(0);
    await expect(page.getByTestId('submit-pack-dialog')).toContainText(/session expired/i);
    await expect(nightBus(page)).toBeVisible();
    expect(mock.deletes).toEqual([]);
  });

  test('pack card labels stay on one line with room at the edges', async ({ page }) => {
    await page.addInitScript(installMockSerial);
    await mockLibrary(page, { initialUser: signedInUser });
    await page.goto('/');
    await page.getByRole('button', { name: 'New pack', exact: true }).click();
    await page.getByPlaceholder('PACK NAME').fill('MY RADIO');
    await nav(page, 'LIBRARY');
    await page.getByRole('button', { name: 'My packs' }).click();
    await page.getByRole('button', { name: 'Connect the mic' }).click();

    // One card of every kind: on the mic, yours, published by you, and someone else's
    const library = page.getByTestId('library-view');
    const cards = {
      mic: page.getByTestId('pack-card-device'),
      yours: library.locator('article').filter({ hasText: 'MY RADIO' }),
      published: library.locator('article').filter({ has: page.getByRole('button', { name: 'Edit Night Bus' }) }),
      other: packCard(page, 'DUB PACK')
    };
    for (const card of Object.values(cards)) await expect(card).toBeVisible();
    await page.evaluate(() => document.fonts.ready);

    for (const width of [375, 768, 1024, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const [kind, card] of Object.entries(cards)) {
        const labels = kind === 'mic' ? ['View in editor'] : ['View in editor', 'Save to mic'];
        for (const label of labels) {
          const m = await card.getByText(label, { exact: true }).evaluate((button) => {
            const range = document.createRange();
            range.selectNodeContents(button);
            const text = range.getBoundingClientRect();
            const box = button.getBoundingClientRect();
            return { lines: range.getClientRects().length, left: text.left - box.left, right: box.right - text.right };
          });
          const where = `${label} on the ${kind} card at ${width}px`;
          expect(m.lines, where).toBe(1);
          expect(Math.min(m.left, m.right), where).toBeGreaterThanOrEqual(12);
        }
      }
    }
  });
});
