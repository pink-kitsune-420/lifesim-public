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

test('a regular 2D design stays editable, survives a chibi override, and can be shared or removed', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('title-play-now').click();
  await page.locator('[data-hub-btn="settings"]').click();
  const openRegular = page.getByRole('button', { name: 'Regular character designer', exact: true });
  const openChibi = page.getByRole('button', { name: '2D chibi designer', exact: true });
  await openRegular.click();
  const editor = page.getByRole('dialog', { name: 'Regular character designer' });
  const button = (name: string) => editor.getByRole('button', { name, exact: true });

  await editor.getByLabel('Body preset').selectOption('anime');
  await editor.getByLabel('Waist', { exact: true }).fill('108');
  await editor.getByLabel('Hips', { exact: true }).fill('110');
  await editor.getByLabel('Design name').fill('Iris');
  await button('Limbs').click();
  await editor.getByLabel('Leg length', { exact: true }).fill('104');
  await button('Face').click();
  await editor.getByLabel('Face preset').selectOption('soft');
  await editor.getByLabel('Eye tilt', { exact: true }).fill('15');
  await button('Details').click();
  await editor.getByRole('combobox', { name: 'Hairstyle' }).selectOption('bob');
  await editor.getByRole('combobox', { name: 'Glasses' }).selectOption('none');
  await button('Body').click();

  const exporting = page.waitForEvent('download');
  await button('Export mod pack').click();
  const pack = await exporting;
  const downloading = page.waitForEvent('download');
  await button('Export JSON').click();
  const file = await downloading;

  await button('Apply to character').click();
  await expect(editor.getByText('In use · Iris')).toBeVisible();
  await button('Done').click();

  // Applying and removing a chibi preserves the underlying regular design.
  await openChibi.click();
  const chibiEditor = page.getByRole('dialog', { name: '2D chibi designer' });
  await chibiEditor.getByRole('button', { name: 'B · Compact', exact: true }).click();
  await chibiEditor.getByRole('button', { name: 'Apply to character', exact: true }).click();
  await expect(chibiEditor.getByText('In use · B · Compact')).toBeVisible();
  await chibiEditor.getByRole('button', { name: 'Restore usual look', exact: true }).click();
  await expect(chibiEditor.getByText('In use · Iris')).toBeVisible();
  await chibiEditor.getByRole('button', { name: 'Done', exact: true }).click();

  await openRegular.click();
  await expect(editor.getByText('In use · Iris')).toBeVisible();
  await editor.getByLabel('Waist', { exact: true }).fill('90');
  await editor.getByLabel('Import character design').setInputFiles(await file.path());
  await expect(editor.getByText('Imported for preview.', { exact: false })).toBeVisible();
  await expect(editor.getByLabel('Waist', { exact: true })).toHaveValue('108');
  await button('Restore usual look').click();
  await expect(editor.getByText('In use · Usual appearance')).toBeVisible();

  await page.goto('/');
  await openMods(page);
  await page
    .getByLabel('Mod pack file')
    .setInputFiles({ name: 'iris.json', mimeType: 'application/json', buffer: await readFile(await pack.path()) });
  await expect(page.getByRole('status')).toContainText('Imported iris.json');
  await startLife(page);
  await page.locator('[data-hub-btn="settings"]').click();
  await openRegular.click();
  await expect(editor.getByText('In use · Usual appearance')).toBeVisible();
  await button('Iris').click();
  await expect(editor.getByLabel('Waist', { exact: true })).toHaveValue('108');
});
