import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import type { Page } from '@playwright/test';
import { expect, test, watchErrors } from './fixtures';

// Take a jar in your hands, set it down on a book on the table, throw another thing, drag one with the pointer: in every
// view that has room to walk in, with the buttons, the keys and the pointer, and it all still lies there after a reload.
type Lies = { id: string; x: number; z: number; y?: number; up?: true; home?: object };
type Live = { lifesim: { session: { game: Game } } };

const lies = (page: Page) =>
  page.evaluate(() =>
    Object.values(((globalThis as unknown as Live).lifesim.session.game.world.flags.groundItems ?? {}) as unknown as Record<string, Lies>),
  );
const inHand = (page: Page) =>
  page.evaluate(() => {
    const { world } = (globalThis as unknown as Live).lifesim.session.game;
    return ((world.flags.inHands ?? {}) as Record<string, string>)[world.playerId] ?? null;
  });

for (const view of ['top-down', 'side-2d', '3d'] as const)
  test(`things are taken in hand, set down, thrown and dragged: ${view}`, async ({ page }) => {
    test.slow();
    const errors = watchErrors(page);
    const shot = (name: string) => page.screenshot({ path: `test-results/screens/hands-${name}-${view}-${test.info().project.name}.png` });
    const game = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
      seed: 9,
      player: { name: 'Kai', age: 26, pronouns: 'they' },
    });
    for (const item of ['laptop', 'ing.honey', 'apple']) game.emit('item.add', { who: game.player.id, item, qty: 1 });
    const pieces = [{ key: 'table', of: 'table', x: 0, z: 1, turn: 0, w: 1.6, d: 0.9, h: 0.75 }];
    game.emit('home.arrange', { place: 'riverside.flat', room: 'living', layout: { w: 8.95, d: 9.94, pieces } });
    await page.addInitScript((mode) => localStorage.setItem('lifesim.worldViewMode.v1', mode), view);
    await page.goto('/');
    await page
      .locator('input[type=file]')
      .first()
      .setInputFiles({ name: 'hands.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(game.save())) });
    await expect(page.getByRole('button', { name: 'Actions', exact: true })).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(1500);
    const hud = page.getByTestId('hands-hud');
    const hold = async (item: string) => {
      await page.evaluate((id) => {
        (globalThis as unknown as { lifesim: { session: { perform(key: string): unknown } } }).lifesim.session.perform(`core-life.hold||${id}`);
      }, item);
      await expect(hud).toBeVisible();
      await page.waitForTimeout(700);
    };
    const settled = (n: number) => expect.poll(async () => (await lies(page)).length, { timeout: 15_000 }).toBe(n);

    await hold('laptop');
    await shot('carried');
    await hud.getByRole('button', { name: 'Set down' }).click();
    await settled(1);
    await expect(hud).toBeHidden({ timeout: 10_000 });
    await page.waitForTimeout(1200);
    await hold('ing.honey');
    await page.keyboard.press('f');
    await settled(2);
    await expect(hud).toBeHidden({ timeout: 10_000 });
    await page.waitForTimeout(1500);
    await shot('set-down');
    // The jar stands on the laptop, which is flat and big enough.
    const [laptop, jar] = await lies(page);
    expect(jar!.y! - laptop!.y!).toBeGreaterThan(0.01);

    // Held down, the throw gets harder, and a line shows where it will go.
    await hold('apple');
    const thrower = hud.getByRole('button', { name: 'Throw' });
    const box = (await thrower.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(700);
    await shot('aiming');
    await page.mouse.up();
    await settled(3);
    expect(await inHand(page)).toBeNull();
    await page.waitForTimeout(150);
    await shot('thrown');
    await page.waitForTimeout(6000);
    const before = await lies(page);

    // By hand: press on the jar, and it comes along with the pointer. Less than this far is a click, and they would walk there.
    const canvas = page.locator('canvas').first();
    const area = (await canvas.boundingBox())!;
    const handy = () => page.evaluate(() => /let go to put it there/i.test(document.querySelector('[data-testid=hands-hud]')?.textContent ?? ''));
    let found: { x: number; y: number } | null = null;
    const middle = { x: area.x + area.width / 2, y: area.y + area.height / 2 };
    for (let dy = 0; dy <= 240 && !found; dy += 16)
      for (let dx = -18; dx <= 18 && !found; dx += 18) {
        const at = { x: middle.x + dx, y: middle.y + dy };
        if (!(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName === 'CANVAS', at))) continue;
        await page.mouse.move(at.x, at.y);
        await page.mouse.down();
        await page.mouse.move(at.x + 14, at.y);
        await page.waitForTimeout(40);
        if (await handy()) found = at;
        else {
          await page.mouse.move(at.x, at.y);
          await page.mouse.up();
        }
      }
    expect(found).not.toBeNull();
    await page.mouse.move(found!.x + 40, found!.y - 12, { steps: 12 });
    await page.waitForTimeout(500);
    await shot('dragging');
    await page.mouse.up();
    await expect(hud).toBeHidden();
    await expect.poll(async () => JSON.stringify(await lies(page)) !== JSON.stringify(before), { timeout: 15_000 }).toBe(true);
    await page.waitForTimeout(2500);
    const after = await lies(page);
    // The pointer may have swept something small off the furniture as well, and that has a home there.
    const own = (all: Lies[]) => all.filter((t) => !t.home).length;
    expect(own(after)).toBe(3);

    // With an empty hand, something within reach is pushed away.
    await page.getByRole('button', { name: 'Push', exact: true }).first().click();
    await expect.poll(async () => JSON.stringify(await lies(page)) !== JSON.stringify(after), { timeout: 15_000 }).toBe(true);
    await page.waitForTimeout(2500);
    const pushed = await lies(page);
    expect(own(pushed)).toBe(3);
    await shot('pushed');

    await page.reload();
    await page
      .getByRole('button', { name: /^Continue/ })
      .first()
      .click();
    await expect(page.getByRole('button', { name: 'Actions', exact: true })).toBeVisible({ timeout: 30_000 });
    expect(await lies(page)).toEqual(pushed);
    await page.waitForTimeout(1500);
    await shot('reloaded');
    expect(errors).toEqual([]);
  });

