import { describe, expect, it } from 'vitest';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  blueprintFor,
  legacyMassingAdapter,
  modsForSetting,
  settingScenarios,
  type BuildingArchetypeId,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { decomposeCutawayLayers } from '../src/components/world/cutaway-sort';
import { eraPropOverride } from '../src/lib/world/era-props';
import { splitHouseCut } from '../src/lib/world/house-parts';
import { buildFarHull, buildMidFacade, buildModularInterior, buildNearModularShell, perimeterWallSolids } from '../src/lib/world/modular-building';
import { OpenWorld } from '../src/lib/world/open-world';
import { ringWallParts, tieredBowlWedgeParts, turnParts } from '../src/lib/world/prop-parts';
import { createRoomOccupancy, findOverlappingPairs, overlaps2D, tryFindRadialWallSlot } from '../src/lib/world/room-slot-solver';
import { propColorsFor } from '../src/lib/world/scene-plan';
import type { WorldAABB } from '../src/lib/world/world-interfaces';

function hitsWallAt(solids: readonly WorldAABB[], x: number, z: number, y = 0.5, r = 0.25): boolean {
  return solids.some(
    (s) =>
      (s.baseM ?? 0) < y + 1.5 &&
      (s.baseM ?? 0) + (s.heightM ?? 3) > y + 0.15 &&
      s.minX < x + r &&
      s.maxX > x - r &&
      s.minZ < z + r &&
      s.maxZ > z - r,
  );
}

