import { describe, expect, it } from 'vitest';
import { blueprintFor } from '@lifesim/bundled';
import { decomposeCutawayLayers } from '../src/components/world/cutaway-sort';
import { orderFrom } from '../src/components/world/paint-spin-2d';
import { paintOrder } from '../src/components/world/prop-paint-2d';
import { splitHeading } from '../src/components/world/view-2d';
import { splitHouseCut } from '../src/lib/world/house-parts';
import { buildModularInterior, buildNearModularShell } from '../src/lib/world/modular-building';
import { turnParts } from '../src/lib/world/prop-parts';

function makeHomeBlueprint(front: 'south' | 'north' = 'south') {
  return blueprintFor({
    id: `rot-home-${front}`,
    placeId: 'home',
    category: 'home',
    placeKind: 'home',
    kit: 'modern',
    w: 12,
    d: 8.4,
    storeys: 2,
    front,
    shopfront: true,
    awning: '#c96f4a',
  });
}

describe('Wave 2.6 — 2D 360-degree rotation cutaway & depth-sorting invariants', () => {
  it('separates plinth and level-0 slab vertically and paints wood floor on top across square-on & all 4 spin quadrants', () => {
    const bp = makeHomeBlueprint('south');
    const shell = buildNearModularShell(bp, { placeId: 'home', label: 'Your flat' });
    const interior = buildModularInterior(bp, 0, 0, 0);
    const all = [...shell, ...interior.parts];

    const baseParts = shell.filter((p) => p.houseLayer?.level === 0 && p.houseLayer.role === 'base');
    const plinth = baseParts.find((p) => Math.abs(p.w - (bp.footprint.w + 0.08)) < 0.01)!;
    const slab = baseParts.find((p) => Math.abs(p.w - (bp.footprint.w - 0.08)) < 0.01)!;
    const doorstep = baseParts.find((p) => p.c === '#b9b2a6')!;
    const rug = interior.parts.find((p) => p.houseLayer?.level === 0 && p.houseLayer.role === 'base' && p.h < 0.05)!;

    expect(plinth).toBeDefined();
    expect(slab).toBeDefined();
    expect(doorstep).toBeDefined();
    expect(rug).toBeDefined();

    // Plinth (0..0.22) and doorstep (0..0.22) sit strictly beneath level-0 wood slab (0.22..0.30).
    expect(plinth.y + plinth.h).toBeLessThanOrEqual(slab.y + 1e-6);
    expect(doorstep.houseLayer?.role).toBe('base');
    expect(doorstep.y + doorstep.h).toBeLessThanOrEqual(slab.y + 1e-6);

    const floorSet = [plinth, slab, rug];
    const sqOrder = paintOrder(floorSet);
    expect(sqOrder.indexOf(plinth)).toBeLessThan(sqOrder.indexOf(slab));
    expect(sqOrder.indexOf(slab)).toBeLessThan(sqOrder.indexOf(rug));

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const spOrder = orderFrom(floorSet, sx, sz);
        expect(spOrder.indexOf(plinth), `sx=${sx}, sz=${sz} put slab beneath plinth`).toBeLessThan(spOrder.indexOf(slab));
        expect(spOrder.indexOf(slab), `sx=${sx}, sz=${sz} put rug beneath slab`).toBeLessThan(spOrder.indexOf(rug));
      }
    }
    // Sanity check unused variable
    expect(all.length).toBeGreaterThan(20);
  });

  it('tags stairs explicitly as role=stair and culls facadeOnly signboard/awning indoors across all turns & headings', () => {
    for (const front of ['south', 'north'] as const) {
      const bp = makeHomeBlueprint(front);
      const rawShell = buildNearModularShell(bp, { placeId: 'home', label: 'Your flat' });

      const stairParts = rawShell.filter((p) => p.houseLayer?.role === 'stair');
      expect(stairParts.length).toBeGreaterThanOrEqual(10);

      const signboard = rawShell.find((p) => Math.abs(p.y - 2.78) < 0.01 && Math.abs(p.h - 0.62) < 0.01);
      const awnings = rawShell.filter((p) => Math.abs(p.y - 2.55) < 0.01);
      expect(signboard, 'signboard missing').toBeDefined();
      expect(signboard?.houseLayer?.facadeOnly).toBe(true);
      expect(awnings.length).toBeGreaterThan(0);
      for (const aw of awnings) expect(aw.houseLayer?.facadeOnly).toBe(true);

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
      for (const turn of [0, 1, 2, 3] as const) {
        const w = turn % 2 ? bp.footprint.d : bp.footprint.w;
        const d = turn % 2 ? bp.footprint.w : bp.footprint.d;
        const turned = turnParts(rawShell, turn);
        for (const dir of dirs) {
          const cut = splitHouseCut(
            { x: 0, y: 0, z: 0, w, d, h: bp.storeys * bp.storeyH + 0.3, parts: turned, houseFall: 0, blueprint: bp },
            { x: 0, y: 0.3, z: 0 },
            dir,
          )!;
          expect(cut).not.toBeNull();
          const kept = [...cut.behind, ...cut.front];
          expect(kept.some((p) => p.houseLayer?.facadeOnly)).toBe(false);
        }
      }
    }
  });

  it('keeps exactly one far back corner pilaster per level across all 4 diagonal headings', () => {
    const bp = makeHomeBlueprint('south');
    const rawParts = buildNearModularShell(bp, { placeId: 'home', label: 'Your flat' });
    const diagonals = [45, 135, 225, 315];

    for (const deg of diagonals) {
      const rad = (deg * Math.PI) / 180;
      const { turn, lean } = splitHeading(rad);
      const w = turn % 2 ? bp.footprint.d : bp.footprint.w;
      const d = turn % 2 ? bp.footprint.w : bp.footprint.d;
      const parts = turnParts(rawParts, turn);
      const camDir = { x: -Math.sin(lean), z: Math.cos(lean) };
      const cut = splitHouseCut(
        { x: 0, y: 0, z: 0, w, d, h: bp.storeys * bp.storeyH + 0.3, parts, houseFall: 0, blueprint: bp },
        { x: 0, y: 0.3, z: 0 },
        camDir,
      )!;
      expect(cut).not.toBeNull();
      const len = Math.hypot(camDir.x, camDir.z) || 1;
      const [nx, nz] = [camDir.x / len, camDir.z / len];
      const corners = [...cut.behind, ...cut.front].filter((p) => {
        if (!(p.houseLayer?.role === 'wall' && p.houseLayer.ext && p.houseLayer.level === 0)) return false;
        const onS = p.z > d / 2 - 0.65;
        const onN = p.z < -d / 2 + 0.65;
        const onE = p.x > w / 2 - 0.65;
        const onW = p.x < -w / 2 + 0.65;
        return (onS || onN) && (onE || onW);
      });
      const pilasters = corners.filter((p) => Math.abs(p.w - 0.26) < 0.02 && Math.abs(p.d - 0.26) < 0.02);
      expect(pilasters.length, `deg=${deg} should keep exactly 1 far corner pilaster; all corners=${JSON.stringify(corners)}`).toBe(1);
      for (const c of corners) {
        const horizFace = (c.z > d / 2 - 0.65 && nz > 0.15) || (c.z < -d / 2 + 0.65 && nz < -0.15);
        const vertFace = (c.x > w / 2 - 0.65 && nx > 0.15) || (c.x < -w / 2 + 0.65 && nx < -0.15);
        expect(horizFace || vertFace, `deg=${deg} kept near-side corner part=${JSON.stringify(c)}`).toBe(false);
      }
    }
  });

  it('never sorts interior furniture or stair groups before kept exterior walls across 12 diagonal headings', () => {
    const bp = makeHomeBlueprint('south');
    const rawParts = [...buildNearModularShell(bp, { placeId: 'home', label: 'Your flat' }), ...buildModularInterior(bp, 0, 0, 0).parts];
    const headings = [30, 45, 60, 120, 135, 150, 210, 225, 240, 300, 315, 330];

    for (const deg of headings) {
      const rad = (deg * Math.PI) / 180;
      const { turn, lean } = splitHeading(rad);
      const w = turn % 2 ? bp.footprint.d : bp.footprint.w;
      const d = turn % 2 ? bp.footprint.w : bp.footprint.d;
      const parts = turnParts(rawParts, turn);
      const camDir = { x: -Math.sin(lean), z: Math.cos(lean) };
      const cut = splitHouseCut(
        { x: 0, y: 0, z: 0, w, d, h: bp.storeys * bp.storeyH + 0.3, parts, houseFall: 0, blueprint: bp },
        { x: 0, y: 0.3, z: 0 },
        camDir,
      )!;
      expect(cut).not.toBeNull();
      const decomposed = decomposeCutawayLayers({ x: 0, y: 0, z: 0, w, d, blueprint: bp }, cut, 0);

      // Zero furniture misclassified as stairs, and zero -0.3 m drop on stairs.
      expect(decomposed.stairGroups.length).toBeGreaterThan(0);
      for (const sg of decomposed.stairGroups) {
        expect(sg.solid.y).toBeGreaterThanOrEqual(0.3 - 1e-6);
        for (const p of sg.parts) expect(p.houseLayer?.role).toBe('stair');
      }

      const items = [
        ...decomposed.wallGroups.map((wg) => ({ ...wg.solid, kind: 'wall' as const, side: wg.side })),
        ...decomposed.stairGroups.map((sg) => ({ ...sg.solid, kind: 'stair' as const, side: '' })),
        ...decomposed.interiorGroups.map((ig) => ({ ...ig.solid, kind: 'furn' as const, side: '' })),
      ];
      const [sx, sz] = [Math.sin(lean) > 0 ? -1 : 1, Math.cos(lean) < 0 ? -1 : 1];
      const sorted = orderFrom(items, sx, sz);

      let maxWallIdx = -1;
      let minInteriorIdx = Infinity;
      sorted.forEach((it, idx) => {
        if (it.kind === 'wall') maxWallIdx = Math.max(maxWallIdx, idx);
        else minInteriorIdx = Math.min(minInteriorIdx, idx);
      });
      expect(minInteriorIdx, `deg=${deg} (turn=${turn}, sx=${sx}, sz=${sz}): interior sorted before kept wall`).toBeGreaterThan(maxWallIdx);
    }

    // Level-1 cutaway excludes level-0 interior furniture, rejects thin furniture sub-parts from floor layers,
    // and strictly orders level-0 walls < upper-storey slab < level-1 walls & furniture across diagonal headings.
    for (const deg of [45, 135, 225, 315]) {
      const rad = (deg * Math.PI) / 180;
      const { turn, lean } = splitHeading(rad);
      const w = turn % 2 ? bp.footprint.d : bp.footprint.w;
      const d = turn % 2 ? bp.footprint.w : bp.footprint.d;
      const parts = turnParts(rawParts, turn);
      const camDir = { x: -Math.sin(lean), z: Math.cos(lean) };
      const cutLv1 = splitHouseCut(
        { x: 0, y: 0, z: 0, w, d, h: bp.storeys * bp.storeyH + 0.3, parts, houseFall: 0, blueprint: bp },
        { x: 0, y: 0.3 + bp.storeyH + 0.2, z: 0 },
        camDir,
      )!;
      expect(cutLv1.level).toBe(1);
      const decLv1 = decomposeCutawayLayers({ x: 0, y: 0, z: 0, w, d, blueprint: bp }, cutLv1, bp.storeyH);
      expect(decLv1.upperFloorGroups.length).toBeGreaterThan(0);

      // Zero furniture sub-parts (above floor top + 3 cm) in floorParts or upperFloorGroups.
      for (const p of decLv1.floorParts) {
        if (p.houseLayer?.role === 'floor') {
          expect(p.y).toBeLessThanOrEqual(0.3 + p.houseLayer.level * bp.storeyH + 0.03);
        }
      }
      for (const ufg of decLv1.upperFloorGroups) {
        for (const p of ufg.parts) {
          expect(p.y).toBeLessThanOrEqual(0.3 + (p.houseLayer?.level ?? 0) * bp.storeyH + 0.03);
        }
      }
      for (const ig of decLv1.interiorGroups) {
        for (const p of ig.parts) {
          if (p.houseLayer?.role === 'floor') expect(p.houseLayer.level).toBe(1);
        }
      }

      // Verify strict band ordering used by WorldStage2D:
      // base floors (-1e6) < level-0 exterior walls (-5e4) < upper-storey slabs (-1e4) < upper-storey rugs (-9950) < active storey (> -1e3).
      const slabGroups = decLv1.upperFloorGroups.filter((g) => g.parts.some((p) => p.h > 0.03));
      const rugGroups = decLv1.upperFloorGroups.filter((g) => g.parts.every((p) => p.h <= 0.03));
      const wall0Groups = decLv1.wallGroups.filter((wg) => wg.level === 0);
      const wall1Groups = decLv1.wallGroups.filter((wg) => wg.level === 1);
      expect(wall0Groups.length).toBeGreaterThan(0);
      expect(slabGroups.length).toBeGreaterThan(0);
      expect(wall1Groups.length).toBeGreaterThan(0);
      for (const w0 of wall0Groups) {
        expect(w0.z).toBeGreaterThan(-1e6);
        expect(w0.z).toBeLessThan(-1e4);
      }
      for (const sl of slabGroups) {
        expect(sl.z).toBeGreaterThan(-4e4);
        expect(sl.z).toBeLessThan(-1e3);
      }
      for (const rg of rugGroups) {
        expect(rg.z).toBeGreaterThan(Math.max(...slabGroups.map((s) => s.z)));
        expect(rg.z).toBeLessThan(-1e3);
      }

      // Within the active storey (level 1), zero level-1 furniture or stairs sort before any kept level-1 exterior wall.
      const activeItems = [
        ...wall1Groups.map((wg) => ({ ...wg.solid, kind: 'wall1' as const })),
        ...decLv1.interiorGroups.map((ig) => ({ ...ig.solid, kind: 'furn1' as const })),
      ];
      const [sx, sz] = [Math.sin(lean) > 0 ? -1 : 1, Math.cos(lean) < 0 ? -1 : 1];
      const sortedActive = orderFrom(activeItems, sx, sz);
      let maxWall1 = -1;
      let minFurn1 = Infinity;
      sortedActive.forEach((it, idx) => {
        if (it.kind === 'wall1') maxWall1 = Math.max(maxWall1, idx);
        else minFurn1 = Math.min(minFurn1, idx);
      });
      if (minFurn1 < Infinity) {
        expect(minFurn1, `deg=${deg}: level-1 furniture sorted before kept level-1 wall`).toBeGreaterThan(maxWall1);
      }
    }
  });
});
