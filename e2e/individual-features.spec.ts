import { test, expect } from '@playwright/test';

test('Studio mirrors optics in one edit and explains saved but unavailable fittings', async ({ page }) => {
  test.slow();
  await page.goto('/#animation-lab');
  await page.locator('#lab-group-character').click();
  const select = (name: string) => page.getByLabel(name, { exact: true });
  const action = (name: string) => page.getByRole('button', { name, exact: true }).first();
  const panel = page.locator('#lab-panel');
  const sectionFor: Record<string, string> = { 'Face & Hair': 'Browse Face', 'Species & Body Plan': 'Browse Species & Body Plan' };
  const charTab = (name: string) =>
    page.getByRole('navigation', { name: 'Studio navigation' }).getByRole('button', { name: sectionFor[name] ?? name, exact: true });
  await charTab('Face & Hair').click();
  await panel.locator('summary').filter({ hasText: 'Eyes and optics' }).click();
  await select('Left eye design').selectOption('camera');
  await select('Left iris shape').selectOption('diamond');
  await action('Copy left eye to right').click();
  await expect(select('Right iris shape')).toHaveValue('diamond');
  await expect(select('Right eye design')).toHaveValue('camera');
  await action('Undo').click();
  await expect(select('Right iris shape')).toHaveValue('auto');
  await expect(select('Right eye design')).toHaveValue('inherit');
  await action('Redo').click();
  await expect(select('Right iris shape')).toHaveValue('diamond');
  // Glasses are an accessory, on the Outfit page.
  await page.getByRole('navigation', { name: 'Studio navigation' }).getByRole('button', { name: 'Browse Outfit & Accessories', exact: true }).click();
  await select('Glasses').selectOption('cat-eye');
  await expect(select('Glasses')).toHaveValue('cat-eye');
  await select('Glasses').selectOption('sunglasses');
  await action('Undo').click();
  await expect(select('Glasses')).toHaveValue('cat-eye');
  await charTab('Species & Body Plan').click();
  await select('Species / Model Type').selectOption('merfolk');
  await panel.locator('summary').filter({ hasText: 'Mobility and limb care' }).click();
  await select('Mobility aid').selectOption('wheelchair');
  await expect(panel.locator('[data-fit]')).toContainText('Wheelchair');
  await select('Species / Model Type').selectOption('human');
  await expect(panel.locator('[data-fit]')).toHaveCount(0);
  await expect(select('Mobility aid')).toHaveValue('wheelchair');
  await select('Mobility aid').selectOption('walking-stick');
  await select('Right forearm').selectOption('residual');
  await action('Use left hand').click();
  await expect(select('Cane hand')).toHaveValue('left');
  await action('Reset mobility').click();
  await expect(select('Right forearm')).toHaveValue('none');
  await charTab('Face & Hair').click();
  await panel.locator('summary').filter({ hasText: 'Eyes and optics' }).click();
  await expect(select('Right eye design')).toHaveValue('camera');
  expect(await panel.evaluate((p) => p.clientHeight)).toBeGreaterThan(155);
  expect(await panel.evaluate((p) => p.scrollWidth - p.clientWidth)).toBeLessThanOrEqual(1);
});

test('changing body plan releases a stale stance and resets only structural choices', async ({ page }) => {
  test.slow();
  await page.goto('/#animation-lab');
  await page.locator('#lab-group-character').click();
  const choose = (name: string) => page.getByLabel(name, { exact: true });
  const inspect = page.locator('details.plan');
  await choose('Species / Model Type').selectOption('deer');
  await choose('Leg Stance').selectOption('plantigrade');
  await inspect.locator('summary').click();
  await expect(inspect).toContainText('Auto · Biped');
  await choose('Lower body shape').selectOption('digitigrade');
  await expect(choose('Leg Stance')).toHaveValue('auto');
  await choose('Lower body shape').selectOption('serpentine');
  await choose('Arm count').selectOption('3');
  await choose('Wing attachment').selectOption('wing-arm');
  await expect(inspect).toContainText('Wing attachment saved');
  await choose('Wing count').selectOption('1');
  await expect(inspect).not.toContainText('Wing attachment saved');
  await expect(inspect.locator('summary')).toContainText('4 overrides');
  await inspect.getByRole('button', { name: 'Reset body plan' }).click();
  await expect(inspect.locator('summary')).toContainText('Species defaults');
  await expect(choose('Species / Model Type')).toHaveValue('deer');
  await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
  await expect(choose('Arm count')).toHaveValue('3');
  await expect(choose('Lower body shape')).toHaveValue('serpentine');
  expect(await inspect.evaluate((p) => p.scrollWidth - p.clientWidth)).toBeLessThanOrEqual(1);
});

test('species search keeps manual body choices and supports an undoable change', async ({ page }) => {
  test.slow();
  await page.goto('/#animation-lab');
  await page.locator('#lab-group-character').click();
  const field = (name: string) => page.getByLabel(name, { exact: true });
  await page.locator('details.plan summary').first().click();
  await field('Arm count').selectOption('3');
  await field('Find a species').fill('quadruped');
  await page
    .getByRole('group', { name: 'Matching species' })
    .getByRole('button', { name: /Centaur/ })
    .click();
  await expect(field('Species / Model Type')).toHaveValue('centaur');
  await expect(field('Arm count')).toHaveValue('3');
  await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
  await expect(field('Species / Model Type')).toHaveValue('human');
  await expect(field('Arm count')).toHaveValue('3');
});
