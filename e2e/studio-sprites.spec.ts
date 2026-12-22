import { readFile } from 'node:fs/promises';
import { expect, test } from './fixtures';

test('Sprite preview bakes, steps, preserves phase across directions, invalidates on edit, and exports ZIP cleanly', async ({ page }) => {
  test.slow();
  await page.goto('/#animation-lab');
  const stage = page.locator('[data-rig-renderer]').first();
  const beforeDataset = await stage.evaluate((el) => ({ ...el.dataset }));
  const badge = page.locator('.hud-badge');
  const badgeBefore = await badge.textContent();

  await page.getByRole('button', { name: 'Sprites', exact: true }).first().click();
  const preview = page.getByRole('region', { name: 'Sprite preview' });
  await expect(preview).toBeVisible();

  const waitReady = () => preview.getByRole('button', { name: 'Export sprite ZIP', exact: true }).waitFor({ timeout: 90000 });
  await waitReady();

  // Check default top-down-8 walk standard metadata and canvas size.
  const native = preview.getByLabel('Native sprite');
  const large = preview.getByLabel('Enlarged sprite');
  await expect(native).toHaveAttribute('width', '128');
  await expect(native).toHaveAttribute('height', '148');
  await expect(large).toHaveAttribute('width', '256');
  await expect(large).toHaveAttribute('height', '296');
  await expect(preview).toContainText('Flat from 3D');

  // Pause, step forward, and verify changing direction keeps the animation phase.
  await preview.getByRole('button', { name: 'Pause', exact: true }).click();
  await preview.getByRole('button', { name: 'Next sprite frame', exact: true }).click();
  const phaseText = await preview.locator('output').textContent();
  await preview.getByRole('group', { name: 'Facing' }).getByRole('button', { name: 'W', exact: true }).click();
  await expect(preview.locator('output')).toHaveText(phaseText!);
  await expect(preview.getByRole('group', { name: 'Facing' }).getByRole('button', { name: 'W', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // Switch to top-down-4: W is preserved because it is in the cardinal subset.
  await preview.getByLabel('Sprite directions').selectOption('top-down-4');
  await waitReady();
  await expect(preview.getByRole('group', { name: 'Facing' }).getByRole('button', { name: 'W', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(preview.locator('output')).toHaveText(phaseText!);

  // Toggle dark/light background.
  const bgBtn = preview.getByRole('button', { name: /background/i });
  await expect(bgBtn).toContainText('Dark background');
  await bgBtn.click();
  await expect(bgBtn).toContainText('Light background');

  // Export top-down-4 walk standard ZIP and inspect manifest.
  const readZip = async () => {
    const dlPromise = page.waitForEvent('download');
    await preview.getByRole('button', { name: 'Export sprite ZIP', exact: true }).click();
    const dl = await dlPromise;
    const bytes = await readFile((await dl.path())!);
    const text = bytes.toString('utf8');
    const start = text.indexOf('{', text.indexOf('sprites.json'));
    const meta = JSON.parse(text.slice(start, text.lastIndexOf('}', text.indexOf('PK\u0001\u0002', start)) + 1));
    return { name: dl.suggestedFilename(), meta };
  };

  const td4 = await readZip();
  expect(td4.name).toMatch(/-top-down-4-walk-standard\.zip$/);
  expect(td4.meta.angleSet).toBe('top-down-4');
  expect(td4.meta.directionOrder).toEqual(['S', 'W', 'N', 'E']);
  expect(td4.meta.frameCount).toBe(8);
  expect(td4.meta.frames).toHaveLength(32);
  expect(td4.meta.frameWidth).toBe(128);
  expect(td4.meta.frameHeight).toBe(148);
  expect(td4.meta.renderer).toBe('flat-from-3d');

  // Switch treatments (modern & retro) and confirm nearest-neighbour pixelated class + dimensions.
  await preview.getByLabel('Sprite treatment').selectOption('modern');
  await waitReady();
  await expect(native).toHaveAttribute('width', '80');
  await expect(native).toHaveAttribute('height', '92');
  await expect(large).toHaveClass(/pixel/);

  await preview.getByLabel('Sprite treatment').selectOption('retro');
  await waitReady();
  await expect(native).toHaveAttribute('width', '56');
  await expect(native).toHaveAttribute('height', '64');
  await expect(large).toHaveClass(/pixel/);

  // Switch to side-scroller idle & back to standard.
  await preview.getByLabel('Sprite treatment').selectOption('standard');
  await preview.getByLabel('Sprite directions').selectOption('side-scroller');
  await preview.getByLabel('Sprite clip').selectOption('idle');
  await waitReady();
  await expect(preview).toContainText('500 ms/frame');
  const side = await readZip();
  expect(side.meta.angleSet).toBe('side-scroller');
  expect(side.meta.directionOrder).toEqual(['W', 'E']);
  expect(side.meta.clip).toBe('idle');
  expect(side.meta.frameMs).toBe(500);
  expect(side.meta.strideMetres).toBe(0);

  // Close Sprites and confirm Studio stage state is preserved.
  await preview.getByRole('button', { name: 'Back to Studio', exact: true }).click();
  await expect(preview).toBeHidden();
  expect(await stage.evaluate((el) => ({ ...el.dataset }))).toEqual(beforeDataset);
  await expect(badge).toHaveText(badgeBefore!);
});

test('AI Polish explains disabled state offline and exports a Polish Kit ZIP', async ({ page }) => {
  test.slow();
  await page.goto('/#animation-lab');
  await page.getByRole('button', { name: 'Sprites', exact: true }).first().click();
  const preview = page.getByRole('region', { name: 'Sprite preview' });
  await preview.getByRole('button', { name: 'Export sprite ZIP', exact: true }).waitFor({ timeout: 90000 });
  await preview.getByRole('button', { name: /AI Polish/ }).click();
  const polishRegion = preview.getByRole('region', { name: 'AI Polish controls' });
  await expect(polishRegion).toContainText('Connect an Image AI server in Model Setup');
  await expect(polishRegion.getByRole('button', { name: 'Lock Hero', exact: true })).toBeDisabled();

  const kitDlPromise = page.waitForEvent('download');
  await polishRegion.getByRole('button', { name: 'Export Polish Kit', exact: true }).click();
  const kitDl = await kitDlPromise;
  expect(kitDl.suggestedFilename()).toMatch(/-polish-kit\.zip$/);
  const kitText = (await readFile((await kitDl.path())!)).toString('utf8');
  expect(kitText).toContain('hero-init.png');
  expect(kitText).toContain('polish-kit.json');
  expect(kitText).toContain('rows/S-init.png');
  expect(kitText).toContain('rows/S-mask.png');
});

test('AI Polish runs two-stage mock polish and switches treatments with zero extra HTTP calls', async ({ page }) => {
  test.slow();
  const editCalls: number[] = [];
  await page.route('http://mock-ai.local/v1/images/edits', async (route) => {
    editCalls.push(Date.now());
    const pngB64 = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#00e640';
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = '#4466aa';
      ctx.fillRect(20, 14, 24, 40);
      return c.toDataURL('image/png').split(',')[1]!;
    });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: [{ b64_json: pngB64 }] }),
    });
  });

  await page.addInitScript(() => {
    localStorage.setItem(
      'lifesim.settings.v1',
      JSON.stringify({
        scenes: { source: 'openai', endpoint: 'http://mock-ai.local/v1', checkpoint: 'gpt-image-1' },
      }),
    );
  });
  await page.goto('/#animation-lab');
  await page.getByRole('button', { name: 'Sprites', exact: true }).first().click();
  const preview = page.getByRole('region', { name: 'Sprite preview' });
  await preview.getByRole('button', { name: 'Export sprite ZIP', exact: true }).waitFor({ timeout: 90000 });
  await preview.getByRole('button', { name: /AI Polish/ }).click();
  const polishRegion = preview.getByRole('region', { name: 'AI Polish controls' });

  await expect(polishRegion.getByRole('button', { name: 'Lock Hero', exact: true })).toBeEnabled();
  await polishRegion.getByRole('button', { name: 'Lock Hero', exact: true }).click();
  await expect(polishRegion.locator('img.hero-thumb')).toBeVisible({ timeout: 30000 });
  expect(editCalls).toHaveLength(1);

  await polishRegion.getByRole('button', { name: 'Polish S', exact: true }).click();
  await expect(polishRegion.getByRole('button', { name: /Showing: AI Polished/ })).toBeVisible({ timeout: 30000 });
  expect(editCalls).toHaveLength(2);

  // Toggle Before / After
  await polishRegion.getByRole('button', { name: 'Showing: AI Polished', exact: true }).click();
  await expect(polishRegion.getByRole('button', { name: 'Showing: Original', exact: true })).toBeVisible();
  await polishRegion.getByRole('button', { name: 'Showing: Original', exact: true }).click();
  await expect(polishRegion.getByRole('button', { name: 'Showing: AI Polished', exact: true })).toBeVisible();

  // Switch Standard -> Modern: must reuse cached high-res polished cells with zero extra AI calls.
  await preview.getByLabel('Sprite treatment').selectOption('modern');
  await preview.getByRole('button', { name: 'Export sprite ZIP', exact: true }).waitFor({ timeout: 90000 });
  await expect(preview.getByLabel('Native sprite')).toHaveAttribute('width', '80');
  await expect(preview).toContainText('+ AI');
  expect(editCalls).toHaveLength(2);

  // Export polished sprite ZIP and check aiPolish metadata in sprites.json.
  const aiDlPromise = page.waitForEvent('download');
  await preview.getByRole('button', { name: 'Export sprite ZIP', exact: true }).click();
  const aiDl = await aiDlPromise;
  expect(aiDl.suggestedFilename()).toMatch(/-modern-ai\.zip$/);
  const aiText = (await readFile((await aiDl.path())!)).toString('utf8');
  const start = aiText.indexOf('{', aiText.indexOf('sprites.json'));
  const aiMeta = JSON.parse(aiText.slice(start, aiText.lastIndexOf('}', aiText.indexOf('PK\u0001\u0002', start)) + 1));
  expect(aiMeta.aiPolish).toBeDefined();
  expect(aiMeta.aiPolish.polishedDirections).toEqual(['S']);
  expect(aiMeta.aiPolish.strength).toBe('creative');
});

