import { expect, test } from './fixtures';
import metadata from '../package.json' with { type: 'json' };

test('first launch identifies the release and leads into a café game', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('LifeSim');
  await expect(page.getByText('LifeSim · ' + metadata.version, { exact: true })).toBeVisible();
  const caféStart = page.getByRole('button', { name: 'Start at Bean & Bloom' });
  await expect(caféStart).toBeInViewport({ ratio: 1 });
  await caféStart.click();
  await expect(page.getByRole('button', { name: /^Inspect .*barista/i })).toBeVisible();
});
