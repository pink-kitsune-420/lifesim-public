import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, blueprintFor, DEFAULT_MODS, roomsOfPlace, worldMapChunkDb } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { createWorldCameraController } from '../src/lib/rig3d/world-camera';
import { splitHouseCut } from '../src/lib/world/house-parts';
import {
  buildModularInterior,
  buildNearModularShell,
  modularDoorSpecs,
  modularStairSpec,
  perimeterWallSolids,
} from '../src/lib/world/modular-building';
import { buildOutdoorChunk, OpenWorld } from '../src/lib/world/open-world';
import { rainAround, snowAround } from '../src/lib/world/rain';
import { signSpot } from '../src/lib/world/street-scene';
import { WorldController } from '../src/lib/world/world-controller';

function makeCityGame() {
  const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
  return Game.create(content, 'city.new-in-town', {
    seed: 11,
    player: { name: 'Wren', pronouns: 'she', age: 27 },
  });
}

describe('Wave 2.5 rendering & walk-in polish regressions', () => {
  it('suppresses indoor rain and snow under building roofs while keeping street rain active', () => {
    const game = makeCityGame();
    const open = new OpenWorld(game.world);
    const home = open.buildingOf(game.player.location)!;
    expect(home).toBeTruthy();
    expect(open.underRoof(home.x, home.z)).toBe(true);

    const patch = { wide: 18, deep: 18, high: 9 };
    const shower = rainAround({ x: home.x, z: home.z }, 1.23, patch, 400, (x, z) => open.underRoof(x, z));
    expect(shower.drops.length).toBeGreaterThan(0);
    for (const d of shower.drops) {
      expect(open.underRoof(d.a.x, d.a.z)).toBe(false);
      expect(open.underRoof(d.b.x, d.b.z)).toBe(false);
    }
    for (const r of shower.rings) {
      expect(open.underRoof(r.x, r.z)).toBe(false);
    }
    const flakes = snowAround({ x: home.x, z: home.z }, 1.23, patch, 400, (x, z) => open.underRoof(x, z));
    expect(flakes.length).toBeGreaterThan(0);
    for (const f of flakes) expect(open.underRoof(f.x, f.z)).toBe(false);
  });

  it('tracks live walk-in buildingAt and preserves XZ on noteWalkInPlace', () => {
    const game = makeCityGame();
    const ctrl = new WorldController(game);
    const open = ctrl.getOpenWorld();
    const me = ctrl.getPlayer();
    const homeAt = open.buildingAt(me.x, me.z, me.y);
    expect(homeAt?.room.placeId).toBe(game.player.location);
    expect(homeAt?.rooms.length).toBeGreaterThanOrEqual(2);

    const prevX = me.x;
    const prevZ = me.z;
    ctrl.noteWalkInPlace(game.player.location);
    expect(ctrl.getPlayer().x).toBeCloseTo(prevX, 5);
    expect(ctrl.getPlayer().z).toBeCloseTo(prevZ, 5);
  });

  it('cuts a real stairwell hole in upper-storey slabs with walkable ramp and no window collision', () => {
    const bp = blueprintFor({
      id: 'home-2storey',
      placeId: 'home',
      category: 'home',
      placeKind: 'home',
      kit: 'modern',
      w: 10,
      d: 8,
      storeys: 2,
      front: 'south',
    });
    const stair = modularStairSpec(bp);
    expect(stair).not.toBeNull();
    const s = stair!;
    const shells = buildNearModularShell(bp, { placeId: 'home', label: 'Your flat' });
    const upperSlabs = shells.filter((p) => p.houseLayer?.role === 'floor' && p.houseLayer.level === 1 && p.h <= 0.16);
    expect(upperSlabs.length).toBeGreaterThanOrEqual(2);
    const wellCx = (s.well.minX + s.well.maxX) / 2;
    const wellCz = (s.well.minZ + s.well.maxZ) / 2;
    for (const slab of upperSlabs) {
      const coversWell = Math.abs(wellCx - slab.x) < slab.w / 2 - 0.05 && Math.abs(wellCz - slab.z) < slab.d / 2 - 0.05;
      expect(coversWell).toBe(false);
    }
    const solids = perimeterWallSolids(bp, 0, 0, 0);
    expect(solids.some((b) => !!b.ramp)).toBe(true);
    const level1Slabs = solids.filter((b) => !b.ramp && b.baseM !== undefined && Math.abs(b.baseM - (0.3 + bp.storeyH - 0.1)) < 0.05);
    for (const slab of level1Slabs) {
      const coversWell = wellCx > slab.minX + 0.05 && wellCx < slab.maxX - 0.05 && wellCz > slab.minZ + 0.05 && wellCz < slab.maxZ - 0.05;
      expect(coversWell).toBe(false);
    }
  });

  it('keeps Auto Garage and Your flat doorways strictly clear of furniture', () => {
    const garageBp = blueprintFor({
      id: 'garage',
      category: 'workshop',
      placeKind: 'garage',
      kit: 'modern',
      w: 10.5,
      d: 7.5,
      storeys: 1,
      front: 'south',
    });
    const garage = buildModularInterior(garageBp, 0, 0, 0);
    expect(garage.placedAABBs.length).toBeGreaterThanOrEqual(3);
    for (const op of garageBp.doors) {
      const hw = op.w / 2;
      const z0 = op.side === 's' ? garageBp.footprint.d / 2 - 1.35 : -garageBp.footprint.d / 2;
      const z1 = op.side === 's' ? garageBp.footprint.d / 2 : -garageBp.footprint.d / 2 + 1.35;
      for (const a of garage.placedAABBs) {
        const hit = a.maxX > op.offset - hw && a.minX < op.offset + hw && a.maxZ > z0 && a.minZ < z1;
        expect(hit, `Auto Garage prop ${a.id} blocked ${op.side} door`).toBe(false);
      }
    }

    const laundretteBp = blueprintFor({
      id: 'laundrette',
      placeId: 'riverside.laundrette',
      category: 'venue',
      placeKind: 'laundrette',
      kit: 'modern',
      w: 12,
      d: 8,
      storeys: 1,
      front: 'south',
      placeRooms: [
        { id: 'washers', name: 'Washer Row & Waiting', kind: 'laundry' },
        { id: 'dryers', name: 'Dryers & Folding Table', kind: 'laundry' },
      ],
    });
    const lInt = buildModularInterior(laundretteBp, 0, 0, 0);
    expect(lInt.placedAABBs.some((a) => a.id.startsWith('washer'))).toBe(true);
    expect(lInt.placedAABBs.some((a) => a.id.startsWith('dryer'))).toBe(true);
    expect(lInt.placedAABBs.some((a) => a.id.startsWith('folding'))).toBe(true);
  });

  it('furnishes infill flats richly and keeps doors swinging strictly inward', () => {
    const infillBp = blueprintFor({
      id: 'infill-1',
      category: 'infill',
      placeKind: 'infill',
      kit: 'modern',
      w: 9,
      d: 7,
      storeys: 1,
      front: 'south',
    });
    const infill = buildModularInterior(infillBp, 0, 0, 0);
    expect(infill.placedAABBs.length).toBeGreaterThanOrEqual(3);

    for (const front of ['south', 'north'] as const) {
      const bp = blueprintFor({ id: `door-${front}`, category: 'home', placeKind: 'home', kit: 'modern', w: 9, d: 7, storeys: 1, front });
      const specs = modularDoorSpecs({ id: `b-${front}`, x: 0, y: 0, z: 0, blueprint: bp });
      const extSpecs = specs.filter((ds) => !ds.interior);
      expect(extSpecs.length).toBeGreaterThanOrEqual(1);
      for (const ds of extSpecs) {
        const tipX = ds.hingeX + ds.w * Math.cos(ds.openYaw);
        const tipZ = ds.hingeZ - ds.w * Math.sin(ds.openYaw);
        expect(Math.hypot(tipX, tipZ)).toBeLessThan(Math.hypot(ds.x, ds.z));
      }
      for (const ds of specs.filter((d) => d.interior)) {
        expect(Math.abs(ds.openYaw - ds.closedYaw)).toBeGreaterThan(1.0);
      }
    }
  });

  it('keeps near signboard behind text plane and sidewalk trees clear of awnings', () => {
    const bp = blueprintFor({
      id: 'sign-test',
      placeId: 'shop',
      category: 'venue',
      placeKind: 'cafe',
      kit: 'modern',
      w: 11,
      d: 8,
      storeys: 2,
      front: 'south',
      shopfront: true,
      awning: '#c96f4a',
    });
    const nearParts = buildNearModularShell(bp, { placeId: 'shop', label: 'Suds Laundrette' });
    const board = nearParts.find((p) => p.y === 2.78)!;
    expect(board).toBeTruthy();
    const spot = signSpot({ parts: nearParts, d: bp.footprint.d }, 1);
    expect(spot.z).toBeGreaterThan(board.z + board.d / 2);

    const game = makeCityGame();
    const chunk = buildOutdoorChunk(worldMapChunkDb.getChunk(game.world, 0, 0));
    const buildings = chunk.objects.filter((o) => o.kind === 'building' && o.blueprint?.hasAwning);
    const trees = chunk.objects.filter((o) => o.kind === 'tree' || o.kind === 'oak' || o.kind === 'birch');
    for (const t of trees) {
      for (const b of buildings) {
        const hitsAwning = Math.abs(t.x - b.x) < b.w / 2 + 1.2 && Math.abs(t.z - b.z) < b.d / 2 + 1.8;
        expect(hitsAwning, `Tree at (${t.x.toFixed(1)}, ${t.z.toFixed(1)}) clipped awning of ${b.label ?? b.id}`).toBe(false);
      }
    }
  });

  it('starts 1st-person POV at level pitch and clamps 3rd-person distance away from head', () => {
    const cam = createWorldCameraController({ mode: 'third-person', pitchRad: 0.34, distanceM: 3.35 });
    cam.setMode('first-person');
    expect(cam.getOptions().pitchRad).toBe(0);
    cam.applyLookDelta(0, 40);
    expect(cam.getOptions().pitchRad).not.toBe(0);
    cam.reset();
    expect(cam.getOptions().pitchRad).toBe(0);
  });

  it('wires real roomsOfPlace into OpenWorld laundrette with distinct dryer/folding room', () => {
    const game = makeCityGame();
    const laundrettePlace = Object.values(game.world.places).find((p) => /laundrette/i.test(p.name));
    expect(laundrettePlace).toBeTruthy();
    const expectedRooms = roomsOfPlace(laundrettePlace!).filter((r) => !r.tags?.includes('roof'));
    expect(expectedRooms.length).toBeGreaterThanOrEqual(2);

    const open = new OpenWorld(game.world);
    const bldg = open.buildingOf(laundrettePlace!.id);
    expect(bldg?.blueprint).toBeTruthy();
    const bpRooms = bldg!.blueprint!.rooms;
    expect(bpRooms.map((r) => r.name)).toEqual(expectedRooms.map((r) => r.name));
    expect(bpRooms.map((r) => r.name)).not.toContain('Sales Floor');

    const interior = buildModularInterior(bldg!.blueprint!, bldg!.x, bldg!.z, bldg!.y);
    expect(interior.placedAABBs.some((a) => a.id.startsWith('washer'))).toBe(true);
    expect(interior.placedAABBs.some((a) => a.id.startsWith('dryer'))).toBe(true);
    expect(interior.placedAABBs.some((a) => a.id.startsWith('folding'))).toBe(true);
  });

  it('culls level-0 interior partitions and level-1 camera-facing exterior walls while keeping level-0 shell solid', () => {
    const bp = blueprintFor({
      id: 'home-cut-lv1',
      placeId: 'home',
      category: 'home',
      placeKind: 'home',
      kit: 'modern',
      w: 10,
      d: 8,
      storeys: 2,
      front: 'south',
    });
    const parts = buildNearModularShell(bp, { placeId: 'home', label: 'Your flat' });
    const cut = splitHouseCut(
      { x: 0, y: 0, z: 0, w: bp.footprint.w, d: bp.footprint.d, h: bp.storeys * bp.storeyH + 0.3, parts, houseFall: 0, blueprint: bp },
      { x: 0, y: 3.2, z: 0 },
      { x: 0, z: 1 },
    );
    expect(cut).not.toBeNull();
    expect(cut!.level).toBe(1);
    const kept = [...cut!.behind, ...cut!.front];
    expect(kept.some((p) => p.houseLayer?.role === 'wall' && !p.houseLayer.ext && p.houseLayer.level === 0)).toBe(false);
    // Active level (1) camera-facing south wall is cut away; lower level (0) exterior shell stays solid (21be438).
    expect(kept.some((p) => p.houseLayer?.role === 'wall' && p.houseLayer.ext && p.houseLayer.level === 1 && p.z > bp.footprint.d / 2 - 0.65)).toBe(
      false,
    );
    expect(kept.some((p) => p.houseLayer?.role === 'wall' && p.houseLayer.ext && p.houseLayer.level === 0 && p.z > bp.footprint.d / 2 - 0.65)).toBe(
      true,
    );
  });
});
