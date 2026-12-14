import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, type Character } from '@lifesim/engine';
import { allFacts, AXES, driftOf, type Bond } from '@lifesim/mod-social';
import { buildSceneCard } from '@lifesim/mod-ai-dialogue';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-402: residents' relationships with each other drift off-screen, and every change has a reason in the log.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const start = (seed = 1) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const bonds = (g: Game) => g.log.filter((e) => e.type === 'social.bond').map((e) => ({ ...(e.data as Bond), t: e.t }));
const both = (g: Game, a: string, b: string, axes: Record<string, number>) => {
  for (const [x, y] of [
    [a, b],
    [b, a],
  ] as const) {
    g.setRelFlag(x, y, 'knowsName', true);
    g.relate(x, y, axes);
  }
};

describe('NPCs with each other', () => {
  it('after 60 days, relationships have changed for reasons the log shows (5 seeds)', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const g = start(seed);
      for (let d = 1; d <= 60; d++) {
        until(g, day(d, 5));
        g.compact();
      }
      const changes = bonds(g).filter((b) => b.kind !== 'met');
      expect(changes.length, `seed ${seed}`).toBeGreaterThan(0);
      const perKind: Record<string, number> = {};
      for (const b of changes) {
        perKind[b.kind] = (perKind[b.kind] ?? 0) + 1;
        expect(b.reason.length, `${b.kind} ${b.a}/${b.b}`).toBeGreaterThan(10);
        if (b.kind === 'friends' || b.kind === 'couple') {
          // "after N good conversations": the record backs the number.
          const n = Number(/after (\d+) good/.exec(b.reason)?.[1]);
          expect(n, b.reason).toBeGreaterThan(0);
          expect(driftOf(g, b.a, b.b)!.good).toBeGreaterThanOrEqual(n);
        }
      }
      for (const [kind, n] of Object.entries(perKind)) expect(n, `seed ${seed}: ${kind}`).toBeLessThanOrEqual(6);
      // Flags agree with the last bond of each pair.
      const last = new Map<string, (typeof changes)[number]>();
      for (const b of changes) last.set([b.a, b.b].sort().join('|'), b);
      for (const b of last.values()) {
        if (b.kind === 'friends') expect(g.rel(b.a, b.b).flags.friends).toBe(true);
        if (b.kind === 'couple') expect(g.rel(b.b, b.a).flags.partner).toBe(true);
        if (b.kind === 'breakup') expect(g.rel(b.a, b.b).flags.partner).toBeUndefined();
      }
      expect(g.runtimeProblems).toEqual([]);
    }
  });

  it('Sam and Nina barely see each other, and break up within 60 days', () => {
    for (const seed of [1, 2, 3]) {
      const g = start(seed);
      expect(g.rel('sam', 'nina').flags.partner).toBe(true);
      expect(buildSceneCard(g, 'sam', 'player').text).toContain("You're in a relationship with Nina Petrova.");
      until(g, day(60, 5));
      const split = bonds(g).find((b) => b.kind === 'breakup' && [b.a, b.b].sort().join() === 'nina,sam');
      expect(split, `seed ${seed}`).toBeDefined();
      expect(split!.reason).toMatch(/barely saw each other/);
      expect(g.rel('nina', 'sam').flags.partner).toBeUndefined();
      expect(g.memoriesOf('nina', 'sam').some((m) => /broke up/.test(m.text))).toBe(true);
      expect(allFacts(g).some((f) => /^(Sam Rivera and Nina Petrova|Nina Petrova and Sam Rivera) broke up\.$/.test(f.text))).toBe(true);
      expect(buildSceneCard(g, 'sam', 'player').text).not.toContain("You're in a relationship");
    }
  });

  it('two single adults who keep spending evenings together become a couple', () => {
    const g = start();
    both(g, 'mara', 'elif', { [AXES.familiarity]: 60, [AXES.affection]: 60, [AXES.attraction]: 40 });
    // Evenings at the pub, as arranged (routines honour appointments).
    for (let d = 1; d <= 30 && !g.rel('mara', 'elif').flags.partner; d++) {
      for (const who of ['mara', 'elif']) g.setFlag(who, 'appointment', { place: 'oldtown.pub', from: day(d, 19), until: day(d, 22) });
      until(g, day(d, 22));
    }
    const couple = bonds(g).find((b) => b.kind === 'couple');
    expect(couple).toMatchObject({ kind: 'couple' });
    expect(couple!.reason).toMatch(/at The Copper Kettle/);
    expect(g.rel('mara', 'elif').flags.partner).toBe(true);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('never with anyone under 18', () => {
    const g = start();
    const kid: Character = {
      id: 'kid',
      name: 'Lea Kim',
      descriptor: 'a teenager with headphones',
      pronouns: 'she',
      age: 17,
      lod: 'abstract',
      location: 'oldtown.pub',
      homeId: 'riverside.homes',
      stats: {},
      inventory: {},
      conditions: {},
      traits: ['friendly'],
      routine: [],
      flags: {},
    };
    // Adults-only sim: a minor can never be added through events, so inject one directly to prove this guard still fails closed.
    g.world.characters.kid = structuredClone(kid);
    both(g, 'mara', 'kid', { [AXES.familiarity]: 60, [AXES.affection]: 60, [AXES.attraction]: 60 });
    expect(g.axis('mara', 'kid', AXES.attraction)).toBeLessThanOrEqual(0);
    let together = 0;
    for (let d = 1; d <= 20; d++) {
      for (const who of ['mara', 'kid']) g.setFlag(who, 'appointment', { place: 'oldtown.pub', from: day(d, 19), until: day(d, 22) });
      until(g, day(d, 22));
      together = driftOf(g, 'mara', 'kid')?.good ?? 0;
    }
    // They did spend the evenings talking; it just never became anything else.
    expect(together).toBeGreaterThan(10);
    expect(bonds(g).some((b) => b.kind === 'couple' && [b.a, b.b].includes('kid'))).toBe(false);
    expect(g.rel('mara', 'kid').flags.partner).toBeUndefined();
    expect(g.axis('mara', 'kid', AXES.attraction)).toBeLessThanOrEqual(0);
  });

  it('a tense pair in bad moods falls out, and the reason names the arguments', () => {
    const g = start();
    until(g, day(1, 9));
    both(g, 'priya', 'viktor', { [AXES.tension]: 15 });
    for (let d = 1; d <= 20 && !bonds(g).some((b) => b.kind === 'fell-out'); d++) {
      until(g, day(d, 9));
      for (let h = 0; h < 8; h++) {
        for (const who of ['priya', 'viktor']) g.emit('stats.set', { who, values: { 'need.fun': 5, 'need.social': 5, 'need.energy': 25 } });
        g.advance(60);
      }
    }
    const out = bonds(g).find((b) => b.kind === 'fell-out' && [b.a, b.b].sort().join() === 'priya,viktor');
    expect(out).toBeDefined();
    expect(out!.reason).toMatch(/\d+ arguments?, the last at Halden & Co\./);
    expect(g.rel('priya', 'viktor').flags.friends).toBeUndefined();
  });
});
