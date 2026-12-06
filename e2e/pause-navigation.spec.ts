import { expect, test } from './fixtures';

test('the setting menu stays named and all destinations fit on a landscape phone', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start with defaults' }).click();
  const opener = page.getByRole('button', { name: /Phone \(pause screen\)/ });
  expect((await opener.locator('.pause-label').boundingBox())!.width).toBeGreaterThan(20);
  await opener.click();
  const hub = page.getByRole('dialog', { name: 'Phone, paused' });
  await expect(hub.getByRole('heading', { name: 'Phone', exact: true })).toBeVisible();
  await expect(hub.locator('[data-section]')).toHaveCount(7);
  for (const tile of await hub.locator('[data-section]').all()) await expect(tile).toBeInViewport({ ratio: 1 });
  await expect(hub.getByRole('list', { name: "What's new" })).toBeVisible();
});

test('pause keeps keyboard focus and returns to the selected destination', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start with defaults' }).click();
  const opener = page.getByRole('button', { name: /\(pause screen\)/ });
  await opener.focus();
  await page.keyboard.press('Enter');
  const hub = page.getByRole('dialog', { name: /paused$/ });
  await expect(hub.getByRole('heading', { level: 2 })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(hub.locator('button').last()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(hub.getByRole('button', { name: 'Back to the world' })).toBeFocused();
  const settings = hub.locator('[data-section=settings]');
  await settings.press('Enter');
  await expect(hub.getByRole('heading', { name: 'Settings', exact: true })).toBeFocused();
  await page.goBack();
  await expect(settings).toBeFocused();
  const update = hub.locator('button.note').first();
  // A touch browser may deliver the click while focus is still on the previous tile.
  await update.dispatchEvent('click');
  await hub.getByRole('button', { name: 'Back to Phone' }).click();
  await expect(update).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
});

test('Tab and Shift+Tab stay in Act until it is dismissed', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start with defaults' }).click();
  const opener = page.getByRole('button', { name: 'Act', exact: true });
  await opener.click();
  const menu = page.getByRole('dialog', { name: 'What do you do?' });
  const close = menu.getByRole('button', { name: 'Close', exact: true });
  const last = menu.locator('button:enabled:visible').last();
  await last.press('Tab');
  await expect(close).toBeFocused();
  await close.press('Shift+Tab');
  await expect(last).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
});
