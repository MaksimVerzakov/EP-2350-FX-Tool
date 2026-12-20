import { test, expect } from '@playwright/test';

test.describe('Multi-tab lock guard', () => {
  test('opening a second tab blocks it with MultiTabBanner, and closing the first tab restores it', async ({
    context
  }) => {
    const tab1 = await context.newPage();
    await tab1.goto('/editor');
    await expect(tab1.getByPlaceholder('PACK NAME')).toHaveValue('BROKEN RADIO PACK');
    await expect(tab1.getByTestId('multi-tab-warning')).toHaveCount(0);

    // Opening a second same-origin tab triggers the multi-tab guard on the second tab
    const tab2 = await context.newPage();
    await tab2.goto('/editor');
    const banner = tab2.getByTestId('multi-tab-warning');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('EP-2350 FX TOOL IS OPEN IN ANOTHER TAB OR BROWSER');
    await expect(tab1.getByTestId('multi-tab-warning')).toHaveCount(0);

    // Closing the active leader tab releases the lock and unblocks tab2
    await tab1.close();
    await expect(tab2.getByTestId('multi-tab-warning')).toHaveCount(0);
    await expect(tab2.getByPlaceholder('PACK NAME')).toHaveValue('BROKEN RADIO PACK');
  });
});
