<script lang="ts">
  import { tellUnplaced } from '../lib/world/unplaced';
  import { talkPartnerOf } from '../lib/world/world-talk';
  import WorldCameraMenu from './world/WorldCameraMenu.svelte';
  import CreatorExportModal, { type CollectedExportScene } from './world/CreatorExportModal.svelte';
  import { layoutOf } from '../lib/export/building-layout';
  import { openBuilding } from '../lib/creator/building-files';
  import { buildDistrictWorldPack, buildPlaceBlueprint, type BuildingBlueprintV1 } from '../lib/export/asset-catalog-exporter';
  import { loadVrmOrGlbFromBuffer } from '../lib/rig3d/vrm-loader';
  import { canRenderCustomMeshOverrides, customAssetOverrides, makeOverrideSlotKey } from '../lib/export/asset-importer';
  import { exportSceneToGlb, triggerBlobDownload } from '../lib/export/scene-exporter';
  import { stageCurrentWorldLocation } from '../lib/scene3d/scene3d-bridge';
  import { passports } from '../lib/passports.svelte';
  import { propEraForKit } from '../lib/world/era-props';
  import { AFLOAT, isSwimming } from '../lib/world/in-water';
  import { lieOf, MIDDLE } from '../lib/world/swim-body';
  import { waterTint } from '../lib/world/sea-floor';
  import * as THREE from 'three';
  import { onDestroy, onMount, untrack } from 'svelte';
  import {
    BUILTIN_POSES,
    type SkeletonPose,
    ELECTROLYSIS_COST_PER_ZONE,
    LASER_COST_PER_ZONE,
    adjustHomeRestPosition,
    applyElectrolysisSession,
    applyLaserHairReduction,
    artStyleForCharacter,
    bodyHairOf,
    cancelHomeLive,
    cancelKitchenLive,
    cancelLiveInteraction,
    carriedPlateOf,
    cardCensorStyleOf,
    cardPrivacyOf,
    clearActiveTabletopGame,
    externalFurnitureById,
    furnitureInPlace,
    hairVisualStage,
    hairZoneLabel,
    homeLiveOf,
    isAdultHooksAllowed,
    kitchenLiveOf,
    kitchenReachOf,
    leaveTabletopSession,
    liveInteractionOf,
    npcImmersionOf,
    resolveCharacterStyle,
    resolveWorldProfile,
    roomsOfPlace,
    shaveHairZones,
    snapshotCharacterCard,
    trimHairZones,
    waxHairZones,
    type ArtStylePreset,
    type RigPalette,
    figureKeyOf,
    scaleTraditionById,
    weatherOver,
    worldScaleModeOf,
    asWorn,
    tintedBySpills,
  } from '@lifesim/bundled';
  import { ADULT_AGE, minuteOfDay, type Place } from '@lifesim/engine';
  import { currentArtStyle } from '../lib/art-style.svelte';
  import { daylightOver, skyOver } from '../lib/sky';
  import {
    createMotionCadenceStepper,
    MOTION_CADENCE_OPTIONS,
    resolveEffectiveCadencePolicy,
    type CadenceOverride,
  } from '../lib/presentation/motion-cadence';
  import { ANATOMY_DETAIL_PRESETS } from '../lib/rig3d/anatomy-detail';
  import { beginFlatAnimeScenePass } from '../lib/rig3d/flat-anime-uniforms';
  import { buildProceduralAnimeRig } from '../lib/rig3d/procedural-anime-rig';
  import { resolveRenderStyleFromRender } from '../lib/rig3d/render-styles';
  import type { BodyAnimationId, JointWorldMap, Rig3DInstance } from '../lib/rig3d/rig3d-types';
  import { effectiveStagePixelRatio } from '../lib/rig3d/studio-review';
  import { resolveStyleProfile, resolveStudioLighting } from '../lib/rig3d/style-profile';
  import { worldChoreographySession } from '../lib/rig3d/choreography';
  import { readyForWorldActivity, registerWorldChoreographyProbe, syncWorldStage3DChoreography } from './world/world-choreography-bridge';
  import { applyCharacterToneMapping } from '../lib/rig3d/tone-mapping';
  import { computeWalkMoveVector, createWorldCameraController, ISO_YAW, raycastFloorTarget, type WorldCameraMode } from '../lib/rig3d/world-camera';
  import { BODY_ANIMATION_CATALOG } from '../lib/rig3d/animation-catalog';
  import { rig3DAnimationHooksOf, roomPropHooksOf } from '../lib/rig3d/mod-hooks';
  import { cycleDialogTab } from '../lib/dialog-tab';
  import { typingIn } from '../lib/keys';
  import { session } from '../lib/session.svelte';
  import { perfProfiler } from '../lib/perf-profiler';
  import { perfPresets, shadowIntervalMs, type ShadowQuality } from '../lib/perf-presets';
  import { ui } from '../lib/ui.svelte';
  import type { ActivityStation } from '../lib/world/activity-stations';
  import { worldMultiplayer } from '../lib/world/multiplayer-client';
  import { screenPlayer } from '../lib/world/screen-player';
  import ScreenTheaterModal from './ScreenTheaterModal.svelte';
  import type { WorldPortal } from '../lib/world/world-interfaces';
  import { WorldController, type InteriorZone, type WorldActorState, type WorldPosture } from '../lib/world/world-controller';
  import { buildArchitecturalRoom, type BuiltArchitecturalRoom } from '../lib/world/room-architect';
  import { buildChibiRig, needsSeatLift, seatLift } from '../lib/world/chibi-figure';
  import { mouthOf, otherStorey, spanOf } from '../lib/world/stairs';
  import { buildPartsMesh, createWorldMaterials, type WorldLook, type WorldMaterials } from '../lib/world/prop-mesh';
  import { hue, worldStyleOf } from '../lib/world/world-style';
  import { breezeOver } from '../lib/world/seasonal';
  import { PinchTracker } from '../lib/world/pinch';
  import { stationBlocked, type Interactable } from '../lib/world/interactables';
  import { companyHere, sharedRoomId, shareWhereabouts } from '../lib/world/company';
  import { actPanelInsets } from '../lib/world/act-panel';
  import { ActProps3D } from '../lib/world/act-props-3d';
  import { FightFx3D, FightGear3D, HandTools3D, secondHand, type Armed } from '../lib/world/fight-gear';
  import { hasTool, otherHand, toolRods } from '../lib/world/hand-tools';
  import type { Rod } from '../lib/world/fight-shoot';
  import { Stains3D } from '../lib/world/stain-shapes';
  import { leanOf, type Lean } from '../lib/world/gait-body';
  import { reaching, wholeBody } from '../lib/world/hand-body';
  import { offFloor, unsteady } from '../lib/world/ragdoll';
  import { freshGait, gaitBody, stepGait } from '../lib/world/gait-body';
  import { noLamps, standInLampLight } from '../lib/world/lamp-light';
  import { aimSun, colourSun, shadowDepth, sunlightAt, sunlightOver, type Sunlight } from '../lib/world/sunlight';
  import { roomLampOver, windowLightOver } from '../lib/world/window-light';
  import { CloseShade, worldLights } from '../lib/world/close-shade';
  import { DistantFigure, FarPuppet3D } from '../lib/world/distant-figure';
  import { fallenJoints, fallsForward } from '../lib/world/fallen-pose';
  import { FigurePool } from '../lib/world/figure-pool';
  import { adriftBody, fightBody, outOf, type FightBody } from '../lib/world/fight-body';
  import { Tackle3D } from '../lib/world/tackle-3d';
  import { Fields3D } from '../lib/world/fields-3d';
  import type { Ray } from '../lib/world/room-arrange';
  import { LooseThings3D } from '../lib/world/loose-things-3d';
  import { ShadowsBelow } from '../lib/world/shadows-below';
  import { OWN_DRONE } from '../lib/world/drones';
  import { PicturePace, STANDSTILL_SIZE } from '../lib/world/picture-pace';
  import { Forerunners, shadersReady } from '../lib/world/shaders-ready';
  import { lookedInto, type Deck } from '../lib/world/decks';
  import { StreetMovers3D, teamsWithLand, withLand } from '../lib/world/street-movers-3d';
  import { Animals3D, type AnimalView } from '../lib/world/animals-3d';
  import { alongRide } from '../lib/world/teams';
  import { HIP_HEIGHT } from '../lib/world/vehicles';
  import type { Perch } from '../lib/world/perches';
  import { groundPose } from '../lib/world/ground-pose';
  import { actPlaceFor, playerAct } from '../lib/world/player-act';
  import { StreetScene } from '../lib/world/street-scene';
  import { StreetState } from '../lib/world/street.svelte';
  import SpeechBubbles from './world/SpeechBubbles.svelte';
  import WorldStreetHud from './world/WorldStreetHud.svelte';
  import { getPrivacyMosaic, reducedMotionNow } from '../lib/display';
  import { PrivacyMosaic3D } from '../lib/world/privacy-mosaic-3d';
  import { Rain3D, Snow3D } from '../lib/world/rain';
  import { atmosphereFogMood } from '../lib/world/skyline';
  import { CAMERA_HELP, CameraSense, saveCameraHelp, savedCameraHelp, type CameraHelp } from '../lib/world/camera-sense';
  import ModHudOverlay from './ModHudOverlay.svelte';
  import { applyPixelPostPassIfNeeded, clearOverlay2DSurface } from './stage/stage-render-loop';
  import { dispatchWorldStation } from './world/world-station-dispatch';
  import { atmosphereAudio } from '../lib/world/atmosphere-audio';
  import { computeLiveFocusTarget } from '../lib/world/live-focus-camera';
  import { LiveStation3DProps } from '../lib/world/live-station-raycast';
  import PhotoModeBar from './world/PhotoModeBar.svelte';
  import { VRComfortVisuals } from '../lib/vr/vr-comfort-visuals';
  import { VRHandsBridge } from '../lib/vr/vr-hands';
  import { formatVRHudSnapshot, VRHud3D, type VRHudButtonId } from '../lib/vr/vr-hud';
  import { VRLocomotionController, type VRLocomotionStepResult } from '../lib/vr/vr-locomotion';
  import { applyVRPerfPreset, type AppliedVRPerf } from '../lib/vr/vr-perf';
  import { VRSessionManager } from '../lib/vr/vr-session';
  import { effectiveEyeOffsetM, vrSettings } from '../lib/vr/vr-settings';
  import { VR_EXPERIMENTAL_NOTICE, type VRControllerState, type VRHandedness, type VRStatus, type XRFrameLike } from '../lib/vr/xr-types';
  import {
    actorRigCacheKey,
    actorVitalityFromGame,
    actingOf,
    aloftLook,
    swimLook,
    isHandling,
    isAloft,
    isWorldClothedFastPath,
    postureToBodyLoop,
    readSavedDressState,
    resolveActorPaletteForWorld,
    resolvePrivacyWearForHome,
    WorldPalettes,
    safeWorldDressState,
    setSavedDressState,
    type WorldDressState,
  } from './world/world-stage-state';
  import { angleSet, angleSetsFor, snapYawToSet } from '../lib/presentation/modes';
  import { freeWorldHydratedPolish, hydrateWorldPolishRecords } from './world/world-ai-sprite';
  import WorldStageOverlays from './world/WorldStageOverlays.svelte';
  import {
    SpritePolishStore,
    characterPolishSignature,
    matchPolishedViewSlot,
    onSpritePolishChange,
    polishedFrameIndex,
    type HydratedPolishRecord,
  } from '../lib/rig2d';

  let {
    mode = '3d',
    modalOpen = false,
    onInspectNpc,
  }: {
    mode?: '3d' | '2.5d';
    modalOpen?: boolean;
    onInspectNpc?: (npcId: string) => void;
  } = $props();

  const art = $derived(currentArtStyle());
  const activeRenderStyle = $derived(resolveRenderStyleFromRender(art.render));
  let cadenceOverride = $state<CadenceOverride>('auto');
  const effectiveMotionPolicy = $derived(resolveEffectiveCadencePolicy(activeRenderStyle.motion, cadenceOverride));
  const effectiveCadence = $derived(effectiveMotionPolicy.cadence);
  const motionStepper = createMotionCadenceStepper();

  let canvasEl = $state<HTMLCanvasElement | null>(null);
  let overlayCanvasEl = $state<HTMLCanvasElement | null>(null);
  let webglFailed = $state(false);
  /** The page's own work is slow, or the graphics card is. */
  let slowGpuMode = false;
  let slowWork = false;
  let pace: PicturePace | null = null;
  /** How far the graphics card is behind, unless the best picture was asked for whatever it takes. */
  const strain = () => (perfPresets.preset === 'high' ? 0 : (pace?.strain ?? 0));
  let steadyFrameMs = 16;
  let steadyDrawnSamples = 0;
  let frameCostMs = 16;
  let lastRenderSig = '';
  let lastStyleId = '';
  let styleDirty = true;
  let cameraMode = $state<WorldCameraMode>(untrack(() => (mode === '2.5d' ? 'isometric-25d' : 'third-person')));
  let fovDeg = $state(68);
  let headBob = $state(false);
  let pointerLockActive = $state(false);
  const activeWear = $derived.by<WorldDressState>(() => {
    session.version;
    return safeWorldDressState(readSavedDressState(session.game), session.game?.player.age, adultAllowed);
  });
  function changeWear(next: WorldDressState) {
    const safe = safeWorldDressState(next, session.game?.player.age, adultAllowed);
    session.mutate((game) => setSavedDressState(game, safe));
    worldCtrl?.setWearMode(safe);
    styleDirty = true;
  }
  let activePosture = $state<WorldPosture>('stand');
  let postureVariant = $state<BodyAnimationId | null>(null);
  let lastSeatSlideMs = 0;
  const isMinimalHomeRest = $derived.by(() => {
    session.version;
    const h = session.game ? homeLiveOf(session.game.world, session.game.player.id) : null;
    if (!h) return false;
    return (
      h.domain === 'bed' ||
      h.domain === 'couch' ||
      (h.domain === 'grooming' && (h.groomingActivity === 'shower' || h.groomingActivity === 'bath' || h.groomingActivity === 'toilet'))
    );
  });
  let activeRoomId = $state('');
  /** What other players know this room or street by. */
  let sharedRoom = $state('');
  let choreoActiveLabel = $state<string | null>(null);
  let unsubChoreo: (() => void) | null = null;
  let unsubCustomAssets: (() => void) | null = null;
  let unregChoreoProbe: (() => void) | null = null;
  let hairStationModal = $state<'grooming' | 'clinic-hair' | null>(null);
  let statusNotice = $state<string | null>(null);
  let mpRevision = $state(0);
  let viewControlsOpen = $state(false);
  let directorOpen = $state(false);
  let tvStudioOpen = $state(false);
  let creatorExportOpen = $state(false);

  function collectExportScene(): CollectedExportScene | null {
    if (!scene || !worldCtrl) return null;
    const g = session.game;
    const me = worldCtrl.getPlayer();
    const isOutdoors = street.inOpenStreet;
    const curRoomId = street.insideBuilding ? street.insideRoomId : activeRoomId;
    const roomName = !isOutdoors ? (roomsInPlace.find((r) => r.id === curRoomId)?.name ?? null) : null;

    const architecture: THREE.Object3D[] = [];
    const furnitureAndProps: THREE.Object3D[] = [];
    const vehicles: THREE.Object3D[] = [];
    let indoorBounds: { minX: number; maxX: number; minZ: number; maxZ: number } | null = null;
    let fallbackRadiusM: number | undefined;
    if (isOutdoors) {
      if (streetScene?.group.visible) architecture.push(streetScene.group);
      if (movers3D.group.visible && movers3D.group.children.length > 0) vehicles.push(movers3D.group);
    } else if (builtRoom?.group.visible) {
      architecture.push(builtRoom.group);
    } else if (streetScene) {
      const bldg = streetScene.getBuildingExportAt(me.x, me.z);
      if (bldg) {
        architecture.push(...bldg.architecture);
        furnitureAndProps.push(...bldg.furniture);
        indoorBounds = bldg.bounds;
      } else if (streetScene.group.visible) {
        architecture.push(streetScene.group);
        fallbackRadiusM = 16;
      }
    }
    if (actProps3D.group.visible && actProps3D.group.children.length > 0) {
      furnitureAndProps.push(actProps3D.group);
    }

    const safePassport = (actorId: string): Record<string, unknown> | null => {
      if (!g || !Object.hasOwn(g.world.characters, actorId)) return null;
      try {
        return snapshotCharacterCard(g, actorId, { includeWriting: true, includePortrait: false }) as unknown as Record<string, unknown>;
      } catch {
        return null;
      }
    };

    const characters: Array<{
      id: string;
      name: string;
      root: THREE.Object3D;
      isPlayer: boolean;
      roleLabel: string;
      passport: Record<string, unknown> | null;
    }> = [];
    if (playerRig?.root.visible) {
      const pid = g?.player.id ?? 'player';
      characters.push({
        id: pid,
        name: g?.player.name || 'player',
        root: playerRig.root,
        isPlayer: true,
        roleLabel: 'You',
        passport: safePassport(pid),
      });
    }
    for (const [id, entry] of actorRigs.entries()) {
      if (!entry.rig.root.visible) continue;
      if (indoorBounds) {
        if (entry.x < indoorBounds.minX || entry.x > indoorBounds.maxX || entry.z < indoorBounds.minZ || entry.z > indoorBounds.maxZ) continue;
      } else if (fallbackRadiusM) {
        if (Math.hypot(entry.x - me.x, entry.z - me.z) > fallbackRadiusM) continue;
      }
      const actor = g?.world.characters[id];
      const actorName = actor?.name || id;
      const roleFlag = actor?.flags?.role;
      const roleLabel = typeof roleFlag === 'string' && roleFlag.trim() ? roleFlag.trim() : actor ? 'Resident' : 'Passerby';
      characters.push({
        id,
        name: actorName,
        root: entry.rig.root,
        isPlayer: false,
        roleLabel,
        passport: safePassport(id),
      });
    }
    const activeCam = cameraMode === 'isometric-25d' ? orthoCam : perspCam;
    const lights: THREE.Light[] = [];
    if (keyLight) lights.push(keyLight);
    if (fillLight) lights.push(fillLight);
    if (rimLight) lights.push(rimLight);
    if (ceilingLamp) lights.push(ceilingLamp);

    const skyColorHex = scene.background instanceof THREE.Color ? `#${scene.background.getHexString()}` : '#6e8ec4';
    const sunColorHex = keyLight ? `#${keyLight.color.getHexString()}` : '#fff5e0';
    const sunDirVec = keyLight ? keyLight.position.clone().sub(keyLight.target.position).normalize() : new THREE.Vector3(0.45, 0.78, 0.42);
    const rawStyle = g ? artStyleForCharacter(g, g.player.id) : 'editorial-realism';
    const artStyleId = typeof rawStyle === 'string' ? rawStyle : rawStyle.id;

    const curPlaceId = (street.insideBuilding && street.insidePlaceId) || g?.player.location || '';
    const curPlace = curPlaceId && g ? g.world.places[curPlaceId] : undefined;
    const curDistrictId = curPlace?.district ?? '';
    const curDistrict = curDistrictId && g ? g.world.districts[curDistrictId] : undefined;
    const curEra = propEraForKit(g ? resolveWorldProfile(g, curDistrictId || undefined).eraFamily : undefined);
    const districtPlaces = curDistrictId && g ? Object.values(g.world.places).filter((p) => p.district === curDistrictId) : [];
    const districtPlaceIds = new Set(districtPlaces.map((p) => p.id));
    const districtResidentCount = g
      ? Object.values(g.world.characters).filter((ch) => ch.id !== g.player.id && ch.age >= ADULT_AGE && districtPlaceIds.has(ch.location)).length
      : 0;

    return {
      inputs: {
        characters,
        architecture,
        furnitureAndProps,
        vehicles,
        camera: activeCam,
        lights,
      },
      defaults: {
        worldName: g?.world.scenario ?? 'LifeSim World',
        placeName,
        roomName,
        artStyleId,
        origin: { x: me.x, y: me.y, z: me.z },
        ...(fallbackRadiusM ? { radiusM: fallbackRadiusM } : {}),
        skyColorHex,
        sunColorHex,
        sunDirection: [sunDirVec.x, sunDirVec.y, sunDirVec.z],
        sunIntensity: keyLight ? Math.max(0.5, keyLight.intensity * 1.4) : 3.0,
      },
      isOutdoors,
      summary: {
        placeName,
        roomName,
        characterCount: characters.length,
        artStyleId,
      },
      buildingInfo: {
        placeId: curPlaceId,
        placeName: curPlace?.name || placeName,
        roomCount: curPlace ? roomsOfPlace(curPlace).length : 0,
        era: curEra,
      },
      worldInfo: {
        districtId: curDistrictId,
        districtName: curDistrict?.name || placeName,
        placeCount: districtPlaces.length,
        residentCount: districtResidentCount,
      },
      buildBlueprint:
        g && curPlaceId
          ? () =>
              buildPlaceBlueprint(g, curPlaceId, { era: curEra, ...(isOutdoors ? {} : { layout: layoutOf(architecture, curRoomId || undefined) }) })
          : undefined,
      buildWorldPack: g && curDistrictId ? () => buildDistrictWorldPack(g, { districtId: curDistrictId }) : undefined,
    };
  }

  async function quickExportSceneGlb() {
    const snap = collectExportScene();
    if (!snap) {
      statusNotice = 'Open a 3D scene first to export.';
      return;
    }
    try {
      const name = snap.summary.roomName ? `${snap.summary.placeName}-${snap.summary.roomName}` : snap.summary.placeName;
      const res = await exportSceneToGlb(snap.inputs, {
        ...snap.defaults,
        name,
        format: 'glb',
        rigMode: 'rigged',
        recenterToOrigin: true,
        ...(snap.isOutdoors ? { radiusM: 40 } : {}),
      });
      triggerBlobDownload(res.blob, res.filename);
      statusNotice = `Exported ${res.filename} (${res.manifest.stats.triangleCount.toLocaleString()} tris).`;
    } catch (err) {
      statusNotice = `Export failed: ${(err as Error).message || String(err)}`;
    }
  }
  let directorBodyLoop = $state<string>('auto');
  let directorModAnim = $state<string>('');
  let directorIntensity = $state(1.0);
  let directorRhythm = $state(1.0);
  let enabledRoomPropIds = $state<string[]>([]);
  const directorModClips = $derived.by(() => {
    void activeWear;
    const age = session.game?.player.age ?? 0;
    return rig3DAnimationHooksOf({ actorAge: age, includeAdult: adultAllowed && activeWear === 'uncensored' });
  });
  const directorRoomProps = $derived.by(() => {
    void activeRoomId;
    void activeWear;
    const age = session.game?.player.age ?? 0;
    const kind = worldCtrl?.getZone().room.kind || 'living';
    return roomPropHooksOf({ roomKind: kind, actorAge: age, includeAdult: adultAllowed && activeWear === 'uncensored' });
  });

  // Mobile virtual joystick state
  let joystickActive = $state(false);
  let joystickVec = $state({ x: 0, y: 0 });
  let joyOrigin = { x: 0, y: 0 };

  const keysHeld = { forward: false, backward: false, left: false, right: false, sprint: false };
  const camCtrl = createWorldCameraController({
    mode: untrack(() => (mode === '2.5d' ? 'isometric-25d' : 'third-person')),
    yawRad: untrack(() => (mode === '2.5d' ? ISO_YAW : 0)),
    fovDeg: 68,
    headBob: false,
  });

  // 2.5D turning: free by default, or snap to one of the 2.5D presentation mode's angle sets when a drag ends.
  const SNAP_KEY = 'lifesim.world.isoSnap';
  const isoSnapSets = angleSetsFor('2.5d').filter((s) => s.id !== 'studio');
  let isoSnap = $state(
    untrack(() => {
      try {
        const saved = localStorage.getItem(SNAP_KEY) ?? 'free';
        return saved === 'free' || isoSnapSets.some((s) => s.id === saved) ? saved : 'free';
      } catch {
        return 'free';
      }
    }),
  );
  function snapIsoYaw() {
    const set = cameraMode === 'isometric-25d' && isoSnap !== 'free' ? angleSet(isoSnap) : undefined;
    if (!set) return;
    const yawDeg = (camCtrl.getOptions().yawRad * 180) / Math.PI;
    camCtrl.setOptions({ yawRad: (snapYawToSet(set, yawDeg) * Math.PI) / 180 });
  }
  function setIsoSnap(id: string) {
    isoSnap = id;
    try {
      localStorage.setItem(SNAP_KEY, id);
    } catch {
      // Private browsing: the choice lasts for this visit.
    }
    snapIsoYaw();
  }

  let worldCtrl = $state.raw<WorldController | null>(null);
  let boundGame: typeof session.game = null;
  const street = new StreetState();
  street.sight = rayAt;
  const CHIBI_KEY = 'lifesim.world.chibi3d';
  /** How people are drawn. Until you choose, they're regular, and small and big-headed from above. */
  const FIGURES = [
    { id: 'regular', label: 'Regular', about: 'Everyday proportions, in the art style you chose' },
    { id: 'anime', label: 'Anime chibi', about: 'Simple little anime figures with big heads and painted faces' },
  ] as const;
  type FigureLook = (typeof FIGURES)[number]['id'];
  let chosenFigure = $state<FigureLook | null>(
    untrack(() => {
      try {
        const saved = localStorage.getItem(CHIBI_KEY);
        // 'chibi' and 'on' were an earlier, more lifelike chibi.
        return FIGURES.find((f) => f.id === saved)?.id ?? (saved === 'chibi' || saved === 'on' ? 'anime' : saved === 'off' ? 'regular' : null);
      } catch {
        return null;
      }
    }),
  );
  const chibiStyle = $derived(!!activeRenderStyle.bodyShape.chibiMode && !art.render.body);
  const worldScaleChibi = $derived(scaleTraditionById(session.game?.content, worldScaleModeOf(session.game)).visualDefault === 'chibi');
  const figure = $derived<FigureLook>(
    chosenFigure && !(chibiStyle && chosenFigure === 'regular')
      ? chosenFigure
      : chibiStyle || worldScaleChibi || cameraMode === 'top-down'
        ? 'anime'
        : 'regular',
  );
  const chibiOn = $derived(figure !== 'regular');
  const useChibiFor = (pal: RigPalette) => {
    if (!worldMats || pal.dressState === 'uncensored') return false;
    const resolved = session.game && pal.actorId ? resolveCharacterStyle(session.game, String(pal.actorId)) : null;
    if (resolved && resolved.chibi3D !== null) return resolved.chibi3D;
    return chibiOn;
  };
  function setFigure(next: string) {
    chosenFigure = FIGURES.find((f) => f.id === next)?.id ?? null;
    styleDirty = true;
    try {
      localStorage.setItem(CHIBI_KEY, next);
    } catch {
      // Private browsing: the choice lasts for this visit.
    }
  }
  $effect(() => {
    if (!street.notice) return;
    statusNotice = street.notice;
    street.notice = null;
  });
  let stations: readonly ActivityStation[] = [];
  let builtPlan: unknown = null;
  let pendingStationId: string | null = null;
  let pendingPortalId: string | null = null;
  let hoveredTarget = $state<{ label: string; x: number; y: number } | null>(null);

  // Three.js runtime
  let renderer: THREE.WebGLRenderer | null = null;
  let scene: THREE.Scene | null = null;
  let perspCam: THREE.PerspectiveCamera | null = null;
  let orthoCam: THREE.OrthographicCamera | null = null;
  let hemiLight: THREE.HemisphereLight | null = null;
  let keyLight: THREE.DirectionalLight | null = null;
  let rimLight: THREE.DirectionalLight | null = null;
  let fillLight: THREE.DirectionalLight | null = null;
  let builtRoom: BuiltArchitecturalRoom | null = null;
  /** The storey at the other end of the stairs you're near, standing where it would be. */
  let builtBeyond: { zoneId: string; plan: unknown; room: BuiltArchitecturalRoom } | null = null;
  let climbs = 0;
  let fartherIds = new Set<string>();
  let ceilingLamp: THREE.PointLight | null = null;
  let streetScene: StreetScene | null = null;
  const looseThings = new LooseThings3D();
  const fields = new Fields3D();
  const tackle = new Tackle3D();
  const movers3D = new StreetMovers3D();
  // Experimental WebXR VR stack — dormant and zero-cost when VR is inactive.
  const vrRig = new THREE.Group();
  vrRig.name = 'vr-rig';
  const vrSession = new VRSessionManager();
  const vrLocomotion = new VRLocomotionController();
  const vrHands = new VRHandsBridge();
  const vrVisuals = new VRComfortVisuals();
  const vrHud = new VRHud3D();
  let vrSupported = $state(false);
  let vrActive = $state(false);
  let photoMode = $state(false);
  let photoPrevMode: WorldCameraMode | null = null;
  let photoZoom = $state(2.8);
  let photoTiltDeg = $state(10);
  let photoStatus = $state<string | null>(null);
  function enterPhotoMode(): void {
    if (photoMode || vrActive) return;
    photoPrevMode = cameraMode;
    photoMode = true;
    ui.photoMode = true;
    photoStatus = null;
    viewControlsOpen = false;
    cameraMode = 'photo';
    camCtrl.setMode('photo');
    photoZoom = camCtrl.getOptions().distanceM;
    photoTiltDeg = Math.round((camCtrl.getOptions().pitchRad * 180) / Math.PI);
  }
  function exitPhotoMode(): void {
    if (!photoMode) return;
    photoMode = false;
    ui.photoMode = false;
    photoStatus = null;
    const prev = photoPrevMode ?? 'third-person';
    photoPrevMode = null;
    cameraMode = prev;
    camCtrl.setMode(prev);
  }
  function togglePhotoMode(): void {
    if (photoMode) exitPhotoMode();
    else enterPhotoMode();
  }
  function capturePhotoPng(): void {
    if (!canvasEl) return;
    canvasEl.toBlob((blob) => {
      if (!blob) return;
      const file = `lifesim-photo-3d-${Date.now()}.png`;
      triggerBlobDownload(blob, file);
      const host = ((globalThis as { lifesim?: Record<string, unknown> }).lifesim ??= {});
      host.lastPhoto = { capturedAt: Date.now(), width: canvasEl!.width, height: canvasEl!.height, view: '3d', file };
      photoStatus = 'Saved PNG';
    }, 'image/png');
  }
  let vrStatus = $state<VRStatus>('idle');
  let vrError = $state<string | null>(null);
  let vrPerfApplied: AppliedVRPerf | null = null;
  let vrPrevCamMode: WorldCameraMode | null = null;
  let vrPrevTrigger: Record<VRHandedness, boolean> = { left: false, right: false };
  let vrLastStep: VRLocomotionStepResult | null = null;
  let vrFrameLoopFn: ((nowMs: number, xrFrame?: XRFrameLike) => void) | null = null;
  let vrDesktopRafFn: ((nowMs: number) => void) | null = null;
  let vrProfileOverride: typeof perfPresets.profile | null = null;
  const activePerf = () => vrProfileOverride ?? perfPresets.profile;
  const unsubVrSession = vrSession.subscribe(() => {
    vrSupported = vrSession.supported;
    vrActive = vrSession.active;
    vrStatus = vrSession.status;
    vrError = vrSession.error;
  });
  function handleVrHudButton(btn: VRHudButtonId): void {
    if (btn === 'locomotion') vrSettings.cycleLocomotion();
    else if (btn === 'turn') vrSettings.cycleTurnMode();
    else if (btn === 'vignette') vrSettings.cycleVignette();
    else if (btn === 'playStyle') vrSettings.togglePlayStyle();
    else if (btn === 'exit') void exitVR();
  }
  function onVrSessionEnded(): void {
    if (renderer) {
      renderer.setAnimationLoop(null);
    }
    vrHands.releaseAll(worldCtrl);
    vrLocomotion.reset();
    vrVisuals.hide();
    vrHud.hide();
    if (scene) {
      scene.remove(vrRig, vrVisuals.group, vrHud.mesh);
    }
    if (perspCam) {
      perspCam.remove(vrVisuals.vignetteMesh);
      vrRig.remove(perspCam);
    }
    vrPerfApplied?.restore();
    vrPerfApplied = null;
    vrProfileOverride = null;
    playerRig?.setHeadVisible?.(true);
    if (vrPrevCamMode !== null) {
      cameraMode = vrPrevCamMode;
      camCtrl.setMode(vrPrevCamMode);
      vrPrevCamMode = null;
    }
    vrPrevTrigger = { left: false, right: false };
    vrLastStep = null;
    if (vrDesktopRafFn && !rafId) {
      rafId = requestAnimationFrame(vrDesktopRafFn);
    }
  }
  async function enterVR(): Promise<void> {
    if (!renderer || !scene || !perspCam || !worldCtrl || vrSession.active) return;
    vrPrevCamMode = cameraMode;
    const ok = await vrSession.enter(renderer, { onSessionEnd: onVrSessionEnded });
    if (!ok) {
      vrPrevCamMode = null;
      return;
    }
    cancelAnimationFrame(rafId);
    rafId = 0;
    viewControlsOpen = false;
    vrPerfApplied = applyVRPerfPreset(renderer, vrSettings.current, perfPresets.profile, (prof) => {
      vrProfileOverride = prof === perfPresets.profile ? null : prof;
      applyShadowQuality(prof.shadowQuality);
    });
    vrLocomotion.reset();
    const me = worldCtrl.getPlayer();
    vrRig.position.set(me.x, me.y + effectiveEyeOffsetM(vrSettings.current), me.z);
    vrRig.rotation.set(0, 0, 0);
    vrRig.add(perspCam);
    perspCam.position.set(0, 0, 0);
    perspCam.quaternion.identity();
    perspCam.add(vrVisuals.vignetteMesh);
    scene.add(vrRig, vrVisuals.group, vrHud.mesh);
    playerRig?.setHeadVisible?.(false);
    renderer.setAnimationLoop((time, frame) => {
      vrFrameLoopFn?.(time, frame as unknown as XRFrameLike | undefined);
    });
  }
  async function exitVR(): Promise<void> {
    await vrSession.exit();
  }
  async function toggleVR(): Promise<void> {
    if (vrSession.active) await exitVR();
    else await enterVR();
  }
  movers3D.prepare = async (what) => {
    const cam = cameraMode === 'isometric-25d' ? orthoCam : perspCam;
    if (renderer && scene && cam) await shadersReady(renderer, what, cam, scene);
  };
  const hasLand = (x: number, z: number): boolean => !streetScene?.group.parent || streetScene.hasLand(x, z);
  const animals3D = new Animals3D();
  const actProps3D = new ActProps3D();
  let wasActing = false;
  const below = new ShadowsBelow();
  const forerunners = new Forerunners();
  const closeShade = new CloseShade();
  /** 0 to 1: how far the view has moved in on something hands-on. */
  let closeUp = 0;
  /** The view as it was before something hands-on took the camera closer. */
  let viewBefore: { yawRad: number; pitchRad: number; distanceM: number } | null = null;
  const MOONLIGHT = new THREE.Color('#7f97e6');
  let builtLook = '';
  let worldMats: WorldMaterials | null = null;
  let playerRig: Rig3DInstance | null = null;
  let playerBody: DistantFigure | null = null;
  let playerChibi = false;
  /** Where a chibi's hands are, next to those of somebody of ordinary build. */
  const CHIBI_HANDS = 0.66;
  let playerRigKey = '';
  let playerPalette = $state.raw<RigPalette | null>(null);
  let playerNameForPolish = $state('');
  const worldPolishStore = new SpritePolishStore();
  let worldPolishRevision = $state(0);
  let showWorldAiSprite = $state(true);
  let worldHydratedPolish = $state.raw<HydratedPolishRecord[]>([]);
  const worldAiSpriteAvailable = $derived(worldHydratedPolish.length > 0);
  let aiSpriteMesh: THREE.Mesh | null = null;
  let aiSpriteTex: THREE.CanvasTexture | null = null;
  let aiSpriteCanvas: HTMLCanvasElement | null = null;
  let aiSpriteDrawnKey = '';

  $effect(() => {
    const off = onSpritePolishChange(() => {
      worldPolishRevision++;
    });
    return off;
  });

  $effect(() => {
    void worldPolishRevision;
    const pal = playerPalette;
    const styleNow = art;
    const name = playerNameForPolish;
    const prev = untrack(() => worldHydratedPolish);
    freeWorldHydratedPolish(prev);
    worldHydratedPolish = [];
    aiSpriteDrawnKey = '';
    if (!pal || !name) return;
    const sig = characterPolishSignature({ name, palette: pal, style: styleNow });
    let cancelled = false;
    void hydrateWorldPolishRecords({
      store: worldPolishStore,
      signature: sig,
      name,
      styleId: styleNow.id,
      isCancelled: () => cancelled,
    }).then((hydrated) => {
      if (!cancelled) worldHydratedPolish = hydrated;
      else freeWorldHydratedPolish(hydrated);
    });
    return () => {
      cancelled = true;
    };
  });

  function hideWorldAiSprite() {
    if (aiSpriteMesh) aiSpriteMesh.visible = false;
    if (playerRig) playerRig.root.visible = true;
  }

  function updateWorldAiSpriteBillboard(params: {
    useFlat2D: boolean;
    activeCam: THREE.Camera;
    player: ReturnType<WorldController['getPlayer']>;
    elapsed: number;
  }) {
    const { useFlat2D, activeCam, player, elapsed } = params;
    if (
      !scene ||
      !playerRig ||
      !useFlat2D ||
      !showWorldAiSprite ||
      worldHydratedPolish.length === 0 ||
      !playerPalette ||
      player.posture !== 'stand' ||
      (player.locomotion !== 'idle' && player.locomotion !== 'walk') ||
      directorBodyLoop !== 'auto' ||
      !!directorModAnim
    ) {
      hideWorldAiSprite();
      return;
    }
    const camPos = activeCam.position;
    const dx = camPos.x - player.x;
    const dy = camPos.y - (player.y + 0.85);
    const dz = camPos.z - player.z;
    const camYawWorld = Math.atan2(dx, dz);
    const relYawDeg = ((camYawWorld - player.yawRad) * 180) / Math.PI;
    const pitchDeg = (Math.atan2(dy, Math.max(1e-4, Math.hypot(dx, dz))) * 180) / Math.PI;
    const clip = player.locomotion === 'walk' ? 'walk' : 'idle';
    const match = matchPolishedViewSlot({
      records: worldHydratedPolish.map((h) => h.record),
      preferredAngleSet: isoSnap !== 'free' ? isoSnap : 'top-down-8',
      clip,
      yawDeg: relYawDeg,
      pitchDeg,
      palette: playerPalette,
      style: art,
      name: playerNameForPolish || player.name,
    });
    if (!match.matched) {
      hideWorldAiSprite();
      return;
    }
    const h = worldHydratedPolish.find((item) => item.record.key === match.record.key);
    const list = h?.frames.get(match.direction);
    if (!h || !list || list.length === 0) {
      hideWorldAiSprite();
      return;
    }
    const idx = polishedFrameIndex(elapsed, match.manifest.durationMs, list.length);
    const cell = list[idx];
    if (!cell || !cell.width || !cell.height) {
      hideWorldAiSprite();
      return;
    }
    if (!aiSpriteMesh) {
      aiSpriteCanvas = document.createElement('canvas');
      aiSpriteCanvas.width = 256;
      aiSpriteCanvas.height = 296;
      aiSpriteTex = new THREE.CanvasTexture(aiSpriteCanvas);
      aiSpriteTex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshBasicMaterial({ map: aiSpriteTex, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide });
      const geom = new THREE.PlaneGeometry(1, 1);
      aiSpriteMesh = new THREE.Mesh(geom, mat);
      aiSpriteMesh.name = 'world-ai-sprite-billboard';
      scene.add(aiSpriteMesh);
    }
    if (aiSpriteCanvas && aiSpriteTex) {
      const drawKey = `${match.record.key}|${match.direction}|${idx}`;
      if (drawKey !== aiSpriteDrawnKey) {
        if (aiSpriteCanvas.width !== cell.width || aiSpriteCanvas.height !== cell.height) {
          aiSpriteCanvas.width = cell.width;
          aiSpriteCanvas.height = cell.height;
        }
        const ctx = aiSpriteCanvas.getContext('2d')!;
        ctx.clearRect(0, 0, aiSpriteCanvas.width, aiSpriteCanvas.height);
        ctx.drawImage(cell, 0, 0);
        aiSpriteTex.needsUpdate = true;
        aiSpriteDrawnKey = drawKey;
      }
      const cellScaleY = cell.height / Math.max(1, match.manifest.frameHeight);
      const effectivePpm = match.manifest.pixelsPerMetre * cellScaleY;
      const worldW = cell.width / Math.max(1e-4, effectivePpm);
      const worldH = cell.height / Math.max(1e-4, effectivePpm);
      const anchorFracFromTop = match.manifest.anchor.y / Math.max(1, match.manifest.frameHeight);
      const centerYOffset = (anchorFracFromTop - 0.5) * worldH;
      aiSpriteMesh.scale.set(worldW, worldH, 1);
      aiSpriteMesh.position.set(player.x, player.y + centerYOffset, player.z);
      aiSpriteMesh.quaternion.copy(activeCam.quaternion);
      aiSpriteMesh.visible = true;
      playerRig.root.visible = false;
    }
  }
  /** `owed`: seconds and metres someone far off has gone without their body being moved. */
  type Someone = {
    rig: Rig3DInstance;
    key: string;
    x: number;
    z: number;
    yawRad: number;
    fighting?: boolean;
    /** Posed joint by joint the last time it was drawn. */
    posed?: boolean;
    body: DistantFigure | null;
    chibi: boolean;
    owed?: [number, number];
  } & Lean;
  const actorRigs = new Map<string, Someone>();
  const farPuppets = new Map<string, { key: string; puppet: FarPuppet3D; usingProxy: boolean; x: number; z: number; yawRad: number }>();
  const figures = new FigurePool<Someone>();
  /** The most other people drawn at once, the nearest first. */
  const MOST_PEOPLE = 12;
  const playerLean: Lean = {};
  let builtZoneId = '';
  let rafId = 0;
  let dragging = false;
  let dragMoved = false;
  let lastPointer = { x: 0, y: 0 };

  const adultAllowed = $derived.by(() => {
    session.version;
    return isAdultHooksAllowed(session.game?.player.age ?? 0);
  });

  $effect(() => {
    void art.id;
    void figureKeyOf(art.render);
    void activeRenderStyle.id;
    void effectiveCadence;
    void mode;
    styleDirty = true;
    lastRenderSig = '';
  });

  $effect(() => {
    if (mode === '2.5d') {
      cameraMode = 'isometric-25d';
      camCtrl.setMode('isometric-25d');
    } else if (cameraMode === 'isometric-25d' && mode === '3d') {
      cameraMode = 'third-person';
      camCtrl.setMode('third-person');
    }
  });

  $effect(() => {
    camCtrl.setOptions({ mode: cameraMode, fovDeg, headBob });
  });
  // Another camera starts from its own view, not from the one before it.
  $effect(() => {
    cameraMode;
    viewBefore = null;
  });

  $effect(() => {
    return worldMultiplayer.onChange(() => {
      mpRevision++;
    });
  });

  let lastPropSignature = '';
  $effect(() => {
    session.version;
    const g = session.game;
    if (!g) return;
    const sig = `${adultAllowed ? 1 : 0}|${activeWear}|${g.player.location}|${furnitureInPlace(g, g.player.location)
      .map((r) => `${r.roomId}:${r.id}`)
      .join(',')}`;
    if (sig !== lastPropSignature) {
      const hadPrev = lastPropSignature !== '';
      lastPropSignature = sig;
      if (hadPrev && scene && worldCtrl && builtRoom) {
        rebuildRoomGeometry();
      }
    }
  });

  function rebuildRoomGeometry() {
    if (!scene || !worldCtrl || !session.game) return;
    const zone = worldCtrl.getZone();
    const place = session.game.world.places[session.game.player.location];
    if (!place) return;
    builtZoneId = zone.zoneId;
    builtPlan = zone.plan;
    activeRoomId = zone.room.id;
    stations = zone.stations;
    const look = worldLook();
    const lookKey = `${look.style!.key}:${look.ink}`;
    if (builtRoom) {
      scene.remove(builtRoom.group);
      builtRoom.dispose();
      builtRoom = null;
    }
    dropBeyond();
    if (streetScene && (zone.kind !== 'exterior' || lookKey !== builtLook)) {
      scene.remove(streetScene.group);
      streetScene.dispose();
      streetScene = null;
    }
    if (!worldMats || lookKey !== builtLook) {
      worldMats?.dispose();
      worldMats = createWorldMaterials(look);
      forerunners.warmWorld(worldMats);
    }
    builtLook = lookKey;
    if (ceilingLamp) ceilingLamp.intensity = zone.kind === 'exterior' ? 0 : 1.1;
    if (zone.kind === 'exterior') {
      if (!streetScene) {
        streetScene = new StreetScene(
          worldMats,
          (id) =>
            canRenderCustomMeshOverrides(worldMultiplayer.connected) ? customAssetOverrides.getBuffer(makeOverrideSlotKey('building', id)) : null,
          () => {
            styleDirty = true;
            lastRenderSig = '';
          },
        );
        scene.add(streetScene.group);
      }
      return;
    }
    builtRoom = roomFor(place, zone, worldMats);
    scene.add(builtRoom.group);
  }

  /** The stairs you're on or near, and the storey at their other end. */
  function nearStairs(ctrl: WorldController) {
    const me = ctrl.getPlayer();
    return ctrl
      .getBeyond()
      .map((o) => ({ ...o, ...otherStorey(o.flight, mouthOf(o.flight), me) }))
      .sort((p, q) => q.lit - p.lit)
      .find((o) => o.lit > 0);
  }

  /** How far you see by your own lantern: 1 in a cave or a cellar, and in between on the way down to one. */
  function gloomOf(zone: InteriorZone, beyond: ReturnType<typeof nearStairs>): number {
    const [here, there] = [zone, beyond?.zone].map((z) => (z?.plan?.theme.dark ? 1 : 0)) as [number, number];
    return beyond ? here + (there - here) * beyond.over : here;
  }

  function dropBeyond() {
    if (!builtBeyond) return;
    scene?.remove(builtBeyond.room.group);
    builtBeyond.room.dispose();
    builtBeyond = null;
  }

  function roomFor(place: Place, zone: InteriorZone, mats: WorldMaterials): BuiltArchitecturalRoom {
    const game = session.game!;
    const age = game.player.age ?? ADULT_AGE;
    const placedPropIds = furnitureInPlace(game, place.id)
      .filter((row) => row.roomId === zone.room.id)
      .map((row) => externalFurnitureById(row.id, age)?.roomPropId)
      .filter((id): id is string => !!id);
    const mergedPropIds = placedPropIds.length ? [...new Set([...enabledRoomPropIds, ...placedPropIds])] : enabledRoomPropIds;
    const wp = resolveWorldProfile(game, place.district);
    const activeParty = npcImmersionOf(game).watchParties.at(-1);
    const guestNames = place.id === game.player.homeId && activeParty ? activeParty.guests.map((gr) => gr.guestName) : [];
    const made = buildArchitecturalRoom({
      game,
      place,
      zone,
      cameraMode,
      actorAge: age,
      allowAdultProps: adultAllowed && (activeWear === 'uncensored' || placedPropIds.length > 0),
      enabledPropIds: mergedPropIds,
      minute: minuteOfDay(game.world.time),
      screenStyle: wp.capabilities.screens,
      screenGlowHex: wp.atmosphere.screenGlowHex,
      ambientTintHex: wp.atmosphere.ambientTintHex,
      eraFamily: wp.eraFamily,
      watchPartyGuestNames: guestNames,
      roomPalette: {
        floorHex: wp.atmosphere.floorHex,
        wallHex: wp.atmosphere.wallHex,
        trimHex: wp.atmosphere.trimHex,
        ceilingHex: wp.atmosphere.ceilingHex,
        rugHex: wp.atmosphere.rugHex,
        wallFinish: wp.atmosphere.wallFinish,
        floorKind: wp.atmosphere.floorKind,
      },
      mats,
      customPropOverrides: canRenderCustomMeshOverrides(worldMultiplayer.connected) ? customAssetOverrides.getPropBufferMap() : undefined,
    });
    made.group.traverse((o) => {
      o.userData.skipFlat2D = true;
    });
    return made;
  }

  function resizeShadow(shadow: THREE.LightShadow, size: number) {
    if (shadow.mapSize.x === size && shadow.mapSize.y === size) return;
    shadow.mapSize.setScalar(size);
    shadow.map?.dispose();
    shadow.map = null;
  }

  let activeShadowQuality: ShadowQuality = 'medium';
  /** How far (m) from you things throw shadows: as far as the dots of the map stay small. */
  const SHADOW_REACH: Record<ShadowQuality, number> = { off: 13, low: 13, medium: 20, high: 28 };
  let shadowDirty = true;
  let lastShadowSig = '';
  let lastShadowUpdateMs = -1e9;
  function applyShadowQuality(quality: ShadowQuality) {
    activeShadowQuality = quality;
    shadowDirty = true;
    if (!keyLight || !renderer) return;
    if (quality === 'off') {
      keyLight.shadow.autoUpdate = false;
      keyLight.shadow.intensity = 0;
      closeShade.light.shadow.autoUpdate = false;
      closeShade.light.shadow.intensity = 0;
      renderer.shadowMap.needsUpdate = false;
      return;
    }
    keyLight.shadow.autoUpdate = true;
    keyLight.shadow.intensity = 1;
    if (quality === 'low') {
      resizeShadow(keyLight.shadow, 512);
      closeShade.light.shadow.autoUpdate = false;
      closeShade.light.shadow.intensity = 0;
    } else if (quality === 'medium') {
      resizeShadow(keyLight.shadow, 1024);
      closeShade.light.shadow.autoUpdate = false;
      closeShade.light.shadow.intensity = 0;
    } else {
      resizeShadow(keyLight.shadow, slowGpuMode ? 1024 : 2048);
      closeShade.light.shadow.intensity = 1;
      resizeShadow(closeShade.light.shadow, 1024);
    }
  }

  function setSlowMode(work: boolean) {
    slowWork = work;
    const on = slowWork || strain() > 0;
    if (on === slowGpuMode) return;
    slowGpuMode = on;
    if (!keyLight || !renderer) return;
    // Cheaper shadows, not none: turning them off changes every shader and freezes the game while they rebuild.
    applyShadowQuality(activeShadowQuality);
  }

  const unsubPerfPresets3D = perfPresets.subscribe(() => {
    applyShadowQuality(perfPresets.profile.shadowQuality);
    if (streetScene) {
      if (
        streetScene.setRenderProfile({
          lodNearM: perfPresets.profile.lodNearM,
          drawRangeM: perfPresets.profile.drawRangeM,
          meshDetail: perfPresets.profile.meshDetail,
          groundCover: perfPresets.profile.groundCover,
        })
      ) {
        styleDirty = true;
      }
    }
  });

  const worldLook = (): WorldLook => ({
    cel: activeRenderStyle.shading.toneBands > 0,
    ink: activeRenderStyle.lineArt.lineArtAmount > 0.1 ? activeRenderStyle.lineArt.inkColor : null,
    style: worldStyleOf(activeRenderStyle),
  });
  function actorArt3D(pal: RigPalette): { art: ArtStylePreset; renderStyleId: string; look: WorldLook } {
    const actorArt = session.game && pal.actorId ? artStyleForCharacter(session.game, String(pal.actorId), art) : art;
    if (actorArt === art) return { art, renderStyleId: activeRenderStyle.id, look: worldLook() };
    const rs = resolveRenderStyleFromRender(actorArt.render);
    return {
      art: actorArt,
      renderStyleId: rs.id,
      look: {
        cel: rs.shading.toneBands > 0,
        ink: rs.lineArt.lineArtAmount > 0.1 ? rs.lineArt.inkColor : null,
        style: worldStyleOf(rs),
      },
    };
  }
  /** People throw shadows onto the world. Only a style that lights them like real people puts any on themselves. */
  function dressForLight(rig: Rig3DInstance, isChibi = false, render = art.render) {
    closeShade.on = !isChibi && resolveStudioLighting(render).selfShadows;
    closeShade.dress(rig.root);
    standInLampLight(rig.root);
  }
  /** A figure for the world: an anime chibi, or the proportions of the actor's (or universe's) art style. */
  function buildFigure(pal: RigPalette): Rig3DInstance {
    const aStyle = actorArt3D(pal);
    if (useChibiFor(pal))
      return buildChibiRig(asWorn(tintedBySpills({ ...pal, wet: dampness(pal) })), aStyle.art.render, { ...aStyle.look, lift: worldMats!.lift });
    return buildProceduralAnimeRig(pal, aStyle.art.render, {
      detailPreset: ANATOMY_DETAIL_PRESETS.low,
      worldClothed: isWorldClothedFastPath(pal, adultAllowed),
    });
  }
  /** Short legs: up onto the seat or the bed they're using. */
  const lifted = (ctrl: WorldController) => ctrl.getCreatures().map((c) => ({ ...c, y: ctrl.groundAt(c.x, c.z) + c.up }));
  function seatDriverInLowDeck(rig: Rig3DInstance, floorY: number, deck: Deck, isChibi: boolean) {
    if (!isChibi) sitAtHeight(rig, floorY + 0.2);
    if (!deck.cabin) return;
    const { head } = rig.getJointWorldPositions();
    if (!head) return;
    // Keep crown (~0.13 m above head joint) cleanly >= 0.05 m below interior ceiling.
    const maxHeadY = floorY + deck.cabin.h - 0.18;
    if (head.y > maxHeadY) {
      rig.root.position.y -= head.y - maxHeadY;
      rig.root.updateMatrixWorld(true);
    }
  }
  function clampLimbsAboveSurface(rig: Rig3DInstance, minY: number) {
    const jw = rig.getJointWorldPositions();
    let lowest = Infinity;
    for (const k of ['lHip', 'rHip', 'lKnee', 'rKnee', 'lAnkle', 'rAnkle', 'lElbow', 'rElbow', 'lWrist', 'rWrist', 'head'] as const) {
      const p = jw[k];
      if (p && p.y < lowest) lowest = p.y;
    }
    if (Number.isFinite(lowest) && lowest < minY) {
      rig.root.position.y += minY - lowest;
      rig.root.updateMatrixWorld(true);
    }
  }
  function liftOntoSeat(rig: Rig3DInstance, bodyLoop: string, floorY: number, isChibi: boolean, localSeatH?: number) {
    if (!isChibi) {
      if (
        localSeatH !== undefined &&
        (localSeatH < 0.42 || localSeatH > 0.49) &&
        (bodyLoop === 'seated' || bodyLoop === 'seated-lean' || bodyLoop === 'lounging' || bodyLoop === 'leaning')
      ) {
        sitAtHeight(rig, floorY + localSeatH + (localSeatH > 0.49 ? 0.08 : 0.09));
      }
      return;
    }
    if (!needsSeatLift(bodyLoop)) return;
    const { lHip, rHip } = rig.getJointWorldPositions();
    if (!lHip || !rHip) return;
    const lift = seatLift(bodyLoop, (lHip.y + rHip.y) / 2 - floorY, localSeatH);
    if (lift > 0) {
      rig.root.position.y += lift;
      rig.root.updateMatrixWorld(true);
    }
  }
  let handled = false;
  const [leftHand, rightHand] = [new THREE.Vector3(), new THREE.Vector3()];
  /** Put the hands on the reins, or a palm on the animal; null lets go. */
  function handsOn(rig: Rig3DInstance, who: WorldActorState | null, t: number) {
    if (!who && !handled) return;
    handled = !!who;
    if (!who) return letGo(rig);
    const touch = worldCtrl?.touching;
    const stroking = !!who && !!touch && who.motion?.startsWith('petting');
    const holding = who?.motion === 'riding' || who?.motion === 'driving';
    // Both hands on the rod, one ahead of the other.
    const rod = who?.motion?.startsWith('fishing') ? worldCtrl?.getTackle() : null;
    if (rod) {
      const [a, b] = [rod.tackle.rod[0]!, rod.tackle.rod[1]!];
      const along = (v: THREE.Vector3, k: number) => v.set(a[0] + (b[0] - a[0]) * k, rod.ground + a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
      along(rightHand, 0.02);
      along(leftHand, 0.24);
    }
    if (who && (stroking || holding)) {
      const [sin, cos] = [Math.sin(who.yawRad), Math.cos(who.yawRad)];
      const put = (v: THREE.Vector3, side: number, ahead: number, y: number) =>
        v.set(who.x + sin * ahead + cos * side, y, who.z + cos * ahead - sin * side);
      if (holding) {
        put(leftHand, 0.09, 0.36, who.y + HIP_HEIGHT + 0.2);
        put(rightHand, -0.09, 0.36, who.y + HIP_HEIGHT + 0.2);
      } else {
        // Back and forth along the coat.
        const stroke = Math.sin(t * 4.2) * 0.07;
        leftHand.set(touch!.x + cos * stroke, touch!.y + 0.02, touch!.z - sin * stroke);
      }
    }
    const tool = who && hasTool(who.motion) ? rig.getJointWorldPositions().rWrist : null;
    const other = tool && otherHand(who!.motion!, t, tool, who!.yawRad);
    if (other) leftHand.set(other.x, other.y, other.z);
    rig.setHandIkTarget?.('left', stroking || holding || rod || other ? leftHand : null);
    rig.setHandIkTarget?.('right', holding || rod ? rightHand : null);
  }
  const fightGear = new FightGear3D();
  const handTools = new HandTools3D();
  let tooled: Rod[] = [];
  /** The axe or saw somebody is at work with. */
  function workWith(rig: Rig3DInstance, who: { motion?: string; yawRad: number }, t: number) {
    const { rWrist } = hasTool(who.motion) ? rig.getJointWorldPositions() : {};
    if (rWrist) tooled.push(...toolRods(who.motion!, t, rWrist, who.yawRad));
  }
  const fightFx = new FightFx3D();
  const stains3D = new Stains3D();
  const rain = new Rain3D();
  const snow = new Snow3D();
  let armed: Armed[] = [];
  /** Take up a fighting stance: the body from the pose, and both hands to where sword and shield are. */
  function takeStance(rig: Rig3DInstance, who: WorldActorState): FightBody {
    const stance = who.stance!;
    const body = fightBody(stance);
    const limp = stance.phase === 'down' || stance.phase === 'fall';
    const grip = limp ? 'relaxed' : 'fist';
    rig.setAnimationState?.({ leftHandPose: grip, rightHandPose: grip });
    if (rig.applyJoints?.(body.joints, { toes: body.toes, quick: true })) {
      // The arms are already where they go, but a second hand goes to where this body really holds the thing.
      const to = secondHand({ stance, body, joints: rig.getJointWorldPositions(), at: who });
      rig.setHandIkTarget?.('right', null);
      rig.setHandIkTarget?.('left', to && leftHand.set(to.x, to.y, to.z), 'fist');
      return body;
    }
    rig.applyPose(body.pose);
    for (const [side, v, at] of [
      ['left', leftHand, body.strap],
      ['right', rightHand, body.grip],
    ] as const) {
      // prettier-ignore
      const p = outOf(at, who);
      rig.setHandIkTarget?.(side, v.set(p.x, p.y, p.z), 'fist');
    }
    return body;
  }
  /** Hands on a thing, on furniture or on a cart: the arms go there. */
  function reachOut(rig: Rig3DInstance, who: WorldActorState) {
    const at = who.hands!;
    const size = playerChibi ? CHIBI_HANDS : (who.physicalHeightM ?? 1.7) / 1.7;
    for (const [side, v] of [
      ['left', leftHand],
      ['right', rightHand],
    ] as const) {
      const p = at[side];
      if (!p) {
        rig.setHandIkTarget?.(side, null);
        continue;
      }
      const w = outOf({ x: p.x * size, y: p.y * size, z: p.z * size }, who);
      rig.setHandIkTarget?.(side, v.set(w.x, w.y, w.z));
    }
  }
  const busyGait = freshGait();
  function letGo(rig: Rig3DInstance) {
    for (const side of ['left', 'right'] as const) rig.setHandIkTarget?.(side, null);
    rig.setAnimationState?.({ leftHandPose: 'relaxed', rightHandPose: 'relaxed' });
  }
  /** Someone out cold, exactly as they fell. */
  const offBalance = (who: WorldActorState, joints: JointWorldMap) => (who.sway ? unsteady(joints, who.sway, who.hands) : joints);
  const layDown = (rig: Rig3DInstance, who: WorldActorState) =>
    who.motion === 'fallen' &&
    who.posture === 'lie' &&
    !!rig.applyJoints?.(who.limp ?? fallenJoints(fallsForward(who.id)), { quick: true, above: who.limp && offFloor(who.limp) });
  /** Someone who isn't themselves, swaying where they stand. */
  const setAdrift = (rig: Rig3DInstance, who: WorldActorState, elapsed: number) =>
    who.motion === 'adrift' && who.locomotion === 'idle' && !!rig.applyJoints?.(adriftBody(who.id, elapsed).joints, { quick: true });
  /** Lie a swimmer in the water, chin just clear of it; or upright and shoulder-deep when keeping their head up. */
  const lying = new WeakMap<Rig3DInstance, { flat: number; throat: number }>();
  function floatAt(rig: Rig3DInstance, who: Pick<WorldActorState, 'motion' | 'yawRad' | 'water' | 'pitchRad' | 'y'>, dt: number) {
    // Eased, so going under or setting off is one movement.
    const want = lieOf(who);
    const lay = lying.get(rig) ?? { ...want };
    lying.set(rig, lay);
    lay.flat += (want.flat - lay.flat) * Math.min(1, dt * 5);
    lay.throat += (want.throat - lay.throat) * Math.min(1, dt * 9);
    rig.root.rotation.set(lay.flat, who.yawRad, 0, 'YXZ');
    // They turn about their middle, not their feet.
    const back = MIDDLE * Math.sin(lay.flat);
    rig.root.position.x -= Math.sin(who.yawRad) * back;
    rig.root.position.z -= Math.cos(who.yawRad) * back;
    rig.root.updateMatrixWorld(true);
    const { neck, lShoulder, rShoulder } = rig.getJointWorldPositions();
    const throat = neck?.y ?? ((lShoulder?.y ?? 0) + (rShoulder?.y ?? 0)) / 2;
    if (!Number.isFinite(throat)) return;
    rig.root.position.y += who.y + lay.throat - throat;
    rig.root.updateMatrixWorld(true);
  }
  function sitAtHeight(rig: Rig3DInstance, y: number) {
    const { lHip, rHip } = rig.getJointWorldPositions();
    if (!lHip || !rHip) return;
    rig.root.position.y += y - (lHip.y + rHip.y) / 2;
    rig.root.updateMatrixWorld(true);
  }
  const figureKey = (who: Pick<WorldActorState, 'id' | 'name'>, pal: RigPalette) => {
    const isChibi = useChibiFor(pal);
    const aStyle = actorArt3D(pal);
    return `${actorRigCacheKey(who, pal, aStyle.renderStyleId)}|${figureKeyOf(aStyle.art.render)}|${figure}|${isChibi ? 'chibi' : 'reg'}|${pal.topStyle ?? ''}/${pal.bottomStyle ?? ''}/${pal.shoeLayer ?? ''}/${pal.underwearTop ?? ''}/${pal.underwearBottom ?? ''}/${pal.underwearColor ?? ''}|${isWorldClothedFastPath(pal, adultAllowed) ? 'wc' : 'wf'}${isChibi ? `${dampness(pal)}/${pal.grime ?? 0}/${pal.faded ?? 0}/${(pal.stains ?? []).map((s) => s.color + s.much)}` : ''}`;
  };
  /** Chibi figures are painted in their colours, so theirs change in three steps. */
  const dampness = (pal: RigPalette) => Math.ceil((pal.wet ?? 0) * 2) / 2;

  let overrideRevision = 0;
  let localMeshes = canRenderCustomMeshOverrides(worldMultiplayer.connected);
  function refreshOverrides() {
    overrideRevision++;
    localMeshes = canRenderCustomMeshOverrides(worldMultiplayer.connected);
    if (streetScene) {
      streetScene.group.removeFromParent();
      streetScene.dispose();
      streetScene = null;
    }
    if (scene && worldCtrl && worldMats) rebuildRoomGeometry();
    styleDirty = true;
    lastRenderSig = '';
  }

  function syncPlayerRig() {
    // Anime figures share the room's light, so they wait for the room.
    if (!scene || !worldCtrl || (figure === 'anime' && !worldMats)) return;
    const p = worldCtrl.getPlayer();
    const homeNow = session.game ? homeLiveOf(session.game.world, session.game.player.id) : null;
    const privacyNow = resolvePrivacyWearForHome(homeNow, activeWear, session.game?.player.age, adultAllowed, getPrivacyMosaic() === 'on');
    const basePal = resolveActorPaletteForWorld(session.game, p, activeWear, adultAllowed, privacyNow);
    const baseH = (basePal.heightScale ?? 1) * 1.7;
    const pal =
      !useChibiFor(basePal) && p.physicalHeightM !== undefined && Math.abs(p.physicalHeightM - baseH) >= 0.02
        ? { ...basePal, heightScale: Math.max(0.55, Math.min(2.2, p.physicalHeightM / 1.7)) }
        : basePal;
    const key = figureKey(p, pal) + '/' + overrideRevision;
    if (playerRig && playerRigKey === key) return playerChibi ? undefined : playerRig.setWet?.(pal.wet ?? 0, pal);
    if (playerRig) {
      scene.remove(playerRig.root);
      playerRig.dispose();
      playerRig = null;
    }
    const isChibi = useChibiFor(pal);
    playerPalette = pal;
    playerNameForPolish = p.name;
    playerRig = buildFigure(pal);
    playerChibi = isChibi;
    if (worldCtrl) {
      worldCtrl.handSize = isChibi ? CHIBI_HANDS : null;
      Object.assign(worldCtrl.getHands(), { shownUp: 0, shownIn: 1 });
    }
    playerBody = isChibi ? null : new DistantFigure(playerRig.root);
    playerRig.applyPose(BUILTIN_POSES['studio-stand'] ?? Object.values(BUILTIN_POSES)[0]!);
    dressForLight(playerRig, isChibi, actorArt3D(pal).art.render);
    playerRigKey = key;
    if (!isChibi) playerRig.setWet?.(pal.wet ?? 0, pal);
    styleDirty = true;
    shadowDirty = true;
    scene.add(playerRig.root);
    const buffer = localMeshes ? customAssetOverrides.getBuffer('character:player') : null;
    if (buffer) {
      const revision = overrideRevision;
      const fallback = playerRig;
      void loadVrmOrGlbFromBuffer(buffer)
        .then((rig) => {
          if (!scene || playerRig !== fallback || revision !== overrideRevision || !canRenderCustomMeshOverrides(worldMultiplayer.connected)) {
            rig.dispose();
            return;
          }
          rig.root.position.copy(fallback.root.position);
          rig.root.quaternion.copy(fallback.root.quaternion);
          rig.root.visible = fallback.root.visible;
          rig.applyPose(BUILTIN_POSES['studio-stand'] ?? Object.values(BUILTIN_POSES)[0]!);
          scene.remove(fallback.root);
          fallback.dispose();
          playerRig = rig;
          playerBody = null;
          playerChibi = false;
          scene.add(rig.root);
          styleDirty = true;
          shadowDirty = true;
          lastRenderSig = '';
        })
        .catch(() => {
          /* Procedural player remains available on loader failure. */
        });
    }
  }

  function actorVitalityOf(charId?: string): { energy01: number; mood01: number } {
    return actorVitalityFromGame(session.game, charId ?? session.game?.player.id);
  }

  const standingUp = (me: WorldActorState): Parameters<typeof postureToBodyLoop> => {
    const [ready] = readyForWorldActivity([me], me.roomId);
    return [ready!.posture, ready!.locomotion];
  };
  /** CSS pixels from head to foot for someone standing there (DPR-independent for consistent LOD thresholds). */
  function tallOnScreen(x: number, y: number, z: number): number {
    const cam = cameraMode === 'isometric-25d' ? orthoCam : perspCam;
    const high = canvasEl?.clientHeight ?? 0;
    if (!cam || !high) return Infinity;
    if (cam instanceof THREE.OrthographicCamera) return ((1.75 * cam.zoom) / Math.max(0.1, cam.top - cam.bottom)) * high;
    const far = Math.hypot(cam.position.x - x, cam.position.y - y - 1, cam.position.z - z);
    return ((1.75 * cam.zoom) / (2 * Math.max(0.3, far) * Math.tan((cam.fov * Math.PI) / 360))) * high;
  }
  const palettes = new WorldPalettes();
  const actorFrustum = new THREE.Frustum();
  /** What animals are in the picture, from the same camera as the people. */
  const animalView = (at: { x: number; z: number }): AnimalView => ({
    x: at.x,
    z: at.z,
    sees: (x, y, z, radius) => {
      actorSphere.center.set(x, y, z);
      const was = actorSphere.radius;
      actorSphere.radius = radius;
      const seen = actorFrustum.intersectsSphere(actorSphere);
      actorSphere.radius = was;
      return seen;
    },
  });
  const actorFrustumMat = new THREE.Matrix4();
  const actorSphere = new THREE.Sphere(new THREE.Vector3(), 1.45);
  let activeActorFrame = 0;

  function syncSecondaryActors(actors: readonly WorldActorState[], dt: number, elapsed: number, cam?: THREE.Camera | null) {
    if (!scene) return;
    activeActorFrame++;
    const me = worldCtrl?.getPlayer();
    const gap = (a: WorldActorState) => (me ? Math.hypot(a.x - me.x, a.z - me.z) : 0);
    const maxPeople = Math.min(MOST_PEOPLE, activePerf().maxPeople);
    const drawn = [...actors].sort((a, b) => gap(a) - gap(b)).slice(0, maxPeople);
    const activeIds = new Set(drawn.map((a) => a.id));
    for (const [id, entry] of actorRigs.entries()) {
      if (!activeIds.has(id)) {
        scene.remove(entry.rig.root);
        letGo(entry.rig);
        actorRigs.delete(id);
        figures.leave(id, entry);
      }
    }
    for (const [id, fp] of farPuppets.entries()) {
      if (!activeIds.has(id)) {
        scene.remove(fp.puppet.root);
        fp.puppet.dispose();
        farPuppets.delete(id);
      }
    }
    const npcLod = activePerf().npcLod;
    if (cam) {
      actorFrustumMat.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      actorFrustum.setFromProjectionMatrix(actorFrustumMat);
    }
    let visCount = 0;
    let cullCount = 0;
    for (const actor of drawn) {
      const basePal = palettes.of(session.game, session.version, actor, undefined, adultAllowed);
      const baseH = (basePal.heightScale ?? 1) * 1.7;
      const pal =
        !useChibiFor(basePal) && actor.physicalHeightM !== undefined && Math.abs(actor.physicalHeightM - baseH) >= 0.02
          ? { ...basePal, heightScale: Math.max(0.55, Math.min(2.2, actor.physicalHeightM / 1.7)) }
          : basePal;
      const key = figureKey(actor, pal);
      const actorDist = gap(actor);
      const screenPx = tallOnScreen(actor.x, actor.y, actor.z);
      const eligibleProxy =
        npcLod !== 'off' && !actor.stance && !actor.motion && !isAloft(actor) && !isSwimming(actor) && !actor.rides && !fartherIds.has(actor.id);
      const prevProxy = farPuppets.get(actor.id);
      const wasProxy = !!prevProxy?.usingProxy;
      const enterDist = npcLod === 'aggressive' ? 13 : 20;
      const exitDist = npcLod === 'aggressive' ? 10.5 : 17;
      const enterPx = npcLod === 'aggressive' ? 85 : 62;
      const exitPx = npcLod === 'aggressive' ? 96 : 72;
      const wantProxy = eligibleProxy && (wasProxy ? actorDist > exitDist || screenPx < exitPx : actorDist > enterDist || screenPx < enterPx);

      if (wantProxy) {
        let entry = actorRigs.get(actor.id);
        if (entry) entry.rig.root.visible = false;
        let fp = prevProxy;
        if (!fp || fp.key !== key) {
          if (fp) {
            scene.remove(fp.puppet.root);
            fp.puppet.dispose();
          }
          const puppet = new FarPuppet3D(
            {
              skin: pal.skin,
              hair: pal.hair,
              top: pal.top,
              bottom: pal.bottom,
              shoes: pal.shoes,
              heightM: (pal.heightScale ?? 1) * 1.68,
              wearMode: actor.wearMode,
            },
            actor.id.charCodeAt(actor.id.length - 1),
          );
          fp = { key, puppet, usingProxy: true, x: actor.x, z: actor.z, yawRad: actor.yawRad };
          farPuppets.set(actor.id, fp);
          scene.add(puppet.root);
        }
        fp.usingProxy = true;
        if (cam) {
          actorSphere.center.set(actor.x, actor.y + 0.9, actor.z);
          const inView = actorFrustum.intersectsSphere(actorSphere);
          fp.puppet.root.visible = inView;
          if (!inView) {
            cullCount++;
            continue;
          }
        } else {
          fp.puppet.root.visible = true;
        }
        visCount++;
        const speedMps = actor.speedMps ?? (dt > 1e-4 ? Math.hypot(actor.x - fp.x, actor.z - fp.z) / dt : 0);
        fp.x = actor.x;
        fp.z = actor.z;
        fp.yawRad = actor.yawRad;
        fp.puppet.update(actor.x, actor.y, actor.z, actor.yawRad, speedMps, elapsed, actor.posture);
        continue;
      }

      if (prevProxy) {
        prevProxy.usingProxy = false;
        prevProxy.puppet.root.visible = false;
      }

      let entry = actorRigs.get(actor.id);
      if (!entry || entry.key !== key) {
        const made: Someone | null =
          figures.back(actor.id, key) ??
          figures.make(() => {
            const isChibi = useChibiFor(pal);
            const rig = buildFigure(pal);
            rig.applyPose(BUILTIN_POSES['studio-stand'] ?? Object.values(BUILTIN_POSES)[0]!);
            dressForLight(rig, isChibi, actorArt3D(pal).art.render);
            return { rig, key, x: 0, z: 0, yawRad: 0, body: isChibi ? null : new DistantFigure(rig.root), chibi: isChibi };
          });
        // Their turn comes. Until then they wear what they had on.
        if (!made && !entry) continue;
        if (made) {
          if (entry) {
            scene.remove(entry.rig.root);
            entry.rig.dispose();
          }
          entry = Object.assign(made, { x: actor.x, z: actor.z, yawRad: actor.yawRad });
          actorRigs.set(actor.id, entry);
          styleDirty = true;
          scene.add(entry.rig.root);
        }
      }
      if (!entry) continue;
      if (!entry.chibi) entry.rig.setWet?.(pal.wet ?? 0, pal);
      if (entry.body) {
        if (npcLod === 'off') {
          if (entry.body.look(999, { forceOff: true })) styleDirty = true;
        } else if (entry.rig.root.visible) {
          const stripOutlines = npcLod === 'aggressive' || actorDist > 12 || screenPx < 120;
          if (entry.body.look(screenPx, { stripOutlines })) styleDirty = true;
        }
        entry.rig.setFar?.(entry.body.far);
      }
      const allowNpcShadow = actorDist <= 14;
      if (entry.rig.root.userData.npcShadow !== allowNpcShadow) {
        entry.rig.root.userData.npcShadow = allowNpcShadow;
        entry.rig.root.traverse((o) => {
          if (o instanceof THREE.Mesh && !/_outline$/i.test(o.name)) o.castShadow = allowNpcShadow;
        });
      }
      let rx = actor.x;
      let rz = actor.z;
      // Residents already stand where the furniture wants them.
      for (const st of actor.motion || fartherIds.has(actor.id) ? [] : stations) {
        const dx = rx - st.x;
        const dz = rz - st.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.72) {
          const push = 0.72 - dist;
          const nx = dist > 1e-3 ? dx / dist : 0.707;
          const nz = dist > 1e-3 ? dz / dist : 0.707;
          rx += nx * push;
          rz += nz * push;
        }
      }
      const prevX = entry.x;
      const prevZ = entry.z;
      const prevYaw = entry.yawRad;
      // Whoever rides goes exactly where that goes.
      if (!actor.rides && (actor.kind === 'peer' || (actor.kind === 'companion' && worldMultiplayer.connected))) {
        const alpha = Math.min(1, dt * 12);
        entry.x += (rx - entry.x) * alpha;
        entry.z += (rz - entry.z) * alpha;
        let diff = (actor.yawRad - entry.yawRad) % (Math.PI * 2);
        if (diff > Math.PI) diff -= Math.PI * 2;
        else if (diff < -Math.PI) diff += Math.PI * 2;
        entry.yawRad += diff * alpha;
      } else {
        entry.x = rx;
        entry.z = rz;
        entry.yawRad = actor.yawRad;
      }
      const distDelta = actor.distanceDeltaM ?? Math.hypot(entry.x - prevX, entry.z - prevZ);
      const speedMps = actor.speedMps ?? (dt > 1e-4 ? distDelta / dt : 0);
      const angVel = actor.angularVelRadPerSec ?? (dt > 1e-4 ? (entry.yawRad - prevYaw) / dt : 0);
      const vit = actorVitalityOf(actor.kind === 'npc' ? actor.id : undefined);

      entry.rig.root.position.set(entry.x, actor.y + (actor.ducking ? -0.18 : 0), entry.z);
      const sway = leanOf(entry, actor.stance || actor.posture !== 'stand' ? 0 : speedMps, angVel, dt);
      entry.rig.root.rotation.set(sway.pitch, entry.yawRad, sway.roll, 'YXZ');
      // Frustum cull off-screen secondary NPCs (skip rig.update & matrixWorld recompute!).
      if (cam) {
        actorSphere.center.set(entry.x, actor.y + 0.9, entry.z);
        const inView = actorFrustum.intersectsSphere(actorSphere);
        entry.rig.root.visible = inView;
        if (!inView) {
          cullCount++;
          continue;
        }
      }
      visCount++;
      // Throttle calm on-screen NPCs (>10m: ~30 Hz, >22m: ~20 Hz) while keeping smooth root placement.
      const idHash = actor.id.charCodeAt(actor.id.length - 1);
      const plain =
        (entry.body?.far || actorDist > 10) &&
        !actor.stance &&
        !actor.sway &&
        !entry.fighting &&
        actor.posture === 'stand' &&
        !actor.motion &&
        !isAloft(actor) &&
        !isSwimming(actor);
      const throttleHit = actorDist > 22 ? activeActorFrame % 3 !== idHash % 3 : actorDist > 10 ? (activeActorFrame + idHash) % 2 !== 0 : !entry.owed;
      if (plain && throttleHit) {
        entry.owed = [dt + (entry.owed?.[0] ?? 0), distDelta + (entry.owed?.[1] ?? 0)];
        continue;
      }
      const [owedS, owedM] = entry.owed ?? [0, 0];
      entry.owed = undefined;
      const fighting = actor.stance ? takeStance(entry.rig, actor) : null;
      if (!fighting && entry.fighting) letGo(entry.rig);
      entry.fighting = !!fighting;
      // About to lose their balance, they only stand or stumble: the same legs as in the flat views.
      const reels =
        !fighting &&
        !!actor.sway &&
        actor.posture === 'stand' &&
        !!entry.rig.applyJoints?.(offBalance(actor, gaitBody(freshGait())), { quick: true });
      const flat = reels || (!fighting && (layDown(entry.rig, actor) || setAdrift(entry.rig, actor, elapsed)));
      // Up again: their limbs go back to where a standing body has them.
      if (entry.posed && !flat && !fighting) entry.rig.applyPose(BUILTIN_POSES['studio-stand'] ?? Object.values(BUILTIN_POSES)[0]!);
      entry.posed = flat;
      const act = fighting || flat ? { bodyLoop: 'pose-static' as const, pose: fighting?.pose } : actingOf(actor, elapsed);
      if (act?.pose && !fighting) entry.rig.applyPose(act.pose);
      const bodyLoop = act?.bodyLoop ?? postureToBodyLoop(actor.posture, actor.locomotion);
      entry.rig.setAnimationState?.({
        bodyLoop,
        locomotion: {
          speedMps,
          forwardSpeedMps: actor.forwardSpeedMps ?? speedMps,
          strafeSpeedMps: actor.strafeSpeedMps ?? 0,
          angularVelRadPerSec: angVel,
          distanceDeltaM: distDelta + owedM,
          energy01: vit.energy01,
          mood01: vit.mood01,
        },
      });
      entry.rig.update?.(dt + owedS, elapsed);
      if (actor.floorY !== undefined && isAloft(actor)) continue;
      if (isSwimming(actor) || actor.motion === 'drifting') {
        floatAt(entry.rig, { ...actor, yawRad: entry.yawRad }, dt);
        continue;
      }
      if (flat || (fighting && entry.rig.applyJoints)) {
        // Already resting on the ground.
      } else if (act?.pose && actor.rides && !actor.rides.spec.deck) sitAtHeight(entry.rig, actor.y + HIP_HEIGHT);
      else if (actor.rides?.spec.deck?.low) seatDriverInLowDeck(entry.rig, actor.y, actor.rides.spec.deck, entry.chibi);
      else if (act?.pose && !(entry.chibi && actor.posture === 'sit'))
        setDown(entry.rig, act.pose, { x: entry.x, y: actor.y, z: entry.z, yawRad: entry.yawRad });
      else {
        const localSeatH = worldCtrl?.localSeatHeightAt(actor.x, actor.z, actor.y, actor.rides);
        liftOntoSeat(entry.rig, act?.pose ? 'seated' : bodyLoop, actor.y, entry.chibi, localSeatH);
      }
      if (fighting) armed.push({ id: actor.id, at: actor, stance: actor.stance!, body: fighting, joints: entry.rig.getJointWorldPositions() });
      else workWith(entry.rig, { motion: actor.motion, yawRad: entry.yawRad }, elapsed);
    }
    perfProfiler.setCounter('actorsVisible', visCount + (playerRig?.root.visible ? 1 : 0));
    perfProfiler.setCounter('actorsCulled', cullCount);
  }

  /** Rest a held pose on the floor: low ones would otherwise hang in the air. */
  function setDown(rig: Rig3DInstance, pose: SkeletonPose, at: { x: number; y: number; z: number; yawRad: number }) {
    const { pitch, lift } = groundPose(rig.getJointWorldPositions(), pose, at);
    if (!pitch && !lift) return;
    rig.root.rotation.x = pitch;
    rig.root.position.y = at.y + lift;
    rig.root.updateMatrixWorld(true);
  }

  /** Move in on the player while they do something hands-on, to where it can be seen, and back afterwards. */
  function frameAct(perch: Perch | null, dt: number, toward: number | null, fighting = false, farM = 0) {
    const cur = camCtrl.getOptions();
    if ((perch || toward !== null) && !viewBefore) viewBefore = { yawRad: cur.yawRad, pitchRad: cur.pitchRad, distanceM: cur.distanceM };
    if (!viewBefore) return;
    let want = viewBefore;
    if (perch) {
      const near = cameraMode === 'isometric-25d' ? 0.68 : cameraMode === 'third-person' ? 0.9 : 0.72;
      want = { ...viewBefore, distanceM: viewBefore.distanceM * near };
      // From the open side of whatever they're at; the fixed views keep their own angle.
      const into = perch.on ? perch.on.yaw : null;
      if (cameraMode === 'third-person')
        want = { ...want, pitchRad: 0.3, yawRad: into === null ? 0.35 : into + Math.PI - 0.45 * Math.sign(perch.on!.reach.x || 1) };
      else if (cameraMode === 'first-person' && into !== null) want = { ...want, pitchRad: -0.55, yawRad: into + Math.PI };
    } else if (toward !== null) {
      // From the side, so both of you are in view: whichever side is nearer.
      const side = [toward + Math.PI / 2 + 0.3, toward - Math.PI / 2 - 0.3].sort((a, b) => Math.cos(b - cur.yawRad) - Math.cos(a - cur.yawRad))[0]!;
      // Further back on a phone, where the view above the words is small.
      want = { ...viewBefore, distanceM: viewBefore.distanceM * (ui.narrow ? 1.5 : 0.85) };
      if (cameraMode === 'third-person') want = { ...want, pitchRad: 0.22, yawRad: side };
      // Over the shoulder on your shield side, to see what is coming.
      if (fighting && cameraMode === 'third-person')
        // The further off they are, the more it looks straight at them, past your shoulder.
        want = {
          ...want,
          pitchRad: 0.3 - 0.13 * Math.min(1, Math.max(0, (farM - 3) / 6)),
          yawRad: toward + Math.PI + 0.85 - 0.5 * Math.min(1, Math.max(0, (farM - 3) / 6)),
          distanceM: viewBefore.distanceM * (1 - 0.32 * Math.min(1, Math.max(0, (farM - 3) / 6))),
        };
      // From above, back far enough for both.
      else if (fighting && cameraMode === 'isometric-25d')
        want = { ...want, distanceM: viewBefore.distanceM * Math.max(0.85, Math.min(1.7, farM / 7)) };
      else if (cameraMode === 'first-person') want = { ...want, pitchRad: 0, yawRad: toward + Math.PI };
    }
    const k = 1 - Math.exp(-dt * 5);
    const turn = Math.atan2(Math.sin(want.yawRad - cur.yawRad), Math.cos(want.yawRad - cur.yawRad));
    const left = Math.abs(turn) + Math.abs(want.pitchRad - cur.pitchRad) + Math.abs(want.distanceM - cur.distanceM);
    camCtrl.setOptions({
      yawRad: cur.yawRad + turn * k,
      pitchRad: cur.pitchRad + (want.pitchRad - cur.pitchRad) * k,
      distanceM: cur.distanceM + (want.distanceM - cur.distanceM) * k,
    });
    if (!perch && toward === null && left < 0.02) viewBefore = null;
  }

  function interactWithStation(station: ActivityStation) {
    dispatchWorldStation(worldCtrl, station, {
      onPosture: (p) => {
        activePosture = p;
      },
      onNotice: (msg) => {
        statusNotice = msg;
      },
      onHairStation: (kind) => {
        hairStationModal = kind;
      },
    });
  }

  /** The same for the prompts, the E key and clicking. */
  function use(thing: Interactable) {
    if (street.use(thing)) return;
    if (thing.blocked) statusNotice = thing.blocked;
    else if (thing.station) interactWithStation(thing.station);
    else if (thing.target) {
      void street.approachAndTalk(thing.target);
    }
  }

  function tryStation(st: ActivityStation) {
    const blocked = session.game ? stationBlocked(session.game, st) : null;
    if (blocked) statusNotice = blocked;
    else interactWithStation(st);
  }

  type PickedTarget =
    | { kind: 'thing'; id: string; label: string; x: number; z: number; dist: number }
    | { kind: 'npc'; id: string; label: string; x: number; z: number; dist: number }
    | { kind: 'station'; id: string; label: string; x: number; z: number; dist: number; station: ActivityStation }
    | {
        kind: 'portal';
        id: string;
        label: string;
        x: number;
        z: number;
        dist: number;
        portalKind: WorldPortal['kind'];
        targetRoomId?: string;
        targetPlaceId?: string;
      };

  function pickWorldTarget(px: number, py: number, rect: DOMRect, activeCam: THREE.Camera): PickedTarget | null {
    if (!worldCtrl) return null;
    const proj = new THREE.Vector3();
    let best: PickedTarget | null = null;
    const consider = (cand: PickedTarget, maxR: number) => {
      if (cand.dist <= maxR && (!best || cand.dist < best.dist)) best = cand;
    };

    for (const npc of worldCtrl.getNpcsInRoom()) {
      const entry = actorRigs.get(npc.id);
      const nx = entry?.x ?? npc.x;
      const nz = entry?.z ?? npc.z;
      if (worldCtrl.behindWalls(nx, nz, npc.y)) continue;
      proj.set(nx, 1.0, nz).project(activeCam);
      if (proj.z < -1 || proj.z > 1) continue;
      const sx = (proj.x * 0.5 + 0.5) * rect.width;
      const sy = (-proj.y * 0.5 + 0.5) * rect.height;
      consider({ kind: 'npc', id: npc.id, label: npc.name, x: nx, z: nz, dist: Math.hypot(px - sx, py - sy) }, 44);
    }
    for (const st of stations) {
      proj.set(st.x, 0.55, st.z).project(activeCam);
      if (proj.z < -1 || proj.z > 1) continue;
      const sx = (proj.x * 0.5 + 0.5) * rect.width;
      const sy = (-proj.y * 0.5 + 0.5) * rect.height;
      consider({ kind: 'station', id: st.id, label: st.label, x: st.x, z: st.z, dist: Math.hypot(px - sx, py - sy), station: st }, 34);
    }
    for (const p of worldCtrl.getZone().portals) {
      proj.set(p.x, 0.45, p.z).project(activeCam);
      if (proj.z < -1 || proj.z > 1) continue;
      const sx = (proj.x * 0.5 + 0.5) * rect.width;
      const sy = (-proj.y * 0.5 + 0.5) * rect.height;
      const lbl = p.kind === 'exit' ? 'Go outside' : p.label;
      consider(
        {
          kind: 'portal',
          id: p.id,
          label: lbl,
          x: p.x,
          z: p.z,
          dist: Math.hypot(px - sx, py - sy),
          portalKind: p.kind,
          targetRoomId: p.targetRoomId,
          targetPlaceId: p.targetPlaceId,
        },
        34,
      );
    }
    for (const a of worldCtrl.getAnimals()) {
      proj.set(a.x, a.y + a.h * 0.6, a.z).project(activeCam);
      if (a.ridden || a.pulls || proj.z < -1 || proj.z > 1) continue;
      const [sx, sy] = [(proj.x * 0.5 + 0.5) * rect.width, (-proj.y * 0.5 + 0.5) * rect.height];
      consider({ kind: 'thing', id: `animal:${a.id}`, label: a.name, x: a.x, z: a.z, dist: Math.hypot(px - sx, py - sy) }, 46);
    }
    for (const t of worldCtrl.getLooseThings()) {
      proj.set(t.x, t.y + t.h / 2, t.z).project(activeCam);
      if (proj.z < -1 || proj.z > 1) continue;
      const sx = (proj.x * 0.5 + 0.5) * rect.width;
      const sy = (-proj.y * 0.5 + 0.5) * rect.height;
      // A game set on a table is there to be played.
      const st = t.kind === 'item' && stations.find((q) => q.id === `set:${t.id}`);
      if (st) {
        consider({ kind: 'station', id: st.id, label: st.label, x: st.x, z: st.z, dist: Math.hypot(px - sx, py - sy), station: st }, 40);
        continue;
      }
      consider({ kind: 'thing', id: `${t.kind}:${t.id}`, label: t.label, x: t.x, z: t.z, dist: Math.hypot(px - sx, py - sy) }, 40);
    }
    return best;
  }

  /** The line of sight through a point on the picture. */
  function rayAt(e: { clientX: number; clientY: number }): Ray | null {
    if (!canvasEl || !perspCam || !orthoCam) return null;
    const rect = canvasEl.getBoundingClientRect();
    const at = new THREE.Vector2(
      ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      1 - ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2,
    );
    sight.setFromCamera(at, cameraMode === 'isometric-25d' ? orthoCam : perspCam);
    return { from: { ...sight.ray.origin }, to: { ...sight.ray.direction } };
  }

  function handleCanvasClick(e: MouseEvent) {
    if (dragMoved || !canvasEl || !perspCam || !orthoCam || !worldCtrl || worldCtrl.getDrone()) return;
    const rect = canvasEl.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    const activeCam = cameraMode === 'isometric-25d' ? orthoCam : perspCam;
    if (street.arrange.active) return street.arrange.miss();
    if (street.build.active && street.build.cursor) {
      const ndcX = (clickX / Math.max(1, rect.width)) * 2 - 1;
      const ndcY = -(clickY / Math.max(1, rect.height)) * 2 + 1;
      const hit = raycastFloorTarget(ndcX, ndcY, activeCam, street.build.cursor.worldY);
      if (hit) street.build.setPointer(hit.x, hit.z);
      street.build.act();
      return;
    }
    if (liveStation3D.active && session.game) {
      const ndcX = (clickX / Math.max(1, rect.width)) * 2 - 1;
      const ndcY = -(clickY / Math.max(1, rect.height)) * 2 + 1;
      sight.setFromCamera(new THREE.Vector2(ndcX, ndcY), activeCam);
      const liveHit = liveStation3D.pick(sight);
      if (liveHit) {
        session.mutate((g) => {
          liveHit.run(
            g,
            (key) => void session.perform(key),
            () => window.dispatchEvent(new CustomEvent('lifesim:live-hotspot', { detail: 'card-peek' })),
          );
        });
        atmosphereAudio.playFoley('clink');
        hoveredTarget = { label: liveHit.label, x: clickX, y: clickY };
        return;
      }
    }
    const picked = pickWorldTarget(clickX, clickY, rect, activeCam);
    const player = worldCtrl.getPlayer();
    street.forget();

    if (picked?.kind === 'thing') {
      pendingStationId = null;
      pendingPortalId = null;
      const near = street.reach.find((i) => i.id === picked.id);
      if (near) use(near);
      else {
        street.whenReached(picked.id, use);
        worldCtrl.setWalkTarget(picked.x, picked.z);
      }
      return;
    }
    if (picked?.kind === 'npc') {
      pendingStationId = null;
      pendingPortalId = null;
      void street.approachAndTalk(picked.id);
      return;
    }
    if (picked?.kind === 'station') {
      pendingPortalId = null;
      if (Math.hypot(player.x - picked.x, player.z - picked.z) <= picked.station.radiusM + 0.35) {
        pendingStationId = null;
        tryStation(picked.station);
      } else {
        pendingStationId = picked.id;
        worldCtrl.setWalkTarget(picked.x, picked.z);
      }
      return;
    }
    if (picked?.kind === 'portal') {
      pendingStationId = null;
      if (Math.hypot(player.x - picked.x, player.z - picked.z) <= 1.25) {
        pendingPortalId = null;
        if (picked.portalKind === 'travel') void street.enter(picked.targetPlaceId);
        else street.usePortal({ id: picked.id, kind: picked.portalKind, label: picked.label, targetRoomId: picked.targetRoomId });
      } else {
        pendingPortalId = picked.id;
        worldCtrl.setWalkTarget(picked.x, picked.z);
      }
      return;
    }

    pendingStationId = null;
    pendingPortalId = null;
    const ndcX = (clickX / Math.max(1, rect.width)) * 2 - 1;
    const ndcY = -(clickY / Math.max(1, rect.height)) * 2 + 1;
    let hit = raycastFloorTarget(ndcX, ndcY, activeCam, 0);
    if (worldCtrl.isOutside) {
      sight.setFromCamera(new THREE.Vector2(ndcX, ndcY), activeCam);
      hit = worldCtrl.getOpenWorld().sightedGround(sight.ray.origin, sight.ray.direction);
    }
    if (hit) worldCtrl.setWalkTarget(hit.x, hit.z);
  }

  const sight = new THREE.Raycaster();
  const liveStation3D = new LiveStation3DProps();
  const privacyMosaic3D = new PrivacyMosaic3D();
  let stationFpvPrevMode: WorldCameraMode | null = null;
  let stationFpvKey = '';
  /** How much the camera does by itself. */
  let help = $state<CameraHelp>(savedCameraHelp());
  function setHelp(next: CameraHelp) {
    help = next;
    saveCameraHelp(next);
    styleDirty = true;
  }
  const sense = new CameraSense();
  /** When the player last looked round themselves. */
  let lookedAt = -Infinity;
  const fingers = new PinchTracker();
  /** Move the camera nearer (below 1) or further away. */
  function zoomBy(factor: number) {
    camCtrl.setOptions({ distanceM: camCtrl.getOptions().distanceM * factor });
    styleDirty = true;
  }

  function clearHeldKeys() {
    keysHeld.forward = false;
    keysHeld.backward = false;
    keysHeld.left = false;
    keysHeld.right = false;
    keysHeld.sprint = false;
    street.airKeys.letGo();
    street.letGo();
    joystickActive = false;
    joystickVec = { x: 0, y: 0 };
    dragging = false;
  }

  $effect(() => {
    if (modalOpen || talkingWith || hairStationModal || mp.pendingPrompt) clearHeldKeys();
    // Menus offer what can be done from this spot.
    if (modalOpen) street.record();
  });

  $effect(() => {
    if (!statusNotice) return;
    const t = setTimeout(() => {
      statusNotice = null;
    }, 4000);
    return () => clearTimeout(t);
  });

  function onPointerLockChange() {
    pointerLockActive = document.pointerLockElement === canvasEl;
  }

  $effect(() => {
    document.addEventListener('pointerlockchange', onPointerLockChange);
    return () => document.removeEventListener('pointerlockchange', onPointerLockChange);
  });

  function onWindowBlur() {
    clearHeldKeys();
  }

  let bubbles = $state<ReturnType<typeof SpeechBubbles> | null>(null);
  const headAt = new THREE.Vector3();
  const tmpVecA = new THREE.Vector3();
  const tmpVecB = new THREE.Vector3();
  const tmpColorA = new THREE.Color();
  const tmpColorLantern = new THREE.Color('#ffdcb0');
  const tmpColorGloom = new THREE.Color('#131118');
  const tmpQuat = new THREE.Quaternion();
  const tmpMat4 = new THREE.Matrix4();
  const talkingWith = $derived.by(() => {
    session.version;
    return talkPartnerOf(session.game);
  });

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      if (photoMode) {
        e.preventDefault();
        exitPhotoMode();
        return;
      }
      // What they hold is put down first.
      if (ui.handKeys.includes('escape') && !modalOpen && !e.defaultPrevented && !document.querySelector('dialog:modal') && street.press(e)) return;
      if (hairStationModal) {
        e.preventDefault();
        hairStationModal = null;
        return;
      }
      if (mp.pendingPrompt) {
        e.preventDefault();
        worldMultiplayer.respondInteraction(mp.pendingPrompt.id, false);
        return;
      }
      if (isMinimalHomeRest && session.game) {
        e.preventDefault();
        session.mutate((g) => {
          cancelHomeLive(g, g.player.id);
          cancelLiveInteraction(g, g.player.id);
        });
        return;
      }
      return;
    }
    if (
      modalOpen ||
      talkingWith ||
      hairStationModal ||
      mp.pendingPrompt ||
      e.defaultPrevented ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      typingIn(e.target) ||
      document.querySelector('dialog:modal')
    ) {
      return;
    }
    if (e.key.toLowerCase() === 'p' && !e.repeat && !vrActive) {
      e.preventDefault();
      togglePhotoMode();
      return;
    }
    if (street.fight.press(e) || street.press(e)) return;
    const k = e.key.toLowerCase();
    const isMove = k === 'w' || k === 's' || k === 'a' || k === 'd' || e.key.startsWith('Arrow');
    const live = session.game ? liveInteractionOf(session.game.world, session.game.player.id) : null;
    const homeNow = session.game ? homeLiveOf(session.game.world, session.game.player.id) : null;
    if (isMove && homeNow?.domain === 'couch' && (k === 'a' || k === 'd' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const sk = homeNow.seatKind ?? 'sofa';
      if (sk === 'sofa' || sk === 'bench') {
        e.preventDefault();
        const now = performance.now();
        if (!e.repeat && now - lastSeatSlideMs > 160) {
          lastSeatSlideMs = now;
          const delta = k === 'a' || e.key === 'ArrowLeft' ? -1 : 1;
          const nextSlot = ((((homeNow.seatSlot ?? 0) + delta) % 3) + 3) % 3;
          session.mutate((g) => {
            adjustHomeRestPosition(g, g.player.id, { seatSlot: nextSlot });
          });
        }
        return;
      }
    }
    if (isMove && live) {
      session.mutate((g) => {
        cancelKitchenLive(g, g.player.id);
        const h = homeLiveOf(g.world, g.player.id);
        if (
          h?.domain === 'bed' ||
          h?.domain === 'couch' ||
          (h?.domain === 'grooming' && (h.groomingActivity === 'shower' || h.groomingActivity === 'bath' || h.groomingActivity === 'toilet'))
        ) {
          cancelHomeLive(g, g.player.id);
          cancelLiveInteraction(g, g.player.id);
        }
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
    else if (e.key === '0') {
      e.preventDefault();
      camCtrl.reset();
      statusNotice = 'Camera reset.';
    } else if (e.key === '+' || e.key === '=') zoomBy(1 / 1.15);
    else if (e.key === '-') zoomBy(1.15);
    else if (street.keyed(k)) {
      e.preventDefault();
      use(street.keyed(k)!);
    }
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
  }

  function onJoyPointerDown(e: PointerEvent) {
    joystickActive = true;
    joyOrigin = { x: e.clientX, y: e.clientY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onJoyPointerMove(e: PointerEvent) {
    if (!joystickActive) return;
    const maxR = 34;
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

  onMount(() => {
    if (!canvasEl || !session.game) return;
    boundGame = session.game;
    worldCtrl = new WorldController(session.game, activeWear);
    forgetUnplaced = tellUnplaced(() => worldCtrl?.getUnplaced() ?? []);
    choreoActiveLabel = worldChoreographySession.active ? (worldChoreographySession.graph?.label ?? 'Activity') : null;
    unsubChoreo = worldChoreographySession.subscribe(() => {
      choreoActiveLabel = worldChoreographySession.active ? (worldChoreographySession.graph?.label ?? 'Activity') : null;
      styleDirty = true;
      lastRenderSig = '';
    });
    void customAssetOverrides.init();
    unsubCustomAssets = customAssetOverrides.subscribe(refreshOverrides);
    unregChoreoProbe = registerWorldChoreographyProbe(
      () => session.game,
      () => worldCtrl,
    );

    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: false, alpha: true, preserveDrawingBuffer: true });
      pace = new PicturePace(renderer.getContext() as WebGL2RenderingContext);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      // Asking after every shader stops the page until the graphics card has answered.
      renderer.debug.checkShaderErrors = false;
      renderer.setClearColor('#151926', 1);
      scene = new THREE.Scene();
      scene.background = new THREE.Color('#151926');
      scene.add(forerunners.group);
      perspCam = new THREE.PerspectiveCamera(fovDeg, 16 / 9, 0.04, 50);
      orthoCam = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.25, 260);

      hemiLight = new THREE.HemisphereLight('#dce6ff', '#5c4938', 0.65);
      keyLight = new THREE.DirectionalLight('#fff2df', 1.2);
      keyLight.position.set(3, 5, 4);
      rimLight = new THREE.DirectionalLight('#b4d0ff', 0.45);
      rimLight.position.set(-3, 3, -3);
      fillLight = new THREE.DirectionalLight('#ffecda', 0.35);
      fillLight.position.set(0, 2, 4);
      ceilingLamp = new THREE.PointLight('#fff4e4', 1.35, 14);
      ceilingLamp.position.set(0, 2.45, 0);
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(2048, 2048);
      keyLight.shadow.bias = -0.00025;
      keyLight.shadow.normalBias = 0.03;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      applyShadowQuality(perfPresets.profile.shadowQuality);
      scene.fog = new THREE.Fog('#151926', 399, 400);
      scene.add(hemiLight, keyLight, keyLight.target, rimLight, fillLight, ceilingLamp, closeShade.light, closeShade.light.target);

      rebuildRoomGeometry();
      syncPlayerRig();
    } catch {
      webglFailed = true;
      return;
    }

    let lastMs = performance.now();
    let elapsed = 0;
    let animElapsed = 0;
    /** Movement that went by while a slow graphics card was still busy. */
    let owedDt = 0;
    let daylightNow = 1;
    /** How much the lamp of the room you are in takes the place of the night outside, 0 to 1. */
    let roomLit = 0;
    /** Where the sun or the moon is. Rooms keep the light they are drawn in. */
    let sun: Sunlight = sunlightAt(0, 0);
    /** 1 with the camera itself under the water. */
    let submerged = 0;
    const loop = (nowMs: number) => {
      rafId = requestAnimationFrame(loop);
      stepAndRenderFrame(nowMs);
    };
    vrDesktopRafFn = loop;
    vrFrameLoopFn = (nowMs: number, xrFrame?: XRFrameLike) => {
      stepAndRenderFrame(nowMs, xrFrame);
    };
    void vrSession.checkSupport();
    const lifesimHost = ((globalThis as { lifesim?: Record<string, unknown> }).lifesim ??= {});
    Object.defineProperty(lifesimHost, 'vr', {
      configurable: true,
      get() {
        return {
          supported: vrSession.supported,
          active: vrSession.active,
          status: vrSession.status,
          error: vrSession.error,
          rigYawRad: vrLocomotion.rigYawOffsetRad,
          teleportValid: vrLocomotion.teleportValid,
          teleportAiming: vrLocomotion.teleportAiming,
          vignetteAlpha: vrLocomotion.vignetteAlpha,
          heldLabel: vrHands.heldSummary,
          twoHandFurnitureHold: vrHands.twoHandFurnitureHold,
          hudSummary: vrHud.snapshot,
          settings: { ...vrSettings.current },
        };
      },
    });
    const stepAndRenderFrame = (nowMs: number, xrFrame?: XRFrameLike) => {
      if (document.hidden || (modalOpen && !ui.stageInWorld)) {
        lastMs = nowMs;
        return;
      }
      if (!renderer || !scene || !perspCam || !orthoCam || !worldCtrl || !canvasEl) return;
      const inVR = Boolean(xrFrame && vrSession.active && vrSession.refSpace);
      const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      const frameMs = nowMs - lastMs;
      if (!dragging && frameMs > 0 && frameMs < 250) frameCostMs += 0.18 * (frameMs - frameCostMs);
      lastMs = nowMs;
      elapsed += rawDt;
      perfProfiler.beginFrame('3d');

      const cw = Math.max(240, canvasEl.clientWidth);
      const ch = Math.max(180, canvasEl.clientHeight);
      if (pace?.look(nowMs)) setSlowMode(slowWork);
      const behind = strain();
      const adaptiveMs = behind ? Math.max(60, steadyFrameMs) : slowWork ? steadyFrameMs : undefined;
      const pixelRatio = Math.min(
        effectiveStagePixelRatio(window.devicePixelRatio || 1, cw, dragging ? frameCostMs : undefined, adaptiveMs),
        activePerf().maxDpr,
        behind > 1 ? STANDSTILL_SIZE : 2,
      );
      let resized = false;
      if (
        !inVR &&
        (renderer.getPixelRatio() !== pixelRatio || canvasEl.width !== Math.floor(cw * pixelRatio) || canvasEl.height !== Math.floor(ch * pixelRatio))
      ) {
        renderer.setDrawingBufferSize(cw, ch, pixelRatio);
        resized = true;
      }

      if (session.game && session.game !== boundGame) {
        boundGame = session.game;
        worldCtrl = new WorldController(session.game, activeWear);
        builtZoneId = '';
        styleDirty = true;
      }
      worldCtrl.setWearMode(activeWear);
      worldCtrl.syncFromGame(false, session.version);
      const rs = activeRenderStyle;
      const studioLights = worldLights(resolveStudioLighting(art.render), worldCtrl.isOutside ? 'outside' : 'inside');
      if (rs.id !== lastStyleId) {
        lastStyleId = rs.id;
        styleDirty = true;
        builtZoneId = '';
      }
      if (session.game && hemiLight && keyLight && rimLight && fillLight && scene) {
        const g = session.game;
        const w = weatherOver(g.world) as { id?: string } | undefined;
        const m = minuteOfDay(g.world.time);
        const sky = skyOver(g.world);
        const daylight = (daylightNow = daylightOver(g.world));
        sun = worldCtrl.isOutside ? sunlightOver(g.world) : sunlightAt(0, 0);
        if (activeShadowQuality !== 'off') keyLight.shadow.intensity = worldCtrl.isOutside ? shadowDepth(sky.clouds) : 1;
        builtRoom?.showSky(sky);
        builtBeyond?.room.showSky(sky);
        hemiLight.color.set(studioLights.hemiSky);
        hemiLight.groundColor.set(studioLights.hemiGround);
        hemiLight.intensity = studioLights.hemiIntensity * (0.68 + daylight * 0.42);
        keyLight.color.set(studioLights.keyColor);
        keyLight.intensity = studioLights.keyIntensity * (0.62 + daylight * 0.5);
        rimLight.color.set(studioLights.rimColor);
        rimLight.intensity = studioLights.rimIntensity;
        fillLight.color.set(studioLights.fillColor);
        fillLight.intensity = studioLights.fillIntensity;
        if (worldCtrl.isOutside) {
          keyLight.intensity *= 0.25 + daylight * 0.75;
          // The drawn view sees to its own nights further down.
          if (cameraMode !== 'isometric-25d') {
            const dark = (1 - Math.max(0, (daylight - 0.18) / 0.82)) * (1 - 0.8 * roomLit);
            for (const light of [hemiLight, fillLight, rimLight]) light.intensity *= 1 - 0.64 * dark;
            for (const light of [keyLight, hemiLight, fillLight]) light.color.lerp(MOONLIGHT, dark * 0.6);
            colourSun(keyLight, sun);
          }
        }
        const gloom = gloomOf(worldCtrl.getZone(), nearStairs(worldCtrl));
        hemiLight.intensity *= 1 - 0.66 * gloom;
        for (const light of [keyLight, rimLight]) light.intensity *= 1 - 0.8 * gloom;
        // What the lantern throws on people and stone, from the side you are seen from.
        const from = camCtrl.getOptions().yawRad;
        fillLight.position.set(0, 2, 4).lerp(tmpVecA.set(Math.sin(from) * 4, 2.4, Math.cos(from) * 4), gloom);
        fillLight.color.lerp(tmpColorLantern, gloom);
        fillLight.intensity += (2.1 - fillLight.intensity) * gloom;
        if (ceilingLamp && !worldCtrl.isOutside) ceilingLamp.intensity = 1.1 + 3.9 * gloom;
        if (scene.background instanceof THREE.Color) {
          scene.background
            .set(hue(worldMats?.style, sky.horizon).replace(/ /g, ','))
            .lerp(tmpColorA.set(studioLights.backdrop), worldCtrl.isOutside ? 0.08 : 0.72);
          scene.background.lerp(tmpColorGloom, gloom);
        }
      }
      const zone = worldCtrl.getZone();
      const outdoors = zone.kind === 'exterior';
      const homeNow = session.game ? homeLiveOf(session.game.world, session.game.player.id) : null;
      const liveForAct = session.game ? liveInteractionOf(session.game.world, session.game.player.id) : null;
      const kitchenForAct = session.game ? kitchenLiveOf(session.game.world, session.game.player.id) : null;
      const isRestAdjust = Boolean(
        homeNow &&
        (homeNow.domain === 'bed' ||
          homeNow.domain === 'couch' ||
          (homeNow.domain === 'grooming' &&
            (homeNow.groomingActivity === 'shower' || homeNow.groomingActivity === 'bath' || homeNow.groomingActivity === 'toilet'))),
      );
      const isSinkAnchor =
        homeNow?.domain === 'grooming' &&
        (homeNow.groomingActivity === 'sink' || homeNow.groomingActivity === 'mirror') &&
        homeNow.targetX !== undefined &&
        homeNow.targetZ !== undefined;
      const eatTarget =
        kitchenForAct?.stage === 'eat' && liveForAct && (liveForAct.x !== 0 || liveForAct.z !== 0)
          ? { target: { x: liveForAct.x, z: liveForAct.z } }
          : undefined;
      worldCtrl.setAct(
        playerAct.now ? actPlaceFor(playerAct.now.prop) : null,
        isRestAdjust && homeNow
          ? {
              ...(homeNow.targetX !== undefined && homeNow.targetZ !== undefined ? { target: { x: homeNow.targetX, z: homeNow.targetZ } } : {}),
              slotIndex: homeNow.seatSlot ?? 0,
              nudge: { x: homeNow.nudgeX ?? 0, z: homeNow.nudgeZ ?? 0, yawRad: ((homeNow.yawOffsetDeg ?? 0) * Math.PI) / 180 },
            }
          : isSinkAnchor && homeNow
            ? { target: { x: homeNow.targetX!, z: homeNow.targetZ! } }
            : eatTarget,
      );
      worldCtrl.setTalk(talkingWith);
      if (scene.fog instanceof THREE.Fog) {
        // Where there is no air there is no haze.
        const clear = !!worldCtrl.space;
        const mood =
          outdoors && !clear && session.game
            ? atmosphereFogMood(daylightNow, minuteOfDay(session.game.world.time), weatherOver(session.game.world)?.id)
            : null;
        scene.fog.far = outdoors && !clear ? 105 * (mood?.farFactor ?? 1) : 400;
        scene.fog.near = outdoors && !clear ? 45 * (mood?.nearFactor ?? 1) : 399;
        if (scene.background instanceof THREE.Color) {
          if (submerged > 0 && hemiLight && keyLight) {
            // Under the water it is what you look through that you see: blue, and darker the deeper you go.
            const { y } = worldCtrl.getPlayer();
            const [r, g, b] = waterTint(daylightNow * Math.max(0.25, 1 + (y + 2) * 0.035));
            scene.background.lerp(tmpColorA.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace), submerged);
            scene.fog.near = 45 + (1 - 45) * submerged;
            scene.fog.far = 105 + (Math.max(20, 40 + y * 0.6) - 105) * submerged;
            hemiLight.color.lerp(scene.background, 0.5 * submerged);
            keyLight.intensity *= 1 - 0.45 * submerged * Math.min(1, -y / 14);
          }
          scene.fog.color.copy(scene.background);
          if (mood && submerged <= 0) scene.fog.color.lerp(tmpColorA.set(mood.tintHex), mood.tintStrength);
        }
      }
      stations = zone.stations;
      if (worldCtrl.climbed.count !== climbs) {
        climbs = worldCtrl.climbed.count;
        const { shift } = worldCtrl.climbed;
        camCtrl.moveBy(-shift.x, -shift.y, -shift.z);
        // The room ahead becomes the one you're in, and the one behind you stays where it was.
        if (builtRoom && builtBeyond?.zoneId === zone.zoneId) {
          const left = { zoneId: builtZoneId, plan: builtPlan, room: builtRoom };
          builtRoom = builtBeyond.room;
          builtRoom.group.position.set(0, 0, 0);
          left.room.group.position.set(-shift.x, -shift.y, -shift.z);
          builtBeyond = left;
          builtZoneId = zone.zoneId;
          builtPlan = zone.plan;
          activeRoomId = zone.room.id;
          styleDirty = true;
        }
      }
      if (localMeshes !== canRenderCustomMeshOverrides(worldMultiplayer.connected)) refreshOverrides();
      if (zone.zoneId !== builtZoneId || (zone.plan && zone.plan !== builtPlan)) {
        rebuildRoomGeometry();
        styleDirty = true;
      }

      const ride = worldCtrl.getRide();
      const steers = worldCtrl.getHelm();
      const chase =
        !!steers &&
        (cameraMode === 'third-person' ||
          cameraMode === 'first-person' ||
          (help === 'follow' && (cameraMode === 'isometric-25d' || cameraMode === 'top-down')));
      if (dragging) lookedAt = nowMs;
      if (chase && !dragging) {
        // Swing round behind the vehicle
        const cur = camCtrl.getOptions().yawRad;
        const diff = Math.atan2(Math.sin(steers.state.yawRad + Math.PI - cur), Math.cos(steers.state.yawRad + Math.PI - cur));
        camCtrl.setOptions({ yawRad: cur + diff * (1 - Math.exp(-rawDt * 4)) });
      }
      let vrMove: { moveX: number; moveZ: number } | null = null;
      let vrControllers: Record<VRHandedness, VRControllerState> | null = null;
      let vrHead: ReturnType<VRSessionManager['readHeadPose']> = null;
      if (inVR && xrFrame && vrSession.refSpace) {
        const rigOrigin = { x: vrRig.position.x, y: vrRig.position.y, z: vrRig.position.z };
        vrHead = vrSession.readHeadPose(xrFrame, vrSession.refSpace, rigOrigin, vrLocomotion.rigYawOffsetRad);
        vrControllers = vrSession.readControllers(xrFrame, vrSession.refSpace, rigOrigin, vrLocomotion.rigYawOffsetRad, rawDt);
        const loco = vrLocomotion.step(rawDt, {
          controllers: vrControllers,
          headYawRad: vrHead?.yawRad ?? vrLocomotion.rigYawOffsetRad,
          settings: vrSettings.current,
          groundAt: (x, z) => worldCtrl!.groundAt(x, z),
          isBlocked: (x, y, z) => {
            if (!worldCtrl!.isOutside) {
              const r = worldCtrl!.getRoomNow();
              return r ? Math.abs(x - r.mid.x) > r.w / 2 - r.inset || Math.abs(z - r.mid.z) > r.d / 2 - r.inset : false;
            }
            return worldCtrl!.getOpenWorld().solidAt(x, y, z, worldCtrl!.diving);
          },
          onTeleport: (target) => worldCtrl!.teleportPlayer(target.x, target.z),
        });
        vrLastStep = loco;
        vrMove = { moveX: loco.moveX, moveZ: loco.moveZ };
        const hudConsumed: Partial<Record<VRHandedness, boolean>> = {};
        vrHud.updateTransform(vrHead, vrControllers.left, vrControllers.right, vrSettings.current);
        let hoveredBtn: VRHudButtonId | null = null;
        for (const side of ['left', 'right'] as const) {
          const c = vrControllers[side];
          const isHudHand = vrSettings.current.hudHand === side;
          if (!c.connected || isHudHand) {
            vrPrevTrigger[side] = c.trigger > 0.65;
            continue;
          }
          const hit = vrHud.hitTest(c.pose.position, c.pose.forward);
          if (hit) {
            hoveredBtn = hit;
            const nowTrig = c.trigger > 0.65;
            if (nowTrig && !vrPrevTrigger[side]) {
              handleVrHudButton(hit);
              hudConsumed[side] = true;
            }
            vrPrevTrigger[side] = nowTrig;
          } else {
            vrPrevTrigger[side] = c.trigger > 0.65;
          }
        }
        const invBag = session.game ? Object.values(session.game.player.inventory ?? {}).reduce((a, b) => a + b, 0) : 0;
        vrHud.updateContent(
          formatVRHudSnapshot(vrSettings.current, {
            location: placeName,
            heldLabel: vrHands.heldSummary ?? worldCtrl.getHands().now?.label ?? null,
            bagCount: invBag,
            hoveredButton: hoveredBtn,
          }),
        );
        vrHands.step(rawDt, vrControllers, {
          ctrl: worldCtrl,
          mutate: (fn) => session.mutate(fn),
          say: (t) => (statusNotice = t),
          hudConsumed,
        });
      }
      const camYaw = camCtrl.getOptions().yawRad;
      street.arrange.heading = camYaw;
      const walk = vrMove ? { moveX: vrMove.moveX, moveZ: vrMove.moveZ, sprint: false } : computeWalkMoveVector(keysHeld, joystickVec, camYaw);
      const isFpv = inVR || cameraMode === 'first-person';
      const tStep0 = perfProfiler.begin('sim.step');
      const stepRes = worldCtrl.stepSince(frameMs / 1000, {
        moveX: walk.moveX,
        moveZ: walk.moveZ,
        sprint: walk.sprint,
        ahead: (keysHeld.forward ? 1 : 0) - (keysHeld.backward ? 1 : 0) - joystickVec.y,
        ...street.airKeys.read(),
        facingYawRad: inVR ? (vrHead?.yawRad ?? vrLocomotion.rigYawOffsetRad) + Math.PI : camYaw + Math.PI,
        strafeMode: isFpv,
        ...(chase && !inVR
          ? {
              throttle: (keysHeld.forward ? 1 : 0) - (keysHeld.backward ? 1 : 0) - joystickVec.y,
              steer: (keysHeld.right ? 1 : 0) - (keysHeld.left ? 1 : 0) + joystickVec.x,
            }
          : {}),
      });
      perfProfiler.end('sim.step', tStep0);
      const portal = stepRes.portalTriggered;
      if (portal) street.usePortal(portal);
      const tStreet0 = perfProfiler.begin('sim.street');
      street.update(worldCtrl);
      perfProfiler.end('sim.street', tStreet0);

      const cadenceRes = motionStepper.step(rawDt, elapsed, effectiveMotionPolicy);
      const dt = cadenceRes.stepDt;
      animElapsed = cadenceRes.animElapsed;

      const player = worldCtrl.getPlayer();
      activePosture = player.posture;
      const focus = worldCtrl.getFocus();
      /** What the picture is about: them, or what they steer from afar. */
      const hub = { ...player, ...focus };
      // On foot the follow camera drifts round behind you, unless you have just looked round yourself.
      if (
        help !== 'steady' &&
        cameraMode === 'third-person' &&
        !ride &&
        stepRes.moved &&
        !viewBefore &&
        nowMs - lookedAt > 2000 &&
        !reducedMotionNow()
      ) {
        const cur = camCtrl.getOptions().yawRad;
        const diff = Math.atan2(Math.sin(hub.yawRad + Math.PI - cur), Math.cos(hub.yawRad + Math.PI - cur));
        // Walking toward the camera is a way to see your own face: leave that be.
        if (Math.abs(diff) < 2.4) camCtrl.setOptions({ yawRad: cur + diff * (1 - Math.exp(-rawDt * 0.9)) });
      }
      if (
        sense.step(
          {
            x: hub.x,
            z: hub.z,
            rideM: ride ? ride.spec.d : 0,
            up: hub.y - worldCtrl.groundAt(hub.x, hub.z),
            room: outdoors ? null : { w: zone.bounds.maxX - zone.bounds.minX, d: zone.bounds.maxZ - zone.bounds.minZ },
            people: worldCtrl.getNpcsInRoom(),
          },
          rawDt,
          viewBefore ? 'steady' : help,
        )
      )
        styleDirty = true;
      const perch = worldCtrl.getActPerch();
      const act = perch ? playerAct.now : null;
      const partner = act ? null : worldCtrl.getTalkPartner();
      const rival = worldCtrl.getRival();
      const facing = rival ?? partner;
      if (isMinimalHomeRest) viewBefore = null;
      if (!dragging && !isMinimalHomeRest)
        frameAct(
          act ? perch : null,
          rawDt,
          facing ? Math.atan2(facing.x - player.x, facing.z - player.z) : null,
          !!rival,
          facing ? Math.hypot(facing.x - player.x, facing.z - player.z) : 0,
        );

      if (pendingStationId) {
        const st = stations.find((s) => s.id === pendingStationId);
        if (!st) pendingStationId = null;
        else if (Math.hypot(player.x - st.x, player.z - st.z) <= st.radiusM + 0.25) {
          pendingStationId = null;
          tryStation(st);
        }
      }
      if (pendingPortalId && !portal) {
        const p = zone.portals.find((pt) => pt.id === pendingPortalId);
        if (!p) pendingPortalId = null;
        else if (Math.hypot(player.x - p.x, player.z - p.z) <= p.radiusM + 0.3) {
          pendingPortalId = null;
          if (p.kind === 'travel') void street.enter(p.targetPlaceId);
          else street.usePortal(p);
        }
      }

      shareWhereabouts(worldCtrl);
      if (worldMultiplayer.connected) sharedRoom = sharedRoomId(worldCtrl);

      const camOpts = camCtrl.getOptions();
      const renderSig = [
        mode,
        cameraMode,
        rs.id,
        effectiveCadence,
        zone.zoneId,
        cw,
        ch,
        pixelRatio.toFixed(2),
        hub.x.toFixed(3),
        hub.y.toFixed(3),
        hub.z.toFixed(3),
        hub.yawRad.toFixed(3),
        player.posture,
        player.locomotion,
        player.wearMode,
        camOpts.yawRad.toFixed(3),
        camOpts.pitchRad.toFixed(3),
        camOpts.distanceM.toFixed(3),
        fovDeg,
        directorBodyLoop,
        directorModAnim,
        cameraMode,
        figure,
        session.version,
        worldCtrl.handled,
      ].join('|');

      const shouldRender = styleDirty || resized || cadenceRes.advanced || stepRes.moved || dragging || renderSig !== lastRenderSig;
      if (!shouldRender) return;
      // Another picture on top of the ones still waiting would hold up everything, keys and clicks too.
      if (pace && !pace.ready(nowMs)) {
        styleDirty = true;
        owedDt += dt;
        return;
      }

      const drawStartMs = performance.now();
      lastRenderSig = renderSig;
      styleDirty = false;
      const animDt = owedDt ? Math.min(0.1, owedDt + dt) : dt > 0 ? dt : rawDt;
      owedDt = 0;

      syncPlayerRig();
      armed = [];
      tooled = [];
      if (playerRig) {
        const vit = actorVitalityOf();
        playerRig.root.visible = !ride || ride.spec.seatY !== null;
        playerRig.root.position.set(player.x, player.y + (player.ducking ? -0.18 : 0), player.z);
        const upright = act || ride || player.stance || player.posture !== 'stand' || player.y > (player.floorY ?? player.y) + 0.05;
        const sway = leanOf(playerLean, upright ? 0 : (player.speedMps ?? 0), player.angularVelRadPerSec ?? 0, animDt);
        playerRig.root.rotation.set(sway.pitch, player.yawRad, sway.roll, 'YXZ');
        const swim = act ? null : swimLook(player, animElapsed);
        const air = act ? null : (swim ?? aloftLook(player, animElapsed));
        // Up on a horse, or with a hand on one.
        const fighting = !act && !air && player.stance ? takeStance(playerRig, player) : null;
        const flat = !act && !air && !fighting && layDown(playerRig, player);
        const hands = act || air || fighting || !isHandling(player) ? null : actingOf(player, animElapsed);
        // Steps are taken with the whole body in it: legs, back and arms from the same description as in the flat views.
        const low = !act && !air && !fighting && !flat && !hands && (player.sway || wholeBody(player.hands)) ? (player.hands ?? {}) : null;
        if (low) {
          const legs = playerChibi ? CHIBI_HANDS : (player.physicalHeightM ?? 1.7) / 1.7;
          const [ahead, aside] = [player.forwardSpeedMps ?? 0, -(player.strafeSpeedMps ?? 0)].map((v) => (v * animDt) / legs);
          stepGait(busyGait, animDt, ahead!, aside!, (player.angularVelRadPerSec ?? 0) * animDt);
        }
        const bent = !!low && !!playerRig.applyJoints?.(offBalance(player, reaching(gaitBody(busyGait), low)), { quick: true });
        const homeForRest = session.game ? homeLiveOf(session.game.world, session.game.player.id) : null;
        const isStallRest = Boolean(
          homeForRest?.domain === 'grooming' &&
          (homeForRest.groomingActivity === 'shower' || homeForRest.groomingActivity === 'bath' || homeForRest.groomingActivity === 'toilet'),
        );
        const isRestLive = Boolean(act && (homeForRest?.domain === 'bed' || homeForRest?.domain === 'couch' || isStallRest));
        const rawRestLoop = isRestLive
          ? ((homeForRest!.restPose ??
              (homeForRest!.domain === 'bed'
                ? 'lying-reclined'
                : isStallRest
                  ? homeForRest!.groomingActivity === 'bath'
                    ? 'lying-reclined'
                    : homeForRest!.groomingActivity === 'toilet'
                      ? 'seated'
                      : 'idle'
                  : 'seated')) as BodyAnimationId)
          : null;
        const restLoop =
          homeForRest?.domain === 'couch' && rawRestLoop === 'lying-reclined'
            ? (homeForRest.lieStyle ?? 'supine-sprawl') === 'curled-side'
              ? 'couch-side'
              : 'couch-sprawl'
            : homeForRest?.domain === 'bed' && rawRestLoop === 'stretching'
              ? 'lying-reclined'
              : homeForRest?.domain === 'grooming' &&
                  homeForRest.groomingActivity === 'bath' &&
                  rawRestLoop === 'lying-reclined' &&
                  perch?.on?.kind !== 'bath'
                ? 'idle'
                : rawRestLoop;
        const isLyingAct = Boolean(
          (act && perch?.posture === 'lie' && !isRestLive) ||
          (restLoop &&
            (restLoop === 'lying' ||
              restLoop === 'lying-reclined' ||
              restLoop === 'couch-side' ||
              restLoop === 'couch-sprawl' ||
              restLoop === 'sleeping')),
        );
        const couchLieAcross = Boolean(homeForRest?.domain === 'couch' && (restLoop === 'couch-side' || restLoop === 'couch-sprawl') && perch?.on);
        const bedLieNow = Boolean(homeForRest?.domain === 'bed' && isLyingAct && perch?.on);
        const bedSitEdgeNow = Boolean(homeForRest?.domain === 'bed' && restLoop === 'seated' && perch?.on);
        const bathSoakNow = Boolean(
          homeForRest?.domain === 'grooming' &&
          homeForRest.groomingActivity === 'bath' &&
          restLoop === 'lying-reclined' &&
          perch?.on?.kind === 'bath',
        );
        const couchKneel = Boolean(homeForRest?.domain === 'couch' && (restLoop === 'kneeling' || restLoop === 'kneel-back') && perch?.on);
        if (couchLieAcross && perch?.on) {
          const facing = perch.on.yaw;
          const nudgeX = homeForRest?.nudgeX ?? 0;
          const nudgeZ = homeForRest?.nudgeZ ?? 0;
          const nwx = Math.cos(facing) * nudgeX + Math.sin(facing) * nudgeZ;
          const nwz = -Math.sin(facing) * nudgeX + Math.cos(facing) * nudgeZ;
          const headShift = -0.1;
          playerRig.root.position.set(
            perch.on.foot.x + Math.sin(facing) * 0.1 + Math.cos(facing) * headShift + nwx,
            player.y + (player.ducking ? -0.18 : 0),
            perch.on.foot.z + Math.cos(facing) * 0.1 - Math.sin(facing) * headShift + nwz,
          );
          playerRig.root.rotation.set(0, facing + Math.PI / 2 + ((homeForRest?.yawOffsetDeg ?? 0) * Math.PI) / 180, 0, 'YXZ');
        } else if (bedLieNow && perch?.on) {
          const facing = perch.on.yaw;
          const nudgeX = homeForRest?.nudgeX ?? 0;
          const nudgeZ = homeForRest?.nudgeZ ?? 0;
          const nwx = Math.cos(facing) * nudgeX + Math.sin(facing) * nudgeZ;
          const nwz = -Math.sin(facing) * nudgeX + Math.cos(facing) * nudgeZ;
          playerRig.root.position.set(
            perch.on.foot.x + Math.sin(facing) * 0.12 + nwx,
            player.y + (player.ducking ? -0.18 : 0),
            perch.on.foot.z + Math.cos(facing) * 0.12 + nwz,
          );
          playerRig.root.rotation.set(0, facing + ((homeForRest?.yawOffsetDeg ?? 0) * Math.PI) / 180, 0, 'YXZ');
        } else if (bedSitEdgeNow && perch?.on) {
          const facing = perch.on.yaw;
          const bedDepth = perch.on.turns % 2 ? perch.on.foot.w : perch.on.foot.d;
          const edgeDist = Math.max(0.35, bedDepth / 2 - 0.14);
          const nudgeX = homeForRest?.nudgeX ?? 0;
          const nudgeZ = homeForRest?.nudgeZ ?? 0;
          const nwx = Math.cos(facing) * nudgeX + Math.sin(facing) * nudgeZ;
          const nwz = -Math.sin(facing) * nudgeX + Math.cos(facing) * nudgeZ;
          playerRig.root.position.set(
            perch.on.foot.x + Math.sin(facing) * edgeDist + nwx,
            player.y + (player.ducking ? -0.18 : 0),
            perch.on.foot.z + Math.cos(facing) * edgeDist + nwz,
          );
          playerRig.root.rotation.set(0, facing + ((homeForRest?.yawOffsetDeg ?? 0) * Math.PI) / 180, 0, 'YXZ');
        } else if (bathSoakNow && perch?.on) {
          const facing = perch.on.yaw;
          const nudgeX = homeForRest?.nudgeX ?? 0;
          const nudgeZ = homeForRest?.nudgeZ ?? 0;
          const nwx = Math.cos(facing) * nudgeX + Math.sin(facing) * nudgeZ;
          const nwz = -Math.sin(facing) * nudgeX + Math.cos(facing) * nudgeZ;
          // Faucet sits at -w/2 in local tub coords; facing - PI/2 points feet toward -X faucet and head against +X rim.
          playerRig.root.position.set(perch.on.foot.x + nwx, player.y + (player.ducking ? -0.18 : 0), perch.on.foot.z + nwz);
          playerRig.root.rotation.set(0, facing - Math.PI / 2 + ((homeForRest?.yawOffsetDeg ?? 0) * Math.PI) / 180, 0, 'YXZ');
        } else if (couchKneel && perch?.on) {
          const facing = perch.on.yaw;
          const nudgeX = homeForRest?.nudgeX ?? 0;
          const nudgeZ = homeForRest?.nudgeZ ?? 0;
          const nwx = Math.cos(facing) * nudgeX + Math.sin(facing) * nudgeZ;
          const nwz = -Math.sin(facing) * nudgeX + Math.cos(facing) * nudgeZ;
          playerRig.root.position.set(
            perch.on.foot.x + Math.sin(facing) * 0.12 + nwx,
            player.y + (player.ducking ? -0.18 : 0),
            perch.on.foot.z + Math.cos(facing) * 0.12 + nwz,
          );
          const turnBack = restLoop === 'kneel-back' ? Math.PI : 0;
          playerRig.root.rotation.set(0, facing + turnBack + ((homeForRest?.yawOffsetDeg ?? 0) * Math.PI) / 180, 0, 'YXZ');
        }
        if (player.locomotion !== 'idle' && postureVariant !== null) postureVariant = null;
        if (act && !isLyingAct && !isRestLive) playerRig.applyPose(act.pose);
        else if (!isRestLive && (air?.pose ?? hands?.pose)) playerRig.applyPose((air?.pose ?? hands?.pose)!);
        else if (wasActing && !fighting && !flat && !bent && !isRestLive)
          playerRig.applyPose(BUILTIN_POSES['studio-stand'] ?? Object.values(BUILTIN_POSES)[0]!);
        wasActing = !!(act ?? air?.pose ?? hands?.pose ?? fighting) || flat || bent;
        const bodyLoop: BodyAnimationId = restLoop
          ? restLoop
          : isLyingAct
            ? 'sleeping'
            : act || fighting || flat || bent
              ? 'pose-static'
              : directorBodyLoop !== 'auto'
                ? (directorBodyLoop as BodyAnimationId)
                : ride?.spec.prop === 'bike'
                  ? 'seated'
                  : postureVariant && player.locomotion === 'idle' && activePosture !== 'stand'
                    ? postureVariant
                    : (air?.bodyLoop ?? hands?.bodyLoop ?? postureToBodyLoop(...standingUp(player)));
        playerRig.setAnimationState?.({
          bodyLoop,
          seatLegs: homeForRest?.seatLegs ?? 'relaxed',
          activeModAnimationId: directorModAnim || null,
          motionIntensity: directorIntensity,
          motionRhythm: directorRhythm,
          locomotion: {
            speedMps: player.speedMps ?? 0,
            forwardSpeedMps: player.forwardSpeedMps ?? 0,
            strafeSpeedMps: player.strafeSpeedMps ?? 0,
            angularVelRadPerSec: player.angularVelRadPerSec ?? 0,
            distanceDeltaM: player.distanceDeltaM ?? 0,
            energy01: vit.energy01,
            mood01: vit.mood01,
            isFirstPerson: isFpv,
            grounded: !air,
          },
        });
        const carriedForIk = !act && !fighting && !flat && !air && session.game ? carriedPlateOf(session.game.world, session.game.player.id) : null;
        if (fighting) handled = true;
        else if (carriedForIk && !carriedForIk.setDownAt) {
          const [sin, cos] = [Math.sin(player.yawRad), Math.cos(player.yawRad)];
          const ahead = playerChibi ? 0.28 : 0.36;
          const side = playerChibi ? 0.11 : 0.145;
          const py = player.y + (playerChibi ? 0.62 : 0.94);
          leftHand.set(player.x + sin * ahead + cos * side, py, player.z + cos * ahead - sin * side);
          rightHand.set(player.x + sin * ahead - cos * side, py, player.z + cos * ahead + sin * side);
          playerRig.setHandIkTarget?.('left', leftHand);
          playerRig.setHandIkTarget?.('right', rightHand);
          handled = true;
        } else if (inVR && vrControllers) {
          const vrIk = vrHands.getHandsAt(player);
          if (vrIk) {
            reachOut(playerRig, { ...player, hands: vrIk });
            handled = true;
          } else handsOn(playerRig, null, animElapsed);
        } else if (player.hands && !act && !air && !flat && !hands) {
          reachOut(playerRig, player);
          handled = true;
        } else handsOn(playerRig, hands ? player : null, animElapsed);
        playerRig.update?.(animDt, animElapsed);
        playerRig.root.updateMatrixWorld(true);
        if (act && act.prop !== 'pullup-bar' && perch?.posture !== 'sit' && !isLyingAct) setDown(playerRig, act.pose, player);
        else if (ride && hands && !ride.spec.deck) sitAtHeight(playerRig, player.y + HIP_HEIGHT);
        else if (ride?.spec.deck?.low) seatDriverInLowDeck(playerRig, player.y, ride.spec.deck, playerChibi);
        else if (hands?.pose && player.motion === 'driving' && !playerChibi) setDown(playerRig, hands.pose, player);
        else if (hands?.pose && (player.motion === 'petting-low' || player.motion === 'gardening')) setDown(playerRig, hands.pose, player);
        else if (fighting && !playerRig.applyJoints) setDown(playerRig, fighting.pose, player);
        else if (fighting || flat) handled = true;
        else if (swim) floatAt(playerRig, player, animDt);
        else if (couchLieAcross && perch?.on) {
          sitAtHeight(playerRig, player.y + perch.on.surface + 0.04);
          clampLimbsAboveSurface(playerRig, player.y + perch.on.surface + 0.03);
        } else if (bedLieNow && perch?.on) {
          sitAtHeight(playerRig, player.y + perch.on.surface + 0.06);
          clampLimbsAboveSurface(playerRig, player.y + perch.on.surface + 0.02);
        } else if (isLyingAct && perch?.on) sitAtHeight(playerRig, player.y + perch.on.surface + 0.11);
        else if (couchKneel && perch?.on) {
          playerRig.root.position.y += perch.on.surface;
          playerRig.root.updateMatrixWorld(true);
          clampLimbsAboveSurface(playerRig, player.y + perch.on.surface + 0.02);
        } else if (homeForRest?.domain === 'grooming' && homeForRest.groomingActivity === 'shower' && perch?.on) {
          playerRig.root.position.y += Math.max(0, perch.on.surface - 0.01);
          playerRig.root.updateMatrixWorld(true);
        } else if (bathSoakNow && perch?.on) {
          sitAtHeight(playerRig, player.y + perch.on.surface + 0.08);
          clampLimbsAboveSurface(playerRig, player.y + perch.on.surface + 0.04);
        } else if (homeForRest?.domain === 'grooming' && homeForRest.groomingActivity === 'bath' && perch?.on) {
          sitAtHeight(playerRig, player.y + perch.on.surface + 0.08);
        } else if (homeForRest?.domain === 'grooming' && homeForRest.groomingActivity === 'toilet' && perch?.on) {
          liftOntoSeat(playerRig, bodyLoop, player.y, playerChibi, perch.on.surface);
        } else if (act && perch?.on && (act.prop === 'track' || act.prop === 'mat' || act.prop === 'yoga-aura')) {
          playerRig.root.position.y += perch.on.surface;
          playerRig.root.updateMatrixWorld(true);
        } else if (!air) {
          const furnSeatH = act && perch?.posture === 'sit' && perch.on ? perch.on.surface : undefined;
          const localSeatH = furnSeatH ?? worldCtrl.localSeatHeightAt(player.x, player.z, player.y, player.rides);
          liftOntoSeat(playerRig, isRestLive ? bodyLoop : act && perch?.posture === 'sit' ? 'seated' : bodyLoop, player.y, playerChibi, localSeatH);
        }
        if (scene) {
          if (privacyMosaic3D.sprite.parent !== scene) scene.add(privacyMosaic3D.sprite);
          const pMosaic = resolvePrivacyWearForHome(homeForRest, activeWear, session.game?.player.age, adultAllowed, getPrivacyMosaic() === 'on');
          if (pMosaic.mosaic) {
            const jw = playerRig.getJointWorldPositions();
            const hipY = jw.lHip && jw.rHip ? (jw.lHip.y + jw.rHip.y) / 2 : player.y + 0.85;
            const neckY = jw.neck?.y ?? hipY + 0.48;
            const mosaicY = playerChibi ? hipY * 0.68 + neckY * 0.32 : hipY * 0.7 + neckY * 0.3;
            privacyMosaic3D.update(true, player.x, mosaicY, player.z, animElapsed, playerChibi);
          } else {
            privacyMosaic3D.update(false, 0, 0, 0, animElapsed, playerChibi);
          }
        }
        if (fighting) armed.push({ id: player.id, at: player, stance: player.stance!, body: fighting, joints: playerRig.getJointWorldPositions() });
      }

      const approaching = worldCtrl.isApproachingAct();
      const liveCur = session.game ? liveInteractionOf(session.game.world, session.game.player.id) : null;
      const kitchenCur = session.game ? kitchenLiveOf(session.game.world, session.game.player.id) : null;
      const kitchenReach =
        session.game && act && perch && !approaching && kitchenCur
          ? kitchenReachOf(session.game, session.game.player.id, {
              surfaceHeightM: kitchenCur.stage === 'fridge' ? 0.96 : Math.min(1.05, perch.on?.surface ?? 0.91),
              isChibiView: playerChibi,
            })
          : null;
      if (playerRig && kitchenReach?.usingStepStool) {
        playerRig.root.position.y += kitchenReach.liftM;
        playerRig.root.updateMatrixWorld(true);
      }
      const carriedNow = session.game ? carriedPlateOf(session.game.world, session.game.player.id) : null;
      if (scene) {
        liveStation3D.sync(scene, session.game, liveCur, player, {
          censorStyle: cardCensorStyleOf(session.game),
          censorActive: cardPrivacyOf(session.game) !== 'off',
          perch,
          approaching,
          stepStoolAt: kitchenReach?.usingStepStool ? { x: player.x, y: player.y, z: player.z, liftM: kitchenReach.liftM } : null,
          carriedPlate: carriedNow,
          isChibi: playerChibi,
        });
      }
      const gatherStep = kitchenCur?.stage === 'gather' ? kitchenCur.gatherSteps?.[kitchenCur.gatherIndex ?? 0] : undefined;
      const fridgeProp = kitchenCur?.fridgeLeftAjar ? worldCtrl.getZone().plan?.props.find((p) => p.kind === 'fridge') : undefined;
      const wantsFridgeOpen =
        kitchenCur?.stage === 'fridge' ||
        Boolean(gatherStep?.isCold) ||
        Boolean(kitchenCur?.midCookDash?.active && kitchenCur.midCookDash.fromStorage === 'fridge');
      const openAppliance =
        liveCur && perch?.on && !approaching && wantsFridgeOpen
          ? { x: perch.on.foot.x, z: perch.on.foot.z, kind: 'fridge' as const }
          : fridgeProp
            ? { x: fridgeProp.x, z: fridgeProp.z, kind: 'fridge' as const }
            : liveCur &&
                perch?.on &&
                !approaching &&
                kitchenCur?.stage === 'stove' &&
                kitchenCur.cookMethod === 'oven' &&
                kitchenCur.ovenDoorOpen !== false
              ? { x: perch.on.foot.x, z: perch.on.foot.z, kind: 'oven' as const }
              : null;
      if (worldMats)
        actProps3D.update(act, perch, player, playerRig?.getJointWorldPositions() ?? null, worldMats, animElapsed, {
          skipWorktop: liveStation3D.active,
        });
      if (actProps3D.group.parent !== scene) scene.add(actProps3D.group);

      const secondary = readyForWorldActivity([...worldCtrl.getNpcsInRoom(), ...companyHere(worldCtrl)], player.roomId);
      const beyond = outdoors ? undefined : nearStairs(worldCtrl);
      const farther = beyond ? worldCtrl.getPeopleBeyond(beyond) : [];
      fartherIds = new Set(farther.map((a) => a.id));
      const tRigs0 = perfProfiler.begin('3d.rigs');
      const activeCamForCull = cameraMode === 'isometric-25d' ? orthoCam : perspCam;
      if (playerRig && playerBody) {
        if (activePerf().npcLod === 'off') {
          if (playerBody.look(999, { forceOff: true })) styleDirty = true;
        } else {
          const pPx = tallOnScreen(player.x, player.y, player.z);
          if (playerBody.look(pPx, { stripOutlines: activePerf().npcLod === 'aggressive' || pPx < 115 })) styleDirty = true;
        }
      }
      syncSecondaryActors([...secondary, ...farther], animDt, animElapsed, activeCamForCull);
      perfProfiler.end('3d.rigs', tRigs0);
      if (playerRig && !isFpv) workWith(playerRig, player, animElapsed);
      if (worldMats) handTools.update(tooled, worldMats);
      if (handTools.group.parent !== scene) scene.add(handTools.group);
      if (worldMats) fightGear.update(armed, worldMats);
      if (fightGear.group.parent !== scene) scene.add(fightGear.group);
      fightFx.update(worldCtrl.fx.blobs(), (x, z) => worldCtrl!.groundAt(x, z));
      if (worldMats) fightFx.arrows(worldCtrl.getRods(), (x, z) => worldCtrl!.groundAt(x, z), worldMats);
      if (fightFx.group.parent !== scene) scene.add(fightFx.group);
      stains3D.update(worldCtrl.getStains(), (x, z) => worldCtrl!.groundAt(x, z));
      if (stains3D.mesh.parent !== scene) scene.add(stains3D.mesh);
      const falling =
        worldCtrl.isOutside && !worldCtrl.diving && !reducedMotionNow() && activePerf().weatherScale > 0
          ? weatherOver(session.game!.world)?.id
          : undefined;
      const skipRoof = (x: number, z: number) => worldCtrl!.getOpenWorld().underRoof(x, z);
      rain.update(
        falling === 'rain' ? { x: hub.x, y: worldCtrl.groundAt(hub.x, hub.z), z: hub.z } : null,
        animElapsed,
        daylightNow,
        (x, z) => worldCtrl!.groundAt(x, z),
        skipRoof,
      );
      snow.update(falling === 'snow' ? { x: hub.x, y: worldCtrl.groundAt(hub.x, hub.z), z: hub.z } : null, animElapsed, daylightNow, skipRoof);
      if (rain.lines.parent !== scene) scene.add(rain.lines, snow.points);
      if (session.game) {
        syncWorldStage3DChoreography(session.game.player.id, playerRig, actorRigs, animDt, player.roomId);
      }
      const flown = [...(ride ? [ride] : []), ...worldCtrl.getOthersRides()].flatMap(({ spec, state: { x, y, z } }) =>
        spec.air && y !== undefined ? [{ x, y, z, floorY: worldCtrl!.getOpenWorld().groundAt(x, z), r: spec.d * 0.42 }] : [],
      );
      below.update([...flown, player, ...secondary], daylightNow);
      if (below.mesh.parent !== scene) scene.add(below.mesh);
      if (worldMats && looseThings.update(worldCtrl.getLooseThings(), worldMats, hasLand)) styleDirty = true;
      if (looseThings.group.parent !== scene) scene.add(looseThings.group);
      if (worldMats && fields.update(session.game!, worldCtrl.isOutside ? worldCtrl.getOpenWorld() : null, hub.x, hub.z, worldMats))
        styleDirty = true;
      if (fields.group.parent !== scene) scene.add(fields.group);
      const fishing = worldCtrl.getTackle();
      tackle.update(fishing?.tackle ?? null, fishing?.ground ?? 0);
      if (tackle.group.parent !== scene) scene.add(tackle.group);
      // Looking out of its nose, they don't see it.
      const moving = withLand(worldCtrl.getStreetMovers(), hasLand).filter(
        (m) => !(focus && isFpv && m.id === OWN_DRONE) && (!m.from || !streetScene || streetScene.stands(m.from.x, m.from.z)),
      );
      const moverEye = cameraMode !== 'first-person' ? ((cameraMode === 'isometric-25d' ? orthoCam : perspCam)?.position ?? null) : null;
      const tMovers0 = perfProfiler.begin('3d.movers');
      if (worldMats && movers3D.update(moving, worldMats, rawDt, ride?.transitId ?? null, moverEye)) styleDirty = true;
      perfProfiler.end('3d.movers', tMovers0);
      if (movers3D.group.parent !== scene) scene.add(movers3D.group);
      if (worldMats && animals3D.update([...teamsWithLand(worldCtrl.getAnimals(), hasLand), ...lifted(worldCtrl)], worldMats, animalView(hub)))
        styleDirty = true;
      if (animals3D.group.parent !== scene) scene.add(animals3D.group);
      if (buildPreviewGroup.parent !== scene) scene.add(buildPreviewGroup);
      syncBuildPreview();
      const activeSitters = [player, ...secondary]
        .filter((a) => a.posture === 'sit' || a.posture === 'lie' || a.posture === 'kneel')
        .map((a) => ({ x: a.x, y: a.y, z: a.z }));
      if (streetScene) {
        const tSt0 = perfProfiler.begin('3d.street');
        if (streetScene.update(worldCtrl.getOpenWorld(), hub.x, hub.z)) {
          styleDirty = true;
          shadowDirty = true;
        }
        perfProfiler.end('3d.street', tSt0);
        const ow = worldCtrl.getOpenWorld();
        streetScene.updateDoors([player, ...secondary], ow.getOpenDoorKeys(), ow.getClosedDoorKeys(), rawDt);
        streetScene.updateApplianceDoors(openAppliance, rawDt);
        streetScene.updateThrowPillows(activeSitters, rawDt);
        // Looking in from outside, the roof and near side come off for cars/cabs and while aboard.
        const eye = ride && lookedInto(ride) && cameraMode !== 'first-person' ? (cameraMode === 'isometric-25d' ? orthoCam : perspCam) : null;
        if (streetScene.setRide(ride, (x, z) => worldCtrl!.groundAt(x, z), rawDt, eye?.position ?? null)) styleDirty = true;
        // Nobody rows with a rod in their hands.
        streetScene.setOars(worldCtrl.angling ? null : ride, animElapsed);
        streetScene.setDaylight(daylightNow, windowLightOver(session.game!.world));
        worldMats?.setWind(animElapsed, reducedMotionNow() ? 0 : breezeOver(session.game!.world));
        const eyeY = perspCam?.position.y ?? 0;
        const eyeIn = worldCtrl.diving && camCtrl.getMode() !== 'isometric-25d' && eyeY < worldCtrl.groundAt(player.x, player.z);
        submerged = eyeIn ? Math.min(1, submerged + rawDt * 5) : Math.max(0, submerged - rawDt * 6);
        streetScene.setWater(worldCtrl.getOpenWorld(), player, worldCtrl.diving, submerged > 0.5, rawDt, animElapsed, daylightNow);
        if (scene.background instanceof THREE.Color)
          // Round the eye, not the player: the camera may stand well back from them.
          streetScene.setHorizon(
            session.game!.world,
            cameraMode !== 'isometric-25d' && perspCam ? perspCam.position : hub,
            scene.background,
            skyOver(session.game!.world),
            cameraMode === 'isometric-25d' ? orthoCam : null,
          );
      }
      if (builtRoom) {
        builtRoom.updateProps(animDt, animElapsed, [player, ...secondary]);
        builtRoom.updateApplianceDoors(openAppliance, animDt);
        builtRoom.updateThrowPillows(activeSitters, animDt);
        if (builtRoom.hasTvScreen) {
          screenPlayer.setRoom(activeRoomId || 'living');
          screenPlayer.tick(animDt);
          builtRoom.applyScreenTexture(screenPlayer.getTexture());
        }
        if (session.game) builtRoom.updateTimeOfDay(minuteOfDay(session.game.world.time));
      }

      // Near the stairs, the storey they lead to is there as well.
      const here = session.game?.world.places[session.game.player.location];
      if (beyond && here && worldMats && (builtBeyond?.zoneId !== beyond.zone.zoneId || !builtBeyond)) {
        dropBeyond();
        builtBeyond = { zoneId: beyond.zone.zoneId, plan: beyond.zone.plan, room: roomFor(here, beyond.zone, worldMats) };
        builtBeyond.room.group.position.set(beyond.at.x, beyond.at.y, beyond.at.z);
        scene.add(builtBeyond.room.group);
      }
      const climbing = !!beyond && worldCtrl.groundAt(player.x, player.z) !== 0;
      const span = climbing && beyond ? spanOf(zone.bounds, beyond) : zone.bounds;

      if (liveCur?.firstPerson && !focus) {
        if (stationFpvPrevMode === null) {
          stationFpvPrevMode = cameraMode;
          cameraMode = 'first-person';
          camCtrl.setMode('first-person');
        }
        const fpvKey = `${liveCur.id}:${liveCur.stationKind}`;
        if (fpvKey !== stationFpvKey) {
          stationFpvKey = fpvKey;
          const ft = computeLiveFocusTarget(liveCur, '3d', reducedMotionNow());
          camCtrl.setOptions({ pitchRad: ft.fpvPitchRad });
        }
      } else if (stationFpvPrevMode !== null) {
        cameraMode = stationFpvPrevMode;
        camCtrl.setMode(stationFpvPrevMode);
        stationFpvPrevMode = null;
        stationFpvKey = '';
        playerRig?.setHeadVisible?.(true);
      }

      // Their own head shows again while they look out of something else.
      if (focus) playerRig?.setHeadVisible?.(true);
      const camRes = inVR
        ? { activeCamera: perspCam, isFirstPerson: true, isOrtho25D: false }
        : camCtrl.update({
            camera: perspCam,
            orthoCamera: orthoCam,
            aspect: cw / Math.max(1, ch),
            dtSeconds: rawDt,
            elapsedSeconds: animElapsed,
            playerRig: focus ? null : playerRig,
            // A swimmer is followed from above the water, and something small by looking right at it.
            playerPos: {
              x: hub.x,
              y: focus
                ? focus.y - (isFpv ? 1.45 : 0.85)
                : worldCtrl.diving
                  ? player.y - 0.25
                  : player.water === undefined
                    ? player.y
                    : Math.max(player.y, player.water - 0.55),
              z: hub.z,
            },
            playerYawRad: hub.yawRad,
            locomotion: player.locomotion,
            roomBounds: act && cameraMode !== 'third-person' ? null : span,
            allowFrontCutaway: !outdoors,
            outdoors,
            wide: sense.wide,
            lead: sense.lead,
            solidAt: outdoors
              ? (x, y, z) => {
                  const ow = worldCtrl!.getOpenWorld();
                  const ignore = !isFpv
                    ? (ow.buildingAt(hub.x, hub.z, hub.y)?.obj ??
                      (() => {
                        const md = ow.modularDoorsNear(hub.x, hub.z, 2.0)[0];
                        if (!md) return null;
                        return (
                          ow
                            .near(hub.x, hub.z, 18)
                            .flatMap((c) => c.objects)
                            .find((o) => o.id === md.buildingId) ?? null
                        );
                      })())
                    : null;
                  return ow.solidAt(x, y, z, worldCtrl!.diving, ignore);
                }
              : undefined,
          });
      if (worldCtrl.diving && !camRes.isOrtho25D && !camRes.isFirstPerson) {
        // Down there with them, not looking in from above the surface.
        const top = worldCtrl.groundAt(player.x, player.z);
        const deep = Math.max(0, Math.min(1, top - AFLOAT - 0.2 - player.y));
        const cam = camRes.activeCamera;
        const lower = Math.max(player.y + 1.1, Math.min(cam.position.y, top - 0.45, player.y + 2.6));
        cam.position.y += (lower - cam.position.y) * deep;
        tmpVecA.set(player.x, player.y + 0.85, player.z);
        cam.quaternion.slerp(tmpQuat.setFromRotationMatrix(tmpMat4.lookAt(cam.position, tmpVecA, cam.up)), deep);
        cam.updateMatrixWorld(true);
      }
      const near = act || facing ? 1 : 0;
      closeUp += (near - closeUp) * (1 - Math.exp(-rawDt * 5));
      if (Math.abs(closeUp - near) < 0.004) closeUp = near;
      for (const cam of [perspCam, orthoCam]) {
        if (closeUp > 0) {
          // Centre on the part of the view the controls leave free.
          const covered = actPanelInsets(cw, ch, ui.narrow, !!partner, street.covers);
          cam.setViewOffset(cw, ch, (closeUp * covered.right) / 2, (closeUp * covered.bottom) / 2, cw, ch);
        } else if (cam.view?.enabled) cam.clearViewOffset();
      }
      const viewYaw = camCtrl.getOptions().yawRad;
      builtRoom?.updateCutaway(
        camRes.activeCamera.position,
        camRes.isFirstPerson,
        camRes.isOrtho25D ? { x: Math.sin(viewYaw), z: Math.cos(viewYaw) } : null,
      );
      /** How far down the picture the upper storey shows, or null when only this one does. */
      let split: number | null = null;
      if (builtBeyond && builtRoom) {
        const { room } = builtBeyond;
        const fpv = camRes.isFirstPerson;
        room.group.visible = !!beyond && (fpv || climbing);
        if (beyond && room.group.visible) {
          const cam = camRes.activeCamera.position;
          const toward = camRes.isOrtho25D ? { x: Math.sin(viewYaw), z: Math.cos(viewYaw) } : null;
          room.updateCutaway({ x: cam.x - beyond.at.x, z: cam.z - beyond.at.z }, fpv, toward);
          room.updateTimeOfDay(minuteOfDay(session.game!.world.time));
          if (!fpv) split = Math.max(0, Math.min(1, (beyond.t - 0.12) / 0.76));
        }
        // Looking down the stairs you see the room below, not the dark that stands in for it.
        const upper = beyond?.flight.up ? room : builtRoom;
        builtRoom.under.visible = room.under.visible = true;
        if (fpv && room.group.visible) upper.under.visible = false;
      }
      /** Who is on this storey, and who is on the other. */
      const showPeople = (own: boolean, others: boolean) => {
        for (const [id, { rig }] of actorRigs) rig.root.visible = fartherIds.has(id) ? others : own;
      };
      showPeople(true, !!beyond && camRes.isFirstPerson);
      const gloom = gloomOf(zone, beyond);
      /** The lamp overhead, or the lantern you carry, held on the side you are seen from. */
      const hangLamp = (o: { x: number; y: number; z: number }) =>
        ceilingLamp?.position
          .set(o.x, o.y + 2.45, o.z)
          .lerp(tmpVecA.set(player.x + Math.sin(viewYaw) * 1.7, (climbing ? o.y : player.y) + 1.7, player.z + Math.cos(viewYaw) * 1.7), gloom);
      const over = beyond?.over ?? 0;
      hangLamp(beyond ? { x: beyond.at.x * over, y: beyond.at.y * over, z: beyond.at.z * over } : { x: 0, y: 0, z: 0 });
      const roomHere = outdoors && !worldCtrl.space ? worldCtrl.getOpenWorld().houseAt(player.x, player.z, player.y) : null;
      if (ceilingLamp && outdoors) {
        // A house in the street is a room as well, with a lamp of its own.
        const lamp = roomHere && roomLampOver(session.game!.world, roomHere, daylightNow);
        ceilingLamp.intensity = lamp ? 7 * lamp.level : 0;
        roomLit += ((lamp ? lamp.level : 0) - roomLit) * Math.min(1, rawDt * 5);
        ceilingLamp.color.set(lamp ? lamp.colour : '#fff4e4');
        if (roomHere) ceilingLamp.position.set((roomHere.minX + roomHere.maxX) / 2, roomHere.floorY + 2.3, (roomHere.minZ + roomHere.maxZ) / 2);
      } else ceilingLamp?.color.set('#fff4e4');
      /** On the stairs the picture is cut across: the upper storey above the line, the lower one below it. */
      const drawScene = (cam: THREE.Camera) => {
        if (split === null || !beyond || !builtRoom || !builtBeyond) return renderer!.render(scene!, cam);
        const [upper, lower] = beyond.flight.up ? [builtBeyond.room.group, builtRoom.group] : [builtRoom.group, builtBeyond.room.group];
        const line = Math.round(ch * split * split * (3 - 2 * split));
        renderer!.setScissorTest(true);
        for (const [show, hide, y, h] of [
          [upper, lower, ch - line, line],
          [lower, upper, 0, ch - line],
        ] as const) {
          if (h <= 0) continue;
          show.visible = true;
          hide.visible = false;
          showPeople(show === builtRoom.group, show !== builtRoom.group);
          hangLamp(show.position);
          renderer!.setScissor(0, y, cw, h);
          renderer!.render(scene!, cam);
        }
        renderer!.setScissorTest(false);
        upper.visible = lower.visible = true;
        showPeople(true, false);
      };
      if (streetScene) {
        if (
          streetScene.setRenderProfile({
            lodNearM: activePerf().lodNearM,
            drawRangeM: activePerf().drawRangeM,
            meshDetail: activePerf().meshDetail,
            groundCover: activePerf().groundCover,
          })
        ) {
          styleDirty = true;
        }
        const tRev0 = perfProfiler.begin('3d.reveal');
        const driven = worldCtrl.getRide();
        if (
          streetScene.revealPlayer(camRes.activeCamera.position, tmpVecB.set(hub.x, hub.y + (focus ? 0.2 : 1), hub.z), {
            cutaway: !camRes.isFirstPerson,
            occlude: !camRes.isFirstPerson && cameraMode !== 'third-person',
            along: driven ? alongRide(driven) : [],
          })
        ) {
          styleDirty = true;
          shadowDirty = true;
        }
        perfProfiler.end('3d.reveal', tRev0);
        streetScene.setDrawings(worldCtrl.getDrawings());
        const ss = streetScene.getStats();
        perfProfiler.setCounter('chunksLoaded', ss.chunks);
        perfProfiler.setCounter('nearMeshes', ss.nearMeshes);
        perfProfiler.setCounter('splitQuads', ss.splitQuads);
      }
      // Leaves open up in front of you; the world behind you stays as it is.
      worldMats?.seeThrough(
        camRes.activeCamera,
        { x: hub.x, y: hub.y + (focus ? 0.2 : 1), z: hub.z },
        streetScene && !camRes.isFirstPerson ? 1.1 : 0,
      );
      if (keyLight) {
        // The sun follows the player, so that shadows stay sharp.
        aimSun(keyLight, sun, hub, outdoors ? SHADOW_REACH[activeShadowQuality] : 13);
      }
      if (streetScene) streetScene.shineLamps(camRes.activeCamera, hub);
      else noLamps();

      const useFlat2D = mode === '2.5d' || camRes.isOrtho25D;
      if (keyLight) closeShade.aim(keyLight, tmpVecA.set(hub.x, hub.y + 1, hub.z), useFlat2D);
      applyCharacterToneMapping(renderer, useFlat2D ? studioLights.exposure * 0.92 : studioLights.exposure, useFlat2D ? 'flat' : 'shaded');
      updateWorldAiSpriteBillboard({ useFlat2D, activeCam: camRes.activeCamera, player, elapsed: animElapsed });
      if (activeShadowQuality === 'off') {
        renderer.shadowMap.needsUpdate = false;
        perfProfiler.count('shadowSkips', 1);
      } else {
        let moverHash = 0;
        for (const e of actorRigs.values()) {
          if (!e.rig.root.visible || e.rig.root.userData.npcShadow === false) continue;
          const dx = e.x - hub.x;
          const dz = e.z - hub.z;
          if (dx * dx + dz * dz <= 225) {
            moverHash = (moverHash * 31 + Math.round(e.x * 10) * 17 + Math.round(e.z * 10)) | 0;
          }
        }
        for (const mv of moving) {
          const dx = mv.x - hub.x;
          const dz = mv.z - hub.z;
          if (dx * dx + dz * dz <= 225) {
            moverHash = (moverHash * 31 + Math.round(mv.x * 10) * 13 + Math.round(mv.z * 10)) | 0;
          }
        }
        const shadowSig = `${zone.zoneId}|${Math.round(hub.x * 33)},${Math.round(hub.y * 33)},${Math.round(hub.z * 33)}|${Math.round(player.yawRad * 20)}|${player.locomotion}|${player.posture}|${sun.key}|${useFlat2D ? 1 : 0}|${act ? 1 : 0}|${moverHash}`;
        const usual = shadowIntervalMs(activePerf().shadowCadence, inVR ? activePerf().id : perfPresets.preset);
        const intervalMs = behind && pace ? Math.max(usual, pace.took * 8) : usual;
        if (shadowDirty || (shadowSig !== lastShadowSig && nowMs - lastShadowUpdateMs >= intervalMs)) {
          renderer.shadowMap.needsUpdate = true;
          shadowDirty = false;
          lastShadowSig = shadowSig;
          lastShadowUpdateMs = nowMs;
          perfProfiler.count('shadowUpdates', 1);
        } else {
          renderer.shadowMap.needsUpdate = false;
          perfProfiler.count('shadowSkips', 1);
        }
      }
      if (inVR && vrLastStep && vrControllers) {
        vrRig.position.set(player.x, player.y + effectiveEyeOffsetM(vrSettings.current), player.z);
        vrRig.rotation.set(0, vrLocomotion.rigYawOffsetRad, 0);
        vrRig.updateMatrixWorld(true);
        vrVisuals.update(vrLastStep, vrControllers);
      }
      const tRender0 = perfProfiler.begin('3d.render');
      if (inVR) {
        renderer.render(scene, perspCam);
      } else if (useFlat2D && hemiLight && keyLight && rimLight && fillLight) {
        const flatProfile = resolveStyleProfile(art.render);
        const tFlat0 = perfProfiler.begin('3d.flatPass');
        const flatRoots: THREE.Object3D[] = [];
        if (playerRig?.root.visible) flatRoots.push(playerRig.root);
        for (const e of actorRigs.values()) if (e.rig.root.visible) flatRoots.push(e.rig.root);
        const restoreFlat = beginFlatAnimeScenePass(
          scene,
          { renderer, hemiLight, keyLight, rimLight, fillLight, floorGroup: null, shadowMesh: null },
          art.render,
          flatProfile,
          { renderStyle: 'auto', hideStageHelpers: false, keepBackdrop: true, traverseRoots: flatRoots },
        );
        perfProfiler.end('3d.flatPass', tFlat0);
        // The drawn look sets up its lights for one figure at the origin. Out in the world they follow the player and the time of day.
        if (outdoors) aimSun(keyLight, sun, hub, SHADOW_REACH[activeShadowQuality]);
        else keyLight.position.set(hub.x - 6.6, hub.y + 7.7, hub.z + 6.5);
        const day = Math.max(0, (daylightNow - 0.18) / 0.82);
        const lit = outdoors ? day : (0.65 + day * 0.35) * (1 - gloom);
        keyLight.intensity *= 0.2 + lit * 0.8;
        hemiLight.intensity *= (outdoors ? 0.22 : 0.32) + lit * (outdoors ? 0.78 : 0.68);
        // Moonlight outdoors; rooms keep their warm lamps.
        if (outdoors) for (const light of [keyLight, hemiLight]) light.color.lerp(MOONLIGHT, (1 - day) * 0.6);
        if (outdoors) colourSun(keyLight, sun);
        try {
          drawScene(camRes.activeCamera);
        } finally {
          restoreFlat();
        }
      } else {
        drawScene(camRes.activeCamera);
      }
      perfProfiler.end('3d.render', tRender0);
      perfProfiler.setCounter('rendererCalls', renderer.info.render.calls);
      perfProfiler.setCounter('rendererTriangles', renderer.info.render.triangles);
      perfProfiler.setCounter('rendererGeometries', renderer.info.memory.geometries);
      perfProfiler.setCounter('rendererTextures', renderer.info.memory.textures);
      const heads = (who: string) => {
        const rig = who === session.game?.player.id ? playerRig : actorRigs.get(who)?.rig;
        const head = rig?.root.visible ? rig.getJointWorldPositions().head : null;
        if (!head || (rig === playerRig && camRes.isFirstPerson)) return null;
        const isChibi = rig === playerRig ? playerChibi : (actorRigs.get(who)?.chibi ?? false);
        headAt.set(head.x, head.y + (isChibi ? 0.62 : 0.3), head.z).project(camRes.activeCamera);
        return Math.abs(headAt.z) > 1 ? null : { x: ((headAt.x + 1) / 2) * cw, y: ((1 - headAt.y) / 2) * ch };
      };
      bubbles?.place(heads, cw, ch);

      if (!inVR) {
        applyPixelPostPassIfNeeded({
          flat2DStyle: useFlat2D ? 'auto' : 'cel',
          overlayCanvas: overlayCanvasEl,
          baseCanvas: canvasEl,
          cw,
          ch,
          overlayPass: rs.surface.overlayPass,
        });
      }

      pace?.drawn(performance.now());
      const workMs = performance.now() - drawStartMs;
      perfProfiler.endFrame(frameMs, workMs);
      if (!dragging) {
        if (workMs > 0 && workMs < 250) {
          steadyFrameMs = steadyDrawnSamples === 0 ? workMs : steadyFrameMs + 0.15 * (workMs - steadyFrameMs);
          steadyDrawnSamples++;
          if (!slowWork && steadyDrawnSamples >= 12 && steadyFrameMs > 28) setSlowMode(true);
          else if (slowWork && steadyFrameMs < 18) setSlowMode(false);
        }
      }
    };
    rafId = requestAnimationFrame(loop);
  });

  const buildPreviewGroup = new THREE.Group();
  let buildPreviewKey = '';
  function clearBuildPreview(): void {
    while (buildPreviewGroup.children.length) {
      const child = buildPreviewGroup.children.pop()!;
      child.traverse((n) => {
        if ((n as THREE.Mesh).isMesh) {
          const m = n as THREE.Mesh;
          m.geometry.dispose();
          const mat = m.material;
          if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
          else mat?.dispose();
        }
      });
    }
    buildPreviewKey = '';
  }
  function syncBuildPreview(): void {
    const cur = street.build.active && worldCtrl?.isOutside ? street.build.cursor : null;
    if (!cur || !worldMats) {
      buildPreviewGroup.visible = false;
      return;
    }
    buildPreviewGroup.visible = true;
    buildPreviewGroup.position.set(cur.at.x, cur.at.groundY, cur.at.z);
    if (buildPreviewKey === cur.previewKey) return;
    clearBuildPreview();
    buildPreviewKey = cur.previewKey;
    const addGhost = (parts: typeof cur.previewParts, opacity: number) => {
      if (!parts.length || !worldMats) return;
      const obj = buildPartsMesh([{ parts, x: 0, y: 0, z: 0 }], worldMats, { shadows: false, ink: false });
      obj.traverse((n) => {
        if ((n as THREE.Mesh).isMesh) {
          const m = n as THREE.Mesh;
          const base = m.material;
          const clone = (x: THREE.Material) => {
            const c = x.clone();
            c.transparent = true;
            c.opacity = opacity;
            c.depthWrite = false;
            return c;
          };
          m.material = Array.isArray(base) ? base.map(clone) : clone(base);
        }
      });
      buildPreviewGroup.add(obj);
    };
    addGhost(cur.draftParts, 0.36);
    addGhost(cur.previewParts, 0.64);
  }

  let forgetUnplaced = () => {};
  onDestroy(() => {
    ui.photoMode = false;
    unsubVrSession();
    vrFrameLoopFn = null;
    vrDesktopRafFn = null;
    if (vrSession.active) void vrSession.exit();
    vrHands.releaseAll(worldCtrl);
    vrVisuals.dispose();
    vrHud.dispose();
    vrPerfApplied?.restore();
    vrPerfApplied = null;
    vrProfileOverride = null;
    if (scene) scene.remove(vrRig, vrVisuals.group, vrHud.mesh);
    forgetUnplaced();
    street.arrange.leave(worldCtrl);
    clearBuildPreview();
    unsubPerfPresets3D();
    unsubChoreo?.();
    overrideRevision++;
    unsubCustomAssets?.();
    unregChoreoProbe?.();
    cancelAnimationFrame(rafId);
    street.record();
    looseThings.clear();
    fields.clear();
    tackle.dispose();
    movers3D.clear();
    animals3D.clear();
    actProps3D.clear();
    if (scene) liveStation3D.dispose(scene);
    privacyMosaic3D.dispose();
    fightGear.clear();
    handTools.clear();
    fightFx.dispose();
    stains3D.dispose();
    rain.dispose();
    snow.dispose();
    closeShade.dispose();
    forerunners.dispose();
    freeWorldHydratedPolish(worldHydratedPolish);
    worldHydratedPolish = [];
    clearOverlay2DSurface(overlayCanvasEl);
    dropBeyond();
    builtRoom?.dispose();
    builtRoom = null;
    streetScene?.dispose();
    streetScene = null;
    worldMats?.dispose();
    worldMats = null;
    if (aiSpriteMesh) {
      scene?.remove(aiSpriteMesh);
      aiSpriteMesh.geometry.dispose();
      (aiSpriteMesh.material as THREE.Material).dispose();
      aiSpriteMesh = null;
    }
    aiSpriteTex?.dispose();
    aiSpriteTex = null;
    if (aiSpriteCanvas) {
      aiSpriteCanvas.width = 0;
      aiSpriteCanvas.height = 0;
      aiSpriteCanvas = null;
    }
    if (playerRig) {
      scene?.remove(playerRig.root);
      playerRig.dispose();
      playerRig = null;
    }
    for (const entry of actorRigs.values()) {
      scene?.remove(entry.rig.root);
      entry.rig.dispose();
    }
    actorRigs.clear();
    for (const fp of farPuppets.values()) {
      scene?.remove(fp.puppet.root);
      fp.puppet.dispose();
    }
    farPuppets.clear();
    figures.dispose();
    if (renderer) {
      try {
        renderer.renderLists?.dispose?.();
        renderer.dispose();
        renderer.forceContextLoss?.();
      } catch {
        /* ignore if context already lost */
      }
      renderer = null;
    }
    scene = null;
    perspCam = null;
    orthoCam = null;
  });

  const placeName = $derived.by(() => {
    session.version;
    if (street.insideBuilding && street.insidePlaceName) return street.insidePlaceName;
    const g = session.game;
    const place = g?.world.places[g.player.location];
    return street.area || (street.outside && place && g?.world.districts[place.district]?.name) || place?.name || 'World';
  });

  const roomsInPlace = $derived.by(() => {
    session.version;
    if (street.outside) return street.insideBuilding ? street.insideRooms : [];
    const g = session.game;
    const place = g ? g.world.places[g.player.location] : undefined;
    return place ? roomsOfPlace(place) : [];
  });

  const mp = $derived.by(() => {
    mpRevision;
    return {
      connected: worldMultiplayer.connected,
      clothedFallbackActive: worldMultiplayer.clothedFallbackActive,
      pendingPrompt: worldMultiplayer.pendingPrompt,
      chat: worldMultiplayer.chat,
      peers: [...worldMultiplayer.peers.values()].filter((p) => p.roomId === sharedRoom),
    };
  });

  const peersInRoom = $derived(mp.peers);
</script>

<svelte:window onkeydown={onKeyDown} onkeyup={onKeyUp} onblur={onWindowBlur} onpointermove={(e) => street.pointAt(e)} />

<section
  class="world-stage"
  class:photo-mode-active={photoMode}
  aria-label="Interactive 3D/2.5D World"
  data-testid="world-stage-3d"
  data-world-mode={mode}
  data-rig-style={activeRenderStyle.id}
  data-rig-cadence={effectiveCadence}
  data-photo-mode={photoMode ? 'true' : 'false'}
>
  <div class="world-viewport">
    {#if webglFailed}
      <div class="world-fallback">WebGL unavailable — switch back to Text Mode in the top bar.</div>
    {:else}
      <canvas
        bind:this={canvasEl}
        class="world-canvas rig3d-canvas"
        class:pointer={!!hoveredTarget}
        onclick={handleCanvasClick}
        onpointerdown={(e) => {
          fingers.down(e);
          if (!street.arrange.active && !street.build.active && e.button === 0 && !document.pointerLockElement) {
            const ray = rayAt(e);
            if (ray && (e.shiftKey ? street.hands.sweep(ray) : street.hands.down(ray, e.clientX, e.clientY, e.pointerType === 'touch'))) {
              e.currentTarget.setPointerCapture?.(e.pointerId);
              dragMoved = false;
              return;
            }
          }
          if (street.arrange.active && e.button === 0) {
            const ray = rayAt(e);
            if (ray && street.arrange.down(ray)) {
              e.currentTarget.setPointerCapture?.(e.pointerId);
              dragMoved = true;
              return;
            }
          }
          dragging = true;
          dragMoved = false;
          hoveredTarget = null;
          lastPointer = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onpointermove={(e) => {
          if (document.pointerLockElement === canvasEl) {
            camCtrl.applyLookDelta(e.movementX, e.movementY);
            return;
          }
          if (street.arrange.dragging && !fingers.pinched) {
            const ray = rayAt(e);
            if (ray) street.arrange.move(ray);
            return;
          }
          if (street.hands.active && !fingers.pinched) {
            const ray = rayAt(e);
            if (ray && street.hands.move(ray, e.clientX, e.clientY)) dragMoved = true;
            hoveredTarget = null;
            return;
          }
          const pinch = fingers.move(e);
          if (pinch !== null) {
            street.arrange.drop();
            street.hands.drop();
            dragMoved = true;
            zoomBy(1 / pinch);
            return;
          }
          if (dragging && fingers.pinched) return;
          if (dragging) {
            const dx = e.clientX - lastPointer.x;
            const dy = e.clientY - lastPointer.y;
            if (Math.hypot(dx, dy) > 3) dragMoved = true;
            lastPointer = { x: e.clientX, y: e.clientY };
            camCtrl.applyLookDelta(dx, dy);
            return;
          }
          if (canvasEl && perspCam && orthoCam && !pointerLockActive) {
            const rect = canvasEl.getBoundingClientRect();
            const px = e.clientX - rect.left;
            const py = e.clientY - rect.top;
            const activeCam = cameraMode === 'isometric-25d' ? orthoCam : perspCam;
            if (street.build.active && street.build.cursor) {
              const ndcX = (px / Math.max(1, rect.width)) * 2 - 1;
              const ndcY = -(py / Math.max(1, rect.height)) * 2 + 1;
              const hit = raycastFloorTarget(ndcX, ndcY, activeCam, street.build.cursor.worldY);
              if (hit) street.build.setPointer(hit.x, hit.z);
              hoveredTarget = null;
              return;
            }
            if (liveStation3D.active) {
              const ndcX = (px / Math.max(1, rect.width)) * 2 - 1;
              const ndcY = -(py / Math.max(1, rect.height)) * 2 + 1;
              sight.setFromCamera(new THREE.Vector2(ndcX, ndcY), activeCam);
              const liveHover = liveStation3D.pick(sight);
              if (liveHover) {
                hoveredTarget = { label: liveHover.label, x: px, y: py };
                return;
              }
            }
            const picked = pickWorldTarget(px, py, rect, activeCam);
            hoveredTarget = picked ? { label: picked.label, x: px, y: py } : null;
          }
        }}
        onpointerleave={() => {
          hoveredTarget = null;
        }}
        onpointerup={(e) => {
          fingers.up(e);
          street.arrange.drop();
          street.hands.drop();
          dragging = false;
          if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
          snapIsoYaw();
        }}
        onpointercancel={(e) => {
          fingers.up(e);
          street.arrange.drop();
          street.hands.drop();
          dragging = false;
          snapIsoYaw();
        }}
        onlostpointercapture={() => {
          dragging = false;
          snapIsoYaw();
        }}
        onwheel={(e) => {
          e.preventDefault();
          if (street.hands.moving) return e.shiftKey ? street.hands.nudge(e.deltaY < 0 ? 1 : -1) : street.hands.raise(e.deltaY < 0 ? 0.05 : -0.05);
          camCtrl.applyZoomDelta(Math.sign(e.deltaY));
          styleDirty = true;
        }}
      ></canvas>
      <canvas bind:this={overlayCanvasEl} class="world-overlay-canvas" aria-hidden="true"></canvas>
      {#if hoveredTarget}
        <div
          class="world-hover-tip"
          style:left={`${Math.min(hoveredTarget.x + 14, (canvasEl?.clientWidth ?? 600) - 160)}px`}
          style:top={`${Math.max(12, hoveredTarget.y - 30)}px`}
        >
          {hoveredTarget.label}
        </div>
      {/if}
    {/if}

    <div class="hud-top-bar" hidden={photoMode || ui.stageInWorld || !!talkingWith}>
      <div class="hud-top-left">
        <div class="hud-top-row">
          <h1 class="stage-place-heading">
            <button type="button" class="stage-place-btn" onclick={(e) => ui.open('place', e.currentTarget)}>
              {placeName}
            </button>
          </h1>
          {#if roomsInPlace.length > 1 && !street.area && !street.riding}
            <div class="pill-group" role="group" aria-label="Rooms">
              {#each roomsInPlace as r (r.id)}
                <button
                  type="button"
                  class:active={(street.insideBuilding ? street.insideRoomId : activeRoomId) === r.id}
                  onclick={() => {
                    session.mutate(() => {
                      worldCtrl?.enterRoomById(r.id);
                    });
                  }}
                >
                  {r.name}
                </button>
              {/each}
            </div>
          {/if}
          {#if street.inOpenStreet && !street.area && !street.riding && street.nearbyPlaces.length > 0}
            <div class="pill-group" role="group" aria-label="Nearby places" data-testid="world-nearby-places">
              {#each street.nearbyPlaces as p (p.placeId)}
                <button
                  type="button"
                  class:active={p.distM <= 4}
                  title={p.distM <= 4 ? `Enter ${p.label}` : `Walk to ${p.label} (${p.distM}m)`}
                  onclick={() => street.walkOrEnterPlace(p.placeId)}
                >
                  {p.distM <= 4 ? `Enter ${p.label}` : `${p.label} · ${p.distM}m`}
                </button>
              {/each}
            </div>
          {/if}
          {#if !street.riding && street.nearbyPeople.length > 0}
            <div class="pill-group" role="group" aria-label="People nearby" data-testid="world-nearby-people">
              {#each street.nearbyPeople as person (person.id)}
                <button type="button" title={`Talk to ${person.label}`} onclick={() => void street.approachAndTalk(person.id)}>
                  Talk: {person.label}
                </button>
              {/each}
            </div>
          {/if}
        </div>
      </div>

      <WorldCameraMenu
        bind:open={viewControlsOpen}
        toggleTestId="world-3d-controls-toggle"
        panelTestId="world-3d-controls-panel"
        {choreoActiveLabel}
        onStopChoreo={() => worldChoreographySession.stop()}
        showStudioTools={true}
        {directorOpen}
        mpConnected={mp.connected}
        onOpenTvStudio={() => (tvStudioOpen = true)}
        onToggleDirector={() => (directorOpen = !directorOpen)}
        onQuickExportGlb={() => void quickExportSceneGlb()}
        onOpenCreatorExport={() => (creatorExportOpen = true)}
        onStageInSceneStudio={() => {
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
          stageCurrentWorldLocation({
            game: g,
            place,
            roomId: resolvedRoomId,
            mode: isExt ? 'exterior' : 'interior',
            worldX: isExt ? me.x : 0,
            worldZ: isExt ? me.z : 0,
            timeMinutes: minuteOfDay(g.world.time),
            weather: weatherOver(g.world)?.id ?? 'clear',
            actors: [me, ...npcs].map((a) => {
              const pal = palettes.of(g, session.version, a, undefined, adultAllowed);
              return {
                id: a.id,
                name: a.name,
                palette: pal,
                x: isExt || ctrl.isOutside ? (a.id === me.id ? 0 : Math.max(-2.5, Math.min(2.5, a.x - me.x))) : a.x,
                y: a.y,
                z: isExt || ctrl.isOutside ? (a.id === me.id ? 0 : Math.max(-2, Math.min(2, a.z - me.z))) : a.z,
                yawRad: a.yawRad,
                clip: a.motion || 'idle',
                expression: 'neutral',
                wear: pal.dressState === 'uncensored' ? 'uncensored' : pal.dressState === 'basewear' ? 'basewear' : 'clothed',
              };
            }),
          });
        }}
      >
        <div class="wcm-section">
          <span class="wcm-label">Camera &amp; Perspective</span>
          <div class="wcm-row" role="group" aria-label="Camera perspective">
            {#each [['third-person', '3rd Person'], ['over-shoulder', 'Over-Shoulder'], ['first-person', '1st Person (POV)'], ['top-down', 'Top'], ['side', 'Side'], ['isometric-25d', '2.5D Iso'], ['free-orbit', 'Free Orbit']] as [id, label] (id)}
              <button
                type="button"
                class="wcm-chip"
                class:active={cameraMode === id}
                onclick={() => {
                  const next = id as WorldCameraMode;
                  cameraMode = next;
                  if (next === 'over-shoulder' && worldCtrl) {
                    camCtrl.setOptions({ mode: 'over-shoulder', yawRad: worldCtrl.getPlayer().yawRad + Math.PI });
                  } else {
                    camCtrl.setMode(next);
                  }
                }}
              >
                {label}
              </button>
            {/each}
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
            <select
              class="wcm-select"
              aria-label="Characters"
              title={FIGURES.find((f) => f.id === figure)?.about}
              value={figure}
              onchange={(e) => setFigure(e.currentTarget.value)}
            >
              {#each FIGURES as f (f.id)}
                <option value={f.id} disabled={chibiStyle && f.id === 'regular'}>
                  {f.label}{chibiStyle && f.id === 'regular' ? ' (not in the Chibi art style)' : ''}
                </option>
              {/each}
            </select>
            {#if cameraMode === 'isometric-25d'}
              <select
                class="wcm-select"
                aria-label="2.5D turning"
                title="Turn freely, or snap to set directions when you let go"
                value={isoSnap}
                onchange={(e) => setIsoSnap(e.currentTarget.value)}
              >
                <option value="free">Turn freely</option>
                {#each isoSnapSets as s (s.id)}
                  <option value={s.id}>Snap: {s.label}</option>
                {/each}
              </select>
              {#if worldAiSpriteAvailable}
                <button
                  type="button"
                  class="wcm-chip"
                  class:active={showWorldAiSprite}
                  aria-pressed={showWorldAiSprite}
                  title="Display cached AI-polished sprite frames in 2.5D mode when standing/walking at a matching angle"
                  onclick={() => (showWorldAiSprite = !showWorldAiSprite)}
                >
                  AI Sprite
                </button>
              {/if}
            {/if}
          </div>
        </div>
        {#if cameraMode !== 'first-person'}
          <div class="wcm-section">
            <span class="wcm-label">Zoom</span>
            <div class="wcm-row" role="group" aria-label="Zoom">
              <button type="button" class="wcm-chip" aria-label="Zoom out" onclick={() => zoomBy(1.2)}>−</button>
              <button type="button" class="wcm-chip" onclick={() => camCtrl.reset()}>Reset</button>
              <button type="button" class="wcm-chip" aria-label="Zoom in" onclick={() => zoomBy(1 / 1.2)}>+</button>
            </div>
          </div>
        {/if}
        <div class="wcm-section">
          <span class="wcm-label">Posture</span>
          <div class="wcm-row" role="group" aria-label="Posture">
            {#each [['stand', 'Stand'], ['sit', 'Sit'], ['lie', 'Lie'], ['kneel', 'Kneel']] as [pId, pLabel] (pId)}
              <button
                type="button"
                class="wcm-chip"
                class:active={activePosture === pId}
                onclick={() => {
                  activePosture = pId as WorldPosture;
                  postureVariant = null;
                  worldCtrl?.setPosture(activePosture);
                }}
              >
                {pLabel}
              </button>
            {/each}
          </div>
          {#if activePosture !== 'stand' && !isMinimalHomeRest}
            {@const styles =
              activePosture === 'sit'
                ? ([
                    ['seated', 'Upright'],
                    ['lounging', 'Lounge'],
                    ['leaning', 'Lean'],
                  ] as const)
                : activePosture === 'lie'
                  ? ([
                      ['lying', 'Flat'],
                      ['lying-reclined', 'Reclined'],
                      ['sleeping', 'Sleep'],
                    ] as const)
                  : ([
                      ['kneeling', 'Kneel'],
                      ['kneeling-spread', 'Spread'],
                      ['stretching', 'Stretch'],
                    ] as const)}
            <div class="wcm-row" role="group" aria-label="Pose style" data-testid="posture-style-group">
              {#each styles as [sId, sLabel] (sId)}
                <button
                  type="button"
                  class="wcm-chip"
                  class:active={(postureVariant ?? styles[0]![0]) === sId}
                  onclick={() => (postureVariant = sId)}
                >
                  {sLabel}
                </button>
              {/each}
            </div>
          {/if}
        </div>
        <div class="wcm-section">
          <span class="wcm-label">Presentation</span>
          <div class="wcm-row" role="group" aria-label="Presentation">
            <button type="button" class="wcm-chip" class:active={activeWear === 'clothed'} onclick={() => changeWear('clothed')}>Clothed</button>
            <button type="button" class="wcm-chip" class:active={activeWear === 'basewear'} onclick={() => changeWear('basewear')}>Loungewear</button>
            {#if adultAllowed}
              <button type="button" class="wcm-chip" class:active={activeWear === 'uncensored'} onclick={() => changeWear('uncensored')}>
                Uncensored (18+)
              </button>
            {/if}
          </div>
        </div>
        <div class="wcm-section">
          <span class="wcm-label">VR (Experimental)</span>
          <div class="wcm-row" role="group" aria-label="WebXR VR controls">
            <button
              type="button"
              class="wcm-chip"
              class:active={vrActive}
              disabled={!vrSupported && !vrActive}
              data-testid="world-vr-toggle"
              title={!vrSupported && !vrActive
                ? 'WebXR immersive-vr is unavailable in this browser or no headset runtime was found'
                : VR_EXPERIMENTAL_NOTICE}
              onclick={() => void toggleVR()}
            >
              {vrActive ? 'Exit VR' : vrStatus === 'entering' ? 'Entering VR…' : 'Enter VR (Experimental)'}
            </button>
          </div>
          <small class="wcm-note" data-testid="world-vr-status">
            {vrError
              ? `VR error: ${vrError}`
              : !vrSupported && !vrActive
                ? `${VR_EXPERIMENTAL_NOTICE}. WebXR is unavailable in this browser.`
                : VR_EXPERIMENTAL_NOTICE}
          </small>
        </div>
      </WorldCameraMenu>
    </div>

    {#if photoMode}
      <PhotoModeBar
        viewLabel="3D"
        zoomLabel="Dist"
        zoomValue={photoZoom}
        zoomMin={0.9}
        zoomMax={14}
        zoomStep={0.1}
        tiltLabel="Tilt"
        tiltValue={photoTiltDeg}
        tiltMin={-18}
        tiltMax={70}
        tiltStep={1}
        status={photoStatus}
        onZoom={(v) => {
          photoZoom = v;
          camCtrl.setOptions({ distanceM: v });
        }}
        onTilt={(deg) => {
          photoTiltDeg = deg;
          camCtrl.setOptions({ pitchRad: (deg * Math.PI) / 180 });
        }}
        onCapture={capturePhotoPng}
        onExit={exitPhotoMode}
      />
    {/if}

    {#if tvStudioOpen}
      <ScreenTheaterModal onClose={() => (tvStudioOpen = false)} />
    {/if}

    <CreatorExportModal
      open={creatorExportOpen}
      onClose={() => (creatorExportOpen = false)}
      collectScene={collectExportScene}
      onImportBlueprint={(bp: BuildingBlueprintV1) => {
        if (bp.houseDraft && session.game) {
          const it = openBuilding(session.game, bp);
          if (typeof it === 'string') return it;
          session.mutate((g) => g.emit('building.drawing', { who: g.player.id, draft: it.draft }));
          return [`“${it.name}” is on your drawing board, with ${it.rooms} room(s) and ${it.pieces} piece(s) of furniture.`, ...it.notes].join(' ');
        }
        return `Validated blueprint “${bp.name}” (${bp.rooms.length} room(s), ${bp.furniture.length} fixture(s)).`;
      }}
      onImportWorldPack={async (jsonText: string) => {
        const ok = await session.importPack(new Blob([jsonText], { type: 'application/json' }));
        return ok ? 'Installed world pack — active on your next new game!' : 'Could not install pack (check pack schema in Pack Studio).';
      }}
      onImportPassports={(cards) => {
        let saved = 0;
        for (const card of cards) {
          passports.save(card);
          saved += 1;
        }
        return `Saved ${saved} OC Passport${saved === 1 ? '' : 's'} to your library.`;
      }}
    />

    {#if directorOpen}
      <div class="director-drawer" data-testid="world-quick-director">
        <div class="side-head">
          <strong>Director &amp; Camera</strong>
          <button type="button" onclick={() => (directorOpen = false)}>×</button>
        </div>
        <label class="dir-field">
          <span>Motion Cadence</span>
          <select bind:value={cadenceOverride} aria-label="World motion cadence">
            {#each MOTION_CADENCE_OPTIONS as opt (opt.id)}
              <option value={opt.id}>{opt.label}</option>
            {/each}
          </select>
        </label>
        <label class="dir-field">
          <span>FOV {fovDeg}°</span>
          <input type="range" min="55" max="105" bind:value={fovDeg} />
        </label>
        <label class="dir-check">
          <input type="checkbox" bind:checked={headBob} />
          <span>Head Bob</span>
        </label>
        <button
          type="button"
          class="hud-btn"
          onclick={() => {
            if (document.pointerLockElement === canvasEl) {
              document.exitPointerLock();
              pointerLockActive = false;
            } else {
              canvasEl?.requestPointerLock?.();
              pointerLockActive = true;
            }
          }}
        >
          {pointerLockActive ? 'Unlock Cursor' : 'Mouse Look'}
        </button>
        <button
          type="button"
          class="hud-btn"
          onclick={() => {
            camCtrl.reset();
            statusNotice = 'Camera reset.';
          }}
        >
          Reset Camera (0)
        </button>
        <label class="dir-field">
          <span>Motion Loop</span>
          <select bind:value={directorBodyLoop} aria-label="Director motion loop">
            <option value="auto">Auto (Movement &amp; Posture)</option>
            {#each BODY_ANIMATION_CATALOG.filter((e) => e.bodyLoop) as entry (entry.id)}
              <option value={entry.bodyLoop}>{entry.label}</option>
            {/each}
          </select>
        </label>
        {#if directorModClips.length > 0}
          <label>
            <span>Add-on Clip</span>
            <select bind:value={directorModAnim} aria-label="Director add-on clip">
              <option value="">None</option>
              {#each directorModClips as clip (clip.id)}
                <option value={clip.id}>{clip.label}</option>
              {/each}
            </select>
          </label>
        {/if}
        <label>
          <span>Rhythm {directorRhythm.toFixed(2)}x</span>
          <input type="range" min={0.4} max={2.4} step={0.1} bind:value={directorRhythm} />
        </label>
        <label>
          <span>Intensity {Math.round(directorIntensity * 100)}%</span>
          <input type="range" min={0.3} max={1.8} step={0.1} bind:value={directorIntensity} />
        </label>
        {#if directorRoomProps.length > 0}
          <div style="display:flex;flex-direction:column;gap:0.25rem;margin-top:0.2rem;">
            <span style="font-size:0.72rem;opacity:0.85;">Room Props ({worldCtrl?.getZone().room.kind || 'room'})</span>
            {#each directorRoomProps as prop (prop.id)}
              {@const mounted = enabledRoomPropIds.includes(prop.id)}
              <button
                type="button"
                class="hud-btn"
                onclick={() => {
                  enabledRoomPropIds = mounted ? enabledRoomPropIds.filter((id) => id !== prop.id) : [...enabledRoomPropIds, prop.id];
                  rebuildRoomGeometry();
                }}
              >
                {mounted ? 'Remove' : 'Mount'}
                {prop.label}
              </button>
            {/each}
          </div>
        {/if}
      </div>
    {/if}

    <SpeechBubbles bind:this={bubbles} />
    {#if !photoMode && !ui.stageInWorld && !talkingWith && !ui.chatOpen}<WorldStreetHud {street} notice={statusNotice} onUse={use} />{/if}

    {#if !photoMode}<ModHudOverlay surface="world" actorId={session.game?.player.id} age={session.game?.player.age ?? ADULT_AGE} />{/if}

    <!-- Mobile virtual joystick -->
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
      <div class="joy-knob" style:transform={`translate(${joystickVec.x * 24}px, ${joystickVec.y * 24}px)`}></div>
    </div>

    {#if !photoMode}
      <WorldStageOverlays
        {hairStationModal}
        pendingPrompt={mp.pendingPrompt}
        mpConnected={mp.connected}
        clothedFallbackActive={mp.clothedFallbackActive}
        {peersInRoom}
        onCloseHair={() => (hairStationModal = null)}
        onNotice={(msg) => (statusNotice = msg)}
      />
    {/if}
  </div>
</section>

<style>
  [hidden] {
    display: none !important;
  }
  .world-stage {
    display: flex;
    flex-direction: column;
    flex: 1;
    width: 100%;
    height: 100%;
    min-height: 0;
    padding: 0;
    box-sizing: border-box;
    background: var(--asphalt);
  }
  .world-viewport {
    position: relative;
    flex: 1 1 auto;
    width: 100%;
    height: 100%;
    min-height: 0;
    overflow: hidden;
    background: var(--asphalt);
  }
  .world-canvas {
    width: 100%;
    height: 100%;
    display: block;
    cursor: grab;
    touch-action: none;
  }
  .world-canvas.pointer {
    cursor: pointer;
  }
  .world-hover-tip {
    position: absolute;
    pointer-events: none;
    z-index: 6;
    background: color-mix(in srgb, var(--sunken) 94%, transparent);
    color: var(--paper);
    border: 1px solid var(--sodium);
    border-radius: 7px;
    padding: 0.18rem 0.48rem;
    font-size: 0.72rem;
    font-weight: 650;
    white-space: nowrap;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
  }
  .world-overlay-canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    z-index: 2;
  }
  .world-fallback {
    display: grid;
    place-items: center;
    height: 100%;
    color: var(--muted);
    padding: 1rem;
  }
  .hud-top-bar {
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
  .hud-top-left {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    pointer-events: auto;
    min-width: 0;
    max-width: calc(100% - 10.5rem);
  }
  .hud-top-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.28rem;
    min-width: 0;
  }
  .stage-place-heading {
    margin: 0;
    line-height: 1.1;
  }
  .stage-place-btn {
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
    text-align: left;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .stage-place-btn:hover {
    border-color: var(--sodium);
  }
  .pill-group {
    display: flex;
    flex-wrap: wrap;
    gap: 0.22rem;
  }
  .pill-group button,
  .hud-btn {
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
  .pill-group button:hover,
  .hud-btn:hover {
    background: var(--glass-bg-hover);
    border-color: var(--sodium);
  }
  .pill-group button.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
    font-weight: 700;
  }
  .dir-field {
    display: flex;
    flex-direction: column;
    gap: 0.18rem;
    font-size: 0.74rem;
  }
  .dir-check {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.74rem;
    cursor: pointer;
  }
  .dir-check input[type='checkbox'] {
    width: 15px;
    height: 15px;
    min-width: 15px;
    min-height: 15px;
    margin: 0;
  }
  @media (pointer: coarse) {
    .pill-group button,
    .hud-btn {
      min-height: 44px;
      min-width: 44px;
      flex: none;
    }
  }
  @media (max-width: 640px) {
    .hud-top-bar {
      top: 0.45rem;
      left: 0.45rem;
      right: 0.45rem;
      gap: 0.3rem;
    }
    .hud-top-left {
      flex: 1;
      min-width: 0;
      max-width: calc(100% - 9.8rem);
    }
    .hud-top-row {
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .hud-top-row::-webkit-scrollbar {
      display: none;
    }
    .pill-group {
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      max-width: 100%;
    }
    .pill-group::-webkit-scrollbar {
      display: none;
    }
    .world-viewport {
      min-height: 300px;
    }
  }
  .joystick {
    position: absolute;
    bottom: 0.75rem;
    left: 0.75rem;
    width: 80px;
    height: 80px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.1);
    border: 1px solid rgba(255, 255, 255, 0.25);
    display: grid;
    place-items: center;
    touch-action: none;
    z-index: var(--z-sticky);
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
  .side-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.4rem;
  }
  .director-drawer {
    position: absolute;
    right: 0.55rem;
    top: 3.35rem;
    z-index: 15;
    width: min(260px, calc(100% - 1.1rem));
    background: var(--glass-bg-strong);
    backdrop-filter: var(--glass-blur);
    color: var(--paper);
    border: 1px solid var(--glass-border);
    border-radius: var(--r-lg);
    padding: 0.65rem;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    font-size: 0.76rem;
    box-shadow: var(--glass-shadow);
  }
  .director-drawer select,
  .director-drawer input[type='range'] {
    width: 100%;
    margin-top: 0.15rem;
  }
  .world-stage.photo-mode-active .hud-top-bar,
  .world-stage.photo-mode-active .joystick,
  .world-stage.photo-mode-active .director-drawer {
    display: none;
  }
</style>
