import { doOption, expect, fakeModel, person, test } from './fixtures';
import type { Page } from '@playwright/test';

// M9: the world shows itself. Waiting in the park on a Monday morning, the player sees residents' moments, and Greta
// (nosy, friendly) comes over and opens the conversation herself.
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/screens/${name}-${test.info().project.name}.png`, fullPage: true });

test('someone comes over and speaks first; moments in the feed (M9)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Linden City' })).toBeVisible();
  // A known seed, straight to the park: Greta walks her dog there every morning.
  await page.evaluate(() => {
    type S = { newGame(s: string, p: object, seed?: number): void; game: { emit(t: string, d: object): void }; version: number };
    const session = (globalThis as unknown as { lifesim: { session: S } }).lifesim.session;
    session.newGame('city.new-in-town', { name: 'Robin', pronouns: 'they', age: 27 }, 1);
    session.game.emit('move', { who: 'player', to: 'riverside.park' });
    session.version++;
  });
  await expect(page.getByRole('heading', { name: 'Riverside Park' })).toBeVisible();

  const dialog = page.getByRole('dialog', { name: /Talking with/ });
  for (let i = 0; i < 8 && !(await dialog.isVisible()); i++) {
    await doOption(page, /^Wait a little/);
    await page.waitForTimeout(100);
  }
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Greta');
  // She spoke first: the transcript starts with her line.
  await expect(dialog.locator('li').first()).toContainText('Greta');
  await shot(page, 'm9-approach');

  await dialog.getByRole('button', { name: 'Leave' }).click();
  await expect(dialog).toBeHidden();
  for (let i = 0; i < 2; i++) await doOption(page, /^Wait a while/);
  // "Greta Holm comes over to you." and what people are doing, in the feed.
  await expect(page.getByLabel('What happened')).toContainText(/Greta Holm|An elderly woman/);
  await shot(page, 'm9-moments');
  expect(errors).toEqual([]);
});

// M10: residents sound like themselves with the AI off. Tom, an acquaintance at The Copper Kettle, greets you in his
// own words, and small talk is about something real.
test('a resident in their own voice, AI off (M10)', async ({ page }) => {
  const fake = await fakeModel(page);
  fake.down = true;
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
    const g = session.game as G & { advance(m: number): void; world: { time: number } };
    // Monday evening: Tom is behind the bar.
    g.advance(18 * 60 - g.world.time);
    g.emit('move', { who: 'player', to: 'oldtown.pub' });
    g.emit('stats.set', { who: 'player', values: { 'need.food': 80, 'need.energy': 75, 'need.hygiene': 80, 'need.fun': 60 } });
    for (const [a, b] of [
      ['player', 'tom'],
      ['tom', 'player'],
    ]) {
      g.setRelFlag(a!, b!, 'knowsName', true);
      g.relate(a!, b!, { 'rel.familiarity': 30, 'rel.affection': 10 });
    }
    session.version++;
  });
  await expect(page.getByRole('heading', { name: 'The Copper Kettle' })).toBeVisible();
  await (await person(page, /^Tomasz Lenz/)).getByRole('button', { name: /^Talk(?: \d|$)/ }).click();
  const dialog = page.getByRole('dialog');
  // One of Tom's own greetings, from his voice sheet.
  await expect(dialog.locator('.lines li').first()).toContainText(/Friend!|The usual\?|Look who it is!|this side of Gdańsk|the fire's on/);
  await shot(page, 'm10-voice');
  await dialog.getByRole('button', { name: 'Leave' }).click();
  await (await person(page, /^Tomasz Lenz/)).getByRole('button', { name: /^Make small talk/ }).click();
  await expect(page.getByLabel('What happened')).toContainText(/about/);
  await shot(page, 'm10-small-talk');
});
