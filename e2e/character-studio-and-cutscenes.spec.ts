import { readFile } from 'node:fs/promises';
import { expect, openView, test } from './fixtures';

test('Split-Screen Character Studio, minigame rig sync, LookStudioModal, and 3-tier Cutscene Player work on desktop & mobile', async ({ page }) => {
  // A long journey: each character section (Hair, Identity, …) is its own page to visit.
  test.slow();
  await page.goto('/');
  await page.getByRole('button', { name: 'Character Wizard' }).click();
  const wiz = page.getByRole('dialog', { name: 'Character Wizard' });
  await expect(wiz).toBeVisible();

  // Base Edition has zero SFW/Uncensored strings; step 2 surfaces full sizing & endocrine controls directly
  await expect(wiz).not.toContainText(/\bSFW\b|Uncensored/i);
  await wiz.getByRole('button', { name: '2. Body, Face & Outfit' }).click();
  await wiz.getByRole('button', { name: 'Browse Anatomy & Add-ons', exact: true }).click();
  await expect(wiz.getByText('Endocrine & cycle baseline')).toBeVisible();
  const wizBox = await wiz.boundingBox();
  const endoBox = await wiz.getByLabel(/Endocrine & cycle baseline/).boundingBox();
  expect(wizBox).toBeTruthy();
  expect(endoBox).toBeTruthy();
  expect(endoBox!.x + endoBox!.width).toBeLessThanOrEqual(wizBox!.x + wizBox!.width + 2);

  // Metric / Imperial unit toggle, progressive fine proportions toggle & Lower camera view
  await wiz.getByRole('button', { name: 'Browse Body', exact: true }).click();
  await wiz.getByRole('button', { name: 'ft/in' }).click();
  await expect(wiz).toContainText(/\d+'\d+"/);
  await wiz.getByRole('button', { name: 'cm' }).click();
  await expect(wiz).toContainText(/\d+ cm/);
  await wiz.getByRole('button', { name: /Fine-tune all 11 proportions/ }).click();
  await expect(wiz.getByText('Shoulder Width')).toBeVisible();
  const expand = wiz.getByRole('button', { name: /Expand Preview/ });
  if (await expand.isVisible()) await expand.click();
  await wiz.getByRole('button', { name: 'Lower' }).click();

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
  await wiz.getByRole('button', { name: 'Browse Anatomy & Add-ons', exact: true }).click();
  await wiz.getByRole('button', { name: /Enable Uncensored Edition \(18\+\)/ }).click();
  await wiz.getByRole('button', { name: /I confirm I am 18\+ — Enable Uncensored Edition/ }).click();
  await expect(wiz.getByText('Anatomical & reproductive profile')).toBeVisible();
  await wiz.getByRole('button', { name: 'Browse Outfit & Accessories', exact: true }).click();
  await expect(wiz.getByRole('button', { name: 'Figure (18+)' })).toBeVisible();
  await wiz.getByRole('button', { name: 'Browse Anatomy & Add-ons', exact: true }).click();
  await wiz.getByRole('button', { name: /Disable Uncensored Edition/ }).click();
  await expect(wiz.getByText('Endocrine & cycle baseline')).toBeVisible();
  await expect(wiz.getByRole('button', { name: 'Figure (18+)' })).toHaveCount(0);
  await page.evaluate(() => {
    (globalThis as any).__LIFESIM_MOD_API__.unregisterEditionAddon('test.uncensored');
  });

  // Step 2: Set body build preset & chest silhouette live on PoseRigCanvas
  await wiz.getByRole('button', { name: 'Browse Body', exact: true }).click();
  await wiz.getByRole('group', { name: 'Body build presets' }).getByRole('button', { name: 'Athletic', exact: true }).click();
  await wiz.getByRole('button', { name: 'Subtle chest', exact: true }).click();

  // Step 3: Background & Searchable Universal Health Catalog (40+ mental/physical disorders)
  await wiz.getByRole('button', { name: '3. Background & Health' }).click();
  await wiz.getByPlaceholder(/Search ADHD/i).fill('adhd');
  await wiz.getByRole('button', { name: 'ADHD' }).click();
  await expect(wiz.getByRole('button', { name: /Selected \(1\)/ })).toBeVisible();

  // Step 2: Face, Hair & Outfit studio updates persistent PoseRigCanvas live
  await wiz.getByRole('button', { name: '2. Body, Face & Outfit' }).click();
  await wiz.getByRole('group', { name: 'Camera framing' }).getByRole('button', { name: 'Full', exact: true }).click();
  await wiz.getByRole('button', { name: 'Browse Face', exact: true }).click();
  const face = wiz.getByRole('region', { name: 'Head and face' });
  await face.getByRole('button', { name: 'Square Jaw' }).click();
  await face.getByRole('slider', { name: 'Jaw width' }).fill('112');
  await face.getByRole('slider', { name: 'Chin length' }).fill('90');
  await face.getByRole('slider', { name: 'Eye size' }).fill('91');
  await face.getByLabel('Nose profile').selectOption('aquiline');
  await wiz.getByRole('button', { name: 'Browse Hair', exact: true }).click();
  await wiz.getByLabel('Hair style').selectOption('long');
  await wiz.getByRole('button', { name: 'Browse Outfit & Accessories', exact: true }).click();
  await wiz.getByLabel('Top style').selectOption('hoodie');
  await wiz.getByLabel('Bottom style').selectOption('shorts');
  await wiz.getByLabel('Shoes').selectOption('boots');
  await wiz.getByRole('button', { name: 'Browse Identity', exact: true }).click();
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
  await lookModal.getByRole('button', { name: 'Browse Face', exact: true }).click();
  const savedFace = lookModal.getByRole('region', { name: 'Head and face' });
  await expect(savedFace.getByRole('button', { name: 'Square Jaw' })).toHaveAttribute('aria-pressed', 'true');
  await expect(savedFace.getByRole('slider', { name: 'Jaw width' })).toHaveValue('112');
  await expect(savedFace.getByRole('slider', { name: 'Chin length' })).toHaveValue('90');
  await expect(savedFace.getByRole('slider', { name: 'Eye size' })).toHaveValue('91');
  await expect(savedFace.getByLabel('Nose profile')).toHaveValue('aquiline');
  await savedFace.getByRole('button', { name: 'Heart', exact: true }).click();
  await lookModal.getByRole('button', { name: 'Browse Outfit & Accessories', exact: true }).click();
  await lookModal.getByLabel('Top style').selectOption('jacket');
  await expect(lookModal.locator('[data-rig-actor="player"]')).toHaveAttribute('data-rig-top', /^jacket:/);
  await lookModal.getByRole('button', { name: 'Save Look' }).click();
  await expect(lookModal).toHaveCount(0);
  await meHub.getByRole('button', { name: 'Edit Body & Outfit' }).click();
  await lookModal.getByRole('button', { name: 'Browse Face', exact: true }).click();
  await expect(savedFace.getByRole('button', { name: 'Heart', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(savedFace.getByRole('slider', { name: 'Chin length' })).toHaveValue('90');
  await lookModal.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(lookModal).toHaveCount(0);
  await meHub
    .locator('button', { hasText: /Back to the world|World/ })
    .first()
    .click();

  // Trigger Live Cutscene Player from Scene header and step through beats
  await page.getByRole('button', { name: /Animated CG|Cutscene/ }).click();
  const cs = page.getByRole('dialog', { name: 'Cutscene Player' });
  await expect(cs).toBeVisible();
  // The player moves to the next beat on its own every few seconds, so on a busy machine it can be past beat 1 by now.
  await expect(cs).toContainText(/Beat \d+ \/ \d+/);
  // Picking a beat on the strip pauses playback; from there the counter, the strip and Next are deterministic.
  const firstBeat = cs.getByRole('button', { name: /^Beat 1:/ });
  await firstBeat.click();
  await expect(cs).toContainText('Beat 1 /');
  await expect(firstBeat).toHaveAttribute('aria-current', 'step');
  await expect(cs.locator('[data-rig-actor="player"]')).toHaveAttribute('data-rig-top', /^jacket:/);
  await page.screenshot({ path: `test-results/screens/cutscene-player-${test.info().project.name}.png` });
  await cs.getByRole('button', { name: /Next/ }).click();
  await expect(cs).toContainText('Beat 2 /');
  await cs.getByRole('button', { name: 'Close' }).click();
  await expect(cs).toHaveCount(0);
});

test('3D hairstyle presets change the exported silhouette and keep the face and jacket textures', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Character Wizard' }).click();
  const wizard = page.getByRole('dialog', { name: 'Character Wizard' });
  await wizard.getByRole('button', { name: '2. Body, Face & Outfit' }).click();
  await wizard.getByRole('button', { name: 'Browse Outfit & Accessories', exact: true }).click();
  await wizard.getByLabel('Top style').selectOption('jacket');
  await wizard.getByRole('button', { name: 'Browse Hair', exact: true }).click();
  const exportPanel = wizard.getByRole('button', { name: /View & Export/ });
  test.skip(!(await exportPanel.isVisible()), 'The character studio is using the 2D fallback.');
  if ((await exportPanel.getAttribute('aria-expanded')) !== 'true') await exportPanel.click();
  const exportButton = wizard.getByRole('button', { name: 'Export .GLB' });
  await expect(exportButton).toBeVisible();
  async function exportCut(hair: string) {
    await wizard.getByLabel('Hair style').selectOption(hair);
    const downloadEvent = page.waitForEvent('download');
    await exportButton.click();
    const download = await downloadEvent;
    const bytes = await readFile((await download.path())!);
    expect(bytes.toString('ascii', 0, 4)).toBe('glTF');
    const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
    function surface(name: string) {
      const node = gltf.nodes.find((n: { name?: string }) => n.name === name);
      return gltf.meshes[node.mesh].primitives[0];
    }
    for (const name of ['hair_cap', 'head_skin', 'torso_clothing']) {
      const material = gltf.materials[surface(name).material];
      const texture = gltf.textures[material.pbrMetallicRoughness.baseColorTexture.index];
      expect(gltf.images[texture.source].bufferView).toEqual(expect.any(Number));
    }
    return gltf.accessors[surface('hair_cap').attributes.POSITION].min[1] as number;
  }
  const cropped = await exportCut('short');
  expect(await exportCut('long')).toBeLessThan(cropped - 0.25);
});

for (const studio of ['Character Wizard', 'Body & Outfit Studio']) {
  test(`lip articulation controls in the ${studio}`, async ({ page }) => {
    await page.goto('/');
    if (studio === 'Character Wizard') {
      await page.getByRole('button', { name: studio }).click();
      await page.getByRole('button', { name: '2. Body, Face & Outfit' }).click();
    } else {
      await page.getByTestId('title-play-now').click();
      const hub = await openView(page, 'me');
      await hub.getByRole('button', { name: 'Edit Body & Outfit' }).click();
    }
    // Mouth motion and teeth have their own page.
    await page.getByRole('dialog', { name: studio }).getByRole('button', { name: 'Browse Mouth, Teeth & Nails', exact: true }).click();
    const face = page.getByRole('dialog', { name: studio }).getByRole('region', { name: 'Mouth and teeth' });
    await face.getByText('Manual mouth, tongue & contact overrides', { exact: true }).click();
    const autoLips = face.getByRole('checkbox', { name: 'Automatic lip opening' });
    await expect(autoLips).toBeChecked();
    await autoLips.uncheck();
    await face.getByRole('slider', { name: 'Lip opening' }).fill('65');
    await face.getByRole('slider', { name: 'Lip purse' }).fill('75');
    await face.getByRole('button', { name: 'Snap lips closed' }).click();
    await expect(face.getByRole('slider', { name: 'Lip opening' })).toHaveValue('0');
    await face.getByRole('button', { name: 'Seal around straw' }).click();
    await face.getByRole('slider', { name: 'Straw diameter' }).fill('10');
    await face.getByRole('button', { name: 'Lick popsicle' }).click();
    await expect(face.getByRole('button', { name: 'Lick popsicle' })).toHaveAttribute('aria-pressed', 'true');
    await face.getByRole('button', { name: 'Suck popsicle' }).click();
    await expect(face.getByRole('button', { name: 'Lick popsicle' })).toHaveAttribute('aria-pressed', 'false');
    await expect(face.getByRole('button', { name: 'Suck popsicle' })).toHaveAttribute('aria-pressed', 'true');
    await face.getByRole('button', { name: 'Release lips' }).click();
    await expect(face.getByRole('button', { name: 'Suck popsicle' })).toHaveAttribute('aria-pressed', 'false');
    await expect(face.getByRole('slider', { name: 'Straw diameter' })).toHaveCount(0);
    await expect(autoLips).toBeChecked();
    await expect(face.getByRole('slider', { name: 'Lip opening' })).toHaveCount(0);
  });
}
