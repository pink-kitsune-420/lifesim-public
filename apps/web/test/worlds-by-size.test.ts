import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  STOREY as HOUSE_STOREY,
  WORLD_SCALE_OPTION_ID,
  UNIVERSE_TEMPLATES,
  altered,
  architectureForTradition,
  blueprintFor,
  canClimbNarrowAccess,
  compileUniversePack,
  doorClearanceFor,
  draftOfHouse,
  frameId,
  furnitureFitsOccupant,
  houseScaleTraditionOf,
  modsForSetting,
  newHouse,
  occupantProfileForCharacter,
  occupantProfileFromSpecies,
  packToMod,
  resolveBuildingTraditionForWorld,
  resolveDistrictTraditionForWorld,
  scaleTraditionById,
  scaleTraditionsOf,
  setBuildingTradition,
  setDistrictTradition,
  settingsIn,
  type FurnitureFitTag,
  type Placed,
} from '@lifesim/bundled';
import { buildModularInterior, modularDoorSpecs } from '../src/lib/world/modular-building';
import { OpenWorld } from '../src/lib/world/open-world';
import { flightIn, floorIn, shiftBetween, stairPieces, STOREY } from '../src/lib/world/stairs';
import { carDeck, carKey, carParts } from '../src/lib/world/car-parts';
import { canFitInDeck } from '../src/lib/world/decks';
import { seatLift } from '../src/lib/world/chibi-figure';
import { furnishHouse, roomListOfHouse } from '../src/lib/world/house-furnish';
import { frameParts, houseGeometry, houseStorey, plinthOf, type HouseLook } from '../src/lib/world/house-parts';
import { usualBook } from '../src/lib/world/house-scene';
import {
  buildProp,
  DEFAULT_PROP_COLORS,
  furnitureFitsOf,
  propHorizontalScale,
  propVerticalScale,
  scalePropParts,
  type PropKind,
} from '../src/lib/world/prop-parts';
import { wishesFor } from '../src/lib/world/room-sets';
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

function sampleClosedHouseFrame(): Record<string, Placed> {
  const frame: Record<string, Placed> = {};
  const add = (p: Placed) => {
    frame[frameId(p)] = p;
  };
  for (let x = 0; x < 3; x++) {
    for (let z = 0; z < 3; z++) {
      add({ kind: 'footing', level: 0, x, z, part: 'footing.stone' });
      add({ kind: 'floor', level: 0, x, z, part: 'floor.wood' });
      add({ kind: 'roof', level: 1, x, z, part: 'roof.tile' });
    }
  }
  for (let x = 0; x < 3; x++) {
    add({ kind: 'wall', level: 0, x, z: 0, axis: 'x', part: 'wall.plaster' });
    add({ kind: 'wall', level: 0, x, z: 3, axis: 'x', part: 'wall.plaster', ...(x === 1 ? { opening: 'door' as const } : {}) });
  }
  for (let z = 0; z < 3; z++) {
    add({ kind: 'wall', level: 0, x: 0, z, axis: 'z', part: 'wall.plaster' });
    add({ kind: 'wall', level: 0, x: 3, z, axis: 'z', part: 'wall.plaster' });
  }
  add({ kind: 'stairs', level: 0, x: 0, z: 1, to: 'n', part: 'stairs.wood' });
  return frame;
}

