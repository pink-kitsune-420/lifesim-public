import { expect, test } from '@playwright/test';

test('Animal look switches one animal between human, animal features and anthro, with undo', async ({ page }) => {
  test.slow();
  await page.goto('/#animation-lab');
  await page.locator('#lab-group-character').click();
  await page.getByRole('navigation', { name: 'Studio navigation' }).getByRole('button', { name: 'Browse Species & Body Plan', exact: true }).click();
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const levels = page.getByRole('group', { name: 'How animal' });
  const level = (name: string) => levels.getByRole('button', { name, exact: true });

  await expect(field('Animal')).toHaveValue('');
  await field('Animal').selectOption('fox');
  await expect(field('Species / Model Type')).toHaveValue('fox');
  await expect(level('Animal features')).toHaveAttribute('aria-pressed', 'true');
  await expect(field('Tail Style')).toHaveValue('fox-brush');

  await level('Anthro').click();
  await expect(level('Anthro')).toHaveAttribute('aria-pressed', 'true');
  await expect(field('Leg Stance')).toHaveValue('digitigrade');

  await level('Human').click();
  await expect(level('Human')).toHaveAttribute('aria-pressed', 'true');
  await expect(field('Tail Style')).toHaveValue('none');
  await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
  await expect(level('Anthro')).toHaveAttribute('aria-pressed', 'true');

  // Switching animal keeps the level; a level that isn't drawn says why.
  await field('Animal').selectOption('cat');
  await expect(field('Species / Model Type')).toHaveValue('anthro-feline');
  await expect(level('Anthro')).toHaveAttribute('aria-pressed', 'true');
  await field('Animal').selectOption('horse');
  await expect(level('Animal features')).toBeDisabled();
  await expect(page.getByText("Horse ears on a human face aren't drawn yet.")).toBeVisible();

  await field('Animal').selectOption('');
  await expect(field('Species / Model Type')).toHaveValue('human');
  await expect(levels).toHaveCount(0);
});

test('Succubus / Incubus is one species with a horn choice', async ({ page }) => {
  await page.goto('/#animation-lab');
  await page.locator('#lab-group-character').click();
  await page.getByRole('navigation', { name: 'Studio navigation' }).getByRole('button', { name: 'Browse Species & Body Plan', exact: true }).click();
  const field = (name: string) => page.getByLabel(name, { exact: true });
  await expect(field('Horns')).toHaveCount(0);
  await field('Species / Model Type').selectOption('succubus');
  await expect(field('Horns')).toHaveValue('succubus');
  await field('Horns').selectOption({ label: 'Swept back' });
  await expect(field('Horns')).toHaveValue('incubus');
  await expect(field('Species / Model Type')).toHaveValue('succubus');
  await expect(field('Species / Model Type').locator('option[value="incubus"]')).toHaveCount(0);
});
