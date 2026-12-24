import { test, expect, openView } from './fixtures';

test('Timeline edits, temporary playback and combined pose files share Studio history', async ({ page }) => {
  test.slow();
  await page.goto('/?studioProfile#animation-lab');
  const tab = (name: string) => page.getByRole('tab', { name, exact: true });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const undo = button('Undo');
  await tab('Character').click();
  const nav = page.getByRole('navigation', { name: 'Studio navigation' });
  await nav.getByRole('button', { name: 'Timeline', exact: true }).click();
  const timeline = page.locator('[data-section=timeline]');
  const load = timeline.locator('input[type=file]');
  await load.setInputFiles('examples/body-mods/fit.timeline.json');
  const slider = timeline.getByRole('slider', { name: 'Blend looks' });
  await expect(slider).toBeVisible();
  await button('Duplicate Fitted').click();
  await expect(button('2 · Fitted copy')).toBeVisible();
  await undo.click();
  await expect(button('2 · Fitted copy')).toHaveCount(0);
  await page.getByLabel('Transition after Fitted').selectOption('0.5');
  await expect(undo).toHaveAttribute('title', 'Time transition');
  await slider.fill('25');
  await expect(undo).toHaveAttribute('title', 'Blend looks');
  await timeline.getByRole('button', { name: /Play/ }).click();
  await expect(slider).toHaveValue('100', { timeout: 12000 });
  await expect(undo).toHaveAttribute('title', 'Blend looks');
  await page.keyboard.press('Escape');
  await expect(slider).toHaveValue('25');
  await expect(button('Keep frame')).toHaveCount(0);
  await timeline.getByRole('button', { name: /Play/ }).click();
  await expect(slider).toHaveValue('100', { timeout: 12000 });
  await button('Keep frame').click();
  await expect(undo).toHaveAttribute('title', 'Keep appearance frame');
  await undo.click();
  await expect(undo).toHaveAttribute('title', 'Blend looks');
  await tab('Poses & Motion').click();
  await page.getByTestId('lab-adv-sequence').locator('> summary').click();
  const add = button('+ Add Current Pose Step');
  await add.click();
  await add.click();
  const duration = page.getByLabel('Pose 1 seconds');
  await duration.fill('1');
  await duration.press('Tab');
  await expect(duration).toHaveValue('1');
  await page.getByLabel('Follow appearance timeline').check();
  const head = page.getByLabel('Sequence position', { exact: true });
  await head.fill('1.75');
  await expect(button('Keep appearance frame')).toBeVisible();
  await button('Keep appearance frame').click();
  await expect(undo).toHaveAttribute('title', 'Keep appearance frame');
  await button('Export with looks').click();
  const draft = page.getByLabel('Sequence JSON');
  const text = await draft.inputValue();
  const data = JSON.parse(text);
  expect(data.appearance.version).toBe(3);
  expect(data.sequence.keyframes[0].poseId).toBeTruthy();
  expect(data.follow).toBe(true);
  await button('Move pose 2 earlier').click();
  await expect(duration).toHaveValue('2.5');
  data.appearance.points[0].fields['lifesim.look.garmentEasePct'] = 500;
  await draft.fill(JSON.stringify(data));
  await button('Load JSON').click();
  await expect(page.getByText(/Invalid value for Garment ease/)).toBeVisible();
  await expect(duration).toHaveValue('2.5');
  await draft.fill(text);
  await button('Load JSON').click();
  await expect(duration).toHaveValue('1');
  await expect(undo).toHaveAttribute('title', 'Load sequence and looks');
  await undo.click();
  await expect(duration).toHaveValue('2.5');
  await button('Redo').click();
  await button('Play Sequence').click();
  await expect(button('Pause Sequence')).toBeVisible();
  await button('Pause Sequence').click();
  await button('Stop sequence').click();
  await expect(head).toHaveValue('0');
  await tab('Character').click();
  await nav.getByRole('button', { name: 'Browse Outfit & Accessories' }).click();
  await page.locator('details.adv-inspector > summary').click();
  await expect(page.getByLabel('Garment ease', { exact: true })).toHaveValue('5');
});

test('Wizard and Look Studio submit only the committed draft during playback', async ({ page }) => {
  test.slow();
  await page.goto('/');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const nav = page.getByRole('navigation', { name: 'Studio navigation' });
  const panel = page.locator('[data-section=timeline]');
  const slider = panel.getByRole('slider', { name: 'Blend looks' });
  const contour = page.locator('.char-editor-root').getByLabel('Chest contour', { exact: true });
  const file = {
    name: 'preview.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        format: 'lifesim.timeline',
        version: 3,
        playback: { seconds: 0.5, loop: false, tracks: {} },
        points: [
          { label: 'First', fields: { 'lifesim.look.chestContourPct': 20 } },
          { label: 'Last', fields: { 'lifesim.look.chestContourPct': 80 } },
        ],
      }),
    ),
  };
  async function preview() {
    await nav.getByRole('button', { name: 'Timeline', exact: true }).click();
    await panel.locator('input[type=file]').setInputFiles(file);
    await panel.getByRole('button', { name: /Play/ }).click();
    await expect(slider).toHaveValue('100', { timeout: 12000 });
    await expect(contour).toHaveValue('80');
  }
  await page.getByTestId('title-customize-character').click();
  await button('2. Body, Face & Outfit').click();
  await page.locator('details.adv-inspector > summary').click();
  await contour.fill('48');
  await preview();
  await button('4. Review & Start').click();
  await button('Start life').click();
  const hub = await openView(page, 'me');
  const edit = hub.getByRole('button', { name: 'Edit Body & Outfit' });
  await edit.click();
  await page.locator('details.adv-inspector > summary').click();
  await expect(contour).toHaveValue('48');
  await preview();
  await button('Save Look').click();
  await edit.click();
  await page.locator('details.adv-inspector > summary').click();
  await expect(contour).toHaveValue('48');
  await preview();
  await button('Keep frame').click();
  await button('Save Look').click();
  await edit.click();
  await page.locator('details.adv-inspector > summary').click();
  await expect(contour).toHaveValue('80');
});