describe('Phase 2 Slice C: multi-species furniture, ramps, and player houses', () => {
  it('builds valid multi-species furniture shapes and matches occupant fit tags', () => {
    const shapes: readonly PropKind[] = ['backless-bench', 'resting-stall', 'coil-cushion', 'wide-perch', 'standing-desk', 'water-basin'];
    const chibiArch = architectureForTradition(scaleTraditionById(content, 'chibi'));
    for (const shape of shapes) {
      const parts = buildProp(shape, 1.4, 0.9, DEFAULT_PROP_COLORS, 101);
      expect(parts.length).toBeGreaterThanOrEqual(3);
      for (const p of parts) {
        expect([p.x, p.y, p.z, p.w, p.h, p.d].every(Number.isFinite)).toBe(true);
      }
      const scaled = scalePropParts(parts, propHorizontalScale(chibiArch), propVerticalScale(shape, chibiArch), propHorizontalScale(chibiArch));
      expect(scaled.length).toBe(parts.length);
      expect(furnitureFitsOf(shape).length).toBeGreaterThan(0);
    }

    const human = occupantProfileFromSpecies('human');
    const centaur = occupantProfileFromSpecies('centaur');
    const tailed = occupantProfileFromSpecies('human', { hasTail: true });
    const winged = occupantProfileFromSpecies('human', { hasWings: true });
    const serp = occupantProfileFromSpecies('lamia');
    const aqua = occupantProfileFromSpecies('merfolk');

    expect(furnitureFitsOccupant(furnitureFitsOf('backless-bench'), tailed)).toBe(true);
    expect(furnitureFitsOccupant(furnitureFitsOf('backless-bench'), winged)).toBe(true);
    expect(furnitureFitsOccupant(furnitureFitsOf('resting-stall'), centaur)).toBe(true);
    expect(furnitureFitsOccupant(furnitureFitsOf('coil-cushion'), serp)).toBe(true);
    expect(furnitureFitsOccupant(furnitureFitsOf('wide-perch'), winged)).toBe(true);
    expect(furnitureFitsOccupant(furnitureFitsOf('standing-desk'), centaur)).toBe(true);
    expect(furnitureFitsOccupant(furnitureFitsOf('standing-desk'), human)).toBe(true);
    expect(furnitureFitsOccupant(furnitureFitsOf('water-basin'), aqua)).toBe(true);
    expect(furnitureFitsOccupant(furnitureFitsOf('chair'), centaur)).toBe(false);
    expect(furnitureFitsOccupant(furnitureFitsOf('sofa'), centaur)).toBe(false);
  });

  it('stocks inclusive multi-species props in centaur/cosmopolitan venues while keeping standard unchanged', () => {
    const baseNeeds = {
      kind: 'living',
      w: 6,
      d: 5,
      tags: [] as string[],
      category: 'home',
      archetype: 'legacy-box',
      placeKind: 'home',
      storeys: 1,
      others: [] as string[],
      alone: true,
      electric: true,
      hearth: false,
    };
    const stdWishes = wishesFor(baseNeeds)!;
    const stdShapes = stdWishes.flatMap((wish) => wish.flatMap((set) => set.pieces.map((p) => p.shape)));
    expect(stdShapes).not.toContain('resting-stall');
    expect(stdShapes).not.toContain('backless-bench');

    const centaur = scaleTraditionById(content, 'centaur-open');
    const centaurArch = architectureForTradition(centaur);
    const centaurWishes = wishesFor({
      ...baseNeeds,
      acceptedFits: centaur.acceptedFits,
      inclusive: true,
    })!;
    const centaurShapes = centaurWishes.flatMap((wish) => wish.flatMap((set) => set.pieces.map((p) => p.shape)));
    expect(centaurShapes).toContain('resting-stall');
    expect(centaurShapes).toContain('backless-bench');

    const cosmo = scaleTraditionById(content, 'cosmopolitan');
    const cosmoArch = architectureForTradition(cosmo);
    const cosmoBp = blueprintFor({
      id: 'cosmo-hall',
      category: 'venue',
      placeKind: 'cafe',
      kit: 'modern',
      w: 11,
      d: 9,
      storeys: 2,
      scaleTraditionId: 'cosmopolitan',
      architecture: cosmoArch,
      acceptedFits: cosmo.acceptedFits,
      inclusive: true,
    });
    expect(cosmoBp.inclusive).toBe(true);
    expect(cosmoBp.acceptedFits).toEqual(cosmo.acceptedFits);

    const cosmoInterior = buildModularInterior(cosmoBp, 0, 0, 0);
    const seatedStations = cosmoInterior.stations.filter((s) => s.posture === 'sit' || s.posture === 'lie');
    expect(seatedStations.length).toBeGreaterThan(0);
    for (const st of seatedStations) {
      expect(st.fits?.length).toBeGreaterThan(0);
    }

    const stdBp = blueprintFor({ id: 'cosmo-hall', category: 'venue', placeKind: 'cafe', kit: 'modern', w: 11, d: 9, storeys: 2 });
    expect(stdBp.inclusive).toBeUndefined();
    expect(stdBp.acceptedFits).toBeUndefined();

    // ScenePlan also keeps standard untouched and stocks inclusive props when requested
    const game = start();
    const place = game.world.places[game.player.location]!;
    const room = { id: 'living', name: 'Living', kind: 'living', description: '', tags: [] };
    const planStd = buildScenePlan({
      place,
      room,
      bounds: { minX: -3.5, maxX: 3.5, minZ: -3, maxZ: 3 },
      portals: [],
      stations: [],
      fixtures: [],
    });
    expect(planStd.props.some((f) => f.kind === 'resting-stall')).toBe(false);

    const planCentaur = buildScenePlan({
      place,
      room,
      bounds: { minX: -4, maxX: 4, minZ: -3.5, maxZ: 3.5 },
      portals: [],
      stations: [],
      fixtures: [],
      architecture: centaurArch,
      acceptedFits: centaur.acceptedFits,
      inclusive: true,
    });
    expect(planCentaur.props.some((f) => f.kind === 'resting-stall' || f.kind === 'backless-bench')).toBe(true);
  });

  it('builds walkable ramps and enforces narrow-access & seat-fit guards', () => {
    const centaurArch = architectureForTradition(scaleTraditionById(content, 'centaur-open'));
    const fRamp = flightIn({ minX: -4, maxX: 4, minZ: -3, maxZ: 3 }, 'left', true, 3.2, 'p-ramp', 'up', {
      storeyH: centaurArch.storeyHeightM,
      riserM: centaurArch.stairRiserM,
      ramp: true,
    });
    expect(fRamp.ramp).toBe(true);
    const rampPieces = stairPieces(fRamp).filter((p) => p.tread !== undefined);
    expect(rampPieces).toHaveLength(16);
    expect(floorIn([fRamp], fRamp.x, (fRamp.zFoot + fRamp.zTop) / 2)).toBeCloseTo(centaurArch.storeyHeightM / 2, 3);
    // Ramp deck includes sloped segments with curb rails rather than standard 13-step tread blocks
    expect(rampPieces[0]!.parts.some((p) => p.h === 0.09 && p.w === 0.07)).toBe(true);

    const human = occupantProfileFromSpecies('human');
    const chibi = scaleTraditionById(content, 'chibi').occupant;
    const centaur = occupantProfileFromSpecies('centaur');
    const arachne = occupantProfileFromSpecies('arachne-insectoid');

    expect(canClimbNarrowAccess(human)).toBe(true);
    expect(canClimbNarrowAccess(chibi)).toBe(true);
    expect(canClimbNarrowAccess(centaur)).toBe(false);
    expect(canClimbNarrowAccess(arachne)).toBe(false);

    const game = start();
    game.player.flags.speciesModel = 'centaur';
    const ctrl = new WorldController(game);
    (ctrl as unknown as { outside: { active: boolean } }).outside.active = true;
    const ladderSpec = {
      id: 'lad:test',
      houseId: 'h1',
      kind: 'ladder' as const,
      x: 0,
      z: 0,
      faceYaw: 0,
      y0: 0,
      y1: 2.8,
      topAt: { x: 0, z: -0.5, y: 2.8 },
      bottomAt: { x: 0, z: 0.5, y: 0 },
    };
    const climbed = ctrl.climbLadder(ladderSpec);
    expect(climbed).toBe(false);
    expect(ctrl.onLadder).toBeNull();
    expect((ctrl as unknown as { height: { notice: string | null } }).height.notice).toContain('too narrow');

    // Seat-fit check rejects narrow biped-only chairs and accepts inclusive stall/bench stations
    const baseStation = {
      id: 'st:1',
      roomId: 'r1',
      label: 'Seat',
      kind: 'minigame' as const,
      furnitureType: 'couch' as const,
      x: 0,
      y: 0,
      z: 0,
      radiusM: 1.2,
      posture: 'sit' as const,
      seats: 1,
      yaw: 0,
    };
    expect(ctrl.canSitAt({ ...baseStation, fits: ['biped'] as readonly FurnitureFitTag[] })).toBe(false);
    expect(ctrl.canSitAt({ ...baseStation, fits: ['quadruped', 'universal'] as readonly FurnitureFitTag[] })).toBe(true);
  });

  it('persists house scaleTradition and scales house frames, doors, ramps, and furnishings', () => {
    const stdGame = start();
    const dId = stdGame.world.places[stdGame.player.location]!.district;
    const frame = sampleClosedHouseFrame();

    // Standard house in standard district omits scaleTradition verbatim
    const hStd = newHouse(stdGame, stdGame.player.id, { x: 0, z: 0, district: dId }, { frame });
    expect(hStd.scaleTradition).toBeUndefined();
    expect(draftOfHouse(hStd).scaleTradition).toBeUndefined();

    // Explicit chibi house in standard district persists and scales down
    const hChibi = newHouse(stdGame, stdGame.player.id, { x: 10, z: 0, district: dId }, { frame, scaleTradition: 'chibi' });
    expect(hChibi.scaleTradition).toBe('chibi');
    expect(draftOfHouse(hChibi).scaleTradition).toBe('chibi');

    // Explicit standard override inside a chibi district persists & round-trips cleanly
    const chibiGame = start({ [WORLD_SCALE_OPTION_ID]: 'chibi' });
    const cDistrict = chibiGame.world.places[chibiGame.player.location]!.district;
    const hOverrideStd = newHouse(chibiGame, chibiGame.player.id, { x: 0, z: 0, district: cDistrict }, { frame, scaleTradition: 'standard' });
    expect(hOverrideStd.scaleTradition).toBe('standard');
    expect(houseScaleTraditionOf(chibiGame.world, hOverrideStd).id).toBe('standard');
    expect(draftOfHouse(hOverrideStd).scaleTradition).toBe('standard');
    const hAltered = altered(chibiGame, hOverrideStd, { frame, scaleTradition: 'standard' });
    expect(hAltered.scaleTradition).toBe('standard');

    // Geometry, storey heights, ramps, and inclusive furnishings for centaur-open vs chibi vs standard
    const stdLook: HouseLook = { part: usualBook.part, fall: 0, windows: 'glass' as const, light: null, seed: 1 };
    const chibiArch = architectureForTradition(scaleTraditionById(content, 'chibi'));
    const centaurArch = architectureForTradition(scaleTraditionById(content, 'centaur-open'));
    const chibiLook = { ...stdLook, architecture: chibiArch };
    const centaurLook = { ...stdLook, architecture: centaurArch };

    expect(houseStorey(stdLook)).toBe(HOUSE_STOREY);
    expect(houseStorey(chibiLook)).toBeCloseTo(chibiArch.storeyHeightM, 3);
    expect(houseStorey(centaurLook)).toBeCloseTo(centaurArch.storeyHeightM, 3);

    const hCentaur = {
      ...newHouse(stdGame, stdGame.player.id, { x: 20, z: 0, district: dId }, { frame, scaleTradition: 'centaur-open' }),
      frame,
      draft: {},
    };
    const hStdBuilt = { ...hStd, frame, draft: {} };
    const hChibiBuilt = { ...hChibi, frame, draft: {} };
    const gStd = houseGeometry(hStdBuilt, stdLook, 0);
    const gChibi = houseGeometry(hChibiBuilt, chibiLook, 0);
    const gCentaur = houseGeometry(hCentaur, centaurLook, 0);

    const rampOf = (solids: typeof gStd.solids) => solids.find((s) => s.ramp)!;
    expect(rampOf(gStd.solids).heightM).toBe(HOUSE_STOREY);
    expect(rampOf(gChibi.solids).heightM).toBeCloseTo(chibiArch.storeyHeightM, 3);
    expect(rampOf(gCentaur.solids).heightM).toBeCloseTo(centaurArch.storeyHeightM, 3);

    const partsStd = frameParts(hStdBuilt.frame, {}, stdLook);
    const partsCentaur = frameParts(hCentaur.frame, {}, centaurLook);
    const stairPartsStd = partsStd.filter((p) => p.houseLayer?.role === 'stair');
    const stairPartsCentaur = partsCentaur.filter((p) => p.houseLayer?.role === 'stair');
    // Ramp deck emits 12 segments × (deck + 2 curbs) = 36 parts
    expect(stairPartsCentaur.length).toBe(36);
    expect(stairPartsStd.length).not.toBe(stairPartsCentaur.length);

    // Closed living room roomListOfHouse uses scaled storeyH and furnishHouse stocks resting-stall for needsRamp
    const roomsChibi = roomListOfHouse(stdGame.world, hChibiBuilt, 0, 0);
    expect(roomsChibi.length).toBeGreaterThanOrEqual(1);
    expect(roomsChibi[0]!.floorY).toBeCloseTo(plinthOf(0), 3);

    const furnCentaur = furnishHouse(stdGame.world, hCentaur, centaurLook, 0);
    expect(furnCentaur.stations.some((s) => s.label === 'Rest in stall')).toBe(true);
    for (const st of furnCentaur.stations) {
      expect(st.fits?.length).toBeGreaterThan(0);
    }
    const furnStd = furnishHouse(stdGame.world, hStdBuilt, stdLook, 0);
    expect(furnStd.stations.some((s) => s.label === 'Rest in stall')).toBe(false);
  });
});

