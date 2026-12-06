import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, SLOTS, weekdayOf } from '@lifesim/engine';
import { currentShift, getJob, jobsRegistry, type JobState } from '@lifesim/mod-work';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-601: careers. Work well and you move up: raises, promotions, better shifts.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const start = (seed = 1) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const fresh = { 'need.food': 90, 'need.energy': 90, 'need.hygiene': 90, 'need.fun': 90, 'need.social': 90, money: 1000 };
const hire = (g: Game, id: string) =>
  g.emit('flag.set', { who: 'player', key: 'job', value: { id, since: g.world.time, performance: 60, missed: 0, owed: 0, done: [] } });
const job = (g: Game) => getJob(g, 'player') as JobState;

/** Turn up rested and on time for every shift (or tired, for the sloppy worker) until `last`. */
function work(g: Game, last: number, opts: { tired?: boolean } = {}): void {
  for (let d = Math.floor(g.world.time / MINUTES_PER_DAY); d <= last; d++) {
    // Read the job on the day itself: a Friday review can have changed it.
    if (g.world.time < day(d, 0)) until(g, day(d, 0));
    const st = job(g);
    if (!st) return;
    const def = jobsRegistry(g).require(st.id);
    // The first shift today (they all start and end the same day).
    const s = def.shifts.find((x) => x.days.includes(weekdayOf(day(d, 12))));
    if (!s) continue;
    if (g.world.time > day(d, 0, 0) + s.from - 30) continue;
    until(g, day(d, 0) + s.from - 30);
    g.emit('stats.set', { who: 'player', values: opts.tired ? { ...fresh, 'need.energy': 15 } : fresh });
    g.emit('move', { who: 'player', to: def.placeId });
    until(g, day(d, 0) + s.from);
    const o = g.options().find((x) => x.actionId === 'work.shift');
    expect(o?.enabled, `day ${d}: ${o?.reason}`).toBe(true);
    expect(currentShift(def, g.world.time)).not.toBeNull();
    g.perform(o!.key);
  }
}

describe('careers', () => {
  it('a barista who works well becomes shift lead, then assistant manager', () => {
    const g = start();
    until(g, day(0, 6));
    hire(g, 'city.barista');
    work(g, 100);
    const steps = g.log
      .filter((e) => e.type === 'narrate' && e.data.tag !== 'recap' && /promot/i.test(e.data.text))
      .map((e) => Math.floor(e.t / MINUTES_PER_DAY));
    expect(job(g).id).toBe('city.cafe-manager');
    expect(steps.length).toBe(2);
    expect(steps[0]!).toBeLessThanOrEqual(45);
    const titles = g
      .memoriesOf('player')
      .filter((m) => m.kind === 'career')
      .map((m) => m.text);
    expect(titles.some((t) => /shift lead/i.test(t))).toBe(true);
    expect(titles.some((t) => /assistant manager/i.test(t))).toBe(true);
    // Better hours and better pay.
    const reg = jobsRegistry(g);
    expect(reg.require('city.cafe-manager').wagePerHour).toBeGreaterThan(reg.require('city.barista').wagePerHour);
    expect(reg.require('city.cafe-manager').shifts[0]!.from).toBeGreaterThan(reg.require('city.barista').shifts[0]!.from);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
    expect(g.runtimeProblems).toEqual([]);
  });

  it('four good weeks earn a 5% raise, paid at the new rate', () => {
    const g = start();
    until(g, day(0, 6));
    hire(g, 'city.warehouse-picker');
    g.emit('stats.set', { who: 'player', values: { 'skill.fitness': 10 } });
    // Already a strong worker, but not yet long enough for team leader (28 days).
    g.emit('flag.set', { who: 'player', key: 'job', value: { ...job(g), performance: 80 } });
    work(g, 27);
    expect(job(g).id).toBe('city.warehouse-picker');
    expect(job(g).raise).toBeCloseTo(0.05, 5);
    expect(g.log.some((e) => e.type === 'narrate' && /raise/i.test(e.data.text))).toBe(true);
    // Friday's shift was before the review: old rate. Monday's is at the new one.
    expect(job(g).owed).toBeCloseTo(8 * 14, 2);
    work(g, 28);
    expect(job(g).owed).toBeCloseTo(8 * 14 + 8 * 14 * 1.05, 2);
  });

  it('a worker who turns up exhausted every day stays where they are, and the panel says what it takes', () => {
    const g = start();
    until(g, day(0, 6));
    hire(g, 'city.barista');
    work(g, 60, { tired: true });
    expect(job(g).id).toBe('city.barista');
    const panel = JSON.stringify(g.panels(SLOTS.jobs, { viewer: 'player' }).find((p) => p.id === 'work.job'));
    expect(panel).toMatch(/Next: Shift lead/);
    expect(panel).toMatch(/standing great/);
  });

  it('a late shift on review day is paid in full, and the promotion carries the pay over', () => {
    const g = start();
    until(g, day(4, 6)); // Friday
    hire(g, 'city.kitchen-helper');
    // Everything a promotion needs.
    g.emit('stats.set', { who: 'player', values: { 'skill.cooking': 25 } });
    g.emit('flag.set', { who: 'player', key: 'job', value: { ...job(g), since: -30 * MINUTES_PER_DAY, performance: 90 } });
    work(g, 4); // 17:00-23:00
    expect(job(g).id).toBe('city.kitchen-helper');
    expect(job(g).owed).toBeCloseTo(6 * 11.2, 2);
    until(g, day(5, 1));
    expect(job(g)).toMatchObject({ id: 'city.line-cook' });
    expect(job(g).owed).toBeCloseTo(6 * 11.2, 2);
    expect(g.runtimeProblems).toEqual([]);
  });

  it('you apply to the bottom rung; the others are promotions', () => {
    const g = start();
    until(g, day(0, 9));
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    const offered = g
      .options()
      .filter((o) => o.actionId === 'work.apply')
      .map((o) => o.variant);
    expect(offered).toEqual(['city.barista']);
  });
});
