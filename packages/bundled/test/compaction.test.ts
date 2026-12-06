import { describe, expect, it } from 'vitest';
import { Game, loadMods, MINUTES_PER_DAY, Rng, type GameEvent } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const start = (seed: number) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });

/** Random but needs-aware play until `days` have passed, calling `daily` at each new day. */
function play(g: Game, seed: number, days: number, daily?: (day: number) => void) {
  const bot = new Rng([seed, 5, 5, 5]);
  let day = 0;
  while (g.world.time < days * MINUTES_PER_DAY) {
    const opts = g.options().filter((o) => o.enabled && !o.input && o.minutes <= 8 * 60);
    const low = ['need.food', 'need.energy', 'need.hygiene'].some((n) => g.stat('player', n) < 30);
    const pool = low ? opts.filter((o) => ['Needs', 'Travel', 'Shop'].includes(o.category)) : opts;
    g.perform(bot.pick(pool.length ? pool : opts).key);
    const d = Math.floor(g.world.time / MINUTES_PER_DAY);
    if (d !== day) {
      day = d;
      daily?.(d);
    }
  }
}

const storyKey = (e: GameEvent) => `${e.seq}|${e.type}|${JSON.stringify(e.data)}`;

describe('log compaction', () => {
  it('60 days of play keep fewer than 15k events and replay to the live world after every compaction', { timeout: 60_000 }, () => {
    const g = start(9);
    let compactions = 0;
    play(g, 9, 60, () => {
      if (g.compact()) {
        compactions++;
        expect(Game.replay(content, g.log).world).toEqual(g.world);
      }
    });
    expect(compactions).toBeGreaterThan(10);
    expect(g.log.length).toBeLessThan(15000);
    expect(g.runtimeProblems).toEqual([]);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('keeps every story event forever and the recent window whole', { timeout: 60_000 }, () => {
    const live = start(4);
    const twin = start(4);
    play(live, 4, 12, () => live.compact());
    play(twin, 4, 12);
    expect(live.world).toEqual(twin.world);
    const kept = new Set(live.log.map(storyKey));
    for (const e of twin.log) if (!twin.isNoise(e)) expect(kept.has(storyKey(e)), e.type).toBe(true);
    // Everything from the last two days is still there, noise included.
    const recent = twin.log.filter((e) => e.t >= twin.world.time - 2 * MINUTES_PER_DAY);
    for (const e of recent.slice(5)) expect(kept.has(storyKey(e)), `${e.type} @${e.t}`).toBe(true);
    // Seqs stay strictly increasing.
    for (let i = 1; i < live.log.length; i++) expect(live.log[i]!.seq).toBeGreaterThan(live.log[i - 1]!.seq);
  });

  it('a compacted game saves, loads, plays on and replays', () => {
    const g = start(6);
    play(g, 6, 8, () => g.compact());
    const { game } = Game.load(content, JSON.parse(JSON.stringify(g.save())));
    expect(game.world).toEqual(g.world);
    play(game, 6, 10, () => game.compact());
    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });

  it('does nothing until enough is foldable', () => {
    const g = start(2);
    g.advance(MINUTES_PER_DAY);
    expect(g.compact()).toBeNull();
    expect(g.compact({ keepMinutes: 60, minFold: 10 })).not.toBeNull();
  });

  it('refuses to compact when replay cannot rebuild the world, and says why', () => {
    const g = start(3);
    play(g, 3, 5);
    // Something changed the world outside the event log (a bug, or a mod that is no longer loaded).
    g.world.flags.sneaky = true;
    const before = g.log.length;
    expect(g.compact()).toBeNull();
    expect(g.log.length).toBe(before);
    expect(g.runtimeProblems.at(-1)).toMatchObject({ where: 'compaction' });
  });
});
