import { test, expect } from '@playwright/test';
import { installMockSerial, nav, openPack, packCard, serialLog } from './helpers';

test.describe('Device connector block', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(installMockSerial);
  });

  test('shows a clickable "connect the mic" card while disconnected', async ({ page }) => {
    await page.goto('/');
    const card = page.getByRole('button', { name: 'Connect the mic' });
    await expect(card).toBeVisible();
    await expect(card).toBeEnabled();
    await expect(card).toHaveCSS('cursor', 'pointer');
    await expect(card).toContainText(/connect the mic/i);

    // The cable rests until hovered, then animates into the mic
    const cable = page.getByTestId('usb-cable');
    await expect(cable).toHaveAttribute('data-mode', 'out');
    await card.hover();
    await expect(cable).toHaveAttribute('data-mode', 'loop');
    await expect(page.getByRole('button', { name: 'Save to the mic' })).toHaveCount(0);

    // Without a mic, library cards can't be saved to it and SAMPLES is off
    await expect(packCard(page, /DUB PACK/).getByRole('button', { name: 'Save to mic' })).toBeDisabled();
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'SAMPLES' })).toBeDisabled();
  });

  test('connect → edit → save → eject', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Connect the mic' }).click();

    // The connector becomes a single EJECT button; the mic's pack leads YOUR PACKS
    const eject = page.getByRole('button', { name: 'Eject the mic' });
    await expect(eject).toBeVisible();
    const micCard = page.getByTestId('pack-card-device');
    await expect(micCard).toContainText('TING HARDWARE PACK');
    await expect(micCard).toContainText(/on the mic/i);
    await expect(micCard.getByRole('button', { name: 'Save to mic' })).toHaveCount(0);
    await expect(page.getByTestId('your-packs').locator('article').first()).toHaveAttribute('data-testid', 'pack-card-device');

    await micCard.getByRole('button', { name: 'View in editor' }).click();
    const save = page.getByRole('button', { name: 'Save to the mic' });
    await expect(page.getByPlaceholder('PACK NAME')).toHaveValue('TING HARDWARE PACK');

    // SAVE is disabled until the current preset changes
    await expect(save).toBeDisabled();
    await page.getByPlaceholder('PRESET NAME').fill('MY NEW TAKE');
    await expect(save).toBeEnabled();

    // Saving writes config.json to the mic, shows a check, then disables SAVE again
    await save.click();
    await expect(page.getByTestId('saved-indicator')).toBeVisible();
    await expect(save).toBeDisabled();
    const log = await serialLog(page);
    expect(log.some((l) => l.includes('open("/fat/config.json", "w")'))).toBe(true);
    expect(log.some((l) => l.includes('_f.write') && l.includes('MY NEW TAKE'))).toBe(true);

    // Eject returns to the single connect card
    await eject.click();
    await expect(page.getByRole('button', { name: 'Connect the mic' })).toBeVisible();
  });

  test('a new pack from scratch can be saved to the mic', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Connect the mic' }).click();
    await expect(page.getByRole('button', { name: 'Eject the mic' })).toBeVisible();

    await page.getByRole('button', { name: 'New pack', exact: true }).click();
    await expect(page.getByPlaceholder('PACK NAME')).toHaveValue('NEW PACK');
    const save = page.getByRole('button', { name: 'Save to the mic' });
    await expect(save).toBeEnabled();

    await save.click();
    await expect(page.getByTestId('saved-indicator')).toBeVisible();
    const log = await serialLog(page);
    expect(log.some((l) => l.includes('_f.write') && l.includes('NEW PACK'))).toBe(true);
  });

  test('a pack from a link stays in YOUR PACKS after the mic connects', async ({ page }) => {
    const shared = JSON.stringify({
      name: 'MCP SHARED PACK',
      presets: [{ pos: 0, name: 'SHARED ONE', list: [{ effect: 'DELAY', time: 0.3 }, { effect: 'SAMPLE' }] }]
    });
    await page.goto(`/#pack=${Buffer.from(shared).toString('base64url')}`);
    const packName = page.getByPlaceholder('PACK NAME');
    await expect(packName).toHaveValue('MCP SHARED PACK');

    // Connecting opens the mic's pack...
    await page.getByRole('button', { name: 'Connect the mic' }).click();
    await expect(packName).toHaveValue('TING HARDWARE PACK');

    // ...and the linked pack is still one click away, ready to save to the mic
    await openPack(page, 'MCP SHARED PACK');
    await expect(packName).toHaveValue('MCP SHARED PACK');
    const save = page.getByRole('button', { name: 'Save to the mic' });
    await expect(save).toBeEnabled();
    await save.click();
    await expect(page.getByTestId('saved-indicator')).toBeVisible();
    const log = await serialLog(page);
    expect(log.some((l) => l.includes('_f.write') && l.includes('MCP SHARED PACK'))).toBe(true);
  });

  test('saving an edited official pack to the mic keeps a copy in YOUR PACKS', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Connect the mic' }).click();
    await expect(page.getByRole('button', { name: 'Eject the mic' })).toBeVisible();

    await openPack(page, /DUB PACK/);
    await page.getByPlaceholder('PACK NAME').fill('MY DUB');
    await page.getByRole('button', { name: 'Save to the mic' }).click();
    await expect(page.getByTestId('saved-indicator')).toBeVisible();

    await nav(page, 'LIBRARY');
    await expect(page.getByTestId('pack-card-device')).toContainText('MY DUB');
    await expect(page.getByTestId('your-packs').locator('article').filter({ has: page.getByRole('heading', { name: 'MY DUB', exact: true }) })).toHaveCount(2);
  });

  test('SAVE TO MIC on a library card writes that pack without opening it', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Connect the mic' }).click();
    await expect(page.getByTestId('pack-card-device')).toContainText('TING HARDWARE PACK');

    await packCard(page, /DUB PACK/).getByRole('button', { name: 'Save to mic' }).click();
    await expect(page.getByText(/is now on the mic/).first()).toBeVisible();
    await expect(page.getByTestId('pack-card-device')).toContainText('DUB PACK');
    const log = await serialLog(page);
    expect(log.some((l) => l.includes('_f.write') && l.includes('DUB PACK'))).toBe(true);
  });
});

