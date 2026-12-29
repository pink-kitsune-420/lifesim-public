import { expect, openView, test } from './fixtures';

test('AI & Art Setup Wizard, visual websites with hero banners/thumbnails, and Pictures & Assets generator work end-to-end', async ({ page }) => {
  await page.goto('/');

  // 1. Open AI & Art Setup Wizard from Title screen and walk through steps including MIT/Apache-2.0 model filter.
  await page.getByRole('button', { name: 'AI & Art Setup' }).click();
  const wizard = page.getByRole('dialog', { name: /AI & Art Setup Wizard/ });
  await expect(wizard).toBeVisible();
  await wizard.getByRole('button', { name: '3. Image Models' }).click();
  await expect(wizard).toContainText('Recommended MIT / Apache-2.0 Safe Models');
  await expect(wizard).toContainText('FLUX.1-schnell');
  await expect(wizard).toContainText('GGUF');
  // No filter for a size that nothing is suggested for.
  await expect(wizard.getByRole('button', { name: '4–6 GB' })).toHaveCount(0);
  await wizard.getByRole('button', { name: '10–16 GB+' }).click();
  await expect(wizard).toContainText('FLUX.2 [klein] 4B');
  await expect(wizard).not.toContainText('GGUF');
  await wizard.getByRole('button', { name: '4. Apply' }).click();
  await wizard.getByRole('button', { name: 'Save & Apply Settings' }).click();
  await expect(wizard).toHaveCount(0);

  // 2. Start a life -> inspect visual BrowserHub (masthead, local venue photo-hero, illustrated shop cards).
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  const browserDlg = await openView(page, 'web');
  await expect(browserDlg).toContainText('The Linden City Wire');
  await expect(browserDlg.locator('.hero-img')).toBeVisible();

  // Open seeded local venue site (Bean & Bloom) -> hero banner + venue metadata strip.
  await browserDlg.getByRole('button', { name: 'Bean & Bloom', exact: true }).click();
  await expect(browserDlg.locator('.hero-img')).toBeVisible();
  await expect(browserDlg).toContainText('Old Town');

  // Open shop.local -> illustrated item thumbnails render cleanly.
  await browserDlg.getByRole('button', { name: 'Local Direct Store' }).click();
  await expect(browserDlg.locator('.shop-card .item-thumb').first()).toBeVisible();

  // 3. Open Settings -> Pictures & Assets generator -> browse Items & Gear and Web Banners.
  const pause = await openView(page, 'pictures');
  await pause.getByRole('tab', { name: 'Items & Life' }).click();
  await pause.getByRole('tab', { name: /Items & Gear/ }).click();
  await expect(pause.locator('.grid .tile img').first()).toBeVisible();

  await pause.getByRole('tab', { name: /Web Banners/ }).click();
  await expect(pause.locator('.grid .tile img').first()).toBeVisible();

  // Click an item/banner tile -> review card shows custom upload & Setup Wizard trigger.
  await pause.locator('.grid .tile').first().click();
  await expect(pause.getByText('Upload custom image…')).toBeVisible();
  await pause.getByRole('button', { name: 'Back to all assets' }).click();
});