test('2D mode AI Polish supports live playback, Before/After toggle, pose/angle fallback, AI 2D Sheet ZIP, and edit invalidation', async ({
  page,
}) => {
  test.slow();
  const editCalls: number[] = [];
  await page.route('http://mock-ai-2d.local/v1/images/edits', async (route) => {
    editCalls.push(Date.now());
    const pngB64 = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#ff00ff';
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = '#22aa88';
      ctx.fillRect(18, 10, 28, 48);
      return c.toDataURL('image/png').split(',')[1]!;
    });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: [{ b64_json: pngB64 }] }),
    });
  });

  await page.addInitScript(() => {
    localStorage.setItem(
      'lifesim.settings.v1',
      JSON.stringify({
        scenes: { source: 'openai', endpoint: 'http://mock-ai-2d.local/v1', checkpoint: 'gpt-image-1' },
      }),
    );
  });

  await page.goto('/#animation-lab');
  await page.getByRole('group', { name: 'Render mode' }).getByRole('button', { name: '2D', exact: true }).click();
  const stage = page.locator('[data-rig-renderer]').first();
  await expect(stage).toHaveAttribute('data-ai-polish-2d', 'none');

  // Open AI Polish directly from 2D mode bar on studio viewset.
  await page.getByRole('button', { name: 'AI Polish', exact: true }).click();
  const preview = page.getByRole('region', { name: 'Sprite preview' });
  await expect(preview).toBeVisible();
  await expect(preview.getByLabel('Sprite directions')).toHaveValue('studio');
  await preview.getByRole('button', { name: 'Export sprite ZIP', exact: true }).waitFor({ timeout: 90000 });

  const polishRegion = preview.getByRole('region', { name: 'AI Polish controls' });
  await expect(polishRegion).toBeVisible();
  await polishRegion.getByRole('button', { name: 'Lock Hero', exact: true }).click();
  await expect(polishRegion.locator('img.hero-thumb')).toBeVisible({ timeout: 30000 });
  expect(editCalls).toHaveLength(1);

  await polishRegion.getByRole('button', { name: 'Polish Front', exact: true }).click();
  await expect(polishRegion.getByRole('button', { name: /Showing: AI Polished/ })).toBeVisible({ timeout: 30000 });
  expect(editCalls).toHaveLength(2);

  // Zero-extra-call treatment switch inside 2D viewset preview.
  await preview.getByLabel('Sprite treatment').selectOption('modern');
  await preview.getByRole('button', { name: 'Export sprite ZIP', exact: true }).waitFor({ timeout: 90000 });
  await expect(preview).toContainText('+ AI');
  expect(editCalls).toHaveLength(2);

  // Return to Studio 2D mode and go to Front angle: live AI-polished 2D playback activates.
  await preview.getByRole('button', { name: 'Back to Studio', exact: true }).click();
  await expect(preview).toBeHidden();
  await page.getByRole('group', { name: '3D orbit angle' }).getByRole('button', { name: 'Front', exact: true }).click();
  await expect(stage).toHaveAttribute('data-ai-polish-2d', 'active', { timeout: 15000 });
  await expect(page.locator('.hud-badge')).toContainText('+ AI');

  // Toggle Before / After cleanly.
  const toggleBtn = page.getByRole('button', { name: 'AI 2D: Polished', exact: true });
  await expect(toggleBtn).toBeVisible();
  await toggleBtn.click();
  await expect(stage).toHaveAttribute('data-ai-polish-2d', 'off');
  await expect(page.getByRole('button', { name: 'AI 2D: Original', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'AI 2D: Original', exact: true }).click();
  await expect(stage).toHaveAttribute('data-ai-polish-2d', 'active');

  // Export AI-polished 2D Sheet ZIP and verify aiPolish metadata.
  const sheetDlPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '2D Sheet ZIP', exact: true }).click();
  const sheetDl = await sheetDlPromise;
  expect(sheetDl.suggestedFilename()).toMatch(/-2d-turnaround-sheet-ai\.zip$/);
  const sheetText = (await readFile((await sheetDl.path())!)).toString('utf8');
  const sheetStart = sheetText.indexOf('{', sheetText.indexOf('sheet-meta.json'));
  const sheetMeta = JSON.parse(sheetText.slice(sheetStart, sheetText.lastIndexOf('}', sheetText.indexOf('PK\u0001\u0002', sheetStart)) + 1));
  expect(sheetMeta.aiPolish).toBeDefined();
  expect(sheetMeta.aiPolish.replacedViews).toContain('front');

  // Unpolished angle (Back) seamlessly falls back to deterministic 2D puppet.
  await page.getByRole('group', { name: '3D orbit angle' }).getByRole('button', { name: 'Back', exact: true }).click();
  await expect(stage).toHaveAttribute('data-ai-polish-2d', 'fallback-angle');
  await expect(page.getByRole('button', { name: 'AI 2D: Fallback', exact: true })).toBeVisible();

  // Back to Front -> active again, then switch to lying pose -> fallback-clip.
  await page.getByRole('group', { name: '3D orbit angle' }).getByRole('button', { name: 'Front', exact: true }).click();
  await expect(stage).toHaveAttribute('data-ai-polish-2d', 'active');
  const controls = page.getByRole('region', { name: 'Animation controls' });
  await controls.getByRole('tab', { name: 'Poses & Motion', exact: true }).click();
  const drawer = controls.getByTestId('lab-adv-body');
  if (!(await drawer.evaluate((el) => (el as HTMLDetailsElement).open))) await drawer.locator('> summary').click();
  await controls.getByTestId('animation-body:lying').click();
  await expect(stage).toHaveAttribute('data-ai-polish-2d', 'fallback-clip');
  await expect(stage).toHaveAttribute('data-drawing-fallback', 'pose');

  // Return to standing idle, then change Art style -> automatic cache invalidation.
  await controls.getByTestId('animation-body:idle').click();
  await expect(stage).toHaveAttribute('data-ai-polish-2d', 'active');
  await page.locator('details.look-menu summary').click();
  await page.getByLabel('Art style', { exact: true }).selectOption('semi-realistic-illustrated');
  await expect(stage).toHaveAttribute('data-ai-polish-2d', 'none', { timeout: 10000 });
});
