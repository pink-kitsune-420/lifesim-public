import { test, expect, openView } from './fixtures';

test('Studio applies one drag, rolls back cancellation and imports selected properties', async ({ page }) => {
  await page.goto('/#animation-lab');
  await page.getByRole('tab', { name: 'Character', exact: true }).click();
  const panel = page.locator('details.adv-inspector');
  await panel.locator('> summary').click();
  const slider = panel.getByRole('slider', { name: 'Chest size', exact: true });
  const button = (name: string) => page.locator('.char-editor-root').getByRole('button', { name, exact: true });
  const drag = (cancel: boolean) =>
    slider.evaluate((el, cancel) => {
      const input = el as HTMLInputElement;
      const evt = { bubbles: true, isPrimary: true, pointerId: 2, button: 0 };
      el.dispatchEvent(new PointerEvent('pointerdown', evt));
      for (let i = 0; i < 200; i++) {
        input.value = String(82 + (i % 40));
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      el.dispatchEvent(new PointerEvent(cancel ? 'pointercancel' : 'pointerup', evt));
    }, cancel);
  await drag(true);
  await expect(slider).toHaveValue('100');
  await expect(button('Undo')).toBeDisabled();
  await drag(false);
  await expect(slider).toHaveValue('121');
  await button('Undo').click();
  await expect(slider).toHaveValue('100');
  await expect(button('Undo')).toBeDisabled();
  await page.keyboard.press('Control+y');
  await expect(slider).toHaveValue('121');
  await panel.getByLabel('Show controls').selectOption('Modified');
  await expect(panel.locator('[data-property]')).toHaveCount(1);
  await button('Reset property').click();
  await panel.getByLabel('Show controls').selectOption('Basic');
  await expect(slider).toHaveValue('100');
  const search = panel.getByLabel('Find a proportion');
  await search.fill('forearm');
  const box = panel.getByLabel('Forearm length value');
  await box.fill('108');
  await box.press('Enter');
  await expect(box).toHaveValue('108');
  await search.fill('');
  await panel.getByLabel('Property category').selectOption('Body');
  await button('Reset Body').click();
  await expect(box).toHaveValue('100');
  await panel.getByLabel('Property category').selectOption('');
  await panel.getByText('Appearance presets', { exact: true }).click();
  const text = panel.getByLabel('Appearance preset JSON');
  await text.fill(
    JSON.stringify({
      format: 'lifesim.studio',
      version: 1,
      values: { 'lifesim.look.chestPct': 114, 'lifesim.look.heightPct': 109, 'absent.feature': 2 },
    }),
  );
  await button('Preview import').click();
  await panel.getByRole('checkbox', { name: /Height/ }).uncheck();
  await button('Apply selected').click();
  await expect(slider).toHaveValue('114');
  await expect(panel.getByLabel('Height', { exact: true })).toHaveValue('100');
  await page.keyboard.press('Control+z');
  await expect(slider).toHaveValue('100');
  await page.keyboard.press('Control+Shift+z');
  await expect(slider).toHaveValue('114');
  const save = page.waitForEvent('download');
  await button('Export appearance').click();
  expect((await save).suggestedFilename()).toBe('studio-appearance.json');
  expect(JSON.parse(await text.inputValue()).values['lifesim.look.chestPct']).toBe(114);
  await page.evaluate(() => {
    const api = (globalThis as any).__LIFESIM_MOD_API__;
    api.registerAnatomyExtension({
      id: 'demo.ears',
      label: 'Ear test',
      fields: [{ key: 'length', kind: 'slider', label: 'Ear length', min: 1, max: 10, defaultValue: 3 }],
    });
  });
  await page.getByRole('button', { name: 'Browse Anatomy & Add-ons', exact: true }).click();
  const ears = page.getByLabel('Ear length', { exact: true });
  await ears.fill('9');
  await button('Undo').click();
  await expect(ears).toHaveValue('3');
  await page.evaluate(() => (globalThis as any).__LIFESIM_MOD_API__.unregisterAnatomyExtension('demo.ears'));
  await expect(ears).toHaveCount(0);
});
test('Wizard history follows navigation and Look Studio discards edits on cancel', async ({ page }) => {
  test.slow();
  await page.goto('/');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.getByTestId('title-customize-character').click();
  await button('2. Body, Face & Outfit').click();
  const slider = page.locator('details.adv-inspector').getByLabel('Chest contour', { exact: true });
  // Open the full settings list unless it already is.
  const openList = async () => {
    const list = page.locator('details.adv-inspector');
    if (!(await list.evaluate((el) => (el as HTMLDetailsElement).open))) await list.locator('> summary').click();
  };
  await openList();
  const before = await slider.inputValue();
  await slider.fill('71');
  await page.getByRole('button', { name: 'Browse Outfit & Accessories', exact: true }).click();
  await page.getByRole('combobox', { name: 'Top style', exact: true }).selectOption('hoodie');
  await button('Undo').click();
  await button('Undo').click();
  await button('3. Background & Health').click();
  await button('2. Body, Face & Outfit').click();
  await openList();
  await expect(slider).toHaveValue(before);
  await button('Redo').click();
  await expect(slider).toHaveValue('71');
  await button('4. Review & Start').click();
  await button('Start life').click();
  const hub = await openView(page, 'me');
  const edit = hub.getByRole('button', { name: 'Edit Body & Outfit' });
  await edit.click();
  await openList();
  await expect(slider).toHaveValue('71');
  await slider.fill('34');
  const dialog = page.getByRole('dialog', { name: 'Body & Outfit Studio' });
  await dialog.getByRole('button', { name: 'Compare original' }).click();
  await expect(slider).toHaveValue('34');
  await dialog.getByRole('button', { name: 'Show edits' }).click();
  await dialog.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(slider).toHaveValue('71');
  await dialog.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(slider).toHaveValue('34');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await edit.click();
  await openList();
  await expect(slider).toHaveValue('71');
  await slider.fill('47');
  await dialog.getByRole('button', { name: 'Save Look', exact: true }).click();
  await edit.click();
  await openList();
  await expect(slider).toHaveValue('47');
});
