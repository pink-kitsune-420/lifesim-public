import { doOption, expect, openAct, openView, test } from './fixtures';

test('title utilities and settings destinations work without hunting through long forms', async ({ page }) => {
  await page.goto('/');
  const tools = page.getByRole('group', { name: 'Saves and setup' });
  await expect(tools.getByRole('button', { name: 'Load a save file' })).toBeInViewport({ ratio: 1 });
  await page.getByTestId('title-creator-tools').locator('> summary').click();
  const creator = page.getByTestId('title-creator-tools');
  await creator.getByRole('button', { name: /^Mods/ }).click();
  await expect(page.getByLabel('Mod pack file')).toBeAttached();
  await creator.getByRole('button', { name: 'Hide mods' }).click();
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  await openView(page, 'settings');
  const pause = await openView(page, 'ai');
  await expect(pause.getByRole('heading', { name: 'Local AI & Art Setup', exact: true })).toBeVisible();
  await expect(pause.getByRole('button', { name: 'Check the model' })).toBeInViewport();
});

test('browse every search result and restore focus when returning to the board', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start at Bean & Bloom' }).click();
  const menu = await openAct(page);
  const search = menu.getByRole('searchbox');
  await search.fill('travel');
  const more = menu.getByRole('button', { name: /Show more results/ });
  await expect(more).toBeVisible();
  const rows = menu.locator('.rows li');
  const before = await rows.count();
  await more.click();
  expect(await rows.count()).toBeGreaterThan(before);
  await menu.getByRole('button', { name: 'Clear search' }).click();
  await expect(search).toBeFocused();
  await expect(menu.getByRole('button', { name: 'Games', exact: true })).toBeVisible();
  await menu.getByRole('button', { name: 'Close', exact: true }).click();
  await doOption(page, /Practice checkers solo/);
  const dialog = page.locator('.dialog');
  const seats = dialog.getByRole('button', { name: 'Invite guest…' });
  await seats.click();
  await dialog.getByRole('button', { name: 'Back to board' }).click();
  await expect(seats).toBeFocused();
  await expect(dialog.getByLabel('Private relay address')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Show a hint' }).click();
  await expect(dialog.getByText(/^Try [a-h][1-8] to/)).toBeVisible();
  await expect(dialog.getByRole('group', { name: 'Game board' }).locator('.suggested:focus')).toHaveCount(1);
});

test('the actions menu offers help for the most pressing need in this life', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await page.evaluate(() => {
    const session = (window as any).lifesim.session;
    session.game.setStats('player', { 'need.energy': 1 });
    session.version++;
  });
  const menu = await openAct(page);
  await menu.getByRole('button', { name: 'Help with energy' }).click();
  await expect(menu.getByRole('searchbox')).toBeFocused();
  await expect(
    menu
      .locator('button.opt:enabled')
      .filter({ hasText: /sleep|nap/i })
      .first(),
  ).toBeVisible();
});
