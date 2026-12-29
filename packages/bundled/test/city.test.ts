import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, Rng } from '@lifesim/engine';
import { getJob, type JobState } from '@lifesim/mod-work';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

const load = (mods = DEFAULT_MODS) => loadMods(BUNDLED_MODS, mods).content;
const start = (seed = 1, mods = DEFAULT_MODS) =>
  Game.create(load(mods), 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });

/** Let time pass until an absolute game time. */
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const go = (g: Game, placeId: string) => {
  const r = g.perform(`core-life.travel||walk:${placeId}`);
  expect(r.ok, r.reason).toBe(true);
};
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);

describe('bundled mods', () => {
  it('load cleanly in dependency order', () => {
    const { content, resolution } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
    expect(content.problems).toEqual([]);
    const order = resolution.order.map((m) => m.id);
    expect(order.sort()).toEqual([
      'activities',
      'ai',
      'ai-dialogue',
      'animals',
      'aspirations',
      'augments',
      'bank',
      'building',
      'city',
      'combat',
      'core-life',
      'crafting',
      'diary',
      'drama',
      'drawing',
      'drones',
      'factions',
      'farming',
      'firearms',
      'fishing',
      'foraging',
      'governments',
      'health',
      'home',
      'industry',
      'infection',
      'internet',
      'jail',
      'learning',
      'magic',
      'phone',
      'power',
      'scavenging',
      'social',
      'spacecraft',
      'story',
      'style',
      'timber',
      'transport',
      'water',
      'weather',
      'work',
    ]);
    for (const m of resolution.order) {
      for (const dep of [...Object.keys(m.requires ?? {}), ...Object.keys(m.optional ?? {})]) {
        expect(resolution.order.findIndex((x) => x.id === dep)).toBeLessThan(resolution.order.indexOf(m));
      }
    }
  });

  it('the city runs without the optional weather mod', () => {
    const g = start(1, ['city']);
    expect(g.content.mods.map((m) => m.id)).not.toContain('weather');
    expect(g.world.flags.weather).toBeUndefined();
    go(g, 'oldtown.cafe');
    expect(g.player.location).toBe('oldtown.cafe');
  });
});

describe('New in town', () => {
  it('starts Monday 07:30 at home with ten residents where their routines put them', () => {
    const g = start();
    expect(g.world.time).toBe(hm(7, 30));
    expect(g.player.location).toBe('riverside.flat');
    expect(Object.values(g.world.characters).filter((c) => !c.isPlayer)).toHaveLength(10);
    expect(g.char('mara').location).toBe('oldtown.cafe');
    expect(g.char('tom').location).toBe('oldtown.homes');
    expect(g.world.flags.weather).toBeTruthy();
  });

  it('residents follow their weekly routines, including shifts past midnight', () => {
    const g = start();
    until(g, day(0, 8, 15));
    expect(g.char('greta').location).toBe('riverside.park');
    until(g, day(0, 14, 15));
    expect(g.char('mara').location).toBe('riverside.park');
    until(g, day(1, 0, 30));
    expect(g.char('tom').location).toBe('oldtown.pub');
    expect(g.char('nina').location).toBe('northgate.hospital');
    until(g, day(1, 2));
    expect(g.char('tom').location).toBe('oldtown.homes');
  });

  it('travel takes time; buying and ordering cost money and apply effects', () => {
    const g = start();
    const t0 = g.world.time;
    go(g, 'oldtown.cafe');
    expect(g.world.time - t0).toBeGreaterThanOrEqual(20);
    const cash = g.stat('player', 'money');
    expect(g.perform('core-life.buy||coffee').ok).toBe(true);
    expect(g.stat('player', 'money')).toBeCloseTo(cash - 3.2);
    expect(g.hasCondition('player', 'caffeinated')).toBe(true);
  });

  it('strangers become people with names once you introduce yourself', () => {
    const g = start(3);
    go(g, 'oldtown.cafe');
    expect(g.displayName('player', 'mara')).toBe('a barista with paint on her fingers');
    expect(g.perform('social.introduce|mara|').ok).toBe(true);
    expect(g.displayName('player', 'mara')).toBe('Mara Kovač');
    expect(g.memoriesOf('mara', 'player')[0]!.text).toMatch(/Met Alex/);
    expect(g.options().some((o) => o.actionId === 'social.introduce' && o.target === 'mara')).toBe(false);
    const ask = g.options().find((o) => o.actionId === 'social.ask-life' && o.target === 'mara');
    expect(ask?.enabled).toBe(false);
  });

  it('work: a shift pays on Friday; missing shifts gets you fired', () => {
    const g = start();
    g.setFlag('player', 'job', { id: 'city.barista', since: 0, performance: 60, missed: 0, owed: 0, done: [] });
    until(g, day(1, 6, 15));
    g.setStats('player', { 'need.energy': 90, 'need.food': 80 }); // slept, had breakfast
    go(g, 'oldtown.cafe');
    const shift = g.options().find((o) => o.actionId === 'work.shift')!;
    expect(shift.enabled, shift.reason).toBe(true);
    g.perform(shift.key);
    expect(g.world.time).toBe(day(1, 13));
    const owed = getJob(g, 'player')!.owed;
    expect(owed).toBeCloseTo(6 * 12.5, 0);
    const before = g.stat('player', 'money');
    until(g, day(4, 18, 15));
    expect(g.stat('player', 'money')).toBeGreaterThanOrEqual(before + owed - 0.01);
    // Days 2-4 were missed (Wednesday, Thursday, Friday) -> fired on the third.
    expect(getJob(g, 'player')).toBeNull();
    expect(g.log.some((e) => e.type === 'narrate' && /letting you go/.test(e.data.text))).toBe(true);
  });

  it('rent is charged on Mondays from the second week; arrears are remembered', () => {
    const g = start();
    // Measure the charge itself: other things (a life event, say) can move money during the week.
    until(g, day(7, 8, 45));
    const before = g.stat('player', 'money');
    until(g, day(7, 9, 15));
    expect(g.stat('player', 'money')).toBeLessThan(before - 195 + 1);
    g.setStats('player', { money: 10 });
    until(g, day(14, 9, 15));
    expect(g.world.flags.rent).toMatchObject({ debt: 195, missed: 1 });
    expect(g.memoriesOf('player').some((m) => /rent/.test(m.text))).toBe(true);
  });
});

