import { expect, test, watchErrors } from './fixtures';

test('the wiki opens from the title, finds things, and sticks to one world', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Read the wiki' }).click();
  await expect(page.getByRole('heading', { name: 'Look it up' })).toBeVisible();

  const search = page.getByRole('combobox', { name: 'Search the wiki' });
  await search.fill('unsalted');
  await page.getByRole('option', { name: /Unsalted Butter/ }).click();
  const butter = page.locator('[id="ing.butter"]');
  await expect(butter).toBeInViewport();
  await expect.poll(() => butter.locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await butter.getByText('18 in all').click();
  await expect(butter.getByRole('link', { name: 'The Starlit Stag' })).toBeVisible();

  await page.getByLabel('World').selectOption('Linden City');
  await expect(butter.getByRole('link', { name: 'Corner Market' })).toBeVisible();
  await expect(butter.getByRole('link', { name: 'The Starlit Stag' })).toBeHidden();

  // The choice is kept, but a link still shows what it points at.
  await page.goto('/wiki/jobs.html');
  await expect(page.getByRole('heading', { name: 'Barista' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Copyist' })).toBeHidden();
  await page.goto('/wiki/worlds.html#aldermere');
  await expect(page.locator('#aldermere')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('the wiki keeps spoilers covered until asked', async ({ page }) => {
  await page.goto('/wiki/items.html');
  const covered = page.getByText('Easily taken for').first();
  await expect(covered).toBeHidden();
  await page.getByLabel('Show spoilers').check();
  await expect(covered).toBeVisible();
  await page.reload();
  await expect(covered).toBeVisible();
});
