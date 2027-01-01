import { expect, test, type Locator, type Page } from '@playwright/test';
import { BODY_ANIMATION_CATALOG, ORAL_ANIMATION_CATALOG } from '../apps/web/src/lib/rig3d/animation-catalog';
import { openCreatorTools } from './fixtures';

const BUILT_IN = BODY_ANIMATION_CATALOG.length + ORAL_ANIMATION_CATALOG.length;

async function openLabTab(page: Page, controls: Locator, name: string) {
  if (name === 'Debug') {
    const devBtn = page.getByRole('button', { name: 'Dev tools', exact: true });
    if ((await devBtn.getAttribute('aria-pressed')) !== 'true') await devBtn.click();
  }
  const drawerByView: Record<string, string> = {
    'Body & Poses': 'lab-adv-body',
    'Hands & Props': 'lab-adv-hands',
    'Eyes & Face': 'lab-adv-face-oral',
    Oral: 'lab-adv-face-oral',
    Makeup: 'character-makeup',
    Sequence: 'lab-adv-sequence',
  };
  const groupByView: Record<string, string> = {
    Library: 'Poses & Motion',
    'Body & Poses': 'Poses & Motion',
    'Hands & Props': 'Poses & Motion',
    'Eyes & Face': 'Poses & Motion',
    Oral: 'Poses & Motion',
    Makeup: 'Character',
    Sequence: 'Poses & Motion',
    Ports: 'Interactions',
    Interactions: 'Interactions',
    Pair: 'Scene & Pair',
    'Scene & Pair': 'Scene & Pair',
  };
  const group = groupByView[name] ?? name;
  const top = controls.getByRole('tablist', { name: 'Animation control sections' }).getByRole('tab', { name: group, exact: true });
  if ((await top.getAttribute('aria-selected')) !== 'true') await top.click();
  await expect(top).toHaveAttribute('aria-selected', 'true');
  // Makeup lives with the face in the character editor.
  if (name === 'Makeup')
    await page.getByRole('navigation', { name: 'Studio navigation' }).getByRole('button', { name: 'Browse Face', exact: true }).click();
  const drawerId = drawerByView[name];
  if (drawerId) {
    const drawer = controls.getByTestId(drawerId);
    if (await drawer.evaluate((el) => !(el as HTMLDetailsElement).open)) {
      await drawer.locator('> summary').click();
    }
  }
}

