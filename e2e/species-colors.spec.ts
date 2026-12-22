import { expect, test } from './fixtures';

test('a species from the list wears its colours, and the coat can be a type or custom colours', async ({ page }) => {
  test.slow();
  await page.goto('/#animation-lab');
  await page.locator('#lab-group-character').click();
  await page.getByRole('navigation', { name: 'Studio navigation' }).getByRole('button', { name: 'Browse Species & Body Plan', exact: true }).click();
  const coat = page.getByLabel('Coat / Fur / Scale Color', { exact: true });

  // Picking a coloured species from the list switches to its colours; an elf keeps the skin tone.
  await page.getByLabel('Species / Model Type', { exact: true }).selectOption('orc');
  await expect(coat).toHaveValue('species-palette');
  const colors = page.getByRole('group', { name: 'Species colors' });
  await expect(colors).toBeVisible();
  await expect(page.getByLabel('Coat color', { exact: true })).toHaveValue('#749267');

  // A coat type fills the coat, marking and pattern.
  const grey = page.getByRole('group', { name: 'Coat type' }).getByRole('button', { name: 'Grey', exact: true });
  await grey.click();
  await expect(grey).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Coat color', { exact: true })).toHaveValue('#8a8c88');

  // Own colours and pattern.
  await page.getByLabel('Coat color', { exact: true }).fill('#336699');
  await expect(page.getByLabel('Coat color', { exact: true })).toHaveValue('#336699');
  await expect(grey).toHaveAttribute('aria-pressed', 'false');
  await page.getByLabel('Marking pattern', { exact: true }).selectOption('none');
  await expect(page.getByLabel('Marking pattern', { exact: true })).toHaveValue('none');

  // Reset returns to the species palette.
  await page.getByRole('button', { name: 'Reset to species colors', exact: true }).click();
  await expect(page.getByLabel('Coat color', { exact: true })).toHaveValue('#749267');
  await expect(page.getByLabel('Marking pattern', { exact: true })).toHaveValue('auto');

  // Markings on the selected skin: the skin sets the base, and the disabled coat picker says why.
  await coat.selectOption('species-markings');
  await expect(page.getByLabel('Coat color', { exact: true })).toBeDisabled();
  await expect(colors).toContainText('the skin tone sets the base color');

  await page.getByLabel('Species / Model Type', { exact: true }).selectOption('elf');
  await expect(coat).not.toHaveValue('species-palette');
});
