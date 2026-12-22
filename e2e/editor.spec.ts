import { test, expect, type Page } from '@playwright/test';

async function exportConfig(page: Page) {
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download config.json' }).click();
  const download = await downloadPromise;
  const chunks: Buffer[] = [];
  for await (const chunk of await download.createReadStream()) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

test.describe('Editor signal chain, buses, modulations & MicDevice', () => {
  test('adds, reorders, and deletes effects, and enforces singleton limits in config.json', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'New pack', exact: true }).click();
    await expect(page.getByPlaceholder('PRESET NAME')).toHaveValue('PRESET 1');

    // Add DELAY, then DISTORTION, then LOWPASS
    for (const label of ['DELAY', 'DISTORTION', 'LOWPASS']) {
      await page.getByRole('button', { name: /ADD EFFECT/i }).first().click();
      await page.getByRole('button', { name: new RegExp(label, 'i') }).first().click();
    }

    // Singleton DELAY is shown as already used (1x) instead of an addable button
    await page.getByRole('button', { name: /ADD EFFECT/i }).first().click();
    const usedRow = page.locator('div[title="This effect can only be used once per preset across both buses"]').filter({
      hasText: /DELAY/i
    });
    await expect(usedRow).toContainText(/1x \(IN BUS 1\)/i);
    await page.getByRole('button', { name: '✕' }).click();

    // Move first row (DELAY) later in the signal path -> order becomes DIST, DELAY, LOWPASS
    await page.getByRole('button', { name: 'Move later in signal path' }).first().click();

    // Delete the 3rd visible effect (LOWPASS)
    await page.getByRole('button', { name: 'Delete effect' }).nth(2).click();

    const cfg = await exportConfig(page);
    const effects = cfg.presets[0].list.map((r: { effect: string }) => r.effect);
    expect(effects).toEqual(['DIST', 'DELAY', 'SAMPLE']);
  });

  test('moves effects between Bus 1 and Bus 2, shows MIX badge, and writes BUS numbers in config.json', async ({
    page
  }) => {
    // Load a preset with Bus 1 + Bus 2 + post-bus MIX row (REVERB without BUS)
    const preset = {
      pos: 0,
      name: 'BUS TEST',
      list: [
        { effect: 'HIGHPASS', cutoff: 0.3, BUS: 1 },
        { effect: 'DELAY', time: 0.35, echo: 0.5, BUS: 2 },
        { effect: 'REVERB', time: 0.5 },
        { effect: 'SAMPLE' }
      ]
    };
    await page.goto(`/#preset=${Buffer.from(JSON.stringify(preset)).toString('base64url')}`);
    await expect(page.getByPlaceholder('PRESET NAME')).toHaveValue('BUS TEST');

    // REVERB after Bus 1/2 rows renders with the MIX badge
    await expect(page.locator('[id^="effect-card-"]').filter({ hasText: /REVERB/i })).toContainText('MIX');

    // Switch to BUS 2 and verify DELAY is there
    const busGroup = page.getByRole('group', { name: 'Bus selector' });
    await busGroup.getByRole('button', { name: 'BUS 2', exact: true }).click();
    await expect(page.locator('[id^="effect-card-"]').filter({ hasText: /DELAY/i })).toHaveCount(1);

    // Move DELAY back to Bus 1 while HIGHPASS still uses BUS -> switches to Bus 1 and writes BUS: 1
    await page.getByRole('button', { name: 'Move effect to Bus 1' }).first().click();
    let cfg = await exportConfig(page);
    expect(cfg.presets[0].list.find((r: { effect: string }) => r.effect === 'DELAY').BUS).toBe(1);

    await busGroup.getByRole('button', { name: 'BUS 2', exact: true }).click();
    await expect(page.getByText('NO EFFECTS IN BUS 2')).toBeVisible();

    // Move HIGHPASS to Bus 2 from Bus 1 -> writes BUS: 2 in config.json
    await busGroup.getByRole('button', { name: 'BUS 1', exact: true }).click();
    await page.getByRole('button', { name: 'Move effect to Bus 2' }).first().click();
    cfg = await exportConfig(page);
    expect(cfg.presets[0].list.find((r: { effect: string }) => r.effect === 'HIGHPASS').BUS).toBe(2);
  });

  test('the delete key matches the arrow keys beside it on both buses', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'New pack', exact: true }).click();
    await page.getByRole('button', { name: /ADD EFFECT/i }).first().click();
    await page.getByRole('button', { name: /LOWPASS/i }).first().click();

    const remove = page.getByRole('button', { name: 'Delete effect' });
    const arrow = page.getByRole('button', { name: 'Move later in signal path' });
    const look = (key: typeof remove) =>
      key.evaluate((el) => {
        const { top, width, height } = el.getBoundingClientRect();
        const css = getComputedStyle(el);
        return { top, width, height, border: css.border, background: css.backgroundColor, color: css.color };
      });
    const expectSameLook = async () => {
      await expect(remove).toHaveCount(1);
      await page.mouse.move(0, 0);
      expect(await look(remove)).toEqual(await look(arrow));
    };

    await expectSameLook();
    await page.getByRole('button', { name: 'Move effect to Bus 2' }).click();
    await page.getByRole('button', { name: /BUS 2/ }).first().click();
    await expect(page.getByRole('button', { name: 'Move effect to Bus 1' })).toBeVisible();
    await expectSameLook();

    await remove.hover();
    await expect(page.getByRole('tooltip')).toContainText('Delete effect');
    await remove.click();
    await expect(remove).toHaveCount(0);
  });

  test('toggles Handle, Shake, and LFO modulations without injecting spurious phase: 0', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'New pack', exact: true }).click();
    await page.getByRole('button', { name: /ADD EFFECT/i }).first().click();
    await page.getByRole('button', { name: /LOWPASS/i }).first().click();

    // Turn all three modulations ON
    await page.getByRole('button', { name: 'Toggle Handle Modulation' }).click();
    await page.getByRole('button', { name: 'Toggle Shake Modulation' }).click();
    await page.getByRole('button', { name: 'Toggle LFO Modulation' }).click();

    const cfg = await exportConfig(page);
    const p0 = cfg.presets[0];
    expect(p0.handle).toBeTruthy();
    expect(p0.shake).toBeTruthy();
    expect(p0.lfo).toBeTruthy();
    expect(p0.lfo).not.toHaveProperty('phase');

    // Turn LFO back OFF -> omitted from config.json
    await page.getByRole('button', { name: 'Toggle LFO Modulation' }).click();
    const cfgOff = await exportConfig(page);
    expect(cfgOff.presets[0]).not.toHaveProperty('lfo');
  });

  test('cycles presets via MicDevice side buttons, triggers Shake/Push, and toggles player controls cleanly', async ({
    page
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/editor');
    await expect(page.getByPlaceholder('PRESET NAME')).toHaveValue('WALKIE TALKIE');

    // Preset selector next arrow moves to slot 2 (AM TUNER)
    const selector = page.getByRole('group', { name: 'Preset selector' });
    await selector.getByRole('button').nth(1).click();
    await expect(page.getByPlaceholder('PRESET NAME')).toHaveValue('AM TUNER');

    // MicDevice orange Preset side button cycles to slot 3 (CRYPTIC)
    await page.locator('g:has(> title:text-is("Preset Selector Button"))').click();
    await expect(page.getByPlaceholder('PRESET NAME')).toHaveValue('CRYPTIC');

    // Push & Shake affordance arrows and faceplate shake trigger work without errors
    await expect(page.getByLabel('Push lever indicator arrow')).toBeVisible();
    await expect(page.getByLabel('Shake Mic FX block indicator arrow')).toBeVisible();
    await page.getByLabel('Click Mic FX block to SHAKE').click();

    // Audio player PLAY/STOP toggle works without throwing
    const playBtn = page.getByRole('button', { name: /PLAY/i }).first();
    await expect(playBtn).toBeVisible();
    await playBtn.click();
    await expect(page.getByRole('button', { name: /STOP/i }).first()).toBeVisible();
    await page.getByRole('button', { name: /STOP/i }).first().click();

    expect(pageErrors).toEqual([]);
  });
});
