import { doOption, expect, test } from './fixtures';
import type { Page } from '@playwright/test';

// M12 (T-1203): "Wait until something happens" stops when someone you know turns up; the usual evening in one go.
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/screens/${name}-${test.info().project.name}.png`, fullPage: true });
type G = {
  emit(t: string, d: object): void;
  advance(m: number): void;
  setRelFlag(a: string, b: string, k: string, v: unknown): void;
  world: { time: number };
};
type S = { newGame(s: string, p: object, seed?: number): void; game: G; version: number };

async function begin(page: Page, at: number, where: string | null, knowsMara: boolean) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Linden City' })).toBeVisible();
  await page.evaluate(
    ([at, where, knows]) => {
      const session = (globalThis as unknown as { lifesim: { session: S } }).lifesim.session;
      session.newGame('city.new-in-town', { name: 'Robin', pronouns: 'they', age: 27 }, 1);
      const g = session.game;
      g.advance((at as number) - g.world.time);
      g.emit('stats.set', { who: 'player', values: { 'need.food': 80, 'need.energy': 80, 'need.hygiene': 80, 'need.fun': 40, 'need.social': 60 } });
      if (where) g.emit('move', { who: 'player', to: where });
      if (knows) g.setRelFlag('player', 'mara', 'knowsName', true);
      session.version++;
    },
    [at, where, knowsMara] as const,
  );
}

test('waiting until someone you know arrives (M12)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Monday 13:30 in Riverside Park; Mara comes to sketch at 14:00.
  await begin(page, 13 * 60 + 30, 'riverside.park', true);
  await doOption(page, /^Wait until something happens/);
  await expect(page.getByText('Stopped: Mara Kovač arrives.')).toBeVisible();
  await expect(page.getByText('14:00', { exact: true }).first()).toBeVisible();
  await shot(page, 'm12-wait-until');
  expect(errors).toEqual([]);
});

test('the usual evening (M12)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await begin(page, 18 * 60, null, false);
  await doOption(page, /^Your usual evening/);
  await expect(page.getByText(/Your usual evening/).first()).toBeVisible();
  await expect(page.locator('.clock, header').first()).toContainText('22:30');
  await shot(page, 'm12-evening');
  expect(errors).toEqual([]);
});
