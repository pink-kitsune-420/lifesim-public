import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, garmentMoves, placeFurnitureInRoom, currentRoomOf } from '@lifesim/bundled';
import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';

async function openRoom(page: Page) {
  const { content } = loadMods(
    BUNDLED_MODS,
    DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
  );
  const g = Game.create(content, 'city.new-in-town', { seed: 9, player: { name: 'Kai', age: 26, pronouns: 'they' } });
  g.emit('move', { who: g.player.id, to: g.player.homeId! });
  g.give(g.player.id, 'wool-coat', 2);
  const move = garmentMoves(g).find((m) => m.move.mode === 'place' && m.move.serial === 1 && m.move.surface === 'console')!;
  expect(g.perform(move.key).ok).toBe(true);
  g.give(g.player.id, 'study-desk', 1);
  expect(placeFurnitureInRoom(g, g.player.id, g.player.homeId!, 'study-desk', currentRoomOf(g)!.id).ok).toBe(true);
  await page.goto('/');
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'coat.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(g.save())) });
  await page.getByRole('button', { name: /^Room garments/ }).press('Enter');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('3D room').press('Enter');
  return button;
}

test('Carry across the room without staging an inventory change', async ({ page }) => {
  test.slow();
  const button = await openRoom(page);
  const original = button('Select Console table · 1 placed');
  const viewer = page.locator('dialog[aria-labelledby=handoffTitle]');
  const item = page.getByLabel('Individual garment', { exact: true });
  await button('Pick up in 3D').press('Enter');
  await viewer.getByLabel('Destination').selectOption({ index: 1 });
  const route = viewer.getByRole('img', { name: /Route to Oak study desk/ });
  await expect(route).toBeVisible();
  const marker = route.locator('circle').last();
  const start = await marker.getAttribute('cx');
  await button('Walk there').press('Enter');
  await viewer.getByText(/Carrying to /).waitFor();
  await expect.poll(() => marker.getAttribute('cx'), { timeout: 15000 }).not.toBe(start);
  await page.keyboard.press('Escape');
  await expect(original).toHaveAttribute('aria-pressed', 'true');
  await expect(item).toHaveValue('1');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await button('Pick up in 3D').click();
  await viewer.getByLabel('Destination').selectOption({ index: 1 });
  const canvas = await viewer.locator('canvas').elementHandle();
  await button('Walk there').click();
  await button('Set down').click();
  await expect(button('Confirm move')).toBeVisible({ timeout: 30000 });
  expect(await canvas!.evaluate((el) => el.isConnected)).toBe(true);
  await button('Confirm move').press('Enter');
  await expect(button('Select Console table · Empty')).toBeVisible();
  await expect(page.getByRole('button', { name: /Select .*Desk.*1 placed/i })).toHaveAttribute('aria-pressed', 'true');
  await expect(item).toBeFocused();
  await expect(item).toHaveValue('1');
  await page.getByText('Move without animation').click();
  await button('Move to Floor').click();
  await expect(button('Select Floor · 1 placed')).toHaveAttribute('aria-pressed', 'true');
});
