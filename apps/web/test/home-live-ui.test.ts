import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  BUILTIN_POSES,
  BUNDLED_MODS,
  DEFAULT_MODS,
  advanceKitchenGatherStep,
  cancelHomeLive,
  cancelLiveInteraction,
  carryPlateToTable,
  eatPlatedMeal,
  foodSourcesGroupedOf,
  kitchenLiveOf,
  liveInteractionOf,
  openKitchenPickerLive,
  plateKitchenMeal,
  setKitchenCookingStyle,
  startBedLive,
  startCouchLive,
  startGroomingLive,
  startKitchenGatherAndCook,
  startKitchenStove,
  startLaundryLive,
  startSinkDishwashLive,
  startTidyLive,
  startWardrobeLive,
  stepKitchenPrep,
  stepKitchenStove,
  toggleBedBlanket,
  toggleFridgePick,
  unpackGroceriesBag,
} from '@lifesim/bundled';
import { Game, loadMods, type Place, type RoomDef } from '@lifesim/engine';
import { readSavedDressState, safeWorldDressState, setSavedDressState } from '../src/components/world/world-stage-state';
import { buildProp, computeThrowPillowPos, type ThrowPillowSpec } from '../src/lib/world/prop-parts';
import { actProps } from '../src/lib/world/act-props';
import { buildRoomActivityStations } from '../src/lib/world/activity-stations';
import { LiveStation3DProps, compute2DStationHotspots } from '../src/lib/world/live-station-raycast';
import { WorldController } from '../src/lib/world/world-controller';

function makeGame() {
  const { content } = loadMods(
    BUNDLED_MODS,
    DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
  );
  return Game.create(content, 'city.new-in-town', {
    seed: 101,
    player: { name: 'Riley', pronouns: 'they', age: 25 },
  });
}

