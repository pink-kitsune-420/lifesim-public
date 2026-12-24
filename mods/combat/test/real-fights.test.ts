import { Game, loadMods, type Id } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { MONEY } from '@lifesim/mod-core-life';
import { describe, expect, it } from 'vitest';
import {
  AT_REST,
  armsLeft,
  beginBout,
  bloodOf,
  boutOf,
  chosenStyle,
  fallenOf,
  finishBout,
  foesHere,
  handsOf,
  harm,
  isDead,
  knockOut,
  legsLeft,
  missing,
  readyStyle,
  startFight,
  strike,
  styleById,
  styleTrouble,
  takeLimb,
  type Blow,
} from '../src';

type Setting = string | boolean;
const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS));
const start = (seed = 5, options: Record<string, Setting> = {}) =>
  Game.create(content, 'aldermere.cottage', { seed, player: { name: 'Wren', pronouns: 'she', age: 27 }, options } as never);
const go = (g: Game, who: Id, to: Id) => g.emit('move', { who, to });
/** By the outlaws' fire in the middle of the morning, with a sword of one's own. */
function spinney(seed = 5, options: Record<string, Setting> = {}): Game {
  const g = start(seed, options);
  while (g.world.time % 1440 < 660) g.advance(15);
  g.give(g.player.id, 'arming-sword');
  go(g, g.player.id, 'withybrook.spinney');
  return g;
}
/** Hit them until it is over. */
function finishThem(g: Game, by: 'you' | 'them' = 'you', stroke: 'side' | 'thrust' | 'high' = 'side'): Blow | null {
  for (let i = 0; i < 60; i++) {
    const b = strike(g, by, stroke, 'none', 0, 6);
    if (b?.winner) return b;
  }
  return null;
}

describe('how far fights go', () => {
  it('is a setting, and with training only nobody at the camp attacks anyone', () => {
    const g = spinney(5, { 'combat.violence': 'training' });
    expect(g.presentAt('withybrook.spinney', g.player.id).map((c) => c.id)).toContain('corbin');
    expect(foesHere(g, g.player.id)).toEqual([]);
    expect(g.options(g.player.id, { action: 'combat.fight' })).toEqual([]);
  });

  it('never kills unless it is set to', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const g = spinney(seed);
      startFight(g, g.player.id, 'corbin');
      const b = finishThem(g, seed % 2 ? 'you' : 'them', 'thrust')!;
      expect(['out', 'yields']).toContain(b.ending);
      finishBout(g, b.winner!, b.ending);
      expect(isDead(g.char('corbin')) || isDead(g.player)).toBe(false);
    }
  });

  it('can kill when set to deadly, and the dead stay dead', () => {
    let killed = 0;
    for (let seed = 1; seed <= 20 && !killed; seed++) {
      const g = spinney(seed, { 'combat.violence': 'deadly' });
      startFight(g, g.player.id, 'corbin');
      const b = finishThem(g, 'you', 'high')!;
      finishBout(g, b.winner!, b.ending);
      if (b.ending !== 'dead') continue;
      killed++;
      expect(isDead(g.char('corbin'))).toBe(true);
      expect(g.presentAt('withybrook.spinney').map((c) => c.id)).not.toContain('corbin');
      g.advance(3 * 1440);
      expect(g.char('corbin').location).toBe(AT_REST);
      expect(g.options().some((o) => o.target === 'corbin')).toBe(false);
      // The whole of it plays back the same.
      expect(Game.replay(content, g.log).world.characters.corbin).toEqual(g.world.characters.corbin);
    }
    expect(killed).toBe(1);
  });
});

