import { doOption, expect, openView, test } from './fixtures';
import type { Page } from '@playwright/test';

// M12 (T-1202): needs and feelings in words, with which way they're going; numbers only with the setting on.
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/screens/${name}-${test.info().project.name}.png`, fullPage: true });

test('needs and feelings in words, numbers behind a setting (M12)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Linden City' })).toBeVisible();
  await page.evaluate(() => {
    type G = {
      emit(t: string, d: object): void;
      setRelFlag(a: string, b: string, k: string, v: unknown): void;
      relate(a: string, b: string, d: object): void;
    };
    type S = { newGame(s: string, p: object, seed?: number): void; game: G; version: number };
    const session = (globalThis as unknown as { lifesim: { session: S } }).lifesim.session;
    session.newGame('city.new-in-town', { name: 'Robin', pronouns: 'they', age: 27 }, 1);
    const g = session.game;
    g.emit('stats.set', { who: 'player', values: { 'need.food': 30 } });
    g.setRelFlag('player', 'mara', 'knowsName', true);
    g.relate('mara', 'player', { 'rel.familiarity': 35, 'rel.affection': 50, 'rel.trust': 20 });
    session.version++;
  });
  const you = page.getByRole('region', { name: 'You', exact: true });
  // An hour passes: food goes down, and the panel says so.
  await doOption(page, /^Wait a while/);
  await openView(page, 'me');
  await expect(you).toContainText('hungry, getting worse');
  await expect(you).not.toContainText(/\(\d+\)/);
  await shot(page, 'm12-words');

  await openView(page, 'people');
  await expect(page.getByText('fond', { exact: true })).toBeVisible();
  await shot(page, 'm12-people-words');

  // With the setting on, the numbers are back.
  await openView(page, 'settings');
  await page.getByLabel('Show numbers (needs, mood, feelings)').check();
  await openView(page, 'me');
  await expect(you).toContainText(/\(\d+\)/);
  expect(errors).toEqual([]);
});
