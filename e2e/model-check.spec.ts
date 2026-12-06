import type { Page } from '@playwright/test';
import { closeView, expect, openView, test, watchErrors } from './fixtures';

// T-1703: Settings › Check the model: which model answers, how fast two short replies come, whether that is quick
// enough to talk with; and why not, with the server down.
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/screens/${name}-${test.info().project.name}.png`, animations: 'disabled' });

test('the model check in Settings: quick, slow, and the server down (T-1703)', async ({ page, fake }) => {
  test.skip(!!process.env.LIVE_AI, 'fake-model test');
  test.setTimeout(60_000);
  const errors = watchErrors(page, [/127\.0\.0\.1:8080/, /ERR_CONNECTION_REFUSED/]);
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: 'Start a new life' }).click();
  let view = await openView(page, 'settings');
  const check = view.getByRole('button', { name: 'Check the model' });
  const status = view.getByRole('status').filter({ hasText: /answered|reach|turned off/ });
  await check.scrollIntoViewIfNeeded();
  await check.click();
  await expect(status).toContainText(/^fake-9b answered in \d+\.\d s and \d+\.\d s\. Quick enough to talk with\./);
  await expect(view.getByText(/^Each reply: /)).toBeVisible();
  await expect(view.getByText(/^Lately in play: about \d+\.\d s a reply \(last \d\)\./)).toBeVisible();
  await shot(page, 'm17-model-check');
  // A slow one: told so in words.
  fake.delay = 3_300;
  await check.click();
  await expect(view.getByRole('button', { name: 'Checking…' })).toBeDisabled();
  await expect(status).toContainText('Too slow to talk with', { timeout: 15_000 });
  // The server down: why.
  fake.delay = 0;
  fake.down = true;
  await closeView(page);
  view = await openView(page, 'settings');
  await view.getByRole('button', { name: 'Check the model' }).click();
  await expect(view.getByRole('status').filter({ hasText: /reach/ })).toContainText("Can't reach the AI server");
  await shot(page, 'm17-model-check-down');
  expect(errors).toEqual([]);
});