describe('a fight in earnest', () => {
  it('uses what you own, and your fists when you own nothing', () => {
    const g = spinney();
    expect(startFight(g, g.player.id, 'corbin')).toMatchObject({
      real: true,
      to: 0,
      you: { weapon: 'arming-sword', shield: null },
      them: { weapon: 'longsword' },
    });
    g.emit('combat.bout', { bout: null });
    g.give(g.player.id, 'arming-sword', -1);
    expect(beginBout(g, g.player.id, 'corbin', 0, true).you).toMatchObject({ weapon: 'fists', style: 'bare-hands' });
  });

  it('knocks people out with blows to the head, and they come round again', () => {
    const g = spinney();
    startFight(g, g.player.id, 'corbin');
    let last: Blow | null = null;
    for (let i = 0; i < 12 && !last?.winner; i++) last = harm(g, 'them', { cut: 0, pierce: 0, blunt: 34 }, 'head');
    expect(last).toMatchObject({ winner: 'you' });
    finishBout(g, 'you', 'out');
    expect(fallenOf(g.char('corbin'))).toMatchObject({ how: 'out' });
    expect(g.presentAt('withybrook.spinney').map((c) => c.id)).not.toContain('corbin');
    g.advance(120);
    expect(fallenOf(g.char('corbin'))).toBeNull();
  });

  it('leaves you at the healer’s with a lighter purse when you lose', () => {
    const g = spinney();
    const had = g.stat(g.player.id, MONEY);
    startFight(g, g.player.id, 'corbin');
    finishBout(g, 'them', 'out');
    expect(g.player.location).toBe('withybrook.healer');
    expect(g.stat(g.player.id, MONEY)).toBeLessThan(had);
    expect(boutOf(g.world)).toBeNull();
    // They have had what they wanted, for now.
    go(g, g.player.id, 'withybrook.spinney');
    expect(foesHere(g, g.player.id).map((f) => f.id)).not.toContain('corbin');
  });

  it('can be bought off', () => {
    const g = spinney();
    const pay = g.options(g.player.id, { action: 'combat.pay' })[0]!;
    expect(pay.enabled).toBe(true);
    expect(g.perform(pay.key).ok).toBe(true);
    expect(foesHere(g, g.player.id)).toEqual([]);
  });

  it('draws blood with an edge and none with a stick', () => {
    const g = spinney();
    startFight(g, g.player.id, 'nettie');
    harm(g, 'them', { cut: 0, pierce: 0, blunt: 45 }, 'quads');
    expect(bloodOf(g, 'nettie')).toBe(100);
    harm(g, 'them', { cut: 45, pierce: 0, blunt: 0 }, 'quads');
    expect(bloodOf(g, 'nettie')).toBeLessThan(100);
  });
});

describe('losing a limb', () => {
  const cut = { cut: 78, pierce: 0, blunt: 0 };
  it('happens only when it has been allowed', () => {
    const g = spinney(5);
    startFight(g, g.player.id, 'nettie');
    harm(g, 'them', cut, 'forearms');
    expect(missing(g, 'nettie')).toEqual([]);
    const h = spinney(5, { 'combat.limbs': true });
    startFight(h, h.player.id, 'nettie');
    expect(harm(h, 'them', cut, 'forearms')?.limb).toBeDefined();
    expect(missing(h, 'nettie')).toHaveLength(1);
    expect(handsOf(h, 'nettie')).toBe(1);
  });

  it('changes what someone can do for good', () => {
    const g = start();
    const me = g.player.id;
    expect(styleTrouble(g, me, styleById(g, 'longsword'), false)).toBeNull();
    takeLimb(g, me, 'leftForearm');
    expect(styleTrouble(g, me, styleById(g, 'longsword'), false)).toMatch(/both hands/);
    expect(readyStyle(g, me, false).style.id).toBe('bare-hands');
    takeLimb(g, me, 'rightLowerLeg');
    g.advance(30 * 1440);
    expect(armsLeft(g, me)).toBeLessThanOrEqual(0.8);
    expect(legsLeft(g, me)).toBeLessThanOrEqual(0.55);
  });
});

describe('ways of fighting', () => {
  it('can be changed, and is what you are lent gear for', () => {
    const g = start();
    while (g.world.time % 1440 < 600) g.advance(15);
    go(g, g.player.id, 'castle.yard');
    go(g, 'edda', 'castle.yard');
    expect(g.perform('combat.style||staff').ok).toBe(true);
    expect(chosenStyle(g, g.player.id).id).toBe('staff');
    expect(beginBout(g, g.player.id, 'edda')).toMatchObject({
      you: { weapon: 'quarterstaff', shield: null, style: 'staff' },
      them: { weapon: 'wooden-sword' },
    });
  });

  it('keeps out of the way of anyone lying there', () => {
    const g = start();
    knockOut(g, 'hazel', 60, 'a test');
    expect(g.presentAt(g.char('hazel').location).map((c) => c.id)).not.toContain('hazel');
  });
});
