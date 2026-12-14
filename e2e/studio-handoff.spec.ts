import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, garmentMoves } from '@lifesim/bundled';
import { test, expect } from './fixtures';

test('Adding and removing a coat provider preserves independent cuff history', async ({ page }) => {
  test.slow();
  await page.goto('/#animation-lab');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.getByRole('tab', { name: 'Character', exact: true }).click();
  await button('Pause').click();
  await button('Clothing').click();
  await button('Layers').click();
  await button('Try coat').click();
  const cuff = page.getByLabel('Handle position', { exact: true });
  await cuff.fill('43');
  await cuff.blur();
  await page.evaluate(() => {
    const host = globalThis as unknown as { __LIFESIM_MOD_API__: { studio: typeof import('@lifesim/bundled') }; removeCoat: () => boolean };
    host.removeCoat = host.__LIFESIM_MOD_API__.studio.registerOuterwearPath({
      version: 1,
      style: 'test.handoff:short',
      item: 'wool-coat',
      closure: 'open',
      name: 'short coat',
      sleeve: 0.6,
      fold: 1,
      reach: 0.26,
      seconds: 2,
    });
  });
  await button('Clothing').click();
  await button('Adjust').click();
  await expect(cuff).toHaveValue('43');
  await button('Undo').click();
  await expect(cuff).toHaveValue('0');
  expect(await page.evaluate(() => (globalThis as unknown as { removeCoat: () => boolean }).removeCoat())).toBe(true);
  await button('Clothing').click();
  await button('Adjust').click();
  await button('Redo').click();
  await expect(cuff).toHaveValue('43');
});

test('Escaping a shared grip keeps both copies and finishing gives exactly one', async ({ page }) => {
  test.slow();
  const { content } = loadMods(
    BUNDLED_MODS,
    DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
  );
  const game = Game.create(content, 'city.new-in-town', { seed: 9, player: { name: 'Kai', age: 26, pronouns: 'they' } });
  const who = game.player.id;
  game.emit('move', { who, to: game.player.homeId! });
  game.give(who, 'denim-jacket', 2);
  const recipient = 'tom';
  game.emit('move', { who: recipient, to: game.player.location });
  game.setRelFlag(who, recipient, 'knowsName', true);
  game.setRelFlag(recipient, who, 'knowsName', true);
  game.emit('relation.add', { from: recipient, to: who, deltas: { 'rel.trust': 50, 'rel.affection': 50, 'rel.tension': -50 } });
  const gift = garmentMoves(game).find((m) => m.enabled && m.move.recipient === recipient)!;
  await page.goto('/');
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'gift.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(game.save())) });
  await page.locator('[data-hub-btn=character]').click();
  const region = page.getByRole('region', { name: 'Individual garments' });
  const copies = region.getByLabel('Individual garment', { exact: true });
  await copies.selectOption(String(gift.move.serial));
  await region.getByLabel('Offer garment to', { exact: true }).selectOption(recipient);
  const button = (name: string) => region.getByRole('button', { name, exact: true });
  await button('Review gift').click();
  await button('Hand over in 3D').click();
  const finish = button('Finish gift');
  await expect(finish).toBeVisible({ timeout: 30000 });
  await page.keyboard.press('Escape');
  await expect(finish).toBeHidden();
  await expect(copies.locator('option')).toHaveCount(2);
  await button('Hand over in 3D').click();
  await finish.press('Enter');
  await expect(copies.locator('option')).toHaveCount(1, { timeout: 30000 });
  await expect(copies).not.toHaveValue(String(gift.move.serial));
});
