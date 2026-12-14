import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { test, expect } from './fixtures';

test('A placement commits only after release, can be cancelled and reverses into dressing', async ({ page }) => {
  test.slow();
  const { content } = loadMods(
    BUNDLED_MODS,
    DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
  );
  const game = Game.create(content, 'city.new-in-town', { seed: 9, player: { name: 'Kai', age: 26, pronouns: 'they' } });
  const who = game.player.id;
  game.emit('move', { who, to: game.player.homeId! });
  game.give(who, 'wool-coat', 2);
  game.emit('style.equip', { who, slot: 'outerwear', garment: 'wool-coat' });
  await page.goto('/');
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'coat.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(game.save())) });
  await page.locator('[data-hub-btn=character]').click();
  const item = page.getByLabel('Individual garment', { exact: true });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const surface = page.getByLabel('Placement surface', { exact: true });
  const current = item.locator('option:checked');
  await surface.selectOption('console');
  await button('Place in 3D').click();
  await button('Set down').press('Enter');
  await expect(button('Confirm placement')).toBeVisible({ timeout: 30000 });
  await page.keyboard.press('Escape');
  await expect(current).toContainText('Worn');
  await button('Place in 3D').click();
  await button('Set down').click();
  await button('Confirm placement').press('Enter');
  await expect(current).toContainText('Console table');
  const serial = await item.inputValue();
  await item.selectOption({ index: 1 });
  await surface.selectOption('console');
  await expect(button('Place on Console table')).toBeDisabled();
  await item.selectOption(serial);
  await button('Pick up in 3D').click();
  await button('Put on').click();
  await button('Confirm wear').press('Enter');
  await expect(current).toContainText('Worn');
  await expect(item).toHaveValue(serial);
  await expect(item.locator('option')).toHaveCount(2);
});

for (const width of [390, 1366]) {
  test('Room map addresses copies and returns focus at ' + width, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width, height: width === 390 ? 844 : 614 });
    const { content } = loadMods(
      BUNDLED_MODS,
      DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
    );
    const game = Game.create(content, 'city.new-in-town', { seed: 9, player: { name: 'Kai', age: 26, pronouns: 'they' } });
    const who = game.player.id;
    game.emit('move', { who, to: game.player.homeId! });
    game.give(who, 'wool-coat', 2);
    game.emit('style.equip', { who, slot: 'outerwear', garment: 'wool-coat' });
    await page.goto('/');
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: 'coat.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(game.save())) });

    const open = page.getByRole('button', { name: /^Room garments/ });
    await open.press('Enter');
    const dialog = page.locator('dialog[aria-labelledby="roomGarmentsTitle"]');
    const button = (name: string) => dialog.getByRole('button', { name, exact: true });
    const garment = dialog.getByLabel('Individual garment', { exact: true });
    await button('Select Console table · Empty').press('Enter');
    await button('Place on Console table').click();
    await expect(button('Select Console table · 1 placed')).toHaveAttribute('aria-pressed', 'true');
    await expect(garment.locator('option:checked')).toContainText('#1 · Here');
    await garment.selectOption('2');
    await expect(button('Place on Console table')).toBeDisabled();
    await button('Select Floor · Empty').click();
    await button('Place on home floor').click();
    await expect(button('Select Floor · 1 placed')).toBeVisible();
    await button('Select Console table · 1 placed').click();
    await button('Pick up in 3D').click();
    await page.getByRole('button', { name: 'Carry', exact: true }).waitFor({ timeout: 30000 });
    await page.keyboard.press('Escape');
    await expect(button('Pick up')).toBeVisible();
    await button('Pick up').click();
    await button('Select Floor · 1 placed').click();
    await garment.selectOption('1');
    await button('Place on home floor').click();
    await expect(button('Select Floor · 2 placed')).toBeVisible();
    await garment.selectOption('2');
    await button('Pick up and wear').click();
    await expect(button('Select Floor · 1 placed')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(open).toBeFocused();
    await expect(page.getByRole('button', { name: 'Pick up Tailored Wool Coat #1', exact: true })).toBeVisible();
  });
}
