import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY } from '@lifesim/engine';
import { carryLimit } from '@lifesim/mod-core-life';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const start = (seed = 1) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const opt = (g: Game, action: string, variant?: string) =>
  g.options().find((o) => o.actionId === action && (variant === undefined || o.variant === variant));
const narrated = (g: Game, from: number) =>
  g.log
    .slice(from)
    .filter((e) => e.type === 'narrate')
    .map((e) => e.data.text as string);

describe('core-life', () => {
  // B-007: "Morning light finds you" after sleeping 14:00-21:00.
  it('the waking line fits the time of day you wake up', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const g = start(seed);
      until(g, day(0, 14));
      g.emit('move', { who: 'player', to: g.player.homeId! });
      g.emit('stats.set', { who: 'player', values: { 'need.energy': 10, 'need.food': 90, 'need.hygiene': 90 } });
      const sleep = opt(g, 'core-life.sleep', 'full')!;
      expect(sleep.enabled).toBe(true);
      const from = g.log.length;
      g.perform(sleep.key);
      const hour = (g.world.time % MINUTES_PER_DAY) / 60;
      expect(hour).toBeGreaterThanOrEqual(18);
      const lines = narrated(g, from).join(' ');
      expect(lines, `seed ${seed}`).not.toMatch(/morning/i);
    }
  });

  it('waking in the morning can still say so', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      const g = start(seed);
      until(g, day(0, 23));
      g.emit('move', { who: 'player', to: g.player.homeId! });
      g.emit('stats.set', { who: 'player', values: { 'need.energy': 10 } });
      const from = g.log.length;
      g.perform(opt(g, 'core-life.sleep', 'full')!.key);
      for (const l of narrated(g, from)) seen.add(l);
    }
    expect([...seen].some((l) => /morning/i.test(l))).toBe(true);
  });

  // B-008: groceries bought ~70 times in a row until the money ran out.
  it('buy stops at what you can carry, and says why', () => {
    const g = start(1);
    until(g, day(0, 10));
    g.emit('move', { who: 'player', to: 'riverside.market' });
    g.emit('stats.set', { who: 'player', values: { money: 1000 } });
    const groceries = () => opt(g, 'core-life.buy', 'groceries')!;
    expect(groceries()).toBeDefined();
    const limit = carryLimit(content.items.require('groceries'));
    expect(limit).toBeGreaterThan(1);
    expect(limit).toBeLessThanOrEqual(8);
    const had = g.has('player', 'groceries');
    for (let i = had; i < limit; i++) {
      expect(groceries().enabled, `buy #${i + 1}`).toBe(true);
      g.perform(groceries().key);
    }
    expect(g.has('player', 'groceries')).toBe(limit);
    expect(groceries().enabled).toBe(false);
    expect(groceries().reason).toMatch(/carry/i);
    // Served things aren't carried: a coffee at the café is limited by appetite, not hands.
    expect(carryLimit(content.items.require('coffee'))).toBe(Infinity);
  });

  it('furniture is bulky: one at a time', () => {
    expect(carryLimit(content.items.require('sofa'))).toBe(1);
  });
});
