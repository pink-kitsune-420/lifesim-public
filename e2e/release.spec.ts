import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from './fixtures';
import metadata from '../package.json' with { type: 'json' };

test('first launch identifies the release and leads into a café game', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('LifeSim');
  await expect(page.getByText('LifeSim · v' + metadata.version, { exact: true })).toBeVisible();
  const caféStart = page.getByRole('button', { name: 'Start at Bean & Bloom' });
  await expect(caféStart).toBeInViewport({ ratio: 1 });
  await caféStart.click();
  await expect(page.getByRole('button', { name: /^Inspect (?!or talk).*barista/i })).toBeVisible();
});

test('standalone lifesim.html boots cleanly, runs studio + save round-trip, with 0 overflow and 0 errors', async ({ page }) => {
  const standaloneHtml = path.resolve('apps/web/dist/lifesim.html');
  test.skip(!fs.existsSync(standaloneHtml), 'Run npm run build:html first to test standalone HTML.');

  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
  });

  await page.goto(pathToFileURL(standaloneHtml).href, { waitUntil: 'networkidle' });
  await expect(page.getByText('LifeSim · v' + metadata.version, { exact: true })).toBeVisible();
  await expect(page.locator('.file-save-tip')).toBeVisible();

  const modBridge = await page.evaluate(() => {
    const api = (window as unknown as { __LIFESIM_MOD_API__?: { MOD_API_VERSION?: number; editionAddonsOf?: () => unknown[] } }).__LIFESIM_MOD_API__;
    return {
      version: api?.MOD_API_VERSION ?? 0,
      addons: api?.editionAddonsOf?.().length ?? -1,
    };
  });
  expect(modBridge.version).toBe(1);
  expect(modBridge.addons).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.getByRole('button', { name: 'Character Wizard' }).click();
  const wiz = page.getByRole('dialog', { name: 'Character Wizard' });
  const expand = wiz.getByRole('button', { name: /Expand Preview/ });
  if (await expand.isVisible()) await expand.click();
  await wiz.getByRole('button', { name: 'Upper' }).click();
  await wiz.getByRole('button', { name: '4. Review & Start' }).click();
  await wiz.getByRole('button', { name: 'Start life' }).click();

  await expect(page.locator('.place-name')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.locator('[data-hub-btn="settings"]').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download save file' }).click()]);
  const saveJson = fs.readFileSync((await download.path())!, 'utf8');
  expect(JSON.parse(saveJson).format).toBe('lifesim-save');

  await page.getByRole('button', { name: 'Back to title' }).click();
  await expect(page.getByRole('button', { name: 'Load a save file' })).toBeVisible();
  await page.getByLabel('Save file').setInputFiles({
    name: 'lifesim-release-test.json',
    mimeType: 'application/json',
    buffer: Buffer.from(saveJson, 'utf8'),
  });
  await expect(page.locator('.place-name')).toBeVisible();
  expect(errors).toEqual([]);
});
