import { Game, loadMods, type Id } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { groundPiles } from '@lifesim/mod-core-life';
import { describe, expect, it } from 'vitest';
import {
  ammoLeft,
  ARCHERY,
  ARMOUR,
  arrive,
  beginBout,
  boutOf,
  chanceOf,
  endBout,
  LAUNCHERS,
  loose,
  makeReady,
  resolveShot,
  setGap,
  shotTrouble,
  STRAW,
  styleById,
  styleTrouble,
  switchStyle,
  type ShotIn,
} from '../src';

const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS));
const start = (seed = 5) => Game.create(content, 'aldermere.cottage', { seed, player: { name: 'Wren', pronouns: 'she', age: 27 } });
const go = (g: Game, who: Id, to: Id) => g.emit('move', { who, to });
function out(seed = 5, foe = 'corbin'): Game {
  const g = start(seed);
  while (g.world.time % 1440 < 600) g.advance(15);
  g.emit('option.set', { id: 'combat.violence', value: 'real' });
  go(g, g.player.id, 'withybrook.spinney');
  go(g, foe, 'withybrook.spinney');
  return g;
}
const armed = (g: Game, weapon = 'longbow', bundle = 'sheaf-of-arrows', style = 'bow') => {
  g.give(g.player.id, weapon, 1);
  g.give(g.player.id, bundle, 1);
  g.setFlag(g.player.id, 'fightingStyle', style);
};
const launcher = (id: string) => LAUNCHERS.find((w) => w.id === id)!.shoots!;
const piece = (id: string) => ARMOUR.find((a) => a.id === id)!;
const shot = (over: Partial<ShotIn> = {}): ShotIn => ({
  launcher: launcher('longbow'),
  aim: 'thrust',
  gap: 12,
  skill: 60,
  draw: 1,
  steady: 1,
  light: 1,
  moving: 0,
  cover: 0,
  guard: 'none',
  timing: 0.5,
  legs: 1,
  shield: null,
  worn: [],
  rolls: [0.1, 0.5, 0.3, 0.6],
  ...over,
});

describe('a shot', () => {
  it('is likelier to hit the nearer, stiller, plainer and better lit they are, and the better you are', () => {
    const base = chanceOf(shot());
    for (const harder of [
      { gap: 30 },
      { skill: 10 },
      { moving: 1 },
      { cover: 0.7 },
      { light: 0.5 },
      { steady: 0.3 },
      { draw: 0.3 },
      { aim: 'high' as const },
    ])
      expect(chanceOf(shot(harder)), JSON.stringify(harder)).toBeLessThan(base * 0.9);
    // Right in front of you hardly anyone misses, and nobody hits much across a field on their first day.
    expect(chanceOf(shot({ gap: 2, skill: 0 }))).toBeGreaterThan(0.9);
    expect(chanceOf(shot({ gap: 30, skill: 0 }))).toBeLessThan(0.15);
    expect(chanceOf(shot({ gap: 20, skill: 90 }))).toBeGreaterThan(0.6);
  });

  it('is stopped by a shield in the right place, and by nothing else that is held', () => {
    const shield = piece('round-shield');
    expect(resolveShot(shot({ shield, guard: 'shield-high' })).outcome).toBe('blocked');
    expect(resolveShot(shot({ shield, guard: 'shield-high', aim: 'low' })).outcome).toBe('landed');
    expect(resolveShot(shot({ shield: null, guard: 'shield-high' })).outcome).toBe('landed');
  });

  it('can be stepped out of the way of from far off, and hardly at all from close by', () => {
    const roll = [0.1, 0.42, 0.3, 0.6] as const;
    expect(resolveShot(shot({ gap: 25, skill: 100, guard: 'step', timing: 1, rolls: roll })).outcome).toBe('missed');
    expect(resolveShot(shot({ gap: 3, guard: 'step', timing: 1, rolls: roll })).outcome).toBe('landed');
  });

  it('goes through cloth, and is slowed a great deal by mail over padding', () => {
    const bare = resolveShot(shot());
    const mailed = resolveShot(shot({ worn: [piece('mail-shirt'), piece('padded-coat')] }));
    expect(bare.kind).toBe('pierce');
    expect(bare.severity).toBeGreaterThanOrEqual(2);
    expect(mailed.severity).toBeLessThanOrEqual(1);
    expect(resolveShot(shot({ draw: 0.2 })).through).toBeLessThan(bare.through * 0.6);
  });
});

