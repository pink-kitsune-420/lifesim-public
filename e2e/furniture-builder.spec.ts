import { readFile } from 'node:fs/promises';
import { expect, startLife, test, watchErrors } from './fixtures';

// Furniture from parts, the whole way: made, kept, in one's home, sat on, still there after a reload, on a stage, and shared as a file.
test('a bench somebody made goes home, seats them, survives a reload, goes on stage and travels as a file', async ({ page }) => {
  test.slow();
  const errors = watchErrors(page);
  const builder = page.getByTestId('furniture-builder');
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/furniture-${name}-${test.info().project.name}.png` });
  const workshop = async () => {
    await page.evaluate(() => void (window.location.hash = '#creator-studio/props'));
    await expect(builder).toBeVisible();
  };

  await page.addInitScript(() => {
    if (!localStorage.getItem('lifesim.worldViewMode.v1')) localStorage.setItem('lifesim.worldViewMode.v1', '2.5d');
  });
  await page.goto('/');
  await startLife(page);
  const prompt = page.getByTestId('world-station-prompt').filter({ hasText: 'Low oak bench' });

  await workshop();
  await page.getByLabel('Describe a piece of furniture').fill('low oak bench, 100 cm');
  await page.getByTestId('furniture-draft').click();
  await expect(page.getByTestId('furniture-offer')).toBeVisible();
  await page.getByRole('button', { name: 'Use this' }).click();
  await expect(builder.getByLabel('Name', { exact: true })).toHaveValue('Low oak bench');
  await expect(builder.getByLabel('Width cm').first()).toHaveValue('100');
  await page.getByTestId('furniture-save').click();
  await expect(page.getByTestId('furniture-save')).toHaveText('Saved');
  await shot('builder');

  // Shared as a file, taken away, and back again.
  const download = page.waitForEvent('download');
  await builder.getByTestId('furniture-export').click();
  await builder.getByTestId('furniture-export-design').click();
  const path = await (await download).path();
  expect(await readFile(path, 'utf8')).toContain('Low oak bench');
  await page.getByRole('button', { name: 'Remove Low oak bench from My Library' }).click();
  await expect(page.getByRole('button', { name: 'Remove Low oak bench from My Library' })).toHaveCount(0);
  await page
    .getByTestId('furniture-import')
    .setInputFiles({ name: 'bench.lifesim-furniture.json', mimeType: 'application/json', buffer: await readFile(path) });
  await expect(page.getByRole('button', { name: 'Remove Low oak bench from My Library' })).toHaveCount(1);

  await page.getByTestId('furniture-home').click();
  await expect(page.getByTestId('furniture-note')).toContainText(/low oak bench/i);

  await page.evaluate(() => void (window.location.hash = ''));
  await expect(prompt).toBeVisible({ timeout: 30_000 });
  await prompt.getByRole('button').first().click();
  await page.waitForTimeout(3000);
  await shot('sat');

  await page.reload();
  await page
    .getByRole('button', { name: /^Continue/ })
    .first()
    .click();
  // Still on it after the reload; standing up, it is there to be used again.
  await page.getByRole('button', { name: 'Stand Up' }).first().click({ timeout: 30_000 });
  await expect(prompt).toBeVisible({ timeout: 30_000 });

  await workshop();
  await page.getByRole('button', { name: 'Use in Scene Studio' }).click();
  await expect(page.getByRole('button', { name: 'Remove Low oak bench' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('tab', { name: 'Cast' }).click();
  await page.getByLabel('Snap actor to furniture').selectOption({ label: 'Low oak bench (sit)' });
  await page.waitForTimeout(1500);
  await shot('stage');
  expect(errors).toEqual([]);
});