describe('v0.11 M1 — Composable Modular Building Engine & Triad Archetypes', () => {
  it('adapts legacy { w, d } blueprints cleanly and builds all 5 massing volume kinds', () => {
    const legacy = legacyMassingAdapter(10, 8, 2, 'gable');
    expect(legacy.archetype).toBe('legacy-box');
    expect(legacy.primaryKind).toBe('rect');
    expect(legacy.hasCourtyard).toBe(false);
    expect(legacy.volumes).toHaveLength(1);
    expect(legacy.volumes[0]!.kind).toBe('rect');

    const archetypes: {
      archetype: BuildingArchetypeId;
      kit: 'modern' | 'primitive' | 'medieval';
      kind: string;
      w: number;
      d: number;
      expectKind: string;
    }[] = [
      { archetype: 'round-hut', kit: 'primitive', kind: 'home', w: 7.5, d: 7.5, expectKind: 'drum' },
      { archetype: 'council-lodge', kit: 'primitive', kind: 'council-lodge', w: 11.5, d: 11.5, expectKind: 'drum' },
      { archetype: 'drying-canopy', kit: 'primitive', kind: 'drying-canopy', w: 9, d: 6.5, expectKind: 'canopy' },
      { archetype: 'stadium-arena', kit: 'modern', kind: 'stadium', w: 20, d: 17, expectKind: 'bowl' },
      { archetype: 'castle-keep', kit: 'medieval', kind: 'castle', w: 30, d: 24, expectKind: 'rect' },
      { archetype: 'courtyard-mansion', kit: 'modern', kind: 'mansion', w: 16, d: 14, expectKind: 'rect' },
      { archetype: 'rail-depot', kit: 'modern', kind: 'depot', w: 11.2, d: 5.4, expectKind: 'canopy' },
      { archetype: 'courthouse-jail', kit: 'modern', kind: 'courthouse', w: 12, d: 9, expectKind: 'rect' },
      { archetype: 'casino-theatre', kit: 'modern', kind: 'casino', w: 15, d: 12, expectKind: 'rect' },
      { archetype: 'clear-span-factory', kit: 'modern', kind: 'factory', w: 15, d: 11, expectKind: 'rect' },
    ];

    for (const spec of archetypes) {
      const bp = blueprintFor({
        id: `test:${spec.archetype}`,
        category:
          spec.archetype === 'stadium-arena' || spec.archetype === 'rail-depot'
            ? 'civic'
            : spec.archetype === 'clear-span-factory'
              ? 'industry'
              : 'home',
        placeKind: spec.kind,
        archetype: spec.archetype,
        kit: spec.kit,
        w: spec.w,
        d: spec.d,
        storeys: 2,
      });
      expect(bp.archetype).toBe(spec.archetype);
      expect(bp.massing.primaryKind).toBe(spec.expectKind);
      expect(bp.doors[0]?.side).toBe('s');
      expect(bp.doors[0]?.offset).toBe(0);
    }

    const castle = blueprintFor({ id: 'c', placeKind: 'castle', archetype: 'castle-keep', kit: 'medieval', w: 30, d: 24, storeys: 3 });
    expect(castle.massing.hasCourtyard).toBe(true);
    expect(castle.massing.volumes.some((v) => v.kind === 'courtyard' && v.isVoid)).toBe(true);
    expect(castle.massing.volumes.filter((v) => v.kind === 'drum').length).toBe(4);
  });

  it('preserves cylindrical/ring silhouettes across far, mid, and near LODs with zero glass windows in primitive', () => {
    const roundCases = [
      { id: 'hut', kit: 'primitive' as const, archetype: 'round-hut' as const, placeKind: 'home' },
      { id: 'lodge', kit: 'primitive' as const, archetype: 'council-lodge' as const, placeKind: 'council-lodge' },
      { id: 'mill', kit: 'medieval' as const, archetype: 'windmill' as const, placeKind: 'mill' },
      { id: 'dome', kit: 'lunar' as const, archetype: 'outpost-dome' as const, placeKind: 'home' },
      { id: 'spire', kit: 'fey' as const, archetype: 'crystal-spire' as const, placeKind: 'home' },
      { id: 'pod', kit: 'otherworld' as const, archetype: 'grown-pod' as const, placeKind: 'home' },
    ];
    for (const rc of roundCases) {
      const bp = blueprintFor({ id: rc.id, kit: rc.kit, archetype: rc.archetype, placeKind: rc.placeKind, w: 9, d: 9, storeys: 2 });
      const far = buildFarHull(bp);
      const mid = buildMidFacade(bp, { named: true });
      const near = buildNearModularShell(bp, { placeId: rc.id, label: rc.id });

      expect(
        far.some((p) => p.s === 'cyl'),
        `${rc.id} far should stay cylindrical`,
      ).toBe(true);
      expect(
        mid.some((p) => p.s === 'cyl'),
        `${rc.id} mid should stay cylindrical`,
      ).toBe(true);
      // Near shell must emit radial outward-normal ring wall segments instead of a 4-wall rectangle.
      const ringSegs = near.filter((p) => p.houseLayer?.role === 'wall' && p.houseLayer.ext && p.houseLayer.outNx !== undefined);
      expect(ringSegs.length, `${rc.id} near should emit ring wall segments`).toBeGreaterThanOrEqual(8);
      if (rc.kit === 'primitive') {
        expect(
          near.some((p) => p.glass),
          `${rc.id} primitive hut must not emit glass windows`,
        ).toBe(false);
        expect(bp.storeys).toBe(1);
      }
    }
  });

  it('builds radial/compound colliders honoring openSides canopies, courtyard voids, bowl gates, and stairs', () => {
    // 1. Round hut south door entry clear
    const hut = blueprintFor({ id: 'hut', kit: 'primitive', archetype: 'round-hut', placeKind: 'home', w: 7.5, d: 7.5, storeys: 1 });
    const hutSolids = perimeterWallSolids(hut, 0, 0, 0);
    expect(hitsWallAt(hutSolids, 0, hut.footprint.d / 2 - 0.1, 0.35)).toBe(false);
    expect(hitsWallAt(hutSolids, 0, 0, 0.35)).toBe(false);

    // 2. Drying canopy open sides walkable (south, east, west open)
    const canopy = blueprintFor({ id: 'canopy', kit: 'primitive', archetype: 'drying-canopy', placeKind: 'drying-canopy', w: 9, d: 6, storeys: 1 });
    const canopySolids = perimeterWallSolids(canopy, 0, 0, 0);
    expect(hitsWallAt(canopySolids, 0, canopy.footprint.d / 2 - 0.1, 0.35)).toBe(false);
    expect(hitsWallAt(canopySolids, canopy.footprint.w / 2 - 0.1, 0, 0.35)).toBe(false);
    expect(hitsWallAt(canopySolids, -canopy.footprint.w / 2 + 0.1, 0, 0.35)).toBe(false);

    // 3. Courtyard mansion central courtyard void open and walkable
    const mansion = blueprintFor({ id: 'mansion', kit: 'modern', archetype: 'courtyard-mansion', placeKind: 'mansion', w: 16, d: 14, storeys: 2 });
    const mansionSolids = perimeterWallSolids(mansion, 0, 0, 0);
    expect(hitsWallAt(mansionSolids, 0, 0, 0.35)).toBe(false);
    // Grand stair ramp present in double-height north wing
    expect(mansionSolids.some((s) => !!s.ramp)).toBe(true);

    // 4. Stadium arena south gate open to pitch
    const arena = blueprintFor({ id: 'arena', kit: 'modern', archetype: 'stadium-arena', placeKind: 'stadium', w: 20, d: 17, storeys: 2 });
    const arenaSolids = perimeterWallSolids(arena, 0, 0, 0);
    expect(hitsWallAt(arenaSolids, 0, arena.footprint.d * 0.38, 0.35)).toBe(false);
    expect(hitsWallAt(arenaSolids, 0, 0, 0.35)).toBe(false);

    // 5. Spiral stair treads emitted inside multi-storey windmill drum
    const mill = blueprintFor({ id: 'mill', kit: 'medieval', archetype: 'windmill', placeKind: 'mill', w: 9, d: 9, storeys: 2 });
    const millNear = buildNearModularShell(mill);
    expect(millNear.some((p) => p.houseLayer?.role === 'stair')).toBe(true);

    // 6. Mezzanine slab emitted inside double-height casino-theatre
    const theatre = blueprintFor({ id: 'theatre', kit: 'modern', archetype: 'casino-theatre', placeKind: 'casino', w: 15, d: 12, storeys: 2 });
    const theatreNear = buildNearModularShell(theatre);
    expect(theatreNear.some((p) => p.houseLayer?.role === 'floor' && p.houseLayer.level === 1)).toBe(true);
  });

  it('places radial and polygonal furniture inside curved rooms with angular normals and zero overlap', () => {
    const circleOcc = createRoomOccupancy(
      { minX: -4, maxX: 4, minZ: -4, maxZ: 4, shape: { kind: 'circle', cx: 0, cz: 0, radius: 3.8 } },
      [],
      [{ id: 'south-door', x: 0, z: 3.6, kind: 'exit' }],
      0.85,
    );
    const s1 = tryFindRadialWallSlot(circleOcc, 'hearth-bench', 1.2, 0.6)!;
    const s2 = tryFindRadialWallSlot(circleOcc, 'storage-basket', 0.9, 0.6)!;
    expect(s1).not.toBeNull();
    expect(s2).not.toBeNull();
    expect(s1.wall).toBe('radial');
    expect(s1.normal).toBeDefined();
    expect(Math.hypot(s1.normal!.x, s1.normal!.z)).toBeCloseTo(1, 2);
    // Verify 4 corners lie inside circle radius
    for (const [cx, cz] of [
      [s1.aabb.minX, s1.aabb.minZ],
      [s1.aabb.maxX, s1.aabb.minZ],
      [s1.aabb.maxX, s1.aabb.maxZ],
      [s1.aabb.minX, s1.aabb.maxZ],
    ] as const) {
      expect(Math.hypot(cx, cz)).toBeLessThanOrEqual(3.81);
    }
    expect(findOverlappingPairs([s1.aabb, s2.aabb], 0.005)).toEqual([]);
    for (const dz of circleOcc.doorZones) {
      expect(overlaps2D(s1.aabb, dz, 0)).toBe(false);
    }

    // Polygonal octagon room containment check
    const octPts: [number, number][] = Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2;
      return [Math.cos(a) * 4, Math.sin(a) * 4];
    });
    const polyOcc = createRoomOccupancy({ minX: -4, maxX: 4, minZ: -4, maxZ: 4, shape: { kind: 'polygon', points: octPts } }, [], [], 0.7);
    const p1 = tryFindRadialWallSlot(polyOcc, 'altar', 1.1, 0.6);
    expect(p1).not.toBeNull();
    expect(p1!.wall).toBe('radial');
  });

  it('performs radial normal cutaway culling and non-clamping per-wing cutaway decomposition', () => {
    const lodge = blueprintFor({
      id: 'lodge',
      kit: 'primitive',
      archetype: 'council-lodge',
      placeKind: 'council-lodge',
      w: 11.5,
      d: 11.5,
      storeys: 1,
    });
    const parts = [...buildNearModularShell(lodge), ...buildModularInterior(lodge, 0, 0, 0).parts];
    const obj = { x: 0, y: 0, z: 0, w: lodge.footprint.w, d: lodge.footprint.d, h: 6, parts, houseFall: 0, blueprint: lodge };
    const cut = splitHouseCut(obj, { x: 0, y: 0.3, z: 0 }, { x: 0, z: 10 })!;
    expect(cut).not.toBeNull();
    const keptWalls = [...cut.behind, ...cut.front].filter(
      (p) => p.houseLayer?.role === 'wall' && p.houseLayer.ext && p.houseLayer.outNz !== undefined,
    );
    // All kept walls must NOT face straight toward the camera (+Z)
    expect(keptWalls.some((p) => p.houseLayer!.outNz! > 0.25)).toBe(false);
    // Back arc (-Z) must stay intact
    expect(keptWalls.some((p) => p.houseLayer!.outNz! < -0.5)).toBe(true);

    const decomp = decomposeCutawayLayers(obj, cut, 0);
    expect(decomp.wallGroups.some((g) => g.side === 'radial')).toBe(true);
  });

  it('spawns deterministic Triad landmark archetypes without mutating game.rng', () => {
    const triad: { setting: string; coords: readonly [number, number][]; expectedArchetypes: readonly BuildingArchetypeId[] }[] = [
      {
        setting: 'city',
        coords: [
          [0, 0],
          [1, 0],
          [0, -1],
          [1, -1],
          // Too large for a street: the arena has ground of its own beyond the last one.
          [0, -2],
        ],
        expectedArchetypes: ['courtyard-mansion', 'casino-theatre', 'stadium-arena', 'clear-span-factory'],
      },
      {
        setting: 'stone-hearth',
        coords: [[0, 0]],
        expectedArchetypes: ['round-hut', 'council-lodge', 'drying-canopy', 'cavern-entrance'],
      },
      {
        setting: 'aldermere',
        coords: [
          [0, 0],
          [1, 0],
          [0, -1],
        ],
        expectedArchetypes: ['castle-keep', 'vaulted-chapel', 'windmill', 'lean-to-smithy', 'guildhall', 'watchtower'],
      },
    ];
    for (const t of triad) {
      const mods = modsForSetting(BUNDLED_MODS, t.setting, DEFAULT_MODS, DEFAULT_MODS);
      const { content } = loadMods(BUNDLED_MODS, mods);
      const sc = settingScenarios(content, t.setting)[0]!;
      const game = Game.create(content, sc.id, { seed: 3, player: { name: 'Wren', pronouns: 'she', age: 27 } });
      const before = structuredClone(game.world);
      const ow = new OpenWorld(game.world);
      ow.refresh();
      const found = new Set<BuildingArchetypeId>();
      for (const [cx, cy] of t.coords) {
        const ch = ow.chunk(cx, cy);
        for (const o of ch.objects) {
          if (o.blueprint?.archetype) found.add(o.blueprint.archetype);
        }
      }
      for (const arch of t.expectedArchetypes) {
        expect(found.has(arch), `${t.setting} should spawn archetype '${arch}' (found: ${[...found].join(', ')})`).toBe(true);
      }
      expect(game.world).toEqual(before);
      expect(Game.replay(content, game.log).world).toEqual(game.world);
    }
  });

  it('emits thin tangent-rotated ring panels, circular bowl portal, primitive furniture, and spiral stair ramps', () => {
    // 1. Thin tangent-rotated drum walls (>= 16 panels, d <= 0.26, yaw defined)
    const ring = ringWallParts({
      cx: 0,
      cz: 0,
      y0: 0,
      h: 2.8,
      rx: 3.75,
      rz: 3.75,
      sides: 12,
      wallT: 0.22,
      wallColor: '#c8a982',
      trimColor: '#6b472a',
      doorAngles: [{ angleRad: Math.PI / 2, width: 1.4, h: 2.1 }],
    });
    const wallPanels = ring.filter((p) => p.s === 'box' && p.h >= 2.0 && p.yaw !== undefined);
    expect(wallPanels.length).toBeGreaterThanOrEqual(12);
    for (const p of wallPanels) {
      expect(p.d).toBeLessThanOrEqual(0.26);
      expect(p.yaw).toBeDefined();
    }

    // 2. turnParts rotates yaw without swapping local w/d
    const sample = wallPanels[0]!;
    for (let t = 0; t < 4; t++) {
      const turned = turnParts([sample], t)[0]!;
      expect(turned.w).toBe(sample.w);
      expect(turned.d).toBe(sample.d);
      expect(turned.yaw).toBeCloseTo((sample.yaw ?? 0) + t * (Math.PI / 2), 6);
    }

    // 3. Circular tiered stadium bowl with tangent yaw wedges, open ground south gate, and overhead portal bridge
    const bowl = tieredBowlWedgeParts({
      cx: 0,
      cz: 0,
      y0: 0,
      rx: 10,
      rz: 8.5,
      innerRatio: 0.52,
      tiers: 3,
      sides: 14,
      tierH: 1.4,
      wallColor: '#b8c0c8',
      seatColor: '#4c7ea8',
      pitchColor: '#4d8c4a',
      accentColor: '#e5a44c',
    });
    const wedges = bowl.filter((p) => p.s === 'box' && p.yaw !== undefined);
    expect(wedges.length).toBeGreaterThanOrEqual(40);
    // South gate ground level (y0 === 0, z > 5, |x| < 1.2) must be clear
    expect(wedges.some((p) => p.y < 0.5 && p.z > 5 && Math.abs(p.x) < 1.2)).toBe(false);
    // Top tier portal bridge spans overhead at south gate
    expect(wedges.some((p) => p.y >= 2.6 && p.z > 5 && Math.abs(p.x) < 1.2)).toBe(true);

    // 4. Primitive interior furniture overrides return authentic shapes and null for modern
    const primColors = propColorsFor('living', 'primitive');
    const modColors = propColorsFor('living', undefined);
    for (const kind of ['bed', 'sofa', 'armchair', 'wardrobe', 'bookcase', 'coffee-table'] as const) {
      const primParts = eraPropOverride(kind, 1.4, 0.9, primColors, 'primitive');
      expect(primParts, `primitive ${kind} should override`).not.toBeNull();
      expect(primParts!.length).toBeGreaterThanOrEqual(4);
      expect(eraPropOverride(kind, 1.4, 0.9, modColors, 'modern'), `modern ${kind} should stay default`).toBeNull();
    }

    // 5. Multi-storey spiral-stair drums emit 4 connected walkable ramp colliders per storey
    for (const arch of ['windmill', 'watchtower', 'castle-keep'] as const) {
      const bp = blueprintFor({
        id: `spiral:${arch}`,
        kit: 'medieval',
        archetype: arch,
        placeKind: arch === 'windmill' ? 'mill' : arch === 'watchtower' ? 'tower' : 'castle',
        w: arch === 'castle-keep' ? 30 : 9,
        d: arch === 'castle-keep' ? 24 : 9,
        storeys: 2,
      });
      const ramps = perimeterWallSolids(bp, 0, 0, 0).filter((s) => !!s.ramp);
      expect(ramps.length, `${arch} should emit spiral stair ramps`).toBeGreaterThanOrEqual(4);
    }
  });
});
