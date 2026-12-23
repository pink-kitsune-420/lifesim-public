import { closeView, expect, test } from './fixtures';

test('Cook opens Kitchen with skill-based Fridge Ideas, Hearth & Pan (recipes.local) adds to Grocery List, and Market + Hands-on Counter/Sink work end-to-end', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();

  // 1. Go to Your flat (Riverside) and click "Cook a meal" directly -> opens Kitchen & auto-unpacks starter fridge!
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  const goHome = page.locator('[role="dialog"]').last();
  await goHome.getByRole('button', { name: /Riverside\s+From/ }).click();
  await goHome.locator('button.opt', { hasText: 'Your flat' }).first().click();
  await page.waitForTimeout(250);

  // Step into Kitchen so spatial Dock & Spot Action Bar focus on Kitchen actions
  await page.getByRole('navigation', { name: 'Interior rooms' }).getByRole('button', { name: 'Kitchen' }).click();
  await page.waitForTimeout(150);

  await page
    .getByRole('button', { name: /Cook a meal/ })
    .first()
    .click();
  const kitchen = page.locator('[role="dialog"]').last();
  await expect(kitchen).toContainText('Ideas From Your Fridge');
  await expect(kitchen).toContainText('Warm Honey & Berry Oats');
  await expect(kitchen).toContainText('Free-Range Eggs');

  // 2. Click "Recipes online…" -> jumps straight to Hearth & Pan (recipes.local) in Phone Browser!
  await kitchen.getByRole('button', { name: /Recipes online/ }).click();
  const browserDlg = page.locator('dialog.device-backdrop');
  await expect(browserDlg).toContainText('Hearth & Pan');
  await browserDlg.getByRole('button', { name: /All recipes/ }).click();
  await browserDlg
    .getByRole('button', { name: /Save to Recipe Book/ })
    .first()
    .click();
  await browserDlg
    .getByRole('button', { name: /\+ Add \d+ missing to Grocery List/ })
    .first()
    .click();
  await closeView(page);

  // 3. Visit Corner Market -> see Your Grocery List right at top, add to cart & buy Italian Pasta Night too!
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await page.locator('[role="dialog"]').last().locator('button.opt', { hasText: 'Corner Market' }).first().click();
  await page.waitForTimeout(250);

  const railShop = page.getByRole('button', { name: /Browse shop/ }).first();
  if (await railShop.isVisible()) {
    await railShop.click();
  } else {
    await page.getByRole('button', { name: 'All actions…' }).click();
    const actPop = page.locator('[role="dialog"]').last();
    await actPop.getByRole('button', { name: /Browse shop/ }).click();
  }

  const shop = page.locator('[role="dialog"]').last();
  await expect(shop).toContainText('Your Grocery List');
  await shop.getByRole('button', { name: /Add List to Cart/ }).click();
  await shop.getByRole('button', { name: /Checkout ·/ }).click();
  await expect(shop).not.toContainText('Your Grocery List');
  await shop.getByRole('button', { name: 'Close' }).click();

  // 4. Return to Your flat -> open Kitchen & play optional Hands-on 2D SVG Kitchen Counter + Sink!
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await page.locator('[role="dialog"]').last().locator('button.opt', { hasText: 'Your flat' }).first().click();
  await page.waitForTimeout(250);
  await page.getByRole('navigation', { name: 'Interior rooms' }).getByRole('button', { name: 'Kitchen' }).click();
  await page.waitForTimeout(150);

  const cookBtn = page.getByRole('button', { name: /Cook |Open Kitchen/ }).first();
  if (await cookBtn.isVisible()) {
    await cookBtn.click();
  } else {
    await page.getByRole('button', { name: 'All actions…' }).click();
    await page
      .locator('[role="dialog"]')
      .last()
      .getByRole('button', { name: /Open Kitchen/ })
      .click();
  }
  const kitchen2 = page.locator('[role="dialog"]').last();
  await kitchen2
    .locator('article', { hasText: 'Fried Eggs' })
    .getByRole('button', { name: /Hands-on/i })
    .first()
    .click();
  const stage = page.getByRole('dialog', { name: 'Interactive activity stage' });
  await expect(stage).toContainText('1. Butcher Block — Slice & Prep');
  await stage.getByRole('button', { name: /Slice next ingredient/ }).click();
  await expect(stage).toContainText('2. Cast-Iron Skillet — Heat & Toss');
  await stage.getByRole('button', { name: /Toss & Stir Pan/ }).click();
  await expect(stage.getByRole('button', { name: /Keep it plain/ })).toBeVisible({ timeout: 10000 });
  await stage.getByRole('button', { name: /Keep it plain/ }).click();

  // Inline dirty sink strip appears in Kitchen -> scrub / quick wash clean!
  await expect(kitchen2).toContainText(/dirty dish/);
  await page.evaluate(() => (window as any).lifesim.session.setMinigameActivityOverride('chores.dishwash', { mode: 'interactive' }));
  await kitchen2.getByRole('button', { name: 'Scrub hands-on' }).click();
  const sinkStage = page.getByRole('dialog', { name: 'Interactive activity stage' });
  await expect(sinkStage).toContainText('Washing 1 Dish');
  await sinkStage.getByRole('button', { name: /Quick wash|Load Dishwasher/i }).click();
  await expect(kitchen2).not.toContainText('in the sink');
});
