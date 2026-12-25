import { expect, openView, test, openMods, pauseScreen } from './fixtures';

test('World Architect generates packs, Browser is diegetic with world-rule 404s, and Debug & Cheats gates World Forge & manual builder', async ({
  page,
}) => {
  await page.goto('/');
  // 1. Open World & Content Studio -> generate a standalone World Pack with World Architect.
  await openMods(page);
  await page.getByRole('button', { name: /Open World & Content Studio/ }).click();
  const studio = page.getByRole('dialog', { name: /World & Content Studio/ });
  await expect(studio).toBeVisible();
  await studio.getByLabel('World concept prompt').fill('Rainy cyberpunk port with credits');
  await studio.getByRole('button', { name: /Generate game pack/ }).click();
  await expect(studio).toContainText(/cyberpunk|Architected|Drafted/i, { timeout: 15000 });
  await expect(studio.getByRole('button', { name: 'Install pack into LifeSim' })).toBeEnabled();
  await studio.getByRole('button', { name: 'Close' }).click();

  // 2. Start a normal (non-Sandbox) game -> open Browser & verify clean diegetic web.
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  const browserDlg = await openView(page, 'web');
  // Normal gameplay hides raw dev/generation chrome completely.
  await expect(browserDlg.getByRole('button', { name: '+ Generate site' })).toHaveCount(0);
  await expect(browserDlg.getByRole('button', { name: /Expand this world/ })).toHaveCount(0);
  await expect(browserDlg).toContainText('Today in Linden City');

  // Out-of-setting search returns a realistic diegetic 404 Not Found.
  await browserDlg.getByLabel('Address or web search').fill('dragon magic spells');
  await browserDlg.getByRole('button', { name: 'Go', exact: true }).click();
  await expect(browserDlg).toContainText('404 — Page Not Found');
  await expect(browserDlg).toContainText('Suggested local pages');

  // Grounded local domain resolves organically within Linden City rules.
  await browserDlg.getByLabel('Address or web search').fill('oldtown-coffee.linden');
  await browserDlg.getByRole('button', { name: 'Go', exact: true }).click();
  await expect(browserDlg).toContainText('oldtown-coffee.linden', { timeout: 15000 });

  // 3. Open Settings -> AI & Mods for Ollama presets; Debug & Cheats / World Forge are hidden by default.
  const aiHub = await openView(page, 'ai');
  await page.locator('details.mods-fold > summary').click();
  await expect(aiHub).toContainText('Quick provider presets');
  await aiHub.getByRole('button', { name: /Ollama/ }).click();
  await expect(aiHub).toContainText('Local Ollama server');
  await expect(aiHub.getByRole('heading', { name: 'Debug & Cheats' })).toHaveCount(0);
  await expect(aiHub.getByLabel('Describe what to add')).toHaveCount(0);

  // Enable Debug & Cheats tools inside Debug & Info -> unlocks Quick Cheats, World Forge & Manual Website Builder.
  const pause = await openView(page, 'debug');
  await pause.getByLabel('Enable Debug & Cheats tools').check();
  await expect(pause.getByRole('heading', { name: 'Debug & Cheats' })).toBeVisible();
  await pause.getByRole('button', { name: /Restore all needs/ }).click();
  await expect(pause).toContainText('Restored all needs to 100%');

  // Spawn a live location in the World & Content Studio, which Debug & Cheats leads to.
  await pause.getByRole('button', { name: /Open World & Content Studio/ }).click();
  const forge = pauseScreen(page).getByRole('region', { name: 'World Forge', exact: true });
  await forge.getByLabel('Describe what to add').fill('Basement Jazz Bar');
  await forge.getByRole('button', { name: /^Draft/ }).click();
  await expect(forge).toContainText('Preview & edit before spawning', { timeout: 15000 });
  await forge.getByRole('button', { name: 'Spawn into World' }).click();
  await expect(forge).toContainText(/Spawned/i);

  // Manual Website Builder bypasses rules for dev testing.
  const debug = await openView(page, 'debug');
  await debug.getByLabel('Manual website domain or topic').fill('secret-club.local');
  await debug.getByRole('button', { name: /Draft site/ }).click();
  await expect(debug.getByRole('button', { name: /Publish & Bookmark/ })).toBeVisible({ timeout: 15000 });
  await debug.getByRole('button', { name: /Publish & Bookmark/ }).click();
  await expect(debug).toContainText('Published secret-club.local');
});

test('a world made in World Architect can be started', async ({ page }) => {
  await page.goto('/');
  await openMods(page);
  await page.getByRole('button', { name: /Open World & Content Studio/ }).click();
  const studio = page.getByRole('dialog', { name: /World & Content Studio/ });
  await studio.getByLabel('World concept prompt').fill('Rainy cyberpunk port with credits');
  await studio.getByRole('button', { name: /Generate game pack/ }).click();
  await studio.getByRole('button', { name: 'Install pack into LifeSim' }).click();
  await expect(studio).toContainText(/Installed/);
  await studio.getByRole('button', { name: 'Close' }).click();
  // Packs come back out of storage on the next visit, and the world just made is the one picked.
  await page.reload();
  const card = page.locator('label.world-card', { hasText: /cyberpunk/i });
  await expect(card.locator('input')).toBeChecked();
  await expect(page.locator('label.world-card input:checked')).toHaveCount(1);
  await page.getByTestId('title-play-now').click();
  await expect(page.locator('button.act').first()).toBeVisible();
  const places = await page.evaluate(() => {
    const { session } = (window as unknown as { lifesim: { session: { game: { world: { places: Record<string, unknown> } } } } }).lifesim;
    return Object.keys(session.game.world.places);
  });
  // Its own streets, and none of Linden City's.
  expect(places.length).toBeGreaterThan(4);
  expect(places.every((id) => id.startsWith('rainy-cyberpunk'))).toBe(true);
});
