import { Game, loadMods, type Id } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { applyFirstAid, medicalStateOf } from '@lifesim/mod-core-life';
import { describe, expect, it } from 'vitest';
import {
  ARMOUR,
  armsLeft,
  beginBout,
  bleeding,
  bloodOf,
  boutOf,
  endBout,
  legsLeft,
  partnersHere,
  resolveBlow,
  SKILL,
  STRAW,
  strike,
  theirStroke,
  throughArmour,
  WEAPONS,
  wound,
  type BlowIn,
} from '../src';

const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS));
const start = (seed = 5) => Game.create(content, 'aldermere.cottage', { seed, player: { name: 'Wren', pronouns: 'she', age: 27 } });
const go = (g: Game, who: Id, to: Id) => g.emit('move', { who, to });
/** In the yard at ten in the morning, with the captain. */
function yard(seed = 5): Game {
  const g = start(seed);
  while (g.world.time % 1440 < 600) g.advance(15);
  go(g, g.player.id, 'castle.yard');
  go(g, 'edda', 'castle.yard');
  return g;
}
const piece = (id: string) => ARMOUR.find((a) => a.id === id)!;
const sword = WEAPONS.find((w) => w.id === 'arming-sword')!;
const blow = (over: Partial<BlowIn> = {}): BlowIn => ({
  stroke: 'side',
  weapon: sword,
  power: 1,
  skill: 30,
  guard: 'none',
  timing: 0.5,
  guardSkill: 30,
  legs: 1,
  shield: piece('round-shield'),
  worn: [],
  rolls: [0.4, 0.8, 0.5],
  ...over,
});

describe('a blow', () => {
  it('is stopped by a shield held on the right level, and not by one on the wrong level', () => {
    expect(resolveBlow(blow({ stroke: 'high', guard: 'shield-high' })).outcome).toBe('blocked');
    expect(resolveBlow(blow({ stroke: 'high', guard: 'shield-low' })).outcome).toBe('landed');
    expect(resolveBlow(blow({ stroke: 'low', guard: 'shield-low' })).outcome).toBe('blocked');
    expect(resolveBlow(blow({ stroke: 'low', guard: 'shield-high' })).outcome).toBe('landed');
  });

  it('meets armour only where the armour is: mail turns an edge better than a heavy knock', () => {
    const mail = [piece('mail-shirt')];
    const edge = throughArmour({ cut: 60, pierce: 0, blunt: 0 }, 'chest', mail);
    const knock = throughArmour({ cut: 0, pierce: 0, blunt: 60 }, 'chest', mail);
    expect(edge.cut).toBeLessThan(10);
    expect(edge.blunt).toBeGreaterThan(5);
    expect(knock.blunt).toBeGreaterThan(45);
    expect(throughArmour({ cut: 60, pierce: 0, blunt: 0 }, 'quads', mail).cut).toBe(60);
    const bare = resolveBlow(blow({ rolls: [0.6, 0.9, 0.5] }));
    const armoured = resolveBlow(blow({ rolls: [0.6, 0.9, 0.5], worn: [...mail, piece('padded-coat')] }));
    expect(bare).toMatchObject({ zone: 'chest', kind: 'cut', severity: 3 });
    expect(armoured.severity).toBeLessThan(2);
    expect(armoured.kind).toBe('blunt');
  });

  it('is stepped away from on time, with legs that work', () => {
    const step = (timing: number, legs: number) => resolveBlow(blow({ guard: 'step', timing, legs, rolls: [0.4, 0.8, 0.75] })).outcome;
    expect(step(1, 1)).toBe('missed');
    expect(step(0, 1)).toBe('landed');
    expect(step(1, 0.4)).toBe('landed');
  });

  it('never leaves more than a bruise from a practice sword', () => {
    const waster = WEAPONS.find((w) => w.practice)!;
    for (let i = 0; i < 40; i++) {
      const out = resolveBlow(blow({ weapon: waster, power: 1.5, skill: 100, rolls: [i / 40, 1, 1] }));
      expect(out.severity).toBeLessThanOrEqual(1);
      expect(out.kind).toBe('blunt');
    }
  });

  it('goes where the shield is not, more so from someone good', () => {
    const lows = (skill: number) =>
      Array.from({ length: 200 }, (_, i) => theirStroke(skill, undefined, 'shield-high', i / 200)).filter((s) => s === 'low').length;
    expect(lows(90)).toBeGreaterThan(lows(5) + 20);
  });
});

