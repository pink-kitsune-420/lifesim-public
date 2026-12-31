import { expect, openView, test, watchErrors } from './fixtures';

async function isCanvasNonBlank(locator: import('@playwright/test').Locator): Promise<boolean> {
  const drawn = await locator.evaluate((el) => {
    const c = el as HTMLCanvasElement;
    if (c.width < 16 || c.height < 16) return false;
    const ctx = c.getContext('2d');
    if (ctx) {
      const data = ctx.getImageData(0, 0, Math.min(c.width, 200), Math.min(c.height, 140)).data;
      let nonZero = 0;
      for (let i = 3; i < data.length; i += 64) {
        if (data[i]! > 10) nonZero++;
      }
      return nonZero > 5;
    }
    return c.getBoundingClientRect().width > 100 && c.getBoundingClientRect().height > 100 ? null : false;
  });
  if (drawn !== null) return drawn;
  // The graphics card's own canvas can't be read from the page, so look at what is on the screen.
  const shot = (await locator.screenshot()).toString('base64');
  return locator.page().evaluate(async (data) => {
    const picture = new Image();
    picture.src = `data:image/png;base64,${data}`;
    await picture.decode();
    const c = Object.assign(document.createElement('canvas'), { width: 64, height: 40 });
    const ctx = c.getContext('2d')!;
    // The middle of it, clear of the buttons round the edge.
    ctx.drawImage(picture, picture.width * 0.2, picture.height * 0.25, picture.width * 0.6, picture.height * 0.45, 0, 0, 64, 40);
    const px = ctx.getImageData(0, 0, 64, 40).data;
    const colours = new Set<string>();
    for (let i = 0; i < px.length; i += 4) colours.add(`${px[i]! >> 4},${px[i + 1]! >> 4},${px[i + 2]! >> 4}`);
    return colours.size > 5;
  }, shot);
}

async function switchWorldMode(page: import('@playwright/test').Page, label: string) {
  await page.getByTestId('view-mode-trigger').click();
  const switcher = page.getByRole('group', { name: 'World view mode' });
  await switcher.getByRole('button', { name: label, exact: true }).click();
}

/** A new life, in Bean & Bloom: with people in it, and more than one room. */
async function startInCafe(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('lifesim');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
  await page.reload();
  await page.getByTestId('title-play-now').click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();

  // Travel to Bean & Bloom so NPCs and multi-room landmarks are present
  await page.locator('button.act').click();
  await page.getByRole('searchbox').fill('Bean & Bloom');
  await page.locator('.rows .opt:enabled').first().click();
  await expect(page.getByRole('button', { name: 'Bean & Bloom' }).first()).toBeVisible();
}

