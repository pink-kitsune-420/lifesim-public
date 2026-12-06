import { doOption, expect, fakeModel, test } from './fixtures';
import type { Page } from '@playwright/test';

// M13 (T-1301): with the narrator mod on and a model answering, a life event opens in the model's words (checked);
// with the model down, the written text.
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/screens/${name}-${test.info().project.name}.png` });
const MODS = [
  'city',
  'weather',
  'transport',
  'story',
  'diary',
  'drama',
  'health',
  'style',
  'bank',
  'learning',
  'aspirations',
  'phone',
  'ai',
  'ai-dialogue',
  'narrator',
];
const RETOLD = 'A bang from the bathroom, and then the hiss of water where no water should be. The floor is already wet.';

async function begin(page: Page) {
  await page.goto('/');
  await page.evaluate((mods) => {
    localStorage.clear();
    localStorage.setItem('lifesim.mods.v1', JSON.stringify(mods));
  }, MODS);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Linden City' })).toBeVisible();
  await page.evaluate(() => {
    type G = { emit(t: string, d: object): void; advance(m: number): void; world: { time: number } };
    type S = { newGame(s: string, p: object, seed?: number): void; game: G; version: number };
    const session = (globalThis as unknown as { lifesim: { session: S } }).lifesim.session;
    session.newGame('city.new-in-town', { name: 'Robin', pronouns: 'they', age: 27 }, 1);
    const g = session.game;
    g.advance(19 * 60 - g.world.time);
    g.emit('stats.set', { who: 'player', values: { 'need.food': 80, 'need.energy': 80, 'need.hygiene': 80, 'need.fun': 60, 'need.social': 60 } });
    // A burst pipe, waiting to start at the next quarter hour.
    g.emit('story.queue', { story: { id: 'drama.burst-pipe', vars: {} } });
    session.version++;
  });
}

test('a life event opens in the narrator words (M13)', async ({ page }) => {
  const fake = await fakeModel(page);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  fake.reply = (body) => {
    const name = (body.response_format as { json_schema?: { name?: string } } | undefined)?.json_schema?.name;
    return JSON.stringify(
      name === 'narrate' ? { text: RETOLD } : { say: 'Hello.', tone: 'neutral', intent: 'chat', do: 'none', wish: '', heard: 'chat' },
    );
  };
  await begin(page);
  await doOption(page, /^Wait a little/);
  const scene = page.getByRole('dialog');
  await expect(scene).toContainText(RETOLD);
  await expect(scene.getByRole('button', { name: /plumber/i })).toBeVisible();
  await shot(page, 'm13-narrated');
  await expect(page.getByLabel('What happened')).toContainText(RETOLD);
  expect(errors).toEqual([]);
});

test('with the model down, the written opening (M13)', async ({ page }) => {
  const fake = await fakeModel(page);
  fake.down = true;
  await begin(page);
  await doOption(page, /^Wait a little/);
  const scene = page.getByRole('dialog');
  await expect(scene.getByRole('button', { name: /plumber/i })).toBeVisible();
  await expect(scene).not.toContainText(RETOLD);
  await expect(scene).toContainText(/pipe|water/i);
});

// T-1604: a life event written by the model from the director's casts: its words on the card, its choices, checked.
test('a life event written by the model, about someone you know (M16)', async ({ page }) => {
  const fake = await fakeModel(page);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const WRITTEN = {
    pick: 1,
    title: 'Mara needs a hand',
    text: 'Mara calls, a little out of breath: she is away for a few days and her plants will not last without someone.',
    choices: [
      {
        label: 'Say you will water them',
        outcome: 'Mara sounds so relieved that you laugh.',
        effects: [{ kind: 'opinion', target: 'affection', amount: 5 }, { kind: 'remember' }],
      },
      {
        label: 'Tell her you are busy',
        outcome: 'Mara says it is fine, and it mostly is.',
        effects: [{ kind: 'opinion', target: 'affection', amount: -2 }],
      },
    ],
  };
  fake.reply = (body) => {
    const name = (body.response_format as { json_schema?: { name?: string } } | undefined)?.json_schema?.name;
    return JSON.stringify(
      name === 'event'
        ? WRITTEN
        : name === 'narrate'
          ? { text: 'Unused.' }
          : { say: 'Hello.', tone: 'neutral', intent: 'chat', do: 'none', wish: '', heard: 'chat' },
    );
  };
  await page.goto('/');
  await page.evaluate((mods) => {
    localStorage.clear();
    localStorage.setItem('lifesim.mods.v1', JSON.stringify(mods));
  }, MODS);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Linden City' })).toBeVisible();
  await page.evaluate(() => {
    type G = {
      emit(t: string, d: object): void;
      advance(m: number): void;
      setRelFlag(a: string, b: string, k: string, v: unknown): void;
      relate(a: string, b: string, d: object): void;
      world: { time: number };
    };
    type S = { newGame(s: string, p: object, seed?: number, o?: object): void; game: G; version: number };
    const session = (globalThis as unknown as { lifesim: { session: S } }).lifesim.session;
    session.newGame('city.new-in-town', { name: 'Robin', pronouns: 'they', age: 27 }, 1, { 'drama.life-events': false });
    const g = session.game;
    g.advance(11 * 60 - g.world.time);
    for (const [a, b] of [
      ['player', 'mara'],
      ['mara', 'player'],
    ]) {
      g.setRelFlag(a!, b!, 'knowsName', true);
      g.relate(a!, b!, { 'rel.familiarity': 40, 'rel.affection': 30 });
    }
    // The director's pick, handed to the writer (as it does with a model answering).
    g.emit('drama.write', {
      job: { at: g.world.time, options: [{ situation: 'favour', valence: 'bad', cast: { who: 'mara', kind: 'plants', score: 1 } }] },
    });
    session.version++;
  });
  const card = page.getByRole('dialog', { name: 'Mara needs a hand' });
  for (let i = 0; i < 4 && !(await card.isVisible()); i++) {
    await doOption(page, /^Wait a little/);
    await page.waitForTimeout(200);
  }
  await expect(card).toBeVisible();
  await expect(card).toContainText('her plants will not last');
  await expect(card.getByRole('button', { name: 'Tell her you are busy' })).toBeVisible();
  await shot(page, 'm16-written-event');
  await card.getByRole('button', { name: 'Say you will water them' }).click();
  await expect(card).toBeHidden();
  await expect(page.getByLabel('What happened')).toContainText('Mara sounds so relieved');
  expect(errors).toEqual([]);
});