for (const view of ['text', 'vn'] as const)
  test(`things are held, set down and thrown with buttons alone: ${view}`, async ({ page }) => {
    const errors = watchErrors(page);
    const game = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
      seed: 9,
      player: { name: 'Kai', age: 26, pronouns: 'they' },
    });
    game.emit('item.add', { who: game.player.id, item: 'apple', qty: 2 });
    await page.addInitScript((mode) => localStorage.setItem('lifesim.worldViewMode.v1', mode), view);
    await page.goto('/');
    await page
      .locator('input[type=file]')
      .first()
      .setInputFiles({ name: 'hands.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(game.save())) });
    await expect(page.getByRole('button', { name: /^World view mode/ })).toBeVisible({ timeout: 30_000 });
    const hud = page.getByTestId('hands-hud');
    for (const [i, what] of ['Set down', 'Throw'].entries()) {
      await page.evaluate(() => {
        (globalThis as unknown as { lifesim: { session: { perform(key: string): unknown } } }).lifesim.session.perform('core-life.hold||apple');
      });
      await expect(hud).toBeVisible();
      if (!i) await page.screenshot({ path: `test-results/screens/hands-words-${view}-${test.info().project.name}.png` });
      await hud.getByRole('button', { name: what }).click();
      await expect(hud).toBeHidden();
      expect(await inHand(page)).toBeNull();
      // One each time, and the other one stays in the bag.
      const left = await page.evaluate(() => (globalThis as unknown as Live).lifesim.session.game.player.inventory.apple ?? 0);
      expect(left).toBe(1 - i);
      expect((await lies(page)).length).toBeGreaterThan(0);
    }
    expect(errors).toEqual([]);
  });
