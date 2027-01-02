<script lang="ts">
  import { tellUnplaced } from '../../lib/world/unplaced';
  import { tackleLayers } from './paint-tackle-2d';
  import { fieldRows, type FieldRow } from './paint-fields-2d';
  import { skylineAt } from '../../lib/world/skyline';
  import { talkPartnerOf } from '../../lib/world/world-talk';
  import WorldCameraMenu from './WorldCameraMenu.svelte';
  import PhotoModeBar from './PhotoModeBar.svelte';
  import { stageCurrentWorldLocation2D } from '../../lib/scene3d/scene3d-bridge';
  import { foregroundHidesSubject, subjectClearanceRect } from '../../lib/world/foreground-clearance-2d';
  let cameraMenuOpen = $state(false);
  let photoMode = $state(false);
  let photoStatus = $state<string | null>(null);
  function togglePhotoMode(): void {
    photoMode = !photoMode;
    ui.photoMode = photoMode;
    photoStatus = null;
    if (photoMode) cameraMenuOpen = false;
  }
  function capturePhotoPng(): void {
    if (!canvasEl) return;
    canvasEl.toBlob((blob) => {
      if (!blob) return;
      const file = `lifesim-photo-2d-${Date.now()}.png`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      const host = ((globalThis as { lifesim?: Record<string, unknown> }).lifesim ??= {});
      host.lastPhoto = { capturedAt: Date.now(), width: canvasEl!.width, height: canvasEl!.height, view: view, file };
      photoStatus = 'Saved PNG';
    }, 'image/png');
  }
  import { onDestroy, onMount, untrack } from 'svelte';
  import { isTree, type OutdoorObject } from '../../lib/world/open-world';
  import { pickIndividual2D, regularFigure, regularPalette, regularPose } from '../../lib/rig2d/regular-figure';
  import {
    BUILTIN_POSES,
    adjustHomeRestPosition,
    artStyleForCharacter,
    asWorn,
    cancelHomeLive,
    cancelKitchenLive,
    cancelLiveInteraction,
    cancelWorkLive,
    clearActiveTabletopGame,
    closetGarmentsOf,
    figureKeyOf,
    homeLiveOf,
    isAdultHooksAllowed,
    leaveTabletopSession,
    kitchenLiveOf,
    kitchenReachOf,
    liveInteractionOf,
    resolveCharacterStyle,
    roomsOfPlace,
    setCouchProp,
    stepBedLive,
    stepCafeBarLive,
    stepDeskLive,
    stepGroomingLive,
    stepKitchenPrep,
    stepKitchenStove,
    stepLaundryLive,
    stepTidyLive,
    stepWorkoutLive,
    stepWorkstationLive,
    takePlatedBite,
    treeId,
    wearClosetItem,
    weatherOver,
    type ArtStylePreset,
    type CouchPropKind,
  } from '@lifesim/bundled';
  import { ADULT_AGE, minuteOfDay } from '@lifesim/engine';
  import { currentArtStyle } from '../../lib/art-style.svelte';
  import {
    createMotionCadenceStepper,
    MOTION_CADENCE_OPTIONS,
    resolveEffectiveCadencePolicy,
    type CadenceOverride,
  } from '../../lib/presentation/motion-cadence';
  import { actPanelInsets } from '../../lib/world/act-panel';
  import { actProps } from '../../lib/world/act-props';
  import { compute2DStationHotspots, type StationHotspot2D } from '../../lib/world/live-station-raycast';
  import { atmosphereAudio } from '../../lib/world/atmosphere-audio';
  import { computeLiveFocusTarget } from '../../lib/world/live-focus-camera';
  import { actPlaceFor, playerAct } from '../../lib/world/player-act';
  import { jointsFromPose } from '../../lib/world/pose-joints';
  import { chibiRig, chibiPose, fitChibi, supportsChibi } from '../../lib/rig2d/chibi-rig';
  import { body2DOf, chibiShape, reshapeJoints } from '../../lib/rig2d/body-2d';
  import { evaluateRig2DFrame, type Rig2DActorFrame } from '../../lib/rig2d/rig2d-skeleton';
  import { beginModelSheetFrame, endModelSheetFrame } from '../../lib/rig2d/model-sheet-2d';
  import { paintRigActor } from '../../lib/rig2d/rig2d-puppet';
  import { illustrationForFlatStyle } from '../../lib/rig2d/illustration';
  import { resolveRenderStyleFromRender } from '../../lib/rig3d/render-styles';
  import { computeWalkMoveVector } from '../../lib/world/walk-input';
  import { CAMERA_HELP, CameraSense, CornerSense, saveCameraHelp, savedCameraHelp, type CameraHelp } from '../../lib/world/camera-sense';
  import { typingIn } from '../../lib/keys';
  import { session } from '../../lib/session.svelte';
  import { perfProfiler } from '../../lib/perf-profiler';
  import { perfPresets, shadowIntervalMs } from '../../lib/perf-presets';
  import { ui } from '../../lib/ui.svelte';
  import type { ActivityStation } from '../../lib/world/activity-stations';
  import { companyHere, shareWhereabouts } from '../../lib/world/company';
  import { stationBlocked, type Interactable } from '../../lib/world/interactables';
  import { PinchTracker } from '../../lib/world/pinch';
  import { WorldController } from '../../lib/world/world-controller';
  import ModHudOverlay from '../ModHudOverlay.svelte';
  import { applyWorldStyleFinish2D, finishNeedsPicture } from './world-backdrop-2d';
  import { hue, worldStyleOf } from '../../lib/world/world-style';
  import { paintCover } from './paint-cover-2d';
  import { breezeOver } from '../../lib/world/seasonal';
  import { buildProp, DEFAULT_PROP_COLORS, hexToRgb, turnParts, type PropPart } from '../../lib/world/prop-parts';
  import { glowOf, wallHeightOf, type PlacedProp, type StairProp } from '../../lib/world/scene-plan';
  import { mouthOf, otherStorey, progress } from '../../lib/world/stairs';
  import { cutBetween, nearEdge, paintOpenings, paintStair, paintStorey } from './paint-stairs-2d';
  import { StreetState } from '../../lib/world/street.svelte';
  import type { Ray } from '../../lib/world/room-arrange';
  import type { LooseThing } from '../../lib/world/street-things';
  import { HIP_HEIGHT, rideLook, type RideSpec } from '../../lib/world/vehicles';
  import { footprint, lookedInto, onDeckToWorld, reachOf, sideInTheWay, type Deck } from '../../lib/world/decks';
  import { trafficOf } from '../../lib/world/street-traffic';
  import { applyProjectedHandTargetsToRig2DFrame, worldChoreographySession } from '../../lib/rig3d/choreography';
  import { readyForWorldActivity, registerWorldChoreographyProbe, resolveWorldStage2DSideActors } from './world-choreography-bridge';
  import type { WorldPortal } from '../../lib/world/world-interfaces';
  import SpeechBubbles from './SpeechBubbles.svelte';
  import { lostLimbs2D } from './lost-limbs-2d';
  import type { Blob } from '../../lib/world/fight-fx';
  import { freshGait, gaitBody, stepGait, type Gait } from '../../lib/world/gait-body';
  import { reaching, type HandsAt } from '../../lib/world/hand-body';
  import { unsteady } from '../../lib/world/ragdoll';
  import { NORMALS, paintStain } from '../../lib/world/stain-shapes';
  import { fightFx2D, fightGear2D, paintRods } from './paint-fight-2d';
  import { hasTool, toolRods } from '../../lib/world/hand-tools';
  import type { JointWorldMap } from '../../lib/rig3d/rig3d-types';
  import { adriftBody, type V3 } from '../../lib/world/fight-body';
  import { bathSoakJoints, bedLieJoints, couchLieJoints, fallenJoints, fallsForward, lyingYawDeg } from '../../lib/world/fallen-pose';
  import WorldStreetHud from './WorldStreetHud.svelte';
  import { paintAnimal } from './paint-animal-2d';
  import { splitAtNeck, type AnimalShape } from '../../lib/world/animal-body';
  import { AFLOAT, isUnder } from '../../lib/world/in-water';
  import { backShows, swimBody } from '../../lib/world/swim-body';
  import { clipToWater, isCutOpen, paintSeaBed, paintWaterline, seaThings, waterlineOf, type WaterView } from './paint-water-2d';
  import { oars, rowingPull } from '../../lib/world/boat-parts';
  import { splitHouseCut } from '../../lib/world/house-parts';
  import { modularDoorSpecs } from '../../lib/world/modular-building';
  import { buildDoorLeafParts } from '../../lib/world/prop-parts';
  import { Illustrated2DRenderer } from '../../lib/world/illustrated-2d-renderer';
  import type { ActorBillboardEntry } from '../../lib/world/actor-billboard-2d';
  import { decomposeCutawayLayers, smoothCutawayAlpha } from './cutaway-sort';
  import { detailDistance } from '../../lib/world/street-scene';
  import { paintTilted } from './paint-tilt-2d';
  import { onFloor, orderFrom, paintPartsAt, paintRoomSpun, shadowAt, spinAbout, spun, spunBox, type Spin } from './paint-spin-2d';
  import {
    splayAt,
    inTheWay,
    paintDark,
    nightOver,
    paintNight,
    paintOutdoorObject,
    paintParts,
    paintProp,
    paintShade,
    GroundLayerCache2D,
    RoomShellCache,
    paintStreetGround,
    propScreenBox,
    raised,
    px as projX,
    py as projY,
    unproject,
    airOf,
    fromAfar,
    withoutBack,
    inHaze,
    type PaintLook,
    type Projection2D,
  } from './prop-paint-2d';
  import {
    adaptiveChibi2D,
    figureYawDeg,
    frameScale,
    framingAt,
    glide,
    nextEighth,
    capLead,
    fitCraft,
    gazeAt,
    LOOK_UP,
    frameCraft,
    stepBack,
    hazeAt,
    farthest,
    horizonDepth,
    skyOpens,
    sunkAt,
    settleHeading,
    splitHeading,
    swingLeft,
    VIEWS_2D,
    type View2D,
  } from './view-2d';
  import { turnBody, turnBounds, turnBox, turnChunk, turnPlan, turnPoint, unturnPoint, type QuarterTurn } from '../../lib/world/view-turn';
  import { getPrivacyMosaic, reducedMotionNow } from '../../lib/display';
  import { keepClear, keepDry, paintRain, paintRings, paintSnow, rainAround, snowAround } from '../../lib/world/rain';
  import { dispatchWorldStation } from './world-station-dispatch';
  import {
    hitTestWorldActor2D,
    projectWorldStageSnapshot,
    WorldPalettes,
    readSavedDressState,
    resolvePrivacyWearForHome,
    safeWorldDressState,
    setSavedDressState,
    type WorldActorHit2D,
    type WorldDressState,
    type WorldStageActor,
  } from './world-stage-state';

  // The drawn 2D world: one camera that tilts from the street to looking down on it, and turns by quarters. The views
  // are where it starts. Everything below `turnBody` and friends is in the turned view's own x and z.
  /** How much of the leaves is left to see of the tree somebody is up in. */
  const IN_LEAVES = 0.42;
  let {
    view,
    modalOpen = false,
    onInspectNpc,
  }: {
    view: View2D;
    modalOpen?: boolean;
    onInspectNpc?: (npcId: string) => void;
  } = $props();

  const art = $derived(currentArtStyle());
  const activeRenderStyle = $derived(resolveRenderStyleFromRender(art.render));
  /** Chibi in every view. Somebody's choice of body type comes first, as in 3D. */
  const chibiStyle = $derived(!!activeRenderStyle.bodyShape.chibiMode && !art.render.body);
  let cadenceOverride = $state<CadenceOverride>('auto');
  type Figure2DMode = 'auto' | 'regular' | 'chibi';
  const FIGURE_2D_STORAGE_KEY = 'lifesim.world.figure2d';
  let figure2dMode = $state<Figure2DMode>(
    (() => {
      try {
        const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(FIGURE_2D_STORAGE_KEY) : null;
        return saved === 'regular' || saved === 'chibi' || saved === 'auto' ? saved : 'auto';
      } catch {
        return 'auto';
      }
    })(),
  );
  function setFigure2dMode(next: Figure2DMode) {
    figure2dMode = next;
    try {
      localStorage.setItem(FIGURE_2D_STORAGE_KEY, next);
    } catch {
      // Ignore storage restrictions.
    }
    dirty = true;
    lastSig = '';
  }
  const effectiveMotionPolicy = $derived(resolveEffectiveCadencePolicy(activeRenderStyle.motion, cadenceOverride));
  const effectiveCadence = $derived(effectiveMotionPolicy.cadence);
  const motionStepper = createMotionCadenceStepper();

  const adultAllowed = $derived.by(() => {
    session.version;
    return isAdultHooksAllowed(session.game?.player.age ?? 0);
  });

  let canvasEl = $state<HTMLCanvasElement | null>(null);
  const activeWear = $derived.by<WorldDressState>(() => {
    session.version;
    return safeWorldDressState(readSavedDressState(session.game), session.game?.player.age, adultAllowed);
  });
  function changeWear(next: WorldDressState) {
    const safe = safeWorldDressState(next, session.game?.player.age, adultAllowed);
    session.mutate((game) => setSavedDressState(game, safe));
    worldCtrl?.setWearMode(safe);
    dirty = true;
    lastSig = '';
  }
  let activeRoomId = $state('');
  const placeName = $derived.by(() => {
    session.version;
    if (street.insideBuilding && street.insidePlaceName) return street.insidePlaceName;
    const g = session.game;
    const place = g?.world.places[g.player.location];
    return street.area || (street.outside && place && g?.world.districts[place.district]?.name) || place?.name || 'World';
  });
  let selectedNpcId = $state<string | null>(null);
  let statusNotice = $state<string | null>(null);
  let lastTarget = $state<{ x: number; z: number } | null>(null);
  let joystickActive = $state(false);
  let joystickVec = $state({ x: 0, y: 0 });
  let joyOrigin = { x: 0, y: 0 };

  const keysHeld = { forward: false, backward: false, left: false, right: false, sprint: false };
  let worldCtrl: WorldController | null = null;
  let boundGame: typeof session.game = null;
  let builtZoneId = '';
  let stations: readonly ActivityStation[] = [];
  const street = new StreetState();
  street.sight = rayAt;
  const nearestStation = $derived(street.station);
  interface BoxHit<T> {
    x: number;
    y: number;
    w: number;
    h: number;
    target: T;
  }
  let actorHits: WorldActorHit2D[] = [];
  const palettes = new WorldPalettes(asWorn);
  /** Whether trains, smoke and the like move in view. Listing them all takes a while, so not for every picture. */
  let movesSeen = { at: -1e9, any: false };
  function somethingMoves(nowMs: number, at: { x: number; z: number }, withinM: number): boolean {
    if (nowMs - movesSeen.at > 250)
      movesSeen = { at: nowMs, any: worldCtrl!.getStreetMovers().some((m) => Math.hypot(m.x - at.x, m.z - at.z) < withinM) };
    return movesSeen.any;
  }
  let stationHits: BoxHit<ActivityStation>[] = [];
  let portalHits: BoxHit<WorldPortal>[] = [];
  let thingHits: BoxHit<{ kind: string; id: string; x: number; z: number }>[] = [];
  const boxAt = <T,>(hits: BoxHit<T>[], px: number, py: number) =>
    [...hits].reverse().find((h) => px >= h.x - 5 && px <= h.x + h.w + 5 && py >= h.y - 5 && py <= h.y + h.h + 5)?.target ?? null;

  const preset = $derived(VIEWS_2D[view]);
  /** Where the camera is tilted to, and where it has got to. */
  let tilt = $state(untrack(() => VIEWS_2D[view].tilt));
  let tilted = untrack(() => tilt);
  let tiltSpeed = 0;
  let outdoors = $state(false);
  $effect(() => {
    tilt = preset.tilt;
    dirty = true;
  });
  function setTilt(next: number) {
    // Under a roof or inside an open-world cutaway there is no sky to look up at.
    const canLookUp = !!worldCtrl?.isOutside && !street.insideBuilding && !wasInCutaway;
    tilt = Math.max(canLookUp ? LOOK_UP : 0, Math.min(1, next));
    dirty = true;
  }

  /** The camera may look from anywhere: the nearest quarter turn, and what is left over. */
  let turn = $state<QuarterTurn>(0);
  let lean = $state(0);
  /** A turn under way: how far round it still has to go, and where the picture was when it began. */
  let swing: { by: number; since: number; from: { s: number; x: number; y: number } } | null = null;
  const SWING_MS = 520;
  /** How much of the sky shows, eased, so the horizon glides in and out. */
  let sky01 = 0;
  let skySeen = false;
  let wasInCutaway = false;
  let prevInsideBuilding = false;
  /** How far the picture is off the quarter turn right now. */
  const offSquare = () => lean + (swing ? swing.by * swingLeft(performance.now() - swing.since, SWING_MS) : 0);
  const heading = () => turn * (Math.PI / 2) + lean;
  const headingDeg = $derived(Math.round(((turn * 90 + (lean * 180) / Math.PI) % 360) + 360) % 360);
  /** Look from `next` radians round, the shorter way, going on from wherever the last turn has got to. */
  function lookFrom(next: number, glideThere = true) {
    const to = splitHeading(next);
    const off = turn * (Math.PI / 2) + offSquare() - (to.turn * (Math.PI / 2) + to.lean);
    const by = Math.atan2(Math.sin(off), Math.cos(off));
    if (Math.abs(by) < 1e-4) return;
    swing = glideThere && !reducedMotionNow() ? { by, since: performance.now(), from: { ...stood } } : null;
    if (camera && to.turn !== turn) {
      const at = unturnPoint(camera.x, camera.z, turn);
      camera = turnPoint(at.x, at.z, to.turn);
    }
    turn = to.turn;
    lean = to.lean;
    dirty = true;
  }
  const turnBy = (way: 1 | -1) => {
    takeOver();
    lookFrom(nextEighth(heading(), way));
  };

  /** How much the camera does by itself. */
  let help = $state<CameraHelp>(savedCameraHelp());
  function setHelp(next: CameraHelp) {
    help = next;
    saveCameraHelp(next);
    dirty = true;
  }
  const sense = new CameraSense();
  const corner = new CornerSense();
  /** When the player last turned the view themselves: it is left alone for a while after. */
  let turnedAt = -Infinity;
  /** The view swung round under a held key: that key keeps meaning the same way until let go. */
  let held: { keys: string; heading: number } | null = null;
  function takeOver() {
    turnedAt = performance.now();
    held = null;
  }
  const keysNow = () => `${keysHeld.forward}${keysHeld.backward}${keysHeld.left}${keysHeld.right}${joystickActive}`;
  /** Q or R held down: keeps turning until let go. */
  let turning: 1 | -1 | 0 = 0;
  /** How the view stood to the world in the last picture, while turning. */
  let spinNow: Spin | null = null;
  /** The scale, and where on screen the player's feet were drawn last. */
  let stood = { s: 100, x: 0, y: 0 };
  /** Which way each figure is drawn facing, so they turn round instead of flipping. */
  const facings = new Map<string, number>();
  /** How everyone on foot is walking, by who they are. */
  const gaits = new Map<string, { gait: Gait; x: number; z: number; yaw: number }>();
  const actorIllustrationCache = new Map<string, { ill: ReturnType<typeof illustrationForFlatStyle>; renderStyleId: string }>();
  function actorVisual2D(sourceActor: WorldStageActor, defaultIllustration: ReturnType<typeof illustrationForFlatStyle>) {
    const game = session.game;
    const resolved = game ? resolveCharacterStyle(game, sourceActor.id) : null;
    const actorArt: ArtStylePreset = game ? artStyleForCharacter(game, sourceActor.id, art) : art;
    let actorIllustration = defaultIllustration;
    let actorRenderStyleId = activeRenderStyle.id;
    if (actorArt !== art) {
      const ck = `${actorArt.id}|${actorArt.render.renderStyleId ?? ''}|${figureKeyOf(actorArt.render)}`;
      let cached = actorIllustrationCache.get(ck);
      if (!cached) {
        const rs = resolveRenderStyleFromRender(actorArt.render);
        cached = { ill: illustrationForFlatStyle('auto', actorArt.render), renderStyleId: rs.id };
        if (actorIllustrationCache.size >= 24) actorIllustrationCache.clear();
        actorIllustrationCache.set(ck, cached);
      }
      actorIllustration = cached.ill;
      actorRenderStyleId = cached.renderStyleId;
    }
    const picked =
      game && supportsChibi(sourceActor.palette)
        ? pickIndividual2D(sourceActor.palette.dressState, resolved?.chibi2D ?? null, resolved?.regular2D ?? null)
        : null;
    const rig = picked ? (picked.kind === 'chibi' ? chibiRig(picked.value) : regularFigure(picked.value, actorArt)) : null;
    const forceRegular = resolved?.figure === 'regular';
    return { rig, actorArt, actorIllustration, actorRenderStyleId, forceRegular };
  }
  function individualRig(sourceActor: WorldStageActor) {
    const game = session.game;
    if (!game || !supportsChibi(sourceActor.palette)) return null;
    const resolved = resolveCharacterStyle(game, sourceActor.id);
    const picked = pickIndividual2D(sourceActor.palette.dressState, resolved.chibi2D, resolved.regular2D);
    if (!picked) return null;
    return picked.kind === 'chibi' ? chibiRig(picked.value) : regularFigure(picked.value, artStyleForCharacter(game, sourceActor.id, art));
  }
  /** On two legs of their own, going about on the ground or standing there with nothing to do. */
  const onFoot = (a: WorldStageActor, loop: string, above: number) =>
    !a.held &&
    !a.fallen &&
    !a.adrift &&
    a.posture === 'stand' &&
    above < 0.02 &&
    (loop === 'walk' || loop === 'run' || loop === 'idle') &&
    (a.palette.lowerBody ?? 'humanoid') === 'humanoid';
  function walked(actor: WorldStageActor, dt: number, legs = 1) {
    // On something that moves, steps are taken over its boards and not over the sea.
    const deck = actor.rides?.at;
    const a = deck ? { id: actor.id, x: deck.x, z: deck.z, yawRad: deck.yaw } : actor;
    let g = gaits.get(a.id);
    if (!g) gaits.set(a.id, (g = { gait: freshGait(a.id.length), x: a.x, z: a.z, yaw: a.yawRad }));
    let [dx, dz] = [a.x - g.x, a.z - g.z];
    const turned = Math.atan2(Math.sin(a.yawRad - g.yaw), Math.cos(a.yawRad - g.yaw));
    // The view was turned, or they are suddenly somewhere else: that is not walking.
    if (Math.hypot(dx, dz) > 0.9) [dx, dz] = [0, 0];
    const [sin, cos] = [Math.sin(a.yawRad), Math.cos(a.yawRad)];
    // Shorter legs take more steps over the same ground, and the drawn stride is as much shorter.
    stepGait(g.gait, dt, (dx * sin + dz * cos) / legs, (dx * cos - dz * sin) / legs, Math.abs(turned) > 1.2 ? 0 : turned);
    Object.assign(g, { x: a.x, z: a.z, yaw: a.yawRad });
    const body = gaitBody(g.gait);
    const held = actor.hands ? reaching(body, asDrawn(actor, actor.hands)) : body;
    return actor.sway ? unsteady(held, actor.sway, actor.hands) : held;
  }
  /** What lies before an upright figure is drawn lower down, so that is where its hands go for what the pointer has hold of. */
  function asDrawn(actor: WorldStageActor, at: HandsAt): HandsAt {
    if (!actor.isPlayer || !worldCtrl?.getHands().byHand) return at;
    const ahead = Math.cos(actor.yawRad + (spinNow?.a ?? 0) + (turn * Math.PI) / 2) * (proj.kz / proj.ky);
    const to = (p: V3 | undefined) => p && { ...p, y: Math.min(1.6, Math.max(Math.min(p.y, 0.72), p.y - p.z * ahead)) };
    return { left: to(at.left), right: to(at.right) };
  }
  /** A big-headed figure's arms, against ordinary ones. */
  const SHORT_ARMS = 0.52;
  /** What they carry goes where their hands are drawn: figures stand upright in the picture, however steeply it is seen.
   *  True while it is still on its way there. */
  function intoHands(actor: WorldStageActor, joints: { lWrist?: { y: number }; rWrist?: { y: number } }, feet: number, ahead: number, arms: number) {
    const hands = worldCtrl?.getHands();
    if (!hands || !actor.isPlayer) return false;
    const { left, right } = actor.hands ?? {};
    const on = [left && joints.lWrist && [left.y, joints.lWrist.y], right && joints.rWrist && [right.y, joints.rWrist.y]].filter((p): p is number[] => !!p); // prettier-ignore
    const tall = (actor.physicalHeightM ?? 1.7) / 1.7;
    if (!on.length || !hands.busy || proj.ky < 0.15) {
      Object.assign(hands, { shownUp: 0, shownIn: 1 });
      return false;
    }
    const mean = (k: 0 | 1) => on.reduce((n, p) => n + p[k]!, 0) / on.length;
    hands.shownIn = arms;
    const far = (left?.z ?? right!.z) * arms * ahead * proj.s * proj.kz;
    const up = (feet - mean(1) + far) / (proj.s * proj.ky) - mean(0) * tall;
    const off = Math.max(-0.9, Math.min(1.2, up)) - hands.shownUp;
    hands.shownUp += off * 0.5;
    return Math.abs(off) > 0.01;
  }
  /** How far things in the way have made room, by id. */
  const cleared = new Map<string, number>();

  /** Looking around: how far the view was dragged from the player, in world metres. */
  let pan: { x: number; z: number } | null = null;
  let drag: { id: number; x: number; y: number; far: boolean; orbit: boolean } | null = null;
  /** The click that ends a drag isn't a step. */
  let dragged = false;
  function startDrag(e: PointerEvent) {
    dragged = false;
    // The left button drags the world along; the others, or Shift, walk the camera round it.
    const orbit = e.button !== 0 || e.shiftKey;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, far: false, orbit };
    if (orbit) canvasEl?.setPointerCapture(e.pointerId);
  }
  function endDrag() {
    if (drag?.orbit && drag.far) lookFrom(settleHeading(heading()));
    drag = null;
  }
  function moveDrag(e: PointerEvent): boolean {
    if (!drag || drag.id !== e.pointerId || fingers.pinched) return false;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.far && Math.hypot(dx, dy) < 8) return false;
    drag = { ...drag, x: e.clientX, y: e.clientY, far: true };
    dragged = true;
    if (drag.orbit) {
      takeOver();
      lookFrom(heading() + dx * 0.006, false);
      setTilt(tilt + dy / 280);
      return true;
    }
    const cap = (v: number) => Math.max(-14, Math.min(14, v));
    const flat = unspun(-dx / proj.s, -dy / (proj.s * proj.kz));
    const by = unturnPoint(flat.x, flat.z, turn);
    pan = { x: cap((pan?.x ?? 0) + by.x), z: cap((pan?.z ?? 0) + by.z) };
    dirty = true;
    return true;
  }
  /** A step as seen on screen, before the view was turned off the square. */
  function unspun(x: number, z: number): { x: number; z: number } {
    const a = offSquare();
    return { x: x * Math.cos(a) - z * Math.sin(a), z: z * Math.cos(a) + x * Math.sin(a) };
  }
  function resetCamera() {
    lookFrom(0);
    setTilt(preset.tilt);
    setZoom(1);
    pan = null;
  }
  const ZOOM_MIN = 0.3;
  const ZOOM_MAX = 2.6;
  const zoomKey = $derived(`lifesim.world.zoom.${view}`);
  let zoom = $state(1);
  $effect(() => {
    try {
      const saved = Number(localStorage.getItem(zoomKey));
      zoom = saved >= ZOOM_MIN && saved <= ZOOM_MAX ? saved : 1;
    } catch {
      zoom = 1;
    }
  });
  function setZoom(next: number) {
    zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, next));
    dirty = true;
    try {
      localStorage.setItem(zoomKey, zoom.toFixed(2));
    } catch {
      // Private browsing: the zoom lasts for this visit.
    }
  }
  // Two fingers zoom on touch screens, and turn the view as they turn.
  const fingers = new PinchTracker();
  function pinch(e: PointerEvent): boolean {
    const ratio = fingers.move(e);
    if (ratio === null) return false;
    setZoom(zoom * ratio);
    if (fingers.twist) {
      takeOver();
      lookFrom(heading() - fingers.twist, false);
    }
    return true;
  }

  let proj: Projection2D = { s: 100, ox: 0, oy: 0, kz: 1, ky: 0.55 };
  let camera: { x: number; z: number } | null = null;
  let pendingStationId: string | null = null;
  let pendingPortalId: string | null = null;
  let hoveredStationId = $state<string | null>(null);
  let hoveredLiveSpotId: string | null = null;
  let hoveredPortalId = $state<string | null>(null);
  let hoveredAny = $state(false);
  let rafId = 0;
  let clearNpcSprites: (() => void) | null = null;
  let clearBldgSprites: (() => void) | null = null;
  let unsubPerfPresets2D: (() => void) | null = null;
  let dirty = true;
  let lastSig = '';

  $effect(() => {
    void art.id;
    void figureKeyOf(art.render);
    void activeRenderStyle.id;
    void effectiveCadence;
    void activeWear;
    camera = null;
    dirty = true;
    lastSig = '';
  });

  const roomsInPlace = $derived.by(() => {
    session.version;
    if (street.outside) return street.insideBuilding ? street.insideRooms : [];
    const g = session.game;
    const place = g ? g.world.places[g.player.location] : undefined;
    return place ? roomsOfPlace(place) : [];
  });

  function tryStation(st: ActivityStation) {
    const blocked = session.game ? stationBlocked(session.game, st) : null;
    if (blocked) statusNotice = blocked;
    else useStation(st);
  }

  function useStation(st: ActivityStation) {
    dispatchWorldStation(worldCtrl, st, {
      onNotice: (msg) => {
        statusNotice = msg;
      },
    });
  }

  /** The same for the prompts, the E key and clicking. */
  function use(thing: Interactable) {
    if (street.use(thing)) dirty = true;
    else if (thing.blocked) statusNotice = thing.blocked;
    else if (thing.station) useStation(thing.station);
    else if (thing.target) inspect(thing.target);
  }

  function inspect(npcId: string) {
    selectedNpcId = npcId;
    void street.approachAndTalk(npcId);
    dirty = true;
  }

  $effect(() => {
    if (!street.notice) return;
    statusNotice = street.notice;
    street.notice = null;
  });

  function under(px: number, py: number, height: number) {
    const seen = unproject(proj, px, py + height * proj.s * proj.ky);
    const at = spun(spinNow && { ...spinNow, sin: -spinNow.sin }, seen.x, seen.z);
    return unturnPoint(at.x, at.z, turn);
  }

  /** The line of sight through a point on the picture, out of where it is at two heights. */
  function rayAt(e: { clientX: number; clientY: number }): Ray | null {
    if (!canvasEl) return null;
    const rect = canvasEl.getBoundingClientRect();
    const [px, py] = [e.clientX - rect.left, e.clientY - rect.top];
    const floor = worldCtrl?.getPlayer().y ?? 0;
    const [low, high] = [under(px, py, floor), under(px, py, floor + 4)];
    return { from: { x: high.x, y: floor + 4, z: high.z }, to: { x: low.x - high.x, y: -4, z: low.z - high.z } };
  }

  function handlePointerMove(e: PointerEvent) {
    if (street.arrange.dragging) {
      if (pinch(e)) return street.arrange.drop();
      const ray = rayAt(e);
      if (ray) street.arrange.move(ray);
      dirty = true;
      return;
    }
    if (street.hands.active) {
      if (pinch(e)) return void street.hands.drop();
      const ray = rayAt(e);
      if (ray && street.hands.move(ray, e.clientX, e.clientY)) dragged = true;
      dirty = true;
      return;
    }
    if (!canvasEl || pinch(e) || moveDrag(e)) return;
    const rect = canvasEl.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    if (street.build.active && street.build.cursor) {
      const p = under(px, py, street.build.cursor.worldY);
      street.build.setPointer(p.x, p.z);
      hoveredAny = true;
      dirty = true;
      return;
    }
    const overLiveSpot = (() => {
      const liveCur = session.game ? liveInteractionOf(session.game.world, session.game.player.id) : null;
      const pHit = actorHits.find((h) => h.kind === 'player');
      if (!liveCur || !pHit) return null;
      const spots = compute2DStationHotspots(session.game, liveCur, { x: pHit.x, y: pHit.y });
      return spots.find((s) => px >= s.x && px <= s.x + s.w && py >= s.y && py <= s.y + s.h) ?? null;
    })();
    if (hoveredLiveSpotId !== (overLiveSpot?.id ?? null)) dirty = true;
    hoveredLiveSpotId = overLiveSpot?.id ?? null;
    const overNpc = !!overLiveSpot || hitTestWorldActor2D(px, py, actorHits)?.kind === 'npc';
    const st = overNpc ? null : boxAt(stationHits, px, py);
    const portal = overNpc || st ? null : boxAt(portalHits, px, py);
    const thing = overNpc || st || portal ? null : boxAt(thingHits, px, py);
    if (hoveredStationId !== (st?.id ?? null) || hoveredPortalId !== (portal?.id ?? null)) dirty = true;
    hoveredStationId = st?.id ?? null;
    hoveredPortalId = portal?.id ?? null;
    hoveredAny = overNpc || !!st || !!portal || !!thing;
  }

  function walkTo(x: number, z: number) {
    lastTarget = { x, z };
    pan = null;
    worldCtrl?.setWalkTarget(x, z);
    dirty = true;
  }

  function handleCanvasClick(e: MouseEvent) {
    if (!canvasEl || !worldCtrl || fingers.pinched || dragged || worldCtrl.getDrone()) return;
    const rect = canvasEl.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    if (street.arrange.active) {
      dirty = true;
      return street.arrange.miss();
    }
    if (street.build.active && street.build.cursor) {
      const p = under(px, py, street.build.cursor.worldY);
      street.build.setPointer(p.x, p.z);
      street.build.act();
      dirty = true;
      return;
    }
    const liveCurClick = session.game ? liveInteractionOf(session.game.world, session.game.player.id) : null;
    const playerHit = actorHits.find((h) => h.kind === 'player');
    if (liveCurClick && playerHit && session.game) {
      const spots = compute2DStationHotspots(session.game, liveCurClick, { x: playerHit.x, y: playerHit.y });
      const spot = spots.find((s) => px >= s.x && px <= s.x + s.w && py >= s.y && py <= s.y + s.h);
      if (spot) {
        if (spot.payload.kind === 'kitchen-chop') session.mutate((g) => stepKitchenPrep(g, g.player.id, 'chop'));
        else if (spot.payload.kind === 'kitchen-stir') session.mutate((g) => stepKitchenStove(g, g.player.id, 'stir'));
        else if (spot.payload.kind === 'kitchen-bite') session.mutate((g) => takePlatedBite(g, g.player.id));
        else if (spot.payload.kind === 'home-bed-step') session.mutate((g) => stepBedLive(g, g.player.id));
        else if (spot.payload.kind === 'home-groom-step') session.mutate((g) => stepGroomingLive(g, g.player.id));
        else if (spot.payload.kind === 'home-wardrobe-pick')
          session.mutate((g) => {
            const entry = closetGarmentsOf(g, g.player.id)[spot.payload.index ?? 0];
            if (entry) wearClosetItem(g, g.player.id, entry.id, entry.slot);
          });
        else if (spot.payload.kind === 'home-laundry-step') session.mutate((g) => stepLaundryLive(g, g.player.id));
        else if (spot.payload.kind === 'home-tidy-sweep') session.mutate((g) => stepTidyLive(g, g.player.id));
        else if (spot.payload.kind === 'home-couch-prop') {
          const props: readonly CouchPropKind[] = ['tv', 'mug', 'book', 'phone'];
          session.mutate((g) => setCouchProp(g, g.player.id, props[spot.payload.index ?? 0] ?? 'tv'));
        } else if (spot.payload.kind === 'work-craft-step') session.mutate((g) => stepWorkstationLive(g, g.player.id));
        else if (spot.payload.kind === 'work-cafe-step') session.mutate((g) => stepCafeBarLive(g, g.player.id));
        else if (spot.payload.kind === 'work-desk-step') session.mutate((g) => stepDeskLive(g, g.player.id));
        else if (spot.payload.kind === 'work-train-step') session.mutate((g) => stepWorkoutLive(g, g.player.id));
        atmosphereAudio.playFoley(
          spot.payload.kind === 'card-peek'
            ? 'card-riffle'
            : spot.payload.kind === 'home-tidy-sweep'
              ? 'broom-sweep'
              : spot.payload.kind === 'home-groom-step'
                ? 'splash'
                : spot.payload.kind === 'work-craft-step'
                  ? 'anvil-strike'
                  : spot.payload.kind === 'work-cafe-step'
                    ? 'espresso-steam'
                    : spot.payload.kind === 'work-desk-step'
                      ? 'key-clack'
                      : spot.payload.kind === 'work-train-step'
                        ? 'gym-rep'
                        : 'chop',
        );
        window.dispatchEvent(new CustomEvent('lifesim:live-hotspot', { detail: spot.payload.kind }));
        dirty = true;
        return;
      }
    }
    const player = worldCtrl.getPlayer();
    pendingStationId = null;
    pendingPortalId = null;
    street.forget();

    const hit = hitTestWorldActor2D(px, py, actorHits);
    if (hit && hit.kind === 'npc') {
      const npc = worldCtrl.getNpcsInRoom().find((n) => n.id === hit.id);
      if (npc) worldCtrl.setWalkTarget(npc.x, npc.z);
      inspect(hit.id);
      return;
    }
    const st = boxAt(stationHits, px, py);
    if (st) {
      if (Math.hypot(player.x - st.x, player.z - st.z) <= st.radiusM + 0.3) tryStation(st);
      else {
        pendingStationId = st.id;
        walkTo(st.x, st.z);
      }
      return;
    }
    const portal = boxAt(portalHits, px, py);
    if (portal) {
      if (portal.kind === 'stairs' || Math.hypot(player.x - portal.x, player.z - portal.z) <= portal.radiusM + 0.5) usePortal(portal);
      else {
        pendingPortalId = portal.id;
        walkTo(portal.x, portal.z);
      }
      return;
    }
    const thing = boxAt(thingHits, px, py);
    if (thing) {
      const id = `${thing.kind}:${thing.id}`;
      const near = street.reach.find((i) => i.id === id);
      if (near) use(near);
      else {
        street.whenReached(id, use);
        walkTo(thing.x, thing.z);
      }
      return;
    }
    // On a slope: the height at which the line of sight meets the ground.
    let [lo, hi] = [-1, worldCtrl.isOutside ? 40 : -1];
    for (let i = 0; i < 14 && hi > lo; i++) {
      const mid = (lo + hi) / 2;
      const p = under(px, py, mid);
      if (worldCtrl.groundAt(p.x, p.z) > mid) lo = mid;
      else hi = mid;
    }
    const m = under(px, py, worldCtrl.isOutside ? (lo + hi) / 2 : 0);
    const { bounds } = worldCtrl.getZone();
    walkTo(Math.max(bounds.minX, Math.min(bounds.maxX, m.x)), Math.max(bounds.minZ, Math.min(bounds.maxZ, m.z)));
  }

  function usePortal(portal: WorldPortal) {
    if (portal.kind === 'travel') void street.enter(portal.targetPlaceId);
    else street.usePortal(portal);
    dirty = true;
  }

  /** How far the picture has risen after someone flying. */
  let cameraUp = 0;
  /** How high they are flying, eased. */
  let airborne = 0;

  function clearHeldKeys() {
    keysHeld.forward = false;
    keysHeld.backward = false;
    keysHeld.left = false;
    keysHeld.right = false;
    keysHeld.sprint = false;
    street.airKeys.letGo();
    street.letGo();
    if (turning) stopTurning();
    joystickActive = false;
    joystickVec = { x: 0, y: 0 };
  }

  $effect(() => {
    if (!modalOpen && !talkingWith) return;
    clearHeldKeys();
    // Menus offer what can be done from this spot.
    street.record();
  });

  $effect(() => {
    if (!statusNotice) return;
    const t = setTimeout(() => {
      statusNotice = null;
    }, 4000);
    return () => clearTimeout(t);
  });

  let bubbles = $state<ReturnType<typeof SpeechBubbles> | null>(null);
  let heads = new Map<string, { x: number; y: number }>();
  let lastSeatSlideMs = 0;
  const talkingWith = $derived.by(() => {
    session.version;
    return talkPartnerOf(session.game);
  });

  function onKeyDown(e: KeyboardEvent) {
    if (
      modalOpen ||
      talkingWith ||
      e.defaultPrevented ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      typingIn(e.target) ||
      document.querySelector('dialog:modal')
    )
      return;
    if (street.fight.press(e) || street.press(e)) return;
    const k = e.key.toLowerCase();
    if (e.key === 'Escape' && photoMode) {
      e.preventDefault();
      photoMode = false;
      ui.photoMode = false;
      photoStatus = null;
      return;
    }
    if (k === 'p' && !e.repeat) {
      e.preventDefault();
      togglePhotoMode();
      return;
    }
    const isMove = k === 'w' || k === 's' || k === 'a' || k === 'd' || e.key.startsWith('Arrow');
    const live = session.game ? liveInteractionOf(session.game.world, session.game.player.id) : null;
    const homeNow2d = session.game ? homeLiveOf(session.game.world, session.game.player.id) : null;
    if (e.key === 'Escape' && homeNow2d && (homeNow2d.domain === 'bed' || homeNow2d.domain === 'couch')) {
      e.preventDefault();
      session.mutate((g) => {
        cancelHomeLive(g, g.player.id);
        cancelLiveInteraction(g, g.player.id);
      });
      return;
    }
    if (isMove && homeNow2d?.domain === 'couch' && (k === 'a' || k === 'd' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const sk = homeNow2d.seatKind ?? 'sofa';
      if (sk === 'sofa' || sk === 'bench') {
        e.preventDefault();
        const now = performance.now();
        if (!e.repeat && now - lastSeatSlideMs > 160) {
          lastSeatSlideMs = now;
          const delta = k === 'a' || e.key === 'ArrowLeft' ? -1 : 1;
          const nextSlot = ((((homeNow2d.seatSlot ?? 0) + delta) % 3) + 3) % 3;
          session.mutate((g) => {
            adjustHomeRestPosition(g, g.player.id, { seatSlot: nextSlot });
          });
        }
        return;
      }
    }
    if (isMove && live) {
      session.mutate((g) => {
        cancelHomeLive(g, g.player.id);
        cancelWorkLive(g, g.player.id);
        cancelKitchenLive(g, g.player.id);
        if (live.stationKind === 'tabletop-game') clearActiveTabletopGame(g);
        leaveTabletopSession(g, g.player.id);
      });
    }
    if (k === 'w' || e.key === 'ArrowUp') keysHeld.forward = true;
    else if (k === 's' || e.key === 'ArrowDown') keysHeld.backward = true;
    else if (k === 'a' || e.key === 'ArrowLeft') keysHeld.left = true;
    else if (k === 'd' || e.key === 'ArrowRight') keysHeld.right = true;
    else if (e.key === 'Shift') keysHeld.sprint = true;
    else if (street.airKeys.press(e, street.flying)) return;
    else if (street.keyed(k)) {
      e.preventDefault();
      use(street.keyed(k)!);
    } else if ((k === 'q' || k === 'r') && !e.ctrlKey && !e.metaKey) {
      const way = k === 'q' ? -1 : 1;
      if (e.repeat) turning = reducedMotionNow() ? 0 : way;
      else turnBy(way);
    } else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault();
      setTilt(tilt + (e.key === 'PageUp' ? 0.25 : -0.25));
    } else if (e.key === '0') resetCamera();
    else if (e.key === '+' || e.key === '=') setZoom(zoom * 1.15);
    else if (e.key === '-') setZoom(zoom / 1.15);
  }

  function onKeyUp(e: KeyboardEvent) {
    street.airKeys.release(e);
    street.fight.release(e);
    street.release(e);
    const k = e.key.toLowerCase();
    if (k === 'w' || e.key === 'ArrowUp') keysHeld.forward = false;
    else if (k === 's' || e.key === 'ArrowDown') keysHeld.backward = false;
    else if (k === 'a' || e.key === 'ArrowLeft') keysHeld.left = false;
    else if (k === 'd' || e.key === 'ArrowRight') keysHeld.right = false;
    else if (e.key === 'Shift') keysHeld.sprint = false;
    else if ((k === 'q' || k === 'r') && turning) stopTurning();
  }
  function stopTurning() {
    turning = 0;
    lookFrom(settleHeading(heading()));
  }

  function onJoyPointerDown(e: PointerEvent) {
    joystickActive = true;
    joyOrigin = { x: e.clientX, y: e.clientY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onJoyPointerMove(e: PointerEvent) {
    if (!joystickActive) return;
    const maxR = 32;
    const dx = e.clientX - joyOrigin.x;
    const dy = e.clientY - joyOrigin.y;
    const mag = Math.hypot(dx, dy);
    const scale = mag > maxR ? maxR / mag : 1;
    joystickVec = { x: (dx * scale) / maxR, y: (dy * scale) / maxR };
  }
  function onJoyPointerUp() {
    joystickActive = false;
    joystickVec = { x: 0, y: 0 };
  }

  function drawActorLabel(ctx: CanvasRenderingContext2D, actor: WorldStageActor, px: number, y: number, selected: boolean) {
    const raw = (actor.shortName || '').trim();
    const lbl =
      raw.length <= 32
        ? raw
        : raw
            .slice(0, 32)
            .replace(/\s+\S*$/, '')
            .trim() || raw.slice(0, 31) + '…';
    ctx.save();
    ctx.font = '700 10.5px system-ui, -apple-system, sans-serif';
    const tw = Math.max(32, ctx.measureText(lbl).width + 14);
    ctx.fillStyle = actor.isPlayer ? 'rgba(245, 158, 11, 0.94)' : selected ? 'rgba(251, 191, 36, 0.96)' : 'rgba(20, 22, 29, 0.88)';
    ctx.beginPath();
    ctx.roundRect?.(px - tw / 2, y - 9, tw, 17, 8);
    ctx.fill();
    ctx.fillStyle = actor.isPlayer || selected ? '#14161d' : '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lbl, px, y);
    ctx.restore();
  }

  interface Layer {
    /** Order when looked at square on. */
    z: number;
    /** The space it fills, in the view's own metres, to work out what is in front from any angle. */
    solid: { x: number; y: number; z: number; w: number; h: number; d: number };
    draw: () => void;
  }
  const solid = (b: { x: number; z: number; w: number; d: number }, y: number, h: number): Pick<Layer, 'solid'> => ({
    solid: { x: b.x, y, z: b.z, w: b.w, h, d: b.d },
  });
  let rideBuilt: { key: string; parts: PropPart[] } | null = null;
  const rideParts = (spec: RideSpec) => {
    const key = spec.mode;
    return rideBuilt?.key === key ? rideBuilt.parts : (rideBuilt = { key, parts: rideLook(spec) }).parts;
  };

  let shell = new RoomShellCache();
  /** The same for the storey the stairs lead to. */
  let shellBeyond = new RoomShellCache();
  const groundCache = new GroundLayerCache2D();
  let usingWebGL = $state(false);
  let glRenderer: Illustrated2DRenderer | null = null;
  /** Where the picture from the graphics card is shown. */
  let picture = $state<HTMLDivElement | null>(null);
  let pictureShown = false;
  function showPicture(show: boolean): void {
    if (show === pictureShown || !picture) return;
    pictureShown = show;
    picture.style.visibility = show ? 'visible' : 'hidden';
  }
  let choreoActiveLabel = $state<string | null>(null);
  let unsubChoreo: (() => void) | null = null;
  let unregChoreoProbe: (() => void) | null = null;

  onMount(() => {
    if (!canvasEl || !session.game) return;
    boundGame = session.game;
    worldCtrl = new WorldController(session.game, activeWear);
    forgetUnplaced = tellUnplaced(() => worldCtrl?.getUnplaced() ?? []);
    glRenderer = new Illustrated2DRenderer();
    usingWebGL = glRenderer.available;
    if (usingWebGL) picture?.append(glRenderer.canvas);
    choreoActiveLabel = worldChoreographySession.active ? (worldChoreographySession.graph?.label ?? 'Activity') : null;
    unsubChoreo = worldChoreographySession.subscribe(() => {
      choreoActiveLabel = worldChoreographySession.active ? (worldChoreographySession.graph?.label ?? 'Activity') : null;
      dirty = true;
      lastSig = '';
    });
    unregChoreoProbe = registerWorldChoreographyProbe(
      () => session.game,
      () => worldCtrl,
    );

    let lastMs = performance.now();
    let elapsed = 0;
    let animElapsed = 0;
    let lastDrawMs = 0;
    let lastCostMs = 0;
    let lastTrafficDrawMs = 0;
    const cutCache = new WeakMap<
      OutdoorObject,
      {
        key: string;
        cut: ReturnType<typeof splitHouseCut>;
        decompKey?: string;
        decomp?: ReturnType<typeof decomposeCutawayLayers>;
        doorSpecs?: ReturnType<typeof modularDoorSpecs>;
      }
    >();
    const nearPartsCache = new WeakMap<OutdoorObject, { turn: number; furn: readonly PropPart[] | null; parts: PropPart[] }>();
    const doorLeafCache = new Map<string, PropPart[]>();
    const getDoorLeafParts = (w: number, h: number, era: Parameters<typeof buildDoorLeafParts>[2], accent: string, trim: string): PropPart[] => {
      const k = `${w.toFixed(2)}|${h.toFixed(2)}|${era}|${accent}|${trim}`;
      let list = doorLeafCache.get(k);
      if (!list) {
        if (doorLeafCache.size >= 128) doorLeafCache.clear();
        list = buildDoorLeafParts(w, h, era, accent, trim);
        doorLeafCache.set(k, list);
      }
      return list;
    };
    const npcSpriteCache = new Map<string, { canvas: HTMLCanvasElement; w: number; h: number; ox: number; oy: number }>();
    let lastSpriteStyleKey = '';
    clearNpcSprites = () => npcSpriteCache.clear();
    const BLDG_CACHE_MAX_ENTRIES = 64;
    const BLDG_CACHE_MAX_PIXELS = 24_000_000;
    let bldgCachePixels = 0;
    const bldgSpriteCache = new Map<string, { canvas: HTMLCanvasElement; dx: number; dy: number; pxCount: number }>();
    let lastBldgCacheEnvKey = '';
    let lastScalePx = 28;
    clearBldgSprites = () => {
      bldgSpriteCache.clear();
      bldgCachePixels = 0;
    };
    unsubPerfPresets2D = perfPresets.subscribe(() => {
      clearNpcSprites?.();
      clearBldgSprites?.();
      dirty = true;
      lastSig = '';
    });
    let cameraMoving = false;
    /** Something is still turning round or fading. */
    let settling = false;
    /** 0 to 1: how far the view has moved in on something hands-on. */
    let closeUp = 0;
    let toldAboutTurning = false;
    let wasAt = { x: 0, z: 0 };
    let climbs = 0;

    const loop = (nowMs: number) => {
      rafId = requestAnimationFrame(loop);
      if (document.hidden || (modalOpen && !ui.stageInWorld) || !canvasEl || !session.game) {
        lastMs = nowMs;
        return;
      }
      const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      const frameDtMs = nowMs - lastMs;
      lastMs = nowMs;
      elapsed += rawDt;
      perfProfiler.beginFrame('2d');
      const cardReady = glRenderer?.ready(nowMs) ?? true;

      if (session.game !== boundGame) {
        boundGame = session.game;
        worldCtrl = new WorldController(session.game, activeWear);
        builtZoneId = '';
        dirty = true;
      }
      if (!worldCtrl) return;
      worldCtrl.setWearMode(activeWear);
      worldCtrl.syncFromGame(false, session.version);
      const zone = worldCtrl.getZone();
      if (zone.zoneId !== builtZoneId && worldCtrl.climbed.count !== climbs) {
        // Up or down the stairs: the same step seen the same way, with the other room round it.
        const by = turnPoint(worldCtrl.climbed.shift.x, worldCtrl.climbed.shift.z, turn);
        if (camera) camera = { x: camera.x - by.x, z: camera.z - by.z };
        [shell, shellBeyond] = [shellBeyond, shell];
        builtZoneId = zone.zoneId;
        activeRoomId = zone.room.id;
        lastTarget = null;
        cleared.clear();
        dirty = true;
      }
      climbs = worldCtrl.climbed.count;
      if (zone.zoneId !== builtZoneId) {
        builtZoneId = zone.zoneId;
        activeRoomId = zone.room.id;
        lastTarget = null;
        camera = null;
        pan = null;
        outdoors = zone.kind === 'exterior';
        if (!outdoors) [tilt, tilted] = [Math.max(0, tilt), Math.max(0, tilted)];
        // Rooms are laid out to be seen from the front.
        if (zone.kind !== 'exterior') [turn, lean] = [0, 0];
        swing = null;
        facings.clear();
        cleared.clear();
        dirty = true;
      }

      stations = zone.stations;
      const homeNow2d = session.game ? homeLiveOf(session.game.world, session.game.player.id) : null;
      const liveForAct2d = session.game ? liveInteractionOf(session.game.world, session.game.player.id) : null;
      const kitchenForAct2d = session.game ? kitchenLiveOf(session.game.world, session.game.player.id) : null;
      const isRestAdjust2d = Boolean(
        homeNow2d &&
        (homeNow2d.domain === 'bed' ||
          homeNow2d.domain === 'couch' ||
          (homeNow2d.domain === 'grooming' &&
            (homeNow2d.groomingActivity === 'shower' || homeNow2d.groomingActivity === 'bath' || homeNow2d.groomingActivity === 'toilet'))),
      );
      const eatTarget2d =
        kitchenForAct2d?.stage === 'eat' && liveForAct2d && (liveForAct2d.x !== 0 || liveForAct2d.z !== 0)
          ? { target: { x: liveForAct2d.x, z: liveForAct2d.z } }
          : undefined;
      const isSinkAnchor2d =
        homeNow2d?.domain === 'grooming' &&
        (homeNow2d.groomingActivity === 'sink' || homeNow2d.groomingActivity === 'mirror') &&
        homeNow2d.targetX !== undefined &&
        homeNow2d.targetZ !== undefined;
      worldCtrl.setAct(
        playerAct.now ? actPlaceFor(playerAct.now.prop) : null,
        isRestAdjust2d && homeNow2d
          ? {
              ...(homeNow2d.targetX !== undefined && homeNow2d.targetZ !== undefined
                ? { target: { x: homeNow2d.targetX, z: homeNow2d.targetZ } }
                : {}),
              slotIndex: homeNow2d.seatSlot ?? 0,
              nudge: { x: homeNow2d.nudgeX ?? 0, z: homeNow2d.nudgeZ ?? 0, yawRad: ((homeNow2d.yawOffsetDeg ?? 0) * Math.PI) / 180 },
            }
          : isSinkAnchor2d && homeNow2d
            ? { target: { x: homeNow2d.targetX!, z: homeNow2d.targetZ! } }
            : eatTarget2d,
      );
      worldCtrl.setTalk(talkingWith);

      if (held && held.keys !== keysNow()) held = null;
      const looking = held ? -held.heading : (-turn * Math.PI) / 2 - offSquare();
      street.arrange.heading = looking;
      const walk = computeWalkMoveVector(keysHeld, joystickVec, looking);
      if (turning && !swing) {
        takeOver();
        lookFrom(heading() + turning * rawDt * 1.9, false);
      }
      const rides = worldCtrl.getRide();
      // Following a ride from above, up is always ahead: so the keys drive instead of pointing.
      const steers = worldCtrl.getHelm();
      const chase = !!steers && help === 'follow' && tilted >= 0.3;
      const tStep0 = perfProfiler.begin('sim.step');
      const stepRes = worldCtrl.stepSince(frameDtMs / 1000, {
        moveX: walk.moveX,
        moveZ: walk.moveZ,
        sprint: walk.sprint,
        ahead: (keysHeld.forward ? 1 : 0) - (keysHeld.backward ? 1 : 0) - joystickVec.y,
        ...street.airKeys.read(),
        ...(chase
          ? {
              throttle: (keysHeld.forward ? 1 : 0) - (keysHeld.backward ? 1 : 0) - joystickVec.y,
              steer: (keysHeld.right ? 1 : 0) - (keysHeld.left ? 1 : 0) + joystickVec.x,
            }
          : {}),
      });
      perfProfiler.end('sim.step', tStep0);
      if (chase && !swing && !drag && nowMs - turnedAt > 1500) {
        const off = Math.PI - steers.state.yawRad - heading();
        const by = Math.atan2(Math.sin(off), Math.cos(off));
        if (Math.abs(by) > 0.004) lookFrom(heading() + by * (1 - Math.exp(-rawDt * 2.6)), false);
      }
      if (stepRes.portalTriggered) usePortal(stepRes.portalTriggered);
      const tStreet0 = perfProfiler.begin('sim.street');
      street.update(worldCtrl);
      perfProfiler.end('sim.street', tStreet0);
      shareWhereabouts(worldCtrl);
      const others = [...worldCtrl.getNpcsInRoom(), ...companyHere(worldCtrl)].map((o) => turnBody(o, turn));
      const player = worldCtrl.getPlayer();
      if (lastTarget && Math.hypot(player.x - lastTarget.x, player.z - lastTarget.z) < 0.25) {
        lastTarget = null;
      }
      if (pendingStationId) {
        const st = stations.find((s) => s.id === pendingStationId);
        if (!st) pendingStationId = null;
        else if (Math.hypot(player.x - st.x, player.z - st.z) <= st.radiusM + 0.25) {
          pendingStationId = null;
          tryStation(st);
        }
      }
      if (pendingPortalId && !stepRes.portalTriggered) {
        const p = zone.portals.find((q) => q.id === pendingPortalId);
        if (!p) pendingPortalId = null;
        else if (Math.hypot(player.x - p.x, player.z - p.z) <= p.radiusM + 0.3) {
          pendingPortalId = null;
          usePortal(p);
        }
      }

      const perch = worldCtrl.getActPerch();
      const act = perch ? playerAct.now : null;
      const rival = act ? null : worldCtrl.getRival();
      const partner = act ? null : (worldCtrl.getTalkPartner() ?? rival);
      if (worldCtrl.duel) dirty = true;
      // Locked up, the picture moves up from under what is along the bottom.
      const shut = !!street.held?.shut && !act && !partner && !street.tense;
      const near = act || partner || street.tense || shut ? 1 : 0;
      closeUp += (near - closeUp) * (1 - Math.exp(-rawDt * 5));
      if (Math.abs(closeUp - near) > 0.004) dirty = true;
      else closeUp = near;
      const inIndoorCut = street.insideBuilding || wasInCutaway;
      if (street.insideBuilding && !prevInsideBuilding) lookFrom(0, false);
      prevInsideBuilding = street.insideBuilding;
      if (inIndoorCut && (tilt < 0 || tilted < 0)) {
        tilt = Math.max(0, tilt);
        tilted = Math.max(0, tilted);
        tiltSpeed = 0;
        dirty = true;
      }
      if (Math.abs(tilted - tilt) > 0.002 || Math.abs(tiltSpeed) > 0.02) {
        const next = reducedMotionNow() ? { at: tilt, speed: 0 } : glide(tilted, tilt, tiltSpeed, rawDt);
        tilted = next.at;
        tiltSpeed = next.speed;
        dirty = true;
      } else [tilted, tiltSpeed] = [tilt, 0];
      if (swing && nowMs - swing.since >= SWING_MS) swing = null;
      if (swing || settling) dirty = true;
      if (stepRes.moved || partner || act) pan = null;
      // Seen side-on, a street that runs into the picture is better turned round.
      const at = worldCtrl.getFocus() ?? player;
      if (zone.kind === 'exterior' && !worldCtrl.weightless && tilted < 0.3 && stepRes.moved && !swing && !partner && !act) {
        const flat = turnPoint(at.x - wasAt.x, at.z - wasAt.z, turn);
        const step = spun(spinAbout(offSquare(), 0, 0), flat.x, flat.z);
        const way = Math.hypot(step.x, step.z) < 3 ? corner.step(step.x, step.z, rides ? 7 : 5) : 0;
        if (way && help === 'steady') {
          if (!toldAboutTurning)
            statusNotice = ui.narrow ? 'Turn the view with ⟲ ⟳ to follow this street.' : 'Q and R turn the view, to follow this street.';
          toldAboutTurning = true;
        } else if (way && !turning && nowMs - turnedAt > 4000) {
          held = { keys: keysNow(), heading: held?.heading ?? heading() };
          lookFrom(heading() + (way * Math.PI) / 2);
        }
      }
      // Out in space, with the ship behind them and not in front.
      const clear = help !== 'steady' && tilted < 0.8 && !swing && !turning && nowMs - turnedAt > 4000 ? worldCtrl.getClearView() : null;
      if (clear !== null && Math.cos(heading() - clear) < 0.5) {
        held = { keys: keysNow(), heading: held?.heading ?? heading() };
        lookFrom(clear);
      }
      // Two people fighting are seen side by side, not one behind the other.
      // From above too, once there is a field between them: the controls leave more width than height.
      const afield = !!worldCtrl.duel?.far && !!rival && Math.hypot(rival.x - player.x, rival.z - player.z) > 6;
      if (rival && (tilted < 0.8 || afield) && zone.kind === 'exterior' && help !== 'steady' && !swing && !turning && nowMs - turnedAt > 2500) {
        const flat = turnPoint(rival.x - player.x, rival.z - player.z, turn);
        const between = spun(spinAbout(offSquare(), 0, 0), flat.x, flat.z);
        if (Math.abs(between.z) > Math.abs(between.x) * 1.4) lookFrom(heading() + (between.z > 0 ? 1 : -1) * (Math.PI / 2));
      }
      // What they are steering from afar, if anything, is what the picture is about.
      const hub = { ...player, ...worldCtrl.getFocus() };
      const senseMoves = sense.step(
        {
          x: hub.x,
          z: hub.z,
          rideM: rides ? rides.spec.d : 0,
          up: hub.y - worldCtrl.groundAt(hub.x, hub.z),
          room: zone.kind === 'exterior' ? null : { w: zone.bounds.maxX - zone.bounds.minX, d: zone.bounds.maxZ - zone.bounds.minZ },
          people: worldCtrl.getNpcsInRoom(),
        },
        rawDt,
        partner || act ? 'steady' : help,
      );
      const viewW = Math.max(240, canvasEl.clientWidth);
      const viewH = Math.max(220, canvasEl.clientHeight);
      const trafficSpanM = Math.max(24, Math.hypot(viewW / Math.max(8, lastScalePx), viewH / Math.max(8, lastScalePx * 0.5)) * 0.65 + 10);
      if (
        senseMoves ||
        (zone.kind === 'exterior' &&
          !reducedMotionNow() &&
          nowMs - lastTrafficDrawMs >= 33 &&
          (trafficOf(session.game!.world).cars.some((c) => c.speed > 0 && Math.hypot(c.x - player.x, c.z - player.z) < trafficSpanM) ||
            somethingMoves(nowMs, player, trafficSpanM)))
      ) {
        lastTrafficDrawMs = nowMs;
        dirty = true;
      }
      wasAt = { x: hub.x, z: hub.z };
      // The player and their surroundings, as the view sees them.
      const me = turnBody(hub, turn);
      const other = partner && turnBody(partner, turn);
      const b = turnBounds(zone.bounds, turn);
      const left = swing ? swingLeft(nowMs - swing.since, SWING_MS) : 0;
      const off = lean + (swing ? swing.by * left : 0);
      const spin = Math.abs(off) > 1e-4 ? spinAbout(off, me.x, me.z) : null;
      spinNow = spin;
      /** The room as it lies on screen. */
      const lies = spunBox(spin, { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2, w: b.maxX - b.minX, d: b.maxZ - b.minZ });
      const seen = turn === 0 ? zone : { ...zone, bounds: b, space: { ...zone.space, width: b.maxX - b.minX, depth: b.maxZ - b.minZ } };
      const aloft =
        zone.kind === 'exterior' &&
        !worldCtrl.diving &&
        !worldCtrl.weightless &&
        !worldCtrl.space &&
        (!!rides?.spec.air || street.flying || !!worldCtrl.getFocus());
      const upNow = aloft ? Math.max(0, hub.y - worldCtrl.groundAt(hub.x, hub.z)) : 0;
      // Land that drops away under a craft, or stepping out of one, doesn't tip the picture over.
      airborne = Math.abs(upNow - airborne) < 0.02 || reducedMotionNow() ? upNow : airborne + (upNow - airborne) * (1 - Math.exp(-rawDt * 4));
      if (airborne !== upNow) dirty = true;
      // Nobody walks on with their head in the stars.
      if (stepRes.moved && tilt < 0 && !rides) setTilt(0);
      const gaze =
        zone.kind === 'exterior' && !inIndoorCut && !worldCtrl.diving && !worldCtrl.weightless && !worldCtrl.space ? gazeAt(Math.min(0, tilted)) : 0;
      let cfg = framingAt(tilted);

      const cw = Math.max(240, canvasEl.clientWidth);
      const ch = Math.max(220, canvasEl.clientHeight);
      const maxDpr = cw < 640 ? Math.min(1.25, perfPresets.profile.maxDpr) : perfPresets.profile.maxDpr;
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      const targetW = Math.round(cw * dpr);
      const targetH = Math.round(ch * dpr);
      const resized = canvasEl.width !== targetW || canvasEl.height !== targetH;
      if (resized) {
        canvasEl.width = targetW;
        canvasEl.height = targetH;
      }

      const cad = motionStepper.step(rawDt, elapsed, effectiveMotionPolicy);
      animElapsed = cad.animElapsed;

      const sig = [
        zone.zoneId,
        activeRenderStyle.id,
        effectiveCadence,
        figure2dMode,
        activeWear,
        cw,
        ch,
        hub.x.toFixed(2),
        hub.y.toFixed(2),
        hub.z.toFixed(2),
        player.yawRad.toFixed(2),
        zoom.toFixed(2),
        hoveredStationId ?? '',
        hoveredPortalId ?? '',
        nearestStation?.id ?? '',
        selectedNpcId ?? '',
        others.map((o) => `${o.id}${o.x.toFixed(2)}${o.z.toFixed(2)}${o.yawRad.toFixed(1)}`).join(),
        worldCtrl.handled,
        session.version,
      ].join('|');
      // Standing still only needs a breath now and then; give slow computers a rest between those.
      const gliding = !!camera && Math.hypot(camera.x - me.x, camera.z - me.z) > 0.02 && cameraMoving;
      if (
        !dirty &&
        !resized &&
        !stepRes.moved &&
        !gliding &&
        sig === lastSig &&
        (!cad.advanced || nowMs - lastDrawMs < Math.max(60, lastCostMs * 2.5))
      )
        return;
      if (!cardReady) {
        dirty = true;
        return;
      }
      const drawT0 = performance.now();
      dirty = false;
      lastSig = sig;

      // And whoever is on the storey the stairs lead to.
      const upstairs = worldCtrl.getBeyond().find((o) => otherStorey(o.flight, mouthOf(o.flight), player).lit > 0.01);
      const farther = upstairs ? worldCtrl.getPeopleBeyond(upstairs).map((o) => turnBody(o, turn)) : [];
      const fartherIds = new Set(farther.map((o) => o.id));

      const snap = projectWorldStageSnapshot({
        game: session.game,
        zone: seen,
        playerActor: readyForWorldActivity([turnBody(player, turn)], zone.room.id)[0]!,
        secondaryActors: readyForWorldActivity([...others, ...farther], zone.room.id),
        stations,
        artStyle: art,
        wearMode: activeWear,
        adultAllowed,
        selectedNpcId,
        cadenceOverride,
        playerPose: act?.pose,
        elapsedSeconds: animElapsed,
        palettes: { kept: palettes, version: session.version },
      });

      const ctx = canvasEl.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Camera: follow the player, but don't show more emptiness beyond a room than needed.
      const outside = zone.kind === 'exterior';
      const { ky, kz } = cfg;
      const rode = worldCtrl.getRide()?.state;
      const riding = rode && turnBody(rode, turn);
      const wide = sense.wide;
      let s = outside
        ? stepBack(frameScale(cw, ch, cfg.streetM, cfg.streetWideM, zoom, wide), tilted, airborne, ch)
        : frameScale(cw, ch, cfg.roomM, cfg.roomWideM, zoom, wide);
      const liveCur = session.game ? liveInteractionOf(session.game.world, session.game.player.id) : null;
      const focusTarget = computeLiveFocusTarget(liveCur, tilted ? '2.5d' : '2d', reducedMotionNow());
      if (focusTarget.active) s *= focusTarget.zoomScale;
      // The room up or down the nearest stairs, and how much of it shows.
      const beyond = worldCtrl
        .getBeyond()
        .map((o) => ({ ...o, ...otherStorey(o.flight, mouthOf(o.flight), player) }))
        .sort((p, q) => q.lit - p.lit)
        .find((o) => o.lit > 0.01 && o.zone.plan);
      const past = beyond && turnPoint(beyond.at.x, beyond.at.z, turn);
      const pastBounds = beyond && turnBounds(beyond.zone.bounds, turn);
      /** That room as it lies on screen. */
      const lies2 =
        past &&
        spunBox(spin, {
          x: (pastBounds!.minX + pastBounds!.maxX) / 2 + past.x,
          z: (pastBounds!.minZ + pastBounds!.maxZ) / 2 + past.z,
          w: pastBounds!.maxX - pastBounds!.minX,
          d: pastBounds!.maxZ - pastBounds!.minZ,
        });
      const over = beyond?.over ?? 0;
      // Step back a little if that brings the far wall, and whoever works there, into view.
      const roomWallH = wallHeightOf(zone.plan);
      const whole = (d: number) => Math.max(s * 0.88, Math.min(s, (ch - 60) / (d * kz + roomWallH * ky)));
      if (!outside) s = lies2 ? whole(lies.d) + (whole(lies2.d) - whole(lies.d)) * over : whole(lies.d);
      // Keep clear of the controls.
      const covered = actPanelInsets(cw, ch, ui.narrow, !!partner, street.covers);
      const vh = ch - closeUp * covered.bottom;
      let nearer = shut ? 1.15 : 1.45;
      // Room for both heads, and what they say above them.
      if (other)
        nearer = Math.min(
          nearer,
          Math.max(0.3, (vh * (worldCtrl.duel?.far ? 0.6 : 0.86) - 92) / ((1.8 * ky + Math.abs(spun(spin, other.x, other.z).z - me.z) * kz) * s)),
        );
      const vw = cw - closeUp * covered.right;
      // And both of them, with a field in between.
      if (other)
        nearer = Math.min(nearer, Math.max(0.3, (vw - 110) / ((Math.abs(spun(spin, other.x, other.z).x - spun(spin, me.x, me.z).x) + 1.6) * s)));
      s *= 1 + closeUp * (nearer - 1);
      const craftDeck = outside && rides?.spec.air ? rides.spec.deck : undefined;
      s *= 1 - (craftDeck ? 0.25 : 0.6) * gaze;
      // All of what they fly fits in, clear of the controls, however it is turned.
      let craft: ReturnType<typeof frameCraft> | null = null;
      if (riding && craftDeck) {
        const r = reachOf(craftDeck, riding.yawRad + off);
        const mid = spun(spinAbout(off, 0, 0), riding.x - me.x, riding.z - me.z);
        const extent = () => ({
          left: (r.left - mid.x) * s,
          right: (r.right + mid.x) * s,
          above: (r.tall * ky + (r.far - mid.z) * kz) * s,
          below: (r.near + mid.z) * kz * s,
        });
        s *= fitCraft(extent(), cw, vh);
        craft = frameCraft(extent(), cw, vh, cfg.streetAt);
        cfg = { ...cfg, streetAt: craft.parked };
      }
      const going = turnPoint(sense.lead.x, sense.lead.z, turn);
      const ahead = spun(spinAbout(off, 0, 0), going.x, going.z);
      const capped = capLead(ahead, cw / s, ch / (s * kz));
      if (craft) {
        const { left, right, down, up } = craft.aside;
        capped.x = Math.max(-left / s, Math.min(right / s, capped.x));
        capped.z = Math.max(-down / (s * kz), Math.min(up / (s * kz), capped.z));
      }
      const lead = unspun(capped.x, capped.z);
      const aside = pan ? turnPoint(pan.x, pan.z, turn) : { x: 0, z: 0 };
      // Between the two of you while you talk.
      const want = other ? { x: (me.x + other.x) / 2, z: (me.z + other.z) / 2 } : { x: me.x + lead.x + aside.x, z: me.z + lead.z + aside.z };
      if (!camera) camera = want;
      const ease = drag?.far ? 1 : 1 - Math.exp(-rawDt * 9);
      const before = camera;
      camera = { x: camera.x + (want.x - camera.x) * ease, z: camera.z + (want.z - camera.z) * ease };
      cameraMoving = Math.hypot(camera.x - before.x, camera.z - before.z) * s > 0.2;
      /** How far looking up has slid the ground down. */
      const gazePx = gaze * vh * (craft ? 0.3 : 1.2);
      const eye = spun(spin, camera.x, camera.z);
      /** How high the ground is at a spot as the view has it. */
      const lift = (x: number, z: number) => {
        const p = unturnPoint(x, z, turn);
        return worldCtrl!.groundAt(p.x, p.z);
      };
      const underfoot = lift(me.x, me.z);
      // Up in the air the picture follows, but keeps the ground in sight for the first few metres.
      // Then they rise to the upper part of it, so what lies below stays in view.
      const wantUp =
        worldCtrl.diving || worldCtrl.weightless || worldCtrl.space
          ? me.y - underfoot + 0.65 - ((cfg.streetAt - 0.5) * vh) / (s * ky)
          : outside && me.y < underfoot - 0.35
            ? me.y - underfoot
            : outside
              ? Math.max(0, me.y - underfoot - Math.max(craft ? 0 : 2.2, (vh * (cfg.streetAt - (craft ? craft.flown : 0.4))) / (s * ky)))
              : 0;
      if (Math.abs(wantUp - cameraUp) > 0.01) {
        cameraUp += (wantUp - cameraUp) * (1 - Math.exp(-rawDt * 6));
        settling = true;
      } else cameraUp = wantUp;
      /** Offset that keeps `lo..hi` on screen: centred when it fits, following `focus` when it doesn't. */
      const frame1 = (lo: number, hi: number, focus: number, size: number, at: number) => {
        if (hi - lo <= size) return (size - (hi + lo)) / 2;
        return Math.max(size - hi, Math.min(-lo, size * at - focus));
      };
      const margin = 26;
      /** Where the picture goes for a room, `y` metres up. */
      const framed = (room: typeof lies, y: number) => {
        const flare = 0.34 * room.d * ky;
        return {
          ox: frame1((room.x - room.w / 2 - flare) * s - margin, (room.x + room.w / 2 + flare) * s + margin, eye.x * s, vw, 0.5),
          oy: frame1(
            (room.z - room.d / 2) * s * kz - (roomWallH + y) * s * ky - margin,
            (room.z + room.d / 2) * s * kz - y * s * ky + margin,
            eye.z * s * kz - underfoot * s * ky,
            vh,
            0.8 + closeUp * 0.08,
          ),
        };
      };
      const ours = framed(lies, 0);
      const theirs = lies2 ? framed(lies2, beyond!.at.y) : ours;
      proj = outside
        ? { s, kz, ky, ox: vw / 2 - eye.x * s, oy: vh * cfg.streetAt + gazePx - eye.z * s * kz + (lift(camera.x, camera.z) + cameraUp) * s * ky }
        : {
            s,
            kz,
            ky,
            ox: ours.ox + (theirs.ox - ours.ox) * over,
            oy: ours.oy + (theirs.oy - ours.oy) * over,
          };

      // While turning, the picture goes on from where it was: same size, same place under your feet.
      if (swing && left > 0) {
        s += (swing.from.s - s) * left;
        const [fx, fy] = [projX(proj, me.x), projY(proj, underfoot, me.z)];
        const [x, y] = [fx + (swing.from.x - fx) * left, fy + (swing.from.y - fy) * left];
        proj = { s, kz, ky, ox: x - me.x * s, oy: y - me.z * s * kz + underfoot * s * ky };
      }
      stood = { s, x: projX(proj, me.x), y: projY(proj, underfoot, me.z) };
      settling = Math.abs(wantUp - cameraUp) > 0.01;
      // Fades and turning round keep the same pace however often the picture is drawn.
      const drawDt = Math.min(0.1, Math.max(rawDt, (nowMs - lastDrawMs) / 1000));
      /** Ease a thing's share of making way, so it never blinks. */
      const makeWay = (id: string, wanted: boolean) => {
        const was = cleared.get(id);
        const to = wanted ? 1 : 0;
        const now = smoothCutawayAlpha(was, to, drawDt, reducedMotionNow());
        cleared.set(id, now);
        if (now !== to) settling = true;
        return now;
      };

      const figureH = cfg.figureM * s;
      const chibi =
        figure2dMode === 'regular' ? 0 : figure2dMode === 'chibi' || chibiStyle ? 1 : adaptiveChibi2D(tilted, zoom, figureH, outside) * (1 - closeUp);
      /** From their feet to the top of their head: a chibi is a good quarter shorter. */
      const defaultTall = figureH * (1 - 0.25 * chibi);
      const playerForLook = snap.actors.find((a) => a.isPlayer);
      const ownRig = playerForLook && individualRig(playerForLook);
      const tall = ownRig ? (figureH * ownRig.height) / 1.68 : defaultTall;
      const lit = snap.daylight01;
      const look: PaintLook = {
        ink: activeRenderStyle.lineArt.lineArtAmount > 0.1 ? activeRenderStyle.lineArt.inkColor : null,
        daylight: lit,
        style: worldStyleOf(activeRenderStyle),
        surfaceQuality: perfPresets.profile.surfaceTextures2D,
        ...(outside && !reducedMotionNow() ? { wind: { t: animElapsed, force: breezeOver(session.game!.world) } } : {}),
      };
      const sky = { ...snap.sky, top: hue(look.style, snap.sky.top), horizon: hue(look.style, snap.sky.horizon) };
      const open = worldCtrl.getOpenWorld();
      const eyeY = vh * cfg.streetAt + cameraUp * s * ky;
      // The sky shows only where the ground ends: what is there from where the horizon would be to well past it?
      const yonder: { water: boolean; below: number }[] = [];
      /** Being up in the air puts the ground underfoot this much lower in the picture, in metres of land. */
      const heightAway = (Math.max(0, cameraUp) * ky) / kz;
      const nearest = horizonDepth(tilted, ch, eyeY, s, kz, 1, heightAway);
      if (outside && projY(proj, underfoot, eye.z - nearest) > 0)
        for (const far of [0, 18, 40, 70])
          for (const across of [-0.5, -0.25, 0, 0.25, 0.5]) {
            const v = unspun(eye.x + (across * cw) / s, eye.z - nearest - far);
            const p = unturnPoint(v.x, v.z, turn);
            yonder.push({ water: open.overWater(p.x, p.z), below: underfoot - open.groundAt(p.x, p.z) });
          }
      const skyWant = outside && !inIndoorCut ? Math.max(Math.min(1, gaze * 5), skyOpens(me.y - underfoot, yonder, sky01)) : 0;
      if (gaze > 0.3 && (snap.sky.stars ?? 0) > 0.5 && !reducedMotionNow()) settling = true;
      if (Math.abs(skyWant - sky01) > 0.004) {
        sky01 = reducedMotionNow() || !skySeen ? skyWant : sky01 + (skyWant - sky01) * (1 - Math.exp(-drawDt * 2.5));
        settling = true;
      } else sky01 = skyWant;
      skySeen = true;
      let depth = horizonDepth(tilted, ch, eyeY, s, kz, sky01, heightAway);
      if (outside && airborne <= 4 && gaze <= 0.05) {
        depth = Math.min(depth, Math.max(42, perfPresets.profile.drawRangeM));
      }
      lastScalePx = s;
      const air = airOf(snap.sky);
      /** Where the land ends, and whether that is in the picture. */
      let zEnd = eye.z - depth;
      const ridgeAt = (x: number) => {
        const p = unspun(x, zEnd);
        return projY(proj, lift(p.x, p.z), zEnd);
      };
      const lowestRidge = () => Math.max(...[0, 0.25, 0.5, 0.75, 1].map((k) => ridgeAt(unproject(proj, cw * k, 0).x)));
      // Where the land dips in the distance, look further, so that no edge shows.
      for (let i = 0; i < 3 && outside && sky01 < 1; i++) {
        const short = lowestRidge() + 60;
        if (short <= 0) break;
        depth = Math.min(farthest(heightAway), depth + (short / (s * kz)) * (1 - sky01));
        zEnd = eye.z - depth;
      }
      const landEnds = outside && lowestRidge() > -40;
      let ridge: [number, number][] | null = null;
      /** From high up, the nearest land in the picture is already some way off. */
      const unseen = Math.max(0, (eyeY + gazePx - ch) / (s * kz));
      /** How much the air tints something whose near side is at `front`. */
      const hazeOf = (front: number) => (outside ? hazeAt(eye.z - front - unseen, depth - unseen) : 0);
      /** Whether something is so far past the edge of the land that none of it shows. */
      const sunk = (front: number, tall: number) => outside && zEnd - front > (landEnds ? sunkAt(tall) : 2);
      /**
       * Draw something solid out of doors. What lies past the edge of the land stands behind it, lower the further
       * off, so that it comes up over the horizon as you walk toward it.
       */
      const overRidge = (at: { x: number; y: number; front: number }, tall: number, draw: () => void) => {
        const past = zEnd - at.front;
        if (!landEnds || past <= 0) return draw();
        ridge ??= Array.from({ length: Math.ceil(cw / 24) + 2 }, (_, i) => [i * 24 - 2, ridgeAt(unproject(proj, i * 24 - 2, 0).x)]);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(-2, -2);
        for (const [x, y] of ridge) ctx.lineTo(x, y + 0.5);
        ctx.lineTo(ridge[ridge.length - 1]![0], -2);
        ctx.clip();
        ctx.translate(0, ridgeAt(at.x) - projY(proj, at.y, at.front) + (past / sunkAt(tall)) * tall * s * ky);
        draw();
        ctx.restore();
      };
      // Far enough for the corners of the picture whichever way it is turned, and for what stands just below it.
      const farEdge = Math.min(depth + (landEnds ? 20 : 0), ch / (s * kz) + heightAway);
      // Nothing nearer than this comes into the picture, not even the top of a tall house.
      const closest = Math.max(0, Math.min(farEdge - 20, unseen - 70));
      const reach = Math.max(Math.hypot(cw / s / 2, (farEdge - closest) / (closest ? 2 : 1)), (ch * (1 - cfg.streetAt)) / (s * kz) + 14);
      const lamps: { x: number; y: number; r: number; c?: string; lies?: number }[] = [];
      /** Everything standing on the floor, far to near, with characters in between. */
      const layers: Layer[] = [];
      /** Screen-space boxes of active cutaway buildings, so foreground street rain doesn't streak over indoor rooms. */
      const activeCutScreenBoxes: { x0: number; y0: number; x1: number; y1: number }[] = [];
      /** Spun world footprints of active cutaway buildings, so overhead power lines & poles don't slice across cutaways. */
      const activeCutWorldBoxes: { x: number; z: number; w: number; d: number }[] = [];
      const activeCutBuilding = outside ? (open.buildingAt(player.x, player.z, player.y)?.obj ?? null) : null;

      // Fast path: Orthographic WebGL Illustrated 2D world + native 2D drawn actor billboards (single DOM canvas blit).
      const useOrthoWebGL = !!glRenderer?.available && !worldCtrl.diving && !beyond;
      if (useOrthoWebGL && glRenderer) {
        const headingRad = turn * (Math.PI / 2) + off;
        const targetY = player.y < underfoot - 0.35 ? player.y : underfoot;
        const oxT = projX(proj, me.x);
        const oyT = projY(proj, targetY, me.z);
        const worldTarget = { x: hub.x, y: targetY, z: hub.z };
        const labels: { text: string; x: number; y: number; accent: boolean }[] = [];
        const nextStationHits: typeof stationHits = [];
        const nextPortalHits: typeof portalHits = [];
        const nextThingHits: typeof thingHits = [];
        const nextHits: WorldActorHit2D[] = [];
        const actorLabels: { actor: WorldStageActor; px: number; y: number; selected: boolean }[] = [];
        const lamps: { x: number; y: number; r: number; c?: string; lies?: number }[] = [];
        const bbEntries: ActorBillboardEntry[] = [];

        if (outside) {
          wasInCutaway = !!activeCutBuilding;
          if (activeCutBuilding) {
            const cb = turnBox(activeCutBuilding, turn);
            const sb = spunBox(spin, cb);
            const sc = propScreenBox({ ...sb, y: activeCutBuilding.y, h: activeCutBuilding.h }, proj);
            activeCutWorldBoxes.push(sb);
            activeCutScreenBoxes.push({ x0: sc.x, y0: sc.y, x1: sc.x + sc.w, y1: sc.y + sc.h });
          }
          for (const st of stations) {
            const at = turnPoint(st.x, st.z, turn);
            const p = spun(spin, at.x, at.z);
            nextStationHits.push({ x: projX(proj, p.x) - s * 0.8, y: projY(proj, 0.9 + lift(at.x, at.z), p.z), w: s * 1.6, h: s * 0.9, target: st });
          }
        } else if (zone.plan) {
          wasInCutaway = false;
          for (const p of turnPlan(zone.plan, turn).props) {
            const glow = glowOf(p, zone.plan);
            if (glow) {
              const at = spun(spin, p.x, p.z);
              lamps.push({
                x: projX(proj, at.x),
                y: projY(proj, p.y + p.h * (glow.up ?? (p.y > 0 ? 0.2 : 0.85)), at.z),
                r: glow.r * s,
                c: glow.c,
              });
            }
            if (p.stationId) {
              const st = stations.find((q) => q.id === p.stationId);
              if (st) nextStationHits.push({ ...propScreenBox(spunBox(spin, p), proj), target: st });
            }
          }
        }
        stationHits = nextStationHits;

        for (const thing of worldCtrl.getLooseThings()) {
          const t = turnBody(thing, turn);
          const at = spun(spin, t.x, t.z);
          const tyaw = t.yawRad + (spin?.a ?? 0);
          const [tc, tn] = [Math.abs(Math.cos(tyaw)), Math.abs(Math.sin(tyaw))];
          const bx = propScreenBox({ ...at, y: t.y, w: t.w * tc + t.d * tn, d: t.d * tc + t.w * tn, h: t.h }, proj);
          if (bx.x > cw || bx.x + bx.w < 0 || bx.y > ch || bx.y + bx.h < 0) continue;
          const st = stations.find((q) => q.id === `set:${thing.id}`);
          if (st && thing.kind === 'item') stationHits.push({ ...bx, target: st });
          else nextThingHits.push({ ...bx, target: thing });
        }
        thingHits = nextThingHits;

        for (const portal of zone.portals) {
          if (portal.kind === 'travel' && street.insidePlaceId && portal.targetPlaceId === street.insidePlaceId) continue;
          const flat = turnPoint(portal.x, portal.z, turn);
          const p = spun(spin, flat.x, flat.z);
          const x = projX(proj, p.x);
          const up = lift(flat.x, flat.z);
          const y = projY(proj, up, p.z);
          if (x < -80 || x > cw + 80 || y < -80 || y > ch + 80) continue;
          const wide = (portal.kind === 'travel' ? 0.75 : 0.45) * s;
          const deep = Math.max(7, 0.28 * s * kz);
          const hot = hoveredPortalId === portal.id;
          nextPortalHits.push({
            x: x - wide,
            y: y - deep - (portal.kind === 'exit' ? 0 : 1.6 * s * ky),
            w: wide * 2,
            h: deep * 2 + (portal.kind === 'exit' ? 0 : 1.6 * s * ky),
            target: portal,
          });
          const named = portal.kind === 'exit' ? 'Go outside' : portal.label.replace(/^To /, '');
          const onIt = portal.kind === 'stairs' && zone.flights.some((f) => f.portalId === portal.id && progress(f, player.x, player.z) !== null);
          const hideGroundPortalInCut =
            activeCutWorldBoxes.length > 0 && portal.kind === 'travel' && (me.y - underfoot > 1.2 || /sewer|manhole/i.test(named));
          if (!onIt && !hideGroundPortalInCut && (street.door?.target !== portal.targetPlaceId || portal.kind !== 'travel'))
            labels.push({ text: named, x, y: portal.kind === 'travel' ? y + deep + 10 : y, accent: hot });
        }
        portalHits = nextPortalHits;

        const illustration = illustrationForFlatStyle('auto', art.render);
        const bodyShape = chibiShape(art.render.body?.shape, chibi);
        const body2D = body2DOf(bodyShape);
        const cast = resolveWorldStage2DSideActors(
          snap.actors,
          {
            stageWidth: cw,
            stageHeight: ch,
            figureH,
            figureM: 1.72,
            turned: (x, z) => turnPoint(x, z, turn),
            turnRad: (turn * Math.PI) / 2,
            toScreen: (x, y, z) => {
              const p = spun(spin, x, z);
              return { x: projX(proj, p.x), y: projY(proj, y, p.z) };
            },
          },
          drawDt,
          zone.room.id,
        );
        if (cast.some((c) => c.projected)) settling = true;
        for (const { actor: sourceActor, bodyLoop: stance, projected } of cast) {
          const { rig, actorArt, actorIllustration, actorRenderStyleId, forceRegular } = actorVisual2D(sourceActor, illustration);
          const regular = rig && 'style' in rig ? rig : null;
          const custom = rig && 'look' in rig ? rig : null;
          const homePrivacy2d =
            sourceActor.isPlayer && session.game
              ? resolvePrivacyWearForHome(
                  homeLiveOf(session.game.world, session.game.player.id),
                  activeWear,
                  session.game.player.age,
                  adultAllowed,
                  getPrivacyMosaic() === 'on',
                )
              : null;
          const baseActor = regular ? { ...sourceActor, palette: regularPalette(sourceActor.palette, regular.details) } : sourceActor;
          const actor =
            homePrivacy2d &&
            (homePrivacy2d.barefoot ||
              homePrivacy2d.mosaic ||
              homePrivacy2d.bedAttire === 'pajamas' ||
              homePrivacy2d.bedAttire === 'underwear' ||
              homePrivacy2d.forceSwimsuit ||
              homePrivacy2d.dressState !== baseActor.palette.dressState)
              ? {
                  ...baseActor,
                  palette: {
                    ...baseActor.palette,
                    dressState: homePrivacy2d.dressState,
                    ...(homePrivacy2d.barefoot ? { shoeLayer: 'removed', shoeStyle: 'barefoot' } : {}),
                    ...(homePrivacy2d.bedAttire === 'pajamas'
                      ? { topStyle: 'pajamas', bottomStyle: 'pajama-pants', top: '#4f6d9a', bottom: '#3f5a82' }
                      : {}),
                    ...(homePrivacy2d.forceSwimsuit
                      ? {
                          underwearTop:
                            baseActor.palette.underwearTop && baseActor.palette.underwearTop !== 'none' ? baseActor.palette.underwearTop : 'swim-top',
                          underwearBottom: baseActor.palette.underwearBottom ?? 'one-piece',
                        }
                      : {}),
                  },
                }
              : baseActor;
          const actorStyle = regular?.style ?? actorArt;
          const actorChibi = rig || forceRegular ? 0 : chibi;
          const physScale = !custom && actor.physicalHeightM !== undefined ? Math.max(0.55, Math.min(2.2, actor.physicalHeightM / 1.7)) : 1;
          const hasPhysScale = Math.abs(physScale - 1) >= 0.015;
          const tall = custom
            ? (figureH * custom.height) / 1.68
            : regular
              ? ((figureH * regular.height) / 1.68) * (hasPhysScale ? physScale : 1)
              : hasPhysScale
                ? figureH * physScale
                : defaultTall;
          const on = actor.rides?.spec;
          if (on?.seatY === null) continue;
          const at = spun(spin, actor.x, actor.z);
          const ax = projX(proj, at.x);
          const feet = projY(proj, actor.y, at.z) + (actor.ducking ? 0.12 * s * ky : 0);
          const above = Math.max(0, actor.y - actor.floorY);
          const selected = actor.id === selectedNpcId;
          const facesDeg = figureYawDeg(tilted, actor.yawRad + (spin?.a ?? 0), !lean);
          const wantDeg = actor.fallen && !actor.limp ? lyingYawDeg(facesDeg) : facesDeg;
          const hadDeg = facings.get(actor.id);
          let yawDeg = wantDeg;
          if (hadDeg !== undefined && !actor.limp && !reducedMotionNow()) {
            const offDeg = ((((wantDeg - hadDeg) % 360) + 540) % 360) - 180;
            if (Math.abs(offDeg) > 0.5) {
              yawDeg = hadDeg + offDeg * (1 - Math.exp(-drawDt * 13));
              settling = true;
            }
            yawDeg = (((yawDeg % 360) + 540) % 360) - 180;
          }
          facings.set(actor.id, yawDeg);
          const gait = onFoot(actor, stance, above) ? walked(actor, drawDt, rig?.body.leg ?? body2D?.leg) : null;
          if (!gait) gaits.delete(actor.id);
          if ((gaits.get(actor.id)?.gait.move ?? 0) > 0.01) settling = true;
          // Nobody sees them, and not their shadow either.
          if (ax < -2 * figureH || ax > cw + 2 * figureH || feet < -figureH || feet > ch + 3 * figureH) continue;
          const seated = !!on?.motion && !on.deck;
          const homeRest2dTop = actor.isPlayer && session.game ? homeLiveOf(session.game.world, session.game.player.id) : null;
          const isStallRest2dTop = Boolean(
            homeRest2dTop?.domain === 'grooming' &&
            (homeRest2dTop.groomingActivity === 'shower' || homeRest2dTop.groomingActivity === 'bath' || homeRest2dTop.groomingActivity === 'toilet'),
          );
          const isRestLive2dTop = Boolean(
            actor.isPlayer && act && (homeRest2dTop?.domain === 'bed' || homeRest2dTop?.domain === 'couch' || isStallRest2dTop),
          );
          const isLyingAct = Boolean(actor.isPlayer && act && perch?.posture === 'lie' && !isRestLive2dTop);
          const rawLoop2dTop = isRestLive2dTop
            ? ((homeRest2dTop!.restPose ??
                (homeRest2dTop!.domain === 'bed'
                  ? 'lying-reclined'
                  : isStallRest2dTop
                    ? homeRest2dTop!.groomingActivity === 'bath'
                      ? 'lying-reclined'
                      : homeRest2dTop!.groomingActivity === 'toilet'
                        ? 'seated'
                        : 'idle'
                    : 'seated')) as typeof stance)
            : isLyingAct
              ? ('sleeping' as const)
              : on?.prop === 'bike'
                ? ('seated' as const)
                : stance;
          const bodyLoop =
            homeRest2dTop?.domain === 'couch' && rawLoop2dTop === 'lying-reclined'
              ? (((homeRest2dTop.lieStyle ?? 'supine-sprawl') === 'curled-side' ? 'couch-side' : 'couch-sprawl') as typeof stance)
              : homeRest2dTop?.domain === 'grooming' &&
                  homeRest2dTop.groomingActivity === 'bath' &&
                  rawLoop2dTop === 'lying-reclined' &&
                  perch?.on?.kind !== 'bath'
                ? ('idle' as typeof stance)
                : rawLoop2dTop;
          const couchLie2dTop = Boolean(homeRest2dTop?.domain === 'couch' && (bodyLoop === 'couch-side' || bodyLoop === 'couch-sprawl') && perch?.on);
          const bedLie2dTop = Boolean(
            homeRest2dTop?.domain === 'bed' &&
            (bodyLoop === 'lying' || bodyLoop === 'lying-reclined' || bodyLoop === 'sleeping' || bodyLoop === 'stretching') &&
            perch?.on,
          );
          const bathSoak2dTop = Boolean(
            homeRest2dTop?.domain === 'grooming' &&
            homeRest2dTop.groomingActivity === 'bath' &&
            bodyLoop === 'lying-reclined' &&
            perch?.on?.kind === 'bath',
          );
          const isHorizRest2dTop = couchLie2dTop || bedLie2dTop || bathSoak2dTop;
          const bedSitEdge2dTop = Boolean(homeRest2dTop?.domain === 'bed' && bodyLoop === 'seated' && perch?.on);
          const restFacing = perch?.on ? perch.on.yaw : 0;
          const horizYawRad = couchLie2dTop
            ? actor.yawRad + (spin?.a ?? 0) + Math.PI / 2
            : bathSoak2dTop
              ? actor.yawRad + (spin?.a ?? 0) - Math.PI / 2
              : actor.yawRad + (spin?.a ?? 0);
          const horizLieYawDeg = (((((horizYawRad * 180) / Math.PI) % 360) + 540) % 360) - 180;
          const camPitchDeg = (Math.atan2(kz, Math.max(0.01, ky)) * 180) / Math.PI;
          const restPitchDeg = isHorizRest2dTop ? camPitchDeg : isRestLive2dTop ? Math.min(28, Math.max(6, camPitchDeg * 0.45)) : undefined;
          const effectiveYawDegTop = isHorizRest2dTop
            ? horizLieYawDeg
            : isRestLive2dTop && bodyLoop === 'kneel-back'
              ? ((yawDeg + 180 + 540) % 360) - 180
              : yawDeg;
          const shaped = (joints: JointWorldMap) =>
            custom
              ? chibiPose(joints, custom, !!gait, actor.hands)
              : regular
                ? regularPose(joints, regular.body, !!gait, actor.hands)
                : reshapeJoints(joints, body2D);
          const posed =
            actor.held && !isRestLive2dTop
              ? shaped(actor.fight?.body.joints ?? jointsFromPose(actor.pose))
              : actor.adrift && !actor.fight
                ? shaped(adriftBody(actor.id, animElapsed).joints)
                : gait
                  ? shaped(gait)
                  : actor.fallen
                    ? shaped(actor.limp ?? (fallenJoints(fallsForward(actor.id)) as unknown as JointWorldMap))
                    : couchLie2dTop
                      ? shaped(couchLieJoints(homeRest2dTop?.lieStyle ?? 'supine-sprawl') as unknown as JointWorldMap)
                      : bedLie2dTop
                        ? shaped(bedLieJoints(bodyLoop as 'lying' | 'lying-reclined' | 'sleeping' | 'stretching') as unknown as JointWorldMap)
                        : bathSoak2dTop
                          ? shaped(bathSoakJoints() as unknown as JointWorldMap)
                          : custom && !isRestLive2dTop
                            ? shaped(jointsFromPose(actor.pose))
                            : null;
          const actorRepMode = !rig && !forceRegular && actorChibi > 0.5 ? 'chibi' : 'anime';
          const actorFigureH = hasPhysScale ? (figureH * physScale) / (actorRepMode === 'chibi' && !posed && !bodyShape ? 0.78 : 1) : figureH;
          const makeFig = (gy = feet) =>
            evaluateRig2DFrame({
              actorId: actor.id,
              pose: isRestLive2dTop ? (BUILTIN_POSES['studio-stand'] ?? actor.pose) : actor.pose,
              palette: actor.palette,
              stageWidth: cw,
              stageHeight: ch,
              centerX: ax,
              groundY: gy,
              figureHeightPx: actorFigureH,
              yawDeg: effectiveYawDegTop,
              pitchDeg: restPitchDeg,
              representationMode: actorRepMode,
              showVitalsFx: true,
              elapsedSeconds: animElapsed,
              animationState: { bodyLoop, seatLegs: actor.isPlayer ? (homeRest2dTop?.seatLegs ?? 'relaxed') : 'relaxed' },
              body: custom ? undefined : (regular?.shape ?? (forceRegular ? undefined : bodyShape)),
              ...(posed ? { liveJoints3D: posed, stageMetres: true } : {}),
            });
          let standing = makeFig();
          const [lThigh, rThigh] = [standing.bones.lThigh, standing.bones.rThigh];
          if (seated && lThigh && rThigh) standing = makeFig(feet + projY(proj, actor.y + HIP_HEIGHT, at.z) - (lThigh.start.y + rThigh.start.y) / 2);
          const targeted = projected ? applyProjectedHandTargetsToRig2DFrame(standing, projected) : standing;
          const frame = custom ? fitChibi(targeted, custom) : targeted;
          if (intoHands(actor, frame.joints, feet, Math.cos((yawDeg * Math.PI) / 180), custom ? SHORT_ARMS : 1)) settling = true;
          if (regular && (!actor.palette.dressState || actor.palette.dressState === 'clothed')) frame.tailoredWaist = regular.body.waist;
          const wPos = unturnPoint(actor.x, actor.z, turn);
          const isMoving = !!gait && (gaits.get(actor.id)?.gait.move ?? 0) > 0.01;
          const bedEdgeShift = bedSitEdge2dTop && perch?.on ? Math.max(0.35, (perch.on.turns % 2 ? perch.on.foot.w : perch.on.foot.d) / 2 - 0.14) : 0;
          const restFrontShift =
            bedSitEdge2dTop && perch?.on
              ? bedEdgeShift
              : isRestLive2dTop && perch?.on
                ? isHorizRest2dTop
                  ? couchLie2dTop
                    ? -0.06
                    : bedLie2dTop
                      ? 0.08
                      : 0
                  : homeRest2dTop?.groomingActivity === 'shower'
                    ? 0
                    : bodyLoop === 'lounging'
                      ? -0.04
                      : 0.02
                : 0;
          const bbX = wPos.x + Math.sin(restFacing) * restFrontShift;
          const bbZ = wPos.z + Math.cos(restFacing) * restFrontShift;
          const isKneelRest2d = bodyLoop === 'kneeling' || bodyLoop === 'kneel-back';
          const bbY = (() => {
            if (!isRestLive2dTop || !perch?.on) return actor.y;
            if (isHorizRest2dTop) return actor.floorY + perch.on.surface + (bathSoak2dTop ? 0.04 : 0);
            if (homeRest2dTop?.domain === 'grooming' && homeRest2dTop.groomingActivity === 'shower') return actor.floorY + perch.on.surface;
            const safeS = Math.max(1e-3, s);
            const safeKy = Math.max(0.25, ky);
            if (isKneelRest2d && frame.joints.lKnee && frame.joints.rKnee) {
              const kneeY = (frame.joints.lKnee.y + frame.joints.rKnee.y) * 0.5;
              const kneesAboveFeetM = Math.max(0.02, (feet - kneeY) / safeS);
              return actor.floorY + perch.on.surface + 0.02 - kneesAboveFeetM / safeKy;
            }
            if (frame.joints.hips) {
              const hipsAboveFeetM = Math.max(0.1, (feet - frame.joints.hips.y) / safeS);
              return actor.floorY + perch.on.surface + 0.13 - hipsAboveFeetM / safeKy;
            }
            return actor.floorY;
          })();
          bbEntries.push({
            actor,
            frame,
            ax,
            feet,
            x: bbX,
            y: bbY,
            z: bbZ,
            floorY: actor.floorY,
            yawDeg: effectiveYawDegTop,
            figureH: actorFigureH,
            tall,
            chibi: actorChibi,
            bodyLoop,
            seatLegs: actor.isPlayer ? (homeRest2dTop?.seatLegs ?? 'relaxed') : 'relaxed',
            pitchDeg: restPitchDeg,
            couchLying: isHorizRest2dTop,
            restSeatFacingRad: isRestLive2dTop && perch?.on ? restFacing : undefined,
            mosaic: Boolean(homePrivacy2d?.mosaic),
            illustration: actorIllustration,
            style: actorStyle,
            styleId: regular ? `${actorRenderStyleId}:${regular.key}` : `${actorRenderStyleId}${forceRegular ? ':reg' : ''}`,
            kz,
            animElapsed,
            projected: !!projected,
            isMoving,
            selected,
          });
          // Behind the walls of a house nobody reads who they are.
          if (!actor.isPlayer && worldCtrl.behindWalls(wPos.x, wPos.z, actor.y)) continue;
          const liftPx = (bbY - actor.y) * s * ky;
          const headX = isHorizRest2dTop && frame.joints.head ? frame.joints.head.x : ax;
          const headY = (frame.joints.head?.y ?? feet - tall * 0.8) - liftPx;
          actorLabels.push({ actor, px: headX, y: Math.max(46, headY - (frame.headRadiusPx || 14) - 13), selected });
          nextHits.push({
            id: actor.id,
            kind: actor.kind,
            x: ax,
            y: feet - tall * 0.48,
            radiusX: Math.max(20, figureH * 0.26),
            radiusY: Math.max(30, tall * 0.54),
          });
        }
        actorHits = nextHits;

        const overlay = snap.renderStyle.surface.overlayPass;
        const nightStrength = outside ? 0.08 : 0.14;
        // Fetching the picture back from the graphics card to paint on it takes some browsers longer than all the rest.
        // So it is shown as it is, under the canvas, unless something has to be mixed into it.
        const direct = !!picture && !seen.plan?.theme.dark && !finishNeedsPicture(overlay);
        beginModelSheetFrame(1);
        let glCanvas: HTMLCanvasElement | null = null;
        try {
          glCanvas = glRenderer.renderFrame({
            game: session.game!,
            worldCtrl,
            zone,
            cw,
            ch,
            dpr,
            target: worldTarget,
            oxT,
            oyT,
            s,
            ky,
            kz,
            headingRad,
            daylight01: lit,
            sky,
            ink: look.ink,
            style: look.style,
            styleKey: `${activeRenderStyle.id}|${art.id}|${perfPresets.profile.surfaceTextures2D}`,
            actors: bbEntries,
            tilted,
            dt: rawDt,
            elapsed: animElapsed,
            windForce: outside && !reducedMotionNow() ? breezeOver(session.game!.world) : 0,
            adultAllowed,
            actorAge: session.game!.player.age,
            allowAdultProps: adultAllowed && activeWear === 'uncensored',
            meshDetail: perfPresets.profile.meshDetail,
            groundCover: perfPresets.profile.groundCover,
            lodNearM: perfPresets.profile.lodNearM,
            drawRangeM: perfPresets.profile.drawRangeM,
            shadowQuality: perfPresets.profile.shadowQuality,
            ...(direct ? { night: { dark: nightOver(lit, nightStrength), lamps } } : {}),
            frameMs: frameDtMs,
            shadowEveryMs: shadowIntervalMs(perfPresets.profile.shadowCadence, perfPresets.preset),
          });
        } finally {
          if (endModelSheetFrame()) settling = true;
        }
        if (glCanvas) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, cw, ch);
          showPicture(direct);
          if (!direct) ctx.drawImage(glCanvas, 0, 0, cw, ch);
          if (lastTarget && !worldCtrl.getRide()) {
            const flat = turnPoint(lastTarget.x, lastTarget.z, turn);
            const to = spun(spin, flat.x, flat.z);
            ctx.save();
            ctx.setLineDash([5, 6]);
            ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            const goal = projY(proj, lift(flat.x, flat.z), to.z);
            ctx.moveTo(projX(proj, me.x), projY(proj, me.y, me.z));
            ctx.lineTo(projX(proj, to.x), goal);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.ellipse(projX(proj, to.x), goal, s * 0.16, s * 0.16 * kz, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
          if (street.build.active && street.build.cursor && outside) {
            const cur = street.build.cursor;
            const flat = turnPoint(cur.at.x, cur.at.z, turn);
            const at = spun(spin, flat.x, flat.z);
            const yaw = spin?.a ?? 0;
            ctx.save();
            if (cur.draftParts.length) {
              ctx.globalAlpha = 0.45;
              paintPartsAt(ctx, cur.draftParts, at.x, cur.at.groundY, at.z, yaw, proj, look);
            }
            if (cur.previewParts.length) {
              ctx.globalAlpha = 0.72;
              paintPartsAt(ctx, cur.previewParts, at.x, cur.at.groundY, at.z, yaw, proj, look);
            }
            ctx.restore();
          }
          const falling = !reducedMotionNow() && outside && !worldCtrl.diving ? snap.weatherId : undefined;
          const wetAt = (p: { x: number; y: number; z: number }) => {
            const flat = turnPoint(p.x, p.z, turn);
            const q = spun(spin, flat.x, flat.z);
            return { x: projX(proj, q.x), y: projY(proj, lift(flat.x, flat.z) + p.y, q.z) };
          };
          const [wideM, tallM] = [cw / s + 2, ch / s + 2];
          const patch = { wide: Math.min(40, wideM), deep: Math.min(28, Math.max(9, wideM * 0.6)), high: Math.min(16, Math.max(4, tallM)) };
          const ws = perfPresets.profile.weatherScale;
          const skipW = (x: number, z: number) => open.underRoof(x, z);
          if (falling === 'rain' && ws > 0) {
            const most = Math.max(12, Math.round(Math.min(320, 90 + patch.wide * 11) * ws));
            const rain = keepDry(rainAround(player, animElapsed, patch, most, skipW), wetAt, activeCutScreenBoxes);
            paintRings(ctx, rain.rings, wetAt, s, kz);
            paintRain(ctx, rain.drops, wetAt, Math.max(0.8, s * 0.011), lit);
            settling = true;
          } else if (falling === 'snow' && ws > 0) {
            const most = Math.max(16, Math.round(Math.min(420, 120 + patch.wide * 14) * ws));
            paintSnow(ctx, keepClear(snowAround(player, animElapsed, patch, most, skipW), wetAt, activeCutScreenBoxes), wetAt, s, lit);
            settling = true;
          }
          const { marks } = worldCtrl.fx;
          if (marks.length) fightFx2D(ctx, marks, wetAt, s, kz);
          const dark = !!seen.plan?.theme.dark;
          if (dark) {
            lamps.push({ x: projX(proj, me.x), y: projY(proj, me.y + 0.9, me.z), r: 4.4 * s });
            paintDark(ctx, cw, ch, lamps, 1);
          } else if (!direct) {
            // Outside, the night is in the picture already.
            paintNight(ctx, cw, ch, lit, nightStrength, lamps);
          }
          applyWorldStyleFinish2D(canvasEl, overlay, cw, ch, chibi > 0.5 ? 'chibi' : 'auto');
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          if (act || partner) labels.length = 0;
          const active = !act && !partner && stationHits.find((h) => h.target.id === (hoveredStationId ?? nearestStation?.id));
          if (active) labels.push({ text: active.target.label, x: active.x + active.w / 2, y: Math.max(56, active.y - 12), accent: true });
          ctx.save();
          ctx.font = '700 11px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          for (const l of labels) {
            const tw = ctx.measureText(l.text).width + 14;
            ctx.fillStyle = l.accent ? 'rgba(245, 158, 11, 0.96)' : 'rgba(20, 22, 29, 0.82)';
            ctx.beginPath();
            const lx = l.x < 0 || l.x > cw ? l.x : Math.max(tw / 2 + 4, Math.min(cw - tw / 2 - 4, l.x));
            ctx.roundRect(lx - tw / 2, l.y - 9, tw, 18, 9);
            ctx.fill();
            ctx.fillStyle = l.accent ? '#14161d' : '#fde6b8';
            ctx.fillText(l.text, lx, l.y + 0.5);
          }
          ctx.restore();
          for (const al of actorLabels) drawActorLabel(ctx, al.actor, al.px, al.y, al.selected);
          heads = new Map(actorLabels.map((al) => [al.actor.isPlayer ? session.game!.player.id : al.actor.id, { x: al.px, y: al.y - 12 }]));
          bubbles?.place((who) => heads.get(who) ?? null, cw, ch);
          lastDrawMs = nowMs;
          lastCostMs = performance.now() - drawT0;
          perfProfiler.endFrame(frameDtMs, lastCostMs);
          return;
        }
      }
      if (pictureShown) ctx.clearRect(0, 0, cw, ch);
      showPicture(false);
      /** Composite active cutaway buildings so indoor floors/walls/stairs/furniture/actors always sort together cleanly above outdoor buildings behind them. */
      const cutawayEntries: {
        o: OutdoorObject;
        cutLevel: number;
        storeyH: number;
        indoorActors: Layer[];
      }[] = [];
      /** Rows of standing corn, which lie across the picture from every side. */
      let corn: FieldRow[] = [];
      /** Draws what belongs to this storey, where it isn't cut away for the other one. */
      let within = (draw: () => void) => draw();
      /** The same for what belongs to the other one. */
      let beyondCut = (draw: () => void) => draw();
      const farLayers: { z: number; draw: () => void }[] = [];
      const nextStationHits: typeof stationHits = [];
      const nextPortalHits: typeof portalHits = [];
      const cover = { x: me.x, y: me.y, z: me.z };
      const activeRide = worldCtrl.getRide();
      const playerClearBox = propScreenBox({ x: me.x, y: me.y, z: me.z, w: 0.72, h: 1.72, d: 0.72 }, proj);
      const vehicleClearBox = activeRide
        ? propScreenBox(
            {
              x: activeRide.state.x,
              y: activeRide.state.y ?? me.y,
              z: activeRide.state.z,
              w: activeRide.spec.w + 0.3,
              h: activeRide.spec.d > 3 ? 1.85 : 1.55,
              d: activeRide.spec.d + 0.3,
            },
            proj,
          )
        : null;
      const subjectClearance = subjectClearanceRect(playerClearBox, vehicleClearBox);
      /** In a fight you need to see the other one too, and clearly. */
      const facing = worldCtrl.duel && partner && other ? { x: other.x, y: worldCtrl.groundAt(partner.x, partner.z), z: other.z } : null;
      /** Walls doors can be in: whether the nearest one to a spot runs away from the viewer when standing still. */
      const walls: { x: number; z: number; w: number; d: number }[] = [];
      const tops: { x: number; z: number; w: number; d: number; top: number }[] = [];
      const overTops = (x: number, z: number, feet: number) => {
        let front = z;
        for (const o of tops)
          // Within its walls and off the ground is on its roof, whatever else stands taller up there.
          if (
            (o.top <= feet + 0.4 && Math.abs(x - o.x) < o.w / 2 + 0.4 && Math.abs(z - o.z) < o.d / 2 + 0.4) ||
            (o.top > 2 && Math.abs(x - o.x) < o.w / 2 && Math.abs(z - o.z) < o.d / 2)
          )
            front = Math.max(front, o.z + o.d / 2 + 0.01);
        return front;
      };
      const flush = (at: { x: number; z: number }) => {
        let [best, side] = [Infinity, false];
        for (const o of walls) {
          const [dx, dz] = [Math.abs(at.x - o.x) - o.w / 2, Math.abs(at.z - o.z) - o.d / 2];
          const off = Math.max(Math.abs(Math.max(dx, dz)), 0);
          if (off < best) [best, side] = [off, dx > dz];
        }
        return side;
      };

      if (outside) {
        const focus = unturnPoint(camera.x, camera.z, turn);
        /** The middle of the land in the picture, which from high up is not where you are. */
        const amid = closest ? unspun(eye.x, eye.z - (closest + farEdge) / 2) : camera;
        const middle = unturnPoint(amid.x, amid.z, turn);
        open.warm(middle.x, middle.z, reach + 60);
        const near = open.near(middle.x, middle.z, reach);
        const under = open.chunkAt(focus.x, focus.z);
        if (under && !near.includes(under)) near.push(under);
        const chunks = near.map((c) => turnChunk(c, turn));
        // Turning sweeps the skyline past.
        const round = turn * (Math.PI / 2) + off;
        const scroll = focus.x * Math.cos(round) + focus.z * Math.sin(round) - Math.sin(round) * 40;
        const grassAt = (x: number, z: number) => {
          const p = unturnPoint(x, z, turn);
          return open.chunkAt(p.x, p.z)?.ground[0]?.c ?? '#86ae70';
        };
        const tGnd0 = perfProfiler.begin('2d.ground');
        const objects = paintStreetGround(
          ctx,
          chunks,
          eye,
          proj,
          look,
          sky,
          cw,
          ch,
          spin,
          scroll,
          turn,
          depth,
          skylineAt(session.game!.world, focus.x, focus.z),
          landEnds,
          yonder.length > 0 && yonder.every((y) => y.water),
          { seconds: reducedMotionNow() ? 0 : animElapsed, aloft: airborne > 4, falling: gaze > 0.3 && !reducedMotionNow() },
          groundCache,
        );
        perfProfiler.end('2d.ground', tGnd0);
        perfProfiler.setCounter('chunksLoaded', near.length);
        perfProfiler.setCounter('objectsScanned', objects.length);
        const water: WaterView | null = worldCtrl.diving
          ? { open, proj, spin, turn, width: cw, height: ch, me, surface: underfoot, daylight: lit, seconds: animElapsed, style: look.style }
          : null;
        if (!water)
          paintCover(
            ctx,
            open,
            { proj, width: cw, height: ch, turn, spin, from: zEnd, haze: (z) => ({ air, k: hazeOf(z) }), density: perfPresets.profile.groundCover },
            look,
          );
        const cutAt = water && isCutOpen(proj) ? { y: waterlineOf(water), z: spun(spin, me.x, me.z).z } : null;
        if (water) {
          settling = true;
          paintSeaBed(ctx, water, chunks);
          for (const { o, sway } of seaThings(water, near)) {
            const at = spun(spin, o.x, o.z);
            // Taller than they are and in front of them: they stay in sight behind it.
            const gone = makeWay(o.id, inTheWay(o, cover, proj, spin));
            layers.push({
              ...solid(o, o.y - underfoot, o.h),
              z: o.z + o.d / 2,
              draw: () => {
                ctx.save();
                clipToWater(ctx, water, chunks);
                if (sway) ctx.transform(1, 0, sway, 1, -sway * projY(proj, o.y, at.z), 0);
                paintOutdoorObject(ctx, o, proj, look, gone, spin);
                ctx.restore();
              },
            });
          }
          if (cutAt) layers.push({ ...solid({ x: me.x, z: me.z, w: 1, d: 1 }, 0, 0), z: 1e6, draw: () => paintWaterline(ctx, water) });
        }
        // The crown somebody is climbing about in is seen into.
        const inTree = worldCtrl.inTree;
        const upIn = (o: { kind: string; x: number; z: number }) => !!inTree && isTree(o) && treeId(o.x, o.z) === inTree.id;
        // Pre-scan active cutaway footprints AND screen boxes so outdoor objects processed earlier in the loop also make way.
        for (const pre of objects) {
          if (
            pre.houseFall !== undefined &&
            Math.abs(cover.x - pre.x) < pre.w / 2 - 0.05 &&
            Math.abs(cover.z - pre.z) < pre.d / 2 - 0.05 &&
            cover.y < pre.y + pre.h - 0.15
          ) {
            const sb = spunBox(spin, pre);
            const storeyH = pre.blueprint?.storeyH ?? 2.8;
            const cutLevel = Math.max(0, Math.floor((cover.y - pre.y - 0.3 + 0.55) / storeyH));
            const sc = propScreenBox({ ...sb, y: pre.y, h: (cutLevel + 1) * storeyH + 0.3 }, proj);
            activeCutWorldBoxes.push(sb);
            activeCutScreenBoxes.push({ x0: sc.x, y0: sc.y, x1: sc.x + sc.w, y1: sc.y + sc.h });
          }
        }
        const tCut0 = perfProfiler.begin('2d.cutaway');
        for (const o of objects) {
          const b = spunBox(spin, o);
          // Early viewport frustum cull before cutaway/inTheWay/haze/layer allocation.
          const objSB = propScreenBox({ ...b, y: o.y, h: o.h }, proj);
          const isCutCandidate = o.houseFall !== undefined;
          const marginX = o.kind === 'street-lamp' ? 5 * s : 48;
          const marginY = o.kind === 'street-lamp' ? 5 * s : 48;
          if (!isCutCandidate && (objSB.x > cw + marginX || objSB.x + objSB.w < -marginX || objSB.y > ch + marginY || objSB.y + objSB.h < -marginY)) {
            perfProfiler.count('objectsCulled', 1);
            continue;
          }
          perfProfiler.count('objectsDrawn', 1);
          // Where the water is cut open, whatever stands nearer is not in the picture.
          if (cutAt && b.z + b.d / 2 > cutAt.z + 0.7) continue;
          if (o.kind === 'building') walls.push(o);
          tops.push({ x: o.x, z: o.z, w: o.w, d: o.d, top: o.y + o.h });
          // Modular player-built house: per-piece cutaway (Step 4) — keep floor, back/side walls, stairs & ladders 100% solid.
          if (o.houseFall !== undefined) {
            const camDir = spin ? { x: -spin.sin, z: spin.cos } : { x: 0, z: 1 };
            const nearDist = detailDistance(o, o.x - cover.x, o.z - cover.z);
            const cutKey = `${Math.round(cover.x * 4)},${Math.round(cover.y * 4)},${Math.round(cover.z * 4)}|${Math.round(camDir.x * 20)},${Math.round(camDir.z * 20)}`;
            let cached = cutCache.get(o);
            // What its people put in themselves can change while one looks.
            const inside = nearDist <= 34 && o.lod?.nearBuilder && o.lod.interiorBuilder ? o.lod.interiorBuilder().parts : null;
            if (!cached || cached.key !== cutKey || (inside && nearPartsCache.get(o)?.furn !== inside)) {
              let cutSource = o;
              if (o.lod?.nearBuilder && nearDist <= 34) {
                let np = nearPartsCache.get(o);
                if (!np || np.turn !== turn || np.furn !== inside) {
                  const shell = o.lod.nearBuilder();
                  const furn = inside ?? [];
                  const raw = furn.length ? [...shell, ...furn] : shell;
                  np = { turn, furn: inside, parts: turn ? turnParts(raw, turn) : raw };
                  nearPartsCache.set(o, np);
                }
                cutSource = { ...o, parts: np.parts };
              }
              cached = { key: cutKey, cut: splitHouseCut(cutSource, cover, camDir) };
              cutCache.set(o, cached);
            }
            const cut = cached.cut;
            if (cut) {
              if (!activeCutWorldBoxes.some((cb) => Math.abs(cb.x - b.x) < 0.05 && Math.abs(cb.z - b.z) < 0.05)) {
                activeCutWorldBoxes.push(b);
                const sc = propScreenBox({ ...b, y: o.y, h: (cut.level + 1) * (o.blueprint?.storeyH ?? 2.8) + 0.3 }, proj);
                activeCutScreenBoxes.push({ x0: sc.x, y0: sc.y, x1: sc.x + sc.w, y1: sc.y + sc.h });
              }
              const paintHalf =
                (parts: typeof o.parts, withShadow = false, alpha = 1) =>
                () => {
                  ctx.save();
                  if (alpha < 0.999) ctx.globalAlpha *= alpha;
                  if (cutAt) {
                    ctx.beginPath();
                    ctx.rect(0, 0, cw, Math.max(0, cutAt.y));
                    ctx.clip();
                  }
                  overRidge({ x: b.x, y: o.y, front: b.z + b.d / 2 }, o.h, () => {
                    paintOutdoorObject(
                      ctx,
                      { ...o, label: undefined, ...(withShadow ? {} : { afloat: true }), parts: inHaze(parts, air, hazeOf(b.z + b.d / 2)) },
                      proj,
                      look,
                      0,
                      spin,
                    );
                  });
                  ctx.restore();
                };
              // Decompose cutaway into strictly typed, tight-AABB layer groups and render as ONE composite layer
              // so outdoor buildings behind this house never draw on top of its floors, while keeping indoor actors depth-sorted.
              const storeyH = o.blueprint?.storeyH ?? 2.8;
              const decompKey = `${Math.round(underfoot * 20)}`;
              if (!cached.decomp || cached.decompKey !== decompKey) {
                cached.decomp = decomposeCutawayLayers(o, cut, underfoot);
                cached.decompKey = decompKey;
                cached.doorSpecs = o.blueprint ? modularDoorSpecs({ ...o, x: 0, z: 0 }) : [];
              }
              const { floorParts, upperFloorGroups, wallGroups, partitionParts, stairGroups, interiorGroups } = cached.decomp;
              const indoorActors: Layer[] = [];
              cutawayEntries.push({ o, cutLevel: cut.level, storeyH, indoorActors });
              // Build interior partition layers (fade any segment standing between camera and player)
              const dLenP = Math.hypot(camDir.x, camDir.z) || 1;
              const cnxP = camDir.x / dLenP;
              const cnzP = camDir.z / dLenP;
              const meScreenX = projX(proj, spun(spin, me.x, me.z).x);
              const meScreenY = projY(proj, me.y + 0.85, spun(spin, me.x, me.z).z);
              const partitionLayers: Layer[] = partitionParts.flatMap((pp, idx) => {
                const axis = pp.houseLayer?.axis;
                const isBroadside =
                  axis === 'x'
                    ? Math.abs(cnzP) > Math.abs(cnxP)
                    : axis === 'z'
                      ? Math.abs(cnxP) > Math.abs(cnzP)
                      : (pp.w > pp.d && Math.abs(cnzP) > Math.abs(cnxP)) || (pp.d > pp.w && Math.abs(cnxP) > Math.abs(cnzP));
                if (isBroadside && pp.houseLayer?.lintel) return [];
                const along = (o.x + pp.x - cover.x) * cnxP + (o.z + pp.z - cover.z) * cnzP;
                const drawPart = isBroadside && pp.h > 0.9 ? { ...pp, h: 0.55 } : pp;
                const sb = propScreenBox(
                  spunBox(spin, { x: o.x + drawPart.x, y: o.y + drawPart.y, z: o.z + drawPart.z, w: drawPart.w, h: drawPart.h, d: drawPart.d }),
                  proj,
                );
                const overlapsMe =
                  along > 0.05 && meScreenX >= sb.x - 14 && meScreenX <= sb.x + sb.w + 14 && meScreenY >= sb.y - 24 && meScreenY <= sb.y + sb.h + 24;
                const faded = makeWay(`${o.id}:part:${idx}`, overlapsMe);
                return [
                  {
                    ...solid(
                      { x: o.x + drawPart.x, z: o.z + drawPart.z, w: Math.max(0.05, drawPart.w), d: Math.max(0.05, drawPart.d) },
                      o.y + drawPart.y - underfoot,
                      Math.max(0.05, drawPart.h),
                    ),
                    z: o.z + drawPart.z + drawPart.d / 2,
                    draw: paintHalf([drawPart], false, 1 - faded * 0.76),
                  },
                ];
              });
              // Hinged modular exterior & interior doors (never culled on cutaway — culled exterior & broadside interior doors draw at 0.55m height).
              const doorLayers: (Layer & { level: number })[] = [];
              if (o.blueprint && nearDist <= 34) {
                const culled = { s: cnzP > 0.15, n: cnzP < -0.15, e: cnxP > 0.15, w: cnxP < -0.15 };
                const SIDES = ['s', 'e', 'n', 'w'] as const;
                const turnYaw = turn * (Math.PI / 2);
                for (const ds of cached.doorSpecs ?? []) {
                  const dLv = ds.storey ?? 0;
                  if (dLv > cut.level) continue;
                  const side = SIDES[(SIDES.indexOf(ds.side) + turn) % 4]!;
                  const isCulledExt = !ds.interior && dLv === cut.level && culled[side];
                  const dp = turnPoint(ds.x, ds.z, turn);
                  const hp = turnPoint(ds.hingeX, ds.hingeZ, turn);
                  const forcedOpen = open.isDoorOpen(ds.key);
                  const forcedClosed = open.isDoorClosed(ds.key);
                  const nearSameFloor = Math.abs(cover.y - ds.y) < 1.8 && Math.hypot(cover.x - (o.x + dp.x), cover.z - (o.z + dp.z)) <= 2.4;
                  const isOpen = forcedOpen || (!forcedClosed && nearSameFloor);
                  const leafYaw = (isOpen ? ds.openYaw : ds.closedYaw) + turnYaw;
                  const mid = ds.w / 2;
                  const cx = o.x + hp.x + mid * Math.cos(leafYaw);
                  const cz = o.z + hp.z - mid * Math.sin(leafYaw);
                  const rw = Math.abs(ds.w * Math.cos(leafYaw)) + 0.08;
                  const rd = Math.abs(ds.w * Math.sin(leafYaw)) + 0.08;
                  const wallYaw = ds.closedYaw + turnYaw;
                  const runsX = Math.abs(Math.cos(wallYaw)) > Math.abs(Math.sin(wallYaw));
                  const isBroadsideInt =
                    !!ds.interior && dLv === cut.level && (runsX ? Math.abs(cnzP) > Math.abs(cnxP) : Math.abs(cnxP) > Math.abs(cnzP));
                  const drawH = isCulledExt || isBroadsideInt ? 0.55 : ds.h;
                  const drawAlpha = isCulledExt ? 0.85 : 1;
                  const leafParts = getDoorLeafParts(ds.w, drawH, ds.era, ds.accent, ds.trim);
                  doorLayers.push({
                    level: dLv,
                    ...solid({ x: cx, z: cz, w: rw, d: rd }, ds.y - underfoot, drawH),
                    z: cz + rd / 2,
                    draw: () => {
                      ctx.save();
                      if (drawAlpha < 0.999) ctx.globalAlpha *= drawAlpha;
                      const at = spun(spin, o.x + hp.x, o.z + hp.z);
                      paintPartsAt(ctx, leafParts, at.x, ds.y, at.z, leafYaw + (spin?.a ?? 0), proj, look);
                      ctx.restore();
                    },
                  });
                }
              }
              layers.push({
                ...solid(o, o.y - underfoot, (cut.level + 1) * storeyH + 0.3),
                z: o.z + o.d / 2,
                draw: () => {
                  const [sx, sz] = spin ? [spin.sin > 0 ? -1 : 1, spin.cos < 0 ? -1 : 1] : [1, 1];
                  const drawBatch = (list: Layer[]) => {
                    if (!list.length) return;
                    if (spin) {
                      for (const l of orderFrom(
                        list.map(({ solid: sl, draw }) => ({ ...sl, draw })),
                        sx,
                        sz,
                      ))
                        l.draw();
                    } else {
                      for (const l of [...list].sort((p, q) => p.z - q.z)) l.draw();
                    }
                  };
                  // Step 1: ground plinth, level-0 slab, and level-0 rug.
                  if (floorParts.length) paintHalf(floorParts, true)();
                  // Step 2: lower storeys (walls, stairs, doors) strictly underneath each upper floor slab (slabs first, then rugs).
                  for (let lv = 0; lv < cut.level; lv++) {
                    const lowerItems: Layer[] = [
                      ...wallGroups.filter((wg) => wg.level === lv).map((wg) => ({ solid: wg.solid, z: wg.z, draw: paintHalf(wg.parts, false, 1) })),
                      ...stairGroups
                        .filter((sg) => (sg.level ?? 0) === lv)
                        .map((sg) => ({ solid: sg.solid, z: sg.z, draw: paintHalf(sg.parts, false, 1) })),
                      ...doorLayers.filter((dl) => dl.level === lv),
                    ];
                    drawBatch(lowerItems);
                    const nextFloors = upperFloorGroups.filter((ufg) => (ufg.level ?? lv + 1) === lv + 1);
                    for (const ufg of nextFloors.filter((f) => !f.isRug)) paintHalf(ufg.parts, false, 1)();
                    for (const ufg of nextFloors.filter((f) => f.isRug)) paintHalf(ufg.parts, false, 1)();
                  }
                  // Step 3: active storey walls, partitions, stairs, doors, furniture, and indoor actors depth-sorted together.
                  const activeItems: Layer[] = [
                    ...wallGroups
                      .filter((wg) => wg.level === cut.level)
                      .map((wg) => ({ solid: wg.solid, z: wg.z, draw: paintHalf(wg.parts, false, 1) })),
                    ...partitionLayers,
                    ...stairGroups
                      .filter((sg) => (sg.level ?? cut.level) === cut.level)
                      .map((sg) => ({ solid: sg.solid, z: sg.z, draw: paintHalf(sg.parts, false, 1) })),
                    ...doorLayers.filter((dl) => dl.level === cut.level),
                    ...interiorGroups.map((ig) => ({ solid: ig.solid, z: ig.z, draw: paintHalf(ig.parts, false, 1) })),
                    ...indoorActors,
                  ];
                  drawBatch(activeItems);
                },
              });
              continue;
            }
          }
          // Only what hides you or overlaps an active cutaway makes way. The rest stays solid wherever it stands in the picture.
          const overlapsCutScreen =
            activeCutScreenBoxes.length > 0 &&
            activeCutScreenBoxes.some((sc) => objSB.x < sc.x1 && objSB.x + objSB.w > sc.x0 && objSB.y < sc.y1 && objSB.y + objSB.h > sc.y0);
          const isWireKind = !!o.strung || o.kind === 'power-pole' || o.kind === 'telegraph-pole';
          const isCutWireOrPole =
            isWireKind &&
            (overlapsCutScreen ||
              activeCutWorldBoxes.some(
                (cb) =>
                  b.x + b.w / 2 >= cb.x - cb.w / 2 - 2.5 &&
                  b.x - b.w / 2 <= cb.x + cb.w / 2 + 2.5 &&
                  b.z + b.d / 2 >= cb.z - cb.d / 2 - 1 &&
                  b.z - b.d / 2 <= cb.z + cb.d / 2 + 12,
              ));
          const isCutAttachedMeter =
            o.kind === 'gas-meter' &&
            activeCutWorldBoxes.some((cb) => Math.abs(b.x - cb.x) < cb.w / 2 + 0.6 && Math.abs(b.z - cb.z) < cb.d / 2 + 0.6);
          const blocksCutaway =
            o.kind === 'building' && !o.strung && overlapsCutScreen && activeCutWorldBoxes.some((cb) => b.z + b.d / 2 > cb.z - cb.d * 0.15);
          const ghostsCutaway =
            o.kind !== 'building' &&
            !o.strung &&
            o.kind !== 'grass' &&
            o.kind !== 'flowers' &&
            overlapsCutScreen &&
            activeCutWorldBoxes.some((cb) => b.z + b.d / 2 > cb.z + cb.d * 0.15);
          const blocksSubject2D = !o.strung && foregroundHidesSubject(objSB, b.z + b.d / 2, o.h, subjectClearance, cover.z, o.kind === 'building');
          const gone = makeWay(
            o.id,
            blocksCutaway ||
              ghostsCutaway ||
              blocksSubject2D ||
              (!o.strung &&
                (inTheWay(o, cover, proj, spin) ||
                  (!!facing && Math.hypot(o.x - facing.x, o.z - facing.z) > 0.3 && inTheWay(o, facing, proj, spin)))),
          );
          const front = b.z + b.d / 2;
          const hazeAmt = hazeOf(front);
          const seenAs = { ...o, parts: inHaze(fromAfar(o.kind === 'building' ? withoutBack(o.parts, !spin) : o.parts, s), air, hazeAmt) };
          // Turned, a house at the edge of the land has corners beyond it: they stand on a rise.
          const rise = spin && landEnds && o.kind === 'building' && b.z - b.d / 2 < zEnd;
          layers.push({
            ...solid(o, o.strung ? Math.min(...o.parts.map((p) => p.y)) : 0, o.h),
            z: o.z + o.d / 2,
            draw: () => {
              // Skip overhead power/cable/telegraph lines, poles & exterior gas meters attached to active cutaway buildings.
              if (activeCutWorldBoxes.length && (isCutWireOrPole || isCutAttachedMeter)) return;
              if (cutAt) {
                ctx.save();
                ctx.beginPath();
                ctx.rect(0, 0, cw, Math.max(0, cutAt.y));
                ctx.clip();
              }
              overRidge({ x: b.x, y: o.y, front }, o.h, () => {
                if (rise) {
                  ctx.save();
                  onFloor(ctx, raised(proj, o.y), spin);
                  ctx.fillStyle = hue(look.style, inHaze({ c: grassAt(o.x, o.z) }, air, hazeAt(depth, depth)).c);
                  ctx.beginPath();
                  ctx.roundRect(o.x - o.w / 2 - 1.6, o.z - o.d / 2 - 1.6, o.w + 3.2, o.d + 3.2, 2);
                  ctx.fill();
                  ctx.restore();
                }
                const canCacheBldg =
                  perfPresets.profile.cache2DBuildings &&
                  o.kind === 'building' &&
                  gone === 0 &&
                  !spin &&
                  !rise &&
                  !cutAt &&
                  !o.afloat &&
                  !o.strung &&
                  o.parts.length >= 16 &&
                  typeof document !== 'undefined';
                if (canCacheBldg) {
                  const envKey = `${Math.round(lit * 10)}|${turn}|${s.toFixed(1)}|${kz.toFixed(2)}|${ky.toFixed(2)}|${dpr.toFixed(2)}|${activeRenderStyle.id}|${perfPresets.profile.surfaceTextures2D}`;
                  if (envKey !== lastBldgCacheEnvKey) {
                    clearBldgSprites?.();
                    lastBldgCacheEnvKey = envKey;
                  }
                  const pad = Math.ceil(Math.max(12, s * 0.55));
                  let minSX = objSB.x;
                  let minSY = objSB.y;
                  let maxSX = objSB.x + objSB.w;
                  let maxSY = objSB.y + objSB.h;
                  for (const pt of seenAs.parts) {
                    const pyaw = pt.yaw ?? 0;
                    const pw = pyaw ? pt.w * Math.abs(Math.cos(pyaw)) + pt.d * Math.abs(Math.sin(pyaw)) : pt.w;
                    const pd = pyaw ? pt.d * Math.abs(Math.cos(pyaw)) + pt.w * Math.abs(Math.sin(pyaw)) : pt.d;
                    const psb = propScreenBox({ x: o.x + pt.x, y: o.y + pt.y, z: o.z + pt.z, w: pw, h: pt.h, d: pd }, proj);
                    if (psb.x < minSX) minSX = psb.x;
                    if (psb.y < minSY) minSY = psb.y;
                    if (psb.x + psb.w > maxSX) maxSX = psb.x + psb.w;
                    if (psb.y + psb.h > maxSY) maxSY = psb.y + psb.h;
                  }
                  const bLeft = minSX - pad;
                  const bTop = minSY - pad;
                  const bW = Math.ceil(maxSX - minSX + pad * 2);
                  const bH = Math.ceil(maxSY - minSY + pad * 2);
                  if (bW >= 8 && bH >= 8 && bW <= 960 && bH <= 960) {
                    const hazeStep = Math.round(hazeAmt * 16);
                    const bKey = `${o.id}|${hazeStep}|${envKey}`;
                    const anchorX = projX(proj, o.x);
                    const anchorY = projY(proj, o.y, o.z);
                    let cached = bldgSpriteCache.get(bKey);
                    if (cached) {
                      bldgSpriteCache.delete(bKey);
                      bldgSpriteCache.set(bKey, cached);
                      perfProfiler.count('orderCacheHits', 1);
                    } else {
                      const off = document.createElement('canvas');
                      off.width = Math.max(1, Math.ceil(bW * dpr));
                      off.height = Math.max(1, Math.ceil(bH * dpr));
                      const offCtx = off.getContext('2d');
                      if (offCtx) {
                        offCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
                        const localProj: Projection2D = {
                          ...proj,
                          ox: proj.ox - bLeft,
                          oy: proj.oy - bTop,
                        };
                        paintOutdoorObject(offCtx, seenAs, localProj, look, 0, null);
                        const pxCount = off.width * off.height;
                        while (
                          (bldgSpriteCache.size >= BLDG_CACHE_MAX_ENTRIES || bldgCachePixels + pxCount > BLDG_CACHE_MAX_PIXELS) &&
                          bldgSpriteCache.size > 0
                        ) {
                          const oldestKey = bldgSpriteCache.keys().next().value;
                          if (oldestKey === undefined) break;
                          const oldest = bldgSpriteCache.get(oldestKey)!;
                          bldgCachePixels -= oldest.pxCount;
                          bldgSpriteCache.delete(oldestKey);
                        }
                        cached = { canvas: off, dx: bLeft - anchorX, dy: bTop - anchorY, pxCount };
                        bldgSpriteCache.set(bKey, cached);
                        bldgCachePixels += pxCount;
                      }
                    }
                    if (cached) {
                      ctx.drawImage(
                        cached.canvas,
                        Math.round(anchorX + cached.dx),
                        Math.round(anchorY + cached.dy),
                        cached.canvas.width / dpr,
                        cached.canvas.height / dpr,
                      );
                      return;
                    }
                  }
                }
                if (upIn(o)) {
                  const [leaves, wood] = [true, false].map((l) => ({ ...seenAs, parts: seenAs.parts.filter((p) => (p.s === 'leaves') === l) }));
                  paintOutdoorObject(ctx, leaves!, proj, look, 1, spin, IN_LEAVES);
                  paintOutdoorObject(ctx, wood!, proj, look, 0, spin);
                } else paintOutdoorObject(ctx, seenAs, proj, look, gone, spin, facing || blocksSubject2D ? 0.12 : ghostsCutaway ? 0.14 : undefined);
              });
              if (cutAt) ctx.restore();
            },
          });
          if (o.kind === 'street-lamp' && !o.unlit && front > zEnd && !ghostsCutaway) {
            // The flame itself, and the ground it lights.
            lamps.push({ x: projX(proj, b.x), y: projY(proj, o.y + o.h * 0.9, b.z), r: 0.9 * s });
            lamps.push({ x: projX(proj, b.x), y: projY(proj, o.y, b.z), r: 4.2 * s, lies: Math.max(0.2, kz) });
          }
        }
        perfProfiler.end('2d.cutaway', tCut0);
        // Standing corn, row by row, so that people walk in it and not on it.
        wasInCutaway = activeCutWorldBoxes.length > 0;
        if (!cutAt)
          corn = fieldRows(
            ctx,
            session.game!,
            near.flatMap((c) => c.fields),
            { proj, width: cw, height: ch, turn, spin, lift, from: zEnd, haze: (z) => ({ air, k: hazeOf(z) }), style: look.style },
          ).sort((p, q) => p.z - q.z);
        for (const st of stations) {
          const at = turnPoint(st.x, st.z, turn);
          const p = spun(spin, at.x, at.z);
          nextStationHits.push({ x: projX(proj, p.x) - s * 0.8, y: projY(proj, 0.9 + lift(at.x, at.z), p.z), w: s * 1.6, h: s * 0.9, target: st });
        }
      } else if (zone.plan) {
        wasInCutaway = false;
        const plan = turnPlan(zone.plan, turn);
        ctx.fillStyle = '#1b1a24';
        ctx.fillRect(0, 0, cw, ch);
        walls.push({ x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2, w: b.maxX - b.minX, d: b.maxZ - b.minZ });
        if (beyond && past && lies2) {
          const up = beyond.flight.up;
          const here = { ...lies, y: 0 };
          const there = { ...lies2, y: beyond.at.y };
          const line = cutBetween(up ? here : there, up ? there : here, beyond.t, proj);
          const above = (top: boolean) => {
            ctx.beginPath();
            if (top) ctx.rect(0, 0, cw, line);
            else ctx.rect(0, line, cw, ch - line);
            ctx.clip();
          };
          ctx.save();
          above(up);
          const from = { ...proj, ox: proj.ox + past.x * s, oy: proj.oy + past.z * s * kz - beyond.at.y * s * ky };
          const about = spin && { ...spin, x: spin.x - past.x, z: spin.z - past.z };
          const other = turnPlan(beyond.zone.plan!, turn);
          farLayers.push(...paintStorey(ctx, other, pastBounds!, from, look, sky, about, shellBeyond, dpr));
          for (const p of over > 0 ? other.props : []) {
            const glow = glowOf(p, other);
            const at = spun(about, p.x, p.z);
            if (glow) lamps.push({ x: projX(from, at.x), y: projY(from, p.y + p.h * (glow.up ?? 0.85), at.z), r: glow.r * s * over, c: glow.c });
          }
          ctx.restore();
          beyondCut = (draw) => {
            ctx.save();
            above(up);
            draw();
            ctx.restore();
          };
          within = (draw) => {
            ctx.save();
            above(!up);
            draw();
            ctx.restore();
          };
        }
        within(() => {
          if (spin) paintRoomSpun(ctx, plan, b, proj, look, sky, spin);
          else shell.paint(ctx, plan, b, proj, look, sky, dpr);
          paintOpenings(ctx, plan, proj, look, spin);
        });
        for (const p of plan.stairs.flatMap((f) => f.pieces)) {
          if (p.sunk) continue;
          if (p.tread !== undefined) tops.push({ x: p.x, z: p.z, w: p.w, d: p.d, top: p.tread });
          layers.push({ ...solid(p, 0, p.h), z: p.z + p.d / 2, draw: () => within(() => paintStair(ctx, p, proj, look, spin)) });
        }
        const drawProp = (p: PlacedProp) => {
          const seen = spunBox(spin, p);
          const lead = !act && p.stationId && (p.stationId === hoveredStationId || p.stationId === nearestStation?.id);
          if (lead) {
            ctx.strokeStyle = '#f7b955';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.ellipse(projX(proj, seen.x), projY(proj, 0, seen.z), (seen.w / 2 + 0.16) * s, (seen.d / 2 + 0.16) * s * kz, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
          const box = propScreenBox(seen, proj);
          const near = Math.abs(seen.x - me.x) < seen.w / 2 + 0.2;
          const over =
            p.y === 0
              ? seen.z > me.z && p.h > 0.9 && near && box.y < projY(proj, 0.5, me.z)
              : near && box.y < projY(proj, 0, me.z) && box.y + box.h > projY(proj, 0, me.z) - tall;
          const gone = p.y === 0 && p.h <= 0.9 ? 0 : makeWay(p.id, over);
          ctx.save();
          ctx.globalAlpha = 1 - gone * (p.y === 0 ? 0.55 : 0.82);
          if (spin) {
            if (p.y === 0) shadowAt(ctx, p, proj, spin);
            paintPartsAt(ctx, p.parts, seen.x, p.y, seen.z, spin.a, proj, look);
          } else paintProp(ctx, p, proj, look);
          ctx.restore();
        };
        for (const p of plan.props) {
          const glow = glowOf(p, plan);
          if (glow) {
            const at = spun(spin, p.x, p.z);
            lamps.push({
              x: projX(proj, at.x),
              y: projY(proj, p.y + p.h * (glow.up ?? (p.y > 0 ? 0.2 : 0.85)), at.z),
              r: glow.r * s * (1 - over),
              c: glow.c,
            });
          }
          if (p.stationId) {
            const st = stations.find((q) => q.id === p.stationId);
            if (st) nextStationHits.push({ ...propScreenBox(spunBox(spin, p), proj), target: st });
          }
          if (p.wall) continue;
          // Mats lie under everyone; hanging lamps are above.
          layers.push({
            ...solid(p, p.y, p.h),
            z: p.h < 0.1 ? -1e6 : p.y > 0 ? 1e6 : p.z + p.d / 2 - (p.solid ? 0 : p.d / 2 + 0.01),
            draw: () => within(() => drawProp(p)),
          });
        }
      }
      stationHits = nextStationHits;

      // What was left lying or standing around.
      thingHits = worldCtrl.getLooseThings().flatMap((thing) => {
        const t = turnBody(thing, turn);
        const at = spun(spin, t.x, t.z);
        const yaw = t.yawRad + (spin?.a ?? 0);
        const [c, n] = [Math.abs(Math.cos(yaw)), Math.abs(Math.sin(yaw))];
        const box = propScreenBox({ ...at, y: t.y, w: t.w * c + t.d * n, d: t.d * c + t.w * n, h: t.h }, proj);
        if (box.x > cw || box.x + box.w < 0 || box.y > ch || box.y + box.h < 0) return [];
        // On furniture it is drawn right after it, and fades with it when it stands in front of you.
        const on = thing.on && turnBox(thing.on, turn);
        const under = on && spunBox(spin, on);
        if (thing.crown) {
          // Under everybody who stands in it.
          const { wide } = thing.crown;
          const c2 = turnBody({ ...thing.crown, yawRad: 0 }, turn);
          const mid = spun(spin, c2.x, c2.z);
          layers.push({
            ...solid({ x: c2.x, z: c2.z, w: wide * 2, d: wide * 2 }, t.y - lift(t.x, t.z), 0.01),
            z: c2.z - wide,
            draw: () => paintShade(ctx, wide, { ...mid, y: t.y }, proj),
          });
        }
        const gone = under && t.y > 0.9 ? makeWay(t.key, under.z > me.z && Math.abs(under.x - me.x) < under.w / 2 + 0.2) : 0;
        // A tree that has been worked on hides people as any other does.
        const thinned =
          thing.crown || (thing.kind === 'tree' && t.h > 1.2)
            ? makeWay(
                t.key.replace(/fall\d+/, 'fall'),
                inTheWay({ ...t, kind: 'tree', id: t.key } as unknown as Parameters<typeof inTheWay>[0], cover, proj, spin),
              )
            : 0;
        layers.push({
          ...solid({ x: t.x, z: t.z, w: t.w, d: t.d }, t.y - lift(t.x, t.z), t.h),
          z: on ? on.z + on.d / 2 + 0.002 + (t.z - on.z) * 0.001 : thing.kind === 'hatch' ? overTops(t.x, t.z, t.y) - 0.005 : t.z + 0.01,
          draw: () => {
            ctx.save();
            ctx.globalAlpha = (1 - gone * 0.55) * (1 - thinned * 0.72) * (1 - 0.8 * ((thing.of && cleared.get(thing.of)) || 0));
            const inside = thing.id === `tree:${worldCtrl?.inTree?.id}`;
            if (inside) ctx.globalAlpha = 1;
            overRidge({ x: at.x, y: t.y, front: at.z }, t.h, () => {
              const parts = inHaze(t.parts, air, hazeOf(at.z));
              if (inside) {
                ctx.globalAlpha = IN_LEAVES;
                paintPartsAt(ctx, parts.filter((p) => p.s === 'leaves'), at.x, t.y, at.z, yaw, proj, look); // prettier-ignore
                ctx.globalAlpha = 1;
              }
              if (t.lie) paintTilted(ctx, parts, { x: at.x, y: t.y, z: at.z }, t.lie, yaw, proj, look);
              else paintPartsAt(ctx, inside ? parts.filter((p) => p.s !== 'leaves') : parts, at.x, t.y, at.z, yaw, proj, look);
            });
            ctx.restore();
          },
        });
        // A game set on a table is there to be played.
        const st = stations.find((q) => q.id === `set:${thing.id}`);
        if (st && thing.kind === 'item') {
          stationHits.push({ ...box, target: st });
          return [];
        }
        return [{ ...box, target: thing }];
      });

      // Animals, and the birds about their feet.
      const living = [
        ...worldCtrl.getAnimals(),
        ...worldCtrl.getCreatures().map((c) => ({ ...c, y: worldCtrl!.groundAt(c.x, c.z) + c.up, w: 0.2, h: 0.3, d: 0.3, ridden: false })),
      ];
      // Not the birds, nor those in harness.
      const tame = new Set(worldCtrl.getHerd().map((a) => a.id));
      if (worldCtrl.animalsStir) settling = true;
      for (const a of living) {
        const t = turnBody(a, turn);
        const at = spun(spin, t.x, t.z);
        const yaw = t.yawRad + (spin?.a ?? 0);
        const [c, n] = [Math.abs(Math.cos(yaw)), Math.abs(Math.sin(yaw))];
        const box = propScreenBox({ ...at, y: a.y, w: a.w * c + a.d * n, d: a.d * c + a.w * n, h: a.h }, proj);
        if (box.x > cw || box.x + box.w < 0 || box.y > ch || box.y + box.h < 0) continue;
        if (sunk(at.z, a.h)) continue;
        const spot = { ...at, y: a.y, yaw };
        const ground = a.y - lift(t.x, t.z);
        const foot = Math.min(0.5, a.d * 0.3);
        // The lights some of them carry.
        for (const t of a.shape.tubes)
          if (t.glow) {
            const [px, py, pz] = t.pts[0]!;
            const [x, z] = [at.x + px * Math.cos(yaw) + pz * Math.sin(yaw), at.z + pz * Math.cos(yaw) - px * Math.sin(yaw)];
            lamps.push({ x: projX(proj, x), y: projY(proj, a.y + py, z), r: Math.max(0.16, t.pts[0]![3] * 7) * s, c: hexToRgb(t.c).join(', ') });
          }
        const layer = (shape: AnimalShape, z: number, shadow: boolean) =>
          layers.push({
            ...solid({ x: t.x, z: t.z, w: foot, d: foot }, ground, a.h),
            z,
            draw: () => {
              ctx.save();
              if (shadow && (!outside || at.z > zEnd)) {
                ctx.fillStyle = 'rgba(20, 14, 18, 0.24)';
                ctx.beginPath();
                const [wide, deep] = [(a.w * c + a.d * n) * 0.46 * s, Math.max(2, (a.d * c + a.w * n) * 0.46 * s * kz)];
                ctx.ellipse(projX(proj, at.x), projY(proj, a.y - Math.max(0, ground), at.z), wide, deep, 0, 0, Math.PI * 2);
                ctx.fill();
              }
              overRidge({ x: at.x, y: a.y, front: at.z }, a.h, () => paintAnimal(ctx, inHaze(shape, air, hazeOf(at.z)), spot, proj, look));
              ctx.restore();
            },
          });
        if (!a.ridden) {
          layer(a.shape, t.z, true);
          if (tame.has(a.id)) thingHits.push({ ...box, target: { kind: 'animal', id: a.id, x: a.x, z: a.z } });
          continue;
        }
        // Whoever rides sits between its neck and its back.
        const toward = Math.cos(yaw) > 0.25;
        const { body, neck } = splitAtNeck(a.shape);
        layer(toward ? body : neck, t.z - 0.02, true);
        layer(toward ? neck : body, toward ? t.z + 0.03 : t.z - 0.01, false);
      }

      // Rod, line and float.
      const fishing = worldCtrl.getTackle();
      if (fishing) {
        settling = true;
        const seen = (x: number, z: number) => {
          const p = turnPoint(x, z, turn);
          return spun(spin, p.x, p.z);
        };
        for (const l of tackleLayers(ctx, fishing.tackle, fishing.ground, seen, proj)) {
          const at = turnPoint(l.x, l.z, turn);
          layers.push({ ...solid({ ...at, w: 0.1, d: 0.1 }, 0.9, 0.4), z: at.z + 0.02, draw: l.draw });
        }
      }

      // The hull under everyone's feet, and each thing on it in its own place among them.
      /** Decks in the air, and how much later than where they are they have to be drawn to be over what lies below. */
      const carried: { x: number; z: number; r: number; later: number }[] = [];
      const layDeck = (
        id: string,
        deck: Deck,
        size: { w: number; d: number },
        { x, y, z, yawRad }: { x: number; y: number; z: number; yawRad: number },
        /** For what flies: how fast its blades go, and whether we are about inside it. */
        flies: { spin: number; inside: boolean } = { spin: 0, inside: false },
      ) => {
        const mid = spun(spin, x, z);
        const at = (parts: PropPart[]) => () => paintPartsAt(ctx, parts, mid.x, y, mid.z, yawRad + (spin?.a ?? 0), proj, look);
        const across = (w: number, d: number) => {
          const [n, c] = [Math.abs(Math.sin(yawRad)), Math.abs(Math.cos(yawRad))];
          return { w: w * c + d * n, d: d * c + w * n };
        };
        const all = across(size.w, size.d);
        const [land, facing] = [lift(x, z), yawRad + (spin?.a ?? 0)];
        const up = y - land;
        let later = 0;
        const flier = !!deck.rotors && !worldCtrl!.space;
        if (up > 0.3) {
          for (const i of [-0.5, 0, 0.5])
            for (const j of [-0.5, 0, 0.5]) later = Math.max(later, overTops(x + i * all.w, z + j * all.d, y) - (z - all.d / 2));
        }
        // Its own shape on the ground straight below, fainter the higher it is.
        if (flier)
          layers.push({
            ...solid({ x, z, w: 0.4, d: 0.05 }, 0, 0.02),
            z: z - all.d / 2,
            draw: () => {
              const [sin, cos] = [Math.sin(facing), Math.cos(facing)];
              ctx.fillStyle = `rgba(20, 14, 18, ${0.26 / (1 + up * 0.012)})`;
              ctx.beginPath();
              for (const shape of footprint(deck)) {
                shape.forEach(([a, b], i) => {
                  const [px, py] = [projX(proj, mid.x + a * cos + b * sin), projY(proj, land, mid.z + b * cos - a * sin)];
                  if (i) ctx.lineTo(px, py);
                  else ctx.moveTo(px, py);
                });
                ctx.closePath();
              }
              ctx.fill();
            },
          });
        carried.push({ x, z, r: size.d, later });
        layers.push({ ...solid({ x, z, ...all }, y - 0.4, deck.y + 0.38), z: z - all.d / 2 + later, draw: at(deck.hull) });
        for (const side of deck.cabin?.sides ?? []) {
          if (flies.inside && sideInTheWay(side, facing, { x: 0, z: 1 })) continue;
          const p = onDeckToWorld({ x, z, yawRad }, side);
          layers.push({ ...solid({ ...p, ...across(side.w, side.d) }, y + deck.y, side.h), z: p.z + later, draw: at(side.parts) });
        }
        const top = z + all.d / 2 + later;
        if (deck.cabin && !flies.inside)
          layers.push({ ...solid({ x, z, ...all }, y + deck.y + deck.cabin.h, 0.1), z: top + 0.02, draw: at(deck.cabin.roof) });
        for (const rotor of deck.rotors ?? []) {
          if (rotor.over && flies.inside) continue;
          const p = onDeckToWorld({ x, z, yawRad }, rotor);
          const hub = spun(spin, p.x, p.z);
          const angle = animElapsed * 16.3;
          const whirl = Math.min(1, flies.spin * 1.4);
          if (whirl && !reducedMotionNow()) settling = true;
          layers.push({
            ...solid({ ...p, w: 0.4, d: 0.4 }, y + rotor.y, 0.1),
            z: rotor.over ? top + 0.04 : p.z + later + 0.01,
            draw: () => {
              // Going round, a blur; standing still, blades.
              if (whirl) {
                const [sin, cos] = [Math.sin(facing), Math.cos(facing)];
                ctx.fillStyle = `rgba(52, 58, 66, ${0.2 * whirl})`;
                ctx.strokeStyle = `rgba(52, 58, 66, ${0.3 * whirl})`;
                ctx.lineWidth = Math.max(1, s * 0.05);
                ctx.beginPath();
                for (let i = 0; i < 28; i++) {
                  // The circle the tips draw, in its own plane, as this view sees it.
                  const [a, b] = [Math.cos((i * Math.PI) / 14) * rotor.reach, Math.sin((i * Math.PI) / 14) * rotor.reach];
                  const [right, up, ahead] = rotor.about === 'up' ? [a, 0, b] : rotor.about === 'ahead' ? [a, b, 0] : [0, b, a];
                  const [px, py] = [projX(proj, hub.x + right * cos + ahead * sin), projY(proj, y + rotor.y + up, hub.z + ahead * cos - right * sin)];
                  if (i) ctx.lineTo(px, py);
                  else ctx.moveTo(px, py);
                }
                ctx.closePath();
                ctx.fill();
                if (rotor.about !== 'up') ctx.stroke();
              }
              if (rotor.about === 'up') paintPartsAt(ctx, rotor.parts, hub.x, y + rotor.y, hub.z, facing + angle * whirl, proj, look);
              else if (whirl < 0.6) paintPartsAt(ctx, rotor.parts, hub.x, y + rotor.y, hub.z, facing, proj, look);
            },
          });
        }
        deck.fixtures.forEach((f, i) => {
          const p = onDeckToWorld({ x, z, yawRad }, f);
          const [size, base] = [across(f.w, f.d), y + deck.y + f.y];
          // A cabin or a sail makes way for whoever is behind it; a railing hides nobody.
          let gone = 0;
          if (f.h > 1) {
            const b = propScreenBox({ ...spun(spin, p.x, p.z), ...size, y: base, h: f.h }, proj);
            const [px, py] = [projX(proj, me.x), projY(proj, me.y, me.z)];
            const hides = p.z + size.d / 2 > me.z + 0.1 && b.x < px && b.x + b.w > px && b.y < py - tall * 0.25 && b.y + b.h > py - tall * 0.9;
            gone = makeWay(`${id}:${i}`, hides);
          }
          const paint = at(f.parts);
          const draw = () => {
            ctx.save();
            ctx.globalAlpha = 1 - gone * 0.72;
            paint();
            ctx.restore();
          };
          layers.push({ ...solid({ ...p, ...size }, base, f.h), z: p.z + later, draw: gone ? draw : paint });
        });
      };
      for (const mover of worldCtrl.getStreetMovers()) {
        if (
          mover.id.startsWith('chsmoke:') &&
          activeCutWorldBoxes.some(
            (cb) =>
              Math.abs(spun(spin, turnBody(mover, turn).x, turnBody(mover, turn).z).x - cb.x) <= cb.w / 2 + 0.6 &&
              Math.abs(spun(spin, turnBody(mover, turn).x, turnBody(mover, turn).z).z - cb.z) <= cb.d / 2 + 0.6,
          )
        ) {
          continue;
        }
        const t = turnBody(mover, turn);
        const at = spun(spin, t.x, t.z);
        const yaw = t.yawRad + (spin?.a ?? 0);
        const [c, n] = [Math.abs(Math.cos(yaw)), Math.abs(Math.sin(yaw))];
        const wide = { ...at, y: t.y, w: t.w * c + t.d * n, d: t.d * c + t.w * n, h: t.h };
        const box = propScreenBox(wide, proj);
        if (box.x > cw || box.x + box.w < 0 || box.y > ch || box.y + box.h < 0 || (t.h * s < 5 && t.w < 1)) continue;
        const front = at.z + wide.d / 2;
        if (sunk(front, t.h)) continue;
        if (t.deck) {
          layDeck(t.id, t.deck, t, t, { spin: t.spin ?? 0, inside: false });
          continue;
        }
        layers.push({
          ...solid(
            {
              x: t.x,
              z: t.z,
              w: t.w * Math.abs(Math.cos(t.yawRad)) + t.d * Math.abs(Math.sin(t.yawRad)),
              d: t.d * Math.abs(Math.cos(t.yawRad)) + t.w * Math.abs(Math.sin(t.yawRad)),
            },
            t.y - lift(t.x, t.z),
            t.h,
          ),
          z: t.z + 0.01,
          draw: () => {
            overRidge({ x: at.x, y: t.y, front }, t.h, () =>
              paintPartsAt(ctx, inHaze(t.parts, air, hazeOf(front)), at.x, t.y, at.z, yaw, proj, look),
            );
          },
        });
      }

      // Ways out
      const labels: { text: string; x: number; y: number; accent: boolean }[] = [];
      for (const portal of zone.portals) {
        if (portal.kind === 'travel' && street.insidePlaceId && portal.targetPlaceId === street.insidePlaceId) continue;
        const flat = turnPoint(portal.x, portal.z, turn);
        const p = spun(spin, flat.x, flat.z);
        const x = projX(proj, p.x);
        const up = lift(flat.x, flat.z);
        const y = projY(proj, up, p.z);
        if (x < -80 || x > cw + 80 || y < -80 || y > ch + 80) continue;
        const wide = (portal.kind === 'travel' ? 0.75 : 0.45) * s;
        const deep = Math.max(7, 0.28 * s * kz);
        const hot = hoveredPortalId === portal.id;
        ctx.fillStyle = hot ? 'rgba(247, 185, 85, 0.75)' : portal.kind === 'door' ? 'rgba(74, 52, 40, 0.45)' : 'rgba(201, 130, 74, 0.6)';
        ctx.beginPath();
        // The mat lies along the wall its door is in.
        const against = flush(flat);
        const [mw, md] = [wide / s, Math.max(0.28, 7 / (s * kz))];
        ctx.save();
        onFloor(ctx, raised(proj, up), spin);
        if (against) ctx.roundRect(flat.x - md, flat.z - mw, md * 2, mw * 2, 0.05);
        else ctx.roundRect(flat.x - mw, flat.z - md, mw * 2, md * 2, 0.05);
        ctx.restore();
        // Stairs show for themselves.
        if (portal.kind !== 'stairs' || hot) ctx.fill();
        nextPortalHits.push({
          x: x - wide,
          y: y - deep - (portal.kind === 'exit' ? 0 : 1.6 * s * ky),
          w: wide * 2,
          h: deep * 2 + (portal.kind === 'exit' ? 0 : 1.6 * s * ky),
          target: portal,
        });
        const named = portal.kind === 'exit' ? 'Go outside' : portal.label.replace(/^To /, '');
        const onIt = portal.kind === 'stairs' && zone.flights.some((f) => f.portalId === portal.id && progress(f, player.x, player.z) !== null);
        const hideGroundPortalInCut =
          activeCutWorldBoxes.length > 0 && portal.kind === 'travel' && (me.y - underfoot > 1.2 || /sewer|manhole/i.test(named));
        if (!onIt && !hideGroundPortalInCut && (street.door?.target !== portal.targetPlaceId || portal.kind !== 'travel'))
          labels.push({ text: named, x, y: portal.kind === 'travel' ? y + deep + 10 : y, accent: hot });
      }
      portalHits = nextPortalHits;

      if (lastTarget && !worldCtrl.getRide()) {
        const flat = turnPoint(lastTarget.x, lastTarget.z, turn);
        const to = spun(spin, flat.x, flat.z);
        ctx.save();
        ctx.setLineDash([5, 6]);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        const goal = projY(proj, lift(flat.x, flat.z), to.z);
        ctx.moveTo(projX(proj, me.x), projY(proj, me.y, me.z));
        ctx.lineTo(projX(proj, to.x), goal);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.ellipse(projX(proj, to.x), goal, s * 0.16, s * 0.16 * kz, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const ride = worldCtrl.getRide();
      const deck = ride?.spec.deck;
      if (ride && riding && deck) {
        // The hull under everyone's feet, and each thing on it in its own place among them.
        layDeck('ride', deck, ride.spec, { ...riding, y: ride.state.y ?? underfoot }, { spin: ride.state.spin ?? 0, inside: lookedInto(ride) });
      } else if (ride && riding) {
        const parts = rideParts(ride.spec);
        layers.push({
          ...solid({ x: riding.x, z: riding.z, w: 0.7, d: 0.7 }, 0, 1),
          // Whoever sits in a boat is seen over its far side.
          z: riding.z + (ride.spec.by === 'boat' ? -0.01 : 0.01),
          draw: () => paintPartsAt(ctx, parts, riding.x, underfoot, riding.z, riding.yawRad + (spin?.a ?? 0), proj, look),
        });
        if (ride.spec.motion === 'rowing' && !worldCtrl.angling) {
          const blades = oars(ride.spec.w, animElapsed, rowingPull(ride.state.speed));
          layers.push({
            ...solid({ x: riding.x, z: riding.z, w: 0.7, d: 0.7 }, 0, 1),
            z: riding.z + 0.02,
            draw: () => paintPartsAt(ctx, blades, riding.x, underfoot, riding.z, riding.yawRad + (spin?.a ?? 0), proj, look),
          });
        }
      }

      for (const stain of worldCtrl.getStains()) {
        const at = turnPoint(stain.x, stain.z, turn);
        // On the side of something, only when that side is the one being looked at.
        const n = stain.on ? NORMALS[stain.on] : null;
        const [faces, from] = [turnPoint(n?.x ?? 0, n?.z ?? 1, turn), turnPoint(0, 0, turn)];
        // The side walls of a room lean outwards here, and what is on them goes along.
        const room = n && !worldCtrl.isOutside && !spin ? turnBounds(worldCtrl.getZone().bounds, turn) : null;
        const side = Math.sign(from.x - faces.x) * (Math.abs(faces.x - from.x) > 0.5 ? 1 : 0);
        const leans = !!room && !!side && Math.abs(at.x - (side < 0 ? room.minX : room.maxX)) < 0.1;
        if (n && !leans && faces.z - from.z < 0.5) continue;
        const land = lift(at.x, at.z);
        const place = (p: { x: number; y: number; z: number }) => {
          const flat = turnPoint(p.x, p.z, turn);
          const q = spun(spin, flat.x, flat.z);
          const out = leans ? side * splayAt(proj, room!.minZ, flat.z) : 0;
          return { x: projX(proj, q.x + out), y: projY(proj, (n ? land : lift(flat.x, flat.z)) + p.y, q.z) };
        };
        const z = n ? at.z + 0.02 : at.z - stain.r - 0.1;
        layers.push({ ...solid({ x: at.x, z, w: stain.r * 2, d: 0.02 }, 0, n ? 2 : 0.02), z, draw: () => paintStain(ctx, stain, place) });
      }
      if (worldCtrl.fx.busy) settling = true;
      const blobs = worldCtrl.fx.blobs();
      if (blobs.length) {
        const place = (b: Blob) => {
          const flat = turnPoint(b.x, b.z, turn);
          const p = spun(spin, flat.x, flat.z);
          return { x: projX(proj, p.x), y: projY(proj, lift(flat.x, flat.z) + b.y, p.z), z: p.z };
        };
        const draw = (list: Blob[]) => () => fightFx2D(ctx, list, place, s, kz);
        for (const flat of [true, false]) {
          const some = blobs.filter((b) => !!b.flat === flat);
          if (!some.length) continue;
          const z = Math[flat ? 'min' : 'max'](...some.map((b) => turnPoint(b.x, b.z, turn).z)) + (flat ? -0.3 : 0.5);
          const mid = turnPoint(some[0]!.x, some[0]!.z, turn);
          layers.push({ ...solid({ x: mid.x, z, w: 0.4, d: 0.05 }, 0, flat ? 0.05 : 1.7), z, draw: draw(some) });
        }
      }

      const falling = !reducedMotionNow() && outside && !worldCtrl.diving ? snap.weatherId : undefined;
      const shower = falling === 'rain';
      const wetAt = (p: { x: number; y: number; z: number }) => {
        const flat = turnPoint(p.x, p.z, turn);
        const q = spun(spin, flat.x, flat.z);
        return { x: projX(proj, q.x), y: projY(proj, lift(flat.x, flat.z) + p.y, q.z) };
      };
      const skipWeather = (x: number, z: number) => open.underRoof(x, z);
      const [wideM, tallM] = [cw / s + 2, ch / s + 2];
      const patch = { wide: Math.min(40, wideM), deep: Math.min(28, Math.max(9, wideM * 0.6)), high: Math.min(16, Math.max(4, tallM)) };
      const weatherScale = perfPresets.profile.weatherScale;
      const rawRain =
        shower && weatherScale > 0
          ? rainAround(player, animElapsed, patch, Math.max(12, Math.round(Math.min(320, 90 + patch.wide * 11) * weatherScale)), skipWeather)
          : null;
      const rain = rawRain && keepDry(rawRain, wetAt, activeCutScreenBoxes);
      const rawFlakes =
        falling === 'snow' && weatherScale > 0
          ? snowAround(player, animElapsed, patch, Math.max(16, Math.round(Math.min(420, 120 + patch.wide * 14) * weatherScale)), skipWeather)
          : null;
      const flakes = rawFlakes && keepClear(rawFlakes, wetAt, activeCutScreenBoxes);
      if (flakes) settling = true;
      if (rain) {
        settling = true;
        const back = turnPoint(me.x, me.z, turn).z - patch.deep;
        layers.push({ ...solid({ x: me.x, z: back, w: 0.4, d: 0.05 }, 0, 0.05), z: back, draw: () => paintRings(ctx, rain.rings, wetAt, s, kz) });
      }

      // Arrows, each at its own depth.
      for (const rod of worldCtrl.getRods()) {
        const place = (p: { x: number; y: number; z: number }) => {
          const flat = turnPoint(p.x, p.z, turn);
          const q = spun(spin, flat.x, flat.z);
          return { x: projX(proj, q.x), y: projY(proj, lift(flat.x, flat.z) + p.y, q.z) };
        };
        const mid = turnPoint(rod.b.x, rod.b.z, turn);
        const { z } = spun(spin, mid.x, mid.z);
        layers.push({
          ...solid({ x: mid.x, z, w: 0.1, d: 0.05 }, 0, 0.1),
          z,
          draw: () => paintRods(ctx, [{ ...rod, r: rod.r * 1.4 }], place, s, Math.max(0.8, s * 0.007)),
        });
      }

      const illustration = illustrationForFlatStyle('auto', art.render);
      const bodyShape = chibiShape(art.render.body?.shape, chibi);
      const body2D = body2DOf(bodyShape);
      const nextHits: WorldActorHit2D[] = [];
      const actorLabels: { actor: WorldStageActor; px: number; y: number; selected: boolean }[] = [];
      const tAct0 = perfProfiler.begin('2d.actors');
      const cast = resolveWorldStage2DSideActors(
        snap.actors,
        {
          stageWidth: cw,
          stageHeight: ch,
          figureH,
          figureM: 1.72,
          turned: (x, z) => turnPoint(x, z, turn),
          turnRad: (turn * Math.PI) / 2,
          toScreen: (x, y, z) => {
            const p = spun(spin, x, z);
            return { x: projX(proj, p.x), y: projY(proj, y, p.z) };
          },
        },
        drawDt,
        zone.room.id,
      );
      if (cast.some((c) => c.projected)) settling = true;
      for (const { actor: sourceActor, bodyLoop: stance, projected } of cast) {
        const { rig, actorArt, actorIllustration, actorRenderStyleId, forceRegular } = actorVisual2D(sourceActor, illustration);
        const regular = rig && 'style' in rig ? rig : null;
        const custom = rig && 'look' in rig ? rig : null;
        const homePrivacy2d =
          sourceActor.isPlayer && session.game
            ? resolvePrivacyWearForHome(
                homeLiveOf(session.game.world, session.game.player.id),
                activeWear,
                session.game.player.age,
                adultAllowed,
                getPrivacyMosaic() === 'on',
              )
            : null;
        const baseActor = regular ? { ...sourceActor, palette: regularPalette(sourceActor.palette, regular.details) } : sourceActor;
        const actor =
          homePrivacy2d &&
          (homePrivacy2d.barefoot ||
            homePrivacy2d.mosaic ||
            homePrivacy2d.bedAttire === 'pajamas' ||
            homePrivacy2d.bedAttire === 'underwear' ||
            homePrivacy2d.forceSwimsuit ||
            homePrivacy2d.dressState !== baseActor.palette.dressState)
            ? {
                ...baseActor,
                palette: {
                  ...baseActor.palette,
                  dressState: homePrivacy2d.dressState,
                  ...(homePrivacy2d.barefoot ? { shoeLayer: 'removed', shoeStyle: 'barefoot' } : {}),
                  ...(homePrivacy2d.bedAttire === 'pajamas'
                    ? { topStyle: 'pajamas', bottomStyle: 'pajama-pants', top: '#4f6d9a', bottom: '#3f5a82' }
                    : {}),
                  ...(homePrivacy2d.forceSwimsuit
                    ? {
                        underwearTop:
                          baseActor.palette.underwearTop && baseActor.palette.underwearTop !== 'none' ? baseActor.palette.underwearTop : 'swim-top',
                        underwearBottom: baseActor.palette.underwearBottom ?? 'one-piece',
                        underwearColor: baseActor.palette.skin,
                      }
                    : {}),
                },
              }
            : baseActor;
        const actorStyle = regular?.style ?? actorArt;
        const actorChibi = rig || forceRegular ? 0 : chibi;
        const physScale = !custom && actor.physicalHeightM !== undefined ? Math.max(0.55, Math.min(2.2, actor.physicalHeightM / 1.7)) : 1;
        const hasPhysScale = Math.abs(physScale - 1) >= 0.015;
        const tall = custom
          ? (figureH * custom.height) / 1.68
          : regular
            ? ((figureH * regular.height) / 1.68) * (hasPhysScale ? physScale : 1)
            : hasPhysScale
              ? figureH * physScale
              : defaultTall;
        const on = actor.rides?.spec;
        if (on?.seatY === null) continue;
        const at = spun(spin, actor.x, actor.z);
        const ax = projX(proj, at.x);
        // In the water, only what is above it shows. Figures aren't foreshortened, so they sink by their own height.
        const under = isUnder(actor);
        const loose = actor.motion === 'drifting';
        const waterline = actor.water === undefined || under ? null : projY(proj, actor.water, at.z);
        const approachingAct = actor.isPlayer ? worldCtrl.isApproachingAct() : false;
        const kLive = actor.isPlayer && session.game ? kitchenLiveOf(session.game.world, session.game.player.id) : null;
        const kReach =
          actor.isPlayer && act && perch && !approachingAct && session.game && kLive
            ? kitchenReachOf(session.game, session.game.player.id, {
                surfaceHeightM: kLive.stage === 'fridge' ? 0.96 : Math.min(1.05, perch.on?.surface ?? 0.91),
                isChibiView: Boolean(custom) || (!rig && !forceRegular && actorChibi > 0.5),
              })
            : null;
        const stoolLiftM = kReach?.usingStepStool ? kReach.liftM : 0;
        const duckShift = actor.ducking ? 0.12 * s * ky : 0;
        const feet =
          (waterline === null
            ? projY(proj, actor.y, at.z)
            : waterline + tall * (0.76 - 0.08 * chibi) * Math.min(1, (actor.water! - actor.y) / AFLOAT)) +
          duckShift -
          stoolLiftM * s * ky;
        const above = Math.max(0, actor.y - actor.floorY);
        const rise = Math.max(0, actor.y - (outside ? lift(actor.x, actor.z) : 0));
        // Someone else on the stairs goes out of sight behind the floor, or the ceiling.
        const stepped = !outside && !actor.isPlayer && !over ? lift(actor.x, actor.z) : 0;
        const floorLine = stepped < -0.02 && seen.plan ? nearEdge(turnPlan(seen.plan, turn), actor.x, actor.z, proj, spin) : null;
        const ceiling = stepped > 0.9 ? projY(proj, roomWallH, lies.z - lies.d / 2) : null;
        const land = projY(proj, actor.floorY, at.z);
        // In a boat, its near side hides the legs.
        const hull = on?.by === 'boat' && !on.deck ? on : null;
        const broad = hull
          ? Math.min(0.75, (hull.w * 0.45) / Math.max(0.2, Math.abs(Math.sin(actor.yawRad + (spin?.a ?? 0) + (turn * Math.PI) / 2))))
          : 0;
        const rim = hull ? projY(proj, (actor.isPlayer ? underfoot : lift(actor.x, actor.z)) + 0.4, at.z + broad) : null;
        const away = fartherIds.has(actor.id);
        const aboardOf = actor.rides?.at && carried.find((q) => Math.hypot(q.x - actor.x, q.z - actor.z) < q.r);
        if (ax < -figureH || ax > cw + figureH || feet < -20 || feet > ch + figureH || (outside && landEnds && at.z < zEnd)) continue;
        const selected = actor.id === selectedNpcId;
        const facesDeg = figureYawDeg(tilted, actor.yawRad + (spin?.a ?? 0), !lean);
        const wantDeg = actor.fallen && !actor.limp ? lyingYawDeg(facesDeg) : facesDeg;
        const hadDeg = facings.get(actor.id);
        let yawDeg = wantDeg;
        if (hadDeg !== undefined && !actor.limp && !reducedMotionNow()) {
          const off = ((((wantDeg - hadDeg) % 360) + 540) % 360) - 180;
          if (Math.abs(off) > 0.5) {
            yawDeg = hadDeg + off * (1 - Math.exp(-drawDt * 13));
            settling = true;
          }
          yawDeg = (((yawDeg % 360) + 540) % 360) - 180;
        }
        facings.set(actor.id, yawDeg);
        const above2D = { yawDeg, kz: Math.min(1, kz) };
        if (under && backShows(above2D)) yawDeg += 180;
        const gait = onFoot(actor, stance, above) ? walked(actor, drawDt, rig?.body.leg ?? body2D?.leg) : null;
        if (!gait) gaits.delete(actor.id);
        if ((gaits.get(actor.id)?.gait.move ?? 0) > 0.01) settling = true;
        // Hips on the saddle, however long this figure's legs are.
        const seated = !!on?.motion && !on.deck;
        const homeRest2d = actor.isPlayer && session.game ? homeLiveOf(session.game.world, session.game.player.id) : null;
        const isStallRest2d = Boolean(
          homeRest2d?.domain === 'grooming' &&
          (homeRest2d.groomingActivity === 'shower' || homeRest2d.groomingActivity === 'bath' || homeRest2d.groomingActivity === 'toilet'),
        );
        const isRestLive2d = Boolean(actor.isPlayer && act && (homeRest2d?.domain === 'bed' || homeRest2d?.domain === 'couch' || isStallRest2d));
        const isLyingAct = Boolean(actor.isPlayer && act && perch?.posture === 'lie' && !isRestLive2d);
        const rawLoop2d = isRestLive2d
          ? ((homeRest2d!.restPose ??
              (homeRest2d!.domain === 'bed'
                ? 'lying-reclined'
                : isStallRest2d
                  ? homeRest2d!.groomingActivity === 'bath'
                    ? 'lying-reclined'
                    : homeRest2d!.groomingActivity === 'toilet'
                      ? 'seated'
                      : 'idle'
                  : 'seated')) as typeof stance)
          : isLyingAct
            ? ('sleeping' as const)
            : on?.prop === 'bike'
              ? ('seated' as const)
              : stance;
        const bodyLoop =
          homeRest2d?.domain === 'couch' && rawLoop2d === 'lying-reclined'
            ? (((homeRest2d.lieStyle ?? 'supine-sprawl') === 'curled-side' ? 'couch-side' : 'couch-sprawl') as typeof stance)
            : homeRest2d?.domain === 'grooming' &&
                homeRest2d.groomingActivity === 'bath' &&
                rawLoop2d === 'lying-reclined' &&
                perch?.on?.kind !== 'bath'
              ? ('idle' as typeof stance)
              : rawLoop2d;
        const couchLie2d = Boolean(actor.isPlayer && homeRest2d?.domain === 'couch' && (bodyLoop === 'couch-side' || bodyLoop === 'couch-sprawl'));
        const bedLie2d = Boolean(
          actor.isPlayer &&
          homeRest2d?.domain === 'bed' &&
          (bodyLoop === 'lying' || bodyLoop === 'lying-reclined' || bodyLoop === 'sleeping' || bodyLoop === 'stretching') &&
          perch?.on,
        );
        const bathSoak2d = Boolean(
          actor.isPlayer &&
          homeRest2d?.domain === 'grooming' &&
          homeRest2d.groomingActivity === 'bath' &&
          bodyLoop === 'lying-reclined' &&
          perch?.on?.kind === 'bath',
        );
        const isHorizRest2d = couchLie2d || bedLie2d || bathSoak2d;
        const horizYawDegFallback =
          ((((((actor.yawRad + (spin?.a ?? 0) + (couchLie2d ? Math.PI / 2 : bathSoak2d ? -Math.PI / 2 : 0)) * 180) / Math.PI) % 360) + 540) % 360) -
          180;
        const camPitchDegFallback = (Math.atan2(kz, Math.max(0.01, ky)) * 180) / Math.PI;
        const restPitchDegFallback = isHorizRest2d
          ? camPitchDegFallback
          : isRestLive2d
            ? Math.min(28, Math.max(6, camPitchDegFallback * 0.45))
            : undefined;
        const shaped = (joints: JointWorldMap) =>
          custom
            ? chibiPose(joints, custom, !!gait, actor.hands)
            : regular
              ? regularPose(joints, regular.body, !!gait, actor.hands)
              : reshapeJoints(joints, body2D);
        const posed =
          under || loose
            ? swimBody(shaped(jointsFromPose(actor.pose)), actor, above2D)
            : actor.held && !isRestLive2d
              ? shaped(actor.fight?.body.joints ?? jointsFromPose(actor.pose))
              : actor.adrift && !actor.fight
                ? shaped(adriftBody(actor.id, animElapsed).joints)
                : gait
                  ? shaped(gait)
                  : actor.fallen
                    ? shaped(actor.limp ?? (fallenJoints(fallsForward(actor.id)) as unknown as JointWorldMap))
                    : couchLie2d
                      ? shaped(couchLieJoints(homeRest2d?.lieStyle ?? 'supine-sprawl') as unknown as JointWorldMap)
                      : bedLie2d
                        ? shaped(bedLieJoints(bodyLoop as 'lying' | 'lying-reclined' | 'sleeping' | 'stretching') as unknown as JointWorldMap)
                        : bathSoak2d
                          ? shaped(bathSoakJoints() as unknown as JointWorldMap)
                          : custom && !isRestLive2d
                            ? shaped(jointsFromPose(actor.pose))
                            : null;
        const actorRepMode = !rig && !forceRegular && actorChibi > 0.5 ? 'chibi' : 'anime';
        const actorFigureH = hasPhysScale ? (figureH * physScale) / (actorRepMode === 'chibi' && !posed && !bodyShape ? 0.78 : 1) : figureH;
        const figure = (groundY = feet) =>
          evaluateRig2DFrame({
            actorId: actor.id,
            pose: isRestLive2d ? (BUILTIN_POSES['studio-stand'] ?? actor.pose) : actor.pose,
            palette: actor.palette,
            stageWidth: cw,
            stageHeight: ch,
            centerX: ax,
            groundY,
            figureHeightPx: actorFigureH,
            yawDeg: isHorizRest2d ? horizYawDegFallback : isRestLive2d && bodyLoop === 'kneel-back' ? ((yawDeg + 180 + 540) % 360) - 180 : yawDeg,
            pitchDeg: restPitchDegFallback,
            representationMode: actorRepMode,
            showVitalsFx: true,
            elapsedSeconds: animElapsed,
            animationState: { bodyLoop, seatLegs: actor.isPlayer ? (homeRest2d?.seatLegs ?? 'relaxed') : 'relaxed' },
            body: custom ? undefined : (regular?.shape ?? (forceRegular ? undefined : bodyShape)),
            ...(posed ? { liveJoints3D: posed, stageMetres: true } : {}),
          });
        const standing = (() => {
          if (isHorizRest2d) return figure(projY(proj, actor.floorY + (perch?.on?.surface ?? 0.47) + (bathSoak2d ? 0.04 : 0), at.z));
          if (isRestLive2d && homeRest2d?.domain === 'grooming' && homeRest2d.groomingActivity === 'shower' && perch?.on) {
            return figure(projY(proj, actor.floorY + perch.on.surface, at.z));
          }
          const baseFig = figure();
          const [lThigh, rThigh] = [baseFig.bones.lThigh, baseFig.bones.rThigh];
          if (seated && lThigh && rThigh) {
            return figure(feet + projY(proj, actor.y + HIP_HEIGHT, at.z) - (lThigh.start.y + rThigh.start.y) / 2);
          }
          return baseFig;
        })();
        const targeted = projected ? applyProjectedHandTargetsToRig2DFrame(standing, projected) : standing;
        const frame = custom ? fitChibi(targeted, custom) : targeted;
        if (intoHands(actor, frame.joints, feet, Math.cos((yawDeg * Math.PI) / 180), custom ? SHORT_ARMS : 1)) settling = true;
        if (regular && (!actor.palette.dressState || actor.palette.dressState === 'clothed')) frame.tailoredWaist = regular.body.waist;
        const actorCut =
          !away && cutawayEntries.length
            ? cutawayEntries.find(
                (e) =>
                  Math.abs(actor.x - e.o.x) <= e.o.w / 2 + 0.15 &&
                  Math.abs(actor.z - e.o.z) <= e.o.d / 2 + 0.15 &&
                  actor.y < e.o.y + (e.cutLevel + 1) * e.storeyH + 0.5,
              )
            : undefined;
        (away ? farLayers : actorCut ? actorCut.indoorActors : layers).push({
          ...solid({ x: actor.x, z: actor.z, w: 0.3, d: 0.3 }, rise, 1.7),
          // Over a roof, they are in front of the whole house and not just the part behind them.
          z: aboardOf
            ? actor.z + aboardOf.later
            : away
              ? at.z - past!.z
              : rise > (outside ? 0.3 : 0.02)
                ? overTops(actor.x, actor.z, actor.y)
                : actor.z,
          draw: () => {
            ctx.save();
            if (floorLine !== null || ceiling !== null) {
              ctx.beginPath();
              ctx.rect(0, ceiling ?? 0, cw, (floorLine ?? ch) - (ceiling ?? 0));
              ctx.clip();
              ctx.save();
            }
            if (rim !== null) {
              ctx.save();
              ctx.beginPath();
              ctx.rect(0, 0, cw, rim);
              ctx.clip();
            }
            if (waterline !== null) {
              // Their own shape shows dimly under the surface, and rings spread where they break it.
              const [rx, ry] = [0.34 * s, Math.max(3, 0.34 * s * Math.min(1, kz))];
              ctx.fillStyle = 'rgba(24, 62, 88, 0.3)';
              ctx.beginPath();
              ctx.ellipse(ax, waterline, rx, ry, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.strokeStyle = 'rgba(240, 250, 255, 0.75)';
              ctx.lineWidth = Math.max(1, 0.025 * s);
              ctx.stroke();
              ctx.save();
              ctx.beginPath();
              ctx.rect(0, 0, cw, waterline);
              ctx.ellipse(ax, waterline, rx * 0.8, Math.min(ry * 0.8, rx * 0.3), 0, 0, Math.PI);
              ctx.clip();
              ctx.save();
            } else if (rim === null && !loose) {
              ctx.fillStyle = 'rgba(20, 14, 18, 0.28)';
              ctx.beginPath();
              const small = 1 / (1 + above * 0.12);
              ctx.globalAlpha = Math.max(0.35, small);
              ctx.ellipse(
                ax,
                land,
                (actor.fallen ? 0.85 : 0.27) * s * small,
                Math.max(4, 0.17 * s * Math.min(1, kz + 0.1)) * small,
                0,
                0,
                Math.PI * 2,
              );
              ctx.fill();
              ctx.globalAlpha = 1;
              const ring = selected ? 1 : actor.isPlayer && !on?.air ? Math.max(0, Math.min(1, (tilted - 0.2) * 5)) : 0;
              if (ring > 0) {
                ctx.globalAlpha = ring;
                ctx.strokeStyle = actor.isPlayer ? '#f59e0b' : '#fde68a';
                ctx.lineWidth = 2.4;
                ctx.stroke();
              }
              ctx.restore();
            }
            const { rWrist, lWrist } = frame.joints;
            const gear =
              actor.fight && rWrist && lWrist
                ? fightGear2D(
                    ctx,
                    actor.fight.body,
                    actor.fight.stance,
                    { grip: rWrist, strap: lWrist },
                    { yawDeg, ppm: rig ? frame.pxPerMetre : (figureH * (1 - 0.3 * chibi)) / 1.68, above: Math.min(1, kz) },
                  )
                : null;
            const lost = lostLimbs2D(frame, actor.palette, tall);
            lost?.behind(ctx);
            gear?.behind();
            const tool = hasTool(actor.motion) && rWrist && waterline === null ? actor.motion : null;
            const ppm = rig ? frame.pxPerMetre : (figureH * (1 - 0.3 * chibi)) / 1.68;
            const yawed = (yawDeg * Math.PI) / 180;
            const swingTool = () =>
              tool &&
              paintRods(
                ctx,
                toolRods(tool, animElapsed, { x: rWrist!.x / ppm, y: -rWrist!.y / ppm, z: 0 }, yawed),
                (p) => ({ x: p.x * ppm, y: -p.y * ppm }),
                ppm,
                Math.max(0.8, s * 0.007),
              );
            if (Math.cos(yawed) < -0.3) swingTool();
            const spriteStyleKey = `${activeRenderStyle.id}|${chibi > 0.5 ? 1 : 0}|${dpr.toFixed(1)}`;
            if (spriteStyleKey !== lastSpriteStyleKey) {
              npcSpriteCache.clear();
              lastSpriteStyleKey = spriteStyleKey;
            }
            const canCacheSprite =
              perfPresets.profile.cacheIdle2DActors &&
              !actor.isPlayer &&
              actor.locomotion === 'idle' &&
              !projected &&
              !actor.fight &&
              !tool &&
              waterline === null &&
              !lost &&
              !under &&
              !loose &&
              !actor.fallen &&
              typeof document !== 'undefined';
            if (canCacheSprite) {
              const sk = `${actor.id}|${actorRenderStyleId}|${forceRegular ? 'reg' : ''}|${rig?.key ?? ''}|${actor.palette.dressState ?? 'clothed'}|${actor.pose}|${Math.round(yawDeg / 15)}|${Math.round(figureH / 4)}|${bodyLoop}|${actor.age ?? 0}|${actor.palette.skin ?? ''}|${actor.palette.hair ?? ''}|${actor.palette.top ?? ''}|${actor.palette.bottom ?? ''}`;
              let cachedSprite = npcSpriteCache.get(sk);
              if (cachedSprite) {
                npcSpriteCache.delete(sk);
                npcSpriteCache.set(sk, cachedSprite);
                perfProfiler.count('actorCacheHits', 1);
                ctx.drawImage(cachedSprite.canvas, ax - cachedSprite.ox, feet - cachedSprite.oy, cachedSprite.w, cachedSprite.h);
              } else {
                perfProfiler.count('actorCacheMisses', 1);
                const sw = Math.max(48, Math.ceil(figureH * 1.45));
                const sh = Math.max(64, Math.ceil(figureH * 1.45));
                const ox = sw * 0.5;
                const oy = sh * 0.88;
                const offC = document.createElement('canvas');
                offC.width = Math.ceil(sw * dpr);
                offC.height = Math.ceil(sh * dpr);
                const offCtx = offC.getContext('2d');
                if (offCtx) {
                  offCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
                  offCtx.translate(ox - ax, oy - feet);
                  paintRigActor(
                    offCtx,
                    frame,
                    {
                      actorId: actor.id,
                      label: actor.shortName,
                      pose: actor.pose,
                      palette: actor.palette,
                      actorAge: actor.age,
                      yawDeg,
                      illustration: actorIllustration,
                      animationState: { bodyLoop },
                    },
                    actorStyle,
                    1,
                  );
                  cachedSprite = { canvas: offC, w: sw, h: sh, ox, oy };
                  if (npcSpriteCache.size >= 32) {
                    const oldest = npcSpriteCache.keys().next().value;
                    if (oldest !== undefined) npcSpriteCache.delete(oldest);
                  }
                  npcSpriteCache.set(sk, cachedSprite);
                  ctx.drawImage(offC, ax - ox, feet - oy, sw, sh);
                } else {
                  paintRigActor(
                    ctx,
                    frame,
                    {
                      actorId: actor.id,
                      label: actor.shortName,
                      pose: actor.pose,
                      palette: actor.palette,
                      actorAge: actor.age,
                      yawDeg,
                      illustration: actorIllustration,
                      animationState: { bodyLoop },
                    },
                    actorStyle,
                    1,
                  );
                }
              }
            } else {
              paintRigActor(
                ctx,
                frame,
                {
                  actorId: actor.id,
                  label: actor.shortName,
                  pose: actor.pose,
                  palette: actor.palette,
                  actorAge: actor.age,
                  yawDeg,
                  illustration: actorIllustration,
                  animationState: { bodyLoop },
                },
                actorStyle,
                1,
              );
            }
            lost?.front(ctx);
            gear?.front();
            if (homePrivacy2d?.mosaic) {
              const jH = frame.joints.hips;
              const jC = frame.joints.chest ?? frame.joints.neck;
              if (jH && jC) {
                const mW = Math.max(20, frame.hipWidthPx * 1.12);
                const mH = Math.max(44, Math.abs(jH.y - jC.y) * 1.55 + frame.hipWidthPx * 0.78);
                const mX = (jH.x + jC.x) / 2 - mW / 2;
                const mY = Math.min(jH.y, jC.y) + Math.abs(jH.y - jC.y) * 0.04;
                const cols = 6;
                const rows = 8;
                const cwCell = mW / cols;
                const chCell = mH / rows;
                const mTick = Math.floor(animElapsed * 4);
                const mCols = ['#d8b4a0', '#c99f89', '#e2c5b3', '#9aa9bf', '#7f8fa6', '#b89482'];
                ctx.save();
                ctx.globalAlpha = 0.94;
                for (let my = 0; my < rows; my++) {
                  for (let mx = 0; mx < cols; mx++) {
                    if ((mx === 0 || mx === cols - 1) && (my === 0 || my === rows - 1)) continue;
                    const h = Math.abs(Math.imul((mx * 73856093) ^ (my * 19349663) ^ (mTick * 83492791), 2654435761)) >>> 0;
                    ctx.fillStyle = mCols[h % mCols.length]!;
                    ctx.fillRect(mX + mx * cwCell, mY + my * chCell, cwCell + 0.5, chCell + 0.5);
                  }
                }
                ctx.restore();
              }
            }
            if (Math.cos(yawed) >= -0.3) swingTool();
            if (waterline !== null) {
              ctx.restore();
              ctx.restore();
            }
            if (rim !== null) ctx.restore();
            if (floorLine !== null || ceiling !== null) ctx.restore();
          },
        });
        if (actor.isPlayer && act && perch) {
          const joints = shaped(jointsFromPose(act.pose));
          const k = figureH / (1.68 * s);
          const facing = ((Math.round(actor.yawRad / (Math.PI / 2)) % 4) + 4) % 4;
          // Things are drawn square to the view, so turn the hands by whatever the body is off by.
          const off = (yawDeg * Math.PI) / 180 - (facing * Math.PI) / 2;
          const hand = (v: { x: number; y: number; z: number }) => ({
            x: (v.x * Math.cos(off) + v.z * Math.sin(off)) * k,
            y: v.y * k,
            z: (v.z * Math.cos(off) - v.x * Math.sin(off)) * k,
          });
          const props = actProps(act, { l: hand(joints.lWrist!), r: hand(joints.rWrist!) }, perch, animElapsed);
          // Figures stand upright whatever the view, and so does what they hold.
          const upright = { ...proj, ky: 1, kz: 0.15, oy: feet - at.z * s * 0.15 };
          const worktop = (foot: { x: number; z: number; w: number; d: number }) => {
            const { z, d } = turnBox(foot, turn);
            return z + d / 2;
          };
          if (stoolLiftM > 0.02) {
            const h = stoolLiftM;
            const stoolParts = [
              { s: 'box' as const, x: 0, y: h - 0.036, z: 0, w: 0.44, h: 0.036, d: 0.34, c: '#b9854f' },
              { s: 'box' as const, x: -0.18, y: 0, z: -0.13, w: 0.042, h: Math.max(0.06, h - 0.03), d: 0.042, c: '#7c5333' },
              { s: 'box' as const, x: 0.18, y: 0, z: -0.13, w: 0.042, h: Math.max(0.06, h - 0.03), d: 0.042, c: '#7c5333' },
              { s: 'box' as const, x: -0.18, y: 0, z: 0.13, w: 0.042, h: Math.max(0.06, h - 0.03), d: 0.042, c: '#7c5333' },
              { s: 'box' as const, x: 0.18, y: 0, z: 0.13, w: 0.042, h: Math.max(0.06, h - 0.03), d: 0.042, c: '#7c5333' },
            ];
            layers.push({
              ...solid({ x: actor.x, z: actor.z, w: 0.44, d: 0.34 }, h, 0.3),
              z: actor.z - 0.01,
              draw: () => paintParts(ctx, stoolParts, at.x, 0, at.z, proj, look),
            });
          }
          // Held in front of the body, unless its back is to us.
          layers.push({
            ...solid({ x: actor.x, z: actor.z + (facing === 2 ? -0.2 : 0.2), w: 0.1, d: 0.1 }, 0.5, 1),
            z: actor.z + (facing === 2 ? -0.02 : 0.04),
            draw: () => paintParts(ctx, turnParts(props.held, facing), at.x, 0, at.z, upright, look),
          });
          if (perch.on && props.worktop.length)
            layers.push({
              ...solid(turnBox(perch.on.foot, turn), perch.on.surface, 0.3),
              z: worktop(perch.on.foot) + 0.002,
              draw: () => paintPartsAt(ctx, props.worktop, at.x, 0, at.z, perch.on!.yaw + turn * (Math.PI / 2) + off, proj, look),
            });
          else if (props.worktop.length)
            layers.push({
              ...solid({ x: actor.x, z: actor.z + (facing === 2 ? -0.35 : 0.35), w: 0.5, d: 0.4 }, 0.85, 0.3),
              z: actor.z + (facing === 2 ? -0.03 : 0.05),
              draw: () => paintParts(ctx, turnParts(props.worktop, facing), at.x, 0, at.z, proj, look),
            });
        }
        const headY = frame.joints.head?.y ?? feet - tall * 0.8;
        if (away) continue;
        const spot = unturnPoint(actor.x, actor.z, turn);
        if (!actor.isPlayer && worldCtrl.behindWalls(spot.x, spot.z, actor.y)) continue;
        actorLabels.push({ actor, px: ax, y: Math.max(46, headY - (frame.headRadiusPx || 14) - 13), selected });
        nextHits.push({
          id: actor.id,
          kind: actor.kind,
          x: ax,
          y: feet - tall * 0.48,
          radiusX: Math.max(20, figureH * 0.26),
          radiusY: Math.max(30, tall * 0.54),
        });
      }
      actorHits = nextHits;
      perfProfiler.end('2d.actors', tAct0);
      perfProfiler.setCounter('actorsVisible', actorLabels.length);
      const tSort0 = perfProfiler.begin('2d.sort');
      perfProfiler.setCounter('layersSorted', layers.length);
      if (farLayers.length)
        beyondCut(() => {
          for (const l of farLayers.sort((p, q) => p.z - q.z)) l.draw();
          // Away from the stairs, that storey is in the dark.
          ctx.globalAlpha = 1 - beyond!.lit;
          ctx.fillStyle = '#1b1a24';
          ctx.fillRect(0, 0, cw, ch);
        });
      let tDrawWorld0 = 0;
      if (spin) {
        // What hangs overhead comes last, base floors & lower-storey cutaway shells/slabs come first (strict z order);
        // the active storey and outdoor objects sort by what is really in front.
        const [sx, sz] = [spin.sin > 0 ? -1 : 1, spin.cos < 0 ? -1 : 1];
        const standing = layers.filter((l) => l.z > -1e3 && l.z < 1e6);
        const orderedStanding = orderFrom(
          standing.map(({ solid, draw }) => ({ ...solid, draw })),
          sx,
          sz,
        );
        perfProfiler.end('2d.sort', tSort0);
        tDrawWorld0 = perfProfiler.begin('2d.world');
        beginModelSheetFrame(1);
        try {
          for (const l of layers.filter((l) => l.z <= -1e3).sort((p, q) => p.z - q.z)) l.draw();
          for (const l of orderedStanding) {
            // Whatever is small enough to stand among the corn has the rows behind it drawn first.
            if (corn.length) {
              const b = spunBox(spin, l);
              const behind = b.z - (l.w > 3 || l.d > 3 ? b.d / 2 : 0);
              while (corn.length && corn[0]!.z < behind) corn.shift()!.draw();
            }
            l.draw();
          }
          for (const row of corn) row.draw();
          for (const l of layers) if (l.z >= 1e6) l.draw();
        } finally {
          if (endModelSheetFrame()) settling = true;
        }
      } else {
        const sortedAll = [...layers, ...corn].sort((p, q) => p.z - q.z);
        perfProfiler.end('2d.sort', tSort0);
        tDrawWorld0 = perfProfiler.begin('2d.world');
        beginModelSheetFrame(1);
        try {
          for (const l of sortedAll) l.draw();
        } finally {
          if (endModelSheetFrame()) settling = true;
        }
      }
      perfProfiler.end('2d.world', tDrawWorld0);
      if (cleared.size > 1500) cleared.clear();
      if (street.build.active && street.build.cursor && outside) {
        const cur = street.build.cursor;
        const flat = turnPoint(cur.at.x, cur.at.z, turn);
        const at = spun(spin, flat.x, flat.z);
        const yaw = spin?.a ?? 0;
        ctx.save();
        if (cur.draftParts.length) {
          ctx.globalAlpha = 0.45;
          paintPartsAt(ctx, cur.draftParts, at.x, cur.at.groundY, at.z, yaw, proj, look);
        }
        if (cur.previewParts.length) {
          ctx.globalAlpha = 0.72;
          paintPartsAt(ctx, cur.previewParts, at.x, cur.at.groundY, at.z, yaw, proj, look);
        }
        ctx.restore();
      }
      const dark = !!seen.plan?.theme.dark;
      const darkness = (dark ? 1 - over : 0) + (beyond?.zone.plan?.theme.dark ? over : 0);
      // In a cave you see by the light you carry.
      if (darkness > 0) lamps.push({ x: projX(proj, me.x), y: projY(proj, me.y + 0.9, me.z), r: 4.4 * s });
      if (rain) paintRain(ctx, rain.drops, wetAt, Math.max(0.8, s * 0.011), lit);
      if (flakes) paintSnow(ctx, flakes, wetAt, s, lit);
      if (darkness < 1) paintNight(ctx, cw, ch, lit, (outside ? 0.55 * (1 - 0.8 * gaze) : 0.2) * (1 - darkness), lamps);
      if (darkness > 0) paintDark(ctx, cw, ch, lamps, darkness);

      const tPost0 = perfProfiler.begin('2d.post');
      applyWorldStyleFinish2D(canvasEl, snap.renderStyle.surface.overlayPass, cw, ch, chibi > 0.5 ? 'chibi' : 'auto');
      perfProfiler.end('2d.post', tPost0);

      // Render crisp text labels AFTER pixel/style finish so labels stay readable in pixel-art modes.
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (act || partner) labels.length = 0;
      const active = !act && !partner && stationHits.find((h) => h.target.id === (hoveredStationId ?? nearestStation?.id));
      if (active) labels.push({ text: active.target.label, x: active.x + active.w / 2, y: Math.max(56, active.y - 12), accent: true });
      const liveCurDraw = session.game ? liveInteractionOf(session.game.world, session.game.player.id) : null;
      const pHitDraw = actorHits.find((h) => h.kind === 'player');
      if (liveCurDraw && pHitDraw) {
        const spots: StationHotspot2D[] = compute2DStationHotspots(session.game, liveCurDraw, { x: pHitDraw.x, y: pHitDraw.y });
        for (const sp of spots) {
          ctx.save();
          ctx.strokeStyle = sp.id === hoveredLiveSpotId ? '#fde047' : 'rgba(240, 196, 106, 0.72)';
          ctx.lineWidth = sp.id === hoveredLiveSpotId ? 2.5 : 1.6;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.roundRect(sp.x, sp.y, sp.w, sp.h, 8);
          ctx.stroke();
          ctx.restore();
          labels.push({ text: sp.label, x: sp.x + sp.w / 2, y: Math.max(56, sp.y - 10), accent: sp.id === hoveredLiveSpotId });
        }
      }
      ctx.save();
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const l of labels) {
        const tw = ctx.measureText(l.text).width + 14;
        ctx.fillStyle = l.accent ? 'rgba(245, 158, 11, 0.96)' : 'rgba(20, 22, 29, 0.82)';
        ctx.beginPath();
        // One at the edge of the picture stays readable.
        const lx = l.x < 0 || l.x > cw ? l.x : Math.max(tw / 2 + 4, Math.min(cw - tw / 2 - 4, l.x));
        ctx.roundRect(lx - tw / 2, l.y - 9, tw, 18, 9);
        ctx.fill();
        ctx.fillStyle = l.accent ? '#14161d' : '#fde6b8';
        ctx.fillText(l.text, lx, l.y + 0.5);
      }
      ctx.restore();
      for (const al of actorLabels) drawActorLabel(ctx, al.actor, al.px, al.y, al.selected);
      heads = new Map(actorLabels.map((al) => [al.actor.isPlayer ? session.game!.player.id : al.actor.id, { x: al.px, y: al.y - 12 }]));
      bubbles?.place((who) => heads.get(who) ?? null, cw, ch);
      lastDrawMs = nowMs;
      lastCostMs = performance.now() - drawT0;
      perfProfiler.endFrame(frameDtMs, lastCostMs);
    };
    rafId = requestAnimationFrame(loop);
  });

  let forgetUnplaced = () => {};
  onDestroy(() => {
    ui.photoMode = false;
    forgetUnplaced();
    street.arrange.leave(worldCtrl);
    unsubPerfPresets2D?.();
    unsubChoreo?.();
    unregChoreoProbe?.();
    cancelAnimationFrame(rafId);
    shell.free();
    shellBeyond.free();
    groundCache.dispose();
    clearNpcSprites?.();
    clearBldgSprites?.();
    glRenderer?.dispose();
    glRenderer = null;
    street.record();
  });
</script>

<svelte:window onkeydown={onKeyDown} onkeyup={onKeyUp} onblur={clearHeldKeys} onpointermove={(e) => street.pointAt(e)} />

<section
  class="topdown-stage"
  class:photo-mode-active={photoMode}
  aria-label={preset.label}
  data-testid={`world-stage-${view}`}
  data-world-mode={view}
  data-renderer={usingWebGL ? 'webgl-ortho-2d' : 'canvas-2d'}
  data-turn={turn}
  data-heading={headingDeg}
  data-rig-style={activeRenderStyle.id}
  data-rig-cadence={effectiveCadence}
  data-photo-mode={photoMode ? 'true' : 'false'}
>
  <div class="picture" bind:this={picture} aria-hidden="true"></div>
  <canvas
    bind:this={canvasEl}
    class="topdown-canvas"
    class:pointer={hoveredAny}
    onclick={handleCanvasClick}
    onpointermove={handlePointerMove}
    onpointerdown={(e) => {
      fingers.down(e);
      const ray = street.arrange.active && e.button === 0 ? rayAt(e) : null;
      if (ray && street.arrange.down(ray)) {
        canvasEl?.setPointerCapture(e.pointerId);
        dragged = true;
        dirty = true;
        return;
      }
      const reach = !street.arrange.active && !street.build.active && e.button === 0 ? rayAt(e) : null;
      if (reach && (e.shiftKey ? street.hands.sweep(reach) : street.hands.down(reach, e.clientX, e.clientY, e.pointerType === 'touch'))) {
        canvasEl?.setPointerCapture(e.pointerId);
        dragged = false;
        return;
      }
      startDrag(e);
    }}
    onpointerup={(e) => {
      fingers.up(e);
      street.arrange.drop();
      street.hands.drop();
      endDrag();
    }}
    onpointercancel={(e) => {
      fingers.up(e);
      street.arrange.drop();
      street.hands.drop();
      endDrag();
    }}
    oncontextmenu={(e) => e.preventDefault()}
    onwheel={(e) => {
      e.preventDefault();
      if (street.hands.moving) return e.shiftKey ? street.hands.nudge(e.deltaY < 0 ? 1 : -1) : street.hands.raise(e.deltaY < 0 ? 0.05 : -0.05);
      setZoom(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
    }}
    onpointerleave={(e) => {
      fingers.up(e);
      endDrag();
      hoveredStationId = null;
      hoveredPortalId = null;
      hoveredAny = false;
      dirty = true;
    }}
  ></canvas>

  <div class="hud-bar" hidden={photoMode || ui.stageInWorld || !!talkingWith}>
    <div class="hud-left">
      <h1 class="stage-title">
        <button type="button" class="title-btn" onclick={(e) => ui.open('place', e.currentTarget)}>{placeName}</button>
      </h1>
      {#if roomsInPlace.length > 1 && !street.area && !street.riding}
        <div class="pill-row" role="group" aria-label="Rooms">
          {#each roomsInPlace as r (r.id)}
            <button
              type="button"
              class:active={(street.insideBuilding ? street.insideRoomId : activeRoomId) === r.id}
              onclick={() => {
                session.mutate(() => worldCtrl?.enterRoomById(r.id));
                dirty = true;
              }}
            >
              {r.name}
            </button>
          {/each}
        </div>
      {/if}
      {#if street.inOpenStreet && !street.area && !street.riding && street.nearbyPlaces.length > 0}
        <div class="pill-row" role="group" aria-label="Nearby places" data-testid="world-nearby-places">
          {#each street.nearbyPlaces as p (p.placeId)}
            <button
              type="button"
              class:active={p.distM <= 4}
              title={p.distM <= 4 ? `Enter ${p.label}` : `Walk to ${p.label} (${p.distM}m)`}
              onclick={() => {
                street.walkOrEnterPlace(p.placeId);
                dirty = true;
              }}
            >
              {p.distM <= 4 ? `Enter ${p.label}` : `${p.label} · ${p.distM}m`}
            </button>
          {/each}
        </div>
      {/if}
      {#if !street.riding && street.nearbyPeople.length > 0}
        <div class="pill-row" role="group" aria-label="People nearby" data-testid="world-nearby-people">
          {#each street.nearbyPeople as person (person.id)}
            <button
              type="button"
              title={`Talk to ${person.label}`}
              onclick={() => {
                void street.approachAndTalk(person.id);
                dirty = true;
              }}
            >
              Talk: {person.label}
            </button>
          {/each}
        </div>
      {/if}
    </div>
    <WorldCameraMenu
      bind:open={cameraMenuOpen}
      toggleTestId="world-2d-controls-toggle"
      panelTestId="world-2d-controls-panel"
      {choreoActiveLabel}
      onStopChoreo={() => worldChoreographySession.stop()}
      onStageIn2DStudio={() => {
        const g = session.game;
        const ctrl = worldCtrl;
        if (!g || !ctrl) return;
        const place = g.world.places[g.player.location];
        if (!place) return;
        const zone = ctrl.getZone();
        const me = ctrl.getPlayer();
        const isExt = ctrl.isOutside && !street.insideBuilding;
        const placeRooms = roomsOfPlace(place);
        const resolvedRoomId = isExt ? null : (placeRooms.find((r) => r.id === zone.room?.id)?.id ?? placeRooms[0]?.id ?? null);
        const npcs = (isExt ? ctrl.getNpcsPresent() : ctrl.getNpcsInRoom()).slice(0, 3);
        stageCurrentWorldLocation2D({
          game: g,
          place,
          roomId: resolvedRoomId,
          mode: isExt ? 'exterior' : 'interior',
          worldX: isExt ? me.x : 0,
          worldZ: isExt ? me.z : 0,
          view,
          tilt,
          zoom,
          timeMinutes: minuteOfDay(g.world.time),
          weather: weatherOver(g.world)?.id ?? 'clear',
          actors: [me, ...npcs].map((a) => ({
            id: a.id,
            name: a.name,
            palette: palettes.of(g, session.version, a, undefined, adultAllowed),
            x: a.id === me.id ? 0 : Math.max(-2.5, Math.min(2.5, a.x - me.x)),
            y: a.y,
            z: a.id === me.id ? 0 : Math.max(-2, Math.min(2, a.z - me.z)),
            yawRad: a.yawRad,
            clip: a.motion || 'idle',
          })),
        });
      }}
    >
      <div class="wcm-section">
        <span class="wcm-label">Zoom</span>
        <div class="wcm-row" role="group" aria-label="Zoom">
          <button type="button" class="wcm-chip" aria-label="Zoom out" disabled={zoom <= ZOOM_MIN} onclick={() => setZoom(zoom / 1.2)}>−</button>
          <button type="button" class="wcm-chip" title="Reset zoom" onclick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
          <button type="button" class="wcm-chip" aria-label="Zoom in" disabled={zoom >= ZOOM_MAX} onclick={() => setZoom(zoom * 1.2)}>+</button>
        </div>
      </div>
      <div class="wcm-section">
        <span class="wcm-label">Camera</span>
        <div class="wcm-row" role="group" aria-label="Camera">
          <button type="button" class="wcm-chip" aria-label="Turn left" title="Turn left (Q, or hold it)" onclick={() => turnBy(-1)}>⟲</button>
          <button
            type="button"
            class="wcm-chip compass"
            aria-label="Face north, {headingDeg}° round"
            title="Face north. Drag with the right button, or two fingers, to look from any side."
            onclick={() => lookFrom(0)}
          >
            <svg viewBox="-10 -10 20 20" width="18" height="18" aria-hidden="true" style:rotate="{-headingDeg}deg">
              <path d="M0-9 4 0H-4Z" fill="#f59e0b" /><path d="M0 9 4 0H-4Z" fill="currentColor" opacity="0.55" />
            </svg>
          </button>
          <button type="button" class="wcm-chip" aria-label="Turn right" title="Turn right (R, or hold it)" onclick={() => turnBy(1)}>⟳</button>
          <input
            class="tilt"
            type="range"
            min={outdoors && !street.insideBuilding ? LOOK_UP : 0}
            max="1"
            step="0.05"
            value={tilt}
            aria-label="Tilt"
            title={outdoors
              ? 'Tilt: up at the sky, along the street, or down on it (Page Up, Page Down)'
              : 'Tilt: along the room, or down on it (Page Up, Page Down)'}
            oninput={(e) => setTilt(e.currentTarget.valueAsNumber)}
          />
        </div>
      </div>
      <div class="wcm-section">
        <span class="wcm-label">Display &amp; Style</span>
        <div class="wcm-row">
          <button
            type="button"
            class="wcm-chip"
            class:active={photoMode}
            data-testid="world-photo-mode-toggle"
            title="Enter HUD-less Photo Mode (P)"
            onclick={() => togglePhotoMode()}
          >
            Photo Mode
          </button>
          <select
            class="wcm-select"
            aria-label="Camera help"
            title={CAMERA_HELP.find((h) => h.id === help)?.about}
            value={help}
            onchange={(e) => setHelp(e.currentTarget.value as CameraHelp)}
          >
            {#each CAMERA_HELP as h (h.id)}
              <option value={h.id}>{h.label}</option>
            {/each}
          </select>
          <select class="wcm-select" aria-label="Motion cadence" bind:value={cadenceOverride}>
            {#each MOTION_CADENCE_OPTIONS as opt (opt.id)}
              <option value={opt.id}>{opt.shortLabel}</option>
            {/each}
          </select>
          <select
            class="wcm-select"
            aria-label="Figure style"
            value={figure2dMode}
            onchange={(e) => setFigure2dMode(e.currentTarget.value as Figure2DMode)}
          >
            <option value="auto">Figure: Auto</option>
            <option value="regular">Figure: Regular</option>
            <option value="chibi">Figure: Chibi</option>
          </select>
          {#if adultAllowed}
            <select
              class="wcm-select"
              aria-label="Presentation"
              value={activeWear}
              onchange={(e) => changeWear(e.currentTarget.value as WorldDressState)}
            >
              <option value="clothed">Clothed</option>
              <option value="basewear">Loungewear</option>
              <option value="uncensored">Uncensored (18+)</option>
            </select>
          {/if}
        </div>
      </div>
    </WorldCameraMenu>
  </div>

  {#if photoMode}
    <PhotoModeBar
      viewLabel={view}
      zoomLabel="Zoom"
      zoomValue={zoom}
      zoomMin={0.6}
      zoomMax={2.4}
      zoomStep={0.05}
      tiltLabel="Tilt"
      tiltValue={tilt}
      tiltMin={0}
      tiltMax={1}
      tiltStep={0.02}
      status={photoStatus}
      onZoom={(v) => {
        zoom = v;
        dirty = true;
      }}
      onTilt={(v) => setTilt(v)}
      onCapture={capturePhotoPng}
      onExit={() => {
        photoMode = false;
        ui.photoMode = false;
        photoStatus = null;
      }}
    />
  {/if}

  {#if !photoMode && !ui.stageInWorld && !talkingWith && !ui.chatOpen}<WorldStreetHud {street} notice={statusNotice} onUse={use} />{/if}

  <div
    class="joystick"
    role="application"
    aria-label="Movement joystick"
    hidden={photoMode || !!talkingWith}
    onpointerdown={onJoyPointerDown}
    onpointermove={onJoyPointerMove}
    onpointerup={onJoyPointerUp}
    onpointercancel={onJoyPointerUp}
  >
    <div class="joy-knob" style:transform={`translate(${joystickVec.x * 20}px, ${joystickVec.y * 20}px)`}></div>
  </div>

  <SpeechBubbles bind:this={bubbles} />

  <ModHudOverlay surface="world" actorId={session.game?.player.id} age={session.game?.player.age ?? ADULT_AGE} />
</section>

<style>
  [hidden] {
    display: none !important;
  }
  .topdown-stage {
    position: relative;
    flex: 1;
    min-height: 0;
    height: 100%;
    overflow: hidden;
    background: var(--asphalt);
  }
  .picture {
    position: absolute;
    inset: 0;
    visibility: hidden;
  }
  .picture > :global(canvas) {
    display: block;
    width: 100%;
    height: 100%;
  }
  .topdown-canvas {
    position: relative;
    width: 100%;
    height: 100%;
    display: block;
    cursor: crosshair;
    touch-action: none;
  }
  .topdown-canvas.pointer {
    cursor: pointer;
  }
  .hud-bar {
    position: absolute;
    top: 0.55rem;
    left: 0.55rem;
    right: 0.55rem;
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.45rem;
    pointer-events: none;
    z-index: 4;
  }
  .hud-left {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.28rem;
    min-width: 0;
    max-width: calc(100% - 10.5rem);
    pointer-events: auto;
  }
  .stage-title {
    margin: 0;
    line-height: 1.1;
  }
  .title-btn {
    font-family: var(--story);
    font-size: 0.94rem;
    font-weight: 700;
    color: var(--paper);
    background: var(--glass-bg-strong);
    backdrop-filter: var(--glass-blur);
    border: 1px solid var(--glass-border);
    border-radius: var(--r-pill);
    padding: 0.24rem 0.72rem;
    box-shadow: var(--glass-pill-shadow);
    cursor: pointer;
  }
  .title-btn:hover {
    border-color: var(--sodium);
  }
  .pill-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.22rem;
  }
  .pill-row button {
    min-height: 30px;
    font-size: 0.72rem;
    font-weight: 600;
    padding: 0.2rem 0.56rem;
    border-radius: var(--r-pill);
    border: 1px solid var(--glass-border);
    background: var(--glass-bg-strong);
    backdrop-filter: var(--glass-blur);
    box-shadow: var(--glass-pill-shadow);
    color: var(--paper);
    cursor: pointer;
    white-space: nowrap;
  }
  .pill-row button:hover {
    background: var(--glass-bg-hover);
    border-color: var(--sodium);
  }
  .pill-row button.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
    font-weight: 700;
  }
  .compass svg {
    display: block;
  }
  .tilt {
    flex: 1 1 5.5rem;
    min-width: 4.6rem;
    accent-color: var(--sodium);
  }
  .joystick {
    position: absolute;
    bottom: 0.65rem;
    left: 0.65rem;
    width: 80px;
    height: 80px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.12);
    border: 1px solid rgba(255, 255, 255, 0.28);
    display: grid;
    place-items: center;
    touch-action: none;
  }
  .joy-knob {
    width: 36px;
    height: 36px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--sodium) 85%, transparent);
  }
  @media (hover: hover) and (pointer: fine) {
    .joystick {
      display: none;
    }
  }
  @media (pointer: coarse) {
    .pill-row button {
      min-height: 44px;
      min-width: 44px;
    }
  }
  @media (max-width: 640px) {
    .hud-bar {
      top: 0.45rem;
      left: 0.45rem;
      right: 0.45rem;
      gap: 0.3rem;
    }
    .hud-left {
      flex: 1;
      max-width: calc(100% - 9.8rem);
    }
    .pill-row {
      flex-wrap: nowrap;
      overflow-x: auto;
      max-width: 100%;
      scrollbar-width: none;
    }
    .pill-row button {
      flex: none;
    }
  }
  .topdown-stage.photo-mode-active .hud-bar,
  .topdown-stage.photo-mode-active .joystick {
    display: none;
  }
</style>
