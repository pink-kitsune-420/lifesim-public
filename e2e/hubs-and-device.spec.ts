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

  // 1. Me hub shows consolidated 5 sections (Profile, Health, Skills & Fitness, Bag & Wardrobe, Life)
  await meBtn.click();
  const meHub = page.getByRole('dialog', { name: 'Me, paused' });
  await expect(meHub).toContainText('Profile');
  await expect(meHub).toContainText('Health');
  await expect(meHub).toContainText('Skills & Fitness');
  await expect(meHub).toContainText('Bag & Wardrobe');
  await expect(meHub).toContainText('Life');

  // Flatten check: Me -> Profile has no duplicate .life-sub-tabs bar
  await expect(meHub.locator('.life-sub-tabs')).toHaveCount(0);

  // Switch inside Me to Bag & Wardrobe and confirm Budget Smartphone is carried
  const navBag = meHub.locator('.hub-rail [data-rail-section="bag"]:visible, .mobile-tabs [data-section="bag"]:visible').first();
  await navBag.click();
  await expect(meHub).toContainText('Budget Smartphone');
  await expect(meHub).toContainText('Device · Tier 1');

  // Switch inside Me to Life -> Journal & Memories owns both diary notes & memories directly
  const navLife = meHub.locator('.hub-rail [data-rail-section="life"]:visible, .mobile-tabs [data-section="life"]:visible').first();
  await navLife.click();
  await expect(meHub.locator('[data-life-tab="people"]')).toBeVisible();
  await expect(meHub.locator('[data-life-tab="journal"]')).toBeVisible();
  await expect(meHub.locator('[data-life-tab="money"]')).toBeVisible();
  await meHub.locator('[data-life-tab="journal"]').click();
  await meHub.getByPlaceholder(/Jot down a thought/).fill('Check out the harbour festival later.');
  await meHub.getByRole('button', { name: 'Save note' }).click();
  await expect(meHub).toContainText('Check out the harbour festival later.');

  // Life -> Finances is the canonical owner of Banking & Stock Exchange (interactive while smartphone is carried)
  await meHub.locator('[data-life-tab="money"]').click();
  await expect(meHub).toContainText('Total cash & deposits');
  await expect(meHub.getByRole('button', { name: 'Transfer', exact: true })).toBeVisible();
  await expect(meHub).toContainText('Stock Exchange Locked');
  await expect(meHub).toContainText('Midrange Smartphone');
  await expect(meHub).toContainText('Refurbished Laptop');
  await meHub.getByRole('button', { name: 'Back to the world' }).click();

  // PocketDevice owns comms (Messages, Calls, Social Feed), Camera & Browser + deep links (no duplicate Bank/Journal/Jobs)
  await phoneBtn.click();
  const deviceDlg = page.locator('dialog[data-pocket-device="smartphone"]');
  await expect(deviceDlg).toBeVisible();
  await expect(deviceDlg).toContainText('Budget Smartphone');
  await expect(deviceDlg.locator('[data-device-app="messages"]')).toBeVisible();
  await expect(deviceDlg.locator('[data-device-app="calls"]')).toBeVisible();
  await expect(deviceDlg.locator('[data-device-app="feed"]')).toBeVisible();
  await expect(deviceDlg.locator('[data-device-app="camera"]')).toBeVisible();
  await expect(deviceDlg.locator('[data-device-app="web"]')).toBeVisible();
  await expect(deviceDlg.locator('[data-device-app="bank"]')).toHaveCount(0);
  await expect(deviceDlg.locator('[data-device-app="notes"]')).toHaveCount(0);
  await expect(deviceDlg.locator('[data-device-app="jobs"]')).toHaveCount(0);
  await expect(deviceDlg.locator('[data-device-app="markets"]')).toHaveCount(0);

  // Deep link from Phone into Me -> Journal & Memories
  await deviceDlg.locator('[data-device-deeplink="journal"]').click();
  await expect(meHub).toBeVisible();
  await expect(meHub).toContainText('Check out the harbour festival later.');
  await meHub.getByRole('button', { name: 'Back to the world' }).click();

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
