import type { Page } from '@playwright/test';
import { a11yProblems } from './a11y';
import { expect, test, watchErrors } from './fixtures';

const held = (page: Page) =>
  page.evaluate(() => {
    const { game } = (globalThis as any).lifesim.session;
    return {
      on: !!game?.player.flags.held,
      marks: game?.player.flags.held?.marks ?? 0,
      at: game?.player.location,
      chalk: game?.player.inventory?.chalk ?? 0,
    };
  });

test('they lock you up, you stay in there through a reload, and come out at the door with your things', async ({ page }) => {
  test.slow();
  const errors = watchErrors(page);
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  await page.getByTestId('view-mode-trigger').click();
  await page.getByRole('group', { name: 'World view mode' }).getByRole('button', { name: '2D Side', exact: true }).click();
  await page.evaluate(() => {
    const { session } = (globalThis as any).lifesim;
    session.game.give(session.game.player.id, 'chalk', 1);
    session.mutate((g: any) => g.setFlag(g.player.id, 'charge', { what: 'a beating', fine: 40, hours: 24, at: g.world.time, caught: true }));
  });
  const stage = page.getByTestId('world-stage-side-2d');
  const strip = stage.getByTestId('held');
  await page.evaluate(() => (globalThis as any).lifesim.session.perform('combat.cell||'));
  await expect(strip).toContainText('to go', { timeout: 30_000 });
  expect(await held(page)).toMatchObject({ on: true, at: 'jail.courthouse', chalk: 0 });
  await expect(stage.getByRole('button', { name: 'Go outside', exact: true })).toHaveCount(0);
  expect((await a11yProblems(page)).filter((p) => p.includes('held') || p.startsWith('name'))).toEqual([]);

  // However you walk, the bars are there.
  for (const key of ['ArrowLeft', 'ArrowDown', 'ArrowRight']) {
    await page.keyboard.down(key);
    await page.waitForTimeout(700);
    await page.keyboard.up(key);
  }
  expect((await held(page)).on).toBe(true);

  await page.evaluate(() => (globalThis as any).lifesim.session.save());
  await page.reload();
  await page
    .getByRole('button', { name: /continue|resume/i })
    .first()
    .click();
  await expect(strip).toContainText('to go');

  await strip.getByRole('button', { name: 'Skip to the end of it' }).click();
  await page.evaluate(() => ((globalThis as any).lifesim.session.manualWarp = true));
  await expect.poll(() => held(page).then((h) => h.on), { timeout: 60_000 }).toBe(false);
  await expect(strip).toHaveCount(0);
  await expect(stage.getByRole('button', { name: 'Enter' }).first()).toBeVisible();
  expect((await held(page)).chalk).toBe(1);
  expect(errors).toEqual([]);
});
