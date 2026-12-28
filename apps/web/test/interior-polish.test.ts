import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { WorldController } from '../src/lib/world/world-controller';
import { maxStairStoreyOf, modularDoorSpecs, modularStairSpec } from '../src/lib/world/modular-building';
import { splitHouseCut } from '../src/lib/world/house-parts';
import { decomposeCutawayLayers } from '../src/components/world/cutaway-sort';
import { surfaceMatrix } from '../src/components/world/surface-2d';

const player = { name: 'Wren', pronouns: 'she' as const, age: 27 };
const city = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;

describe('interior polish — doors, furniture collision, cutaway layers & face-locked textures', () => {
  it('blocks player movement on real furniture solids inside modular buildings', () => {
    const game = Game.create(city, 'city.new-in-town', { seed: 3, player });
    const c = new WorldController(game);
    const open = c.getOpenWorld();
    const p0 = c.getPlayer();
    const flat = open.chunkAt(p0.x, p0.z).objects.find((o) => o.kind === 'building' && o.placeId === 'riverside.flat')!;
    const interior = flat.lod!.interiorBuilder!();
    expect(interior.solids.length).toBeGreaterThan(10);

    // Every furniture solid on level 0 blocks foot movement at its center at floor height
    const lv0Solids = interior.solids.filter((b) => Math.abs((b.baseM ?? 0) - 0.3) < 0.05 && (b.heightM ?? 0) > 0.45);
    expect(lv0Solids.length).toBeGreaterThan(5);
    for (const s of lv0Solids) {
      const cx = (s.minX + s.maxX) / 2;
      const cz = (s.minZ + s.maxZ) / 2;
      expect(open.blocked(cx, cz, 0.25, 0.3, 'foot'), `furniture solid at ${cx.toFixed(2)},${cz.toFixed(2)}`).toBe(true);
      expect(open.solidAt(cx, 0.55, cz), `solidAt furniture ${cx.toFixed(2)},${cz.toFixed(2)}`).toBe(true);
    }

    // No two placed furniture AABBs overlap in any room (zero cramped stove/counter/fridge jamming)
    const byRoom = new Map<string, typeof interior.placedAABBs>();
    for (const a of interior.placedAABBs) {
      let list = byRoom.get(a.roomId);
      if (!list) byRoom.set(a.roomId, (list = []));
      list.push(a);
    }
    for (const [rid, list] of byRoom) {
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const A = list[i]!;
          const B = list[j]!;
          const overlaps = A.minX < B.maxX - 0.01 && A.maxX > B.minX + 0.01 && A.minZ < B.maxZ - 0.01 && A.maxZ > B.minZ + 0.01;
          expect(overlaps, `overlap in ${rid}: ${A.id} vs ${B.id}`).toBe(false);
        }
      }
    }
  });

  it('emits both exterior and interior hinged doors aligned to habitable storeys', () => {
    const game = Game.create(city, 'city.new-in-town', { seed: 3, player });
    const c = new WorldController(game);
    const open = c.getOpenWorld();
    const p0 = c.getPlayer();
    const flat = open.chunkAt(p0.x, p0.z).objects.find((o) => o.kind === 'building' && o.placeId === 'riverside.flat')!;
    const doors = modularDoorSpecs(flat);
    const extDoors = doors.filter((d) => !d.interior);
    const intDoors = doors.filter((d) => d.interior);
    expect(extDoors.length).toBeGreaterThanOrEqual(1);
    expect(intDoors.length).toBeGreaterThanOrEqual(2);
    const maxLv = maxStairStoreyOf(flat.blueprint!);
    for (const d of doors) {
      expect(d.storey ?? 0).toBeLessThanOrEqual(maxLv);
      expect(Math.abs(d.openYaw - d.closedYaw)).toBeGreaterThan(1.0);
    }
    // Check upstairs floor has a solid slab above maxStairStorey and no phantom stair treads above maxLv
    const shell = flat.lod!.nearBuilder!();
    const stairPartsAboveMax = shell.filter((p) => p.houseLayer?.role === 'stair' && p.houseLayer.level >= maxLv);
    expect(stairPartsAboveMax.length).toBe(0);
    const stair = modularStairSpec(flat.blueprint!)!;
    expect(stair.w).toBeGreaterThanOrEqual(1.05);
  });

  it('takes the walls of a wing in front of somebody away, and no others', () => {
    const wall = (volumeId: string, z: number) => ({
      ...{ s: 'box' as const, x: 0, y: 0.3, z, w: 3.6, h: 2.8, d: 0.2, c: '#888888' },
      houseLayer: { level: 0, role: 'wall' as const, ext: true, volumeId, outNx: 0, outNz: -1 },
    });
    const chapel = {
      ...{ x: 0, y: 0, z: 0, w: 14, d: 20, h: 8, houseFall: 0, parts: [wall('nave', -9.4), wall('tower', 5.7), wall('annex', -9.4)] },
      blueprint: {
        storeyH: 2.8,
        massing: {
          volumes: [
            { id: 'nave', kind: 'rect', x: 0, z: -2, w: 13, d: 15 },
            { id: 'tower', kind: 'rect', x: 0, z: 7.5, w: 4, d: 4 },
            { id: 'annex', kind: 'rect', x: -6, z: -9, w: 2, d: 2 },
          ],
        },
      },
    };
    const kept = (x: number, z: number) => {
      const cut = splitHouseCut(chapel, { x, y: 0.3, z }, { x: 0, z: 1 })!;
      return [...cut.behind, ...cut.front].map((p) => p.houseLayer!.volumeId);
    };
    expect(kept(0, 3)).toEqual(['nave', 'annex']);
    // From the tower itself its back wall is behind them, and stays.
    expect(kept(0, 7.5)).toContain('tower');
  });

  it('tags cutaway upper-floor slabs, rugs, stairs, and interiors with storey/isRug metadata', () => {
    const game = Game.create(city, 'city.new-in-town', { seed: 3, player });
    const c = new WorldController(game);
    const open = c.getOpenWorld();
    const p0 = c.getPlayer();
    const flat = open.chunkAt(p0.x, p0.z).objects.find((o) => o.kind === 'building' && o.placeId === 'riverside.flat')!;
    const shell = flat.lod!.nearBuilder!();
    const furn = flat.lod!.interiorBuilder!().parts;
    const cut = splitHouseCut({ ...flat, parts: [...shell, ...furn] }, { x: flat.x - 4, y: 3.4, z: flat.z }, { x: 0.9, z: 0.3 })!;
    const dec = decomposeCutawayLayers(flat, cut, 3.4);
    expect(dec.upperFloorGroups.some((g) => g.level === 1 && g.isRug === false)).toBe(true);
    expect(dec.upperFloorGroups.some((g) => g.level === 1 && g.isRug === true)).toBe(true);
    expect(dec.stairGroups.every((g) => (g.level ?? 0) < 1)).toBe(true);
  });

  it('computes rigid face-locked texture matrix or null for near-edge-on faces', () => {
    const style = { id: 'woodcut', finish: 'grain' as const, strength: 0.35 } as unknown as Parameters<typeof surfaceMatrix>[0];
    // Edge-on determinant == 0 safely returns null
    expect(surfaceMatrix(style, 10, 20, 40, [40, 0, 20, 0])).toBeNull();
    // Valid basis (only asserted in environments supporting DOMMatrix)
    if (typeof DOMMatrix !== 'undefined') {
      const m = surfaceMatrix(style, 12, 34, 40, [40, 0, 0, -32]);
      expect(m).not.toBeNull();
      expect(m!.e).toBeCloseTo(12, 4);
      expect(m!.f).toBeCloseTo(34, 4);
      expect(m!.a).toBeGreaterThan(0);
      expect(m!.d).toBeLessThan(0);
    }
  });

  it('keeps exterior and interior storey counts aligned and preserves active partitions & lower exterior walls across 360°', () => {
    const game = Game.create(city, 'city.new-in-town', { seed: 3, player });
    const c = new WorldController(game);
    const open = c.getOpenWorld();
    const p0 = c.getPlayer();
    const flat = open.chunkAt(p0.x, p0.z).objects.find((o) => o.kind === 'building' && o.placeId === 'riverside.flat')!;
    expect(flat.blueprint!.storeys).toBe(maxStairStoreyOf(flat.blueprint!) + 1);
    expect(flat.blueprint!.storeys).toBe(2);

    // Every nearby modular building with <= 4 storeys has real rooms up to its exterior top storey
    const nearby = open
      .near(p0.x, p0.z, 120)
      .flatMap((ch) => ch.objects)
      .filter((o) => o.kind === 'building' && o.blueprint && o.blueprint.storeys <= 4);
    expect(nearby.length).toBeGreaterThan(10);
    for (const b of nearby) {
      expect(b.blueprint!.storeys, `${b.placeId ?? b.id} storeys mismatch`).toBe(maxStairStoreyOf(b.blueprint!) + 1);
    }

    // Active-storey interior partitions (axis: 'x' | 'z') are NEVER deleted across all 8 camera headings,
    // and all 4 lower-storey exterior wall faces stay solid on level-1 cutaway.
    const shell = flat.lod!.nearBuilder!();
    const furn = flat.lod!.interiorBuilder!().parts;
    const all = [...shell, ...furn];
    const lv1Partitions = shell.filter((p) => p.houseLayer?.level === 1 && p.houseLayer.role === 'wall' && !p.houseLayer.ext && p.houseLayer.axis);
    expect(lv1Partitions.length).toBeGreaterThan(0);
    const lv0ExtCount = shell.filter(
      (p) => p.houseLayer?.level === 0 && p.houseLayer.role === 'wall' && p.houseLayer.ext && !p.houseLayer.facadeOnly,
    ).length;
    expect(lv0ExtCount).toBeGreaterThan(0);

    const dirs = [
      { x: 0, z: 1 },
      { x: 0.707, z: 0.707 },
      { x: 1, z: 0 },
      { x: 0.707, z: -0.707 },
      { x: 0, z: -1 },
      { x: -0.707, z: -0.707 },
      { x: -1, z: 0 },
      { x: -0.707, z: 0.707 },
    ];
    for (const dir of dirs) {
      const cut = splitHouseCut({ ...flat, parts: all }, { x: flat.x - 2, y: 3.4, z: flat.z }, dir)!;
      expect(cut.level).toBe(1);
      const kept = [...cut.behind, ...cut.front];
      const keptLv1Partitions = kept.filter(
        (p) => p.houseLayer?.level === 1 && p.houseLayer.role === 'wall' && !p.houseLayer.ext && p.houseLayer.axis,
      );
      expect(keptLv1Partitions.length, `dir=${dir.x},${dir.z} dropped active partition`).toBe(lv1Partitions.length);
      const keptLv0Ext = kept.filter((p) => p.houseLayer?.level === 0 && p.houseLayer.role === 'wall' && p.houseLayer.ext);
      expect(keptLv0Ext.length, `dir=${dir.x},${dir.z} culled lower-storey exterior wall`).toBe(lv0ExtCount);
    }
  });
});
