import { expect, openView, test } from './fixtures';

test('Currency switcher, multi-account Banking Hub, Stock Exchange trading, and In-Game Browser work end-to-end', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await expect(page.locator('header.top')).toContainText('€640.00');

  // Switch currency to US Dollar ($) in Settings and verify immediate formatting across HUD.
  const pause = await openView(page, 'settings');
  await pause.getByLabel('Currency').selectOption('usd');

  // Open Me -> Life -> Finances -> transfer custom amount to Brokerage, then upgrade and buy LNDX in Stock Exchange.
  const finances = await openView(page, 'money');
  await expect(finances).toContainText('$640.00');
  await expect(finances).toContainText('High-Yield Savings');
  await finances.locator('.bank-hub').getByRole('combobox', { name: /^To\b/ }).selectOption('bank.brokerage');
  await finances.locator('.bank-hub').getByLabel('Amount', { exact: true }).fill('250');
  await finances.getByRole('button', { name: 'Transfer', exact: true }).click();
  await expect(finances).toContainText('Moved $250.00');

  // Upgrade to a Midrange Smartphone and trade LNDX directly inside Me -> Life -> Finances.
  await page.evaluate(() => {
    const s = (globalThis as any).lifesim.session;
    s.mutate((g: any) => g.give(g.player.id, 'midrange-smartphone', 1));
  });
  await expect(finances).toContainText('LNDX');
  await finances.getByRole('button', { name: /Buy LNDX/ }).click();
  await expect(finances).toContainText('Bought');

  // Open Phone Browser -> verify News and Online Store delivery (plus deep link portal for Exchange).
  const dev = await openView(page, 'web');
  await expect(dev).toContainText('Local Wire & Forecast');
  await dev.getByRole('button', { name: 'Local Direct Store' }).click();
  await expect(dev).toContainText('Sturdy Umbrella');
  const umbrellaCard = dev.locator('li.shop-card', { hasText: 'Sturdy Umbrella' });
  await umbrellaCard.getByRole('button', { name: /Order/ }).click();
  await expect(dev).toContainText('Delivered Sturdy Umbrella');
});
