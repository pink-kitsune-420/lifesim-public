import { expect, test } from '@playwright/test';

test('Animation Lab opens from the title and runs live oral controls', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Animation Lab' }).click();
  await expect(page.getByRole('heading', { name: 'Animation Lab' })).toBeVisible();
  await expect(page).toHaveURL(/#animation-lab$/);

  const controls = page.getByRole('region', { name: 'Animation controls' });
  const canvas = page.getByRole('region', { name: 'Animation preview' }).locator('canvas.rig3d-canvas').first();
  await canvas.waitFor({ state: 'visible' });
  await controls.getByRole('button', { name: 'Lick popsicle' }).click();
  await expect(controls.getByRole('button', { name: 'Lick popsicle' })).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(500);
  const first = await canvas.screenshot();
  await page.waitForTimeout(700);
  const second = await canvas.screenshot();
  expect(first.equals(second)).toBe(false);

  await controls.getByRole('button', { name: 'Suck popsicle' }).click();
  await expect(controls.getByRole('button', { name: 'Suck popsicle' })).toHaveAttribute('aria-pressed', 'true');
  await controls.getByRole('button', { name: 'Release lips' }).click();
  await expect(controls.getByRole('button', { name: 'Suck popsicle' })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('link', { name: 'Back to LifeSim' }).click();
  await expect(page.getByRole('button', { name: 'Character Wizard' })).toBeVisible();
});
