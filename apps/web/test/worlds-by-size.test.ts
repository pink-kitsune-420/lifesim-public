import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  WORLD_SCALE_OPTION_ID,
  architectureForTradition,
  blueprintFor,
  doorClearanceFor,
  occupantProfileForCharacter,
  occupantProfileFromSpecies,
  resolveBuildingTraditionForWorld,
  resolveDistrictTraditionForWorld,
  scaleTraditionById,
  setBuildingTradition,
  setDistrictTradition,
} from '@lifesim/bundled';
import { buildModularInterior, modularDoorSpecs } from '../src/lib/world/modular-building';
import { flightIn, floorIn, shiftBetween, stairPieces, STOREY } from '../src/lib/world/stairs';
import { carDeck, carKey, carParts } from '../src/lib/world/car-parts';
import { canFitInDeck } from '../src/lib/world/decks';
import { seatLift } from '../src/lib/world/chibi-figure';
import { propHorizontalScale, propVerticalScale, scalePropParts } from '../src/lib/world/prop-parts';
import { buildScenePlan, WALL_HEIGHT, wallHeightOf } from '../src/lib/world/scene-plan';
import { trueSizes } from '../src/lib/world/true-sizes';
import { WorldController } from '../src/lib/world/world-controller';

const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const start = (options?: Record<string, string>) =>
  Game.create(content, 'city.new-in-town', { seed: 42, player: { name: 'Jun', age: 26, pronouns: 'she' }, ...(options ? { options } : {}) });