describe('Slice 10 — home live 3D/2D props, hotspots, and room stations', () => {
  it('builds zero-idle-triangle 3D props and 2D hotspots for all 6 home domains and disposes cleanly when idle', () => {
    const g = makeGame();
    const pid = g.player.id;
    const scene = new THREE.Scene();
    const props = new LiveStation3DProps();
    const pos = { x: 0, y: 0, z: 0, yawRad: 0 };

    // Idle: zero meshes / zero pickables
    props.sync(scene, g, null, pos);
    expect(props.active).toBe(false);
    expect(props.group.children.length).toBe(0);
    expect(compute2DStationHotspots(g, null, { x: 100, y: 100 })).toEqual([]);

    const starters: readonly [boolean, () => unknown][] = [
      [
        false,
        () => {
          startBedLive(g, pid);
          toggleBedBlanket(g, pid, true);
        },
      ],
      [true, () => startGroomingLive(g, pid, { activity: 'mirror' })],
      [true, () => startWardrobeLive(g, pid)],
      [true, () => startLaundryLive(g, pid)],
      [true, () => startTidyLive(g, pid)],
      [true, () => startCouchLive(g, pid, { prop: 'tv' })],
    ];

    for (const [hasPickable, start] of starters) {
      start();
      const live = liveInteractionOf(g.world, pid);
      expect(live).not.toBeNull();
      props.sync(scene, g, live, pos);
      expect(props.active).toBe(hasPickable);
      expect(props.group.children.length).toBeGreaterThan(0);
      const hotspots = compute2DStationHotspots(g, live, { x: 200, y: 200 });
      expect(hotspots.length).toBeGreaterThan(0);
      cancelHomeLive(g, pid);
      cancelLiveInteraction(g, pid);
    }

    // Disposed cleanly when back to idle
    props.sync(scene, g, null, pos);
    expect(props.active).toBe(false);
    expect(props.group.children.length).toBe(0);
    expect(props.group.parent).toBeNull();
  });

  it('produces valid procedural PropPart[] geometry for all 6 new home RigPropKinds', () => {
    const hands = { l: { x: -0.2, y: 1.0, z: 0.3 }, r: { x: 0.2, y: 1.0, z: 0.3 } };
    const kinds = ['mirror-vanity', 'wardrobe-doors', 'lounge-mug', 'lounge-phone', 'lounge-tv'] as const;
    for (const prop of kinds) {
      const built = actProps({ pose: BUILTIN_POSES['studio-stand'], prop, value: 0.7, active: true, items: [] }, hands, null, 1.2);
      expect(built.held.length + built.worktop.length).toBeGreaterThan(0);
    }
  });

  it('places live home stations in bedroom, bathroom, laundry, and home living room with medieval labels', () => {
    const g = makeGame();
    const ctrl = new WorldController(g);
    const zone = ctrl.getZone();
    const place = g.world.places[g.player.location]!;
    const makeRoom = (id: string, kind: RoomDef['kind']): RoomDef => ({
      id,
      name: id,
      kind,
      description: id,
      tags: [],
    });

    const bedroom = buildRoomActivityStations(place as Place, makeRoom('bedroom', 'bedroom'), zone);
    expect(bedroom.some((s) => s.kind === 'sleep')).toBe(true);
    expect(bedroom.some((s) => s.kind === 'wardrobe')).toBe(true);

    const bedroomMed = buildRoomActivityStations(place as Place, makeRoom('bedroom', 'bedroom'), zone, 'medieval');
    expect(bedroomMed.find((s) => s.id === 'bedroom:wardrobe')?.label).toBe('Clothes chest');

    const bath = buildRoomActivityStations(place as Place, makeRoom('bathroom', 'bathroom'), zone);
    expect(bath.some((s) => s.kind === 'grooming')).toBe(true);
    expect(bath.some((s) => s.kind === 'wash')).toBe(true);
    expect(bath.some((s) => s.kind === 'laundry')).toBe(true);

    const laundry = buildRoomActivityStations(place as Place, makeRoom('laundry', 'laundry'), zone);
    expect(laundry.some((s) => s.kind === 'laundry')).toBe(true);

    const living = buildRoomActivityStations(place as Place, makeRoom('living', 'living'), zone);
    expect(living.some((s) => s.kind === 'couch')).toBe(true);
    expect(living.some((s) => s.kind === 'tidy')).toBe(true);
  });

  it('slides sofa throw pillows to the free end and sets armchair pillows aside while seated', () => {
    const sofaParts = buildProp('sofa', 1.85, 0.82);
    const sofaPartsNoPillow = buildProp('sofa', 1.85, 0.82, undefined, 1, { omitPillow: true });
    expect(sofaParts.length).toBe(sofaPartsNoPillow.length + 1);

    const sofaSpec: ThrowPillowSpec = {
      propX: 0,
      propY: 0,
      propZ: 0,
      restX: -0.56,
      restY: 0.47,
      restZ: -0.05,
      w: 0.32,
      h: 0.28,
      d: 0.12,
      color: '#d9803f',
      turns: 0,
      seatKind: 'sofa',
      propW: 1.85,
      propD: 0.82,
    };
    expect(computeThrowPillowPos(sofaSpec, [])).toEqual({ x: -0.56, y: 0.47, z: -0.05, yaw: 0 });
    expect(computeThrowPillowPos(sofaSpec, [{ x: -0.4, y: 0, z: 0.1 }]).x).toBeGreaterThan(0.5);
    expect(computeThrowPillowPos(sofaSpec, [{ x: 0.4, y: 0, z: 0.1 }]).x).toBeLessThan(-0.5);

    const chairSpec: ThrowPillowSpec = { ...sofaSpec, seatKind: 'armchair', propW: 0.8, propD: 0.8, restX: -0.06 };
    const aside = computeThrowPillowPos(chairSpec, [{ x: 0, y: 0, z: 0.1 }]);
    expect(aside.x).toBeLessThan(-0.5);
    expect(aside.y).toBe(0);
    expect(computeThrowPillowPos(chairSpec, [])).toEqual({ x: -0.06, y: 0.47, z: -0.05, yaw: 0 });
  });

  it('stocks food sources across pockets/fridge/pantry after unpacking starter groceries and advances cleanly through the full meal loop', () => {
    const g = makeGame();
    const pid = g.player.id;
    const unpacked = unpackGroceriesBag(g, pid);
    expect(unpacked.ok).toBe(true);
    const groups = foodSourcesGroupedOf(g, pid, g.player.location);
    const kinds = new Set(groups.map((grp) => grp.unit.kind));
    expect(kinds.has('pockets')).toBe(true);
    expect(kinds.has('fridge')).toBe(true);
    expect(kinds.has('pantry')).toBe(true);
    expect(kinds.has('freezer')).toBe(true);
    const totalItems = groups.reduce((sum, grp) => sum + grp.items.length, 0);
    expect(totalItems).toBeGreaterThan(6);

    const fridgeItem = groups.find((grp) => grp.unit.kind === 'fridge')?.items[0];
    expect(fridgeItem).toBeDefined();

    openKitchenPickerLive(g, pid, g.player.location);
    setKitchenCookingStyle(g, pid, 'mise-en-place');
    toggleFridgePick(g, pid, fridgeItem!.itemId);
    startKitchenGatherAndCook(g, pid);
    advanceKitchenGatherStep(g, pid, { skipAll: true });
    expect(kitchenLiveOf(g.world, pid)?.stage).toBe('prep');

    stepKitchenPrep(g, pid, 'chop');
    stepKitchenPrep(g, pid, 'season', 'salt');
    startKitchenStove(g, pid, 'skillet');
    expect(kitchenLiveOf(g.world, pid)?.stage).toBe('stove');
    stepKitchenStove(g, pid, 'heat');
    stepKitchenStove(g, pid, 'stir');
    const plated = plateKitchenMeal(g, pid);
    expect(plated.summary).toBeDefined();
    expect(kitchenLiveOf(g.world, pid)?.stage).toBe('plate');

    carryPlateToTable(g, pid);
    expect(kitchenLiveOf(g.world, pid)?.stage).toBe('eat');

    eatPlatedMeal(g, pid);
    startSinkDishwashLive(g, pid, g.player.location);
    expect(kitchenLiveOf(g.world, pid)?.stage).toBe('sink');
  });

  it('persists wardrobe quick-dress modes and strictly guards uncensored for minors or disabled adult mode', () => {
    const g = makeGame();
    setSavedDressState(g, 'basewear');
    expect(readSavedDressState(g)).toBe('basewear');
    setSavedDressState(g, 'clothed');
    expect(readSavedDressState(g)).toBe('clothed');
    expect(safeWorldDressState('uncensored', 16, true)).toBe('clothed');
    expect(safeWorldDressState('uncensored', 25, false)).toBe('clothed');
    expect(safeWorldDressState('uncensored', 25, true)).toBe('uncensored');
  });
});
