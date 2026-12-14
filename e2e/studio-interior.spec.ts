import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, garmentMoves } from '@lifesim/bundled';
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
  await page.goto('/');
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'coat.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(g.save())) });
  await page.getByRole('button', { name: /^Room garments/ }).press('Enter');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('3D room').press('Enter');
  return button;
}
test('Pick a 3D support, resize, cancel the walk, carry and release one exact coat', async ({ page }) => {
  test.slow();
  const button = await openRoom(page);
  const room = page.locator('dialog[aria-labelledby=roomGarmentsTitle]');
  const scene = room.locator('.map canvas');
  const marker = button('Select Console table · 1 placed');
  await expect(marker).toBeVisible();
  await button('Select Floor · Empty').click();
  await expect(marker).toHaveAttribute('aria-pressed', 'false');
  // Click the actual fold, not the leader button.
  const point = await room
    .locator('.leaders line')
    .first()
    .evaluate((el) => ({ x: Number(el.getAttribute('x1')), y: Number(el.getAttribute('y1')) + 2 }));
  await scene.click({ position: point });
  await expect(marker).toHaveAttribute('aria-pressed', 'true');
  await page.setViewportSize(page.viewportSize()!.width > 700 ? { width: 390, height: 844 } : { width: 1366, height: 614 });
  await expect(button('3D room')).toHaveAttribute('aria-pressed', 'true');
  await button('Pick up in 3D').click();
  await page.getByText('Walking to garment spot…', { exact: true }).waitFor({ timeout: 30000 });
  await page.keyboard.press('Escape');
  await expect(marker).toHaveAttribute('aria-pressed', 'true');
  await button('Pick up in 3D').click();
  await button('Carry').press('Enter');
  await expect(button('Select Console table · Empty')).toBeVisible();
  await button('Select Floor · Empty').click();
  await expect(room.getByLabel('Individual garment', { exact: true })).toHaveValue('1');
  await button('Place in 3D').click();
  await page.getByText('Carrying garment…', { exact: true }).waitFor({ timeout: 30000 });
  await button('Set down').click();
  await button('Confirm placement').click();
  await expect(button('Select Floor · 1 placed')).toBeVisible();
  await expect(room.getByLabel('Individual garment', { exact: true })).toHaveValue('1');
  await expect(scene).toBeVisible();
  await button('Done').click();
  await expect(page.getByRole('button', { name: 'Pick up Tailored Wool Coat #1', exact: true })).toBeVisible();
});
test('Missing WebGL leaves every plan action accessible', async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type.startsWith('webgl') ? null : Reflect.apply(get, this, [type, ...rest]);
    } as typeof get;
  });
  const button = await openRoom(page);
  await expect(button('3D room')).toBeDisabled();
  await expect(page.getByText(/3D view unavailable/)).toBeVisible();
  await button('Pick up').click();
  await expect(button('Select Console table · Empty')).toBeVisible();
});
