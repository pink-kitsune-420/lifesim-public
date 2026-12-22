import { expect, test } from './fixtures';

test('Phases 5–6: unified RenderStyle picker, cadence override, and Scene Studio round-trip', async ({ page }) => {
  test.slow();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });

  await page.goto('/#animation-lab');
  const stage = page.locator('[data-rig-renderer]').first();
  await expect(stage).toBeVisible();
  const mode = page.getByRole('group', { name: 'Render mode' });

  const openLook = async () => {
    const d = page.locator('details.look-menu');
    if (!(await d.evaluate((el) => (el as HTMLDetailsElement).open))) await d.locator('> summary').click();
  };
  const closeLook = async () => {
    const d = page.locator('details.look-menu');
    if (await d.evaluate((el) => (el as HTMLDetailsElement).open)) await d.locator('> summary').click();
  };

  // Default profile is modern-anime-cel with 24fps cadence.
  await expect(stage).toHaveAttribute('data-rig-style', 'modern-anime-cel');
  await expect(stage).toHaveAttribute('data-rig-cadence', '24fps');
  await expect(stage).toHaveAttribute('data-rig-cadence-override', 'auto');

  const styleChecks: Array<[string, string]> = [
    ['hard-cel', '12fps'],
    ['chibi', '24fps'],
    ['editorial-realism', 'smooth'],
    ['semi-realistic-illustrated', 'smooth'],
    ['watercolor', '24fps'],
    ['comic-halftone', '12fps'],
    ['pixel-art', '12fps'],
    ['pixel-modern', '12fps'],
    ['modern-anime-cel', '24fps'],
  ];

  for (const [styleId, expectedCadence] of styleChecks) {
    await openLook();
    await page.getByLabel('Art style', { exact: true }).selectOption(styleId);
    await expect(stage).toHaveAttribute('data-rig-style', styleId);
    await expect(stage).toHaveAttribute('data-rig-cadence', expectedCadence);
    await closeLook();
  }

  // Test across 3D, 2.5D, and 2D with Chibi and Anime Hard Cel.
  for (const styleId of ['hard-cel', 'chibi']) {
    await openLook();
    await page.getByLabel('Art style', { exact: true }).selectOption(styleId);
    await closeLook();
    for (const [btnLabel, expectedRenderer] of [
      ['3D', '3d-procedural'],
      ['2.5D', 'flat-anime-2d'],
      ['2D', 'illustrated-2d'],
    ] as const) {
      await mode.getByRole('button', { name: btnLabel, exact: true }).click();
      await expect(stage).toHaveAttribute('data-rig-renderer', expectedRenderer);
      await expect(stage).toHaveAttribute('data-rig-style', styleId);
    }
  }

  // Test cadence override in Look menu and reset to Auto.
  await openLook();
  await page.getByLabel('Art style', { exact: true }).selectOption('editorial-realism');
  await expect(stage).toHaveAttribute('data-rig-cadence', 'smooth');
  const cadSelect = page.getByLabel('Motion cadence', { exact: true });
  await cadSelect.selectOption('12fps');
  await expect(stage).toHaveAttribute('data-rig-cadence', '12fps');
  await expect(stage).toHaveAttribute('data-rig-cadence-override', '12fps');
  await cadSelect.selectOption('24fps');
  await expect(stage).toHaveAttribute('data-rig-cadence', '24fps');
  await cadSelect.selectOption('smooth');
  await expect(stage).toHaveAttribute('data-rig-cadence', 'smooth');
  await cadSelect.selectOption('12fps');
  await page.getByRole('button', { name: 'Reset cadence to Auto', exact: true }).click();
  await expect(stage).toHaveAttribute('data-rig-cadence-override', 'auto');
  await expect(stage).toHaveAttribute('data-rig-cadence', 'smooth');
  await closeLook();

  // Scene Studio 3D <-> 2.5D <-> 2D round-trip renders non-blank frames with zero errors.
  await page.goto('/#scene-studio');
  const canvas = page.locator('.canvaswrap canvas:first-child');
  const hash = () =>
    canvas.evaluate((el) => {
      const ctx = (el as HTMLCanvasElement).getContext('2d');
      if (!ctx) return 0;
      const data = ctx.getImageData(200, 120, 500, 480).data;
      let n = 0;
      for (let i = 0; i < data.length; i += 67) n = (n * 31 + data[i]!) | 0;
      return n;
    });
  await expect.poll(hash, { timeout: 20_000 }).not.toBe(0);
  const h3d = await hash();
  await page.getByRole('button', { name: 'Anime cel', exact: true }).click();
  await expect.poll(hash, { timeout: 20_000 }).not.toBe(h3d);
  await page.getByRole('button', { name: '3D model', exact: true }).click();
  await expect.poll(hash, { timeout: 20_000 }).not.toBe(0);

  expect(errors).toEqual([]);
});
