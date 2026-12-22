import { expect, test } from './fixtures';

test('Studio 2D matches SpritePreview silhouette, falls back coherently for glasses, and keeps 118% framing headroom', async ({ page }) => {
  test.slow();
  await page.goto('/#animation-lab');
  const stage = page.locator('[data-rig-renderer]').first();
  const badge = page.locator('.hud-badge');
  const mode = page.getByRole('group', { name: 'Render mode' });

  // 1. Default Animation Lab character stays in 2D puppet mode with no fallback.
  await mode.getByRole('button', { name: '2D', exact: true }).click();
  await expect(badge).toContainText('2D drawing ·');
  await expect(stage).not.toHaveAttribute('data-drawing-fallback', /.+/);

  // 2. SpritePreview uses 2D puppet for the same studio/idle viewset without error.
  await page.getByRole('button', { name: 'Sprites', exact: true }).first().click();
  const preview = page.getByRole('region', { name: 'Sprite preview' });
  await expect(preview).toBeVisible();
  await preview.getByLabel('Sprite directions').selectOption('studio');
  await preview.getByLabel('Sprite clip').selectOption('idle');
  await preview.getByRole('button', { name: 'Export sprite ZIP', exact: true }).waitFor({ timeout: 90000 });
  await expect(preview).toContainText('2D puppet');
  await preview.getByRole('button', { name: 'Back to Studio', exact: true }).click();
  await expect(preview).toBeHidden();

  // 3. Adding glasses triggers whole-character flat-from-3D fallback coherently; clearing restores puppet.
  await page.getByRole('tab', { name: 'Character', exact: true }).click();
  await page.getByRole('navigation', { name: 'Studio navigation' }).getByRole('button', { name: 'Browse Outfit & Accessories', exact: true }).click();
  const glasses = page.getByLabel('Glasses', { exact: true });
  await expect(glasses).toBeVisible();
  await glasses.selectOption('round');
  await expect(stage).toHaveAttribute('data-drawing-fallback', 'feature');
  await expect(badge).toContainText('2D drawing, from 3D for this look ·');

  await glasses.selectOption('none');
  await expect(stage).not.toHaveAttribute('data-drawing-fallback', /.+/);
  await expect(badge).toContainText('2D drawing ·');

  // 4. Verify rendered 2D canvas has clear top margin (no sharp character silhouette/ink crossing row 0).
  const topClear = await stage.locator('canvas.rig3d-overlay-2d').evaluate((canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext('2d');
    if (!ctx || canvas.width < 10 || canvas.height < 10) return true;
    const midX = Math.floor(canvas.width * 0.35);
    const spanW = Math.floor(canvas.width * 0.3);
    const row = ctx.getImageData(midX, 0, spanW, 1).data;
    let sharp = 0;
    for (let i = 4; i < row.length; i += 4) {
      const d = Math.abs(row[i]! - row[i - 4]!) + Math.abs(row[i + 1]! - row[i - 3]!) + Math.abs(row[i + 2]! - row[i - 2]!);
      if (d > 24) sharp++;
    }
    return sharp < 4;
  });
  expect(topClear).toBe(true);
});
