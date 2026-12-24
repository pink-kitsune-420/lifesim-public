import { expect, test } from './fixtures';

test('Iron & Lotus Dojo, Fitness Actions menu, Routines & Guided Set-by-Set work on desktop and mobile', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();

  // Helper: open a Training launcher via desktop Actions rail OR mobile "All actions…" menu
  async function openTrainingFromActions(labelPattern: RegExp) {
    const direct = page.getByRole('button', { name: labelPattern }).first();
    if (await direct.isVisible()) {
      await direct.click();
      return;
    }
    await page.getByRole('button', { name: /All actions/ }).click();
    await page.locator('[role="dialog"]').last().getByRole('button', { name: labelPattern }).first().click();
  }

  // 1. Travel to Iron & Lotus Dojo (Eastfield)
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  const goPop = page.locator('[role="dialog"]').last();
  await goPop.getByRole('button', { name: /Eastfield\s+From/ }).click();
  await goPop.locator('button.opt', { hasText: 'Iron & Lotus Dojo' }).first().click();
  await page.waitForTimeout(300);

  // Room bar stays strictly Rooms + 2D Map (decluttered!)
  const roomBar = page.getByRole('navigation', { name: 'Interior rooms' });
  await expect(roomBar).toContainText('Main Tatami & Sparring Mats');
  await expect(roomBar).toContainText('Heavy Bag & Boxing Floor');

  // Open Dojo Training & Classes from the Actions menu -> opens directly on Classes & Dojo tab
  await openTrainingFromActions(/Dojo Training & Classes/);
  const dlg = page.locator('[role="dialog"]').last();
  await expect(dlg).toContainText('Boxing');
  await expect(dlg).toContainText('Muay Thai');
  await dlg.getByRole('button', { name: /Explore more styles/ }).click();
  await expect(dlg).toContainText('White Belt');

  // Buy Dojo Membership in Gear & Passes tab
  await dlg.getByRole('tab', { name: /Gear & Passes/ }).click();
  await dlg.getByRole('button', { name: /Join · €48/ }).click();
  await expect(dlg).toContainText('Active (30d left)');

  // Join a live morning martial arts class (verify Play Class + Auto-complete) & do Light Sparring on Classes & Dojo tab
  await dlg.getByRole('tab', { name: /Classes & Dojo/ }).click();
  await expect(dlg.getByRole('button', { name: 'Play Class' }).first()).toBeVisible();
  await dlg.getByRole('button', { name: 'Auto', exact: true }).first().click();
  await expect(dlg).toContainText('Completed');
  await dlg.getByRole('button', { name: 'Light Sparring' }).first().click();
  await expect(dlg).toContainText('sparring');
  await page.keyboard.press('Escape');

  // 2. Travel to Your flat -> open Fitness & Routines from Actions menu, run Guided Set-by-Set & create custom routine!
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  const goHome = page.locator('[role="dialog"]').last();
  await goHome.getByRole('button', { name: /Riverside\s+From/ }).click();
  await goHome.locator('button.opt', { hasText: 'Your flat' }).first().click();
  await page.waitForTimeout(250);

  await openTrainingFromActions(/Open Training & Routines|Routines & Self-Train/);
  const homeDlg = page.locator('[role="dialog"]').last();
  // Workout tab opens first with calm collapsible Body Conditioning drawer & Exercise Trees!
  await expect(homeDlg).toContainText('Body Conditioning');
  await expect(homeDlg).toContainText('Calisthenics & Bodyweight');
  await homeDlg.getByRole('tab', { name: /Cardio/ }).click();
  await expect(homeDlg).toContainText('Speed Jump Rope');

  // Switch to Routines tab -> run Guided Set-by-Set & create custom routine!
  await homeDlg.getByRole('tab', { name: 'Routines' }).click();
  await expect(homeDlg).toContainText('Morning Quick Bodyweight');
  await homeDlg.getByRole('button', { name: 'Start Set-by-Set' }).first().click();
  await expect(homeDlg).toContainText('Active Set-by-Set Workout');
  await homeDlg.getByRole('button', { name: /Complete Set 1/ }).click();
  await homeDlg.getByRole('button', { name: /Finish & Save/ }).click();

  await homeDlg.getByRole('button', { name: /\+ New Routine/ }).click();
  await homeDlg.getByLabel('Routine name').fill('Evening Rope & Core');
  await homeDlg.getByRole('button', { name: 'Save Routine' }).click();
  await expect(homeDlg).toContainText('Evening Rope & Core');
  await page.keyboard.press('Escape');
});
