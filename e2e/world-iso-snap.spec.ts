import { expect, test } from './fixtures';

async function switchWorldMode(page: import('@playwright/test').Page, label: string) {
  await page.getByTestId('view-mode-trigger').click();
  await page.getByRole('group', { name: 'World view mode' }).getByRole('button', { name: label, exact: true }).click();
}

test('the 2.5D world turns freely by default and remembers a snap choice', async ({ page }) => {
  test.slow();
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  await switchWorldMode(page, '2.5D World');
  await page.getByTestId('world-3d-controls-toggle').click();
  const camera = page.getByRole('group', { name: 'Camera perspective' });
  const turning = camera.getByLabel('2.5D turning', { exact: true });
  // The first 3D load also downloads the renderer and compiles its shaders.
  await expect(turning).toHaveValue('free', { timeout: 20_000 });
  await turning.selectOption('top-down-8');

  // Only the isometric camera offers it.
  await camera.getByRole('button', { name: '3rd Person', exact: true }).click();
  await expect(turning).toHaveCount(0);
  await camera.getByRole('button', { name: '2.5D Iso', exact: true }).click();
  await expect(turning).toHaveValue('top-down-8');

  // The choice survives a reload.
  await page.reload();
  await page
    .getByRole('button', { name: /Continue/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible({ timeout: 20_000 });
  await switchWorldMode(page, '2.5D World');
  await page.getByTestId('world-3d-controls-toggle').click();
  await expect(camera.getByLabel('2.5D turning', { exact: true })).toHaveValue('top-down-8');
});
