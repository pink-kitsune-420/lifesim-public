import { expect, openView, test } from './fixtures';
import type { Page } from '@playwright/test';

// M11 (T-1104): your days written up with no model. Load a save the next morning: "Previously" says where things
// stand; the Journal has the diary.
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/screens/${name}-${test.info().project.name}.png`, fullPage: true });

test('previously on load, and a diary in the Journal (M11)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Linden City' })).toBeVisible();
  await page.evaluate(async () => {
    type G = { emit(t: string, d: object): void; advance(m: number): void; world: { time: number } };
    type S = { newGame(s: string, p: object, seed?: number): void; game: G; version: number; save(): Promise<void> };
    const session = (globalThis as unknown as { lifesim: { session: S } }).lifesim.session;
    session.newGame('city.new-in-town', { name: 'Robin', pronouns: 'they', age: 27 }, 1);
    const g = session.game;
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    g.advance(60);
    g.emit('move', { who: 'player', to: 'riverside.park' });
    g.advance(24 * 60 + 9 * 60 - g.world.time);
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    session.version++;
    await session.save();
  });
  await page.reload();
  await page.getByRole('button', { name: 'Continue your life' }).click();
  const card = page.getByRole('region', { name: 'Previously' });
  await expect(card).toBeVisible();
  await expect(card).toContainText('Yesterday:');
  await expect(card).toContainText('Went to Bean & Bloom and Riverside Park.');
  await expect(card).toContainText("It's 09:00 on Tuesday, and you're at Bean & Bloom.");
  await shot(page, 'm11-previously');
  await card.getByRole('button', { name: 'Carry on' }).click();
  await expect(card).toBeHidden();

  await openView(page, 'journal');
  await expect(page.getByRole('heading', { name: 'Diary' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Pause' }).getByText('Monday, day 1', { exact: true })).toBeVisible();
  await shot(page, 'm11-journal');
  expect(errors).toEqual([]);
});
