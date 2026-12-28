import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, natureName, renderWorldChunkSvg, streetName, worldMapChunkDb } from '../src/index';

const start = (setting: string, seed = 3) => {
  const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS));
  const sc = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === setting)!;
  return Game.create(content, sc.id, { seed, player: { name: 'Wren', pronouns: 'she', age: 27 } });
};

describe('names of places', () => {
  it('gives every street in town a name, and no two streets in one place the same', () => {
    for (const setting of ['city', 'aldermere', 'ironbridge', 'brassworks', 'highspire', 'sunreach'])
      for (const c of worldMapChunkDb.curatedChunks(start(setting).world)) {
        for (const r of c.roads) expect(r.name, `${setting} ${c.title}`).toBeTruthy();
        const lines = new Map(c.roads.map((r) => [`${r.y1 === r.y2 ? `x${r.y1}` : `y${r.x1}`}`, r.name!]));
        expect(new Set(lines.values()).size, `${setting} ${c.title}: ${[...lines]}`).toBe(lines.size);
      }
  });

  it('keeps one name for a street from tile to tile, and for a river all the way along', () => {
    const { world } = start('city');
    const rivers = new Set<string>();
    const streets = new Map<string, string>();
    for (const c of worldMapChunkDb.curatedChunks(world)) {
      for (const lm of c.landmarks) if (lm.kind === 'water-body') rivers.add(lm.label!);
      for (const r of c.roads.filter((q) => q.x1 === q.x2)) {
        const key = `${c.cx}:${r.x1}`;
        expect(streets.get(key) ?? r.name).toBe(r.name);
        streets.set(key, r.name!);
      }
    }
    expect(rivers.size).toBe(1);
    expect([...rivers][0]).toBeTruthy();
  });

  it('names them the same way every time, and differently in another town', () => {
    expect(streetName('a', 'medieval', 'x', 1, 256, false)).toBe(streetName('a', 'medieval', 'x', 1, 256, false));
    const names = (town: string) => Array.from({ length: 12 }, (_, i) => streetName(town, 'modern', 'x', i, 120, false)).join();
    expect(names('a')).not.toBe(names('b'));
    expect(natureName('lake', 'a|1')).toBe(natureName('lake', 'a|1'));
    expect(natureName('field', 'a|1')).toBeNull();
  });

  it('names the woods, lakes and rocks out in the country', () => {
    const { world } = start('city');
    const seen = new Set<string>();
    for (let cx = -6; cx <= 8; cx++)
      for (let cy = -5; cy <= 5; cy++)
        for (const lm of worldMapChunkDb.getChunk(world, cx, cy).landmarks)
          if (['lake', 'forest', 'crag'].includes(lm.kind)) {
            expect(lm.label, lm.id).toBeTruthy();
            seen.add(lm.label!);
          }
    expect(seen.size).toBeGreaterThan(5);
  });

  it('writes them on the map, but not on the bare plan', () => {
    const { world } = start('city');
    for (let cx = -6; cx <= 8; cx++) {
      const c = worldMapChunkDb.getChunk(world, cx, 3);
      const lm = c.landmarks.find((l) => l.kind === 'lake' || l.kind === 'forest');
      if (!lm) continue;
      const plain = lm.label!.replace(/'/g, '&#39;');
      expect(renderWorldChunkSvg(c)).toContain(`>${plain}<`);
      expect(renderWorldChunkSvg(c, { structureOnly: true })).not.toContain(`>${plain}<`);
      return;
    }
    throw new Error('no lake or wood anywhere along the way');
  });
});
