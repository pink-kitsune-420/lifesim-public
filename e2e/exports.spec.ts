import { readFile } from 'node:fs/promises';
import { expect, playNow, test } from './fixtures';
import type { Download, Locator, Page } from '@playwright/test';

test.use({ acceptDownloads: true });

/** The part of a .glb that says what is in it. */
async function contents(download: Download) {
  const bytes = await readFile(await download.path());
  expect(bytes.subarray(0, 4).toString()).toBe('glTF');
  const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString()) as {
    nodes: { name?: string; mesh?: number }[];
    materials: { name?: string; pbrMetallicRoughness?: { baseColorTexture?: object } }[];
    images?: object[];
  };
  return { json, size: bytes.length, names: json.nodes.map((n) => n.name ?? '') };
}
async function save(page: Page, button: Locator) {
  const download = page.waitForEvent('download', { timeout: 60_000 });
  await button.click();
  return download;
}

test('a room leaves the game in named pieces with their surfaces, and as plain colours when asked', async ({ page }) => {
  test.setTimeout(150_000);
  await page.addInitScript(() => localStorage.setItem('lifesim.worldViewMode.v1', '3d'));
  await page.goto('/');
  await playNow(page);
  await page.getByTestId('world-stage-3d').waitFor({ timeout: 60_000 });
  await page.getByTestId('world-3d-controls-toggle').click({ timeout: 30_000 });
  await page.getByTestId('world-studio-tools').locator('summary').click();
  await page.getByTestId('world-creator-export-btn').click();
  const modal = page.getByTestId('creator-export-modal');
  const status = modal.getByTestId('creator-export-status');

  // All of it, so that it doesn't matter which wall the camera hides.
  await modal.getByTestId('export-option-whole').check();
  const full = await contents(await save(page, modal.getByTestId('export-scene-glb-btn')));
  await expect(status).toContainText(/Saved .*\.glb/);
  expect(full.names).toEqual(expect.arrayContaining(['Sofa', 'Bookcase', 'Fridge', 'Roof']));
  expect(full.names.filter((n) => !n)).toEqual([]);
  expect(full.json.images?.length).toBeGreaterThan(2);
  expect(full.json.materials.some((m) => m.name?.startsWith('Brick') && m.pbrMetallicRoughness?.baseColorTexture)).toBe(true);

  await modal.getByTestId('export-option-textures').uncheck();
  const plain = await contents(await save(page, modal.getByTestId('export-scene-glb-btn')));
  expect(plain.json.materials.some((m) => m.name?.startsWith('Brick'))).toBe(true);
  expect(plain.json.materials.filter((m) => m.name?.startsWith('Brick') && m.pbrMetallicRoughness?.baseColorTexture)).toEqual([]);

  // The file of the building says where everything stands, and opens again.
  await modal.getByTestId('export-tab-buildings').click();
  const path = await (await save(page, modal.getByTestId('export-building-json-btn'))).path();
  const plan = JSON.parse(await readFile(path, 'utf8')) as { layout: { name: string; roomId: string; w: number }[] };
  expect(plan.layout.find((p) => p.name === 'Sofa')).toMatchObject({ roomId: 'living' });
  await modal.getByTestId('export-tab-import').click();
  await modal
    .getByTestId('import-pack-file-input')
    .setInputFiles({ name: 'flat.lifesim-building.json', mimeType: 'application/json', buffer: await readFile(path) });
  await expect(status).toContainText(/blueprint/i);
});

test('the studios export through the same panel, and remember what one likes', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/#creator-studio');
  const drawn = page.getByTestId('export-option-toon').first();
  await drawn.check({ timeout: 30_000 });
  const person = await contents(await save(page, page.getByTestId('hub-char-export-glb')));
  expect(person.names.length).toBeGreaterThan(20);
  await expect(page.getByTestId('export-status').first()).toContainText('bones');

  await page.evaluate(() => void (window.location.hash = '#creator-studio/props'));
  await page.getByTestId('furniture-export').click({ timeout: 30_000 });
  await expect(page.getByTestId('export-option-toon').first()).toBeChecked();
  const piece = await contents(await save(page, page.getByTestId('furniture-export-glb')));
  expect(piece.names).toContain('Seat');
});
