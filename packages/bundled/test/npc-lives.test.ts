import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, type SaveFile } from '@lifesim/engine';
import { computeMood, MONEY } from '@lifesim/mod-core-life';
import { NPCS } from '@lifesim/mod-city';
import { buildSceneCard } from '@lifesim/mod-ai-dialogue';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-401: residents live coarse lives (needs, money, mood) off-screen and in full detail next to the player.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const start = (seed = 1) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const NEEDS = ['need.food', 'need.energy', 'need.hygiene', 'need.fun', 'need.social'];

describe('coarse NPC lives', () => {
  it('a year on three seeds: money stays plausible, nobody starves, moods are ordinary', () => {
    for (const seed of [1, 2, 3]) {
      const g = start(seed);
      const money: Record<string, number[]> = {};
      const moods: Record<string, number[]> = {};
      for (let d = 1; d <= 365; d++) {
        until(g, day(d, 12));
        if (d % 7 === 0) g.compact();
        for (const n of NPCS) {
          (money[n.id] ??= []).push(g.stat(n.id, MONEY));
          (moods[n.id] ??= []).push(computeMood(g, n.id));
          expect(g.stat(n.id, 'need.food'), `${n.id} food on day ${d}, seed ${seed}`).toBeGreaterThan(0);
        }
      }
      for (const n of NPCS) {
        const m = money[n.id]!;
        expect(Math.min(...m), `${n.id} money, seed ${seed}`).toBeGreaterThanOrEqual(0);
        expect(m.at(-1)!, `${n.id} final money, seed ${seed}`).toBeLessThanOrEqual(n.money.savings + 52 * n.money.income);
        // Not a one-way slide: money goes up in some weeks.
        const weekly = m.filter((_, i) => i % 7 === 0);
        expect(
          weekly.some((v, i) => i > 0 && v > weekly[i - 1]!),
          `${n.id} never gains, seed ${seed}`,
        ).toBe(true);
        const mean = moods[n.id]!.reduce((a, b) => a + b, 0) / 365;
        expect(mean, `${n.id} mood, seed ${seed}`).toBeGreaterThanOrEqual(35);
        expect(mean, `${n.id} mood, seed ${seed}`).toBeLessThanOrEqual(90);
      }
      expect(g.runtimeProblems).toEqual([]);
    }
    // Three years of a whole town: long on a busy machine, and speed is not what this is about.
  }, 180_000);

  it('full detail next to the player, coarse elsewhere', () => {
    const g = start();
    until(g, day(0, 9));
    expect(g.char('mara').location).toBe('oldtown.cafe');
    expect(g.char('mara').lod).toBe('abstract');
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    g.advance(15);
    expect(g.char('mara').lod).toBe('full');
    expect(g.char('jonas').lod).toBe('full');
    g.emit('move', { who: 'player', to: 'riverside.flat' });
    g.advance(15);
    expect(g.char('mara').lod).toBe('abstract');
  });

  it('both levels of detail tell the same story: a day beside Mara vs a day away', () => {
    const near = start();
    const far = start();
    for (const g of [near, far]) until(g, day(0, 6, 45));
    // Follow Mara around all day in one game (not into her home: homes are hidden); stay home in the other.
    // A meal can land on a 15-minute tick in one and on the hour in the other, so compare the day's hourly averages.
    let fullTicks = 0;
    const sums = { near: {} as Record<string, number>, far: {} as Record<string, number> };
    for (let t = day(0, 6, 45); t < day(0, 21); t += 15) {
      near.emit('move', { who: 'player', to: near.char('mara').location });
      near.advance(15);
      far.advance(15);
      if (near.char('mara').lod === 'full') fullTicks++;
      if (near.world.time % 60 === 0)
        for (const n of NEEDS) {
          sums.near[n] = (sums.near[n] ?? 0) + near.stat('mara', n);
          sums.far[n] = (sums.far[n] ?? 0) + far.stat('mara', n);
        }
    }
    expect(fullTicks).toBeGreaterThan(20);
    for (const n of NEEDS) expect(Math.abs(sums.near[n]! - sums.far[n]!) / 14, n).toBeLessThanOrEqual(6);
    expect(Math.abs(near.stat('mara', MONEY) - far.stat('mara', MONEY))).toBeLessThanOrEqual(10);
  });

  it('a night nurse sleeps by day', () => {
    const g = start();
    // Monday night shift 19:00-07:30, home by 08:00, asleep 08:00-17:00.
    until(g, day(1, 8, 30));
    const tired = g.stat('nina', 'need.energy');
    until(g, day(1, 15, 30));
    expect(g.stat('nina', 'need.energy')).toBeGreaterThan(tired + 40);
  });

  it('short of money: meals at home, never below zero', () => {
    const g = start();
    g.emit('stats.set', { who: 'mara', values: { [MONEY]: 5 } });
    until(g, day(4, 3));
    expect(g.stat('mara', MONEY)).toBeGreaterThanOrEqual(0);
    expect(g.stat('mara', 'need.food')).toBeGreaterThan(20);
  });

  it('replays exactly', () => {
    const g = start(2);
    until(g, day(3, 12));
    g.emit('move', { who: 'player', to: 'oldtown.pub' });
    until(g, day(3, 23));
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('the scene card says how they are when it shows', () => {
    const g = start();
    until(g, day(0, 12));
    g.emit('stats.set', { who: 'mara', values: { 'need.energy': 12, 'need.food': 20 } });
    expect(buildSceneCard(g, 'mara', 'player').text).toContain("\nYou're exhausted and hungry.\n");
    g.emit('stats.set', { who: 'mara', values: { 'need.energy': 80, 'need.food': 80 } });
    expect(buildSceneCard(g, 'mara', 'player').text).not.toMatch(/You're (tired|exhausted|hungry|starving)/);
  });
});

describe('city 0.1 saves', () => {
  it('migrate: residents get their savings, budgets and sleep, and keep living', () => {
    const g = start(4);
    until(g, day(0, 10));
    const save = JSON.parse(JSON.stringify(g.save())) as SaveFile;
    for (const list of [save.mods, save.world.mods]) list.find((m) => m.id === 'city')!.version = '0.1.0';
    for (const c of Object.values(save.world.characters)) {
      if (c.isPlayer) continue;
      delete c.flags.budget;
      delete c.flags.sleep;
      c.stats = {};
    }
    const { game, warnings, migrated } = Game.load(content, save);
    expect(warnings).toEqual([]);
    expect(migrated.some((m) => m.startsWith('Linden City 0.1.0 → 0.2.0'))).toBe(true);
    const nina = NPCS.find((n) => n.id === 'nina')!;
    expect(game.stat('nina', MONEY)).toBe(nina.money.savings);
    expect(game.char('nina').flags.sleep).toEqual({ from: 8, to: 17 });
    game.advance(2 * MINUTES_PER_DAY);
    expect(game.runtimeProblems).toEqual([]);
    expect(Game.replay(game.content, game.log).world).toEqual(game.world);
  });
});
