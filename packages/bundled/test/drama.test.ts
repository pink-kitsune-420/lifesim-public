import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, Rng, type ModDefinition } from '@lifesim/engine';
import { DRAMA_FLAT, fireDrama, isNotable, SITUATION_FLAT, type DramaDef } from '@lifesim/mod-drama';
import { getJob } from '@lifesim/mod-work';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-405: the drama manager keeps life from going flat: life events when nothing notable has happened, with cooldowns.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const start = (seed = 1) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const defs = (): DramaDef[] => content.customRegistry<DramaDef>('drama')!.all();
const dramas = (g: Game) =>
  g.log.filter((e) => e.type === 'drama.event').map((e) => ({ id: e.data.id as string, valence: e.data.valence as string, t: e.t }));

/** A month of random play, like the headless bot: what a player who wanders around does. */
function randomMonth(seed: number): Game {
  const g = start(seed);
  const bot = new Rng([seed, 3, 3, 3]);
  while (g.world.time < 30 * MINUTES_PER_DAY) {
    const opts = g.options().filter((o) => o.enabled && !o.input && o.minutes <= 8 * 60);
    const low = ['need.food', 'need.energy', 'need.hygiene'].some((n) => g.stat('player', n) < 30);
    const pool = low ? opts.filter((o) => ['Needs', 'Travel', 'Shop'].includes(o.category)) : opts;
    const pick = bot.pick(pool.length ? pool : opts);
    g.perform(pick.key);
    if (g.world.time % MINUTES_PER_DAY < pick.minutes) g.compact();
  }
  return g;
}

