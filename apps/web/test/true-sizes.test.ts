import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, WorldMapChunkDb, modsForSetting, pinTownPlan } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { OpenWorld } from '../src/lib/world/open-world';
import { trueSizes, type BigBuilding } from '../src/lib/world/true-sizes';

const KINDS: BigBuilding[] = [
  'court',
  'barn',
  'garage',
  'factory',
  'warehouse',
  'works',
  'sanitation',
  'theatre',
  'mansion',
  'guildhall',
  'lodge',
  'watchtower',
  'cavern',
];
function worldOf(setting: string) {
  const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS));
  const sc = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === setting)!;
  const game = Game.create(content, sc.id, { seed: 5, player: { name: 'Vera', pronouns: 'she', age: 25 } });
  while (game.world.time % 1440 < 660) game.advance(15);
  return new OpenWorld(game.world);
}

describe('real sizes', () => {
  it('go from the usual one down to the smallest that is still real, and are smaller where people build by hand', () => {
    for (const kind of KINDS)
      for (const kit of ['modern', 'medieval', 'primitive', 'arcane'] as const) {
        const sizes = trueSizes(kind, kit);
        for (let i = 1; i < sizes.length; i++) expect(sizes[i]!.w * sizes[i]!.d, `${kit} ${kind}`).toBeLessThan(sizes[i - 1]!.w * sizes[i - 1]!.d);
      }
    for (const kind of ['court', 'barn', 'factory', 'warehouse'] as const)
      expect(trueSizes(kind, 'medieval')[0]!.w).toBeLessThan(trueSizes(kind, 'modern')[0]!.w);
    expect(trueSizes('court', 'modern').at(-1)!.w).toBeGreaterThanOrEqual(16);
  });

  it('give the arena a field of its own, with a car park and a way in', () => {
    const c = worldOf('city').chunk(0, -2);
    const arena = c.objects.filter((o) => o.blueprint?.archetype === 'stadium-arena');
    expect(arena).toHaveLength(1);
    expect(Math.min(arena[0]!.w, arena[0]!.d)).toBeGreaterThan(70);
    expect(c.objects.filter((o) => o.kind === 'building')).toHaveLength(1);
    const far = [0, -1, 1].flatMap((x) => [0, -1, 1].map((y) => [x, y] as const)).filter(([x, y]) => !(x === 0 && y === -2));
    for (const [x, y] of far)
      expect(
        worldOf('city')
          .chunk(x, y)
          .objects.some((o) => o.blueprint?.archetype === 'stadium-arena'),
      ).toBe(false);
  });

  it('keep large buildings off the streets and pavements and out of each other', () => {
    for (const setting of ['city', 'aldermere', 'ironbridge']) {
      const open = worldOf(setting);
      for (const [x, y] of [
        [0, 0],
        [1, 0],
        [0, -1],
        [1, -1],
      ] as const) {
        const c = open.chunk(x, y);
        const all = c.objects.filter((o) => o.kind === 'building');
        for (const o of all.filter((b) => b.blueprint && !b.placeId && /:(justice|barn|landmark|workshop|industry|san):/.test(b.id))) {
          for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) expect(c.wayAt(o.x + (i * o.w) / 2, o.z + (j * o.d) / 2), `${o.id}`).toBeNull();
          for (const b of all)
            if (b !== o) expect(Math.abs(b.x - o.x) < (b.w + o.w) / 2 && Math.abs(b.z - o.z) < (b.d + o.d) / 2, `${o.id} in ${b.id}`).toBe(false);
        }
      }
    }
  });

  it('stand where they stood once the town has been saved', () => {
    for (const setting of ['city', 'aldermere', 'ironbridge', 'brassworks', 'highspire', 'sunreach']) {
      const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS));
      const sc = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === setting)!;
      const game = Game.create(content, sc.id, { seed: 5, player: { name: 'Vera', pronouns: 'she', age: 25 } });
      const plots = () =>
        [...new WorldMapChunkDb().layout(game.world).chunks.values()]
          .flatMap((c) => c.plots.map((b) => [b.placeId, b.x, b.y, b.w, b.h, b.front].join(' ')))
          .sort();
      const fresh = plots();
      expect(fresh.length).toBeGreaterThanOrEqual(3);
      pinTownPlan(game);
      expect(game.world.flags.townPlan).toBeDefined();
      expect(plots(), setting).toEqual(fresh);
    }
  });
});
