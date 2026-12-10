import { expect, test } from '@playwright/test';

test('Animation Lab runs live oral, parametric cylinder, body, and eye controls', async ({ page }) => {
  test.slow();
  await page.goto('/');
  await page.getByRole('button', { name: 'Animation Lab' }).click();
  await expect(page.getByRole('heading', { name: 'Animation Lab' })).toBeVisible();
  await expect(page).toHaveURL(/#animation-lab$/);

  const controls = page.getByRole('region', { name: 'Animation controls' });
  const canvas = page.getByRole('region', { name: 'Animation preview' }).locator('canvas.rig3d-canvas').first();
  await canvas.waitFor({ state: 'visible' });

  await expect(page.getByRole('region', { name: 'Anatomy telemetry' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Anatomy telemetry' })).toContainText('41 bones');
  await page.getByRole('button', { name: 'Bones (41)' }).click();
  await expect(page.getByRole('button', { name: 'Bones (41)' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Bones (41)' }).click();

  await controls.getByRole('button', { name: 'Lick popsicle' }).click();
  await expect(controls.getByRole('button', { name: 'Lick popsicle' })).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(300);
  const first = await canvas.screenshot();
  await page.waitForTimeout(450);
  const second = await canvas.screenshot();
  expect(first.equals(second)).toBe(false);

  await controls.getByRole('button', { name: 'Lick', exact: true }).click();
  await controls.getByRole('button', { name: 'Tip Flicks' }).click();
  await expect(controls.getByRole('button', { name: 'Tip Flicks' })).toHaveAttribute('aria-pressed', 'true');
  await controls.getByRole('button', { name: 'Both' }).click();
  await expect(controls.getByRole('button', { name: 'Both' })).toHaveAttribute('aria-pressed', 'true');

  await controls.getByLabel('Speech viseme phrase').fill('Oh look, hello!');
  await controls.getByRole('button', { name: 'Speak', exact: true }).click();
  await controls.getByRole('button', { name: 'Release lips' }).click();

  await controls.getByRole('tab', { name: 'Hands & Props' }).click();
  await controls.getByRole('button', { name: 'Cylinder', exact: true }).click();
  await expect(controls.getByRole('button', { name: 'Hand-held (Arm IK)' })).toHaveAttribute('aria-pressed', 'true');
  await controls.getByRole('slider', { name: 'Prop diameter' }).fill('18');
  await controls.getByRole('button', { name: 'Unobstructed Close-up' }).click();
  await expect(controls.getByRole('button', { name: 'Unobstructed Close-up' })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Lower', exact: true }).click();
  await controls.getByRole('tab', { name: 'Body & Poses' }).click();
  await controls.getByRole('button', { name: 'Walk', exact: true }).click();
  await expect(controls.getByRole('button', { name: 'Walk', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await controls.getByRole('button', { name: 'Dance', exact: true }).click();
  await controls.getByRole('button', { name: 'Exercise' }).click();
  await expect(controls.getByRole('button', { name: 'Exercise' })).toHaveAttribute('aria-pressed', 'true');
  await controls.getByRole('button', { name: 'Trigger Deep Sigh' }).click();

  await controls.getByRole('tab', { name: 'Eyes & Face' }).click();
  await controls.getByRole('button', { name: 'Wander' }).click();
  await expect(controls.getByRole('button', { name: 'Wander' })).toHaveAttribute('aria-pressed', 'true');
});

test('Animation Lab runs makeup, modular adult character presets, and sequence playback', async ({ page }) => {
  await page.goto('/#animation-lab');
  await expect(page.getByRole('heading', { name: 'Animation Lab' })).toBeVisible();
  const controls = page.getByRole('region', { name: 'Animation controls' });

  await controls.getByRole('tab', { name: 'Makeup' }).click();
  await controls.getByRole('button', { name: 'Berry Glam' }).click();
  await expect(controls.getByRole('button', { name: 'Berry Glam' })).toHaveAttribute('aria-pressed', 'true');

  await controls.getByRole('tab', { name: 'Character & Scene' }).click();
  await controls.getByRole('button', { name: 'Femme Curvy' }).click();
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
  const studio = page.getByTestId('multi-orifice-studio');
  await expect(studio).toBeVisible();
  await expect(page.getByRole('button', { name: 'Select Mouth orifice' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Mouth orifice controls' })).toBeVisible();

  await controls.getByLabel('Mouth Opening / Dilation').fill('55');
  await controls.getByLabel('Mouth Muscle Clench').fill('15');
  await controls.getByLabel('Mouth Wetness').fill('70');
  await controls.getByLabel('Mouth Parametric Prop').selectOption('dilator');
  await controls.getByLabel('Mouth Diameter').fill('24');
  await controls.getByLabel('Mouth Length').fill('140');
  await controls.getByLabel('Mouth Insertion Depth').fill('35');
  await controls.getByLabel('Mouth Pitch').fill('8');
  await controls.getByLabel('Mouth Yaw').fill('-5');
  await controls.getByLabel('Mouth Hand Hold').selectOption('left');
  await controls.getByRole('button', { name: 'Slow Stroke', exact: true }).click();
  await controls.getByLabel('Mouth Aspect Ratio').fill('0.85');
  await controls.getByLabel('Mouth Phase Offset').fill('45');
  await controls.getByLabel('Phase Offset Choreography').check();
  await controls.getByRole('button', { name: 'Sync All Active Orifices' }).click();
  await expect(controls.getByLabel('Mouth live telemetry')).toContainText('mm');
  await expect(controls.getByLabel('Mouth Opening / Dilation')).toHaveValue('55');
  await controls.getByRole('button', { name: 'Reset All Orifices' }).click();
  await expect(controls.getByLabel('Mouth Opening / Dilation')).toHaveValue('0');
  await controls.getByRole('button', { name: 'Lick', exact: true }).click();
  await expect(controls.getByRole('button', { name: 'Lip Lick', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Perineal', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Perineal', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Rear', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Rear', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await controls.getByRole('tab', { name: 'Body & Poses' }).click();
  for (const pose of ['Wide Stance', 'Kneel Spread', 'Reclined', 'All Fours']) {
    const button = controls.getByRole('button', { name: pose, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  }
});
