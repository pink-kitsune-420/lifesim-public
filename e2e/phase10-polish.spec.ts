import { expect, test } from './fixtures';

test('Phase 10 polish: comic/illustrated 2D, coat markings & presets, stepped autoSpin yaw, and Compare modes', async ({ page }, testInfo) => {
  test.slow();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });

  await page.goto('/#animation-lab');
  const stage = page.locator('[data-rig-renderer]').first();
  await expect(stage).toBeVisible();
  const modeGroup = page.getByRole('group', { name: 'Render mode' });

  const openLook = async () => {
    const d = page.locator('details.look-menu');
    if (!(await d.evaluate((el) => (el as HTMLDetailsElement).open))) await d.locator('> summary').click();
  };
  const closeLook = async () => {
    const d = page.locator('details.look-menu');
    if (await d.evaluate((el) => (el as HTMLDetailsElement).open)) await d.locator('> summary').click();
  };

  // 1. semi-realistic-illustrated and comic-halftone render cleanly in 2D puppet mode.
  await modeGroup.getByRole('button', { name: '2D', exact: true }).click();
  for (const styleId of ['semi-realistic-illustrated', 'comic-halftone']) {
    await openLook();
    await page.getByLabel('Art style', { exact: true }).selectOption(styleId);
    await closeLook();
    await expect(stage).toHaveAttribute('data-rig-renderer', 'illustrated-2d');
    await expect(stage).toHaveAttribute('data-rig-style', styleId);
  }

  // 2. Built-in species presets populate SPECIES_COAT_TYPES and anthro-bovine exposes coat types.
  await openLook();
  await page.getByLabel('Art style', { exact: true }).selectOption('modern-anime-cel');
  await closeLook();
  await page.locator('#lab-group-character').click();
  await page.getByRole('navigation', { name: 'Studio navigation' }).getByRole('button', { name: 'Browse Species & Body Plan', exact: true }).click();
  const presetGroup = page.getByRole('group', { name: 'Species model presets' });

  await presetGroup.getByRole('button', { name: 'Anthro Cat', exact: true }).click();
  await expect(page.getByLabel('Coat / Fur / Scale Color', { exact: true })).toHaveValue('species-palette');
  await expect(page.getByLabel('Coat color', { exact: true })).toHaveValue('#ce8951');
  await expect(page.getByLabel('Marking pattern', { exact: true })).toHaveValue('stripe');

  await presetGroup.getByRole('button', { name: 'Anthro Wolf', exact: true }).click();
  await expect(page.getByLabel('Coat color', { exact: true })).toHaveValue('#8e8690');
  await expect(page.getByLabel('Marking pattern', { exact: true })).toHaveValue('countershade');

  await presetGroup.getByRole('button', { name: 'Anthro Dragon', exact: true }).click();
  await expect(page.getByLabel('Coat color', { exact: true })).toHaveValue('#3b7a5e');
  await expect(page.getByLabel('Marking pattern', { exact: true })).toHaveValue('scale');

  await page.getByLabel('Species / Model Type', { exact: true }).selectOption('anthro-bovine');
  const bovineCoats = page.getByRole('group', { name: 'Coat type' });
  await expect(bovineCoats.getByRole('button', { name: 'Holstein piebald', exact: true })).toBeVisible();
  await bovineCoats.getByRole('button', { name: 'Strawberry roan', exact: true }).click();
  await expect(page.getByLabel('Marking pattern', { exact: true })).toHaveValue('flecks');

  // Switch back to Anthro Cat and test 3D render toggle.
  await presetGroup.getByRole('button', { name: 'Anthro Cat', exact: true }).click();
  await modeGroup.getByRole('button', { name: '3D', exact: true }).click();
  await expect(stage).toHaveAttribute('data-rig-renderer', '3d-procedural');

  // 3. Stepped autoSpin HUD yaw sync in hard-cel (12fps).
  await openLook();
  await page.getByLabel('Art style', { exact: true }).selectOption('hard-cel');
  await closeLook();
  await modeGroup.getByRole('button', { name: '2.5D', exact: true }).click();
  const badge = page.locator('.hud-badge').first();
  const yawBefore = (await badge.textContent()) ?? '';
  await page.getByRole('button', { name: 'Spin', exact: true }).click();
  await expect.poll(async () => (await badge.textContent()) ?? '', { timeout: 5_000 }).not.toBe(yawBefore);
  await page.getByRole('button', { name: 'Spin', exact: true }).click();

  // 4. Side-by-side Compare modes toggle (desktop 4-col, mobile 2×2 with no overflow).
  await openLook();
  await page.getByLabel('Art style', { exact: true }).selectOption('modern-anime-cel');
  await closeLook();
  const compareToggle = page.locator('[data-compare-modes-toggle]');
  await expect(compareToggle).toBeVisible();
  await compareToggle.click();
  const comparePanel = page.locator('[data-compare-modes="open"]');
  await expect(comparePanel).toBeVisible();

  for (const id of ['3d', '2.5d', '2d', 'sprite']) {
    const img = comparePanel.locator(`[data-compare-mode="${id}"] img`);
    await expect(img).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(async () =>
        img.evaluate(
          (el) =>
            (el as HTMLImageElement).getAttribute('src')?.startsWith('data:image/png;base64,') &&
            (el as HTMLImageElement).complete &&
            (el as HTMLImageElement).naturalWidth > 0,
        ),
      )
      .toBe(true);
  }

  // On mobile (390×844), confirm zero horizontal overflow inside the compare panel.
  if (testInfo.project.name === 'mobile') {
    const overflow = await comparePanel.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow).toBeLessThanOrEqual(2);
  }

  // Refresh after switching style to chibi.
  await openLook();
  await page.getByLabel('Art style', { exact: true }).selectOption('chibi');
  await closeLook();
  await expect(comparePanel).toContainText('Chibi');
  await expect
    .poll(async () => comparePanel.locator('[data-compare-mode="2d"] img').evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);

  // Clicking 2D card switches the main stage to 2D puppet.
  await comparePanel.locator('[data-compare-mode="2d"]').click();
  await expect(stage).toHaveAttribute('data-rig-renderer', 'illustrated-2d');

  // Close cleanly.
  await comparePanel.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(comparePanel).toBeHidden();

  expect(errors).toEqual([]);
});
