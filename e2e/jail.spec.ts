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
  expect(await held(page)).toMatchObject({ on: true, at: 'eastfield.prison', chalk: 0 });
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

test('you ask to be heard, stand before the judge and say something, and it is decided', async ({ page }) => {
  test.slow();
  const errors = watchErrors(page);
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  await page.getByTestId('view-mode-trigger').click();
  await page.getByRole('group', { name: 'World view mode' }).getByRole('button', { name: '2D Side', exact: true }).click();
  await page.evaluate(() => {
    const { session } = (globalThis as any).lifesim;
    session.mutate((g: any) => g.setFlag(g.player.id, 'charge', { what: 'a beating', fine: 40, hours: 72, at: g.world.time, caught: true }));
  });
  const strip = page.getByTestId('world-stage-side-2d').getByTestId('held');
  await page.evaluate(() => (globalThis as any).lifesim.session.perform('combat.cell||'));
  await expect(strip).toContainText('to go', { timeout: 30_000 });

  await strip.getByRole('button', { name: 'What you can do' }).click();
  await expect(strip.getByRole('button', { name: /as a pledge/ })).toBeVisible();
  expect((await a11yProblems(page)).filter((p) => p.includes('held') || p.startsWith('name'))).toEqual([]);
  await strip.getByRole('button', { name: 'Ask the judge to hear you' }).click();
  await strip.getByRole('button', { name: 'Wait for your hearing' }).click();
  await page.evaluate(() => ((globalThis as any).lifesim.session.manualWarp = true));
  await expect(strip).toContainText('The judge wants to hear it from you', { timeout: 60_000 });
  const room = () => page.evaluate(() => (globalThis as any).lifesim.session.game.player.flags.held?.room);
  expect(await room()).toBe('courtroom');
  // Not where the cells are.
  expect((await held(page)).at).toBe('jail.courthouse');
  await strip.getByRole('button', { name: 'Say that you are sorry' }).click();
  await expect.poll(room, { timeout: 30_000 }).toBe('wing-c');
  expect((await held(page)).at).toBe('eastfield.prison');
  await expect(strip).toContainText('to go');
  expect(errors).toEqual([]);
});
