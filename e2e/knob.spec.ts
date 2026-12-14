import { test, expect, type Page } from '@playwright/test';

/** The knob works with a finger, a mouse, the keyboard and the wheel. */

const wetMix = (page: Page) => page.locator('div[title^="WET MIX:"]').first();

test.describe('knob on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test('a finger drag turns the knob without scrolling the page, shows the value above it, and a double-tap resets it', async ({ page }) => {
    await page.goto('/editor');
    const knob = wetMix(page);
    const dial = knob.getByRole('slider', { name: 'WET MIX' });
    const input = knob.locator('input[type="text"]');
    await expect(input).toHaveValue('50%');
    await dial.scrollIntoViewIfNeeded();

    const box = (await dial.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const scrollBefore = await page.evaluate(() => window.scrollY);

    // Real touch input through CDP (Playwright's touchscreen only taps)
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: string, ty: number) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: ty }] });
    await touch('touchStart', y);
    for (let i = 1; i <= 12; i++) await touch('touchMove', y - i * 5);
    await expect(page.getByTestId('knob-bubble')).toContainText('WET MIX');
    await touch('touchEnd', y - 60);

    await expect(page.getByTestId('knob-bubble')).toHaveCount(0);
    expect(parseInt(await input.inputValue(), 10)).toBeGreaterThan(60);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);

    // Double-tap resets to the default
    await dial.tap();
    await dial.tap();
    await expect(input).toHaveValue('50%');
  });
});

test('the knob is a keyboard slider, and the wheel turns it without scrolling the page', async ({ page }) => {
  await page.goto('/editor');
  const knob = wetMix(page);
  const dial = knob.getByRole('slider', { name: 'WET MIX' });
  const input = knob.locator('input[type="text"]');
  await expect(dial).toHaveAttribute('aria-valuetext', '50%');

  await dial.focus();
  await page.keyboard.press('ArrowUp');
  await expect(input).toHaveValue('51%');
  await page.keyboard.press('PageDown');
  await expect(input).toHaveValue('41%');
  await page.keyboard.press('End');
  await expect(dial).toHaveAttribute('aria-valuetext', '100%');
  await page.keyboard.press('Delete');
  await expect(input).toHaveValue('50%');

  await dial.scrollIntoViewIfNeeded();
  const box = (await dial.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, -100);
  await expect(input).not.toHaveValue('50%');
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
});
