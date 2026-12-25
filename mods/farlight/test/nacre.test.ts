import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, worldKitOf, worldMapChunkDb } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { animalsHere, animalsOf, kindOf, mountFor, tend } from '@lifesim/mod-animals';
import { airAround, airSupplyOf, setBiologyProfile, SHORT_OF_BREATH } from '@lifesim/mod-core-life';

const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'farlight', DEFAULT_MODS, DEFAULT_MODS));
const newGame = (at: string) => {
  const g = Game.create(content, 'farlight.marigold', { seed: 3, player: { name: 'Alex', pronouns: 'they', age: 25 } });
  g.emit('move', { who: g.player.id, to: at });
  return g;
};
const find = (g: Game, id: string) => g.options().find((o) => o.key.startsWith(id));
const same = (g: Game) => expect(Game.replay(content, g.log).world).toEqual(g.world);

describe('Nacre', () => {
  it('is a planet of its own, with its own look and a town on it', () => {
    const g = newGame('lull.dusk');
    expect(worldKitOf(g.world)?.id).toBe('otherworld');
    const { cx, cy } = worldMapChunkDb.placeWorldCoords(g.world, 'lull.dusk')!;
    expect(worldMapChunkDb.getChunk(g.world, cx, cy)).toMatchObject({ land: { grows: 'caps', builds: 'shells' } });
    // Out in the country too, but not on Oriel.
    expect(worldMapChunkDb.getChunk(g.world, cx, cy + 3).land?.grows).toBe('caps');
    const tessel = worldMapChunkDb.placeWorldCoords(g.world, 'tessel.moot')!;
    expect(worldMapChunkDb.getChunk(g.world, tessel.cx, tessel.cy).land).toBeUndefined();
  });

  it('leaves a visitor short of breath outdoors, and lends them a breather', () => {
    const g = newGame('lull.field');
    const me = g.player.id;
    expect(airAround(g, me)).toBe('thin');
    g.advance(30);
    expect(g.hasCondition(me, SHORT_OF_BREATH)).toBe(true);
    // Doors keep the air in.
    g.emit('move', { who: me, to: 'shelf.breath' });
    expect(airAround(g, me)).toBeNull();
    g.advance(15);
    expect(g.hasCondition(me, SHORT_OF_BREATH)).toBe(false);
    expect(g.perform(find(g, 'spacecraft.breather')!.key).ok).toBe(true);
    expect(find(g, 'spacecraft.breather')).toBeUndefined();
    g.emit('move', { who: me, to: 'lull.field' });
    g.advance(60);
    expect(g.hasCondition(me, SHORT_OF_BREATH)).toBe(false);
    same(g);
  });

  it('asks nothing of those made for it, or who don’t breathe', () => {
    const g = newGame('lull.field');
    const me = g.player.id;
    expect(airSupplyOf(g, me, 'thin')).toBeNull();
    g.setFlag(me, 'visualLook', { speciesModel: 'moth-fae' });
    expect(airSupplyOf(g, me, 'thin')?.id).toBe('native');
    // That is no help where there is nothing at all.
    expect(airSupplyOf(g, me, 'none')).toBeNull();
    setBiologyProfile(g, me, { presetId: 'synthetic-android' });
    expect(airSupplyOf(g, me, 'none')?.id).toBe('charge');
  });

  it('has ordinary air everywhere else', () => {
    for (const at of ['far.garden', 'tessel.pool']) {
      const g = newGame(at);
      g.advance(60);
      expect(airAround(g, g.player.id), at).toBeNull();
      expect(g.hasCondition(g.player.id, SHORT_OF_BREATH), at).toBe(false);
    }
  });
});

describe('animals of Oriel', () => {
  it('has a lope to ride, once it is yours and knows you', () => {
    const g = newGame('tessel.market');
    const me = g.player.id;
    g.emit('stats.set', { who: me, values: { money: 400 } });
    g.advance(60 * 2);
    g.emit('move', { who: me, to: 'tessel.market' });
    const buy = g.options().find((o) => o.key.startsWith('animals.buy') && o.key.includes('lope'))!;
    expect(g.perform(buy.key).ok).toBe(true);
    const mine = Object.values(animalsOf(g.world)).find((a) => a.owner === me)!;
    expect(kindOf(g, mine)?.body).toBe('lope');
    tend(g, mine, me, { bond: 14, needs: { food: 40 } });
    g.advance(1440);
    tend(g, animalsOf(g.world)[mine.id]!, me, { bond: 14, needs: { food: 60 } });
    g.emit('move', { who: me, to: mine.at });
    expect(mountFor(g, me)).toMatchObject({ kind: { id: 'lope' } });
    same(g);
  });

  it('gives wool, and has a nib with nobody of its own', () => {
    const g = newGame('tessel.terrace');
    expect(animalsHere(g, g.player.id).filter((a) => a.kind === 'tuft')).toHaveLength(3);
    g.emit('move', { who: g.player.id, to: 'tessel.low-lamp' });
    const nib = animalsHere(g, g.player.id).find((a) => a.kind === 'nib')!;
    expect(nib.owner).toBeUndefined();
  });
});
