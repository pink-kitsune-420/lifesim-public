import { expect, fakeModel, openAct, test } from './fixtures';
import type { Page } from '@playwright/test';

// M13 (T-1302): type what you do; it maps to a real option; nothing happens until "Do it".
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
    g.advance(18 * 60 - g.world.time);
    g.emit('stats.set', { who: 'player', values: { 'need.food': 70, 'need.energy': 70, 'need.hygiene': 45, 'need.fun': 50, 'need.social': 60 } });
    session.version++;
  });
}

test('say what you do, AI off: words find it in the Act tree, or the narrator proposes and you confirm (M13, T-1404)', async ({ page }) => {
  const fake = await fakeModel(page);
  fake.down = true;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await begin(page);
  const act = await openAct(page);
  const box = act.getByRole('searchbox', { name: 'What do you do?' });
  // Typing searches the tree straight away.
  await box.fill('have a shower');
  await expect(act.getByRole('list').getByRole('button').first()).toHaveAccessibleName(/^Take a shower/);
  // Or the narrator is asked; with the model down, words decide, and nothing happens until "Do it".
  await act.getByRole('button', { name: /^Ask the narrator/ }).click();
  await expect(page.getByText('"have a shower": Take a shower (20 min)?')).toBeVisible();
  await expect(page.locator('header').first()).toContainText('18:00');
  await shot(page, 'm13-do');
  await page.getByRole('button', { name: 'Do it' }).click();
  await expect(page.locator('header').first()).toContainText('18:20');
  await expect(page.getByRole('button', { name: 'Do it' })).toHaveCount(0);
  // Nothing fits: said plainly.
  const again = await openAct(page);
  await again.getByRole('searchbox', { name: 'What do you do?' }).fill('fly to the moon');
  await expect(again.getByText('Nothing you can do here fits. Try other words.')).toBeVisible();
  await again.getByRole('button', { name: /^Ask the narrator/ }).click();
  await expect(page.getByText('Nothing you can do here fits "fly to the moon".')).toBeVisible();
  expect(errors).toEqual([]);
});

test('say what you do with a model: it picks from the real list (M13)', async ({ page }) => {
  const fake = await fakeModel(page);
  fake.reply = (body) => {
    const name = (body.response_format as { json_schema?: { name?: string } } | undefined)?.json_schema?.name;
    if (name !== 'pick') return JSON.stringify({ say: 'Hello.', tone: 'neutral', intent: 'chat', do: 'none', wish: '', heard: 'chat' });
    const list = body.messages.at(-1)!.content;
    const line = list.split('\n').find((l) => /^\d+\. Watch TV/.test(l))!;
    return JSON.stringify({ pick: Number(line.split('.')[0]) });
  };
  await begin(page);
  const act = await openAct(page);
  await act.getByRole('searchbox', { name: 'What do you do?' }).fill('something mindless on the screen');
  await act.getByRole('button', { name: /^Ask the narrator/ }).click();
  await expect(page.getByText('"something mindless on the screen": Watch TV (1 h)?')).toBeVisible();
  await shot(page, 'm13-do-model');
  await page.getByRole('button', { name: 'Never mind' }).click();
  await expect(page.getByRole('button', { name: 'Do it' })).toHaveCount(0);
});
