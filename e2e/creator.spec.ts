import { expect, test } from './fixtures';

// T-702: a background, traits and looks on the title screen, and a first morning that reflects them.
test('the character creator: a bookkeeper with red hair', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('lifesim');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
  await page.reload();
  await page.getByRole('button', { name: 'Quick edit' }).click();
  await page.getByLabel('Name').fill('Robin');
  await page.getByLabel('Hair').selectOption('long-red');
  const traits = page.getByRole('group', { name: /Personality/ });
  await traits.getByRole('button', { name: 'Bookish' }).click();
  await expect(traits.getByRole('button', { name: 'Sporty' })).toBeDisabled();
  await expect(page.getByText(/Sporty: doesn't go with bookish/i)).toBeVisible();
  await traits.getByRole('button', { name: 'Ambitious' }).click();
  await expect(page.getByText('Two traits at most. Tap one to drop it.')).toBeVisible();
  await page
    .getByRole('radiogroup', { name: 'Background' })
    .getByRole('radio', { name: /Bookkeeper between jobs/ })
    .check();
  await page.screenshot({ path: `test-results/screens/creator-${test.info().project.name}.png`, fullPage: true });
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  await expect(page.getByText('€1100.00').first()).toBeVisible();
  await expect(page.getByText(/Your certificate is in the folder/)).toBeVisible();
});
