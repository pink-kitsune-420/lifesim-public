import { readFile } from 'node:fs/promises';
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

test('the sprite sheet bakes the chosen angle set, and the classic turnaround by default', async ({ page }) => {
  test.slow();
  await page.goto('/#animation-lab');
  const sets = page.getByLabel('Angle set', { exact: true });
  await page.getByRole('group', { name: 'Render mode' }).getByRole('button', { name: '2.5D', exact: true }).click();
  const sheet = async () => {
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: '2D Sheet ZIP', exact: true }).click();
    const file = await download;
    const bytes = await readFile((await file.path())!);
    // The zip is stored uncompressed: the manifest is the JSON object after its file name.
    const text = bytes.toString('utf8');
    const start = text.indexOf('{', text.indexOf('sheet-meta.json'));
    const meta = JSON.parse(text.slice(start, text.lastIndexOf('}', text.indexOf('PK\u0001\u0002', start)) + 1));
    return { name: file.suggestedFilename(), meta };
  };

  const classic = await sheet();
  expect(classic.name).toMatch(/-2d-turnaround-sheet\.zip$/);
  expect(classic.meta.angleSet).toBe('turnaround');
  expect(classic.meta.frames.map((f: { yawDeg: number }) => f.yawDeg)).toEqual([0, -35, 90, 145, 180]);

  await sets.selectOption('top-down-8');
  const top = await sheet();
  expect(top.name).toMatch(/-2d-top-down-8-sheet\.zip$/);
  expect(top.meta.angleSet).toBe('top-down-8');
  expect(top.meta.frames.map((f: { yawDeg: number }) => f.yawDeg)).toEqual([0, 45, 90, 135, 180, 225, 270, 315]);
  expect(new Set(top.meta.frames.map((f: { pitchDeg: number }) => f.pitchDeg))).toEqual(new Set([50]));
  expect(top.meta.sheetWidth).toBe(top.meta.frameWidth * 8);
});
