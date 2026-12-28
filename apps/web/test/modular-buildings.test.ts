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
import { turnParts } from '../src/lib/world/prop-parts';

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

    // What is fixed on the outside (sills, lintels, bands) goes with the front: see `facadeOnly`.
    const northCount = parts.filter(
      (p) =>
        p.houseLayer?.role === 'wall' &&
        p.houseLayer.level === 0 &&
        p.houseLayer.ext &&
        !p.houseLayer.facadeOnly &&
        p.z < -bp.footprint.d / 2 + 0.65 &&
        p.x > -bp.footprint.w / 2 + 0.65 &&
        p.x < bp.footprint.w / 2 - 0.65,
    ).length;
    const eastCount = parts.filter(
      (p) =>
        p.houseLayer?.role === 'wall' &&
        p.houseLayer.level === 0 &&
        p.houseLayer.ext &&
        !p.houseLayer.facadeOnly &&
        p.x > bp.footprint.w / 2 - 0.65 &&
        p.z > -bp.footprint.d / 2 + 0.65 &&
        p.z < bp.footprint.d / 2 - 0.65,
    ).length;
    const westCount = parts.filter(
      (p) =>
        p.houseLayer?.role === 'wall' &&
        p.houseLayer.level === 0 &&
        p.houseLayer.ext &&
        !p.houseLayer.facadeOnly &&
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
          !p.houseLayer.facadeOnly &&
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
          !p.houseLayer.facadeOnly &&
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
          !p.houseLayer.facadeOnly &&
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
          !p.houseLayer.facadeOnly &&
          p.x < -bp.footprint.w / 2 + 0.65 &&
          p.z > -bp.footprint.d / 2 + 0.65 &&
          p.z < bp.footprint.d / 2 - 0.65,
      ).length,
    ).toBe(westCount);
  });

  it('separates plinth and level-0 floor slab vertically to prevent z-fighting', () => {
    const bp = blueprintFor({
      id: 'plinth-test',
      category: 'home',
      placeKind: 'home',
      kit: 'modern',
      w: 12,
      d: 8,
      storeys: 2,
      front: 'south',
    });
    const shell = buildNearModularShell(bp);
    const baseParts = shell.filter((p) => p.houseLayer?.level === 0 && p.houseLayer.role === 'base');
    const plinth = baseParts.find((p) => Math.abs(p.w - (bp.footprint.w + 0.08)) < 0.01)!;
    const slab = baseParts.find((p) => Math.abs(p.w - (bp.footprint.w - 0.08)) < 0.01)!;
    expect(plinth).toBeDefined();
    expect(slab).toBeDefined();
    expect(plinth.y + plinth.h).toBeLessThan(slab.y + slab.h - 0.01);
  });

  it('leaves zero stray exterior trim/mullion/jamb parts on culled faces across all 4 QuarterTurns and diagonal angles', () => {
    const bp = blueprintFor({
      id: 'rot-cut-test',
      category: 'home',
      placeKind: 'home',
      kit: 'modern',
      w: 14,
      d: 9,
      storeys: 2,
      front: 'south',
    });
    const rawParts = [...buildNearModularShell(bp), ...buildModularInterior(bp, 0, 0, 0).parts];
    const camDirs = [
      { x: 0, z: 1 },
      { x: -0.7, z: 0.7 },
      { x: 0.7, z: 0.7 },
      { x: 0.7, z: -0.7 },
      { x: -0.7, z: -0.7 },
    ];
    for (const turn of [0, 1, 2, 3] as const) {
      const w = turn % 2 ? bp.footprint.d : bp.footprint.w;
      const d = turn % 2 ? bp.footprint.w : bp.footprint.d;
      const obj = { x: 0, y: 0, z: 0, w, d, h: 7, parts: turnParts(rawParts, turn), houseFall: 0, blueprint: bp };
      for (const dir of camDirs) {
        const cut = splitHouseCut(obj, { x: 0, y: 0.3, z: 0 }, dir)!;
        expect(cut).not.toBeNull();
        const len = Math.hypot(dir.x, dir.z) || 1;
        const [nx, nz] = [dir.x / len, dir.z / len];
        const kept = [...cut.behind, ...cut.front].filter((p) => p.houseLayer?.role === 'wall' && p.houseLayer.ext && p.houseLayer.level === 0);
        for (const p of kept) {
          const onSouth = p.z > d / 2 - 0.65;
          const onNorth = p.z < -d / 2 + 0.65;
          const onEast = p.x > w / 2 - 0.65;
          const onWest = p.x < -w / 2 + 0.65;
          const onCorner = (onSouth || onNorth) && (onEast || onWest);
          if (onCorner) continue;
          if (onSouth && nz > 0.15) expect.fail(`turn=${turn} dir=(${dir.x},${dir.z}) leaked south part ${JSON.stringify(p)}`);
          if (onNorth && nz < -0.15) expect.fail(`turn=${turn} dir=(${dir.x},${dir.z}) leaked north part ${JSON.stringify(p)}`);
          if (onEast && nx > 0.15) expect.fail(`turn=${turn} dir=(${dir.x},${dir.z}) leaked east part ${JSON.stringify(p)}`);
          if (onWest && nx < -0.15) expect.fail(`turn=${turn} dir=(${dir.x},${dir.z}) leaked west part ${JSON.stringify(p)}`);
        }
      }
    }
  });

  it('richly furnishes home living room and kitchen without overlaps and stays era-authentic', () => {
    const bp = blueprintFor({
      id: 'rich-home',
      category: 'home',
      placeKind: 'home',
      kit: 'modern',
      w: 14,
      d: 9.8,
      storeys: 2,
      front: 'south',
    });
    const interior = buildModularInterior(bp, 0, 0, 0);
    const byRoom = new Map<string, typeof interior.placedAABBs>();
    for (const a of interior.placedAABBs) {
      let list = byRoom.get(a.roomId);
      if (!list) byRoom.set(a.roomId, (list = []));
      list.push(a);
    }
    const living = bp.rooms.find((r) => r.kind === 'living' || r.storey === 0)!;
    const livingItems = byRoom.get(living.id) ?? [];
    expect(livingItems.length).toBeGreaterThanOrEqual(3);
    // Check no overlap within any room.
    for (const [, items] of byRoom) {
      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          const a = items[i]!;
          const b = items[j]!;
          const overlap = a.minX < b.maxX - 0.01 && a.maxX > b.minX + 0.01 && a.minZ < b.maxZ - 0.01 && a.maxZ > b.minZ + 0.01;
          expect(overlap, `${a.id} overlaps ${b.id} in room ${a.roomId}`).toBe(false);
        }
      }
    }
    // Modern living room gets cozy non-solid rug.
    expect(interior.parts.some((p) => p.houseLayer?.role === 'base' && p.h < 0.05)).toBe(true);
    // Level-0 cutaway emits zero parts from upper storeys (no floating level-1 bedroom rug).
    const cutLv0 = splitHouseCut(
      {
        x: 0,
        y: 0,
        z: 0,
        w: bp.footprint.w,
        d: bp.footprint.d,
        h: 7,
        parts: [...buildNearModularShell(bp), ...interior.parts],
        houseFall: 0,
        blueprint: bp,
      },
      { x: 0, y: 0.3, z: 0 },
      { x: 0, z: 1 },
    )!;
    expect(cutLv0).not.toBeNull();
    expect([...cutLv0.behind, ...cutLv0.front].filter((p) => p.houseLayer && p.houseLayer.level > 0)).toHaveLength(0);

    // Pre-modern kits emit zero modern flatscreen TV colors.
    const forbidden = new Set(['#86c5da', '#3d5672', '#6fd3b0', '#1c222c', '#171b23']);
    for (const kit of ['primitive', 'medieval', 'industrial', 'arcane'] as const) {
      const kbp = blueprintFor({ id: `era:${kit}`, category: 'home', placeKind: 'home', kit, w: 12, d: 9, storeys: 2, front: 'south' });
      const ki = buildModularInterior(kbp, 0, 0, 0);
      for (const p of ki.parts) {
        expect(forbidden.has(p.c.toLowerCase()), `${kit} leaked modern screen color ${p.c}`).toBe(false);
      }
    }
  });
});

