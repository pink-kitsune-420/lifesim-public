import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import {
  EVERYDAY,
  describeWorn,
  garmentDefs,
  outfitState,
  ownedGarments,
  ownedOutfits,
  savedOutfitsOf,
  wardrobeSlots,
  wardrobeWeatherProtection,
  wearing,
  wornSlots,
} from '../src';

const makeGame = () =>
  Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
    seed: 12,
    player: { name: 'Alex', pronouns: 'they', age: 24 },
  });

describe('mod-style', () => {
  it('exposes wardrobe slots, garments, weather protection, and deterministic replay', () => {
    const g = makeGame();
    expect(wardrobeSlots(g)?.all().length ?? 0).toBeGreaterThan(0);
    expect(garmentDefs(g)?.all().length ?? 0).toBeGreaterThan(0);
    expect(typeof wearing(g, g.player.id)).toBe('string');
    expect(wornSlots(g, g.player.id)).toBeTypeOf('object');
    expect(Array.isArray(savedOutfitsOf(g, g.player.id))).toBe(true);
    expect(Array.isArray(ownedGarments(g, g.player.id))).toBe(true);
    expect(Array.isArray(ownedOutfits(g, g.player.id))).toBe(true);
    expect(wardrobeWeatherProtection(g, g.player.id)).toBeInstanceOf(Set);
    expect(describeWorn(g, g.player.id).length).toBeGreaterThan(0);
    expect(['clean', 'worn', 'dirty']).toContain(outfitState(g, g.player.id, EVERYDAY));
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });
});