test('Phase 2A: live mode-native world switching across all 6 modes (zero Hybrid, MP gated, full-bleed 3D)', async ({ page }) => {
  test.slow();
  const errors = watchErrors(page);

  await startInCafe(page);

  const walletBefore = ((await page.locator('.wallet').textContent()) ?? '').trim();

  // Verify slim single-row TopBar on desktop (<=56px)
  const topH = await page.locator('header.top').evaluate((el) => el.getBoundingClientRect().height);
  expect(topH, 'desktop TopBar height').toBeLessThanOrEqual(56);

  // Verify zero horizontal overflow, MP gate, and live canvas in every mode
  const modes: Array<{ label: string; testId: string | null; worldMode: string | null; mpVisible: boolean }> = [
    { label: 'Text', testId: null, worldMode: null, mpVisible: false },
    { label: '3D World', testId: 'world-stage-3d', worldMode: '3d', mpVisible: true },
    { label: '2.5D World', testId: 'world-stage-3d', worldMode: '2.5d', mpVisible: true },
    { label: '2D Side', testId: 'world-stage-side-2d', worldMode: 'side-2d', mpVisible: true },
    { label: 'Top-Down', testId: 'world-stage-top-down', worldMode: 'top-down', mpVisible: true },
    { label: 'VN', testId: 'world-stage-vn', worldMode: 'vn', mpVisible: false },
  ];

  // Confirm Hybrid is no longer in the mode switcher
  await page.getByTestId('view-mode-trigger').click();
  await expect(page.getByRole('group', { name: 'World view mode' }).getByRole('button', { name: 'Hybrid', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');

  for (const m of modes) {
    await switchWorldMode(page, m.label);
    const mpBtn = page.getByTestId('topbar-multiplayer-btn');
    if (m.mpVisible) {
      if ((page.viewportSize()?.width ?? 1280) > 860) await expect(mpBtn).toBeVisible();
      else await expect(mpBtn).toHaveCount(1);
    } else {
      await expect(mpBtn).toHaveCount(0);
    }
    if (m.testId) {
      const stage = page.getByTestId(m.testId);
      // The first 3D load also downloads the renderer and compiles its shaders.
      await expect(stage).toBeVisible({ timeout: 20_000 });
      await expect(stage).toHaveAttribute('data-world-mode', m.worldMode!);
      await expect(stage).toHaveAttribute('data-rig-style', /.+/);
      await expect(stage).toHaveAttribute('data-rig-cadence', /smooth|24fps|12fps/);
      const canvas = stage.locator('canvas').first();
      await expect.poll(() => isCanvasNonBlank(canvas), { timeout: 15_000 }).toBe(true);
      await expect(page.getByTestId('visual-mode-utilities')).toBeVisible();
      if (m.worldMode === '3d') {
        const box = await canvas.boundingBox();
        const vw = page.viewportSize()?.width ?? 1280;
        expect(box?.width ?? 0, '3D canvas width >= 85% viewport').toBeGreaterThanOrEqual(vw * 0.85);
        await expect(page.getByLabel('AI companion count')).toHaveCount(0);
      }
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow, `overflow in mode ${m.label}`).toBe(false);
    // Wallet and location persist unchanged across mode switches
    await expect(page.locator('.wallet')).toHaveText(walletBefore);
    await expect(page.getByRole('button', { name: 'Bean & Bloom' }).first()).toBeVisible();
  }

  expect(errors).toEqual([]);
});

test('Phase 2A: drawers, clothes, talking and the art style carry over from mode to mode, and through a reload', async ({ page }) => {
  test.slow();
  const errors = watchErrors(page);
  await startInCafe(page);

  // Test slide-over Log / Map drawer + Escape close, F hotkey, and dress-state persistence in 3D
  await switchWorldMode(page, '3D World');
  await page.getByTestId('visual-mode-utilities').getByRole('button', { name: 'Log', exact: true }).click();
  await expect(page.getByTestId('stage-drawer')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('stage-drawer')).toHaveCount(0);

  await page.getByTestId('world-3d-controls-toggle').click();
  await page.getByRole('group', { name: 'Presentation' }).getByRole('button', { name: 'Loungewear', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Presentation' }).getByRole('button', { name: 'Loungewear', exact: true })).toHaveClass(/active/);

  await page.keyboard.press('f');
  await expect(page.getByRole('dialog', { name: 'What do you do?' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'What do you do?' })).toBeHidden();

  // Test NPC interaction inside VN mode
  await switchWorldMode(page, 'VN');
  const vnStage = page.getByTestId('world-stage-vn');
  const interactBtn = vnStage.getByRole('button', { name: /^Interact with / });
  if (await interactBtn.count()) {
    await interactBtn.first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
  }

  // Test RenderStyle & cadence propagation across live modes
  await openView(page, 'settings');
  await page.getByTestId('art-style-select').selectOption('hard-cel');
  await page.getByRole('button', { name: 'Back to the world' }).click();
  await expect(vnStage).toHaveAttribute('data-rig-style', 'hard-cel');
  await expect(vnStage).toHaveAttribute('data-rig-cadence', '12fps');

  await switchWorldMode(page, '2D Side');
  const sideStage = page.getByTestId('world-stage-side-2d');
  await expect(sideStage).toHaveAttribute('data-rig-style', 'hard-cel');
  await expect(sideStage).toHaveAttribute('data-rig-cadence', '12fps');

  await switchWorldMode(page, 'Top-Down');
  const tdStage = page.getByTestId('world-stage-top-down');
  await expect(tdStage).toHaveAttribute('data-rig-style', 'hard-cel');
  await expect(tdStage).toHaveAttribute('data-rig-cadence', '12fps');

  // Verify persistence of mode + saved dress state across reload
  await page.reload();
  await page
    .getByRole('button', { name: /Continue/ })
    .first()
    .click();
  await expect(page.getByTestId('world-stage-top-down')).toBeVisible();
  await switchWorldMode(page, '3D World');
  await expect(page.getByTestId('world-stage-3d')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('world-3d-controls-toggle').click();
  await expect(page.getByRole('group', { name: 'Presentation' }).getByRole('button', { name: 'Loungewear', exact: true })).toHaveClass(/active/);

  // Switch back cleanly to Text
  await switchWorldMode(page, 'Text');
  await expect(page.getByTestId('world-stage-3d')).toHaveCount(0);

  expect(errors).toEqual([]);
});

test('Phase E: Harrow Bay renders cleanly in 2D Side and VN modes', async ({ page }) => {
  const errors = watchErrors(page);

  await page.goto('/');
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('lifesim');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
  await page.reload();
  await page
    .getByRole('radiogroup', { name: 'Game pack' })
    .getByRole('radio', { name: /Harrow Bay/ })
    .check();
  await page.getByTestId('title-play-now').click();
  await expect(page.getByRole('heading', { name: 'Your cottage' })).toBeVisible();

  await switchWorldMode(page, '2D Side');
  const sideStage = page.getByTestId('world-stage-side-2d');
  await expect(sideStage).toBeVisible();
  await expect(sideStage.getByRole('heading', { name: 'Your cottage' })).toBeVisible();
  await expect.poll(() => isCanvasNonBlank(sideStage.locator('canvas').first()), { timeout: 15_000 }).toBe(true);

  await switchWorldMode(page, 'VN');
  const vnStage = page.getByTestId('world-stage-vn');
  await expect(vnStage).toBeVisible();
  await expect(vnStage.getByRole('heading', { name: 'Your cottage' })).toBeVisible();
  await expect.poll(() => isCanvasNonBlank(vnStage.locator('canvas').first()), { timeout: 15_000 }).toBe(true);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(overflow).toBe(false);
  expect(errors).toEqual([]);
});
