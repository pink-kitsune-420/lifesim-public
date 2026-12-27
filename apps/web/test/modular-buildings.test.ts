import { describe, expect, it } from 'vitest';
import {
  BUILDING_STYLE_PACKS,
  BUNDLED_MODS,
  DEFAULT_MODS,
  blueprintFor,
  modsForSetting,
  settingScenarios,
  type BuildingCategory,
  type BuildingVisualKit,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { buildFarHull, buildMidFacade, buildModularInterior, buildNearModularShell } from '../src/lib/world/modular-building';
import { splitHouseCut } from '../src/lib/world/house-parts';
import { OpenWorld } from '../src/lib/world/open-world';

const ALL_CATEGORIES: BuildingCategory[] = ['home', 'infill', 'venue', 'civic', 'industry', 'workshop', 'barn', 'sanitation', 'courthouse'];
const ALL_KITS = Object.keys(BUILDING_STYLE_PACKS) as BuildingVisualKit[];

describe('Slice A — Unified modular building blueprint model', () => {
  it('generates valid blueprints, far hulls, mid facades, and near shells across every category × all 14 kits', () => {
    expect(ALL_KITS.length).toBe(14);
    for (const kit of ALL_KITS) {
      for (const category of ALL_CATEGORIES) {
        const bp = blueprintFor({
          id: `test:${kit}:${category}`,
          category,
          placeKind: category === 'venue' ? 'cafe' : category,
          kit,
          w: category === 'industry' ? 12 : 9,
          d: category === 'industry' ? 9 : 7.5,
          storeys: category === 'barn' || category === 'sanitation' ? 1 : 2,
          front: 'south',
        });
        expect(bp.rooms.length).toBeGreaterThanOrEqual(1);
        expect(bp.doors.length).toBeGreaterThanOrEqual(1);
        // Primary street-side door must sit on the south face centered at offset 0.
        expect(bp.doors[0]!.side).toBe('s');
        expect(bp.doors[0]!.offset).toBe(0);

        const far = buildFarHull(bp);
        const mid = buildMidFacade(bp, { named: true });
        const near = buildNearModularShell(bp, { placeId: `p.${kit}.${category}`, label: `${kit} ${category}` });
        expect(far.length).toBeGreaterThanOrEqual(3);
        expect(far.length).toBeLessThanOrEqual(10);
        expect(mid.length).toBeGreaterThanOrEqual(3);
        expect(near.some((p) => p.houseLayer?.role === 'roof')).toBe(true);
        expect(near.some((p) => p.houseLayer?.role === 'wall' && p.houseLayer.ext)).toBe(true);
        expect(near.some((p) => p.houseLayer?.role === 'base')).toBe(true);

        // Room rects must lie inside the building footprint and never overlap on the same storey.
        for (let i = 0; i < bp.rooms.length; i++) {
          const r = bp.rooms[i]!;
          expect(r.rect.x - r.rect.w / 2).toBeGreaterThanOrEqual(-bp.footprint.w / 2 - 0.01);
          expect(r.rect.x + r.rect.w / 2).toBeLessThanOrEqual(bp.footprint.w / 2 + 0.01);
          expect(r.rect.z - r.rect.d / 2).toBeGreaterThanOrEqual(-bp.footprint.d / 2 - 0.01);
          expect(r.rect.z + r.rect.d / 2).toBeLessThanOrEqual(bp.footprint.d / 2 + 0.01);
          for (let j = i + 1; j < bp.rooms.length; j++) {
            const o = bp.rooms[j]!;
            if (r.storey !== o.storey) continue;
            const ox = Math.abs(r.rect.x - o.rect.x) < (r.rect.w + o.rect.w) / 2 - 0.01;
            const oz = Math.abs(r.rect.z - o.rect.z) < (r.rect.d + o.rect.d) / 2 - 0.01;
            expect(ox && oz, `rooms ${r.id} and ${o.id} overlap in ${kit}/${category}`).toBe(false);
          }
        }
      }
    }
  });

  it('produces identical blueprints deterministically without mutating game.rng', () => {
    const mods = modsForSetting(BUNDLED_MODS, 'city', DEFAULT_MODS, DEFAULT_MODS);
    const { content } = loadMods(BUNDLED_MODS, mods);
    const sc = settingScenarios(content, 'city')[0]!;
    const game = Game.create(content, sc.id, {
      seed: 99,
      player: { name: 'Vera', pronouns: 'she', age: 27 },
      options: { 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never' },
    });
    const beforeWorld = structuredClone(game.world);
    const ow = new OpenWorld(game.world);
    ow.refresh();
    const c1 = ow.chunk(0, 0);
    const ow2 = new OpenWorld(game.world);
    ow2.refresh();
    const c2 = ow2.chunk(0, 0);

    const b1 = c1.objects.filter((o) => o.kind === 'building');
    const b2 = c2.objects.filter((o) => o.kind === 'building');
    expect(b1.length).toBeGreaterThan(10);
    expect(b1.length).toBe(b2.length);
    for (let i = 0; i < b1.length; i++) {
      expect(b1[i]!.blueprint).toEqual(b2[i]!.blueprint);
      expect(b1[i]!.blueprint).toBeDefined();
      expect(b1[i]!.houseFall).toBe(0);
      expect(b1[i]!.lod?.far.length).toBeGreaterThanOrEqual(3);
    }

    // Verify street-side door alignment for every named plot building.
    for (const o of b1) {
      if (!o.placeId) continue;
      const door = c1.doors.find((d) => d.placeId === o.placeId && !d.openAir);
      if (!door) continue;
      const expectedZ = o.blueprint!.front === 'south' ? o.z + o.d / 2 : o.z - o.d / 2;
      expect(Math.abs(door.x - o.x)).toBeLessThan(0.5);
      expect(Math.abs(door.z - expectedZ)).toBeLessThan(1.5);
    }

    // Replay equality invariant: chunk generation never mutates world or game.rng.
    expect(game.world).toEqual(beforeWorld);
    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });

  it('aligns interior room zones with blueprint rooms', () => {
    const bp = blueprintFor({
      id: 'align-test',
      placeId: 'place.align',
      category: 'home',
      placeKind: 'home',
      kit: 'medieval',
      w: 9,
      d: 7.5,
      storeys: 2,
      front: 'north',
    });
    const interior = buildModularInterior(bp, 40, 60, 0);
    expect(interior.rooms.length).toBe(bp.rooms.length);
    for (let i = 0; i < bp.rooms.length; i++) {
      const r = bp.rooms[i]!;
      const z = interior.rooms[i]!;
      expect(z.roomId).toBe(r.id);
      expect(z.level).toBe(r.storey);
      expect(Math.abs(z.maxX - z.minX - r.rect.w)).toBeLessThan(0.05);
      expect(Math.abs(z.maxZ - z.minZ - r.rect.d)).toBeLessThan(0.05);
    }
  });

  it('keeps 100% of back exterior walls intact on cutaway and skips solid buildings from outside', () => {
    const bp = blueprintFor({
      id: 'cut-test',
      category: 'home',
      placeKind: 'home',
      kit: 'modern',
      w: 12,
      d: 8,
      storeys: 2,
      front: 'south',
    });
    const parts = [...buildNearModularShell(bp), ...buildModularInterior(bp, 50, 50, 0).parts];
    const obj = { x: 50, y: 0, z: 50, w: bp.footprint.w, d: bp.footprint.d, h: 7, parts, houseFall: 0, blueprint: bp };

    // Solid building and modular town buildings never peel open when player is outside (even along camera ray).
    expect(splitHouseCut({ ...obj, solid: true }, { x: 50, y: 0, z: 42 }, { x: 0, z: 10 })).toBeNull();
    expect(splitHouseCut({ ...obj, solid: false }, { x: 50, y: 0, z: 42 }, { x: 0, z: 10 })).toBeNull();

    const northCount = parts.filter(
      (p) =>
        p.houseLayer?.role === 'wall' &&
        p.houseLayer.level === 0 &&
        p.houseLayer.ext &&
        p.z < -bp.footprint.d / 2 + 0.65 &&
        p.x > -bp.footprint.w / 2 + 0.65 &&
        p.x < bp.footprint.w / 2 - 0.65,
    ).length;
    const eastCount = parts.filter(
      (p) =>
        p.houseLayer?.role === 'wall' &&
        p.houseLayer.level === 0 &&
        p.houseLayer.ext &&
        p.x > bp.footprint.w / 2 - 0.65 &&
        p.z > -bp.footprint.d / 2 + 0.65 &&
        p.z < bp.footprint.d / 2 - 0.65,
    ).length;
    const westCount = parts.filter(
      (p) =>
        p.houseLayer?.role === 'wall' &&
        p.houseLayer.level === 0 &&
        p.houseLayer.ext &&
        p.x < -bp.footprint.w / 2 + 0.65 &&
        p.z > -bp.footprint.d / 2 + 0.65 &&
        p.z < bp.footprint.d / 2 - 0.65,
    ).length;

    // SW camera (-x, +z): player inside at (48, 49) -> north + east back walls 100% preserved.
    const cutSW = splitHouseCut(obj, { x: 48, y: 0, z: 49 }, { x: -10, z: 10 })!;
    expect(cutSW).not.toBeNull();
    const keptSW = [...cutSW.behind, ...cutSW.front];
    expect(
      keptSW.filter(
        (p) =>
          p.houseLayer?.role === 'wall' &&
          p.houseLayer.level === 0 &&
          p.houseLayer.ext &&
          p.z < -bp.footprint.d / 2 + 0.65 &&
          p.x > -bp.footprint.w / 2 + 0.65 &&
          p.x < bp.footprint.w / 2 - 0.65,
      ).length,
    ).toBe(northCount);
    expect(
      keptSW.filter(
        (p) =>
          p.houseLayer?.role === 'wall' &&
          p.houseLayer.level === 0 &&
          p.houseLayer.ext &&
          p.x > bp.footprint.w / 2 - 0.65 &&
          p.z > -bp.footprint.d / 2 + 0.65 &&
          p.z < bp.footprint.d / 2 - 0.65,
      ).length,
    ).toBe(eastCount);

    // SE camera (+x, +z): player inside at (52, 49) -> north + west back walls 100% preserved.
    const cutSE = splitHouseCut(obj, { x: 52, y: 0, z: 49 }, { x: 10, z: 10 })!;
    expect(cutSE).not.toBeNull();
    const keptSE = [...cutSE.behind, ...cutSE.front];
    expect(
      keptSE.filter(
        (p) =>
          p.houseLayer?.role === 'wall' &&
          p.houseLayer.level === 0 &&
          p.houseLayer.ext &&
          p.z < -bp.footprint.d / 2 + 0.65 &&
          p.x > -bp.footprint.w / 2 + 0.65 &&
          p.x < bp.footprint.w / 2 - 0.65,
      ).length,
    ).toBe(northCount);
    expect(
      keptSE.filter(
        (p) =>
          p.houseLayer?.role === 'wall' &&
          p.houseLayer.level === 0 &&
          p.houseLayer.ext &&
          p.x < -bp.footprint.w / 2 + 0.65 &&
          p.z > -bp.footprint.d / 2 + 0.65 &&
          p.z < bp.footprint.d / 2 - 0.65,
      ).length,
    ).toBe(westCount);
  });
});
