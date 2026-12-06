import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, type PlayerSpec } from '@lifesim/engine';
import { backgroundsOf } from '@lifesim/mod-core-life';
import { getJob, jobsRegistry, type JobState } from '@lifesim/mod-work';
import { buildSceneCard } from '@lifesim/mod-ai-dialogue';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-702: the character creator. A background, traits and looks that make for a different life from day one.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const fresh = { 'need.food': 90, 'need.energy': 90, 'need.hygiene': 90, 'need.fun': 90, 'need.social': 90 };
const start = (spec: Partial<PlayerSpec> = {}, seed = 1) =>
  Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24, ...spec } });
const job = (g: Game) => getJob(g, 'player') as JobState | undefined;

/**
 * The same simple policy for every background: without a job, apply where your best skill counts most (best pay
 * first); with one, turn up rested for each shift.
 */
function firstWeek(g: Game): { hiredOn?: number } {
  let hiredOn: number | undefined;
  const reg = jobsRegistry(g);
  for (let d = 0; d < 7; d++) {
    const st = job(g);
    if (st) {
      const def = reg.require(st.id);
      const wd = (d % 7) as number;
      const s = def.shifts.find((x) => x.days.includes(wd));
      if (s && g.world.time <= day(d, 0) + s.from - 30) {
        until(g, day(d, 0) + s.from - 30);
        g.emit('stats.set', { who: 'player', values: fresh });
        g.emit('move', { who: 'player', to: def.placeId });
        until(g, day(d, 0) + s.from);
        const o = g.options().find((x) => x.actionId === 'work.shift');
        if (o?.enabled) g.perform(o.key);
      }
      continue;
    }
    until(g, day(d, 10));
    g.emit('stats.set', { who: 'player', values: fresh });
    const offers = [];
    for (const place of new Set(reg.all().map((j) => j.placeId))) {
      g.emit('move', { who: 'player', to: place });
      for (const o of g.options().filter((x) => x.actionId === 'work.apply' && x.enabled)) offers.push({ o, def: reg.require(o.variant!), place });
    }
    offers.sort((a, b) => g.stat('player', b.def.skill ?? '') - g.stat('player', a.def.skill ?? '') || b.def.wagePerHour - a.def.wagePerHour);
    for (const { def, place } of offers) {
      g.emit('move', { who: 'player', to: place });
      const o = g.options().find((x) => x.actionId === 'work.apply' && x.variant === def.id);
      if (o?.enabled) g.perform(o.key);
      if (job(g)) {
        hiredOn = d;
        break;
      }
    }
  }
  until(g, day(7, 8));
  return { hiredOn };
}
const canDrive = (g: Game) => {
  g.setFlag('player', 'vehicles', [{ uid: 'c1', kind: 'car', at: g.char('player').location }]);
  return g.options().find((o) => o.actionId === 'core-life.travel' && o.variant?.startsWith('car:'))?.enabled === true;
};

