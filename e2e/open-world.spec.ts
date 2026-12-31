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

  await stage.getByTestId('world-2d-controls-toggle').click();
  const zoom = stage.getByRole('group', { name: 'Zoom' });
  await zoom.getByRole('button', { name: 'Zoom in' }).click();
  await expect(zoom.getByRole('button', { name: '120%' })).toBeVisible();
  await page.keyboard.press('Escape');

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

  // Returning through the door restores indoor room pills.
  await page.getByTestId('world-door-prompt').getByRole('button').click();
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
  await page.getByTestId('world-3d-controls-toggle').click();
  const camera = page.getByRole('group', { name: 'Camera perspective' });
  const people = camera.getByRole('combobox', { name: 'Characters' });
  await expect(people).toHaveValue('regular');
  await expect(people.locator('option')).toHaveText(['Regular', 'Anime chibi']);
  await camera.getByRole('button', { name: 'Top', exact: true }).click();
  await expect(people).toHaveValue('anime');
  await camera.getByRole('button', { name: 'Side', exact: true }).click();
  await expect(people).toHaveValue('regular');
  await expect(page.getByText('WebGL unavailable')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the street, your bike and what you put down are still there after reloading, in every view', async ({ page }) => {
  test.slow();
  const errors = watchErrors(page);
  await newLife(page);
  await page.evaluate(() => {
    const { session } = (globalThis as any).lifesim;
    session.mutate((g: any) => {
      g.setFlag(g.player.id, 'vehicles', [{ uid: 'v1', kind: 'bike', at: g.player.location }]);
      if (!Object.keys(g.player.inventory).includes('core-life.groceries'))
        g.emit('item.add', {
          who: g.player.id,
          item: g.content.items.all().find((i: any) => !i.tags?.includes('garment') && !i.tags?.includes('outfit')).id,
          qty: 1,
        });
    });
  });
  await switchMode(page, 'Top-Down');
  await page.getByRole('button', { name: 'Go outside', exact: true }).click();
  await page
    .getByRole('group', { name: 'Getting around' })
    .getByRole('button', { name: /^Bike$/ })
    .click();
  await page.keyboard.down('d');
  await expect(page.getByText(/Bike · [1-9]\d* km\/h/)).toBeVisible();
  await page.waitForTimeout(800);
  await page.keyboard.up('d');
  await page.getByRole('button', { name: 'Get off' }).click();
  await page.evaluate(async () => {
    const { session } = (globalThis as any).lifesim;
    await session.perform(session.game.options(session.game.player.id, { action: 'core-life.put-down' })[0].key);
    await session.save();
  });
  await page.reload();
  const go = page.getByRole('button', { name: /continue|resume/i }).first();
  await expect(go.or(page.getByRole('button', { name: 'Go', exact: true })).first()).toBeVisible();
  if (await go.isVisible()) await go.click();
  for (const label of ['Top-Down', '2D Side']) {
    await switchMode(page, label);
    await expect(page.getByTestId('world-prompt').filter({ hasText: 'Your bike' })).toBeVisible();
    await expect(page.getByTestId('world-prompt').filter({ hasText: 'Pick up' })).toBeVisible();
  }
  // Here you choose instead of walking up to things, from the same list.
  await switchMode(page, 'VN');
  const around = page.getByRole('group', { name: 'Around you' });
  await around.getByRole('button', { name: /^Pick up/ }).click();
  await expect(around.getByRole('button', { name: /^Pick up/ })).toHaveCount(0);
  await around.getByRole('button', { name: 'Enter: Riverside Park' }).click();
  await expect(page.getByRole('button', { name: 'Riverside Park' }).first()).toBeVisible();
  expect(errors).toEqual([]);
});
