import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { missing, takeLimb } from '@lifesim/mod-combat';
import { waterBreathOf, flightOf, runsOnCharge, setBiologyProfile, wingPairsOf } from '@lifesim/mod-core-life';
import { AUGMENTS, augmentsOf, hasAugment } from '../src';

const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'farlight', DEFAULT_MODS, DEFAULT_MODS));
const CLINIC = 'far.second-skin';
const newGame = (options: Record<string, boolean> = {}) => {
  const g = Game.create(content, 'farlight.marigold', { seed: 5, options, player: { name: 'Alex', pronouns: 'they', age: 25 } });
  g.advance(60 * 3);
  g.emit('move', { who: g.player.id, to: CLINIC });
  g.emit('stats.set', { who: g.player.id, values: { money: 900 } });
  return g;
};
const find = (g: Game, id: string) => g.options().find((o) => o.key.startsWith(id));
const have = (g: Game, id: string) => g.options().find((o) => o.key.startsWith('augments.have') && o.key.split('|').includes(id));
const look = (g: Game) => g.player.flags.visualLook as Record<string, string>;
const settle = (g: Game) => g.emit('condition.remove', { who: g.player.id, id: 'augment-settling' });

describe('changed bodies', () => {
  it('fits a built arm where one was lost, and the hand counts again', () => {
    const g = newGame();
    takeLimb(g, g.player.id, 'leftForearm');
    expect(missing(g, g.player.id)).toEqual(['leftForearm']);
    expect(have(g, 'left-arm')!.label).toContain('the one you lost');
    expect(g.perform(have(g, 'left-arm')!.key).ok).toBe(true);
    expect(missing(g, g.player.id)).toEqual([]);
    expect(look(g).leftArmSlot).toBe('bionic-matte');
    expect(g.stat(g.player.id, 'money')).toBe(810);
    settle(g);
    // Doing without it again is allowed, and leaves you as you came.
    expect(g.perform(find(g, 'augments.undo')!.key).ok).toBe(true);
    expect(missing(g, g.player.id)).toEqual(['leftForearm']);
    expect(look(g).leftArmSlot).toBeUndefined();
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('does one thing at a time, and one thing to each part', () => {
    const g = newGame();
    g.perform(have(g, 'cat-ears')!.key);
    expect(look(g).speciesModel).toBe('cat');
    expect(have(g, 'wings')).toMatchObject({ enabled: false });
    settle(g);
    expect(have(g, 'cat-ears')).toBeUndefined();
    expect(String(have(g, 'fox-ears')!.reason)).toContain('put back first');
    expect(have(g, 'wings')!.enabled).toBe(true);
  });

  it('lets what it gives really work', () => {
    const g = newGame();
    const me = g.player.id;
    expect(waterBreathOf(g, me)).toBeNull();
    g.perform(have(g, 'gills')!.key);
    expect(waterBreathOf(g, me)).not.toBeNull();
    settle(g);
    expect(flightOf(g, me)).toBeNull();
    g.perform(have(g, 'wings')!.key);
    expect(wingPairsOf(g, me)).toBe(1);
    expect(flightOf(g, me)).not.toBeNull();
    expect(augmentsOf(g, me).map((h) => h.id)).toEqual(['gills', 'wings']);
  });

  it('comes in other finishes', () => {
    const g = newGame();
    g.perform(have(g, 'right-leg')!.key);
    expect(g.perform(g.options().find((o) => o.key.includes('right-leg:bionic-chrome'))!.key).ok).toBe(true);
    expect(look(g).rightLegSlot).toBe('bionic-chrome');
  });

  it('says why not, and can be turned off', () => {
    const g = newGame();
    g.emit('stats.set', { who: g.player.id, values: { money: 5 } });
    for (const a of AUGMENTS) expect(have(g, a.id), a.id).toMatchObject({ enabled: false });
    expect(find(newGame({ 'augments.on': false }), 'augments.have')).toBeUndefined();
    expect(hasAugment(g, g.player.id, 'wings')).toBe(false);
  });

  it('charges somebody who runs on a battery, and nobody else', () => {
    const g = newGame();
    expect(find(g, 'augments.charge')).toBeUndefined();
    setBiologyProfile(g, g.player.id, { presetId: 'synthetic-android' });
    expect(runsOnCharge(g, g.player.id)).toBe(true);
    g.emit('stats.set', { who: g.player.id, values: { 'need.food': 20 } });
    expect(g.perform(find(g, 'augments.charge')!.key).ok).toBe(true);
    expect(g.stat(g.player.id, 'need.food')).toBeGreaterThan(60);
  });
});
