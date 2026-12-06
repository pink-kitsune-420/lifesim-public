import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { fakeComfy, fresh, SMALL_PNG } from './comfy';
import { closeView, doOption, expect, openView, test } from './fixtures';

// T-1504: Settings › Pictures: how many of the world's pictures are made, a grid to look them over, one redone, and
// the queue paused and carried on. A fake ComfyUI draws.
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/screens/${name}-${test.info().project.name}.png`, animations: 'disabled' });
const made = async (page: Page) => Number(await page.getByRole('progressbar', { name: 'Pictures made' }).getAttribute('aria-valuenow'));

test('the Pictures page: progress, a review grid, redo one, pause and go on (T-1504)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const comfy = await fakeComfy(page, { body: SMALL_PNG });
  await fresh(page, ['scenes', 'portraits']);
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  // The place you're in is drawn first, without asking.
  await expect.poll(() => comfy.jobs.length).toBeGreaterThan(0);

  const pause = await openView(page, 'settings');
  await pause.getByRole('button', { name: 'Pictures ›' }).click();
  await expect(pause.getByRole('heading', { name: 'Pictures' })).toBeVisible();
  // 264 of places + 10 portraits for Linden City, and the player.
  await expect(pause.getByRole('progressbar', { name: 'Pictures made' })).toHaveAttribute('aria-valuemax', '275');
  await expect.poll(() => made(page)).toBeGreaterThanOrEqual(1);

  // Make the rest; pause; nothing new starts; go on.
  await pause.getByRole('button', { name: 'Make the rest' }).click();
  await expect.poll(() => made(page)).toBeGreaterThan(6);
  await pause.getByRole('button', { name: 'Pause' }).click();
  await expect(pause.getByRole('status').first()).toContainText('paused');
  await page.waitForTimeout(300);
  const held = comfy.jobs.length;
  await page.waitForTimeout(700);
  expect(comfy.jobs.length).toBe(held);
  await shot(page, 'm15-pictures');
  await pause.getByRole('button', { name: 'Go on' }).click();
  await expect.poll(() => comfy.jobs.length).toBeGreaterThan(held + 3);
  await pause.getByRole('button', { name: 'Pause' }).click();

  // The grid: places, then portraits; a made picture opens big; redo draws it again with another seed.
  const grid = pause.getByRole('list', { name: 'Pictures of places' });
  const tile = grid
    .getByRole('button', { name: /^Your flat, morning/ })
    .and(grid.locator(':not(.missing)'))
    .first();
  await tile.click();
  const review = pause.getByRole('region', { name: /^Picture: Your flat/ });
  await expect(review.getByRole('img')).toBeVisible();
  const before = comfy.jobs.length;
  await review.getByRole('button', { name: 'Redo this picture' }).click();
  await pause.getByRole('button', { name: 'All pictures' }).click();
  await pause.getByRole('button', { name: 'Go on' }).click();
  await expect.poll(() => comfy.jobs.length).toBeGreaterThan(before);
  // The redo was first in line, with a new seed.
  const seeds = comfy.jobs.slice(0, before).map((j) => (j.graph as Record<string, { inputs: Record<string, unknown> }>).sample?.inputs.seed);
  expect(seeds).not.toContain((comfy.jobs[before]!.graph as Record<string, { inputs: Record<string, unknown> }>).sample?.inputs.seed);
  await pause.getByRole('button', { name: 'Pause' }).click();
  await pause.getByRole('tab', { name: 'People' }).click();
  await expect(pause.getByRole('list', { name: 'Portraits' }).getByRole('button')).toHaveCount(11);
  await shot(page, 'm15-pictures-people');
  expect(errors).toEqual([]);
});

// T-1506: with a picture server, the world's pictures are made in the background while you play, this place first.
test('pictures made in the background during play, this place first (T-1506)', async ({ page }) => {
  const comfy = await fakeComfy(page, { body: SMALL_PNG });
  await fresh(page, ['scenes', 'portraits'], { background: true });
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  // Nobody asked: more than the flat's 12 are made, the flat's first.
  await expect.poll(() => comfy.jobs.length, { timeout: 15000 }).toBeGreaterThan(14);
  // The flat at every time and sky, then the one person there (you), then the nearest places.
  const text = (n: number) => String(Object.values(comfy.jobs[n]!.graph).find((g) => g.class_type === 'CLIPTextEncode')?.inputs.text);
  for (let n = 0; n < 12; n++) expect(text(n)).toMatch(/^cinematic documentary photograph/);
  expect(text(12)).toMatch(/^head-and-shoulders portrait photo of a 24-year-old person/);
  // It can be switched off (a preference of this browser); the queue stops.
  const pause = await openView(page, 'settings');
  await pause.getByRole('button', { name: 'Pictures ›' }).click();
  await pause.getByRole('button', { name: 'Pause' }).click();
  await pause.getByRole('checkbox', { name: /Make pictures in the background/ }).uncheck();
  expect(await page.evaluate(() => localStorage.getItem('lifesim.pictures.background.v1'))).toBe('off');
});

// T-1605: a moment in a story has its own picture: the place's until it is drawn, then the moment; an art pack brings
// moments too, shown at once in a game that has no picture server.
test('a moment has its own picture: drawn live over the place picture, or from an art pack at once (T-1605)', async ({ page, browser }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const scene = (p: Page) => p.locator('.scene figure img');
  const queuePipe = (p: Page) =>
    p.evaluate(() => {
      type S = { game: { emit(t: string, d: object): void; world: { time: number } }; version: number };
      const session = (globalThis as unknown as { lifesim: { session: S } }).lifesim.session;
      session.game.emit('story.queue', { story: { id: 'drama.burst-pipe', vars: {}, at: session.game.world.time } });
      session.version++;
    });
  const comfy = await fakeComfy(page, { body: SMALL_PNG });
  await fresh(page, ['scenes']);
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await expect(scene(page)).toHaveAttribute('alt', 'Picture of Your flat');
  await expect(scene(page)).toHaveAttribute('src', /^data:image\/(png|jpeg)/);
  // The server is slow with the next one: the scene opens over the place's picture.
  comfy.hold = true;
  await queuePipe(page);
  const card = page.getByRole('dialog', { name: 'A burst pipe' });
  for (let i = 0; i < 4 && !(await card.isVisible()); i++) await doOption(page, /^Wait a little/);
  await expect(card).toBeVisible();
  await expect.poll(() => comfy.jobs.some((j) => /burst pipe/.test(JSON.stringify(j.graph)))).toBe(true);
  await expect(scene(page)).toHaveAttribute('alt', 'Picture of Your flat');
  // Drawn: the moment replaces it.
  comfy.hold = false;
  await expect(scene(page)).toHaveAttribute('alt', 'Picture: A burst pipe', { timeout: 10000 });
  const moment = await scene(page).getAttribute('src');
  expect(moment).toMatch(/^data:image\/(png|jpeg)/);
  await shot(page, 'm16-moment');
  // The scene over, the place again.
  await card.getByRole('button').last().click();
  await expect(card).toBeHidden();
  await expect(scene(page)).toHaveAttribute('alt', 'Picture of Your flat');
  // The Pictures page lists the moment; a pack takes it along.
  let pause = await openView(page, 'settings');
  await pause.getByRole('button', { name: 'Pictures ›' }).click();
  await pause.getByRole('tab', { name: 'Moments' }).click();
  await expect(pause.getByRole('list', { name: 'Pictures of moments' }).getByRole('button')).toHaveCount(1);
  const download = page.waitForEvent('download');
  await pause.getByRole('button', { name: 'Save an art pack' }).click();
  const file = await (await download).path();
  const pack = JSON.parse(readFileSync(file, 'utf8')) as { pictures: { kind: string; url: string }[] };
  expect(pack.pictures.filter((p) => p.kind === 'moment').map((p) => p.url)).toEqual([moment]);

  // Another browser with no picture server: the pack's moment is kept, and shows at once when the moment comes.
  const other = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: page.viewportSize()! });
  const page2 = await other.newPage();
  await page2.route('http://127.0.0.1:8188/**', (r) => r.abort('connectionrefused'));
  await fresh(page2, ['scenes']);
  await page2.getByRole('button', { name: 'Start a new life' }).click();
  pause = await openView(page2, 'settings');
  await pause.getByRole('button', { name: 'Pictures ›' }).click();
  await pause.locator('input[type=file]').setInputFiles(file);
  await expect(pause.getByRole('status').last()).toContainText('kept 1 of moments still to come');
  await closeView(page2);
  // (A new life has its own weather, so the flat's picture may not be in the pack; a moment's doesn't depend on it.)
  await queuePipe(page2);
  const card2 = page2.getByRole('dialog', { name: 'A burst pipe' });
  for (let i = 0; i < 4 && !(await card2.isVisible()); i++) await doOption(page2, /^Wait a little/);
  await expect(scene(page2)).toHaveAttribute('alt', 'Picture: A burst pipe');
  await expect(scene(page2)).toHaveAttribute('src', moment!);
  await other.close();
  expect(errors).toEqual([]);
});
