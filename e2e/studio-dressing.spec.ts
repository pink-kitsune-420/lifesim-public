import { test, expect, openView, cancelLook } from './fixtures';
import type { Game } from '@lifesim/engine';

test('keyboard jacket removal waits for a decision and commits one change', async ({ page }) => {
  test.slow();
  await page.goto('/#animation-lab');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.getByRole('tab', { name: 'Character', exact: true }).click();
  await button('Pause').click();
  await button('Clothing').click();
  await button('Wear jacket').click();
  await page.getByLabel('Instant', { exact: true }).uncheck();
  await expect(button('Unzip')).toBeVisible();
  await button('Take off').press('Enter');
  await expect(button('Stop')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(button('Take off')).toBeFocused();
  await button('Take off').press('Enter');
  await expect(button('Place down')).toBeVisible({ timeout: 18000 });
  await page.keyboard.press('Tab');
  await expect(button('Stow jacket')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(button('Put on')).toBeVisible({ timeout: 12000 });
  await expect(page.locator('.wardrobe [role=status]')).toContainText('studio floor');
  await button('Undo').click();
  await expect(button('Take off')).toBeVisible();
  await button('Redo').click();
  await expect(button('Put on')).toBeVisible();
  await page.getByLabel('Instant', { exact: true }).check();
  await button('Put on').press('Enter');
  await expect(button('Unzip')).toBeVisible();
});

test('Look Studio requires explicit consent before changing an owned jacket', async ({ page }) => {
  test.slow();
  await page.goto('/');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.getByTestId('title-customize-character').click();
  await button('4. Review & Start').click();
  await button('Start life').click();
  const hub = await openView(page, 'me');
  const edit = hub.getByRole('button', { name: 'Edit Body & Outfit' });
  const owned = () =>
    page.evaluate(
      () =>
        ((globalThis as unknown as { lifesim: { session: { game: Game } } }).lifesim.session.game.player.flags.worn as Record<string, string>)
          ?.outerwear ?? '',
    );
  await page.evaluate(() => {
    const session = (globalThis as unknown as { lifesim: { session: { mutate: (f: (g: Game) => void) => void } } }).lifesim.session;
    session.mutate((g) => {
      g.emit('move', { who: g.player.id, to: g.player.homeId! });
      g.give(g.player.id, 'denim-jacket');
    });
  });
  async function open() {
    await edit.click();
    const expand = page.getByRole('button', { name: /Expand Preview/ });
    if (await expand.isVisible()) await expand.click();
    await button('Clothing').click();
  }
  const opt = page.getByRole('checkbox', { name: /Vintage Denim Jacket/ });
  await open();
  if (await button('Wear jacket').isVisible()) await button('Wear jacket').click();
  await expect(opt).not.toBeChecked();
  await opt.check();
  await cancelLook(page);
  expect(await owned()).toBe('');
  await open();
  if (await button('Wear jacket').isVisible()) await button('Wear jacket').click();
  await expect(opt).not.toBeChecked();
  await button('Save Look').click();
  expect(await owned()).toBe('');
  await open();
  await opt.check();
  await button('Save Look').click();
  expect(await owned()).toBe('denim-jacket');
  await open();
  await page.getByLabel('Instant', { exact: true }).check();
  await button('Take off').click();
  await expect(opt).not.toBeChecked();
  await opt.check();
  await button('Save Look').click();
  expect(await owned()).toBe('');
});
