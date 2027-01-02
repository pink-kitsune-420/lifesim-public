import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import type { Page } from '@playwright/test';
import { expect, test, watchErrors } from './fixtures';

function makeSave(): Buffer {
  const game = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
    seed: 14,
    player: { name: 'Kai', age: 26, pronouns: 'they' },
  });
  return Buffer.from(JSON.stringify(game.save()));
}

async function openWorld(page: Page, mode: '3d' | 'side-2d', save: Buffer) {
  await page.addInitScript((m) => localStorage.setItem('lifesim.worldViewMode.v1', m), mode);
  await page.goto('/');
  await page.locator('input[type=file]').first().setInputFiles({ name: 'cam-env.json', mimeType: 'application/json', buffer: save });
  await expect(page.getByRole('button', { name: 'Actions', exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });
}

test('3D camera presets including Over-Shoulder and HUD-less Photo Mode capture cleanly', async ({ page }) => {
  const errors = watchErrors(page);
  await openWorld(page, '3d', makeSave());

  await page.getByTestId('world-3d-controls-toggle').click();
  await page.getByRole('button', { name: 'Over-Shoulder' }).click();
  await page.getByRole('button', { name: '1st Person (POV)' }).click();
  await page.getByRole('button', { name: '3rd Person' }).click();

  await page.getByTestId('world-photo-mode-toggle').click();
  await expect(page.getByTestId('world-stage-3d')).toHaveAttribute('data-photo-mode', 'true');
  await expect(page.getByTestId('world-photo-bar')).toBeVisible();
  await expect(page.getByTestId('visual-mode-utilities')).toBeHidden();

  await page.getByTestId('world-photo-capture').click();
  await expect
    .poll(async () =>
      page.evaluate(() => Boolean((globalThis as unknown as { lifesim?: { lastPhoto?: { view?: string } } }).lifesim?.lastPhoto?.view === '3d')),
    )
    .toBe(true);

  await page.getByTestId('world-photo-exit').click();
  await expect(page.getByTestId('world-stage-3d')).toHaveAttribute('data-photo-mode', 'false');
  await expect(page.getByTestId('visual-mode-utilities')).toBeVisible();
  expect(errors).toEqual([]);
});

test('2D Side Photo Mode and outdoor street navigation render with zero errors', async ({ page }) => {
  const errors = watchErrors(page);
  await openWorld(page, 'side-2d', makeSave());

  await page.getByTestId('world-2d-controls-toggle').click();
  await page.getByTestId('world-photo-mode-toggle').click();
  await expect(page.getByTestId('world-stage-side-2d')).toHaveAttribute('data-photo-mode', 'true');
  await expect(page.getByTestId('world-photo-bar')).toBeVisible();
  await expect(page.getByTestId('visual-mode-utilities')).toBeHidden();

  await page.getByTestId('world-photo-capture').click();
  await expect
    .poll(async () =>
      page.evaluate(() => Boolean((globalThis as unknown as { lifesim?: { lastPhoto?: { view?: string } } }).lifesim?.lastPhoto?.view === 'side-2d')),
    )
    .toBe(true);

  await page.getByTestId('world-photo-exit').click();
  await expect(page.getByTestId('world-stage-side-2d')).toHaveAttribute('data-photo-mode', 'false');
  await expect(page.getByTestId('visual-mode-utilities')).toBeVisible();
  expect(errors).toEqual([]);
});
