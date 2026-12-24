import { test, expect, openView, cancelLook } from './fixtures';

test('Sculpt selects a live surface, coalesces moves and gives the camera back', async ({ page }, info) => {
  test.slow();
  await page.goto('/#animation-lab');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const canvas = page.locator('canvas.rig3d-canvas').first();
  const viewer = page.locator('.rig3d-viewport');
  const output = page.locator('.sculpt-bar output');
  const property = page.getByLabel('Sculpt property');
  const undo = button('Undo');
  await page.getByRole('tab', { name: 'Character', exact: true }).click();
  await button('Pause').click();
  await button('Sculpt').click();
  await expect(property.locator('option')).toHaveCount(41);
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  const x = box!.x + box!.width * 0.5,
    y = box!.y + box!.height * 0.35;
  const initial = await viewer.locator('.hud-badge').innerText();
  if (info.project.name === 'mobile') await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await expect(page.locator('.sculpt-marker')).toBeVisible();
  await expect(page.getByLabel('Property category')).toHaveValue('Body');
  await expect(page.locator('.grid .target')).toHaveAttribute('data-property', 'lifesim.look.chestPct');
  await expect(output).toHaveText('100%');
  await expect(undo).toBeDisabled();
  async function gesture() {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 63, y + 3, { steps: 6 });
    await expect(output).not.toHaveText('100%');
  }
  await gesture();
  await page.keyboard.press('Escape');
  await page.mouse.move(x + 85, y);
  await page.mouse.up();
  await expect(output).toHaveText('100%');
  await expect(undo).toBeDisabled();
  await gesture();
  await page.mouse.up();
  const result = await output.innerText();
  await expect(undo).toHaveAttribute('title', 'Chest size');
  await expect(viewer.locator('.hud-badge')).toHaveText(initial);
  await undo.click();
  await expect(undo).toBeDisabled();
  await expect(output).toHaveText('100%');
  await button('Redo').click();
  await expect(output).toHaveText(result);
  await undo.click();
  await property.selectOption('lifesim.look.handPct');
  await viewer.press(']');
  await expect(output).toHaveText('101%');
  await button('Decrease sculpt value').click();
  await expect(output).toHaveText('100%');
  await property.selectOption('');
  await expect(output).toHaveText('—');
  await button('Sculpt').click();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 40, y);
  await page.mouse.up();
  await expect(viewer.locator('.hud-badge')).not.toHaveText(initial);
  await expect(page.locator('.sculpt-marker')).toHaveCount(0);
});

test('Wizard and Look Studio share direct editing and isolate the comparison', async ({ page }) => {
  test.slow();
  await page.goto('/');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const property = page.getByLabel('Sculpt property');
  await page.getByTestId('title-customize-character').click();
  await button('2. Body, Face & Outfit').click();
  const expand = page.getByRole('button', { name: /Expand Preview/ });
  if (await expand.isVisible()) await expand.click();
  const change = async () => {
    await button('Sculpt').click();
    await property.selectOption('lifesim.look.handPct');
    const original = await page.locator('.sculpt-bar output').innerText();
    await button('Increase sculpt value').click();
    await expect(page.locator('.sculpt-bar output')).not.toHaveText(original);
    await button('Undo').click();
    await expect(page.locator('.sculpt-bar output')).toHaveText(original);
  };
  await change();
  await button('4. Review & Start').click();
  await expect(button('Sculpt')).toHaveCount(0);
  await button('Start life').click();
  const hub = await openView(page, 'me');
  await hub.getByRole('button', { name: 'Edit Body & Outfit' }).click();
  await change();
  await button('Compare original').click();
  await expect(button('Sculpt')).toHaveCount(0);
  await button('Show edits').click();
  await expect(button('Sculpt')).toHaveAttribute('aria-pressed', 'false');
  await cancelLook(page);
});

test('Outfit drags, cancellation and history refit without rebuilding the rig', async ({ page }) => {
  test.slow();
  // Isolate fit work from the Auto frame governor. Under software rendering
  // an unrelated detail tier transition rebuilds the skin even at idle.
  await page.addInitScript(() => localStorage.setItem('lifesim.display.v1', JSON.stringify({ anatomyDetail: 'high' })));
  await page.goto('/?studioProfile#animation-lab');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.getByRole('tab', { name: 'Character', exact: true }).click();
  await button('Pause').click();
  await button('Sculpt').click();
  const property = page.getByLabel('Sculpt property');
  const output = page.locator('.sculpt-bar output');
  const canvas = page.locator('canvas.rig3d-canvas').first();
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  const x = box.x + box.width * 0.5,
    y = box.y + box.height * 0.35;
  type Profile = { reset(): void; report(): Record<string, { count: number }> };
  await button('Browse Outfit & Accessories').click();
  await page.locator('details.adv-inspector > summary').click();
  await expect(page.getByLabel('Garment ease', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Fabric tension', { exact: true })).toBeVisible();
  await property.selectOption('lifesim.look.garmentEasePct');
  await expect(page.getByLabel('Property category')).toHaveValue('Outfit & Accessories');
  await expect(output).toHaveText('0%');
  await page.evaluate(() => (window as unknown as { __studioProfile: Profile }).__studioProfile.reset());
  const stats = () => page.evaluate(() => (window as unknown as { __studioProfile: Profile }).__studioProfile.report());
  let previous = 0;
  const refit = async () => {
    await expect.poll(async () => (await stats())['garment refit']?.count ?? 0).toBeGreaterThan(previous);
    previous = (await stats())['garment refit']!.count;
  };
  for (const prop of ['garmentEasePct', 'garmentDrapePct']) {
    await property.selectOption('lifesim.look.' + prop);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 52, y, { steps: 6 });
    await expect(output).not.toHaveText('0%');
    await refit();
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(output).toHaveText('0%');
    await refit();
    await expect(button('Undo')).toBeDisabled();
    await button('Increase sculpt value').click();
    await refit();
    await button('Undo').click();
    await refit();
    await button('Redo').click();
    await refit();
    await expect(output).toHaveText('1%');
    await button('Undo').click();
    await refit();
  }
  const result = await stats();
  for (const key of ['full build', 'draft build', 'regional build', 'retired rig disposal']) expect(result[key], key).toBeUndefined();
});
