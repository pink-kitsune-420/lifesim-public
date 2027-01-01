import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { expect, test, watchErrors } from './fixtures';

// What somebody lets go of falls, rolls, lies where it came to rest, and still lies there after a reload.
const ITEMS = ['apple', 'ing.milk', 'umbrella', 'ing.honey', 'ing.olive-oil', 'ing.tomatoes', 'ing.eggs', 'toolbox'];

for (const view of ['top-down', '3d'] as const)
  test(`things fall out of their hands and lie as they fell: ${view}`, async ({ page }) => {
    test.slow();
    const errors = watchErrors(page);
    const shot = (name: string) => page.screenshot({ path: `test-results/screens/things-${name}-${view}-${test.info().project.name}.png` });
    const game = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
      seed: 9,
      player: { name: 'Kai', age: 26, pronouns: 'they' },
    });
    for (const item of ITEMS) game.emit('item.add', { who: game.player.id, item, qty: 1 });
    const pieces = [{ key: 'sofa', of: 'sofa', x: 0, z: -2.6, turn: 0, w: 1.9, d: 0.9, h: 0.84 }];
    game.emit('home.arrange', { place: 'riverside.flat', room: 'living', layout: { w: 8.95, d: 9.94, pieces } });
    await page.addInitScript((mode) => localStorage.setItem('lifesim.worldViewMode.v1', mode), view);
    await page.goto('/');
    await page
      .locator('input[type=file]')
      .first()
      .setInputFiles({ name: 'things.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(game.save())) });
    await expect(page.getByRole('button', { name: 'Actions', exact: true })).toBeVisible({ timeout: 30_000 });
    const lies = () =>
      page.evaluate(() => {
        const { world } = (globalThis as unknown as { lifesim: { session: { game: Game } } }).lifesim.session.game;
        return Object.values((world.flags.groundItems ?? {}) as unknown as Record<string, { x: number; z: number; y?: number; tilt?: number[] }>);
      });
    await page.waitForTimeout(1500);
    for (const item of ITEMS) {
      await page.evaluate((id) => {
        (globalThis as unknown as { lifesim: { session: { perform(key: string): unknown } } }).lifesim.session.perform(`core-life.put-down||${id}`);
      }, item);
      await page.waitForTimeout(item === 'umbrella' ? 120 : 500);
      if (item === 'umbrella') await shot('falling');
    }
    // All of them have come to rest, and the game knows where and how.
    await expect.poll(async () => (await lies()).filter((t) => t.y !== undefined).length, { timeout: 20_000 }).toBe(ITEMS.length);
    expect((await lies()).some((t) => t.tilt)).toBe(true);
    await shot('fallen');
    const before = await lies();
    await page.reload();
    await page
      .getByRole('button', { name: /^Continue/ })
      .first()
      .click();
    await expect(page.getByRole('button', { name: 'Actions', exact: true })).toBeVisible({ timeout: 30_000 });
    expect(await lies()).toEqual(before);
    await page.waitForTimeout(1500);
    await shot('reloaded');
    // Walk right through them.
    await page.keyboard.down('ArrowDown');
    await page.waitForTimeout(700);
    await page.keyboard.up('ArrowDown');
    await expect.poll(async () => JSON.stringify(await lies()) !== JSON.stringify(before), { timeout: 20_000 }).toBe(true);
    await shot('kicked');
    expect(errors).toEqual([]);
  });
