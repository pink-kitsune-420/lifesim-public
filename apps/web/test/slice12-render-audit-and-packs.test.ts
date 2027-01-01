import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  cancelHomeLive,
  cancelKitchenLive,
  cancelLiveInteraction,
  cancelWorkLive,
  carriedPlateOf,
  acquireStepStool,
  cardCensorStyleOf,
  cardPrivacyOf,
  fridgeShelvesOf,
  homeEraLabelsOf,
  isTabletopAssistAllowed,
  kitchenEraLabelsOf,
  kitchenLiveOf,
  kitchenReachOf,
  leaveTabletopSession,
  liveInteractionOf,
  mpTabletopPolicyOf,
  openFridgeLive,
  openKitchenPickerLive,
  pickUpPlatedMealToWalk,
  plateKitchenMeal,
  setCardCensorStyle,
  setCardPrivacy,
  setKitchenCookingStyle,
  setKitchenCookMethod,
  setKitchenPrepMethod,
  setMpTabletopPolicy,
  startBedLive,
  startCouchLive,
  startDeskLive,
  startGroomingLive,
  startKitchenGatherAndCook,
  startKitchenPrep,
  startKitchenStove,
  startSinkDishwashLive,
  startTabletopSession,
  startWorkstationLive,
  stepBedLive,
  stepKitchenPrep,
  stepKitchenStove,
  stepSinkDishwashLive,
  stepWorkstationLive,
  tabletopSessionForActor,
  workEraLabelsOf,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { actProps } from '../src/lib/world/act-props';
import { ActProps3D } from '../src/lib/world/act-props-3d';
import { LiveStation3DProps } from '../src/lib/world/live-station-raycast';
import { actPerch, type Perch } from '../src/lib/world/perches';
import { resolvePrivacyWearForHome } from '../src/components/world/world-stage-state';
import { seatLift } from '../src/lib/world/chibi-figure';
import { poseForLiveClip } from '../src/lib/world/acting';
import { actPlaceFor } from '../src/lib/world/player-act';
import { buildApplianceDoorParts, buildProp } from '../src/lib/world/prop-parts';
import { createWorldMaterials } from '../src/lib/world/prop-mesh';
import { StreetScene } from '../src/lib/world/street-scene';
import { interactablesNear } from '../src/lib/world/interactables';
import { WorldController } from '../src/lib/world/world-controller';
import { BUILTIN_POSES } from '@lifesim/bundled';

const ALL_13_PACK_IDS = [
  'city',
  'town',
  'aldermere',
  'wrenfield',
  'farlight',
  'stone-hearth',
  'ironbridge',
  'new-foundry',
  'oakridge',
  'brassworks',
  'highspire',
  'sunreach',
  'glimmerfell',
] as const;

function loadPackGame(settingId: string, seed = 112) {
  const clashes = new Set(BUNDLED_MODS.find((s) => s.id === settingId)?.conflicts ?? []);
  const wanted = BUNDLED_MODS.filter(
    (m) => m.id === settingId || (!m.tags?.includes('setting') && !clashes.has(m.id) && m.id !== 'ai' && m.id !== 'ai-dialogue'),
  ).map((m) => m.id);
  const { content } = loadMods(BUNDLED_MODS, wanted);
  const scenario = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === settingId) ?? content.scenarios.all()[0]!;
  const game = Game.create(content, scenario.id, {
    seed,
    player: { name: 'Casey', pronouns: 'they', age: 26 },
  });
  return { content, game };
}

function makeDefaultGame(seed = 112) {
  const { content } = loadMods(
    BUNDLED_MODS,
    DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
  );
  const game = Game.create(content, 'city.new-in-town', {
    seed,
    player: { name: 'Casey', pronouns: 'they', age: 26 },
  });
  return { content, game };
}

