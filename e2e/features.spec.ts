import { expect, test } from './fixtures';
import type { Locator, Page } from '@playwright/test';

// T-1406 (M14's gate): every feature is within two clicks of the main screen, at 1280 and 390 px, and the pages under
// Me › Life within three. Each entry says what to click from the scene and what shows that the feature is there.
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/screens/${name}-${test.info().project.name}.png`, animations: 'disabled' });

type Step = (page: Page) => Locator;
const meButton: Step = (p) => p.locator('[data-hub-btn="character"]');
const deviceButton: Step = (p) => p.locator('[data-hub-btn="device"]');
const settingsButton: Step = (p) => p.locator('[data-hub-btn="settings"]');
const sectionBtn =
  (id: string): Step =>
  (p) =>
    p.locator(`[data-profile-section="${id}"]:visible, [data-rail-section="${id}"]:visible, .mobile-tabs [data-section="${id}"]:visible`).first();
/** A page under Me › Life. */
const life = (id: string): Step[] => [meButton, sectionBtn('life'), (p) => pause(p).locator(`[data-life-tab="${id}"]:visible`)];
const deviceApp =
  (id: string): Step =>
  (p) =>
    p.locator(`dialog.device-backdrop [data-device-app="${id}"]`);
const act: Step = (p) => p.getByRole('button', { name: 'All actions…', exact: true });
const branch =
  (label: string): Step =>
  (p) =>
    p.getByRole('dialog', { name: 'What do you do?' }).locator(`button[data-branch-label="${label}"]`);
const pause: Step = (p) => p.getByRole('dialog', { name: /, paused$/ });
const phone: Step = (p) => p.locator('dialog.device-backdrop');
const actPop: Step = (p) => p.getByRole('dialog', { name: 'What do you do?' });

const FEATURES: { name: string; clicks: Step[]; within?: number; shows: (page: Page) => Locator }[] = [
  { name: 'what matters now', clicks: [], shows: (p) => p.getByRole('list', { name: 'Now' }).getByRole('button').first() },
  {
    name: 'time, weather, mood and money',
    clicks: [],
    // A phone's top bar has room for the clock; how you feel is on the Me page.
    shows: (p) => (p.viewportSize()!.width > 1120 ? p.getByRole('banner').getByText('Feeling') : p.getByTestId('topbar-clock')),
  },
  {
    name: "what's new",
    clicks: [deviceButton],
    shows: (p) => phone(p).getByRole('region', { name: 'Today at a glance' }),
  },
  {
    name: 'needs, feelings, skills, things you carry',
    clicks: [meButton],
    shows: (p) => pause(p).getByRole('region', { name: 'You', exact: true }),
  },
  { name: 'goals', clicks: life('goals'), within: 3, shows: (p) => pause(p).getByText(/Pick up to 3 long-term goals/) },
  {
    name: 'people you know and messages',
    clicks: [deviceButton, deviceApp('messages')],
    shows: (p) =>
      phone(p)
        .getByText(/Messages|Conversations|You haven't messaged/)
        .first(),
  },
  {
    name: 'journal',
    clicks: life('journal'),
    within: 3,
    shows: (p) =>
      pause(p)
        .getByText(/What you'll remember|Diary|Memories/)
        .first(),
  },
  {
    name: 'money and rent',
    clicks: life('money'),
    within: 3,
    shows: (p) =>
      pause(p)
        .getByText(/due Monday 09:00/)
        .first(),
  },
  { name: 'your job and work you could get', clicks: life('jobs'), within: 3, shows: (p) => pause(p).getByText('Work you could get') },
  { name: 'saves, settings and mods', clicks: [settingsButton], shows: (p) => pause(p).getByRole('button', { name: 'Save a copy' }) },
  { name: 'everything you can do, searched', clicks: [act], shows: (p) => actPop(p).getByRole('searchbox', { name: 'What do you do?' }) },
  { name: 'places to go', clicks: [act, branch('Go')], shows: (p) => actPop(p).getByRole('button', { name: /^Old Town Where you are/ }) },
  { name: 'what this place offers, and not yet', clicks: [act], shows: (p) => actPop(p).getByRole('button', { name: /^Not yet/ }) },
  {
    name: 'pinning a shortcut',
    clicks: [act, (p) => actPop(p).getByRole('button', { name: 'Edit pins' })],
    shows: (p) => actPop(p).getByRole('button', { name: /^Pin / }).first(),
  },
  { name: 'everyone here', clicks: [act, branch('People')], shows: (p) => actPop(p).getByRole('button', { name: /^Talk to a barista/ }) },
  {
    name: 'the place',
    clicks: [(p) => p.getByRole('button', { name: 'Bean & Bloom', exact: true })],
    shows: (p) => p.getByRole('dialog', { name: 'Bean & Bloom' }),
  },
  {
    name: 'someone here',
    clicks: [
      (p) =>
        p
          .getByRole('region', { name: 'People here' })
          .getByRole('button', { name: /^Inspect / })
          .first(),
    ],
    shows: (p) => p.getByRole('dialog').getByRole('button', { name: /^Make small talk/ }),
  },
  {
    name: 'talking to someone',
    clicks: [(p) => p.getByRole('region', { name: 'People here' }).getByRole('button', { name: /^Talk to a barista/ })],
    shows: (p) => p.getByRole('dialog', { name: /Talking with/ }),
  },
  {
    name: 'a need that matters',
    clicks: [(p) => p.getByRole('button', { name: /^Food: hungry/ })],
    shows: (p) => p.getByRole('dialog', { name: /^Food: hungry/ }),
  },
];

test('every feature within two clicks of the main screen (T-1406)', async ({ page, fake }) => {
  fake.down = true;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.evaluate(() => {
    type G = { emit(t: string, d: object): void; advance(m: number): void };
    type S = { newGame(s: string, p: object, seed?: number): void; game: G; version: number };
    const session = (globalThis as unknown as { lifesim: { session: S } }).lifesim.session;
    session.newGame('city.new-in-town', { name: 'Robin', pronouns: 'they', age: 27 }, 1);
    session.game.emit('move', { who: 'player', to: 'oldtown.cafe' });
    session.game.advance(60);
    session.game.emit('stats.set', { who: 'player', values: { 'need.food': 25 } });
    session.version++;
  });
  await expect(page.getByRole('heading', { name: 'Bean & Bloom' })).toBeVisible();
  const reached: string[] = [];
  for (const f of FEATURES) {
    expect(f.clicks.length, f.name).toBeLessThanOrEqual(f.within ?? 2);
    for (const click of f.clicks) await click(page).first().click();
    await expect(f.shows(page).first(), f.name).toBeVisible();
    reached.push(f.name);
    if (f.name === "what's new") await shot(page, 'm14-pause');
    if (f.name === 'money and rent') await shot(page, 'm14-pause-money');
    // Back to the scene.
    const devClose = phone(page).locator('.dev-close-btn');
    if (await devClose.count()) await devClose.click();
    const talk = page.getByRole('dialog', { name: /Talking with/ });
    if (await talk.count()) await talk.getByRole('button', { name: 'Leave' }).click();
    for (let i = 0; i < 3 && (await page.getByRole('dialog').count()); i++) await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  expect(reached).toHaveLength(FEATURES.length);
  expect(errors).toEqual([]);
});
