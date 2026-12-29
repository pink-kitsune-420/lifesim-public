import type { Page } from '@playwright/test';
import { a11yProblems } from './a11y';
import { expect, test, watchErrors } from './fixtures';

const life = (page: Page) =>
  page.evaluate(() => {
    const { session } = (globalThis as any).lifesim;
    // Still loading.
    if (!session.game) return { drawings: [], town: [], busy: true };
    const { world } = session.game;
    const all = (world.flags.drawings?.list ?? []) as { tool: string; sign?: true; strokes: string; town?: true; found?: true; what?: string }[];
    // What the player made, and what the town did.
    return { drawings: all.filter((d) => !d.town), town: all.filter((d) => d.town), busy: !!session.timedActivity };
  });
async function line(page: Page) {
  const box = (await page.getByTestId('drawing-canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.7, { steps: 6 });
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.3, { steps: 6 });
  await page.mouse.up();
}

test('you can spray a wall and paint your sign by hand, and take both off again', async ({ page }) => {
  test.slow();
  const errors = watchErrors(page);
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  await page.evaluate(() => {
    const { session } = (globalThis as any).lifesim;
    for (const item of ['spray-paint', 'scrubbing-brush']) session.game.give(session.game.player.id, item, 1);
  });
  await page.getByTestId('view-mode-trigger').click();
  await page.getByRole('group', { name: 'World view mode' }).getByRole('button', { name: '2D Side', exact: true }).click();
  const stage = page.getByTestId('world-stage-side-2d');
  await stage.getByRole('button', { name: 'Go outside', exact: true }).click();

  const here = stage.getByRole('button', { name: 'Spray here' });
  const hud = page.getByTestId('drawing-hud');
  await here.click();
  await expect(hud.getByRole('button', { name: /^Done/ })).toBeDisabled();
  await line(page);
  await line(page);
  await page.keyboard.press('Control+z');
  expect((await a11yProblems(page)).filter((p) => p.includes('drawing') || p.startsWith('dialog') || p.startsWith('name'))).toEqual([]);
  // Put away, it waits for them to come back to it.
  await page.keyboard.press('Escape');
  await expect(hud).toHaveCount(0);
  await here.click();
  await hud.getByRole('button', { name: /^Done/ }).click();
  await expect.poll(() => life(page).then((l) => l.drawings.length), { timeout: 30_000 }).toBe(1);

  await here.click();
  await hud.getByRole('button', { name: 'The sign' }).click();
  await line(page);
  await hud.getByRole('button', { name: /^Done/ }).click();
  await expect.poll(() => life(page).then((l) => l.drawings.map((d) => !!d.sign)), { timeout: 30_000 }).toEqual([false, true]);
  const before = (await life(page)).drawings;

  await page.evaluate(() => (globalThis as any).lifesim.session.save());
  await page.reload();
  await page
    .getByRole('button', { name: /continue|resume/i })
    .first()
    .click();
  await expect.poll(() => life(page).then((l) => l.drawings)).toEqual(before);

  await stage.getByRole('button', { name: 'Scrub off' }).click();
  await page.evaluate(() => ((globalThis as any).lifesim.session.manualWarp = true));
  await expect.poll(() => life(page).then((l) => l.drawings.map((d) => !!d.sign)), { timeout: 30_000 }).toEqual([true]);
  expect(errors).toEqual([]);
});

test('what somebody of the town drew is on a wall when you come by', async ({ page }) => {
  test.slow();
  const errors = watchErrors(page);
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  await page.evaluate(() => {
    const { game } = (globalThis as any).lifesim.session;
    const { time } = game.world;
    const at = { by: 'mara', tool: 'spray', place: game.player.location, w: 1, h: 0.8, what: 'a test' };
    // The strokes of another, whatever it was: only that it goes up counts here.
    game.emit('drawing.town', { ...at, strokes: 'FBGgGgYgYgsgGg', at: time - 60, until: time - 20 });
  });
  await page.getByTestId('view-mode-trigger').click();
  await page.getByRole('group', { name: 'World view mode' }).getByRole('button', { name: '2D Side', exact: true }).click();
  await page.getByTestId('world-stage-side-2d').getByRole('button', { name: 'Go outside', exact: true }).click();
  await expect.poll(() => life(page).then((l) => l.town.find((d) => d.what === 'a test')?.found), { timeout: 30_000 }).toBe(true);
  expect(errors).toEqual([]);
});
