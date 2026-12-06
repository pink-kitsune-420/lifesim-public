import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, SLOTS, weekdayOf, type SaveFile } from '@lifesim/engine';
import { learningOf } from '@lifesim/mod-learning';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-602: night classes, driving lessons and a driving test, certificates that unlock jobs.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const start = (seed = 1) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const opt = (g: Game, action: string, variant?: string) =>
  g.options().find((o) => o.actionId === action && (variant === undefined || o.variant === variant));
const fresh = { 'need.food': 90, 'need.energy': 90, 'need.hygiene': 90, 'need.fun': 90, 'need.social': 90, money: 2000 };
const car = (g: Game) => {
  g.setFlag('player', 'vehicles', [{ uid: 'c1', kind: 'car', at: g.char('player').location }]);
  return g.options().find((o) => o.actionId === 'core-life.travel' && o.variant?.startsWith('car:'));
};

/** Lessons until the test is allowed, then the test until passed. Returns the number of tries. */
function learnToDrive(g: Game): number {
  let d = Math.floor(g.world.time / MINUTES_PER_DAY) + 1;
  for (let i = 0; i < 30 && g.char('player').flags.drivingLicence !== true; i++, d++) {
    if (weekdayOf(day(d, 12)) === 6) continue; // closed Sundays
    until(g, day(d, 10));
    g.emit('stats.set', { who: 'player', values: fresh });
    g.emit('move', { who: 'player', to: 'eastfield.driving' });
    const exam = opt(g, 'learning.exam', 'driving-test');
    if (exam?.enabled) g.perform(exam.key);
    else g.perform(opt(g, 'learning.lesson', 'driving-lessons')!.key);
  }
  return learningOf(g, 'player').exams['driving-test']?.tries ?? 0;
}

