import { readFile } from 'node:fs/promises';
import { test, expect, openMods, startLife } from './fixtures';

test('a chibi stays editable after applying and can be shared or removed', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await page.locator('[data-hub-btn="settings"]').click();
  const open = page.getByRole('button', { name: '2D chibi designer', exact: true });
  await open.click();
  const editor = page.getByRole('dialog', { name: '2D chibi designer' });
  const button = (name: string) => editor.getByRole('button', { name, exact: true });
  const compact = editor.getByRole('slider', { name: 'Compactness' });
  await button('B · Compact').click();
  await expect(compact).toHaveValue('100');
  await button('Apply to character').click();
  await expect(editor.getByText('In use · B · Compact')).toBeVisible();
  await button('Done').click();
  await open.click();
  await compact.fill('45');
  await editor.getByLabel('Design name').fill('Fern');
  const exporting = page.waitForEvent('download');
  await button('Export mod pack').click();
  const pack = await exporting;
  const download = page.waitForEvent('download');
  await button('Export JSON').click();
  const file = await download;
  await button('A · Rounded').click();
  await expect(compact).toHaveValue('0');
  await editor.getByLabel('Import chibi design').setInputFiles(await file.path());
  await expect(compact).toHaveValue('45');
  await expect(editor.getByText('In use · B · Compact')).toBeVisible();
  await button('Apply to character').click();
  await button('Done').click();
  await open.click();
  await expect(editor.getByText('In use · Fern')).toBeVisible();
  await expect(compact).toHaveValue('45');
  await button('Restore usual look').click();
  await expect(editor.getByText('In use · Usual appearance')).toBeVisible();

  // A second player can install the exported file without knowing anything about its creator's save.
  await page.goto('/');
  await openMods(page);
  await page
    .getByLabel('Mod pack file')
    .setInputFiles({ name: 'fern.json', mimeType: 'application/json', buffer: await readFile(await pack.path()) });
  await expect(page.getByRole('status')).toContainText('Imported fern.json');
  await startLife(page);
  await page.locator('[data-hub-btn="settings"]').click();
  await open.click();
  await expect(editor.getByText('In use · Usual appearance')).toBeVisible();
  await button('Fern').click();
  await expect(compact).toHaveValue('45');
});