describe('a week of random play', () => {
  for (const seed of [11, 22, 33]) {
    it(`seed ${seed}: no crashes, sane stats, log replays to the same world`, () => {
      const g = start(seed);
      const bot = new Rng([seed, 2, 3, 4]);
      let actions = 0;
      while (g.world.time < 7 * MINUTES_PER_DAY) {
        const opts = g.options().filter((o) => o.enabled && !o.input && o.minutes <= 10 * 60);
        // Prefer needs when they get low, otherwise anything.
        const low = ['need.food', 'need.energy', 'need.hygiene'].some((n) => g.stat('player', n) < 30);
        const pool = low ? opts.filter((o) => o.category === 'Needs' || o.category === 'Travel' || o.category === 'Shop') : opts;
        const pick = bot.pick(pool.length ? pool : opts);
        const r = g.perform(pick.key);
        expect(r.ok, `${pick.key}: ${r.reason}`).toBe(true);
        actions++;
      }
      expect(actions).toBeGreaterThan(30);
      expect(g.runtimeProblems).toEqual([]);
      for (const c of Object.values(g.world.characters)) {
        for (const [k, v] of Object.entries(c.stats)) expect(Number.isFinite(v), `${c.id}.${k}`).toBe(true);
      }
      expect(Game.replay(g.content, g.log).world).toEqual(g.world);
      const job = g.player.flags.job as unknown as JobState | undefined;
      if (job) expect(job.performance).toBeGreaterThanOrEqual(0);
    });
  }
});

describe('age guard in the city', () => {
  it('attraction never moves between the player and a minor, whatever social does', () => {
    const g = start(3);
    const teen = { ...g.char('elif'), id: 'kid', name: 'Kid', age: 16 };
    // Adults-only sim: a minor can never be added through events, so inject one directly to prove this guard still fails closed.
    g.world.characters.kid = structuredClone(teen);
    g.relate('kid', 'player', { 'rel.attraction': 20, 'rel.affection': 5 });
    expect(g.axis('kid', 'player', 'rel.attraction')).toBe(0);
    expect(g.axis('kid', 'player', 'rel.affection')).toBe(5);
    expect(g.content.stats.get('rel.attraction')!.romantic).toBe(true);
  });
});