function makeWav(secs = 0.3): Buffer {
  const rate = 22050;
  const frames = Math.round(rate * secs);
  const b = Buffer.alloc(44 + frames * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + frames * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++) b.writeInt16LE(Math.round(Math.sin(i / 8) * 9000), 44 + i * 2);
  return b;
}

test.describe('Sending samples to the mic', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(installMockSerial);
    await page.goto('/');
    await page.getByRole('button', { name: 'Connect the mic' }).click();
    await expect(page.getByTestId('pack-card-device')).toContainText('TING HARDWARE PACK');
    await nav(page, 'SAMPLES');
  });

  test('SAVE sends the WAVs, writes config.json and loads the slots without remounting', async ({ page }) => {
    await page.getByTestId('sample-file-0').setInputFiles({ name: 'Horn.wav', mimeType: 'audio/wav', buffer: makeWav() });
    await expect(page.getByTestId('sample-slot-0')).toHaveAttribute('data-state', 'custom');
    await page.getByRole('button', { name: 'Save to the mic' }).click();
    await expect(page.getByText('1 sample sent and loaded.')).toBeVisible();

    const log = await serialLog(page);
    const at = (needle: string) => log.findIndex((c) => c.includes(needle));
    const writes = log.filter((c) => c.startsWith('_w.write(binascii.a2b_base64('));
    expect(writes.length).toBeGreaterThan(1); // sent in chunks
    expect(at('"__DSK_" + "START__"')).toBeGreaterThanOrEqual(0); // space checked first
    expect(at('"__DSK_" + "START__"')).toBeLessThan(at('_w = open("/fat/horn.wav.part", "wb")'));
    expect(at('os.rename("/fat/horn.wav.part", "/fat/horn.wav")')).toBeGreaterThan(at('_w = open("/fat/horn.wav.part"'));
    expect(at('_f = open("/fat/config.json", "w")')).toBeGreaterThan(at('os.rename("/fat/horn.wav.part"'));
    expect(at('_ep_ld(0, "/fat/horn.wav", "oneshot", 0)')).toBeGreaterThan(at('_f = open("/fat/config.json", "w")'));
    for (const pos of [1, 2, 3]) expect(at(`spl.rom(${pos})`)).toBeGreaterThan(0);
    expect(log.some((c) => c.includes('examine_drive'))).toBe(false);
  });

  test('a mic without enough free space is refused before anything is written', async ({ page }) => {
    await page.evaluate(() => ((window as unknown as { __diskFreeBlocks: number }).__diskFreeBlocks = 2));
    await page.getByTestId('sample-file-0').setInputFiles({ name: 'big.wav', mimeType: 'audio/wav', buffer: makeWav(2) });
    await expect(page.getByTestId('sample-slot-0')).toHaveAttribute('data-state', 'custom');
    await page.getByRole('button', { name: 'Save to the mic' }).click();
    await expect(page.getByText('Not enough space on the mic').first()).toBeVisible();
    await expect(page.getByText(/readme\.pdf \(508 KB\)/).first()).toBeVisible();
    const log = await serialLog(page);
    expect(log.some((c) => c.includes('_w = open('))).toBe(false);
    expect(log.some((c) => c.includes('_f = open("/fat/config.json", "w")'))).toBe(false);
  });
});
