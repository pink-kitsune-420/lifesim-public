import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { test, expect } from './fixtures';

test('A left-hand tote keeps its serial and leaves the accessory slot alone', async ({ page }) => {
  test.slow();
  const { content } = loadMods(
    BUNDLED_MODS,
    DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
  );
  const game = Game.create(content, 'city.new-in-town', { seed: 9, player: { name: 'Kai', age: 26, pronouns: 'they' } });
  const who = game.player.id;
  game.emit('move', { who, to: game.player.homeId! });
  game.give(who, 'canvas-tote', 1);
  game.give(who, 'knit-beanie', 1);
  game.emit('style.equip', { who, slot: 'accessory', garment: 'knit-beanie' });

  await page.goto('/');
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'tote.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(game.save())) });
  await page.locator('[data-hub-btn=character]').click();
  const item = page.getByLabel('Individual garment', { exact: true });
  const current = item.locator('option:checked');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await expect(current).toContainText('Canvas Tote Bag');
  const serial = await item.inputValue();
  await page.getByLabel('Placement surface', { exact: true }).selectOption('console');
  await button('Place in 3D').press('Enter');
  await expect(page.getByText(/Holding the strap in the left hand/)).toBeVisible({ timeout: 30000 });
  await button('Put back on').press('Enter');
  await expect(page.locator('dialog[aria-labelledby=handoffTitle]')).toHaveCount(0, { timeout: 30000 });
  await expect(button('Place in 3D')).toBeVisible();
  await expect(current).toContainText('Worn');
  await button('Place in 3D').press('Enter');
  await button('Set down').press('Enter');
  await expect(button('Confirm placement')).toBeVisible({ timeout: 30000 });
  await page.keyboard.press('Escape');
  await expect(current).toContainText('Worn');
  await button('Place in 3D').press('Enter');
  await button('Set down').press('Enter');
  await button('Confirm placement').press('Enter');
  await expect(current).toContainText('Console table');
  await button('Pick up in 3D').press('Enter');
  await button('Put on').press('Enter');
  await button('Confirm wear').press('Enter');
  await expect(current).toContainText('Worn');
  await expect(item).toHaveValue(serial);
  await item.selectOption('2');
  await expect(current).toContainText('Warm Knit Beanie #2 · Worn');
});
