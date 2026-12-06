import { doOption, expect, test } from './fixtures';
import type { Locator, Page } from '@playwright/test';

// M11: scenes with choices. Mara, who knows you a little, tells you what she wants at the café; a life event (a burst
// pipe) asks what you'll do about it, and the choice you can't afford says why.
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/screens/${name}-${test.info().project.name}.png`, fullPage: true });
// T-1407: a scene is a card over the feed: every choice on screen without scrolling, the place still in view above.
async function cardOnScreen(page: Page, card: Locator) {
  const vh = page.viewportSize()!.height;
  const top = (await card.boundingBox())!.y;
  expect(top, 'the place stays in view above the card').toBeGreaterThan(vh * 0.25);
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
  const choices = card.getByRole('button');
  expect(await choices.count()).toBeGreaterThan(0);
  for (const b of await choices.all()) {
    const box = (await b.boundingBox())!;
    expect(box.y, await b.innerText()).toBeGreaterThanOrEqual(top);
    expect(box.y + box.height, await b.innerText()).toBeLessThanOrEqual(vh);
  }
  await page.screenshot({ path: `test-results/screens/m14-card-${test.info().project.name}.png`, animations: 'disabled' });
}

type G = {
  emit(t: string, d: object): void;
  setRelFlag(a: string, b: string, k: string, v: unknown): void;
  relate(a: string, b: string, d: object): void;
  advance(m: number): void;
  world: { time: number };
};
type S = { newGame(s: string, p: object, seed?: number, options?: object): void; game: G; version: number };

test('a want told face to face, and a life event with choices (M11)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Linden City' })).toBeVisible();
  await page.evaluate(() => {
    const session = (globalThis as unknown as { lifesim: { session: S } }).lifesim.session;
    // Life events off: Mara's want is the scene under test, and a quiet first day with a friend would otherwise bring
    // one of the life events about her first (T-1601). The burst pipe below is queued by hand.
    session.newGame('city.new-in-town', { name: 'Robin', pronouns: 'they', age: 27 }, 1, { 'drama.life-events': false });
    const g = session.game;
    for (const [a, b] of [
      ['player', 'mara'],
      ['mara', 'player'],
    ]) {
      g.setRelFlag(a!, b!, 'knowsName', true);
      g.relate(a!, b!, { 'rel.familiarity': 25, 'rel.affection': 15 });
    }
    g.advance(24 * 60 + 7 * 60 - g.world.time);
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    session.version++;
  });
  await expect(page.getByRole('heading', { name: 'Bean & Bloom' })).toBeVisible();

  const want = page.getByRole('dialog', { name: /on her mind/ });
  const talk = page.getByRole('dialog', { name: /Talking with/ });
  for (let i = 0; i < 28 && !(await want.isVisible()); i++) {
    // Someone else may come over to chat first (M9): say goodbye.
    if (await talk.isVisible()) await talk.getByRole('button', { name: 'Leave' }).click();
    else await doOption(page, /^Wait a little/);
    await page.waitForTimeout(100);
  }
  await expect(want).toBeVisible();
  await expect(want).toContainText('evening art course');
  await expect(want.getByRole('button', { name: 'Tell her to go for it' })).toBeVisible();
  await shot(page, 'm11-want');
  await want.getByRole('button', { name: 'Tell her to go for it' }).click();
  await expect(want).toBeHidden();

  // A burst pipe at home, with too little money for the emergency plumber.
  await page.evaluate(() => {
    const session = (globalThis as unknown as { lifesim: { session: S } }).lifesim.session;
    const g = session.game;
    g.emit('stats.set', { who: 'player', values: { money: 30 } });
    g.emit('story.queue', { story: { id: 'drama.burst-pipe', vars: {}, at: g.world.time } });
    session.version++;
  });
  const pipe = page.getByRole('dialog', { name: 'A burst pipe' });
  for (let i = 0; i < 4 && !(await pipe.isVisible()); i++) {
    if (await talk.isVisible()) await talk.getByRole('button', { name: 'Leave' }).click();
    else await doOption(page, /^Wait a little/);
    await page.waitForTimeout(100);
  }
  await expect(pipe).toBeVisible();
  await expect(pipe).toContainText("You can't spare €80.");
  await cardOnScreen(page, pipe);
  await shot(page, 'm11-life-event');
  await pipe.getByRole('button', { name: 'Mop up and wait for the morning' }).click();
  await expect(pipe).toBeHidden();
  await expect(page.getByLabel('What happened')).toContainText('Every towel you own is on the floor');
  expect(errors).toEqual([]);
});

// T-1103: a hang-out with a friend is a scene in two choice points, played in the dialog.
test('a hang-out in two choice points (M11)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Linden City' })).toBeVisible();
  await page.evaluate(() => {
    type O = { actionId: string; target?: string; key: string };
    const session = (globalThis as unknown as { lifesim: { session: S & { perform(k: string): void } } }).lifesim.session;
    session.newGame('city.new-in-town', { name: 'Robin', pronouns: 'they', age: 27 }, 1);
    const g = session.game as G & { options(): O[] };
    g.advance(20 * 60 - g.world.time);
    for (const [a, b] of [
      ['player', 'mara'],
      ['mara', 'player'],
    ]) {
      g.setRelFlag(a!, b!, 'knowsName', true);
      g.setRelFlag(a!, b!, 'friends', true);
      g.relate(a!, b!, { 'rel.familiarity': 50, 'rel.affection': 45 });
    }
    g.emit('stats.set', { who: 'player', values: { 'need.food': 80, 'need.energy': 80, 'need.hygiene': 80, 'need.fun': 40, 'need.social': 40 } });
    g.emit('move', { who: 'player', to: 'riverside.park' });
    g.emit('move', { who: 'mara', to: 'riverside.park' });
    session.perform(g.options().find((o) => o.actionId === 'social.hang-out' && o.target === 'mara')!.key);
    session.version++;
  });
  const scene = page.getByRole('dialog', { name: /Time with Mara/ });
  await expect(scene).toBeVisible();
  await expect(scene.getByRole('button', { name: 'Get a coffee together (€3)' })).toBeVisible();
  await shot(page, 'm11-hang-out-1');
  await scene.getByRole('button', { name: 'Play a game of something' }).click();
  await expect(scene.getByRole('button', { name: 'Ask more about it' })).toBeVisible();
  // The second choice point, with the first one's lines above it: still all on screen.
  await cardOnScreen(page, scene);
  await shot(page, 'm11-hang-out-2');
  await scene.getByRole('button', { name: 'Ask more about it' }).click();
  await expect(scene).toBeHidden();
  expect(errors).toEqual([]);
});

// T-1601, T-1602: a life event about someone the player knows: their name on the card, what they ask, and what saying
// no does to them (their opinion and a memory of it).
test('someone you know asks a favour, and saying no stays with them (M16)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Linden City' })).toBeVisible();
  const before = await page.evaluate(() => {
    const session = (globalThis as unknown as { lifesim: { session: S } }).lifesim.session;
    session.newGame('city.new-in-town', { name: 'Robin', pronouns: 'they', age: 27 }, 1, { 'drama.life-events': false });
    const g = session.game as G & { axis(a: string, b: string, k: string): number };
    g.advance(11 * 60 - g.world.time);
    for (const [a, b] of [
      ['player', 'mara'],
      ['mara', 'player'],
    ]) {
      g.setRelFlag(a!, b!, 'knowsName', true);
      g.relate(a!, b!, { 'rel.familiarity': 30, 'rel.affection': 20 });
    }
    g.emit('story.queue', { story: { id: 'drama.favour', with: 'mara', vars: { kind: 'plants', first: 'Mara' }, at: g.world.time } });
    session.version++;
    return g.axis('mara', 'player', 'rel.affection');
  });
  const card = page.getByRole('dialog', { name: 'Mara asks a favour' });
  for (let i = 0; i < 4 && !(await card.isVisible()); i++) {
    await doOption(page, /^Wait a little/);
    await page.waitForTimeout(100);
  }
  await expect(card).toBeVisible();
  await expect(card).toContainText('plants');
  // How long it takes shows beside the choice, never in its words (T-1402).
  await expect(card.getByRole('button', { name: /^Say yes and pick up the key/ })).toContainText('30 min');
  await cardOnScreen(page, card);
  await shot(page, 'm16-favour');
  await card.getByRole('button', { name: /^Say you can't/ }).click();
  await expect(card).toBeHidden();
  const after = await page.evaluate(() => {
    const g = (globalThis as unknown as { lifesim: { session: S } }).lifesim.session.game as G & {
      axis(a: string, b: string, k: string): number;
      memoriesOf(w: string, a?: string): { text: string }[];
    };
    return { affection: g.axis('mara', 'player', 'rel.affection'), memory: g.memoriesOf('mara', 'player').some((m) => /couldn't help/.test(m.text)) };
  });
  expect(after.affection).toBeLessThan(before);
  expect(after.memory).toBe(true);
  expect(errors).toEqual([]);
});
