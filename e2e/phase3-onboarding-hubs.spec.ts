import { expect, test, watchErrors } from './fixtures';

test('Phase 3: Title funnel, 4-step CharacterWizard, PlayGuideBar, retired ActionsRail, single-owner hubs, and modal tab/level polish', async ({
  page,
}, info) => {
  test.slow();
  const errors = watchErrors(page);
  const isMobile = info.project.name === 'mobile';

  await page.goto('/');
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('lifesim');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
  await page.reload();

  // 1. Streamlined Title funnel & Creator Tools drawer
  await expect(page.getByTestId('title-play-now')).toBeVisible();
  await expect(page.getByTestId('title-customize-character')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start with defaults' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Start a new life' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Quick edit' })).toHaveCount(0);

  // Switch to Harrow Bay -> symmetric quickStart CTA ("Play Now" starts at cottage)
  await page
    .getByRole('radiogroup', { name: 'Game pack' })
    .getByRole('radio', { name: /Harrow Bay/ })
    .check();
  await expect(page.locator('.quick-note')).toContainText('cottage');
  await page
    .getByRole('radiogroup', { name: 'Game pack' })
    .getByRole('radio', { name: /Linden City/ })
    .check();

  // Creator Tools drawer contains Animation Lab, Scene Studio, Mods, Playtest recorder
  const creatorTools = page.getByTestId('title-creator-tools');
  await creatorTools.locator('> summary').click();
  await expect(creatorTools.getByRole('button', { name: 'Animation Lab' })).toBeVisible();
  await expect(creatorTools.getByRole('button', { name: 'Scene Studio' })).toBeVisible();
  await expect(creatorTools.getByRole('button', { name: /^Mods \(/ })).toBeVisible();
  await expect(creatorTools.locator('summary', { hasText: /^Playtest recorder/ })).toBeVisible();
  await creatorTools.locator('> summary').click();

  // 2. 4-step CharacterWizard, custom identity startingCycleMode, trait cap 3, pronounDisplay, hidden Body & Anatomy btn after step 1
  await page.getByTestId('title-customize-character').click();
  const wiz = page.getByRole('dialog', { name: 'Character Wizard' });
  await expect(wiz).toBeVisible();
  const stepTabs = wiz.locator('.step-tabs .step-tab');
  await expect(stepTabs).toHaveCount(4);

  if (!isMobile) {
    // Zero clipped step pills at 1280x800
    const wizBounds = (await wiz.locator('.studio-controls').boundingBox())!;
    for (const tab of await stepTabs.all()) {
      const b = (await tab.boundingBox())!;
      expect(b.x + b.width, 'step pill right edge').toBeLessThanOrEqual(wizBounds.x + wizBounds.width + 2);
    }
    await expect(wiz.getByRole('button', { name: 'Body & Anatomy →' })).toBeVisible();
  }

  // Custom gender identity + custom pronounDisplay
  await wiz.getByLabel('Gender identity').selectOption('custom');
  await wiz.getByLabel('Pronoun display').fill('she/they');

  // Step 2: unified Body, Face & Outfit with single CharacterEditorTabs; Body & Anatomy shortcut hidden after step 1
  await stepTabs.nth(1).click();
  await expect(wiz.getByRole('button', { name: 'Body & Anatomy →' })).toHaveCount(0);
  await expect(wiz.locator('.char-editor-root')).toHaveCount(1);

  // Step 3: startingCycleMode visible even for custom gender identity + trait cap 3
  await stepTabs.nth(2).click();
  await expect(wiz.getByLabel('Cycle / HRT start')).toBeVisible();
  await expect(wiz.getByText('0 / 3')).toBeVisible();

  // Step 4: Review displays custom pronounDisplay
  await stepTabs.nth(3).click();
  await expect(wiz.locator('.summary-card .meta')).toContainText('she/they');
  await wiz.getByRole('button', { name: 'Start life' }).click();
  await expect(wiz).toHaveCount(0);

  // 3. Day 1 PlayGuideBar visible & zero overlap with stage; ActionsRail retired
  const guide = page.getByTestId('play-guide-bar');
  await expect(guide).toBeVisible();
  await expect(guide).toContainText('Day 1 Guide');
  const guideBox = (await guide.boundingBox())!;
  const stageBox = (await page.locator('main.stage').boundingBox())!;
  expect(guideBox.y + guideBox.height).toBeLessThanOrEqual(stageBox.y + 1);
  await expect(page.locator('[data-window="life.actions"]')).toHaveCount(0);

  // 4. CookingPop: shows Cooking Lv.0 (NOT raw Lv.8) and zero clipped tabs
  await page.getByRole('navigation', { name: 'Interior rooms' }).getByRole('button', { name: 'Kitchen' }).click();
  await page
    .getByRole('button', { name: /Cook a meal|Open Kitchen/ })
    .first()
    .click();
  const kitchen = page.getByRole('dialog', { name: 'Kitchen' });
  await expect(kitchen).toBeVisible();
  await expect(kitchen).toContainText('Cooking Lv.0');
  await expect(kitchen).not.toContainText('Cooking Lv.8');
  if (!isMobile) {
    const kBox = (await kitchen.boundingBox())!;
    const modeBtn = kitchen.getByRole('button', { name: /Mode: (Hands-on|Auto)/ });
    const mBox = (await modeBtn.boundingBox())!;
    expect(mBox.x + mBox.width, 'CookingPop Mode button unclipped').toBeLessThanOrEqual(kBox.x + kBox.width + 1);
  }
  await page.keyboard.press('Escape');
  await expect(kitchen).toHaveCount(0);

  // 5. StoragePop: zero clipped tabs (Furnish fully visible on desktop)
  await page.keyboard.press('b');
  const bag = page.getByRole('dialog', { name: 'Bag & Pockets' });
  await expect(bag).toBeVisible();
  if (!isMobile) {
    const bBox = (await bag.boundingBox())!;
    const furnishTab = bag.getByRole('tab', { name: /^Furnish/ });
    const fBox = (await furnishTab.boundingBox())!;
    expect(fBox.x + fBox.width, 'StoragePop Furnish tab unclipped').toBeLessThanOrEqual(bBox.x + bBox.width + 1);
  }
  await page.keyboard.press('Escape');
  await expect(bag).toHaveCount(0);

  // 6. Dismiss PlayGuideBar and verify persistence across reload
  await page.getByTestId('play-guide-dismiss').click();
  await expect(guide).toHaveCount(0);
  await page.reload();
  await page
    .getByRole('button', { name: /Continue/ })
    .first()
    .click();
  await expect(page.getByTestId('play-guide-bar')).toHaveCount(0);

  // 7. Day 3 hides PlayGuideBar even if not dismissed
  await page.evaluate(() => {
    localStorage.removeItem('lifesim.guideDismissed');
    const s = (window as any).lifesim.session;
    s.mutate((g: any) => g.emit('time.advance', { to: g.world.time + 2 * 1440 }));
  });
  await expect(page.getByTestId('play-guide-bar')).toHaveCount(0);

  // 8. Pause -> Me 2-tier nav and Phone deep links (no duplicate Bank/Journal/Jobs/Markets apps)
  await page.locator('[data-hub-btn="character"]').click();
  const meHub = page.getByRole('dialog', { name: 'Me, paused' });
  await expect(meHub.locator('.life-sub-tabs')).toHaveCount(0);
  await meHub.getByRole('button', { name: 'Back to the world' }).click();

  await page.locator('[data-hub-btn="device"]').click();
  const dev = page.locator('dialog.device-backdrop');
  await expect(dev.locator('[data-device-app="messages"]')).toBeVisible();
  await expect(dev.locator('[data-device-app="calls"]')).toBeVisible();
  await expect(dev.locator('[data-device-app="feed"]')).toBeVisible();
  await expect(dev.locator('[data-device-app="camera"]')).toBeVisible();
  await expect(dev.locator('[data-device-app="web"]')).toBeVisible();
  await expect(dev.locator('[data-device-app="bank"]')).toHaveCount(0);
  await expect(dev.locator('[data-device-app="notes"]')).toHaveCount(0);
  await expect(dev.locator('[data-device-app="jobs"]')).toHaveCount(0);
  await dev.locator('[data-device-deeplink="money"]').click();
  await expect(meHub).toBeVisible();
  await expect(meHub.getByRole('heading', { name: /Life · Finances/ })).toBeVisible();

  expect(errors).toEqual([]);
});
