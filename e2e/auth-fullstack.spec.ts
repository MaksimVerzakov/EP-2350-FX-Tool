import { test, expect } from '@playwright/test';
import { nav } from './helpers';

/**
 * Unmocked full-stack E2E tests: zero `page.route()` interception on `/api/*`.
 * Exercises the real `src/library/api.ts` + SQLite middleware (`scripts/vite-library-api.ts`)
 * and verifies real browser HttpOnly session cookies, reload persistence, D1 writes, and logout.
 */
test.describe('Full-stack Auth & Community Library (unmocked /api)', () => {
  test('real OTP sign-in, HttpOnly cookie persistence across reload, pack submit to DB, and logout', async ({
    page,
    context,
    request
  }) => {
    const tag = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const email = `e2e-${tag}@example.com`;
    const packName = `E2E FULLSTACK ${tag.toUpperCase()}`;

    // 1. Library loads real seeded community packs from SQLite without any mocks
    await page.goto('/');
    const packs = page.getByTestId('packs');
    await expect(packs.locator('article').filter({ hasText: 'Squeeze Tape Dub' })).toBeVisible();

    // 2. Create a unique valid pack so its content_hash never collides across runs
    await page.getByRole('button', { name: 'New pack', exact: true }).click();
    await page.getByPlaceholder('PACK NAME').fill(packName);
    await page.getByPlaceholder('PRESET NAME').fill(`TAKE ${tag.toUpperCase()}`);
    await page.getByRole('button', { name: /ADD EFFECT/i }).first().click();
    await page.getByRole('button', { name: /LOWPASS/i }).first().click();

    // 3. Open Submit to library -> real /api/config + /api/auth/me (signed out)
    await page.getByRole('button', { name: 'Submit to library' }).click();
    const dialog = page.getByTestId('submit-pack-dialog');
    await expect(dialog.getByTestId('auth-step-email')).toBeVisible();

    // 4. Request real 6-digit OTP via POST /api/auth/request-code
    await dialog.getByLabel('Email').fill(email);
    await dialog.getByRole('button', { name: 'Send code' }).click();
    await expect(dialog.getByTestId('auth-step-code')).toContainText(email);

    // Fetch the real generated OTP captured by the dev-only E2E sink
    const otpRes = await request.get(`/__dev/last-otp?email=${encodeURIComponent(email)}`);
    expect(otpRes.status()).toBe(200);
    const { code } = (await otpRes.json()) as { code: string };
    expect(code).toMatch(/^\d{6}$/);

    // 5. Wrong code is rejected by the real backend (401)
    const wrongCode = code === '000000' ? '999999' : '000000';
    await dialog.getByLabel('6-digit code').fill(wrongCode);
    await dialog.getByRole('button', { name: 'Verify' }).click();
    await expect(dialog.getByRole('alert')).toContainText(/invalid or expired code/i);

    // 6. Real code succeeds and sets an HttpOnly SameSite=Lax cookie scoped to /api
    await dialog.getByLabel('6-digit code').fill(`${code.slice(0, 3)} ${code.slice(3)}`);
    await dialog.getByRole('button', { name: 'Verify' }).click();
    await expect(dialog.getByTestId('auth-signed-in-bar')).toContainText(email);

    // Verify browser JS cannot read the HttpOnly session cookie, while browser cookie jar holds it
    expect(await page.evaluate(() => document.cookie)).not.toContain('ep2350_session');
    const cookiesAfterLogin = await context.cookies();
    const sessionCookie = cookiesAfterLogin.find((c) => c.name === 'ep2350_session');
    expect(sessionCookie).toBeTruthy();
    expect(sessionCookie?.httpOnly).toBe(true);
    expect(sessionCookie?.sameSite).toBe('Lax');
    expect(sessionCookie?.path).toBe('/api');

    // 7. Reload the entire page: browser must automatically send the HttpOnly cookie to /api/auth/me
    await page.reload();
    await expect(page.getByPlaceholder('PACK NAME')).toHaveValue(packName);
    await page.getByRole('button', { name: 'Submit to library' }).click();
    const dialogAfterReload = page.getByTestId('submit-pack-dialog');
    await expect(dialogAfterReload.getByTestId('auth-signed-in-bar')).toContainText(email);

    // Server assigns a Reddit-style auto-generated username (Adjective-Noun-####) shown in the signed-in bar
    const meRes = await page.evaluate(async () => {
      const r = await fetch('/api/auth/me', { credentials: 'same-origin' });
      return r.json();
    });
    const generatedHandle: string = meRes.user?.displayName || '';
    expect(generatedHandle).toMatch(/^[A-Z][a-z]+-[A-Z][a-z]+-\d{4}$/);
    await expect(dialogAfterReload.getByTestId('auth-username')).toContainText(generatedHandle);
    await expect(dialogAfterReload.getByLabel('Author')).toHaveCount(0);

    // 8. Submit the pack to real POST /api/presets (server credits the generated handle automatically)
    await dialogAfterReload.getByLabel('Description').fill('Created by real unmocked E2E test.');
    await dialogAfterReload.getByRole('button', { name: 'Submit' }).click();
    await expect(dialogAfterReload).toHaveCount(0);
    await expect(page.getByTestId('toast')).toContainText(/submitted to the library/i);

    // 9. Newly submitted pack appears in the live Library search results under the generated Reddit-style handle,
    //    with YOURS badge + Edit & Delete controls because this browser is signed in
    await nav(page, 'LIBRARY');
    await page.getByLabel('Search packs').fill(tag);
    const createdCard = packs.locator('article').filter({ hasText: new RegExp(tag, 'i') });
    await expect(createdCard).toHaveCount(1);
    await expect(createdCard).toContainText(new RegExp(`by\\s+${generatedHandle}`, 'i'));
    await expect(createdCard).toContainText(/yours/i);

    // 10. Edit the published pack via real PUT /api/presets/:id and verify persistence across reload
    const updatedTitle = `Edited ${tag.toUpperCase()}`;
    await createdCard.getByRole('button', { name: /^Edit / }).click();
    const editDialog = page.getByTestId('edit-community-pack-dialog');
    await expect(editDialog).toContainText(generatedHandle);
    await editDialog.getByLabel('Name').fill(updatedTitle);
    await editDialog.getByLabel('Description').fill('Updated via unmocked PUT /api/presets/:id.');
    await editDialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(editDialog).toHaveCount(0);
    await expect(page.getByTestId('toast')).toContainText(/pack updated/i);
    await expect(createdCard).toContainText(updatedTitle);
    await expect(createdCard).toContainText('Updated via unmocked PUT /api/presets/:id.');

    await page.reload();
    await page.getByLabel('Search packs').fill(tag);
    const reloadedCard = packs.locator('article').filter({ hasText: updatedTitle });
    await expect(reloadedCard).toHaveCount(1);
    await expect(reloadedCard).toContainText('Updated via unmocked PUT /api/presets/:id.');

    // 11. Delete the published pack via real DELETE /api/presets/:id and verify removal persists across reload
    await reloadedCard.getByRole('button', { name: `Delete ${updatedTitle}` }).click();
    const deleteDialog = page.getByRole('alertdialog', { name: 'Delete pack?' });
    await expect(deleteDialog).toContainText(updatedTitle);
    await deleteDialog.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByTestId('toast')).toContainText(/deleted from the library/i);
    await expect(reloadedCard).toHaveCount(0);

    await page.reload();
    await page.getByLabel('Search packs').fill(tag);
    await expect(packs.locator('article').filter({ hasText: new RegExp(tag, 'i') })).toHaveCount(0);

    // 12. Re-opening Submit to library keeps displaying the generated handle, and Sign out revokes cookie
    await nav(page, 'EDITOR');
    await page.getByRole('button', { name: 'Submit to library' }).click();
    const dialogBeforeLogout = page.getByTestId('submit-pack-dialog');
    await expect(dialogBeforeLogout.getByTestId('auth-username')).toContainText(generatedHandle);
    await dialogBeforeLogout.getByRole('button', { name: 'Sign out' }).click();
    await expect(dialogBeforeLogout.getByTestId('auth-step-email')).toBeVisible();

    const cookiesAfterLogout = await context.cookies();
    expect(cookiesAfterLogout.find((c) => c.name === 'ep2350_session')).toBeUndefined();

    // Reloading after sign out stays signed out
    await page.reload();
    await page.getByRole('button', { name: 'Submit to library' }).click();
    await expect(page.getByTestId('submit-pack-dialog').getByTestId('auth-step-email')).toBeVisible();
  });
});
