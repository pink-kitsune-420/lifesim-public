import { expect, test } from './fixtures';

test('Me hub, centered interactive Phone (Bank, Markets, Journal), and direct-open Settings Control Center work across worlds', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();

  // TopBar exposes Me, dynamic Phone (since Budget Smartphone is carried), and Settings
  const meBtn = page.locator('[data-hub-btn="character"]');
  const phoneBtn = page.locator('[data-hub-btn="device"]');
  const settingsBtn = page.locator('[data-hub-btn="settings"]');
  await expect(meBtn).toBeVisible();
  await expect(phoneBtn).toBeVisible();
  await expect(settingsBtn).toBeVisible();

  // 1. Me hub shows consolidated 5 sections (Profile, Health, Skills & Fitness, Bag & Gear, Life)
  await meBtn.click();
  const meHub = page.getByRole('dialog', { name: 'Me, paused' });
  await expect(meHub).toContainText('Profile');
  await expect(meHub).toContainText('Health');
  await expect(meHub).toContainText('Skills & Fitness');
  await expect(meHub).toContainText('Bag & Gear');
  await expect(meHub).toContainText('Life');

  // Switch inside Me to Bag & Gear and confirm Budget Smartphone is carried
  const navBag = meHub.locator('.hub-rail [data-rail-section="bag"]:visible, .mobile-tabs [data-section="bag"]:visible').first();
  await navBag.click();
  await expect(meHub).toContainText('Budget Smartphone');
  await expect(meHub).toContainText('Device · Tier 1');

  // Switch inside Me to Life -> Memories sub-tab keeps mental memories always available + links to Phone Journal
  const navLife = meHub.locator('.hub-rail [data-rail-section="life"]:visible, .mobile-tabs [data-section="life"]:visible').first();
  await navLife.click();
  await expect(meHub.locator('[data-life-tab="people"]')).toBeVisible();
  await expect(meHub.locator('[data-life-tab="journal"]')).toBeVisible();
  await expect(meHub.locator('[data-life-tab="money"]')).toBeVisible();
  await meHub.locator('[data-life-tab="journal"]').click();
  await expect(meHub).toContainText('Written Diary & Notes');
  await expect(meHub.getByRole('button', { name: /Open Journal in Phone/ })).toBeVisible();

  // Life -> Finances sub-tab shows financial snapshot + Open Phone Bank button (no active transfer form away from ATM/Bank)
  await meHub.locator('[data-life-tab="money"]').click();
  await expect(meHub).toContainText('Financial snapshot');
  await expect(meHub).toContainText('Total cash & deposits');
  await expect(meHub.getByRole('button', { name: 'Transfer', exact: true })).toHaveCount(0);

  // Clicking "Open Phone Bank ->" opens centered interactive Phone overlay straight to Bank
  await meHub.getByRole('button', { name: /Open Phone Bank/ }).click();
  const deviceDlg = page.locator('dialog[data-pocket-device="smartphone"]');
  await expect(deviceDlg).toBeVisible();
  await expect(deviceDlg.getByRole('button', { name: 'Transfer', exact: true })).toBeVisible();

  // Return to Phone Home -> open Journal app -> write a personal note
  await deviceDlg.getByRole('button', { name: /Back to Phone home/ }).click();
  await expect(deviceDlg).toContainText('Budget Smartphone');
  await deviceDlg.locator('[data-device-app="notes"]').click();
  await deviceDlg.getByPlaceholder(/Jot down a thought/).fill('Check out the harbour festival later.');
  await deviceDlg.getByRole('button', { name: 'Save note' }).click();
  await expect(deviceDlg).toContainText('Check out the harbour festival later.');

  // Return to Phone Home -> check Markets shows friendly upgrade lock card on Budget Smartphone
  await deviceDlg.getByRole('button', { name: /Back to Phone home/ }).click();
  await deviceDlg.locator('[data-device-app="markets"]').click();
  await expect(deviceDlg).toContainText('Stock Exchange Locked');
  await expect(deviceDlg).toContainText('Midrange Smartphone');
  await expect(deviceDlg).toContainText('Refurbished Laptop');
  await deviceDlg.getByRole('button', { name: /Put away Phone/ }).click();
  await expect(deviceDlg).toHaveCount(0);

  // 2. Removing the smartphone hides the TopBar Phone pill cleanly while Me keeps Memories & Finances guidance
  await page.evaluate(() => {
    const s = (window as unknown as { lifesim: { session: { mutate(fn: (g: any) => void): void } } }).lifesim.session;
    s.mutate((g) => g.give(g.player.id, 'budget-smartphone', -1));
  });
  await expect(phoneBtn).toHaveCount(0);
  await expect(meBtn).toBeVisible();
  await meBtn.click();
  await meHub.locator('.hub-rail [data-rail-section="life"]:visible, .mobile-tabs [data-section="life"]:visible').first().click();
  await meHub.locator('[data-life-tab="journal"]').click();
  await expect(meHub).toContainText('Pocket Diary (€8)');
  await meHub.getByRole('button', { name: 'Back to the world' }).click();

  // 3. Settings opens directly onto the polished Control Center
  await settingsBtn.click();
  const settingsHub = page.getByRole('dialog', { name: 'Settings, paused' });
  await expect(settingsHub).toContainText('General & Display');
  await expect(settingsHub).toContainText('Save & Session');
  await expect(settingsHub).toContainText('Display & Gameplay');
  await settingsHub.locator('.hub-rail [data-rail-section="ai"]:visible, .mobile-tabs [data-section="ai"]:visible').first().click();
  await expect(settingsHub).toContainText('Local AI & Art Setup');
  await settingsHub.getByRole('button', { name: 'Back to the world' }).click();
});
