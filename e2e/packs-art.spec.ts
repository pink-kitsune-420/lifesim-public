import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { fakeComfy, fresh, SMALL_PNG } from './comfy';
import { closeView, expect, openView, test } from './fixtures';

// T-1505: an art pack takes a world's pictures from one game to another. Imported where there is no picture server,
// the same pictures show.
const openPictures = async (page: Page) => {
  const pause = await openView(page, 'settings');
  await pause.getByRole('button', { name: 'Pictures ›' }).click();
  return pause;
};
const scenePicture = (page: Page) => page.getByRole('img', { name: /^Picture of / });

test('an art pack, saved in one game and imported in another with no picture server (T-1505)', async ({ page, browser }) => {
  // A game with a picture server: the flat is drawn, a few more are made, and a pack is saved.
  const comfy = await fakeComfy(page, { body: SMALL_PNG });
  await fresh(page, ['scenes', 'portraits']);
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await expect(scenePicture(page)).toHaveAttribute('src', /^data:image\/(png|jpeg)/);
  const drawn = await scenePicture(page).getAttribute('src');
  let pause = await openPictures(page);
  await pause.getByRole('button', { name: 'Make the rest' }).click();
  await expect.poll(() => comfy.jobs.length).toBeGreaterThan(8);
  await pause.getByRole('button', { name: 'Pause' }).click();
  const download = page.waitForEvent('download');
  await pause.getByRole('button', { name: 'Save an art pack' }).click();
  const file = await (await download).path();
  const pack = JSON.parse(readFileSync(file, 'utf8')) as { format: string; world: string; pictures: { url: string; kind: string }[] };
  expect(pack).toMatchObject({ format: 'lifesim-art-pack', world: 'city' });
  expect(pack.pictures.length).toBeGreaterThan(8);
  expect(pack.pictures.map((p) => p.url)).toContain(drawn);

  // Another browser, nothing stored, and no picture server answering.
  const other = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: page.viewportSize()! });
  const page2 = await other.newPage();
  await page2.route('http://127.0.0.1:8188/**', (r) => r.abort('connectionrefused'));
  await fresh(page2, ['scenes', 'portraits']);
  await page2.getByRole('button', { name: 'Start a new life' }).click();
  await expect(scenePicture(page2)).toHaveAttribute('src', process.env.LIFESIM_HOSTED ? /world-art\/lifesim-room-flat\.webp$/ : /^data:image\/svg/);
  pause = await openPictures(page2);
  await expect(pause.getByRole('progressbar', { name: 'Pictures made' })).toHaveAttribute('aria-valuenow', '0');
  await pause.locator('input[type=file]').setInputFiles(file);
  await expect(pause.getByRole('status').last()).toContainText(`Imported ${pack.pictures.length} pictures`);
  await expect(pause.getByRole('progressbar', { name: 'Pictures made' })).toHaveAttribute('aria-valuenow', String(pack.pictures.length));
  await closeView(page2);
  // The same picture as the first game's.
  await expect(scenePicture(page2)).toHaveAttribute('src', drawn!);
  // A pack for another world, or not a pack at all, says so.
  pause = await openPictures(page2);
  await pause.locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
  await expect(pause.getByRole('status').last()).toContainText('isn’t a lifesim art pack');
  await other.close();
});