describe('shooting in a fight', () => {
  it('takes a bow and something to shoot with it, and the cord off the bundle', () => {
    const g = out();
    const me = g.player.id;
    const bow = styleById(g, 'bow');
    expect(styleTrouble(g, me, bow, true)).toMatch(/nothing to fight/);
    expect(styleTrouble(g, me, bow, false)).toBeNull();
    g.give(me, 'longbow', 1);
    expect(styleTrouble(g, me, bow, true)).toMatch(/left to shoot/);
    g.give(me, 'sheaf-of-arrows', 1);
    expect(styleTrouble(g, me, bow, true)).toBeNull();
    expect(ammoLeft(g, me, 'arrow')).toBe(12);
    g.setFlag(me, 'fightingStyle', 'bow');
    const b = beginBout(g, me, 'corbin', 0, true);
    expect(b).toMatchObject({ gap: 14, you: { weapon: 'longbow', loaded: true, ammo: 12 } });
    expect(g.player.inventory).toMatchObject({ arrow: 12 });
    expect(g.has(me, 'sheaf-of-arrows')).toBe(0);
  });

  it('uses up an arrow a shot, and leaves the good ones on the ground afterwards', () => {
    const g = out();
    armed(g);
    beginBout(g, g.player.id, 'corbin', 0, true);
    let shots = 0;
    for (let i = 0; i < 8 && boutOf(g.world); i++) {
      const s = loose(g, 'you', 'low', 1, 8);
      if (!s) break;
      shots++;
      const b = arrive(g, s, 'shield-high', 0.5, { gap: 14 });
      if (b?.winner) break;
    }
    expect(shots).toBeGreaterThan(1);
    expect(g.has(g.player.id, 'arrow')).toBe(12 - shots);
    const lying = boutOf(g.world)!.spent?.of.arrow ?? 0;
    expect(lying).toBeGreaterThan(0);
    endBout(g, 'won', 'yields');
    const pile = groundPiles(g).find((p) => p.items.some((i) => i.id === 'arrow'))!;
    expect(pile).toMatchObject({ place: 'withybrook.spinney', items: [{ id: 'arrow', qty: lying }] });
    expect(g.has(g.player.id, 'arrow')).toBe(12 - shots);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('has to span a crossbow between shots, and a bow not', () => {
    const g = out();
    armed(g, 'crossbow', 'case-of-bolts', 'crossbow');
    beginBout(g, g.player.id, 'corbin', 0, true);
    expect(shotTrouble(g, 'you')).toBeNull();
    expect(loose(g, 'you', 'thrust')).toBeTruthy();
    expect(shotTrouble(g, 'you')).toMatch(/spanned/);
    expect(loose(g, 'you', 'thrust')).toBeNull();
    const before = boutOf(g.world)!.you.breath;
    expect(makeReady(g, 'you')).toBe(true);
    expect(boutOf(g.world)!.you.breath).toBeLessThan(before);
    expect(shotTrouble(g, 'you')).toBeNull();
    const b = out(6);
    armed(b);
    beginBout(b, b.player.id, 'corbin', 0, true);
    expect(loose(b, 'you', 'thrust')).toBeTruthy();
    expect(shotTrouble(b, 'you')).toBeNull();
  });

  it('is no use up close, and sword and shield are there to change to', () => {
    const g = out();
    armed(g);
    g.give(g.player.id, 'arming-sword', 1);
    beginBout(g, g.player.id, 'corbin', 0, true);
    setGap(g, 1.3);
    expect(shotTrouble(g, 'you')).toMatch(/close/);
    expect(switchStyle(g, 'sword-and-shield')).toBeNull();
    expect(boutOf(g.world)!.you).not.toHaveProperty('ammo');
    // Neither shoots, and they are within reach: distance is over with.
    expect(boutOf(g.world)!.gap).toBeUndefined();
  });

  it('is played a turn at a time from a menu: they come on, and you shoot until they are there', () => {
    const g = out();
    armed(g);
    expect(g.perform('combat.fight||corbin').ok).toBe(true);
    const can = (key: string) => g.options(g.player.id, { action: 'combat.move' }).find((o) => o.key === `combat.move||${key}`)!;
    expect(can('thrust')).toMatchObject({ enabled: true, label: expect.stringContaining('Body') });
    expect(can('load')).toBeUndefined();
    const gaps: number[] = [];
    for (let i = 0; i < 3 && boutOf(g.world)?.gap !== undefined; i++) {
      gaps.push(boutOf(g.world)!.gap!);
      g.perform('combat.move||thrust');
    }
    expect(gaps[1]).toBeLessThan(gaps[0]!);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('with only a sword, you have to get there first, under fire', () => {
    const g = out(9, 'sib');
    g.give(g.player.id, 'arming-sword', 1);
    g.setFlag(g.player.id, 'fightingStyle', 'sword-and-shield');
    beginBout(g, g.player.id, 'sib', 0, true);
    expect(boutOf(g.world)!.them).toMatchObject({ weapon: 'hunting-bow', ammo: 10 });
    const swing = () => g.options(g.player.id, { action: 'combat.move' }).find((o) => o.key === 'combat.move||high')!;
    expect(swing()).toMatchObject({ enabled: false, reason: 'Too far away.' });
    let turns = 0;
    while (boutOf(g.world)?.gap !== undefined && !swing().enabled && turns++ < 12) g.perform('combat.move||close');
    // Got there, or got shot trying.
    if (!boutOf(g.world)) return;
    expect(turns).toBeGreaterThan(1);
    g.perform('combat.move||high');
    // Close to, the bow goes down and the staff comes up.
    if (boutOf(g.world)) expect(['quarterstaff', 'hunting-bow']).toContain(boutOf(g.world)!.them.weapon);
  });

  it('teaches archery at the butts, for longer than a straw man teaches the sword', () => {
    const g = start();
    while (g.world.time % 1440 < 600) g.advance(15);
    go(g, g.player.id, 'castle.yard');
    g.setFlag(g.player.id, 'fightingStyle', 'bow');
    const learn = () => {
      const was = g.stat(g.player.id, ARCHERY);
      beginBout(g, g.player.id, STRAW);
      expect(boutOf(g.world)).toMatchObject({ gap: 15, you: { weapon: 'practice-bow', loaded: true } });
      for (let i = 0; i < 20; i++) {
        const s = loose(g, 'you', 'thrust', 1, 8)!;
        arrive(g, s, 'none', 0, { gap: 15 });
      }
      endBout(g, 'stopped');
      return g.stat(g.player.id, ARCHERY) - was;
    };
    expect(learn()).toBeGreaterThan(1);
    g.addStats(g.player.id, { [ARCHERY]: 38 });
    expect(learn()).toBeGreaterThan(0);
    // Lent ones go back on the rack.
    expect(groundPiles(g)).toEqual([]);
    expect(g.has(g.player.id, 'blunt')).toBe(0);
  });
});
