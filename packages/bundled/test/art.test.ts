import { describe, expect, it } from 'vitest';
import { artOf, worldOf } from '../src';
import { artWorld } from './art-helpers';

// T-1501: the art list for a world (places × 4 times × 3 skies, the people who live there) and for a save (the player).
describe('T-1501: the art list', () => {
  for (const [setting, places, people] of [
    ['city', 288, 10],
    ['town', 144, 6],
  ] as const)
    it(`${setting}: ${places} place pictures + ${people} portraits for the world, and the player for the save`, () => {
      const g = artWorld(setting);
      const art = artOf(g);
      const world = art.filter((i) => !i.perSave);
      expect(world.filter((i) => i.kind === 'place')).toHaveLength(places);
      expect(world.filter((i) => i.kind === 'person')).toHaveLength(people);
      expect(art.filter((i) => i.perSave).map((i) => i.subject)).toEqual([g.world.playerId]);
      expect(new Set(art.map((i) => i.key)).size).toBe(art.length);
      // 4 times × 3 skies of each place, each a different picture.
      const cafe = world.filter((i) => i.subject === (setting === 'city' ? 'oldtown.cafe' : world[0]!.subject));
      expect(cafe.map((i) => i.note)).toHaveLength(12);
      expect(worldOf(g)).toBe(setting);
    });

  it('time of day only: 4 a place; nobody under 18 is on the list', () => {
    const g = artWorld('city', 1, { scenes: { variety: 'time' } });
    expect(artOf(g).filter((i) => i.kind === 'place')).toHaveLength(24 * 4);
    // Adults-only sim: a minor can never be added through events, so inject one directly to prove this guard still fails closed.
    g.world.characters.kid = { ...structuredClone(g.world.characters.mara!), id: 'kid', name: 'Kid', age: 12, isPlayer: false };
    expect(artOf(g).some((i) => i.subject === 'kid')).toBe(false);
  });

  it('what the player sees now is on the list: the place at this moment and the people here', () => {
    const g = artWorld('city');
    const keys = new Set(artOf(g).map((i) => i.key));
    const now = g.content.art.all().flatMap((d) => d.seenNow?.(g) ?? []);
    expect(now.length).toBeGreaterThanOrEqual(1);
    for (const k of now) expect(keys.has(k)).toBe(true);
  });

  it('the same world in another save lists the same world pictures', () => {
    const a = artOf(artWorld('city', 1)).filter((i) => !i.perSave);
    const b = artOf(artWorld('city', 7)).filter((i) => !i.perSave);
    expect(b.map((i) => i.key)).toEqual(a.map((i) => i.key));
  });
});
