import { expect, test } from './fixtures';

test('transfer savings and search the statement by day', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    type Session = { newGame(s: string, p: object, seed: number): void };
    (globalThis as unknown as { lifesim: { session: Session } }).lifesim.session.newGame(
      'city.new-in-town',
      { name: 'Robin', pronouns: 'they', age: 27 },
      1,
    );
  });
  await page.getByRole('button', { name: /\(pause screen\)/ }).click();
  await page.locator('[data-section="money"]').click();
  await expect(page.getByText('Current account', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Put €50 into savings' }).click();
  const panel = page.locator('[data-panel="bank.statement"]');
  await expect(panel.getByText('Day 1', { exact: true })).toBeVisible();
  const search = panel.getByRole('searchbox', { name: 'Search statement' });
  await search.fill('transfer');
  await expect(panel.getByText(/transfer/i).first()).toBeVisible();
  await search.fill('no such transaction');
  await expect(panel.getByText('No matching transactions.')).toBeVisible();
  await search.fill('');
  await expect(panel.getByText('Day 1', { exact: true })).toBeVisible();
});

test('the monthly budget, payslip, statement and credit record are readable on the Money screen', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    type G = {
      world: { time: number };
      advance(m: number): void;
      setFlag(who: string, key: string, value: object): void;
      setStats(who: string, stats: Record<string, number>): void;
    };
    type S = { newGame(s: string, p: object, seed: number): void; game: G; version: number };
    const session = (globalThis as unknown as { lifesim: { session: S } }).lifesim.session;
    session.newGame('city.new-in-town', { name: 'Robin', age: 27, pronouns: 'they' }, 1);
    const g = session.game;
    g.advance(4 * 1440 + 17 * 60 + 45 - g.world.time);
    g.setFlag('player', 'job', { id: 'city.barista', since: 0, performance: 80, missed: 0, owed: 250, minutesWorked: 1200, done: [] });
    g.advance(10 * 1440 + 10 * 60 - g.world.time);
    session.version++;
  });
  await page.getByRole('button', { name: /\(pause screen\)/ }).click();
  await page.locator('[data-section="money"]').click();
  const panel = (id: string) => page.locator(`[data-panel="${id}"]`);
  for (const [id, match, name] of [
    ['bank.budget', /Upcoming payments/, 'budget'],
    ['work.payslips', /Net deposit/, 'payslip'],
    ['bank.credit', /On time/, 'credit'],
    ['bank.statement', /Weekly pay/, 'statement'],
  ] as const) {
    const item = panel(id).getByText(match).first();
    await item.scrollIntoViewIfNeeded();
    await expect(item).toBeInViewport();
    expect(await panel(id).evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: `test-results/screens/m19-${name}-${test.info().project.name}.png`, animations: 'disabled' });
  }
});