describe('Slice 12 — render audit fixes, 13-pack live sweep & MP parity', () => {
  it('builds hollow fridge/oven geometry with detachable hinged doors, calculates step-stool reach, hides walking ghost props, and places items inside cavity', () => {
    // Hollow fridge omits front upper door when mounted on rotatable hinge pivot
    const fridgeHollow = buildProp('fridge', 0.78, 0.68, undefined, 1, { omitDoor: true });
    const fridgeClosed = buildProp('fridge', 0.78, 0.68);
    expect(fridgeHollow.length).toBeLessThan(fridgeClosed.length);
    expect(buildApplianceDoorParts('fridge', 0.78, 0.68).length).toBeGreaterThanOrEqual(3);

    const ovenHollow = buildProp('stove', 0.66, 0.64, undefined, 1, { omitDoor: true });
    const ovenClosed = buildProp('stove', 0.66, 0.64);
    expect(ovenHollow.length).toBeLessThan(ovenClosed.length);
    expect(buildApplianceDoorParts('oven', 0.66, 0.64).length).toBeGreaterThanOrEqual(5);

    // Reach & step-stool rules
    const { game } = makeDefaultGame(414);
    const pid = game.player.id;
    const adultReach = kitchenReachOf(game, pid, { surfaceHeightM: 0.91, isChibiView: false });
    expect(adultReach.needsStepStool).toBe(false);
    expect(adultReach.liftM).toBe(0);

    // At home, chibi/short cooks automatically pull out a step-stool
    const chibiHome = kitchenReachOf(game, pid, { surfaceHeightM: 0.91, isChibiView: true });
    expect(chibiHome.needsStepStool).toBe(true);
    expect(chibiHome.usingStepStool).toBe(true);
    expect(chibiHome.liftM).toBeGreaterThan(0.15);

    // Away from home without a Folding Step-Stool, high reach is blocked until acquired
    const origHome = game.player.homeId;
    game.world.characters[pid]!.homeId = 'other.home';
    const chibiAway = kitchenReachOf(game, pid, { surfaceHeightM: 0.91, isChibiView: true });
    expect(chibiAway.blockedHighReach).toBe(true);
    expect(acquireStepStool(game, pid).ok).toBe(true);
    expect(kitchenReachOf(game, pid, { surfaceHeightM: 0.91, isChibiView: true }).usingStepStool).toBe(true);
    game.world.characters[pid]!.homeId = origHome;

    // LiveStation3DProps stays empty while approaching (zero ghost fridge!), and places items INSIDE hollow cavity (z < 0.10) on arrival
    const scene = new THREE.Scene();
    const liveProps = new LiveStation3DProps();
    openFridgeLive(game, pid);
    const live = liveInteractionOf(game.world, pid)!;
    const fridgePerch: Perch = {
      x: 1.0,
      z: 1.2,
      yaw: Math.PI,
      posture: 'stand',
      on: { surface: 0.91, reach: { x: 0, z: 0 }, foot: { x: 1.0, z: 0.2, w: 0.78, d: 0.68 }, turns: 2, yaw: (2 * Math.PI) / 2 },
    };
    liveProps.sync(scene, game, live, { x: 1.0, y: 0, z: 2.2, yawRad: Math.PI }, { perch: null, approaching: true });
    expect(liveProps.active).toBe(false);
    expect(liveProps.group.children.length).toBe(0);

    liveProps.sync(
      scene,
      game,
      live,
      { x: 1.0, y: 0, z: 1.2, yawRad: Math.PI },
      {
        perch: fridgePerch,
        approaching: false,
        stepStoolAt: { x: 1.0, y: 0, z: 1.2, liftM: chibiHome.liftM },
      },
    );
    expect(liveProps.active).toBe(true);
    expect(liveProps.stepStoolGroup.children.length).toBeGreaterThanOrEqual(5);
    const itemZs: number[] = [];
    liveProps.group.traverse((obj) => {
      if (obj.userData?.livePick?.kind === 'fridge-pick') itemZs.push(obj.position.z);
    });
    expect(itemZs.length).toBeGreaterThan(0);
    for (const z of itemZs) expect(z, 'fridge item must sit INSIDE hollow cavity').toBeLessThan(0.15);

    liveProps.dispose(scene);
    expect(liveProps.stepStoolGroup.children.length).toBe(0);

    // StreetScene must remove & dispose applianceDoors on drop() and dispose() (zero orphaned frozen closed doors!)
    const ctrl = new WorldController(game);
    const ow = ctrl.getOpenWorld();
    const home = ow.buildingOf(game.player.homeId!)!;
    const mats = createWorldMaterials({ cel: true, ink: '#24242c' });
    const streetScene = new StreetScene(mats);
    const cam = new THREE.Vector3(home.x - 4, 3.2, home.z + 4);
    const tgt = new THREE.Vector3(home.x, 1.0, home.z);
    streetScene.update(ow, home.x, home.z);
    streetScene.revealPlayer(cam, tgt);
    const countDoors = () => streetScene.group.children.filter((c) => c.name.startsWith('appliance-door:')).length;
    const initialDoors = countDoors();
    expect(initialDoors).toBeGreaterThan(0);
    // Changing meshDetail forces drop() + rebuild across chunks — door count must NOT double!
    expect(streetScene.setRenderProfile({ meshDetail: 'low' })).toBe(true);
    streetScene.update(ow, home.x, home.z);
    streetScene.revealPlayer(cam, tgt);
    expect(countDoors()).toBe(initialDoors);
    streetScene.dispose();
    expect(countDoors()).toBe(0);
    mats.dispose();

    cancelKitchenLive(game, pid);
    cancelLiveInteraction(game, pid);
  });

  it('targets real fridge prop, keeps standing live clips upright, and aligns/picks real fridge & seasoning props', () => {
    expect(actPlaceFor('fridge-door').kinds[0]).toBe('fridge');
    for (const clip of ['open-door', 'reach-shelf', 'chop', 'stir', 'flip-pan', 'craft-hammer'] as const) {
      const p = poseForLiveClip(clip, 0.35);
      expect(p.rHip.y, `${clip} rHip upright`).toBeLessThan(0.54);
      expect(p.rKnee.y, `${clip} rKnee straight`).toBeGreaterThan(0.68);
    }

    const { game } = makeDefaultGame(413);
    const pid = game.player.id;
    const scene = new THREE.Scene();
    const liveProps = new LiveStation3DProps();

    openFridgeLive(game, pid);
    const live = liveInteractionOf(game.world, pid)!;
    const fridgePerch: Perch = {
      x: 1.0,
      z: 1.2,
      yaw: Math.PI,
      posture: 'stand',
      on: { surface: 0.91, reach: { x: 0, z: 0 }, foot: { x: 1.0, z: 0.2, w: 0.76, d: 0.7 }, turns: 2, yaw: (2 * Math.PI) / 2 },
    };
    // Player is at +Z relative to fridge -> local +Z MUST face player (rotation.y === 0)
    liveProps.sync(scene, game, live, { x: 1.0, y: 0, z: 1.2, yawRad: Math.PI }, { perch: fridgePerch });
    expect(liveProps.group.rotation.y).toBeCloseTo(0, 3);

    const shelves = fridgeShelvesOf(game, pid);
    expect(shelves.length).toBeGreaterThan(0);
    const fridgePicks: string[] = [];
    liveProps.group.traverse((obj) => {
      const lp = (obj as THREE.Object3D).userData?.livePick as { kind: string; itemId?: string } | undefined;
      if (lp?.kind === 'fridge-pick' && lp.itemId) fridgePicks.push(lp.itemId);
    });
    expect(fridgePicks.length).toBeGreaterThan(0);

    // Direct raycast pick toggles the real shelf item into pickedItems
    const targetItem = fridgePicks[0]!;
    let hitMesh: THREE.Object3D | null = null;
    liveProps.group.traverse((obj) => {
      if (!hitMesh && obj.userData?.livePick?.kind === 'fridge-pick' && obj.userData.livePick.itemId === targetItem) hitMesh = obj;
    });
    liveProps.group.updateMatrixWorld(true);
    const worldPt = new THREE.Vector3();
    hitMesh!.getWorldPosition(worldPt);
    const ray = new THREE.Raycaster(worldPt.clone().add(new THREE.Vector3(0, 0, 1)), new THREE.Vector3(0, 0, -1));
    const picked = liveProps.pick(ray);
    expect(picked?.payload.kind).toBe('fridge-pick');
    picked!.run(game, () => {});
    expect(kitchenLiveOf(game.world, pid)?.pickedItems).toContain(targetItem);

    // Seasoning shaker raycast adds real seasoning during prep
    startKitchenPrep(game, pid);
    const prepLive = liveInteractionOf(game.world, pid)!;
    liveProps.sync(scene, game, prepLive, { x: 1.0, y: 0, z: 1.2, yawRad: Math.PI }, { perch: fridgePerch });
    let shakerMesh: THREE.Object3D | null = null;
    liveProps.group.traverse((obj) => {
      if (!shakerMesh && obj.userData?.livePick?.kind === 'kitchen-season') shakerMesh = obj;
    });
    expect(shakerMesh).not.toBeNull();
    liveProps.group.updateMatrixWorld(true);
    shakerMesh!.getWorldPosition(worldPt);
    const shakerRay = new THREE.Raycaster(worldPt.clone().add(new THREE.Vector3(0, 0, 1)), new THREE.Vector3(0, 0, -1));
    const shakerHit = liveProps.pick(shakerRay);
    expect(shakerHit?.payload.kind).toBe('kitchen-season');
    shakerHit!.run(game, () => {});
    expect(kitchenLiveOf(game.world, pid)?.seasoningIds.length).toBeGreaterThan(0);

    liveProps.dispose(scene);
    cancelKitchenLive(game, pid);
    cancelLiveInteraction(game, pid);
  });

  it('sets bed-blanket posture to lie so characters sleep flat instead of standing on beds', () => {
    expect(actPlaceFor('bed-blanket').posture).toBe('lie');
    expect(actPlaceFor('bed-blanket').motion).toBe('sleeping');
  });

  it('aligns LiveStation3DProps flush to perch.on, grounds free-standing stations with a pedestal, and honors skipWorktop', () => {
    const { game } = makeDefaultGame(412);
    const pid = game.player.id;
    const scene = new THREE.Scene();
    const liveProps = new LiveStation3DProps();
    const actProps3D = new ActProps3D();
    const mats = createWorldMaterials({ cel: true, ink: '#222222' });

    startKitchenStove(game, pid);
    const live = liveInteractionOf(game.world, pid)!;
    const pos = { x: 0, y: 0, z: 0, yawRad: 0 };

    // 1. Without a perch, LiveStation3DProps places a grounded pedestal ahead of the player (no floating props).
    liveProps.sync(scene, game, live, pos, { perch: null });
    expect(liveProps.active).toBe(true);
    expect(liveProps.group.position.z).toBeCloseTo(0.88, 2);
    const pedestalBox = new THREE.Box3().setFromObject(liveProps.group);
    expect(pedestalBox.min.y).toBeCloseTo(0, 2);

    // 2. With a real furniture perch, LiveStation3DProps aligns flush to perch.on.foot & faces the player.
    const perch: Perch = {
      x: 2.1,
      z: -1.4,
      yaw: 0,
      posture: 'stand',
      on: { surface: 0.94, reach: { x: 0.2, z: 0.25 }, foot: { x: 2.4, z: -1.9, w: 0.8, d: 0.6 }, turns: 2, yaw: (2 * Math.PI) / 2 },
    };
    liveProps.sync(scene, game, live, { x: 2.4, y: 0, z: -2.9, yawRad: 0 }, { perch });
    expect(liveProps.group.position.x).toBeCloseTo(2.4, 2);
    expect(liveProps.group.position.z).toBeCloseTo(-1.9, 2);
    expect(liveProps.group.rotation.y).toBeCloseTo(Math.PI, 2);

    // 3. ActProps3D skips duplicate worktop geometry when LiveStation3DProps owns the station.
    const joints = { lWrist: new THREE.Vector3(-0.2, 1.0, 0.3), rWrist: new THREE.Vector3(0.2, 1.0, 0.3) };
    const act = { pose: BUILTIN_POSES['studio-stand'], prop: 'skillet' as const, value: 0.5, active: true, items: [] };
    actProps3D.update(act, perch, { x: 2.1, z: -1.4, yawRad: 0 }, joints, mats, 1.0, { skipWorktop: false });
    const withWorktopCount = actProps3D.group.children[1]!.children.length;
    expect(withWorktopCount).toBeGreaterThan(0);

    actProps3D.update(act, perch, { x: 2.1, z: -1.4, yawRad: 0 }, joints, mats, 1.0, { skipWorktop: true });
    expect(actProps3D.group.children[1]!.children.length).toBe(0);

    liveProps.dispose(scene);
    actProps3D.clear();
    expect(liveProps.active).toBe(false);
    expect(liveProps.group.children.length).toBe(0);

    cancelKitchenLive(game, pid);
    cancelLiveInteraction(game, pid);
  });

  it('runs kitchen, home, and work live flows cleanly across all 13 built-in packs with zero RNG drift and exact replay parity', () => {
    for (const packId of ALL_13_PACK_IDS) {
      const { content, game } = loadPackGame(packId, 200);
      const pid = game.player.id;
      const kLabels = kitchenEraLabelsOf(game.world);
      const hLabels = homeEraLabelsOf(game.world);
      const wLabels = workEraLabelsOf(game.world);
      expect(kLabels.stove.length, `${packId} kitchen stove label`).toBeGreaterThan(0);
      expect(hLabels.bed.length, `${packId} home bed label`).toBeGreaterThan(0);
      expect(wLabels.workstation.length, `${packId} work station label`).toBeGreaterThan(0);

      const rngBefore = [...game.rng.state];

      // Kitchen live cycle (zero game.rng drift on prep/stove/plate/cancel)
      startKitchenPrep(game, pid);
      stepKitchenPrep(game, pid, 'chop');
      stepKitchenPrep(game, pid, 'season', 'salt');
      startKitchenStove(game, pid);
      stepKitchenStove(game, pid, 'stir');
      plateKitchenMeal(game, pid);
      cancelKitchenLive(game, pid);
      cancelLiveInteraction(game, pid);
      expect(game.rng.state, `${packId} kitchen live helpers must not drift game.rng`).toEqual(rngBefore);

      // Home live start/cancel stays RNG-neutral; finish advances sim time replayably
      startBedLive(game, pid);
      expect(game.rng.state, `${packId} startBedLive must not drift game.rng`).toEqual(rngBefore);
      stepBedLive(game, pid, { finish: true });
      cancelHomeLive(game, pid);
      cancelLiveInteraction(game, pid);

      // Work live start/cancel stays RNG-neutral; finish completes workstation batch
      const rngWorkBefore = [...game.rng.state];
      startWorkstationLive(game, pid, { workstationDefId: 'ws.smelter' });
      startDeskLive(game, pid, { mode: 'study' });
      expect(game.rng.state, `${packId} work live starters must not drift game.rng`).toEqual(rngWorkBefore);
      cancelWorkLive(game, pid);
      cancelLiveInteraction(game, pid);
      startWorkstationLive(game, pid, { workstationDefId: 'ws.smelter' });
      stepWorkstationLive(game, pid, { finish: true });
      cancelWorkLive(game, pid);
      cancelLiveInteraction(game, pid);

      const replayed = Game.replay(content, game.log);
      expect(replayed.world.time, `${packId} replay time`).toBe(game.world.time);
    }
  });

  it('keeps multiplayer co-op kitchen, tabletop PvP fairness policy, and card privacy deterministic across replay', () => {
    const { content, game } = makeDefaultGame(909);
    const pid = game.player.id;

    setMpTabletopPolicy(game, {
      disablePvpAutoplay: true,
      disablePvpHints: true,
      allowPveAssist: true,
      turnClockSec: 60,
      timeoutPolicy: 'forfeit',
      allowCashStakes: false,
      spectatorsSeeHoleCards: false,
      defaultCardCensorStyle: 'frosted-bar',
    });
    setCardPrivacy(game, 'hold-peek');
    setCardCensorStyle(game, 'frosted-bar');

    expect(isTabletopAssistAllowed(game.world, { isPvp: true, kind: 'autoplay' })).toBe(false);
    expect(isTabletopAssistAllowed(game.world, { isPvp: true, kind: 'hint' })).toBe(false);
    expect(isTabletopAssistAllowed(game.world, { isPvp: false, kind: 'autoplay' })).toBe(true);
    expect(cardPrivacyOf(game)).toBe('hold-peek');
    expect(cardCensorStyleOf(game)).toBe('frosted-bar');

    const tt = startTabletopSession(game, {
      actorId: pid,
      tableId: 'cafe:chess-cards',
      gameKind: 'poker',
      gameId: 'poker.holdem',
      title: 'Hold’em',
      multiplayerRoomId: 'mp-room-1',
      placeId: game.player.location,
    });
    expect(tt).not.toBeNull();
    expect(tabletopSessionForActor(game.world, pid)?.multiplayerRoomId).toBe('mp-room-1');

    // Replay restores identical MP policy, privacy preferences, and tabletop state
    const replayed = Game.replay(content, game.log);
    const rpPolicy = mpTabletopPolicyOf(replayed.world);
    expect(rpPolicy.disablePvpAutoplay).toBe(true);
    expect(rpPolicy.turnClockSec).toBe(60);
    expect(rpPolicy.timeoutPolicy).toBe('forfeit');
    expect(rpPolicy.allowCashStakes).toBe(false);
    expect(rpPolicy.defaultCardCensorStyle).toBe('frosted-bar');
    expect(tabletopSessionForActor(replayed.world, pid)?.gameKind).toBe('poker');

    leaveTabletopSession(game, pid);
    cancelLiveInteraction(game, pid);
  });

  it('Slice 12c: builds distinct 3D props for optional prep and cooking methods (including hollow oven roasting tray inside cavity)', () => {
    const { game } = makeDefaultGame(123);
    const pid = game.player.id;
    const scene = new THREE.Scene();
    const liveProps = new LiveStation3DProps();
    const stovePerch: Perch = {
      x: 1.0,
      z: 1.2,
      yaw: Math.PI,
      posture: 'stand',
      on: { surface: 0.91, reach: { x: 0, z: 0 }, foot: { x: 1.0, z: 0.2, w: 0.66, d: 0.64 }, turns: 2, yaw: (2 * Math.PI) / 2 },
    };

    openFridgeLive(game, pid);
    startKitchenPrep(game, pid, 'mixing-bowl');
    let live = liveInteractionOf(game.world, pid)!;
    liveProps.sync(scene, game, live, { x: 1.0, y: 0, z: 1.2, yawRad: Math.PI }, { perch: stovePerch });
    const hasMix = liveProps.group.children.some((o) => o.userData?.livePick?.kind === 'kitchen-mix');
    expect(hasMix).toBe(true);

    setKitchenPrepMethod(game, pid, 'sink-rinse');
    liveProps.sync(scene, game, live, { x: 1.0, y: 0, z: 1.2, yawRad: Math.PI }, { perch: stovePerch });
    const hasRinse = liveProps.group.children.some((o) => o.userData?.livePick?.kind === 'kitchen-rinse');
    expect(hasRinse).toBe(true);

    // Oven baking tray sits physically INSIDE hollow oven cavity (y = 0.37, z = 0.04)
    startKitchenStove(game, pid, 'oven');
    live = liveInteractionOf(game.world, pid)!;
    liveProps.sync(scene, game, live, { x: 1.0, y: 0, z: 1.2, yawRad: Math.PI }, { perch: stovePerch });
    const tray = liveProps.group.children.find((o) => o.userData?.livePick?.kind === 'kitchen-oven-door');
    expect(tray).toBeTruthy();
    expect(tray!.position.y).toBeLessThan(0.6);
    expect(tray!.position.z).toBeLessThan(0.15);

    for (const cm of ['microwave', 'grill-hearth', 'cold-plate', 'saucepan', 'kettle'] as const) {
      setKitchenCookMethod(game, pid, cm);
      liveProps.sync(scene, game, live, { x: 1.0, y: 0, z: 1.2, yawRad: Math.PI }, { perch: stovePerch });
      expect(liveProps.active).toBe(true);
      expect(liveProps.group.children.length).toBeGreaterThanOrEqual(2);
    }

    liveProps.dispose(scene);
    cancelKitchenLive(game, pid);
    cancelLiveInteraction(game, pid);
  });

  it('Slice 12c-polish: emits matching hand tools (wire whisk, spatula, oven mitts, bare rinse hands) and zero knife for mixing bowl', () => {
    const hands = { l: { x: -0.2, y: 1.0, z: 0.3 }, r: { x: 0.2, y: 1.0, z: 0.3 } };
    const pose = Object.values(BUILTIN_POSES)[0]!;
    const whisk = actProps({ pose, prop: 'mixing-whisk', value: 0.5, active: true, items: [] }, hands, null, 0);
    expect(whisk.held.length).toBeGreaterThanOrEqual(3);
    // Whisk uses metallic ball/cyl parts, NEVER the sharp knife blade color `#e8eef4`
    expect(whisk.held.some((p) => p.c === '#e8eef4')).toBe(false);

    const mitts = actProps({ pose, prop: 'oven-mitts', value: 0.5, active: true, items: [] }, hands, null, 0);
    expect(mitts.held).toHaveLength(2);
    expect(mitts.held.every((p) => p.c === '#c2410c')).toBe(true);

    const spatula = actProps({ pose, prop: 'spatula-pan', value: 0.5, active: true, items: [] }, hands, null, 0);
    expect(spatula.held.length).toBeGreaterThanOrEqual(3);

    const rinse = actProps({ pose, prop: 'rinse-hands', value: 0.5, active: true, items: [] }, hands, null, 0);
    expect(rinse.held).toHaveLength(0);
  });

  it('Slice 12d-1: renders & disposes 3D carried plate in hands while walking freely with live === null', () => {
    const { game } = makeDefaultGame(456);
    const pid = game.player.id;
    const scene = new THREE.Scene();
    const liveProps = new LiveStation3DProps();

    game.give(pid, 'groceries', 1);
    openFridgeLive(game, pid);
    startKitchenStove(game, pid, 'skillet');
    expect(plateKitchenMeal(game, pid).ok).toBe(true);
    const carried = pickUpPlatedMealToWalk(game, pid);
    expect(carried).not.toBeNull();
    expect(liveInteractionOf(game.world, pid)).toBeNull();

    liveProps.sync(scene, game, null, { x: 1.5, y: 0, z: 2.0, yawRad: 0 }, { carriedPlate: carriedPlateOf(game.world, pid) });
    expect(liveProps.carriedPlateGroup.parent).toBe(scene);
    expect(liveProps.carriedPlateGroup.children.length).toBeGreaterThanOrEqual(2);

    liveProps.dispose(scene);
    expect(liveProps.carriedPlateGroup.parent).toBeNull();
    expect(liveProps.carriedPlateGroup.children.length).toBe(0);
  });

  it('Slice 12d-1b: picker spawns zero 3D props/tables; no brown pedestal table spawns for kitchen even without perch', () => {
    const { game } = makeDefaultGame(457);
    const pid = game.player.id;
    const scene = new THREE.Scene();
    const liveProps = new LiveStation3DProps();

    openKitchenPickerLive(game, pid);
    const live = liveInteractionOf(game.world, pid);
    liveProps.sync(scene, game, live, { x: 1.5, y: 0, z: 2.0, yawRad: 0 }, { perch: null });
    expect(liveProps.group.parent).toBeNull();
    expect(liveProps.group.children.length).toBe(0);

    // Even with no perch (bare room), stove renders ground hearth stone rather than a 4-legged brown pedestal table
    setKitchenCookingStyle(game, pid, 'sloppy');
    startKitchenGatherAndCook(game, pid, { cookMethod: 'skillet' });
    const liveStove = liveInteractionOf(game.world, pid);
    liveProps.sync(scene, game, liveStove, { x: 1.5, y: 0, z: 2.0, yawRad: 0 }, { perch: null });
    expect(liveProps.group.parent).toBe(scene);
    // Pedestal table has top + 4 legs at height ~0.78; hearth stone sits low at y=0.025
    const hasHighPedestal = liveProps.group.children.some((c) => c instanceof THREE.Mesh && c.position.y > 0.7 && c.position.y < 0.8);
    expect(hasHighPedestal).toBe(false);

    liveProps.dispose(scene);
    cancelKitchenLive(game, pid);
    cancelLiveInteraction(game, pid);
  });

  it('Slice 12d-2: renders 3D sink soapy water, dirty/greasy/burnt stack & clickable drying rack without fake table', () => {
    const { game } = makeDefaultGame(458);
    const pid = game.player.id;
    const scene = new THREE.Scene();
    const liveProps = new LiveStation3DProps();

    game.give(pid, 'groceries', 2);
    openKitchenPickerLive(game, pid);
    setKitchenCookingStyle(game, pid, 'sloppy');
    startKitchenGatherAndCook(game, pid, { cookMethod: 'skillet' });
    expect(plateKitchenMeal(game, pid).ok).toBe(true);

    startSinkDishwashLive(game, pid, game.player.location);
    stepSinkDishwashLive(game, pid, 'stack');
    stepSinkDishwashLive(game, pid, 'water-soap');
    const liveSink = liveInteractionOf(game.world, pid);
    const perch: Perch = {
      x: 1.0,
      z: 1.0,
      yaw: 0,
      posture: 'stand',
      on: { surface: 0.91, reach: { x: 0, z: 0.35 }, foot: { x: 1.0, z: 0.5, w: 0.8, d: 0.6 }, turns: 0, yaw: (0 * Math.PI) / 2 },
    };
    liveProps.sync(scene, game, liveSink, { x: 1.0, y: 0, z: 1.0, yawRad: 0 }, { perch });
    expect(liveProps.group.parent).toBe(scene);
    expect(liveProps.group.children.length).toBeGreaterThanOrEqual(7);

    liveProps.dispose(scene);
    cancelKitchenLive(game, pid);
    cancelLiveInteraction(game, pid);
  });

  it('Slice 12e: couch spawns zero fake brown pedestal table and honors couchProp === none', () => {
    const { game } = makeDefaultGame(459);
    const pid = game.player.id;
    const scene = new THREE.Scene();
    const liveProps = new LiveStation3DProps();

    startCouchLive(game, pid);
    const live = liveInteractionOf(game.world, pid);
    liveProps.sync(scene, game, live, { x: 1.0, y: 0, z: 1.0, yawRad: 0 }, { perch: null });
    expect(liveProps.group.children.length).toBe(0);

    liveProps.dispose(scene);
    cancelHomeLive(game, pid);
    cancelLiveInteraction(game, pid);
  });

  it('Slice 12f: shower spawns ONLY water droplets & steam (no mirror/vanity/pedestal); actPerch honors target, slotIndex & nudge', () => {
    const { game } = makeDefaultGame(460);
    const pid = game.player.id;
    const scene = new THREE.Scene();
    const liveProps = new LiveStation3DProps();

    startGroomingLive(game, pid, { activity: 'shower', seatKind: 'shower' });
    const live = liveInteractionOf(game.world, pid);
    liveProps.sync(scene, game, live, { x: 0, y: 0, z: 0, yawRad: 0 }, { perch: null });
    // Water droplets + steam puffs only (zero high mirror frame or brown pedestal pickable)
    expect(liveProps.group.children.length).toBeGreaterThanOrEqual(8);
    expect(liveProps.active).toBe(false);
    liveProps.dispose(scene);
    cancelHomeLive(game, pid);
    cancelLiveInteraction(game, pid);

    // actPerch honors target, multi-seat slotIndex & nudge
    const sofaProp = { id: 'test-sofa', kind: 'sofa' as const, x: 2, y: 0, z: -2, w: 2.4, d: 0.9, h: 0.45, turns: 0, solid: true, parts: [] };
    const p0 = actPerch(actPlaceFor('couch-lounge'), { x: 0, z: 0 }, [sofaProp], [], (x, z) => ({ x, z }), false, {
      target: { x: 2, z: -2 },
      slotIndex: 0,
    });
    const p2 = actPerch(actPlaceFor('couch-lounge'), { x: 0, z: 0 }, [sofaProp], [], (x, z) => ({ x, z }), false, {
      target: { x: 2, z: -2 },
      slotIndex: 2,
      nudge: { x: 0.1, z: 0, yawRad: Math.PI / 4 },
    });
    expect(p0.seatSlots).toBeGreaterThanOrEqual(2);
    expect(p2.x).not.toBeCloseTo(p0.x, 1);
    expect(p2.yaw).toBeCloseTo(p0.yaw + Math.PI / 4, 2);
  });

  it('Slice 12f-polish: clicking dining chair never jumps to sofa, faces inward toward dining table, and seat-idle renders zero phantom book', () => {
    const sofaProp = { id: 'living-sofa', kind: 'sofa' as const, x: -2.0, y: 0, z: 0, w: 2.2, d: 0.9, h: 0.45, turns: 0, solid: true, parts: [] };
    const tableProp = { id: 'dining-table', kind: 'table' as const, x: 2.0, y: 0, z: 0, w: 1.6, d: 0.9, h: 0.75, turns: 0, solid: true, parts: [] };
    const chairProp = {
      id: 'dining-chair',
      kind: 'chair' as const,
      x: 2.0,
      y: 0,
      z: 0.75,
      w: 0.44,
      d: 0.44,
      h: 0.45,
      turns: 0,
      solid: false,
      parts: [],
    };

    const perch = actPerch(actPlaceFor('seat-idle'), { x: 0, z: 0 }, [sofaProp, tableProp, chairProp], [], (x, z) => ({ x, z }), false, {
      target: { x: 2.0, z: 0.75 },
    });
    // Must land on the dining chair (x ≈ 2.0), NOT teleport to the sofa (x = -2.0)
    expect(perch.x).toBeCloseTo(2.0, 1);
    expect(Math.abs(perch.z - 0.75)).toBeLessThanOrEqual(0.06);
    // Must face inward toward the dining table (z: 0.75 -> 0.0 => yaw ≈ Math.PI)
    expect(Math.abs(Math.cos(perch.yaw) - -1)).toBeLessThan(0.05);

    // seat-idle must emit ZERO held props (no phantom floating book!)
    const hands = { l: { x: -0.2, y: 1.0, z: 0.3 }, r: { x: 0.2, y: 1.0, z: 0.3 } };
    const pose = Object.values(BUILTIN_POSES)[0]!;
    const emptySeat = actProps({ pose, prop: 'seat-idle', value: 0.5, active: true, items: [] }, hands, null, 0);
    expect(emptySeat.held).toHaveLength(0);
  });

  it('Slice 12f-anim-polish: uses seat cushion & mattress heights instead of backrest height and centers hips forward off the backrest', () => {
    const armchair = {
      id: 'blue-armchair',
      kind: 'armchair' as const,
      x: 1.5,
      y: 0,
      z: -1.0,
      w: 0.9,
      d: 0.85,
      h: 0.85,
      turns: 0,
      solid: true,
      parts: [],
    };
    const armPerch = actPerch(actPlaceFor('seat-idle'), { x: 0, z: 0 }, [armchair], [], (x, z) => ({ x, z }), false, {
      target: { x: 1.5, z: -1.0 },
    });
    expect(armPerch.on?.surface).toBeCloseTo(0.47, 2);
    expect(armPerch.z).toBeGreaterThan(armchair.z);
    expect(seatLift('seated', 0.36, armPerch.on?.surface)).toBeLessThan(0.25);

    const bed = {
      id: 'home-bed',
      kind: 'bed' as const,
      x: -1.0,
      y: 0,
      z: -1.0,
      w: 1.6,
      d: 2.0,
      h: 0.95,
      turns: 0,
      solid: true,
      parts: [],
    };
    const bedPerch = actPerch(actPlaceFor('bed-blanket'), { x: 0, z: 0 }, [bed], [], (x, z) => ({ x, z }), false, {
      target: { x: -1.0, z: -1.0 },
    });
    expect(bedPerch.on?.surface).toBeCloseTo(0.5, 2);
    expect(bedPerch.z).toBeCloseTo(bed.z, 2);
  });

  it('Slice 12g: bed/shower reach, zero fake bed prop, blanket toggle, and privacy mosaic enforcement (incl. ADULT_AGE = 18)', () => {
    const bed = { id: 'b1', kind: 'bed' as const, x: 0, y: 0, z: 0, w: 1.5, d: 1.9, h: 1.0, turns: 0, solid: true, parts: [] };
    const shower = { id: 's1', kind: 'shower' as const, x: 2, y: 0, z: 0, w: 1.0, d: 0.9, h: 2.1, turns: 0, solid: true, parts: [] };
    const bedPerch = actPerch(actPlaceFor('bed-blanket'), { x: 0, z: 0 }, [bed], [], (x, z) => ({ x, z }), false, { target: { x: 0, z: 0 } });
    const showerPerch = actPerch(actPlaceFor('shower-booth'), { x: 2, z: 0 }, [shower], [], (x, z) => ({ x, z }), false, { target: { x: 2, z: 0 } });
    expect(bedPerch.on?.surface).toBeCloseTo(0.5, 2);
    expect(showerPerch.on?.surface).toBeCloseTo(0.1, 2);

    // Zero duplicate fake bed box from bed-blanket act-props
    const hands = { l: { x: -0.2, y: 1.0, z: 0.3 }, r: { x: 0.2, y: 1.0, z: 0.3 } };
    const pose = Object.values(BUILTIN_POSES)[0]!;
    const bedAct = actProps({ pose, prop: 'bed-blanket', value: 0.5, active: true, items: [] }, hands, bedPerch, 0);
    expect(bedAct.worktop).toHaveLength(0);

    // Base shower -> basewear + barefoot + mosaic; 18+ uncensored shower -> uncensored + barefoot + NO mosaic; under-18 -> ALWAYS basewear + mosaic!
    expect(resolvePrivacyWearForHome({ domain: 'grooming', groomingActivity: 'shower' }, 'clothed', 26, false, true)).toMatchObject({
      dressState: 'basewear',
      barefoot: true,
      mosaic: true,
      forceSwimsuit: true,
    });
    expect(resolvePrivacyWearForHome({ domain: 'grooming', groomingActivity: 'shower' }, 'clothed', 26, true, true)).toMatchObject({
      dressState: 'uncensored',
      barefoot: true,
      mosaic: false,
    });
    expect(resolvePrivacyWearForHome({ domain: 'grooming', groomingActivity: 'shower' }, 'uncensored', 16, true, true)).toMatchObject({
      dressState: 'basewear',
      barefoot: true,
      mosaic: true,
      forceSwimsuit: true,
    });
    expect(resolvePrivacyWearForHome({ domain: 'grooming', groomingActivity: 'shower' }, 'clothed', 26, false, false)).toMatchObject({
      dressState: 'basewear',
      barefoot: true,
      mosaic: false,
    });
    expect(resolvePrivacyWearForHome({ domain: 'grooming', groomingActivity: 'toilet' }, 'clothed', 26, false, true)).toMatchObject({
      dressState: 'basewear',
      barefoot: false,
      mosaic: true,
      forceSwimsuit: true,
    });
    expect(resolvePrivacyWearForHome({ domain: 'grooming', groomingActivity: 'toilet' }, 'clothed', 26, true, true)).toMatchObject({
      dressState: 'uncensored',
      barefoot: false,
      mosaic: false,
    });
    expect(resolvePrivacyWearForHome({ domain: 'bed', bedAttire: 'pajamas' }, 'clothed', 26, false, true)).toMatchObject({
      dressState: 'clothed',
      barefoot: true,
      mosaic: false,
      bedAttire: 'pajamas',
    });
    expect(resolvePrivacyWearForHome({ domain: 'bed', bedAttire: 'underwear' }, 'clothed', 26, false, true)).toMatchObject({
      dressState: 'basewear',
      barefoot: true,
      mosaic: false,
      bedAttire: 'underwear',
    });

    // Regression: upstairs Bedroom & Bathroom (y = 3.4m) MUST emit Bed & Shower [E] prompts (never blocked by outdoor altitude guard!)
    const { game } = makeDefaultGame(112);
    const ctrl = new WorldController(game);
    const homeId = game.player.homeId!;
    expect(ctrl.walkIntoBuildingRoom(homeId, 'bedroom')).toBe(true);
    for (let i = 0; i < 40; i++) ctrl.step(0.05, { moveZ: -1 });
    const bedNear = interactablesNear(game, ctrl, false);
    expect(bedNear.some((it) => it.kind === 'station' && it.station?.kind === 'sleep' && (it.station.y ?? 0) > 2)).toBe(true);

    expect(ctrl.walkIntoBuildingRoom(homeId, 'bathroom')).toBe(true);
    for (let i = 0; i < 40; i++) ctrl.step(0.05, { moveX: -0.45, moveZ: -1 });
    const bathNear = interactablesNear(game, ctrl, false);
    expect(bathNear.some((it) => it.kind === 'station' && it.station?.kind === 'wash' && (it.station.y ?? 0) > 2)).toBe(true);
  });
});