describe('Phase 2 Slice B: worlds by character size', () => {
  it('keeps legacy standard worlds mathematically unchanged', () => {
    const game = start();
    const ctrl = new WorldController(game);
    const std = scaleTraditionById(content, 'standard');

    expect(ctrl.playerProfile().heightM).toBe(1.7);
    expect(ctrl.playerProfile().strideScale).toBe(1);
    expect(ctrl.playerRadius()).toBeCloseTo(0.34, 6);

    const bp = blueprintFor({ id: 'std-home', category: 'home', placeKind: 'home', kit: 'modern', w: 9, d: 8, storeys: 2 });
    expect(bp.storeyH).toBe(3.1);
    expect(bp.doors[0]!.w).toBe(1);
    expect(bp.doors[0]!.h).toBe(2.06);
    expect(bp.scaleTraditionId).toBeUndefined();
    expect(bp.architecture).toBeUndefined();

    // Passing standard explicitly also keeps the exact legacy path
    const bpExplicitStd = blueprintFor({
      id: 'std-home',
      category: 'home',
      placeKind: 'home',
      kit: 'modern',
      w: 9,
      d: 8,
      storeys: 2,
      scaleTraditionId: 'standard',
      architecture: architectureForTradition(std),
    });
    expect(bpExplicitStd.storeyH).toBe(3.1);
    expect(bpExplicitStd.doors[0]!.w).toBe(1);
    expect(bpExplicitStd.doors[0]!.h).toBe(2.06);
    expect(bpExplicitStd.scaleTraditionId).toBeUndefined();

    const fUp = flightIn({ minX: -4, maxX: 4, minZ: -3, maxZ: 3 }, 'left', true, 3, 'p1', 'up');
    const fDn = flightIn({ minX: -4, maxX: 4, minZ: -3, maxZ: 3 }, 'left', false, 3, 'p1', 'dn');
    expect(shiftBetween(fUp, fDn).y).toBe(STOREY);
    expect(floorIn([fUp], fUp.x, (fUp.zFoot + fUp.zTop) / 2)).toBeCloseTo(STOREY / 2, 4);
    expect(stairPieces(fUp).filter((p) => p.tread !== undefined)).toHaveLength(13);

    const baseCar = { body: 'hatch' as const, w: 1.8, d: 4, paint: '#4f7ea8' };
    expect(carKey(baseCar)).toBe('hatch|1.8|4|#4f7ea8||0');
    expect(carDeck(baseCar).scale).toBeUndefined();
    expect(carDeck(baseCar).seatHeightM).toBeUndefined();
    expect(carParts(baseCar).length).toBeGreaterThan(0);

    expect(seatLift('seated', 0.3)).toBeCloseTo(0.24, 4);
    expect(wallHeightOf(null)).toBe(WALL_HEIGHT);
    const sameParts = [{ s: 'box' as const, x: 1, y: 2, z: 3, w: 1, h: 1, d: 1, c: '#ffffff' }];
    expect(scalePropParts(sameParts, 1, 1, 1)).toBe(sameParts);
    const courtSizes = trueSizes('court', 'medieval');
    expect(trueSizes('court', 'medieval', 1)).toBe(courtSizes);
  });

  it('scales blueprints, doors, windows, stairs, and interiors for chibi-scale worlds', () => {
    const chibi = scaleTraditionById(content, 'chibi');
    const arch = architectureForTradition(chibi);

    const bp = blueprintFor({
      id: 'chibi-home',
      category: 'home',
      placeKind: 'home',
      kit: 'modern',
      w: 9,
      d: 8,
      storeys: 2,
      scaleTraditionId: 'chibi',
      architecture: arch,
    });
    expect(bp.scaleTraditionId).toBe('chibi');
    expect(bp.architecture).toEqual(arch);
    expect(bp.storeyH).toBeLessThan(2.6);
    expect(bp.storeyH).toBeGreaterThan(arch.doorHeightM + 0.25);
    expect(bp.doors[0]!.w).toBeCloseTo(arch.doorWidthM, 2);
    expect(bp.doors[0]!.h).toBeCloseTo(arch.doorHeightM, 2);
    for (const win of bp.windows) {
      expect((win.sill ?? 0) + win.h).toBeLessThanOrEqual(bp.storeyH - 0.18);
    }

    const doorSpecs = modularDoorSpecs({ id: 'chibi-home', x: 0, y: 0, z: 0, blueprint: bp });
    expect(doorSpecs[0]!.w).toBeCloseTo(bp.doors[0]!.w, 2);
    expect(doorSpecs[0]!.h).toBeCloseTo(bp.doors[0]!.h, 2);

    const interior = buildModularInterior(bp, 0, 0, 0);
    const stdBp = blueprintFor({ id: 'chibi-home', category: 'home', placeKind: 'home', kit: 'modern', w: 9, d: 8, storeys: 2 });
    const stdInterior = buildModularInterior(stdBp, 0, 0, 0);

    // Chibi surfaces (tables, counters, desks) sit noticeably lower than standard equivalents
    const avgSurfY = (arr: { y: number }[]) => arr.reduce((sum, s) => sum + s.y, 0) / Math.max(1, arr.length);
    expect(interior.surfaces.length).toBeGreaterThan(0);
    expect(avgSurfY(interior.surfaces)).toBeLessThan(avgSurfY(stdInterior.surfaces) - 0.12);

    // Seated/lying stations carry the building's physical seat height
    const seatedStations = interior.stations.filter((s) => s.posture === 'sit' || s.posture === 'lie');
    for (const st of seatedStations) expect(st.seatHeightM).toBeCloseTo(arch.seatHeightM, 3);

    // Scaled prop ratios stay coherent
    expect(propVerticalScale('chair', arch)).toBeCloseTo(arch.seatHeightM / 0.45, 3);
    expect(propVerticalScale('cafe-counter', arch)).toBeCloseTo(arch.counterHeightM / 0.92, 3);
    expect(propVerticalScale('table', arch)).toBeCloseTo(arch.tableHeightM / 0.75, 3);
    expect(propHorizontalScale(arch)).toBeLessThan(1);

    // Stairs honor custom storeyH and riser target
    const fUp = flightIn({ minX: -4, maxX: 4, minZ: -3, maxZ: 3 }, 'left', true, 2.6, 'p1', 'up', {
      storeyH: arch.storeyHeightM,
      riserM: arch.stairRiserM,
    });
    const fDn = flightIn({ minX: -4, maxX: 4, minZ: -3, maxZ: 3 }, 'left', false, 2.6, 'p1', 'dn', {
      storeyH: arch.storeyHeightM,
      riserM: arch.stairRiserM,
    });
    expect(shiftBetween(fUp, fDn).y).toBeCloseTo(arch.storeyHeightM, 4);
    expect(floorIn([fUp], fUp.x, (fUp.zFoot + fUp.zTop) / 2)).toBeCloseTo(arch.storeyHeightM / 2, 4);
    const steps = stairPieces(fUp).filter((p) => p.tread !== undefined);
    expect(steps.length).toBeGreaterThanOrEqual(13);
    expect(steps.at(-1)!.tread).toBeCloseTo(arch.storeyHeightM, 4);

    // Scaled ScenePlan updates wallHeight
    const game = start({ [WORLD_SCALE_OPTION_ID]: 'chibi' });
    const place = game.world.places[game.player.location]!;
    const room = place.rooms?.[0] ?? { id: 'main', name: 'Main', kind: 'living', description: '', tags: [] };
    const plan = buildScenePlan({
      place,
      room,
      bounds: { minX: -3, maxX: 3, minZ: -2.5, maxZ: 2.5 },
      portals: [],
      stations: [],
      fixtures: [],
      architecture: arch,
    });
    expect(wallHeightOf(plan)).toBeLessThan(WALL_HEIGHT);
    expect(plan.architecture).toEqual(arch);

    // Scaled building lot sizes shrink reasonably
    const stdLot = trueSizes('court', null)[0]!;
    const chibiLot = trueSizes('court', null, arch.storeyHeightM / 2.8)[0]!;
    expect(chibiLot.w).toBeLessThan(stdLot.w);
    expect(chibiLot.d).toBeLessThan(stdLot.d);
  });

  it('scales vehicle decks with extra relative headroom and enforces physical cab fit', () => {
    const stdCar = carDeck({ body: 'hatch', w: 1.8, d: 4, paint: '#4f7ea8' });
    const chibiScale = 1.33 / 1.7;
    const chibiBuild = { body: 'hatch' as const, w: 1.8, d: 4, paint: '#4f7ea8', scale: chibiScale };
    const chibiCar = carDeck(chibiBuild);

    expect(carKey(chibiBuild)).toContain('|s0.782');
    expect(chibiCar.scale).toBeCloseTo(chibiScale, 3);
    expect(chibiCar.seatHeightM).toBeCloseTo(0.44 * chibiScale, 3);

    // Shorter & narrower footprint, with taller headroom ratio relative to car length
    const stdLen = stdCar.sides[1]![0] - stdCar.sides[0]![0];
    const chibiLen = chibiCar.sides[1]![0] - chibiCar.sides[0]![0];
    expect(chibiLen).toBeCloseTo(stdLen * chibiScale, 2);
    expect(chibiCar.cabin!.h / chibiLen).toBeGreaterThan(stdCar.cabin!.h / stdLen);

    const chibiOcc = scaleTraditionById(content, 'chibi').occupant;
    const stdOcc = scaleTraditionById(content, 'standard').occupant;
    const giantOcc = scaleTraditionById(content, 'tall-giant').occupant;
    const centaurOcc = occupantProfileFromSpecies('centaur');

    expect(canFitInDeck(chibiCar, chibiOcc)).toBe(true);
    expect(canFitInDeck(stdCar, chibiOcc)).toBe(true);
    expect(canFitInDeck(chibiCar, giantOcc)).toBe(false);
    expect(canFitInDeck(chibiCar, centaurOcc)).toBe(false);

    // Open decks remain boardable by any body plan
    const openDeck = { ...chibiCar, cabin: undefined };
    expect(canFitInDeck(openDeck, giantOcc)).toBe(true);
    expect(canFitInDeck(openDeck, centaurOcc)).toBe(true);
    expect(canFitInDeck(stdCar, stdOcc)).toBe(true);
  });

  it('keeps zero seatLift on local chibi furniture and enforces mixed-size visitor clearances', () => {
    // Local chibi chair (0.30 m): zero artificial lift needed
    expect(seatLift('seated', 0.3, 0.3)).toBe(0);
    // Visiting a standard chair (0.45 m): still lifts cleanly onto the taller seat
    expect(seatLift('seated', 0.3, 0.45)).toBeCloseTo(0.24, 3);
    // Standing never lifts
    expect(seatLift('walk', 0.3, 0.45)).toBe(0);

    const chibi = scaleTraditionById(content, 'chibi');
    const chibiArch = architectureForTradition(chibi);
    const stdOcc = scaleTraditionById(content, 'standard').occupant;
    const centaurOcc = occupantProfileFromSpecies('centaur');

    expect(doorClearanceFor({ w: chibiArch.doorWidthM, h: chibiArch.doorHeightM }, chibi.occupant)).toBe('clear');
    expect(doorClearanceFor({ w: chibiArch.doorWidthM, h: chibiArch.doorHeightM }, stdOcc)).toBe('duck');
    expect(doorClearanceFor({ w: chibiArch.doorWidthM, h: chibiArch.doorHeightM }, centaurOcc)).toBe('blocked');

    // Characters keep their founding physical stature when travelling across districts
    const game = start({ [WORLD_SCALE_OPTION_ID]: 'chibi' });
    const homeId = game.player.homeId ?? game.player.location;
    const dId = game.world.places[homeId]!.district;
    expect(resolveDistrictTraditionForWorld(game.world, dId).id).toBe('chibi');
    expect(occupantProfileForCharacter(game, game.player.id).heightM).toBeCloseTo(1.33, 2);

    // Move player into a standard district/building — physical profile remains chibi!
    setDistrictTradition(game, dId, 'tall-giant');
    setBuildingTradition(game, homeId, 'chibi');
    expect(resolveBuildingTraditionForWorld(game.world, homeId, dId).id).toBe('chibi');
    expect(occupantProfileForCharacter(game, game.player.id).heightM).toBeCloseTo(1.33, 2);

    const ctrl = new WorldController(game);
    expect(ctrl.playerProfile().strideScale).toBeCloseTo(0.78, 2);
    expect(ctrl.playerRadius()).toBeLessThan(0.34);
  });
});
