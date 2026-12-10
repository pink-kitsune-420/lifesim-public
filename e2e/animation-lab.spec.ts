import { expect, test } from '@playwright/test';

test('Animation Lab runs live oral, parametric cylinder, body, and eye controls', async ({ page }) => {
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