describe('Multi-species settlements, traditions & enclave worlds', () => {
  it('stocks species-matched ergonomic furniture without leaking unrelated shapes', () => {
    const baseNeeds = {
      kind: 'hall',
      w: 7,
      d: 6,
      tags: [] as string[],
      category: 'venue',
      archetype: 'legacy-box',
      placeKind: 'cafe',
      storeys: 1,
      others: [] as string[],
      alone: true,
      electric: true,
      hearth: false,
    };

    const shapesFor = (tradId: string) => {
      const trad = scaleTraditionById(content, tradId);
      const wishes = wishesFor({ ...baseNeeds, acceptedFits: trad.acceptedFits, inclusive: trad.inclusive })!;
      return wishes.flatMap((w) => w.flatMap((s) => s.pieces.map((p) => p.shape)));
    };

    const centaurShapes = shapesFor('centaur-open');
    expect(centaurShapes).toContain('resting-stall');
    expect(centaurShapes).toContain('backless-bench');
    expect(centaurShapes).not.toContain('coil-cushion');
    expect(centaurShapes).not.toContain('wide-perch');

    const avianShapes = shapesFor('avian-roost');
    expect(avianShapes).toContain('wide-perch');
    expect(avianShapes).toContain('backless-bench');
    expect(avianShapes).not.toContain('resting-stall');

    const serpShapes = shapesFor('serpentine-den');
    expect(serpShapes).toContain('coil-cushion');
    expect(serpShapes).toContain('backless-bench');
    expect(serpShapes).not.toContain('wide-perch');

    const aquaShapes = shapesFor('aquatic-basin');
    expect(aquaShapes).toContain('water-basin');
    expect(aquaShapes).toContain('backless-bench');
    expect(aquaShapes).not.toContain('resting-stall');

    // ScenePlan also respects per-tradition acceptedFits cleanly
    const game = start();
    const place = game.world.places[game.player.location]!;
    const room = { id: 'main', name: 'Main Hall', kind: 'hall', description: '', tags: [] };
    for (const [tradId, expected] of [
      ['avian-roost', 'wide-perch'],
      ['serpentine-den', 'coil-cushion'],
      ['aquatic-basin', 'water-basin'],
    ] as const) {
      const trad = scaleTraditionById(content, tradId);
      const plan = buildScenePlan({
        place,
        room,
        bounds: { minX: -4, maxX: 4, minZ: -3.5, maxZ: 3.5 },
        portals: [],
        stations: [],
        fixtures: [],
        architecture: architectureForTradition(trad),
        acceptedFits: trad.acceptedFits,
        inclusive: trad.inclusive,
      });
      expect(
        plan.props.some((p) => p.kind === expected),
        `${tradId} stocks ${expected}`,
      ).toBe(true);
    }

    // OpenWorld.refresh() invalidates chunks when transitioning from undefined to seeded traditions
    const open = new OpenWorld(game.world, undefined, usualBook, scaleTraditionsOf(content));
    open.refresh(); // initial layout bind
    const v0 = open.version;
    expect(open.refresh()).toBe(false);
    setDistrictTradition(game, place.district, 'avian-roost');
    open.refresh();
    expect(open.version).toBeGreaterThan(v0);
    expect(open.traditionFor(place.district).id).toBe('avian-roost');
  });

  it('resolves distinct metrics, ramps, furniture, and resident profiles across generated enclaves while keeping player stature constant', () => {
    const base = UNIVERSE_TEMPLATES.find((t) => t.id === 'aetherium')!;
    const compiled = compileUniversePack({
      ...base,
      name: 'Sanctuary Reach',
      scaleTradition: 'cosmopolitan',
      speciesSettlements: {
        mode: 'custom',
        enclaves: ['centaur-village', 'harpy-roost', 'serpentine-hollow', 'aquatic-cove', 'chibi-quarter'],
      },
    });
    const built = packToMod(
      compiled.packJson,
      settingsIn(BUNDLED_MODS).map((m) => m.id),
    );
    expect(built.ok, built.ok ? '' : built.errors.join(' | ')).toBe(true);
    if (!built.ok) return;

    const all = [...BUNDLED_MODS, built.mod];
    const wContent = loadMods(all, modsForSetting(all, built.mod.id, DEFAULT_MODS, DEFAULT_MODS)).content;
    const game = Game.create(wContent, `${built.mod.id}.start`, { seed: 742, player: { name: 'Rowan', age: 27, pronouns: 'she' } });
    const open = new OpenWorld(game.world, undefined, usualBook, scaleTraditionsOf(wContent));
    const startDist = compiled.starSystem.bodies[0]!.districtId;

    const centaurTrad = open.traditionFor(`${startDist}-centaur-village`);
    const avianTrad = open.traditionFor(`${startDist}-harpy-roost`);
    const serpTrad = open.traditionFor(`${startDist}-serpentine-hollow`);
    const aquaTrad = open.traditionFor(`${startDist}-aquatic-cove`);
    const chibiTrad = open.traditionFor(`${startDist}-chibi-quarter`);

    expect(centaurTrad.id).toBe('centaur-open');
    expect(avianTrad.id).toBe('avian-roost');
    expect(serpTrad.id).toBe('serpentine-den');
    expect(aquaTrad.id).toBe('aquatic-basin');
    expect(chibiTrad.id).toBe('chibi');

    const aCentaur = architectureForTradition(centaurTrad);
    const aAvian = architectureForTradition(avianTrad);
    const aSerp = architectureForTradition(serpTrad);
    const aAqua = architectureForTradition(aquaTrad);
    const aChibi = architectureForTradition(chibiTrad);

    expect(aCentaur.needsRamp).toBe(true);
    expect(aAvian.needsRamp).toBe(false);
    expect(aSerp.needsRamp).toBe(true);
    expect(aAqua.needsRamp).toBe(true);
    expect(aChibi.doorHeightM).toBeLessThan(aAvian.doorHeightM);

    const interiorFor = (id: string, trad: typeof centaurTrad, arch: typeof aCentaur) =>
      buildModularInterior(
        blueprintFor({
          id,
          category: 'venue',
          placeKind: 'cafe',
          kit: 'medieval',
          w: 11,
          d: 9,
          storeys: 2,
          scaleTraditionId: trad.id,
          architecture: arch,
          acceptedFits: trad.acceptedFits,
          inclusive: trad.inclusive,
        }),
        0,
        0,
        0,
      );

    expect(interiorFor('c-hall', centaurTrad, aCentaur).parts.length).toBeGreaterThan(0);
    expect(interiorFor('a-hall', avianTrad, aAvian).parts.length).toBeGreaterThan(0);
    expect(interiorFor('s-hall', serpTrad, aSerp).parts.length).toBeGreaterThan(0);
    expect(interiorFor('q-hall', aquaTrad, aAqua).parts.length).toBeGreaterThan(0);

    // Player keeps their exact stature while travelling through every enclave
    const startHeight = occupantProfileForCharacter(game, game.player.id).heightM;
    for (const slug of ['centaur-village', 'harpy-roost', 'serpentine-hollow', 'aquatic-cove', 'chibi-quarter']) {
      game.emit('move', { who: game.player.id, to: `${compiled.packId}.${slug}-hall` });
      expect(occupantProfileForCharacter(game, game.player.id).heightM).toBe(startHeight);
    }
  });
});
