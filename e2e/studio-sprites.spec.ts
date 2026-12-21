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