describe('a bout in the yard', () => {
  it('is offered where there is a yard, with whoever is there and the straw man', () => {
    const g = yard();
    expect(partnersHere(g, g.player.id).map((p) => p.id)).toEqual(expect.arrayContaining(['edda', STRAW]));
    go(g, g.player.id, 'market.goose');
    expect(partnersHere(g, g.player.id)).toEqual([]);
  });

  it('can be fought from a menu to the end, and teaches something', () => {
    const g = yard();
    const before = g.stat(g.player.id, SKILL);
    expect(g.perform('combat.spar||edda').ok).toBe(true);
    expect(boutOf(g.world)).toMatchObject({ foe: 'edda', to: 5, you: { touches: 0, breath: 100 } });
    let turns = 0;
    while (boutOf(g.world) && turns++ < 120) expect(g.perform(`combat.move||${['high', 'guard', 'low', 'breathe'][turns % 4]}`).ok).toBe(true);
    expect(boutOf(g.world)).toBeNull();
    expect(g.stat(g.player.id, SKILL)).toBeGreaterThan(before);
  });

  it('is won more often by the better sword', () => {
    let wins = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const g = yard(seed);
      g.addStats(g.player.id, { [SKILL]: 95 });
      go(g, 'tibalt', 'castle.yard');
      g.perform('combat.spar||tibalt');
      for (let i = 0; boutOf(g.world) && i < 150; i++) {
        const b = boutOf(g.world)!;
        if (b.you.touches === 4 && b.them.touches < 4) wins++;
        g.perform(`combat.move||${b.you.breath < 25 ? 'guard' : ['low', 'high', 'side'][i % 3]}`);
      }
    }
    expect(wins).toBeGreaterThan(8);
  });

  it('runs out of breath, and gets it back by resting', () => {
    const g = yard();
    beginBout(g, g.player.id, STRAW);
    let n = 0;
    while (strike(g, 'you', 'high', 'none', 0, 0) && n < 50) n++;
    expect(n).toBeGreaterThan(6);
    expect(n).toBeLessThan(20);
    expect(strike(g, 'you', 'high', 'none', 0, 4)).not.toBeNull();
  });

  it('replays to the same fight, survives a save, and ends when you walk off', () => {
    const g = yard();
    g.perform('combat.spar||edda');
    for (let i = 0; i < 4; i++) g.perform('combat.move||side');
    expect(Game.replay(content, g.log).world.flags.bout).toEqual(g.world.flags.bout);
    const back = Game.load(content, g.save()).game;
    expect(boutOf(back.world)).toEqual(boutOf(g.world));
    go(g, g.player.id, 'market.goose');
    expect(boutOf(g.world)).toBeNull();
  });

  it('teaches less and less against straw', () => {
    const g = yard();
    g.addStats(g.player.id, { [SKILL]: 40 });
    const before = g.stat(g.player.id, SKILL);
    beginBout(g, g.player.id, STRAW);
    for (let i = 0; i < 20; i++) strike(g, 'you', 'high', 'none', 0, 6);
    endBout(g, 'stopped');
    expect(g.stat(g.player.id, SKILL)).toBeCloseTo(before, 1);
  });
});

describe('wounds', () => {
  it('weaken an arm and slow a leg until they heal', () => {
    const g = start();
    const me = g.player.id;
    expect([armsLeft(g, me), legsLeft(g, me)]).toEqual([1, 1]);
    wound(g, me, 'cut', 'forearms', 3, 'test');
    wound(g, me, 'blunt', 'quads', 1, 'test');
    expect(armsLeft(g, me)).toBeLessThan(0.5);
    expect(legsLeft(g, me)).toBeGreaterThan(0.7);
    expect(legsLeft(g, me)).toBeLessThan(0.9);
    applyFirstAid(g, me, 'forearms', 'wrap');
    g.advance(6 * 1440);
    expect(armsLeft(g, me)).toBeGreaterThan(0.75);
    expect(medicalStateOf(g, me).injuries.quads).toBeUndefined();
    expect(legsLeft(g, me)).toBe(1);
  });

  it('bleed until they are bound, and blood comes back', () => {
    const g = start();
    const me = g.player.id;
    wound(g, me, 'cut', 'biceps', 2, 'test');
    g.advance(180);
    const low = bloodOf(g, me);
    expect(low).toBeLessThan(90);
    expect(g.options(me, { action: 'combat.bind' })[0]).toMatchObject({ enabled: false, reason: 'You need a bandage.' });
    g.give(me, 'bandage', 1);
    expect(g.perform('combat.bind||biceps').ok).toBe(true);
    expect(bleeding(g, me)).toEqual([]);
    g.advance(600);
    expect(bloodOf(g, me)).toBeGreaterThan(low);
    // Bruises don't bleed.
    wound(g, me, 'blunt', 'chest', 2, 'test');
    expect(bleeding(g, me)).toEqual([]);
  });

  it('left open, end in a faint and not in a death', () => {
    const g = start();
    const me = g.player.id;
    wound(g, me, 'pierce', 'abs', 3, 'test');
    g.advance(8 * 60);
    expect(bloodOf(g, me)).toBeGreaterThanOrEqual(40);
    expect(bleeding(g, me)).toEqual([]);
    expect(g.world.characters[me]).toBeDefined();
  });

  it('keep you out of the yard while they are bad', () => {
    const g = yard();
    wound(g, g.player.id, 'cut', 'forearms', 3, 'test');
    expect(g.options(g.player.id, { action: 'combat.spar' })[0]).toMatchObject({ enabled: false, reason: 'Bind that wound first.' });
  });
});

describe('armour', () => {
  it('is worn one piece to a layer and counts in a bout', () => {
    const g = yard();
    const me = g.player.id;
    for (const id of ['mail-shirt', 'iron-cap']) g.give(me, id, 1);
    for (const id of ['mail-shirt', 'iron-cap']) expect(g.perform(`combat.wear||${id}`).ok).toBe(true);
    beginBout(g, me, 'edda');
    expect(boutOf(g.world)!.you.worn).toEqual(['padded-coat', 'mail-shirt', 'iron-cap']);
    endBout(g, 'stopped');
    g.perform('combat.wear||mail-shirt');
    expect(g.world.characters[me]!.flags.arms).toEqual(['iron-cap']);
  });
});
