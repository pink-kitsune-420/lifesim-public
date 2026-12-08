import { expect, openView, test } from './fixtures';

test('Currency switcher, multi-account Banking Hub, Stock Exchange trading, and In-Game Browser work end-to-end', async ({ page }) => {
  await page.goto('/');
  await page.locator('button.primary').first().click();
  await expect(page.locator('header.top')).toContainText('€640.00');

  // Switch currency to US Dollar ($) in Settings and verify immediate formatting across HUD.
  const pause = await openView(page, 'settings');
  await pause.getByLabel('Currency').selectOption('usd');

  // Open Phone Bank -> transfer custom amount to Brokerage, then switch to Stock Exchange and buy LNDX.
  const dev = await openView(page, 'bank');
  await expect(dev).toContainText('$640.00');
  await expect(dev).toContainText('High-Yield Savings');
  await dev.locator('.bank-hub').getByRole('combobox', { name: /^To\b/ }).selectOption('bank.brokerage');
  await dev.locator('.bank-hub').getByLabel('Amount', { exact: true }).fill('250');
  await dev.getByRole('button', { name: 'Transfer', exact: true }).click();
  await expect(dev).toContainText('Moved $250.00');

  // Upgrade to a Midrange Smartphone and open Markets app to buy LNDX.
  await page.evaluate(() => {
    const s = (globalThis as any).lifesim.session;
    s.mutate((g: any) => g.give(g.player.id, 'midrange-smartphone', 1));
  });
  await openView(page, 'markets');
  await expect(dev).toContainText('LNDX');
  await dev.getByRole('button', { name: /Buy LNDX/ }).click();
  await expect(dev).toContainText('Bought');

  // Open Browser tab -> verify News, Exchange, and Online Store delivery.
  await openView(page, 'web');
  await expect(dev).toContainText('Local Wire & Forecast');
  await dev.getByRole('button', { name: 'Local Direct Store' }).click();
  await expect(dev).toContainText('Sturdy Umbrella');
  const umbrellaCard = dev.locator('li.shop-card', { hasText: 'Sturdy Umbrella' });
  await umbrellaCard.getByRole('button', { name: /Order/ }).click();
  await expect(dev).toContainText('Delivered Sturdy Umbrella');
});
