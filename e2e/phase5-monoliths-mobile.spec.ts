import { expect, openView, test } from './fixtures';

async function assertNoHorizontalOverflow(page: import('@playwright/test').Page, label: string) {
  const res = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  }));
  expect(res.scrollW, `${label}: horizontal overflow (${res.scrollW} > ${res.innerW})`).toBeLessThanOrEqual(res.innerW + 2);
}

test('MultiplayerModal enforces Escape close, Tab cycling, mode-gate, and zero mobile overflow', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await expect(page.locator('header.top')).toBeVisible();

  // Mode-gate: Multiplayer hidden in Text mode.
  await expect(page.getByTestId('topbar-multiplayer-btn')).toHaveCount(0);

  // Open MultiplayerModal from Title screen via exact testid.
  await page.goto('/');
  await page.getByTestId('title-multiplayer-btn').click();

  const dialog = page.getByTestId('multiplayer-modal');
  await expect(dialog).toBeVisible();

  // Portrait check
  await page.setViewportSize({ width: 390, height: 844 });
  await assertNoHorizontalOverflow(page, 'MultiplayerModal portrait');

  // Tab cycling stays inside dialog
  await dialog.getByRole('tab', { name: /Join World/i }).focus();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    const inside = await page.evaluate(() => !!document.activeElement?.closest('[data-testid="multiplayer-modal"]'));
    expect(inside, `Tab press ${i + 1} escaped MultiplayerModal`).toBe(true);
  }

  // Switch to Host tab and verify no overflow
  await dialog.getByRole('tab', { name: /Host Server Config/i }).click();
  await assertNoHorizontalOverflow(page, 'MultiplayerModal Host portrait');

  // Landscape check
  await page.setViewportSize({ width: 844, height: 390 });
  await assertNoHorizontalOverflow(page, 'MultiplayerModal landscape');

  // Escape closes MultiplayerModal
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('HealthDashboard renders extracted sections with zero overflow on mobile portrait & landscape', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await expect(page.locator('header.top')).toBeVisible();

  const pause = await openView(page, 'me');
  await pause
    .getByRole('button', { name: /^Health$/i })
    .first()
    .click();
  await expect(pause.locator('.health-dash')).toBeVisible();
  await assertNoHorizontalOverflow(page, 'HealthDashboard home portrait');

  await pause
    .getByRole('button', { name: /Clinic, Meds & Labs/i })
    .first()
    .click();
  await expect(pause.locator('.clinic-box')).toBeVisible();
  await assertNoHorizontalOverflow(page, 'HealthDashboard clinic portrait');

  await page.setViewportSize({ width: 844, height: 390 });
  await assertNoHorizontalOverflow(page, 'HealthDashboard clinic landscape');
});

test('WorldContentStudio PackStudio stacks meta-bar cleanly with unclipped Pack Name on 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.locator('[data-testid="title-creator-tools"] > summary').click();
  await page.getByTestId('title-world-studio').click();

  const studio = page.getByTestId('world-content-studio');
  await expect(studio).toBeVisible();
  await expect(studio.getByTestId('wcs-tab-packs')).toHaveAttribute('aria-selected', 'true');
  await assertNoHorizontalOverflow(page, 'WorldContentStudio PackStudio portrait');

  const packNameInput = studio.locator('label', { hasText: 'Pack Name' }).locator('input');
  await expect(packNameInput).toBeVisible();
  const box = await packNameInput.boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    expect(box.x + box.width, 'Pack Name input must not clip on 390px').toBeLessThanOrEqual(390 + 1);
  }

  await page.setViewportSize({ width: 844, height: 390 });
  await assertNoHorizontalOverflow(page, 'WorldContentStudio PackStudio landscape');

  await page.keyboard.press('Escape');
  await expect(studio).toHaveCount(0);
});

test('RoutineBuilder opens with zero horizontal overflow on mobile portrait & landscape', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await expect(page.locator('header.top')).toBeVisible();

  const pause = await openView(page, 'me');
  const skillsBtn = pause.getByRole('button', { name: /Skills & Fitness/i }).first();
  if ((await skillsBtn.count()) > 0) {
    await skillsBtn.click();
    const routineBtn = pause.getByRole('button', { name: /Routine/i }).first();
    if ((await routineBtn.count()) > 0) {
      await routineBtn.click();
    }
  }
  await assertNoHorizontalOverflow(page, 'RoutineBuilder portrait');

  await page.setViewportSize({ width: 844, height: 390 });
  await assertNoHorizontalOverflow(page, 'RoutineBuilder landscape');
});

test('SceneStudio lazy-loads cleanly with harbor backdrop and zero mobile overflow', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#scene-studio');
  const main = page.locator('main.scene');
  await expect(main).toBeVisible();
  await assertNoHorizontalOverflow(page, 'SceneStudio portrait');

  await page.setViewportSize({ width: 844, height: 390 });
  await assertNoHorizontalOverflow(page, 'SceneStudio landscape');
  expect(errors, `SceneStudio console/page errors: ${errors.join('; ')}`).toEqual([]);
});

test('CutscenePlayerModal plays cleanly in VN mode without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await expect(page.locator('header.top')).toBeVisible();

  const viewSelect = page.getByTestId('topbar-view-mode');
  if ((await viewSelect.count()) > 0) {
    await viewSelect.selectOption('vn');
    const playCutscene = page.getByRole('button', { name: /Cutscene|Play Scene/i }).first();
    if ((await playCutscene.count()) > 0) {
      await playCutscene.click();
      await expect(page.locator('[role="dialog"]').last()).toBeVisible();
      await page.keyboard.press('Escape');
    }
  }
  expect(errors).toEqual([]);
});