describe('drama manager', () => {
  it('30 days of random play: never 3 days without something notable, and life events never back to back', () => {
    for (const seed of [1, 2, 3]) {
      const g = randomMonth(seed);
      const notable = g.log.filter((e) => isNotable(e, g.world)).map((e) => e.t);
      const times = [g.log[0]!.t, ...notable, g.world.time];
      let gap = 0;
      for (let i = 1; i < times.length; i++) gap = Math.max(gap, times[i]! - times[i - 1]!);
      expect(gap / 60, `seed ${seed}: longest quiet stretch in hours`).toBeLessThan(72);
      const d = dramas(g);
      for (let i = 1; i < d.length; i++) expect(d[i]!.t - d[i - 1]!.t, `seed ${seed}`).toBeGreaterThanOrEqual(MINUTES_PER_DAY);
      // Each one came after a flat stretch: a day and a half for a fixed event, a day for someone from the player's own
      // life (T-1601). A follow-up comes back when it is due (T-1602).
      const events = g.log.filter((e) => e.type === 'drama.event');
      for (const ev of events) {
        if (ev.data.follow) continue;
        const flat = ev.data.personal ? SITUATION_FLAT : DRAMA_FLAT;
        const before = notable.filter((t) => t < ev.t && t > ev.t - flat);
        expect(before, `seed ${seed}: ${ev.data.id} at ${ev.t}`).toEqual([]);
      }
      expect(g.runtimeProblems).toEqual([]);
    }
  }, 180_000);

  it('an idle month: events respect their own cooldowns', () => {
    const g = start(4);
    until(g, day(30, 21));
    const d = dramas(g);
    expect(d.length).toBeGreaterThan(5);
    for (const def of defs()) {
      const at = d.filter((x) => x.id === def.id).map((x) => x.t);
      for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!, def.id).toBeGreaterThanOrEqual(def.cooldownDays * MINUTES_PER_DAY);
    }
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('the tension curve: a struggling player mostly gets relief, a thriving one mostly trouble', () => {
    const share = (setup: (g: Game) => void) => {
      let good = 0;
      let all = 0;
      // Enough lives that one lucky or unlucky one doesn't decide it.
      for (const seed of [5, 6, 7, 8, 9, 10]) {
        const g = start(seed);
        // Hold the state all day (needs decay, and a mood that slips below "thriving" by the afternoon is ordinary).
        for (let h = 0; h < 60 * 24; h++) {
          setup(g);
          g.advance(60);
        }
        for (const x of dramas(g)) {
          all++;
          if (x.valence === 'good') good++;
        }
      }
      return good / all;
    };
    const low = { 'need.fun': 10, 'need.social': 10, 'need.food': 30 };
    expect(share((g) => g.emit('stats.set', { who: 'player', values: { ...low, money: 40 } }))).toBeGreaterThanOrEqual(0.6);
    const high = { 'need.fun': 95, 'need.social': 95, 'need.food': 95, 'need.energy': 95, 'need.hygiene': 95 };
    expect(share((g) => g.emit('stats.set', { who: 'player', values: { ...high, money: 2000 } }))).toBeLessThanOrEqual(0.4);
  }, 180_000);

  it('a burst pipe: no shower at home until it is fixed the next day', () => {
    const g = start();
    until(g, day(1, 10));
    g.emit('move', { who: 'player', to: 'riverside.flat' });
    g.emit('stats.set', { who: 'player', values: { 'need.hygiene': 20 } });
    const shower = () => g.options().find((o) => o.actionId === 'core-life.shower');
    expect(shower()?.enabled).toBe(true);
    fireDrama(g, 'burst-pipe');
    // Still listed, with the reason (disabled options say why).
    expect(shower()?.enabled).toBe(false);
    expect(shower()?.reason).toBe('The shower is out of order.');
    until(g, day(2, 12));
    g.emit('stats.set', { who: 'player', values: { 'need.hygiene': 20 } });
    expect(shower()?.enabled).toBe(true);
  });

  it('a layoff only happens to someone with a job, and ends it', () => {
    const g = start();
    const layoff = defs().find((d) => d.id === 'layoff')!;
    expect(layoff.eligible(g)).toBe(false);
    g.emit('flag.set', { who: 'player', key: 'job', value: { id: 'city.barista', since: 0, performance: 60, missed: 0, owed: 50, done: [] } });
    expect(layoff.eligible(g)).toBe(true);
    const money = g.stat('player', 'money');
    fireDrama(g, 'layoff');
    expect(getJob(g, 'player')).toBeNull();
    expect(g.stat('player', 'money')).toBe(money + 50);
  });

  it('B-004: a layoff never lands mid-shift, and a shift whose job vanished ends cleanly', () => {
    // A test mod that forces the layoff at 09:00, in the middle of a 07:00-13:00 barista shift.
    let eligibleThen: boolean | undefined;
    const forcer: ModDefinition = {
      id: 'zz-layoff',
      name: 'Test: layoff at nine',
      version: '0.0.0',
      requires: { drama: '*' },
      setup(api) {
        api.system({
          id: 'zz-layoff',
          every: MINUTES_PER_DAY,
          offset: hm(9),
          run(game) {
            if (!getJob(game, 'player')) return;
            eligibleThen = content.customRegistry<DramaDef>('drama')!.get('layoff')!.eligible(game);
            fireDrama(game, 'layoff');
          },
        });
      },
    };
    const forced = loadMods([...BUNDLED_MODS, forcer], [...DEFAULT_MODS, 'zz-layoff']).content;
    const g = Game.create(forced, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
    until(g, day(0, 7));
    g.emit('flag.set', { who: 'player', key: 'job', value: { id: 'city.barista', since: 0, performance: 60, missed: 0, owed: 0, done: [] } });
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    g.emit('stats.set', { who: 'player', values: { 'need.energy': 90, 'need.food': 90, 'need.hygiene': 90 } });
    const shift = g.options().find((o) => o.actionId === 'work.shift');
    expect(shift?.enabled, shift?.reason).toBe(true);
    g.perform(shift!.key);
    expect(eligibleThen).toBe(false);
    expect(getJob(g, 'player')).toBeNull();
    expect(g.world.characters.player!.flags.shiftStart ?? null).toBeNull();
    expect(g.runtimeProblems).toEqual([]);
    // And someone in great standing isn't the one they let go.
    const h = start();
    h.emit('flag.set', { who: 'player', key: 'job', value: { id: 'city.barista', since: 0, performance: 85, missed: 0, owed: 0, done: [] } });
    expect(
      defs()
        .find((d) => d.id === 'layoff')!
        .eligible(h),
    ).toBe(false);
  });
});
