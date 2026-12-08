import { expect, openView, test } from './fixtures';

test('Split-Screen Character Studio, minigame rig sync, LookStudioModal, and 3-tier Cutscene Player work on desktop & mobile', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Character Wizard' }).click();
  const wiz = page.getByRole('dialog', { name: 'Character Wizard' });
  await expect(wiz).toBeVisible();

  // Identity tab: Base Edition has zero SFW/Uncensored strings, unclipped selects & "Endocrine & cycle baseline"
  await expect(wiz).not.toContainText(/\bSFW\b|Uncensored/i);
  await wiz.locator('.wiz-anatomy-details summary').first().click();
  await expect(wiz.getByText('Endocrine & cycle baseline')).toBeVisible();
  const wizBox = await wiz.boundingBox();
  const endoBox = await wiz.getByLabel(/Endocrine & cycle baseline/).boundingBox();
  expect(wizBox).toBeTruthy();
  expect(endoBox).toBeTruthy();
  expect(endoBox!.x + endoBox!.width).toBeLessThanOrEqual(wizBox!.x + wizBox!.width + 2);

  // Registering an external 18+ EditionAddon surfaces an explicit 18+ confirmation gate and cleanly toggles Figure mode & labels
  await page.evaluate(() => {
    const api = (globalThis as any).__LIFESIM_MOD_API__;
    api.registerEditionAddon({
      id: 'test.uncensored',
      label: 'Uncensored Edition',
      description: 'External 18+ test addon',
      ageGate: 18,
      anatomyFieldLabel: 'Anatomical & reproductive profile',
      anatomyOptions: api.REPRODUCTIVE_ANATOMY_OPTIONS,
      extraWearModes: [{ id: 'uncensored', label: 'Figure (18+)', dressState: 'uncensored' }],
      promptPolicy: 'relaxed',
    });
  });
  await wiz.getByRole('button', { name: /Enable Uncensored Edition \(18\+\)/ }).click();
  await wiz.getByRole('button', { name: /I confirm I am 18\+ — Enable Uncensored Edition/ }).click();
  await expect(wiz.getByText('Anatomical & reproductive profile')).toBeVisible();
  await expect(wiz.getByRole('button', { name: 'Figure (18+)' })).toBeVisible();
  await wiz.getByRole('button', { name: /Disable Uncensored Edition/ }).click();
  await expect(wiz.getByText('Endocrine & cycle baseline')).toBeVisible();
  await expect(wiz.getByRole('button', { name: 'Figure (18+)' })).toHaveCount(0);
  await page.evaluate(() => {
    (globalThis as any).__LIFESIM_MOD_API__.unregisterEditionAddon('test.uncensored');
  });

  await wiz.locator('.cond-group summary', { hasText: 'Neurodivergence' }).click();
  await wiz.getByRole('button', { name: 'ADHD' }).click();
  await expect(wiz.locator('.cond-group summary', { hasText: 'Neurodivergence' })).toContainText('1 active');

  // Switch to Body & Outfit studio and verify persistent PoseRigCanvas updates live
  await wiz
    .getByRole('tab', { name: /Body & Outfit/ })
    .or(wiz.getByRole('button', { name: /3\. Body & Outfit/ }))
    .click();
  await wiz.getByRole('group', { name: 'Body build presets' }).getByRole('button', { name: 'Athletic', exact: true }).click();
  await wiz.getByRole('button', { name: 'Subtle chest', exact: true }).click();
  await wiz.getByLabel('Hair style').selectOption('long');
  await wiz.getByLabel('Top style').selectOption('hoodie');
  await wiz.getByLabel('Bottom style').selectOption('shorts');
  await wiz.getByLabel('Shoes').selectOption('boots');
  await wiz.getByLabel(/Appearance note/).fill('Wears a silver compass charm');

  const studioActor = wiz.locator('[data-rig-actor="player"]');
  await expect(studioActor).toHaveAttribute('data-rig-hair', /^long:/);
  await expect(studioActor).toHaveAttribute('data-rig-top', /^hoodie:/);
  await expect(studioActor).toHaveAttribute('data-rig-bottom', /^shorts:/);
  await expect(studioActor).toHaveAttribute('data-rig-chest', 'subtle');

  // Zero horizontal overflow on desktop & mobile inside studio
  const overflow = await wiz.evaluate((el) => {
    const body = el.querySelector('.wiz-body') as HTMLElement | null;
    return body ? body.scrollWidth - body.clientWidth : 0;
  });
  expect(overflow).toBeLessThanOrEqual(2);

  await page.screenshot({ path: `test-results/screens/character-studio-${test.info().project.name}.png` });

  // Review & Start life
  await wiz.getByRole('button', { name: /4\. Review & Start/ }).click();
  await wiz.getByRole('button', { name: 'Start life' }).click();
  await expect(wiz).toHaveCount(0);

  // Verify customized rig propagates into a live interactive Workout Stage minigame
  const trainBtn = page.getByRole('button', { name: /Open Training & Routines|Routines & Self-Train/i }).first();
  if (await trainBtn.isVisible().catch(() => false)) {
    await trainBtn.click();
  } else {
    await page.getByRole('button', { name: /All actions/ }).click();
    await page
      .locator('[role="dialog"]')
      .last()
      .getByRole('button', { name: /Open Training & Routines|Routines & Self-Train/i })
      .first()
      .click();
  }
  const trainDlg = page.getByRole('dialog', { name: 'Fitness, Martial Arts & Classes' });
  await expect(trainDlg).toBeVisible();
  await trainDlg.getByRole('tab', { name: 'Routines' }).click();
  await trainDlg.getByRole('button', { name: 'Start Set-by-Set' }).first().click();

  const stage = page.getByRole('dialog', { name: 'Interactive activity stage' });
  await expect(stage).toBeVisible();
  const stageActor = stage.locator('[data-rig-actor="player"]').first();
  await expect(stageActor).toBeVisible();
  await expect(stageActor).toHaveAttribute('data-rig-hair', /^long:/);
  await expect(stageActor).toHaveAttribute('data-rig-chest', 'subtle');
  await page.screenshot({ path: `test-results/screens/minigame-custom-rig-${test.info().project.name}.png` });
  await stage.getByRole('button', { name: 'Minimize' }).click();
  await expect(stage).toHaveCount(0);
  if (await trainDlg.isVisible().catch(() => false)) {
    await trainDlg.getByRole('button', { name: 'Close' }).click();
  }
  await expect(trainDlg).toHaveCount(0);

  // Open Me -> Edit Body & Outfit (LookStudioModal) and persist change
  const meHub = await openView(page, 'me');
  await meHub.getByRole('button', { name: 'Edit Body & Outfit' }).click();
  const lookModal = page.getByRole('dialog', { name: 'Body & Outfit Studio' });
  await expect(lookModal).toBeVisible();
  await lookModal.getByLabel('Top style').selectOption('jacket');
  await expect(lookModal.locator('[data-rig-actor="player"]')).toHaveAttribute('data-rig-top', /^jacket:/);
  await lookModal.getByRole('button', { name: 'Save Look' }).click();
  await expect(lookModal).toHaveCount(0);
  await meHub
    .locator('button', { hasText: /Back to the world|World/ })
    .first()
    .click();

  // Trigger Live Cutscene Player from Scene header and step through beats
  await page.getByRole('button', { name: /Cutscene/ }).click();
  const cs = page.getByRole('dialog', { name: 'Cutscene Player' });
  await expect(cs).toBeVisible();
  await expect(cs).toContainText('Beat 1 /');
  await expect(cs.locator('[data-rig-actor="player"]')).toHaveAttribute('data-rig-top', /^jacket:/);
  await page.screenshot({ path: `test-results/screens/cutscene-player-${test.info().project.name}.png` });
  await cs.getByRole('button', { name: /Next/ }).click();
  await expect(cs).toContainText('Beat 2 /');
  await cs.getByRole('button', { name: 'Close' }).click();
  await expect(cs).toHaveCount(0);
});
