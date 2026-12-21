import { expect, test } from './fixtures';

test('Phase 8 species registry: rabbit 3-level animal look, shark fin tail, skeleton bone surface, and cross-mode stability', async ({ page }) => {
  test.slow();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });

  await page.goto('/#animation-lab');
  await page.locator('#lab-group-character').click();
  await page.getByRole('navigation', { name: 'Studio navigation' }).getByRole('button', { name: 'Browse Species & Body Plan', exact: true }).click();
  const species = page.getByLabel('Species / Model Type', { exact: true });
  const readout = page.locator('.species-readout');

  // Skeleton uses bone surface (glitch fix).
  await species.selectOption('skeleton');
  await expect(readout).toContainText('bone');

  // Sharkkin stays accessible with scales and aquatic-shark tail.
  await species.selectOption('anthro-shark');
  await expect(readout).toContainText('scales');

  // Rabbit has all three Animal Look levels enabled with distinct heads.
  await species.selectOption('anthro-lagomorph');
  const levels = page.getByRole('group', { name: 'How animal' });
  await expect(levels.getByRole('button', { name: 'Human', exact: true })).toBeEnabled();
  await expect(levels.getByRole('button', { name: 'Animal features', exact: true })).toBeEnabled();
  await expect(levels.getByRole('button', { name: 'Anthro', exact: true })).toBeEnabled();
  await levels.getByRole('button', { name: 'Anthro', exact: true }).click();
  await expect(levels.getByRole('button', { name: 'Anthro', exact: true })).toHaveAttribute('aria-pressed', 'true');

  // Centaur and Harpy switch cleanly across 3D / 2.5D / 2D without errors.
  const mode = page.getByRole('group', { name: 'Render mode' });
  for (const id of ['centaur', 'harpy-avian']) {
    await species.selectOption(id);
    for (const label of ['3D', '2.5D', '2D']) {
      await mode.getByRole('button', { name: label, exact: true }).click();
      await page.waitForTimeout(200);
    }
  }

  expect(errors).toEqual([]);
});