describe('learning', () => {
  it('enrolment finishing inside the admission window announces the class you can still attend', () => {
    const g = start();
    until(g, day(0, 18, 40));
    g.setStats('player', fresh);
    g.emit('move', { who: 'player', to: 'northgate.college' });
    g.perform(opt(g, 'learning.enrol', 'bookkeeping')!.key);
    expect(g.log.filter((e) => e.type === 'narrate').at(-1)?.data.text).toContain('join now');
    const attend = opt(g, 'learning.attend', 'bookkeeping')!;
    expect(attend).toMatchObject({ enabled: true, minutes: 125 });
    g.perform(attend.key);
    expect(g.world.time).toBe(day(0, 21));
  });
  it('a new game starts without a licence: lessons, then a test, then you can drive', () => {
    const g = start();
    until(g, day(0, 10));
    expect(g.char('player').flags.drivingLicence ?? null).toBeNull();
    expect(car(g)?.reason).toBe("You don't have a driving licence.");
    expect(JSON.stringify(g.panels(SLOTS.you, { viewer: 'player' }))).toContain('No driving licence yet.');
    g.emit('stats.set', { who: 'player', values: fresh });
    g.emit('move', { who: 'player', to: 'eastfield.driving' });
    expect(opt(g, 'learning.exam', 'driving-test')?.reason).toBe('Needs driving level 4.');
    const lesson = opt(g, 'learning.lesson', 'driving-lessons');
    expect(lesson).toMatchObject({ enabled: true, label: 'Take a driving lesson (€35.00)', minutes: 60 });
    const tries = learnToDrive(g);
    expect(g.char('player').flags.drivingLicence).toBe(true);
    expect(tries).toBeGreaterThanOrEqual(1);
    expect(g.memoriesOf('player').some((m) => /driving test/i.test(m.text))).toBe(true);
    expect(car(g)?.enabled).toBe(true);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
    expect(g.runtimeProblems).toEqual([]);
  });

  it('the driving test is a real test: about half pass first time at the minimum, and a fail means waiting to retake', () => {
    let passed = 0;
    let sawRetake = false;
    for (let seed = 1; seed <= 40; seed++) {
      const g = start(seed);
      until(g, day(1, 10));
      g.emit('stats.set', { who: 'player', values: { ...fresh, 'skill.driving': 40 } });
      g.emit('move', { who: 'player', to: 'eastfield.driving' });
      g.perform(opt(g, 'learning.exam', 'driving-test')!.key);
      if (g.char('player').flags.drivingLicence === true) passed++;
      else if (!sawRetake) {
        sawRetake = true;
        expect(opt(g, 'learning.exam', 'driving-test')?.reason).toMatch(/^You can retake the test on /);
        until(g, day(4, 10));
        g.emit('move', { who: 'player', to: 'eastfield.driving' });
        expect(opt(g, 'learning.exam', 'driving-test')?.enabled).toBe(true);
      }
    }
    expect(passed).toBeGreaterThanOrEqual(12);
    expect(passed).toBeLessThanOrEqual(28);
    expect(sawRetake).toBe(true);
  });

  it('a night class: sessions at fixed times, a certificate at the end, and a job it unlocks', () => {
    const g = start();
    until(g, day(0, 10));
    g.emit('stats.set', { who: 'player', values: { ...fresh, 'skill.computing': 20 } });
    g.emit('move', { who: 'player', to: 'northgate.office' });
    expect(opt(g, 'work.apply', 'city.bookkeeper')?.reason).toBe('Needs a bookkeeping certificate.');

    g.emit('move', { who: 'player', to: 'northgate.college' });
    until(g, day(0, 18));
    const enrol = opt(g, 'learning.enrol', 'bookkeeping');
    expect(enrol?.label).toBe('Enrol: Bookkeeping, Mon/Wed 19:00–21:00 (8 sessions, €120.00)');
    g.perform(enrol!.key);
    expect(opt(g, 'learning.enrol', 'bookkeeping')).toBeUndefined();
    expect(opt(g, 'learning.attend', 'bookkeeping')?.reason).toBe('Next class: Mon 19:00.');
    let sessions = 0;
    for (let d = 0; d < 35 && !g.char('player').flags['cert:bookkeeping']; d++) {
      if (![0, 2].includes(weekdayOf(day(d, 12)))) continue;
      until(g, day(d, 18, 55));
      g.emit('stats.set', { who: 'player', values: fresh });
      g.emit('move', { who: 'player', to: 'northgate.college' });
      const attend = opt(g, 'learning.attend', 'bookkeeping');
      expect(attend?.enabled, `day ${d}: ${attend?.reason}`).toBe(true);
      g.perform(attend!.key);
      sessions++;
    }
    expect(sessions).toBe(8);
    expect(g.char('player').flags['cert:bookkeeping']).toBe(true);
    expect(g.stat('player', 'skill.computing')).toBeGreaterThan(25);
    expect(JSON.stringify(g.panels(SLOTS.you, { viewer: 'player' }))).toContain('Bookkeeping certificate');
    // The next weekday morning, at the office.
    let next = Math.floor(g.world.time / MINUTES_PER_DAY) + 1;
    while (weekdayOf(day(next, 12)) > 4) next++;
    until(g, day(next, 10));
    g.emit('move', { who: 'player', to: 'northgate.office' });
    const apply = opt(g, 'work.apply', 'city.bookkeeper');
    expect(apply?.enabled, apply?.reason).toBe(true);
    expect(g.runtimeProblems).toEqual([]);
  });

  it('enrolling needs the fee; lessons need the school open', () => {
    const g = start();
    until(g, day(0, 18));
    g.emit('stats.set', { who: 'player', values: { ...fresh, money: 50 } });
    g.emit('move', { who: 'player', to: 'northgate.college' });
    expect(opt(g, 'learning.enrol', 'bookkeeping')?.reason).toBe("You can't afford it.");
    until(g, day(0, 21));
    g.emit('move', { who: 'player', to: 'eastfield.driving' });
    expect(opt(g, 'learning.lesson', 'driving-lessons')?.reason).toBe('Closed.');
  });

  it('older saves get the college and the driving school, and keep their licence', () => {
    const g = start(4);
    until(g, day(0, 10));
    const save = JSON.parse(JSON.stringify(g.save())) as SaveFile;
    for (const list of [save.mods, save.world.mods]) list.find((m) => m.id === 'city')!.version = '0.6.0';
    delete save.world.places['northgate.college'];
    delete save.world.places['eastfield.driving'];
    save.world.characters.player!.flags.drivingLicence = true;
    const { game, migrated } = Game.load(content, save);
    expect(migrated.some((m) => m.startsWith('Linden City 0.6.0 → 0.7.0'))).toBe(true);
    expect(game.world.places['northgate.college']?.tags).toContain('college');
    expect(game.world.places['eastfield.driving']?.tags).toContain('driving-school');
    expect(game.char('player').flags.drivingLicence).toBe(true);
    game.advance(MINUTES_PER_DAY);
    expect(game.runtimeProblems).toEqual([]);
  });
});