test('Animation Lab runs live oral, parametric cylinder, body, and eye controls', async ({ page }) => {
  test.slow();
  await page.goto('/');
  await openCreatorTools(page);
  await page.getByRole('button', { name: 'Animation Lab' }).click();
  await expect(page.getByRole('heading', { name: 'Animation Lab' })).toBeVisible();
  await expect(page).toHaveURL(/#animation-lab$/);

  const controls = page.getByRole('region', { name: 'Animation controls' });
  const canvas = page.getByRole('region', { name: 'Animation preview' }).locator('canvas.rig3d-canvas').first();
  await canvas.waitFor({ state: 'visible' });

  await openLabTab(page, controls, 'Debug');
  await expect(page.getByRole('region', { name: 'Anatomy telemetry' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Anatomy telemetry' })).toContainText('41 bones');
  await page.getByText('Overlays & inspection', { exact: true }).click();
  await page.getByRole('button', { name: 'Bones (41)' }).click();
  await expect(page.getByRole('button', { name: 'Bones (41)' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Bones (41)' }).click();

  await openLabTab(page, controls, 'Oral');
  await controls.getByRole('button', { name: 'Lick popsicle' }).click();
  await expect(controls.getByRole('button', { name: 'Lick popsicle' })).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(300);
  const first = await canvas.screenshot();
  await page.waitForTimeout(450);
  const second = await canvas.screenshot();
  expect(first.equals(second)).toBe(false);

  await controls.getByRole('button', { name: 'Tip Flicks' }).click();
  await expect(controls.getByRole('button', { name: 'Tip Flicks' })).toHaveAttribute('aria-pressed', 'true');
  await controls.getByRole('button', { name: 'Kiss', exact: true }).click();
  await expect(controls.getByRole('button', { name: 'Kiss', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await controls.getByRole('button', { name: 'Both' }).click();
  await expect(controls.getByRole('button', { name: 'Both' })).toHaveAttribute('aria-pressed', 'true');

  await controls.getByLabel('Speech viseme phrase').fill('Oh look, hello!');
  await controls.getByRole('button', { name: 'Speak', exact: true }).click();
  await controls.getByText('Manual mouth, tongue & contact overrides', { exact: true }).click();
  await controls.getByRole('button', { name: 'Release lips' }).click();

  await openLabTab(page, controls, 'Hands & Props');
  await controls.getByRole('button', { name: 'Cylinder', exact: true }).click();
  await expect(controls.getByRole('button', { name: 'Hand-held (Arm IK)' })).toHaveAttribute('aria-pressed', 'true');
  await controls.getByRole('slider', { name: 'Prop diameter' }).fill('18');
  await controls.getByRole('button', { name: 'Unobstructed Close-up' }).click();
  await expect(controls.getByRole('button', { name: 'Unobstructed Close-up' })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Lower', exact: true }).click();
  await openLabTab(page, controls, 'Body & Poses');
  // Body loops live in the Animation library, one card each.
  const loop = (id: string) => controls.getByTestId('animation-body:' + id);
  await loop('walk').click();
  await expect(loop('walk')).toHaveAttribute('aria-pressed', 'true');
  await loop('dance').click();
  await loop('exercise').click();
  await expect(loop('exercise')).toHaveAttribute('aria-pressed', 'true');
  await controls.getByRole('button', { name: 'Deep sigh' }).click();

  await openLabTab(page, controls, 'Eyes & Face');
  await controls.getByRole('button', { name: 'Wander' }).click();
  await expect(controls.getByRole('button', { name: 'Wander' })).toHaveAttribute('aria-pressed', 'true');
});

test('Animation Lab runs makeup, modular adult character presets, and sequence playback', async ({ page }) => {
  await page.goto('/#animation-lab');
  await expect(page.getByRole('heading', { name: 'Animation Lab' })).toBeVisible();
  const controls = page.getByRole('region', { name: 'Animation controls' });

  await openLabTab(page, controls, 'Makeup');
  await controls.getByRole('button', { name: 'Berry Glam' }).click();
  await expect(controls.getByRole('button', { name: 'Berry Glam' })).toHaveAttribute('aria-pressed', 'true');

  await openLabTab(page, controls, 'Character');
  const sections = page.getByRole('navigation', { name: 'Studio navigation' });
  await sections.getByRole('button', { name: 'Browse Species & Body Plan', exact: true }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(sections.getByRole('button', { name: 'Browse Body', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await controls.getByText('Full character style presets', { exact: true }).click();
  await controls.getByRole('button', { name: 'Femme Curvy' }).click();
  await openLabTab(page, controls, 'Sequence');
  await controls.getByRole('button', { name: '+ Add Current Pose Step' }).click();
  await controls.getByRole('button', { name: 'Play Sequence' }).click();
  await expect(controls.getByRole('button', { name: 'Pause Sequence' })).toBeVisible();

  await page.getByRole('link', { name: 'Back to LifeSim' }).click();
  await expect(page.getByRole('button', { name: 'Character Wizard' })).toBeVisible();
});

test('Animation Lab discovers orifices and runs synchronized parametric controls and inspection poses', async ({ page }) => {
  test.slow();
  await page.goto('/#animation-lab');
  const controls = page.getByRole('region', { name: 'Animation controls' });
  await openLabTab(page, controls, 'Ports');
  const studio = page.getByTestId('multi-orifice-studio');
  await expect(studio).toBeVisible();
  await expect(page.getByRole('button', { name: 'Select Mouth port' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Mouth port controls' })).toBeVisible();

  await controls.getByLabel('Mouth Aperture').fill('55');
  await controls.getByLabel('Mouth Tone / Tension').fill('15');
  await controls.getByLabel('Mouth Surface Gloss').fill('70');
  await controls.getByLabel('Mouth Parametric Prop').selectOption('dilator');
  await controls.getByLabel('Mouth Diameter').fill('24');
  await controls.getByLabel('Mouth Length').fill('140');
  await controls.getByLabel('Mouth Insertion Depth').fill('35');
  await controls.getByLabel('Mouth Pitch').fill('8');
  await controls.getByLabel('Mouth Yaw').fill('-5');
  await controls.getByLabel('Mouth Hand Hold').selectOption('left');
  await controls.getByRole('button', { name: 'Cycle Slow', exact: true }).click();
  await controls.getByLabel('Mouth Aspect Ratio').fill('0.85');
  await controls.getByLabel('Mouth Phase Offset').fill('45');
  await controls.getByLabel('Phase Offset Choreography').check();
  await controls.getByRole('button', { name: 'Sync All Active Ports' }).click();
  await expect(controls.getByLabel('Mouth live telemetry')).toContainText('mm');
  await expect(controls.getByLabel('Mouth Aperture')).toHaveValue('55');
  await controls.getByRole('button', { name: 'Reset All Ports' }).click();
  await expect(controls.getByLabel('Mouth Aperture')).toHaveValue('0');
  await openLabTab(page, controls, 'Oral');
  await controls.getByRole('button', { name: 'Kiss', exact: true }).click();
  await expect(controls.getByRole('button', { name: 'Kiss', exact: true })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Dev tools', exact: true }).click();
  await page.getByRole('button', { name: 'Perineal', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Perineal', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Rear', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Rear', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await openLabTab(page, controls, 'Body & Poses');
  for (const pose of ['seated', 'leaning', 'lying', 'kneeling']) {
    const button = controls.getByTestId('animation-body:' + pose);
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  }
});

test('Animation Lab collapses advanced oral controls and restores versioned debug snapshots', async ({ page }) => {
  await page.goto('/#animation-lab');
  const controls = page.getByRole('region', { name: 'Animation controls' });

  await openLabTab(page, controls, 'Oral');
  const jawOpen = controls.getByRole('slider', { name: 'Jaw open', exact: true });
  await expect(jawOpen).not.toBeVisible();
  await controls.getByText('Manual mouth, tongue & contact overrides', { exact: true }).click();
  const autoJaw = controls.getByRole('checkbox', { name: 'Automatic jaw opening' });
  await expect(autoJaw).toBeChecked();
  await expect(jawOpen).not.toBeVisible();
  await autoJaw.uncheck();
  await expect(jawOpen).toBeVisible();
  await expect(jawOpen).toHaveValue('35');
  await autoJaw.check();
  await expect(jawOpen).not.toBeVisible();
  await controls.getByText('Manual mouth, tongue & contact overrides', { exact: true }).click();

  await controls.getByRole('button', { name: 'Kiss', exact: true }).click();
  await openLabTab(page, controls, 'Debug');
  await controls.getByRole('button', { name: 'Capture current state' }).click();
  await expect(controls.getByLabel('Animation state JSON')).toHaveValue(/"action": "kiss"/);

  await openLabTab(page, controls, 'Oral');
  await controls.getByRole('button', { name: 'Rest', exact: true }).click();
  await expect(controls.getByRole('button', { name: 'Rest', exact: true })).toHaveAttribute('aria-pressed', 'true');

  await openLabTab(page, controls, 'Debug');
  await controls.getByRole('button', { name: 'Load JSON', exact: true }).click();
  await expect(controls.locator('.snapshot-status')).toContainText('Snapshot loaded');
  await openLabTab(page, controls, 'Oral');
  await expect(controls.getByRole('button', { name: 'Kiss', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('Animation Lab library selects built-in layers and runtime add-on clips independently', async ({ page }) => {
  test.slow();
  await page.goto('/#animation-lab');
  const controls = page.getByRole('region', { name: 'Animation controls' });
  const library = controls.getByTestId('animation-library');
  await expect(library).toBeVisible();
  await expect(library.locator('.animation-card[data-source="builtin"]')).toHaveCount(BUILT_IN);
  await expect(library.locator('.results-meta')).toContainText(`Showing ${BUILT_IN} of ${BUILT_IN} animations`);

  const follow = controls.getByRole('checkbox', { name: 'Frame camera on pose select' });
  await expect(follow).not.toBeChecked();
  await controls.getByTestId('animation-body:walk').click();
  await expect(page.getByRole('button', { name: 'Full', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await follow.check();
  await controls.getByTestId('animation-oral:kiss').click();
  await expect(page.getByRole('button', { name: 'Mouth', exact: true })).toHaveAttribute('aria-pressed', 'true');

  try {
    await page.evaluate(() => {
      const api = (globalThis as any).__LIFESIM_MOD_API__;
      api.registerRig3DAnimationHook({
        id: 'studio.library-test:calibration',
        label: 'Calibration clip',
        category: 'prop',
        description: 'Runtime registration and catalog discovery check.',
        source: 'Studio Test Add-on',
        tags: ['calibration', 'runtime'],
        cameraPreset: 'hands',
      });
    });
    await expect(library.locator('.results-meta')).toContainText(`Showing ${BUILT_IN + 1} of ${BUILT_IN + 1} animations`);
    await controls.getByLabel('Animation source').selectOption('addon');
    await controls.getByLabel('Search animations').fill('calibration');
    await expect(library.locator('.results-meta')).toContainText(`Showing 1 of ${BUILT_IN + 1} animations`);
    const modCard = controls.getByTestId('animation-mod:studio.library-test:calibration');
    await expect(modCard).toContainText('Studio Test Add-on');
    await modCard.hover();
    await expect(modCard).toHaveAttribute('aria-pressed', 'false');
    await modCard.click();
    await expect(modCard).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Hands', exact: true })).toHaveAttribute('aria-pressed', 'true');

    await library.getByRole('button', { name: 'Clear filters', exact: true }).click();
    await controls.getByLabel('Active animations only').check();
    await expect(library.locator('.results-meta')).toContainText(`Showing 3 of ${BUILT_IN + 1} animations`);
    await controls.getByTestId('animation-body:walk').hover();
    await expect(modCard).toHaveAttribute('aria-pressed', 'true');
    await modCard.click();
    await expect(library.locator('.results-meta')).toContainText(`Showing 2 of ${BUILT_IN + 1} animations`);
    await expect(controls.getByTestId('animation-body:walk')).toHaveAttribute('aria-pressed', 'true');
    await expect(controls.getByTestId('animation-oral:kiss')).toHaveAttribute('aria-pressed', 'true');
  } finally {
    await page.evaluate(() => {
      (globalThis as any).__LIFESIM_MOD_API__.unregisterRig3DAnimationHook('studio.library-test:calibration');
    });
  }
});

test('Animation Lab keeps workspaces within reach on a phone-sized viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#animation-lab');
  const controls = page.getByRole('region', { name: 'Animation controls' });
  await expect(controls).toBeVisible();

  const tabsBox = await controls.locator('.tabs-bar').boundingBox();
  expect(tabsBox).not.toBeNull();
  expect(tabsBox!.y).toBeLessThan(844);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

  await openLabTab(page, controls, 'Ports');
  await expect(page.getByTestId('multi-orifice-studio')).toBeVisible();
  await openLabTab(page, controls, 'Debug');
  await expect(controls.getByRole('button', { name: 'Capture current state' })).toBeVisible();
});

test('Animation Lab keyboard navigation follows visible groups and their labelled views', async ({ page }) => {
  await page.goto('/#animation-lab');
  const bar = page.getByRole('tablist', { name: 'Animation control sections' });
  const panel = page.locator('#lab-panel');
  const poses = bar.getByRole('tab', { name: 'Poses & Motion' });
  await poses.focus();
  await page.keyboard.press('Home');
  await expect(bar.getByRole('tab', { name: 'Character' })).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(bar.getByRole('tab', { name: 'Scene & Pair' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(poses).toBeFocused();
  await expect(panel).toHaveAccessibleName('Poses & Motion');
  await page.keyboard.press('ArrowRight');
  await expect(bar.getByRole('tab', { name: '2D Puppet Animator' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(bar.getByRole('tab', { name: 'Interactions' })).toBeFocused();
  await expect(panel).toHaveAccessibleName('Interactions');
  await page.getByRole('button', { name: 'Dev tools', exact: true }).click();
  await poses.focus();
  await page.keyboard.press('End');
  await expect(panel).toHaveAccessibleName('Debug');
  await page.keyboard.press('ArrowRight');
  await expect(bar.getByRole('tab', { name: 'Character' })).toBeFocused();
});
