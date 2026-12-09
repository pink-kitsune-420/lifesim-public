import { expect, openView, test, watchErrors } from './fixtures';

// T-201: the Game tab shows whether the AI server answers; a dead endpoint gets a clear message.
test('AI status: connected, then a dead endpoint explains itself', async ({ page }) => {
  const errors = watchErrors(page, [/ERR_CONNECTION_REFUSED|ERR_FAILED/]);
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await openView(page, 'ai');
  await page.locator('details.mods-fold > summary').click();
  const panel = page.locator('[data-panel="ai.status"]');
  await expect(panel).toContainText('Connected to fake-9b.');

  await page.getByLabel('Server address').fill('http://127.0.0.1:9/v1');
  await page.getByLabel('Server address').press('Enter');
  await page.getByLabel('Server address').blur();
  await expect(panel).toContainText("Can't reach the AI server at http://127.0.0.1:9/v1");
  await expect(panel).toContainText('written lines');
  await page.screenshot({ path: `test-results/screens/08-ai-down-${test.info().project.name}.png`, fullPage: true });

  await page.getByLabel('Server address').fill('not a url');
  await page.getByLabel('Server address').blur();
  await expect(page.getByText('Server address is not a valid URL.')).toBeVisible();
  expect(errors).toEqual([]);
});
