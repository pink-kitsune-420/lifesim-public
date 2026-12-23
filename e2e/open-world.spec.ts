import { expect, test, watchErrors } from './fixtures';

type Page = import('@playwright/test').Page;

async function newLife(page: Page) {
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
}

async function switchMode(page: Page, label: string) {
  await page.getByTestId('view-mode-trigger').click();
  await page.getByRole('group', { name: 'World view mode' }).getByRole('button', { name: label, exact: true }).click();
}

test('the front door leads to a street you can walk, ride and see on the map', async ({ page }) => {
  test.slow();
  const errors = watchErrors(page);
  await newLife(page);
  await switchMode(page, 'Top-Down');
  const stage = page.getByTestId('world-stage-top-down');

  const zoom = stage.getByRole('group', { name: 'Zoom' });
  await zoom.getByRole('button', { name: 'Zoom in' }).click();
  await expect(zoom.getByRole('button', { name: '120%' })).toBeVisible();

  await stage.getByRole('button', { name: 'Go outside', exact: true }).click();
  await expect(page.getByTestId('world-door-prompt')).toContainText('Go back inside');

  // Out here the map opens on the town, with a live marker.
  await page.getByTestId('visual-mode-utilities').getByRole('button', { name: 'Map', exact: true }).click();
  await expect(page.getByTestId('map-street-marker')).toHaveCount(1);
  await page.keyboard.press('Escape');

  await stage.getByRole('button', { name: 'E-scooter', exact: true }).click();
  await page.keyboard.down('d');
  await expect(stage.getByText(/E-scooter · [1-9]\d* km\/h/)).toBeVisible();
  await page.keyboard.up('d');

  // The same ride carries on in another view.
  await switchMode(page, '2D Side');
  const side = page.getByTestId('world-stage-side-2d');
  await side.getByRole('button', { name: 'Get off' }).click();
  await expect(side.getByRole('button', { name: 'E-scooter', exact: true })).toBeVisible();

  // Choosing a room takes you back in.
  await side.getByRole('group', { name: 'Rooms' }).getByRole('button', { name: 'Kitchen' }).click();
  await expect(side.getByRole('button', { name: 'Go outside', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a park opens in every view, and 3D offers Top, Side and Chibi', async ({ page }) => {
  test.slow();
  const errors = watchErrors(page);
  await newLife(page);
  await page.locator('button.act').click();
  await page.getByRole('searchbox').fill('Riverside Park');
  await page.locator('.rows .opt:enabled').first().click();
  await expect(page.getByRole('button', { name: 'Riverside Park' }).first()).toBeVisible();

  for (const [label, id] of [
    ['Top-Down', 'world-stage-top-down'],
    ['2D Side', 'world-stage-side-2d'],
    ['VN', 'world-stage-vn'],
    ['3D World', 'world-stage-3d'],
  ] as const) {
    await switchMode(page, label);
    // The first 3D load also downloads the renderer and compiles its shaders.
    await expect(page.getByTestId(id)).toBeVisible({ timeout: 20_000 });
  }
  const camera = page.getByRole('group', { name: 'Camera perspective' });
  const chibi = camera.getByRole('button', { name: 'Chibi' });
  await expect(chibi).toHaveAttribute('aria-pressed', 'false');
  await camera.getByRole('button', { name: 'Top', exact: true }).click();
  await expect(chibi).toHaveAttribute('aria-pressed', 'true');
  await camera.getByRole('button', { name: 'Side', exact: true }).click();
  await expect(chibi).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByText('WebGL unavailable')).toHaveCount(0);
  expect(errors).toEqual([]);
});
