import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import type { Page } from '@playwright/test';
import { expect, test, watchErrors } from './fixtures';

// A bookcase is pushed over, still lies there after a reload, and is stood up again; a chair is lifted and thrown. With the
// buttons on the screen, as somebody would do it on a phone.
type Live = { lifesim: { session: { game: Game } } };
type Piece = { key: string; x: number; z: number; fallen?: { y: number } };

const pieces = (page: Page) =>
  page.evaluate(() => {
    const { flags } = (globalThis as unknown as Live).lifesim.session.game.world;
    const all = (flags.roomLayouts as unknown as Record<string, Record<string, { pieces: Piece[] }>>)['riverside.flat']!.living!.pieces;
    return Object.fromEntries(all.map((p) => [p.key, p]));
  });

const life = (at: { x: number; z: number; yaw: number }, all: object[]) => {
  const game = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
    seed: 9,
    player: { name: 'Kai', age: 26, pronouns: 'they' },
  });
  game.emit('home.arrange', { place: 'riverside.flat', room: 'living', layout: { w: 8.95, d: 9.94, pieces: all } });
  game.emit('world.position', { place: 'riverside.flat', room: 'living', ...at });
  return JSON.stringify(game.save());
};
const save = (page: Page) => page.evaluate(() => JSON.stringify((globalThis as unknown as Live).lifesim.session.game.save()));

async function begin(page: Page, view: string) {
  await page.addInitScript((mode) => localStorage.setItem('lifesim.worldViewMode.v1', mode), view);
  const open = async (of: string) => {
    await page.goto('/');
    await page
      .locator('input[type=file]')
      .first()
      .setInputFiles({ name: 'fall.json', mimeType: 'application/json', buffer: Buffer.from(of) });
    await expect(page.getByRole('button', { name: 'Actions', exact: true })).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(view === '3d' ? 4000 : 1500);
  };
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/fall-${name}-${view}-${test.info().project.name}.png` });
  return { open, shot, hud: page.getByTestId('hold-hud') };
}

for (const view of ['side-2d', '3d'] as const) {
  test(`running into a bed trips them, and they get up again: ${view}`, async ({ page }) => {
    test.slow();
    const errors = watchErrors(page);
    const { open, shot } = await begin(page, view);
    await open(life({ x: 0, z: 2, yaw: Math.PI }, [{ key: 'bed', of: 'bed', x: 0, z: -1.2, turn: 90, w: 1.5, d: 2 }]));
    const told = () =>
      page.evaluate(() => (globalThis as unknown as Live).lifesim.session.game.log.filter((e) => e.type === 'body.knocked').map((e) => e.data as { fell: boolean })); // prettier-ignore
    await page.keyboard.down('Shift');
    await page.keyboard.down('ArrowUp');
    await expect.poll(async () => (await told()).length, { timeout: 15_000, intervals: [100] }).toBe(1);
    await page.keyboard.up('ArrowUp');
    await page.keyboard.up('Shift');
    await shot('tripped');
    expect((await told())[0]).toMatchObject({ fell: true });
    await page.waitForTimeout(5000);
    await shot('up');
    // On their feet again they can walk.
    await page.keyboard.down('ArrowDown');
    await page.waitForTimeout(400);
    await page.keyboard.up('ArrowDown');
    expect(await told()).toHaveLength(1);
    expect(errors).toEqual([]);
  });
}

for (const view of ['top-down', 'side-2d', '3d'] as const) {
  test(`a bookcase goes over and is stood up again: ${view}`, async ({ page }) => {
    test.slow();
    const errors = watchErrors(page);
    const { open, shot, hud } = await begin(page, view);
    await open(life({ x: 0.5, z: 0.6, yaw: -Math.PI / 2 }, [{ key: 'bookcase', of: 'bookcase', x: 0, z: 0.6, turn: 90, w: 1, d: 0.35 }]));
    await page.keyboard.press('g');
    await expect(hud).toBeVisible();
    await hud.getByRole('button', { name: 'Push over' }).click();
    await expect(hud).toBeHidden();
    await page.waitForTimeout(600);
    await shot('goes');
    await expect.poll(async () => !!(await pieces(page)).bookcase!.fallen, { timeout: 20_000 }).toBe(true);
    await shot('lies');
    const lay = (await pieces(page)).bookcase!;

    await open(await save(page));
    expect((await pieces(page)).bookcase).toEqual(lay);
    await shot('again');
    const up = page.getByRole('button', { name: /Stand it up/ });
    await expect(up).toBeVisible({ timeout: 10_000 });
    await up.click();
    await page.waitForTimeout(500);
    await shot('rising');
    await expect.poll(async () => !(await pieces(page)).bookcase!.fallen, { timeout: 20_000 }).toBe(true);
    await shot('stands');

    expect(errors).toEqual([]);
  });

  test(`a chair is lifted and thrown: ${view}`, async ({ page }) => {
    test.slow();
    const errors = watchErrors(page);
    const { open, shot, hud } = await begin(page, view);
    await open(life({ x: 0, z: 0.58, yaw: Math.PI }, [{ key: 'chair', of: 'chair', x: 0, z: 0, turn: 0, w: 0.48, d: 0.5 }]));
    const from = (await pieces(page)).chair!;
    await page.keyboard.press('g');
    await expect(hud).toBeVisible();
    await hud.getByRole('button', { name: 'Lift' }).click();
    const thrower = hud.getByRole('button', { name: 'Throw' });
    await expect(thrower).toBeVisible();
    const box = (await thrower.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(1200);
    await shot('aiming');
    await page.mouse.up();
    await page.waitForTimeout(250);
    await shot('flies');
    // It may come back a little from the wall.
    await expect.poll(async () => from.z - (await pieces(page)).chair!.z, { timeout: 20_000 }).toBeGreaterThan(0.5);
    await shot('landed');
    expect(errors).toEqual([]);
  });
}
