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

test('the 2D drawing turns between set views and settles on the nearest one after a drag', async ({ page }) => {
  test.slow();
  await page.goto('/#animation-lab');
  const badge = page.locator('.hud-badge');
  const view = (name: string) => page.getByRole('group', { name: '3D orbit angle' }).getByRole('button', { name, exact: true });
  await page.getByRole('group', { name: 'Render mode' }).getByRole('button', { name: '2D', exact: true }).click();
  await page.getByLabel('Angle set', { exact: true }).selectOption('cutscene');
  const snap = page.getByRole('button', { name: 'Snap', exact: true });
  await expect(snap).toHaveAttribute('aria-pressed', 'true');
  await view('Front').click();
  await expect(badge).toContainText('· 0°');

  const box = (await page.locator('[data-rig-renderer]').first().boundingBox())!;
  const drag = async (dx: number) => {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + box.width / 2 + (dx * i) / 8, box.y + box.height / 2);
    await page.mouse.up();
  };
  // About 100° of drag ends nearest the side view.
  await drag(150);
  await expect(badge).toContainText('· 90°');
  await expect(view('Side')).toHaveClass(/\bon\b/);

  const stage = page.locator('[data-rig-renderer]').first();
  for (const name of ['Low shot', 'Front', 'High shot', 'Low shot']) {
    await view(name).click();
    await expect(view(name)).toHaveClass(/\bon\b/);
    for (const other of ['Low shot', 'Front', 'High shot'].filter((v) => v !== name)) {
      await expect(view(other)).not.toHaveClass(/\bon\b/);
    }
    await expect(badge).toContainText('2D drawing ·');
    await expect(stage).not.toHaveAttribute('data-drawing-fallback', /.+/);
    // The fallback clears this canvas. Require opaque painted details in the
    // central figure as well as the backdrop, independently of renderer labels.
    const painted = await stage.locator('canvas.rig3d-overlay-2d').evaluate((canvas: HTMLCanvasElement) => {
      const { width, height } = canvas;
      const pixels = canvas.getContext('2d')!.getImageData(Math.floor(width / 3), 0, Math.floor(width / 3), height).data;
      let count = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3]! > 230 && pixels[i]! > 95 && pixels[i]! - pixels[i + 1]! > 8) count++;
      }
      return count;
    });
    expect(painted).toBeGreaterThan(100);
  }
  const sets = page.getByLabel('Angle set', { exact: true });
  await sets.selectOption('studio');
  for (const name of ['Below', 'Above']) {
    await view(name).click();
    await expect(view(name)).toHaveClass(/\bon\b/);
    await expect(stage).toHaveAttribute('data-drawing-fallback', 'tilt');
    await expect(badge).toContainText('from 3D at this tilt');
  }
  await sets.selectOption('cutscene');
  await view('Side').click();
  await expect(view('Side')).toHaveClass(/\bon\b/);
  await expect(stage).not.toHaveAttribute('data-drawing-fallback', 'tilt');

  // Snap off: the Studio can rest at any angle to inspect it.
  await snap.click();
  await expect(snap).toHaveAttribute('aria-pressed', 'false');
  await drag(-50);
  await page.waitForTimeout(600);
  await expect(badge).not.toContainText('· 90°');
  await expect(view('Side')).not.toHaveClass(/\bon\b/);
});

test('lying and sleeping use pose fallback until the illustrated actor stands again', async ({ page }) => {
  test.slow();
  await page.goto('/#animation-lab');
  await page.getByRole('group', { name: 'Render mode' }).getByRole('button', { name: '2D', exact: true }).click();
  const stage = page.locator('[data-rig-renderer]').first();
  const controls = page.getByRole('region', { name: 'Animation controls' });
  await controls.getByRole('tab', { name: 'Poses & Motion', exact: true }).click();
  const drawer = controls.getByTestId('lab-adv-body');
  if (!(await drawer.evaluate((el) => (el as HTMLDetailsElement).open))) await drawer.locator('> summary').click();
  for (const pose of ['lying', 'sleeping']) {
    await controls.getByTestId('animation-body:' + pose).click();
    await expect(stage).toHaveAttribute('data-drawing-fallback', 'pose');
    await expect(page.locator('.hud-badge')).toContainText('from 3D for this pose');
    await controls.getByTestId('animation-body:idle').click();
    await expect(stage).not.toHaveAttribute('data-drawing-fallback', /.+/);
    await expect(page.locator('.hud-badge')).toContainText('2D drawing ·');
  }
});
