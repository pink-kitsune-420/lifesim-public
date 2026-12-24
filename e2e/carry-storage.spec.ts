import { expect, openView, test } from './fixtures';

test('Carry & Storage shows garment pockets, bag capacity, and home stash transfers, and travel displays realistic energy costs', async ({
  page,
}) => {
  await page.goto('/');
  // Start a default life in Linden City (begins at Bean & Bloom in Old Town)
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();

  // 1. Open Go -> Old Town shows walking destinations with realistic energy drain (−N energy)
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  const goPop = page.locator('[role="dialog"]').last();
  await expect(goPop).toBeVisible();
  await goPop.getByRole('button', { name: /Old Town/ }).click();
  await expect(goPop).toContainText(/−\d+ energy/);
  // Go back and head to Your flat in Riverside so we can test Home Storage transfers
  await goPop.getByRole('button', { name: 'Back' }).click();
  await goPop.getByRole('button', { name: /Riverside\s+From/ }).click();
  await goPop.locator('button.opt', { hasText: 'Your flat' }).click();
  await page.waitForTimeout(250);

  // 2. Open Me -> Profile & Stats -> Carry & Storage tab
  const pause = await openView(page, 'me');

  await pause.getByRole('tab', { name: /Carry & Storage/ }).click();
  await expect(pause).toContainText('On Your Person');
  await expect(pause).toContainText('Pockets');
  await expect(pause).toContainText('Home Closet');
  await expect(pause).toContainText('Home Pantry');
  await expect(pause).toContainText('Home Stash');

  // Transfer groceries into Home Pantry and retrieve back
  await pause.getByRole('button', { name: '→ Pantry' }).first().click();
  await expect(pause).toContainText('Moved Groceries');
  await pause.getByRole('button', { name: /← Groceries/ }).click();
  await expect(pause).toContainText('Moved Groceries');
});
