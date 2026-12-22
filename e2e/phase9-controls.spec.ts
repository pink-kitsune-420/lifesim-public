import { expect, test } from './fixtures';

test('Phase 9: unified declarative control panel, disabled reasons, and StudioStage3D HUD/passes', async ({ page }) => {
  test.slow();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });

  await page.goto('/#animation-lab');
  const stage = page.locator('[data-rig-renderer]').first();
  const mode = page.getByRole('group', { name: 'Render mode' });

  // 1. HUD mode switching & inspection passes
  await mode.getByRole('button', { name: '2.5D', exact: true }).click();
  await expect(stage).toHaveAttribute('data-rig-renderer', 'flat-anime-2d');
  const toolsBtn = page.getByRole('button', { name: 'Tools ▾', exact: true });
  if (await toolsBtn.isVisible()) await toolsBtn.click();
  await page.getByRole('button', { name: 'Lineart', exact: true }).click();
  await expect(stage).toHaveAttribute('data-rig-pass', 'lineart');
  await page.getByRole('button', { name: 'Anime', exact: true }).click();
  await expect(stage).toHaveAttribute('data-rig-pass', 'color');

  // 2. Pin view / Clear pin
  await page.getByRole('button', { name: 'Pin view', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Clear pin', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Clear pin', exact: true }).click();

  // 3. 2D fallback hint on 3D-only accessory remains editable and triggers coherent fallback
  await mode.getByRole('button', { name: '2D', exact: true }).click();
  await expect(stage).toHaveAttribute('data-rig-renderer', 'illustrated-2d');
  await page.locator('#lab-group-character').click();
  const nav = page.getByRole('navigation', { name: 'Studio navigation' });
  await nav.getByRole('button', { name: 'Browse Outfit & Accessories', exact: true }).click();
  const glasses = page.getByLabel('Glasses', { exact: true });
  await expect(glasses).toBeEnabled();
  await expect(page.locator('[data-property="lifesim.look.glasses"] [data-renderer-hint]')).toContainText('flat-from-3D');
  await glasses.selectOption('round');
  await expect(stage).toHaveAttribute('data-drawing-fallback', 'feature');
  await glasses.selectOption('none');
  await expect(stage).not.toHaveAttribute('data-drawing-fallback', /.+/);

  // 4. Disabled reason UX: Coat color under species-markings
  await nav.getByRole('button', { name: 'Browse Species & Body Plan', exact: true }).click();
  await page.getByLabel('Species / Model Type', { exact: true }).selectOption('orc');
  await page.getByLabel('Coat / Fur / Scale Color', { exact: true }).selectOption('species-markings');
  await expect(page.getByLabel('Coat color', { exact: true })).toBeDisabled();
  await expect(page.locator('[data-property="lifesim.look.coatHex"] [data-disabled-reason]')).toContainText('skin tone sets the base color');

  // 5. Disabled reason UX: Animal = horse disables Animal features with reason
  await page.getByLabel('Animal', { exact: true }).selectOption('horse');
  await expect(page.getByRole('group', { name: 'How animal' }).getByRole('button', { name: 'Animal features', exact: true })).toBeDisabled();
  await expect(page.getByText("Horse ears on a human face aren't drawn yet.")).toBeVisible();
  await page.getByLabel('Animal', { exact: true }).selectOption('');

  // 6. Disabled reason UX: Skeleton organs are disabled with visible reason
  await page.getByLabel('Species / Model Type', { exact: true }).selectOption('skeleton');
  await nav.getByRole('button', { name: 'Browse Health & Physiology', exact: true }).click();
  await expect(page.getByLabel('Lung type', { exact: true })).toBeDisabled();
  await expect(page.locator('[data-property="lifesim.look.lungType"] [data-disabled-reason]')).toContainText('bone body');

  // 7. Character Wizard uses the unified declarative controls without overflow or errors
  await page.goto('/');
  await page.getByRole('button', { name: 'Character Wizard', exact: true }).click();
  const wiz = page.getByRole('dialog', { name: 'Character Wizard' });
  await wiz.getByRole('button', { name: '2. Body & Anatomy' }).click();
  await wiz.getByRole('button', { name: 'Browse Outfit & Accessories', exact: true }).click();
  await expect(wiz.locator('[data-declarative-panel]').first()).toBeVisible();
  await expect(wiz.getByLabel('Top style', { exact: true })).toBeVisible();

  expect(errors).toEqual([]);
});
