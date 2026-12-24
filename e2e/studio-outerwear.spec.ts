import { test, expect, openView, cancelLook } from './fixtures';
import type { Game } from '@lifesim/engine';

test('Remember a parka look on one numbered copy, cancel, recall and clear', async ({ page }) => {
  test.slow();
  await page.goto('/');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.getByTestId('title-customize-character').click();
  await button('4. Review & Start').click();
  await button('Start life').click();
  const hub = await openView(page, 'me');
  await page.evaluate(() => {
    const session = (globalThis as unknown as { lifesim: { session: { mutate: (f: (g: Game) => void) => void } } }).lifesim.session;
    session.mutate((g) => g.give(g.player.id, 'waterproof-parka', 2));
  });
  const picker = page.getByRole('dialog', { name: 'Garment looks', exact: true });
  const copy = picker.getByRole('combobox', { name: 'Garment copy' });
  const color = picker.getByRole('combobox', { name: 'Garment color' });
  const open = async () => {
    await hub.getByRole('button', { name: 'Edit Body & Outfit' }).click();
    await button('Garment looks').click();
  };
  await open();
  const parkas = copy.locator('option').filter({ hasText: 'Waterproof Parka' });
  await expect(parkas).toHaveCount(2);
  const serial = (await parkas.nth(1).getAttribute('value'))!;
  const remember = async () => {
    await copy.selectOption(serial);
    await color.selectOption('rust');
    await button('Remember on #' + serial).click();
    await expect(button('Remember #' + serial)).toBeVisible();
  };
  await remember();
  await cancelLook(page);
  await open();
  await expect(parkas.filter({ hasText: 'Saved' })).toHaveCount(0);
  await remember();
  await button('Save Look').click();
  await open();
  await expect(parkas.filter({ hasText: 'Saved' })).toHaveCount(1);
  await copy.selectOption(serial);
  await expect(picker).toContainText('Terracotta');
  await button('Recall look').click();
  await button('Garment looks').click();
  await copy.selectOption(serial);
  await button('Clear on save').click();
  await button('Save Look').click();
  await open();
  await expect(parkas.filter({ hasText: 'Saved' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();
  await expect(button('Save Look')).toBeVisible();
});