describe('house fronts', () => {
  const KITS = ['modern', 'medieval', 'industrial', 'steampunk', 'arcane', 'solarpunk'] as const;
  const house = (kit: (typeof KITS)[number], front: 'south' | 'north' = 'south', category: 'home' | 'infill' = 'home') =>
    blueprintFor({ id: `front-${kit}`, category, placeKind: category, kit, w: 12, d: 8, storeys: 2, front });

  it('are sized for people, whatever the world', () => {
    for (const kit of KITS) {
      const bp = house(kit);
      for (const door of bp.doors.filter((q) => q.kind === 'door')) {
        expect(door.w, kit).toBeGreaterThanOrEqual(0.9);
        expect(door.w, kit).toBeLessThanOrEqual(1.05);
        expect(door.h, kit).toBeGreaterThan(1.95);
        expect(door.h, kit).toBeLessThan(2.15);
      }
      for (const w of bp.windows) {
        expect(w.w, kit).toBeLessThan(2.1);
        expect(w.h, kit).toBeLessThan(2.2);
      }
    }
  });

  it('keep their name on one board over the door, on the side of the door, near and far', () => {
    for (const kit of KITS)
      for (const front of ['south', 'north'] as const) {
        const bp = house(kit, front);
        const side = front === 'north' ? -1 : 1;
        const [near, mid] = [buildNearModularShell(bp, { placeId: 'p', label: 'Home' }), buildMidFacade(bp, { named: true })];
        const [a, b] = [near, mid].map((parts) => parts.filter((p) => p.board));
        expect(a, `${kit} ${front}`).toHaveLength(1);
        expect(b, `${kit} ${front}`).toHaveLength(1);
        expect(Math.sign(a![0]!.z)).toBe(side);
        expect(a![0]!.z).toBeCloseTo(b![0]!.z, 5);
        expect(a![0]!.y).toBeCloseTo(b![0]!.y, 5);
      }
  });

  it('are the same height from every distance', () => {
    const top = (parts: readonly { y: number; h: number }[]) => Math.max(...parts.map((p) => p.y + p.h));
    for (const kit of KITS)
      for (const category of ['home', 'infill'] as const) {
        const bp = house(kit, 'south', category);
        const near = top(buildNearModularShell(bp));
        expect(Math.abs(top(buildMidFacade(bp)) - near), `${kit} ${category} mid`).toBeLessThan(0.16);
        expect(Math.abs(top(buildFarHull(bp)) - near), `${kit} ${category} far`).toBeLessThan(0.5);
        expect(buildFarHull(bp).length).toBeLessThanOrEqual(10);
      }
  });
});
