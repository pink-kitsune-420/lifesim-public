import { expect, test } from './fixtures';

test('Fridge/Freezer 2D spot, Kitchen nutrient chips, and page-based Health menu work end-to-end', async ({ page }) => {
  await page.goto('/');
  await page.locator('button.primary').first().click();

  // 1. Go to Your flat (Riverside)
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  const goPop = page.locator('[role="dialog"]').last();
  await goPop.getByRole('button', { name: /Riverside\s+From/ }).click();
  await goPop.locator('button.opt', { hasText: 'Your flat' }).first().click();
  await page.waitForTimeout(250);

  // 2. Open Kitchen -> verify nutrient chips (+Protein / +Fiber / etc.), Drink water, and Fridge & Freezer button!
  await page.getByRole('navigation', { name: 'Interior rooms' }).getByRole('button', { name: 'Kitchen' }).click();
  await page.waitForTimeout(150);
  await page
    .getByRole('button', { name: /Cook a meal|Open Kitchen/ })
    .first()
    .click();
  const kitchen = page.locator('[role="dialog"]').last();
  await expect(kitchen).toContainText('Ideas From Your Fridge');
  await expect(kitchen.locator('.nutr-chip').first()).toBeVisible();
  await kitchen.getByRole('button', { name: 'Drink water' }).click();
  await expect(kitchen).toContainText('Hydration');

  // Jump straight to Fridge & Freezer from Kitchen -> verify Fridge & Freezer tabs + Fresh badges!
  await kitchen.getByRole('button', { name: /Fridge & Freezer/ }).click();
  const fridgeDialog = page.locator('[role="dialog"]').last();
  await expect(fridgeDialog).toContainText('Home Fridge');
  await expect(fridgeDialog.getByRole('tab', { name: /Freezer/ })).toBeVisible();
  await expect(fridgeDialog.locator('.fresh-tag').first()).toBeVisible();
  await page.keyboard.press('Escape');

  // 3. Open Health (via calm Stats shortcut on desktop, or TopBar Stats -> Health on mobile!)
  const healthBtn = page.getByRole('button', { name: /^Health\b/ });
  if (!(await healthBtn.isVisible())) {
    await page.getByRole('button', { name: 'Stats', exact: true }).click();
    await expect(healthBtn).toBeVisible();
  }
  await expect(healthBtn).toContainText('Feeling well');
  await expect(healthBtn).not.toContainText('Labs pending');
  await healthBtn.click();
  const healthDialog = page.locator('[role="dialog"]').last();
  await expect(healthDialog).toContainText('How You Feel Right Now');
  await expect(healthDialog).toContainText('Health Pages');
  await expect(healthDialog).not.toContainText('GP Bloodwork');

  // 3a. Clinic, Meds & Labs page holds Bloodwork / Full Clinical / Glucose & CGM (hidden until Diabetes enabled)
  await healthDialog.getByRole('button', { name: /Clinic, Meds & Labs/ }).click();
  await expect(healthDialog.getByRole('tab', { name: /Glucose & CGM/ })).toHaveCount(0);
  await healthDialog.getByRole('button', { name: 'Full Clinical' }).click();
  await expect(healthDialog).toContainText('Cortisol (Stress)');
  await expect(healthDialog).toContainText('Immune Resilience');
  await expect(healthDialog).toContainText('Labs: Doctor-Gated');
  await healthDialog.getByRole('button', { name: /← Health/ }).click();

  await healthDialog.getByRole('button', { name: /Nutrition & Hydration/ }).click();
  await expect(healthDialog).toContainText('Vitamin D');
  await healthDialog.getByRole('button', { name: /← Health/ }).click();

  await healthDialog.getByRole('button', { name: /Mind, Identity & Cycle/ }).click();
  await healthDialog.getByRole('tab', { name: /Cycle \/ HRT/ }).click();
  await healthDialog.getByRole('button', { name: /Estrogen HRT/ }).click();
  await expect(healthDialog).toContainText('Estradiol (E2)');
  await expect(healthDialog).toContainText('Lab test needed');
  await healthDialog.getByRole('button', { name: /Transdermal Patches/ }).click();
  await healthDialog.getByRole('button', { name: /Take scheduled dose/ }).click();
  await expect(healthDialog).toContainText('First logged dose');
  await healthDialog.getByRole('button', { name: /← Health/ }).click();

  // Verify universal modular condition impact chips & Diabetes -> Clinic Glucose tracker shortcut
  await healthDialog.getByRole('button', { name: /Health Conditions/ }).click();
  await expect(healthDialog).toContainText(/Mood -?\d/);
  await healthDialog.getByPlaceholder(/Search asthma/i).fill('type 1');
  await healthDialog.getByRole('button', { name: 'Enable' }).first().click();
  await healthDialog.getByRole('button', { name: /Open Glucose & CGM Tracker/ }).click();
  await expect(healthDialog).toContainText('mg/dL');
  await healthDialog.getByRole('button', { name: 'mmol/L' }).click();
  await expect(healthDialog).toContainText('mmol/L');
  await healthDialog.getByRole('button', { name: /← Health/ }).click();

  await healthDialog.getByRole('button', { name: /Health Conditions/ }).click();
  await healthDialog.getByPlaceholder(/Search asthma/i).fill('asthma');
  await healthDialog.getByRole('button', { name: 'Enable' }).first().click();
  await expect(healthDialog).toContainText('Preventer Inhaler');
  await healthDialog.getByRole('button', { name: /Preventer Inhaler/ }).click();
  await page.keyboard.press('Escape');

  // 4. Verify Me hub shows clean live summary cards (not stacked full dashboards) with inline expand
  await page.locator('[data-hub-btn="character"]').click();
  const pause = page.locator('dialog.pause');
  await expect(pause).toContainText('Estrogen HRT');
  await expect(pause).toContainText('Health');
  await expect(pause).toContainText('Fitness, Martial Arts & Classes');
  await pause.getByRole('button', { name: 'Expand here' }).first().click();
  await expect(pause).toContainText('How You Feel Right Now');
  await pause.getByRole('button', { name: /Clinic, Meds & Labs/ }).click();
  await expect(pause).toContainText('Cortisol (Stress)');
  await pause.getByRole('button', { name: 'Back to the world' }).click();
});
