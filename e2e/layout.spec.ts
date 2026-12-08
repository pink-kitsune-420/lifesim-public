import { expect, openAct, openView, test } from './fixtures';
import type { Page } from '@playwright/test';

// B-001: no screen may be wider than the viewport (no horizontal scrollbar).
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/screens/${name}-${test.info().project.name}.png`, animations: 'disabled' });

test('title and play screens fit the viewport width', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Linden City' })).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  expect(await overflow(page), 'scene').toBeLessThanOrEqual(0);
  await openAct(page);
  expect(await overflow(page), 'act').toBeLessThanOrEqual(0);
  await page.keyboard.press('Escape');
  for (const view of ['me', 'goals', 'people', 'journal', 'money', 'jobs', 'settings']) {
    await openView(page, view);
    expect(await overflow(page), view).toBeLessThanOrEqual(0);
  }
});

// T-1403: one scene and an action bar at every width. No side columns; the top bar, the place, who is here and the
// action bar all on the first screen, without scrolling.
test('one scene and an action bar, the same at both widths (T-1403)', async ({ page }) => {
  const screen = page.viewportSize()!;
  await page.goto('/');
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();

  // Desktop shows the compact Context Rail (Needs, People, Actions); mobile stays a single column.
  if (screen.width > 860) {
    await expect(page.getByRole('complementary', { name: 'Context panels' })).toBeVisible();
  } else {
    await expect(page.getByRole('complementary')).toHaveCount(0);
  }
  await expect(page.getByRole('region', { name: 'You', exact: true })).toHaveCount(0);
  const top = (await page.getByRole('banner').boundingBox())!;
  const dock = (await page.getByRole('navigation', { name: 'What you do' }).boundingBox())!;
  const place = (await page.getByRole('heading', { name: 'Your flat' }).boundingBox())!;
  expect(top.y).toBeLessThanOrEqual(1);
  expect(dock.y + dock.height).toBeCloseTo(screen.height, 0);
  expect(place.y).toBeGreaterThan(top.y + top.height - 1);
  expect(place.y + place.height).toBeLessThan(dock.y);
  // Responsive suggestions (up to 6 on wide desktop, 1 on phone) and Act.
  const now = page.getByRole('list', { name: 'Now' }).getByRole('button');
  expect(await now.count()).toBeGreaterThan(0);
  expect(await now.count()).toBeLessThanOrEqual(6);
  await expect(page.getByRole('button', { name: 'All actions…', exact: true })).toBeInViewport();
  // The clock, the day, money and mood in the top bar.
  await expect(page.getByRole('banner')).toContainText(/\d\d:\d\d/);
  await expect(page.getByRole('banner')).toContainText('Monday, day 1');
  await expect(page.getByRole('banner')).toContainText(/€\d/);
  await expect(page.getByRole('banner')).toContainText('Feeling');
  await shot(page, 'm14-scene');

  // A need that matters shows as a chip; it opens ways to fix it.
  await page.evaluate(() => {
    type S = { game: { emit(t: string, d: object): void }; version: number };
    const session = (globalThis as unknown as { lifesim: { session: S } }).lifesim.session;
    session.game.emit('stats.set', { who: 'player', values: { 'need.food': 20 } });
    session.version++;
  });
  await page
    .getByRole('banner')
    .getByRole('button', { name: /^Food: hungry/ })
    .click();
  await expect(page.getByRole('dialog', { name: /^Food: hungry/ })).toBeVisible();
  await shot(page, 'm14-need');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // The place name opens what the place is.
  await page.getByRole('heading', { name: 'Your flat' }).getByRole('button').click();
  await expect(page.getByRole('dialog', { name: 'Your flat' })).toContainText('Riverside');
  await shot(page, 'm14-place');
  await page.keyboard.press('Escape');

  // Act opens everything else, over the scene.
  await openAct(page);
  await shot(page, 'm14-act');
});
