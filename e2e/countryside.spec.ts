import type { Page } from '@playwright/test';
import { expect, test, watchErrors } from './fixtures';

/** Start a life and set yourself down west of town, as if you had walked there. */
async function intoTheCountry(page: Page, view: string) {
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await page.locator('button.act').first().waitFor();
  await page.evaluate(async (view) => {
    const { session } = (globalThis as unknown as { lifesim: { session: any } }).lifesim;
    const { game } = session;
    game.emit('world.position', { place: game.player.location, room: null, x: -150, z: -100, yaw: 0 });
    await session.save();
    localStorage.setItem('lifesim.worldViewMode.v1', view);
  }, view);
  await page.reload();
  await page
    .getByRole('button', { name: /continue|resume/i })
    .first()
    .click();
}

const heading = (page: Page) => page.locator('h1.stage-title, h1.stage-place-heading');
const area = /^\s*(Western|Outer|Northern) (Woods|Lakes|Fields|Hills|Mountains|Moor|Marsh|Meadows)\s*$/;

test('the countryside can be walked, and is the same place in every flat view', async ({ page }) => {
  const errors = watchErrors(page);
  await intoTheCountry(page, 'top-down');
  await expect(heading(page)).toHaveText(area);
  const title = (await heading(page).textContent())!.trim();
  // Your rooms are back in town, not a click away from here.
  await expect(page.getByRole('group', { name: 'Rooms' })).toHaveCount(0);

  await page.keyboard.down('d');
  await page.waitForTimeout(1200);
  await page.keyboard.up('d');
  for (const name of ['2D Side', 'VN']) {
    await page.getByTestId('view-mode-trigger').click();
    await page.getByRole('group', { name: 'World view mode' }).getByRole('button', { name, exact: true }).click();
    await expect(heading(page)).toHaveText(title);
  }
  await expect(page.locator('.vn-ambience')).toHaveText(`Out in the ${title}.`);
  expect(errors).toEqual([]);
});

test('hills and woods load in 3D', async ({ page }) => {
  const errors = watchErrors(page);
  await intoTheCountry(page, '3d');
  await expect(heading(page)).toHaveText(area, { timeout: 30_000 });
  await expect(page.locator('canvas').first()).toBeVisible();
  expect(errors).toEqual([]);
});
