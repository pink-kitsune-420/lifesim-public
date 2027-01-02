import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import type { Page } from '@playwright/test';
import { expect, test, watchErrors } from './fixtures';

// The mug and the plate on a table are part of its drawing until somebody takes one: then it is a thing like any other, the
// table is drawn without it, and both are still so after a reload.
type Live = { lifesim: { session: { game: Game } } };
type Lies = { id: string; home?: { piece: string; bit: string }; look?: unknown[]; x: number; y?: number };

const world = (page: Page) =>
  page.evaluate(() => {
    const { flags } = (globalThis as unknown as Live).lifesim.session.game.world;
    return {
      gone: ((flags.smallGone ?? {}) as unknown as Record<string, Record<string, Record<string, string[]>>>)['riverside.flat']?.living ?? {},
      lies: Object.values((flags.groundItems ?? {}) as unknown as Record<string, Lies>),
    };
  });

for (const view of ['top-down', 'side-2d', '3d'] as const)
  test(`a mug comes off the table it was drawn on: ${view}`, async ({ page }) => {
    test.slow();
    const errors = watchErrors(page);
    const shot = (name: string) => page.screenshot({ path: `test-results/screens/small-${name}-${view}-${test.info().project.name}.png` });
    const game = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
      seed: 9,
      player: { name: 'Kai', age: 26, pronouns: 'they' },
      options: { 'core-life.breaks': 'none' },
    });
    const pieces = [
      { key: 'table', of: 'table', x: 0, z: 1, turn: 0, w: 0.9, d: 0.9 },
      { key: 'bookcase', of: 'bookcase', x: -1.6, z: 0.6, turn: 90, w: 1.2, d: 0.35 },
      { key: 'sofa', of: 'sofa', x: 2, z: 0.4, turn: -90, w: 1.8, d: 0.85 },
    ];
    game.emit('home.arrange', { place: 'riverside.flat', room: 'living', layout: { w: 8.95, d: 9.94, pieces } });
    await page.addInitScript((mode) => localStorage.setItem('lifesim.worldViewMode.v1', mode), view);
    await page.goto('/');
    await page
      .locator('input[type=file]')
      .first()
      .setInputFiles({ name: 'small.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(game.save())) });
    await expect(page.getByRole('button', { name: 'Actions', exact: true })).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(view === '3d' ? 4000 : 1500);
    await shot('before');
    expect(await world(page)).toEqual({ gone: {}, lies: [] });

    // Nothing else lies about, so the key reaches for what stands on the table.
    const hud = page.getByTestId('hands-hud');
    const count = async () => {
      const { gone, lies } = await world(page);
      return [gone.table?.length ?? 0, lies.length];
    };
    await page.keyboard.press('z');
    await expect(hud).toBeVisible();
    expect(await count()).toEqual([1, 0]);
    await page.waitForTimeout(700);
    await shot('held');
    await page.keyboard.press('v');
    await expect(hud).toBeHidden({ timeout: 10_000 });

    if (view === 'top-down') {
      // By hand: pressed and pulled, it comes along with the pointer.
      const area = (await page.locator('canvas').first().boundingBox())!;
      const [x0, y0] = [area.x + area.width / 2, area.y + area.height / 2];
      for (let dy = 60; dy <= 150 && !(await hud.isVisible()); dy += 9)
        for (let dx = -45; dx <= 45 && !(await hud.isVisible()); dx += 9) {
          await page.mouse.move(x0 + dx, y0 + dy);
          await page.mouse.down();
          await page.mouse.move(x0 + dx + 14, y0 + dy);
          await page.waitForTimeout(40);
          if (await hud.isVisible()) break;
          // That was the camera: back with it.
          await page.mouse.move(x0 + dx, y0 + dy);
          await page.mouse.up();
        }
      await expect(hud).toBeVisible();
      await shot('by-hand');
      await page.mouse.up();
      await expect(hud).toBeHidden();
    } else await page.keyboard.press('Shift+Z');
    await expect.poll(count, { timeout: 15_000 }).toEqual([2, 1]);

    // Out of the bag again, it is still the one that stood there.
    await page.evaluate(() => {
      const { session } = (globalThis as unknown as { lifesim: { session: { game: Game; perform(key: string): unknown } } }).lifesim;
      const bag = session.game.player.inventory;
      session.perform(`core-life.hold||${Object.keys(bag).find((id) => id.startsWith('small.'))}`);
    });
    await expect(hud).toBeVisible();
    await page.waitForTimeout(500);
    await page.keyboard.press('f');
    await expect.poll(count, { timeout: 15_000 }).toEqual([2, 2]);
    await page.waitForTimeout(2000);
    await shot('both-off');
    const after = await world(page);
    expect(after.lies.filter((l) => l.home?.piece === 'table' && l.look?.length)).toHaveLength(2);

    await page.reload();
    await page
      .getByRole('button', { name: /^Continue/ })
      .first()
      .click();
    await expect(page.getByRole('button', { name: 'Actions', exact: true })).toBeVisible({ timeout: 30_000 });
    expect(await world(page)).toEqual(after);
    await page.waitForTimeout(1500);
    await shot('reloaded');
    expect(errors).toEqual([]);
  });
