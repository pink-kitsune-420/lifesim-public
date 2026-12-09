import { expect, test } from './fixtures';

test('the setting menu stays named and all destinations fit on a landscape phone', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  const opener = page.locator('[data-hub-btn="settings"]');
  expect((await opener.locator('.pause-label').boundingBox())!.width).toBeGreaterThan(20);
  await opener.click();
  const hub = page.getByRole('dialog', { name: 'Settings, paused' });
  await expect(hub.getByRole('heading', { name: 'General & Display', exact: true })).toBeVisible();
  for (const tab of await hub.locator('.mobile-tabs [data-section]').all()) await expect(tab).toBeInViewport({ ratio: 1 });
  await hub.getByRole('button', { name: 'Back to the world' }).click();
  const phoneOpener = page.locator('[data-hub-btn="device"]');
  await phoneOpener.click();
  const phone = page.locator('dialog.device-backdrop');
  await expect(phone.getByRole('region', { name: 'Today at a glance' })).toBeVisible();
});

test('pause keeps keyboard focus and returns to the selected destination', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start with defaults' }).click();
  const opener = page.locator('[data-hub-btn="settings"]');
  await opener.focus();
  await page.keyboard.press('Enter');
  const hub = page.getByRole('dialog', { name: 'Settings, paused' });
  await expect(hub.getByRole('heading', { level: 2 })).toBeFocused();
  const visibleButtons = hub.locator('button:visible');
  await page.keyboard.press('Shift+Tab');
  await expect(visibleButtons.first()).toBeVisible();
  const aiNav = hub.locator('.hub-rail [data-rail-section="ai"]:visible, .mobile-tabs [data-section="ai"]:visible').first();
  await aiNav.press('Enter');
  await expect(hub.getByRole('heading', { name: 'AI & Mods', exact: true })).toBeFocused();
  await page.goBack();
  await expect(hub.getByRole('heading', { name: 'General & Display', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
});

test('Tab and Shift+Tab stay in All actions until it is dismissed', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start with defaults' }).click();
  const opener = page.getByRole('button', { name: 'All actions…' });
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
