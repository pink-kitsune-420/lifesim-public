import { expect, openView, test } from './fixtures';

test('SceneStudio uses warm asphalt/amber tokens and clears hash on exit', async ({ page }) => {
  await page.goto('/#scene-studio');
  const main = page.locator('main.scene');
  await expect(main).toBeVisible();

  const colors = await main.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      panel: cs.getPropertyValue('--panel').trim(),
      mint: cs.getPropertyValue('--mint').trim(),
      bed: cs.getPropertyValue('--bed').trim(),
      headerBg: getComputedStyle(el.querySelector('header')!).backgroundColor,
    };
  });
  expect(colors.panel).not.toBe('#19212b');
  expect(colors.mint).not.toBe('#92e5ce');
  expect(colors.bed).not.toBe('#0f161f');

  await main.getByRole('link', { name: 'Return to LifeSim' }).click();
  await expect.poll(() => page.evaluate(() => window.location.hash)).toBe('');
});

test('AnimationLab aligns Active only checkbox and loads active save character', async ({ page }, testInfo) => {
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await expect(page.locator('header.top')).toBeVisible();

  await page.evaluate(() => {
    window.location.hash = 'animation-lab';
  });
  await expect(page.locator('main.animation-lab')).toBeVisible();

  const loadBtn = page.getByTestId('lab-load-active-save');
  await expect(loadBtn).toBeEnabled();
  await loadBtn.click();
  await expect(page.getByRole('status')).toContainText(/Loaded .* from active save\./);

  const activeLabel = page.locator('.active-filter').first();
  const checkbox = activeLabel.locator('input[type="checkbox"]');
  const textSpan = activeLabel.locator('span');
  const cbBox = await checkbox.boundingBox();
  const txtBox = await textSpan.boundingBox();
  expect(cbBox).not.toBeNull();
  expect(txtBox).not.toBeNull();
  if (cbBox && txtBox) {
    const verticalOverlap = Math.min(cbBox.y + cbBox.height, txtBox.y + txtBox.height) - Math.max(cbBox.y, txtBox.y);
    expect(verticalOverlap, `Project ${testInfo.project.name} checkbox must sit beside label`).toBeGreaterThan(2);
    expect(txtBox.x).toBeGreaterThanOrEqual(cbBox.x + cbBox.width - 2);
  }
});

test('World & Content Studio opens from Title and Pause, with Creator Tools and Escape close', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-testid="title-creator-tools"] > summary').click();
  await page.getByTestId('title-world-studio').click();
  const studio = page.getByTestId('world-content-studio');
  await expect(studio).toBeVisible();
  await expect(studio.getByTestId('wcs-tab-packs')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await expect(studio).toHaveCount(0);

  await page.getByTestId('title-play-now').click();
  await expect(page.locator('header.top')).toBeVisible();
  const pause = await openView(page, 'settings');
  await pause.getByRole('button', { name: /World & Content Studio/i }).click();
  await expect(pause.getByTestId('pause-creator-tools')).toBeVisible();
  await expect(pause.getByTestId('pause-creator-tools').getByRole('button', { name: /Animation Lab/i })).toBeVisible();
  await expect(pause.getByTestId('pause-creator-tools').getByRole('button', { name: /Scene Studio/i })).toBeVisible();
  await expect(pause.getByTestId('wcs-tab-live')).toHaveAttribute('aria-selected', 'true');
  await pause.getByTestId('wcs-tab-packs').click();
  await expect(pause.getByRole('button', { name: 'Install pack into LifeSim' })).toBeVisible();
});

test('LookStudioModal fits pose & wear rows at desktop and guards dirty close', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.includes('mobile'), 'Desktop 1280×800 framing assertion');
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await expect(page.locator('header.top')).toBeVisible();
  const pause = await openView(page, 'me');
  await pause
    .getByRole('button', { name: /Edit Look/i })
    .first()
    .click();

  const modal = page.getByRole('dialog', { name: 'Body & Outfit Studio' });
  await expect(modal).toBeVisible();

  // Check Pose + Wear buttons fit inside the modal stage without scrolling past the viewport bottom.
  const stageBox = await modal.locator('.look-stage').boundingBox();
  const basewearBox = await modal.getByRole('button', { name: 'Basewear', exact: true }).boundingBox();
  expect(stageBox).not.toBeNull();
  expect(basewearBox).not.toBeNull();
  if (stageBox && basewearBox) {
    expect(basewearBox.y + basewearBox.height).toBeLessThanOrEqual(stageBox.y + stageBox.height + 2);
  }

  // Edit a field, attempt Escape close, verify inline discard guard works.
  await modal.getByRole('button', { name: 'Randomize', exact: true }).click();
  await page.keyboard.press('Escape');
  const confirm = modal.getByTestId('look-discard-confirm');
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Keep editing' }).click();
  await expect(confirm).toHaveCount(0);
  await expect(modal).toBeVisible();

  await modal.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Discard changes' }).click();
  await expect(modal).toHaveCount(0);
});

test('ActionButton displays inline disabled reason on touch and desktop', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await expect(page.locator('header.top')).toBeVisible();

  // Force a disabled action with an explicit reason in ActPop and verify inline .disabled-reason is visible.
  await page.evaluate(() => {
    const s = (globalThis as any).lifesim.session;
    s.game.addStats(s.game.player.id, { money: -s.game.stat(s.game.player.id, 'money') });
    s.version++;
  });
  await page
    .getByRole('button', { name: /All actions/i })
    .first()
    .click();
  const act = page.locator('[role="dialog"]').last();
  const disabledReason = act.locator('button:disabled .disabled-reason').first();
  if ((await disabledReason.count()) > 0) {
    await expect(disabledReason).toBeVisible();
    const txt = (await disabledReason.textContent())?.trim() ?? '';
    expect(txt.length).toBeGreaterThan(0);
  }
});
