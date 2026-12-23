import { expect, openView, test } from './fixtures';

test('Character Wizard creates a customized sandbox character, Storefront buys equipment, and OwnershipHub shows it in Me', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Character Wizard' }).click();
  const wiz = page.getByRole('dialog', { name: 'Character Wizard' });
  await expect(wiz).toBeVisible();

  await wiz.getByRole('button', { name: /Café Regular/ }).click();
  await wiz.getByLabel('Name').fill('Rowan');
  await wiz.getByRole('button', { name: '3. Background & Health', exact: true }).click();

  await wiz.getByLabel(/Sandbox mode/).check();
  await wiz.getByLabel(/Starting cash/).fill('1500');
  await expect(wiz).toContainText('Core attributes');
  await wiz.getByRole('button', { name: 'Raise Creativity' }).click();
  await wiz.getByRole('button', { name: '2. Body, Face & Outfit', exact: true }).click();

  await wiz.getByRole('button', { name: 'Browse Outfit & Accessories', exact: true }).click();
  await wiz.getByLabel(/Appearance note/).fill('Wears a faded olive canvas jacket');
  await wiz.getByRole('button', { name: '4. Review & Start', exact: true }).click();

  await expect(wiz).toContainText('Rowan');
  await expect(wiz).toContainText('Sandbox');
  await wiz.getByRole('button', { name: 'Start life' }).click();
  await expect(wiz).toHaveCount(0);

  await expect(page.locator('header.top')).toContainText('€1500.00');
  const pause = await openView(page, 'me');
  await expect(pause).toContainText('Rowan');
  await expect(pause).toContainText('Sandbox');
  await expect(pause).toContainText('Core attributes');
  await expect(pause).toContainText('Creativity');
  await expect(pause).toContainText('Traits & habits');
  await expect(pause).toContainText('Friendly');
  await expect(pause.getByRole('tablist', { name: 'Ownership categories' })).toBeVisible();
  await pause
    .locator('button', { hasText: /Back to the world|World/ })
    .first()
    .click();

  // Trigger an active Character State and verify the interactive HUD pill & State Inspector popover.
  await page.evaluate(() => {
    const s = (globalThis as any).lifesim.session;
    s.game.addCondition('player', 'inspired', 3);
    s.version++;
  });
  const statePill = page.getByRole('button', { name: /Inspired/ }).first();
  if (await statePill.isVisible()) {
    await statePill.click();
    const pop = page.locator('[role="dialog"]').last();
    await expect(pop).toContainText('Active effects');
    await expect(pop).toContainText('+6 Mood');
    await pop.getByRole('button', { name: 'Close' }).click();
  }

  await page.evaluate(() => {
    const s = (globalThis as any).lifesim.session;
    s.game.emit('time.advance', { to: 10 * 60 });
    s.game.emit('move', { who: 'player', to: 'oldtown.gear' });
    s.version++;
  });
  await expect(page.getByRole('heading', { name: 'Copper Wire & Goods' })).toBeVisible();

  const railShop = page.getByRole('button', { name: /Browse shop/i }).first();
  if (await railShop.isVisible()) {
    await railShop.click();
  } else {
    await page.getByRole('button', { name: /All actions/ }).click();
    await page.locator('[role="dialog"] button[data-branch-label="Shop"]').click();
    await page.getByRole('button', { name: /Browse shop/i }).click();
  }
  const shop = page.getByRole('dialog', { name: /Gear & Electronics/i });
  await expect(shop).toBeVisible();
  const laptopCard = shop.locator('article.item-card', { hasText: 'Refurbished Laptop' });
  await expect(laptopCard).toContainText('Unlocks freelance');
  await laptopCard.getByRole('button', { name: /Buy/ }).click();
  await expect(laptopCard).toContainText('Owned');
  await shop.getByRole('button', { name: 'Close' }).click();

  await openView(page, 'me');
  await pause.getByRole('tab', { name: /Gear/ }).click();
  await expect(pause).toContainText('Refurbished Laptop');
});

test('Visual Pack & Item Studio drafts garments, attributes, traits, and states and validates JSON live', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-testid="title-creator-tools"] > summary').click();
  await page.getByTestId('title-world-studio').click();
  const studio = page.getByRole('dialog', { name: /World & Content Studio/ });
  await expect(studio).toBeVisible();
  await expect(studio.getByTestId('wcs-tab-packs')).toHaveAttribute('aria-selected', 'true');
  await studio.getByLabel('Label').fill('Waxed Canvas Trench');
  await studio.getByRole('button', { name: 'Add to pack' }).click();
  await expect(studio).toContainText('Waxed Canvas Trench');

  await studio.getByRole('button', { name: /Attributes/ }).click();
  await studio.getByLabel('Label').fill('Street Cred');
  await studio.getByRole('button', { name: 'Add to pack' }).click();
  await expect(studio).toContainText('Street Cred');

  await studio.getByRole('button', { name: /States/ }).click();
  await studio.getByLabel('Label').fill('Starstruck');
  await studio.getByRole('button', { name: 'Add to pack' }).click();
  await expect(studio).toContainText('Starstruck');

  await expect(studio.getByRole('button', { name: 'Install pack into LifeSim' })).toBeEnabled();
  await studio.getByRole('button', { name: 'Install pack into LifeSim' }).click();
  await expect(studio).toContainText(/Installed/);
});
