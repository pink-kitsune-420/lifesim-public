import { expect, test } from './fixtures';

test('the Studio previews each presentation mode at its own set angles', async ({ page }) => {
  test.slow();
  await page.goto('/#animation-lab');
  const sets = page.getByLabel('Angle set', { exact: true });
  const badge = page.locator('.hud-badge');
  const mode = page.getByRole('group', { name: 'Render mode' });
  const view = (name: string) => page.getByRole('group', { name: '3D orbit angle' }).getByRole('button', { name, exact: true });
  const offered = () => sets.locator('option').evaluateAll((options) => options.map((o) => (o as HTMLOptionElement).value));

  // 3D: the Studio views plus cutscene shots.
  await expect(sets).toHaveValue('studio');
  expect(await offered()).toEqual(['studio', 'cutscene']);
  await sets.selectOption('cutscene');
  await expect(view('Low shot')).toBeVisible();
  await view('Side').click();
  await expect(badge).toContainText('· 90°');
  await expect(view('Side')).toHaveClass(/\bon\b/);

  // 2D puppet: cutscene and side-scroller sets.
  await mode.getByRole('button', { name: '2D', exact: true }).click();
  expect(await offered()).toEqual(['studio', 'cutscene', 'side-scroller']);
  await sets.selectOption('side-scroller');
  await view('Other side').click();
  await expect(badge).toContainText('· 270°');

  // 2.5D: top-down in eight directions.
  await mode.getByRole('button', { name: '2.5D', exact: true }).click();
  expect(await offered()).toEqual(['studio', 'top-down-8', 'side-scroller']);
  await sets.selectOption('top-down-8');
  await view('135°').click();
  await expect(badge).toContainText('· 135°');
  await expect(view('135°')).toHaveClass(/\bon\b/);

  // Back in 3D the top-down set isn't offered, so the Studio views return.
  await mode.getByRole('button', { name: '3D', exact: true }).click();
  await expect(sets).toHaveValue('studio');
  await expect(view('Front')).toBeVisible();
});
