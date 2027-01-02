import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import type { Page } from '@playwright/test';
import { expect, test, watchErrors } from './fixtures';

type Live = { lifesim: { session: { game: Game } } };
type FlagsState = {
  shards?: { list: { n: number; label: string }[] };
  stains?: { list: { liquid: string }[] };
};

const stateOf = (page: Page) =>
  page.evaluate(() => {
    const flags = (globalThis as unknown as Live).lifesim.session.game.world.flags as unknown as FlagsState;
    return {
      shards: flags.shards?.list.length ?? 0,
      stains: (flags.stains?.list ?? []).map((s) => s.liquid),
    };
  });

const makeSave = (options: Record<string, string> = {}) => {
  const game = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
    seed: 11,
    player: { name: 'Kai', age: 26, pronouns: 'they' },
    options,
  });
  const home = game.player.homeId!;
  game.emit('move', { who: game.player.id, to: home });
  game.emit('world.position', { place: home, room: 'living', x: -0.6, z: 1.6, yaw: Math.PI / 2 });
  game.emit('world.ground.add', { id: '1', place: home, room: 'living', x: -0.1, z: 1.6 });
  game.emit('item.add', { who: game.player.id, item: 'small.mug', qty: 1 });
  game.emit('storage.transfer', { who: game.player.id, from: 'person', to: 'ground:1', item: 'small.mug', qty: 1 });
  return JSON.stringify(game.save());
};

const saveNow = (page: Page) => page.evaluate(() => JSON.stringify((globalThis as unknown as Live).lifesim.session.game.save()));

async function openSave(page: Page, view: string, data: string) {
  await page.addInitScript((mode) => localStorage.setItem('lifesim.worldViewMode.v1', mode), view);
  await page.goto('/');
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'break.json', mimeType: 'application/json', buffer: Buffer.from(data) });
  await expect(page.getByRole('button', { name: 'Actions', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(view === '3d' ? 3500 : 1200);
}

async function throwMug(page: Page) {
  await page.keyboard.press('z');
  const hud = page.getByTestId('hands-hud');
  await expect(hud).toBeVisible({ timeout: 10_000 });
  await page.keyboard.down('z');
  await page.waitForTimeout(1300);
  await page.keyboard.up('z');
}

for (const view of ['side-2d', '3d'] as const) {
  test(`throwing a mug shatters it, spills coffee, survives reload, and sweeps up: ${view}`, async ({ page }) => {
    test.slow();
    const errors = watchErrors(page);
    await openSave(page, view, makeSave());
    await throwMug(page);

    await expect.poll(async () => (await stateOf(page)).shards, { timeout: 15_000 }).toBeGreaterThan(0);
    const afterBreak = await stateOf(page);
    expect(afterBreak.stains).toContain('coffee');
    await page.screenshot({ path: `test-results/screens/breaking-shattered-${view}-${test.info().project.name}.png` });

    // Reload and confirm shards and coffee stain persist.
    const saved = await saveNow(page);
    await openSave(page, view, saved);
    const afterReload = await stateOf(page);
    expect(afterReload.shards).toBeGreaterThan(0);
    expect(afterReload.stains).toContain('coffee');

    // Sweep up shards via the real action and fast-forward its 5-minute duration with Warp.
    await page.evaluate(async () => {
      const app = (globalThis as unknown as { lifesim: { session: { perform: (k: string) => Promise<{ ok: boolean }> } } }).lifesim;
      await app.session.perform('core-life.sweep-shards||');
    });
    const warp = page.getByRole('button', { name: 'Warp', exact: true });
    if (await warp.isVisible({ timeout: 3000 }).catch(() => false)) await warp.click();
    await expect.poll(async () => (await stateOf(page)).shards, { timeout: 10_000 }).toBe(0);
    expect(errors).toEqual([]);
  });
}

test('breaking setting supports spills-only and none modes', async ({ page }) => {
  test.slow();
  const errors = watchErrors(page);

  await openSave(page, 'side-2d', makeSave({ 'core-life.breaks': 'spills' }));
  await throwMug(page);
  await expect.poll(async () => (await stateOf(page)).stains.includes('coffee'), { timeout: 15_000 }).toBe(true);
  expect((await stateOf(page)).shards).toBe(0);

  await openSave(page, 'side-2d', makeSave({ 'core-life.breaks': 'none' }));
  await throwMug(page);
  await page.waitForTimeout(2000);
  expect(await stateOf(page)).toEqual({ shards: 0, stains: [] });
  expect(errors).toEqual([]);
});