describe('the character creator', () => {
  it('the city offers backgrounds, each with its own money', () => {
    expect(
      backgroundsOf(start())
        .all()
        .map((b) => b.id),
    ).toEqual(['city.fresh-start', 'city.back-home', 'city.hospitality', 'city.bookkeeper', 'city.student']);
    expect(start({ background: 'city.bookkeeper' }).stat('player', 'money')).toBe(1100);
    expect(start({ background: 'city.student' }).stat('player', 'money')).toBe(260);
    expect(start().stat('player', 'money')).toBe(640);
    // Difficulty still applies on top.
    const hard = Game.create(content, 'city.new-in-town', {
      seed: 1,
      player: { name: 'Alex', pronouns: 'they', age: 24, background: 'city.bookkeeper' },
      options: { 'core-life.difficulty': 'hard' },
    });
    expect(hard.stat('player', 'money')).toBe(550);
    expect(hard.log.some((e) => e.type === 'narrate' && /You have €550\.00/.test(e.data.text))).toBe(true);
  });

  it('two backgrounds, the same player policy: clearly different first weeks', () => {
    const cook = start({ background: 'city.hospitality' });
    const clerk = start({ background: 'city.bookkeeper' });
    const a = firstWeek(cook);
    const b = firstWeek(clerk);
    expect(job(cook)?.id).toBe('city.barista');
    expect(a.hiredOn).toBeLessThanOrEqual(3);
    // An office job (bookkeeper, or office assistant if the bookkeeping post turned them down).
    expect(jobsRegistry(clerk).require(job(clerk)!.id)).toMatchObject({ placeId: 'northgate.office', skill: 'skill.computing' });
    expect(b.hiredOn).toBeLessThanOrEqual(3);
    // Different pay, money, skills and papers after the same week.
    const wage = (g: Game) => jobsRegistry(g).require(job(g)!.id).wagePerHour;
    expect(wage(cook)).not.toBe(wage(clerk));
    expect(cook.stat('player', 'skill.service')).toBeGreaterThan(clerk.stat('player', 'skill.service'));
    expect(clerk.stat('player', 'skill.computing')).toBeGreaterThan(cook.stat('player', 'skill.computing'));
    expect(Math.abs(cook.stat('player', 'money') - clerk.stat('player', 'money'))).toBeGreaterThan(300);
    // Only the bookkeeper is even offered the bookkeeping post.
    const post = (spec: Partial<PlayerSpec>) => {
      const g = start(spec);
      until(g, day(0, 10));
      g.emit('move', { who: 'player', to: 'northgate.office' });
      return g.options().find((o) => o.actionId === 'work.apply' && o.variant === 'city.bookkeeper');
    };
    expect(post({ background: 'city.bookkeeper' })?.enabled).toBe(true);
    expect(post({ background: 'city.hospitality' })?.reason).toBe('Needs a bookkeeping certificate.');
    expect(canDrive(clerk)).toBe(true);
    expect(canDrive(cook)).toBe(false);
    // Each first morning says something different.
    const intro = (g: Game) => g.log.filter((e) => e.type === 'narrate' && e.t < day(0, 8)).map((e) => e.data.text as string);
    expect(intro(cook).join(' ')).toMatch(/Jonas/);
    expect(intro(clerk).join(' ')).toMatch(/certificate/);
    for (const g of [cook, clerk]) {
      expect(Game.replay(g.content, g.log).world).toEqual(g.world);
      expect(g.runtimeProblems).toEqual([]);
    }
  });

  it('back home: you can text old friends on day one; a fresh start can not', () => {
    const text = (g: Game) => {
      until(g, day(0, 10));
      g.emit('stats.set', { who: 'player', values: fresh });
      return g.options().find((o) => o.actionId === 'social.text' && o.variant === 'mara');
    };
    expect(text(start({ background: 'city.back-home' }))?.enabled).toBe(true);
    expect(text(start())).toBeUndefined();
  });

  it('traits: at most two, no opposites, and they change how you grow', () => {
    expect(start({ traits: ['shy', 'outgoing', 'sporty'] }).char('player').traits).toEqual(['shy', 'sporty']);
    expect(start({ traits: ['bookish', 'sporty'] }).char('player').traits).toEqual(['bookish']);
    expect(start({ traits: ['made-up', 'friendly'] }).char('player').traits).toEqual(['friendly']);
    // The same workout: sporty gains more fitness.
    const gym = (traits: string[]) => {
      const g = start({ traits });
      until(g, day(0, 10));
      g.emit('stats.set', { who: 'player', values: { ...fresh, money: 500 } });
      g.emit('move', { who: 'player', to: 'northgate.gym' });
      const before = g.stat('player', 'skill.fitness');
      const o = g.options().find((x) => x.actionId === 'core-life.workout');
      expect(o?.enabled, o?.reason).toBe(true);
      g.perform(o!.key);
      return g.stat('player', 'skill.fitness') - before;
    };
    expect(gym(['sporty'])).toBeCloseTo(gym([]) * 1.3, 1);
    // Outgoing people get lonely faster.
    const lonely = (traits: string[]) => {
      const g = start({ traits });
      until(g, day(0, 9));
      const before = g.stat('player', 'need.social');
      g.advance(180);
      return before - g.stat('player', 'need.social');
    };
    expect(lonely(['outgoing'])).toBeGreaterThan(lonely([]) * 1.2);
    expect(lonely(['shy'])).toBeLessThan(lonely([]));
  });

  it('looks: strangers see you as you chose', () => {
    const g = start({ appearance: { hair: 'long-red', look: 'glasses' } });
    expect(g.char('player').descriptor).toBe('someone with long red hair and round glasses');
    expect(g.displayName('mara', 'player')).toBe('someone with long red hair and round glasses');
    until(g, day(0, 9));
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    const card = buildSceneCard(g, 'mara', 'player');
    expect(card.text).toContain('someone with long red hair and round glasses');
    // Unknown keys fall back to the first option rather than failing.
    expect(start({ appearance: { hair: '<script>', look: 'nope' } }).char('player').descriptor).toBe(
      'someone with short dark hair and a denim jacket',
    );
  });
});
