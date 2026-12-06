import { actPath, expect, openAct, test } from './fixtures';
import type { Page } from '@playwright/test';

// M14 (T-1404): one Act tree. Go / Do / People, a path back, Not yet with reasons, and typing searches it all.
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/screens/${name}-${test.info().project.name}.png`, animations: 'disabled' });

async function cafe(page: Page) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Linden City' })).toBeVisible();
  await page.evaluate(() => {
    type G = { emit(t: string, d: object): void; advance(m: number): void };
    type S = { newGame(s: string, p: object, seed?: number): void; game: G; version: number };
    const session = (globalThis as unknown as { lifesim: { session: S } }).lifesim.session;
    session.newGame('city.new-in-town', { name: 'Robin', pronouns: 'they', age: 27 }, 1);
    session.game.emit('move', { who: 'player', to: 'oldtown.cafe' });
    session.game.advance(60);
    session.version++;
  });
  await expect(page.getByRole('heading', { name: 'Bean & Bloom' })).toBeVisible();
}

test('the Act tree: Go, Do, People, a path back, Not yet with reasons (T-1404)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await cafe(page);
  const act = await openAct(page);
  const rows = act.getByRole('list').first().getByRole('button');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toHaveAccessibleName(/^Go/);
  await expect(rows.nth(1)).toHaveAccessibleName(/^Do Here at Bean & Bloom/);
  await expect(rows.nth(2)).toHaveAccessibleName(/^People \d+ here/);
  await shot(page, 'm14-act-root');

  // Go: the area you're in first.
  await actPath(page, 'Go');
  await expect(act.getByRole('list').first().getByRole('button').first()).toHaveAccessibleName(/^Old Town Where you are/);
  await actPath(page, 'Go', 'Old Town');
  await shot(page, 'm14-act-go');
  // The path back.
  const crumbs = act.getByRole('navigation', { name: 'Where you are in the menu' });
  await expect(crumbs).toContainText('Go');
  await crumbs.getByRole('button', { name: 'Go', exact: true }).click();
  await expect(act.getByRole('heading', { name: 'Go' })).toBeVisible();

  // Do: groups, and Not yet with a reason on every row.
  await actPath(page, 'Do', 'Not yet');
  const notYet = act.getByRole('list').first().getByRole('button');
  expect(await notYet.count()).toBeGreaterThan(0);
  for (const b of await notYet.all()) await expect(b).toBeDisabled();
  await expect(act.getByText(/You need|Needs|You don't/).first()).toBeVisible();
  await shot(page, 'm14-act-not-yet');

  // People: a stranger by how they look, then what you can do with them.
  await actPath(page, 'People');
  await act.getByRole('button', { name: /^A barista with paint/ }).click();
  await expect(act.getByRole('button', { name: /^Introduce yourself/ })).toBeVisible();

  // Do something from the tree: it happens, and the panel closes.
  await actPath(page, 'Do', 'Order');
  await act.getByRole('button', { name: /^Order coffee/ }).click();
  await expect(act).toHaveCount(0);
  await expect(page.getByLabel('What happened')).toContainText('Order coffee');
  expect(errors).toEqual([]);
});

test('typing searches the whole tree in everyday words (T-1404)', async ({ page }) => {
  await cafe(page);
  const act = await openAct(page);
  const box = act.getByRole('searchbox', { name: 'What do you do?' });
  await box.fill('get a coffee');
  await expect(act.getByRole('list').getByRole('button').first()).toHaveAccessibleName(/^Order coffee/);
  await box.fill('say hello to the barista');
  await expect(act.getByRole('list').getByRole('button').first()).toHaveAccessibleName(/^Introduce yourself/);
  await box.fill('go to the park');
  await expect(act.getByRole('list').getByRole('button').first()).toHaveAccessibleName(/^Riverside Park/);
  await shot(page, 'm14-act-search');
  await box.fill('fly to the moon');
  await expect(act.getByText('Nothing you can do here fits. Try other words.')).toBeVisible();
});

// T-1402: just up at 07:30, nothing suggests going back to bed.
test('no nap or sleep suggested on waking (T-1402)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start a new life' }).click();
  await expect(page.getByRole('heading', { name: 'Your flat' })).toBeVisible();
  const now = page.getByRole('list', { name: 'Now' });
  await expect(now.getByRole('button').first()).toBeVisible();
  await expect(now.getByRole('button', { name: /nap|sleep/i })).toHaveCount(0);
  // Durations once: the label doesn't say it, the time beside it does.
  const suggestions = test.info().project.name === 'mobile' ? (await openAct(page)).getByRole('group', { name: 'Suggested actions' }) : now;
  await expect(suggestions.getByRole('button', { name: /^Wait a little 15 min$/ })).toBeVisible();
});
