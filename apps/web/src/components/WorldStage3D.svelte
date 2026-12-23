<script lang="ts">
  import * as THREE from 'three';
  import { onDestroy, onMount, untrack } from 'svelte';
  import {
    BUILTIN_POSES,
    ELECTROLYSIS_COST_PER_ZONE,
    LASER_COST_PER_ZONE,
    applyElectrolysisSession,
    applyLaserHairReduction,
    bodyHairOf,
    hairVisualStage,
    hairZoneLabel,
    isAdultHooksAllowed,
    roomsOfPlace,
    shaveHairZones,
    trimHairZones,
    waxHairZones,
    type RigPalette,
  } from '@lifesim/bundled';
  import { ADULT_AGE, minuteOfDay } from '@lifesim/engine';
  import { currentArtStyle } from '../lib/art-style.svelte';
  import { skyAt } from '../lib/sky';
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
  import type { BodyAnimationId, Rig3DInstance } from '../lib/rig3d/rig3d-types';
  import { effectiveStagePixelRatio } from '../lib/rig3d/studio-review';
  import { resolveStyleProfile, resolveStudioLighting } from '../lib/rig3d/style-profile';
  import { applyCharacterToneMapping } from '../lib/rig3d/tone-mapping';
  import { computeWalkMoveVector, createWorldCameraController, raycastFloorTarget, type WorldCameraMode } from '../lib/rig3d/world-camera';
  import { BODY_ANIMATION_CATALOG } from '../lib/rig3d/animation-catalog';
  import { rig3DAnimationHooksOf, roomPropHooksOf } from '../lib/rig3d/mod-hooks';
  import { cycleDialogTab } from '../lib/dialog-tab';
  import { typingIn } from '../lib/keys';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import { buildRoomActivityStations, findNearestActivityStation, type ActivityStation } from '../lib/world/activity-stations';
  import { worldMultiplayer } from '../lib/world/multiplayer-client';
  import { WorldController, type WorldActorState, type WorldPosture } from '../lib/world/world-controller';
  import { buildArchitecturalRoom, type BuiltArchitecturalRoom } from '../lib/world/room-architect';
  import ModHudOverlay from './ModHudOverlay.svelte';
  import { applyPixelPostPassIfNeeded, clearOverlay2DSurface } from './stage/stage-render-loop';
  import { dispatchWorldStation } from './world/world-station-dispatch';
  import {
    actorRigCacheKey,
    actorVitalityFromGame,
    postureToBodyLoop,
    readSavedDressState,
    resolveActorPaletteForWorld,
    safeWorldDressState,
    setSavedDressState,
    type WorldDressState,
  } from './world/world-stage-state';
  import { angleSet, angleSetsFor, snapYawToSet } from '../lib/presentation/modes';
  import {
    SpritePolishStore,
    characterPolishSignature,
    inferPolishRecordMeta,
    loadImageFromDataUrl,
    matchPolishedViewSlot,
    onSpritePolishChange,
    polishedFrameIndex,
    type HydratedPolishRecord,
    type SpriteDirection,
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
  let slowGpuMode = false;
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
  let activeRoomId = $state('');
  let nearestStation = $state<ActivityStation | null>(null);
  let hairStationModal = $state<'grooming' | 'clinic-hair' | null>(null);
  let statusNotice = $state<string | null>(null);
  let mpRevision = $state(0);
  let directorOpen = $state(false);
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
    yawRad: 0,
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
  let stations: ActivityStation[] = [];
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
  let roomGroup: THREE.Group | null = null;
  let builtRoom: BuiltArchitecturalRoom | null = null;
  let frontWallMesh: THREE.Mesh | null = null;
  let frontCurbMesh: THREE.Mesh | null = null;
  let ceilingMesh: THREE.Mesh | null = null;
  let frontPortalFrames: THREE.Object3D[] = [];
  let playerRig: Rig3DInstance | null = null;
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

  function freeWorldHydratedPolish(records: readonly HydratedPolishRecord[]) {
    for (const rec of records) {
      for (const list of rec.frames.values()) {
        for (const c of list) {
          c.width = 0;
          c.height = 0;
        }
      }
    }
  }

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
    void (async () => {
      const found = await worldPolishStore.findByCharacter(sig);
      if (cancelled) return;
      const hydrated: HydratedPolishRecord[] = [];
      for (const record of found) {
        const meta = inferPolishRecordMeta(record);
        if (!meta) continue;
        const frames = new Map<SpriteDirection, HTMLCanvasElement[]>();
        for (const [dir, urls] of Object.entries(record.directionCleanUrls) as [SpriteDirection, string[]][]) {
          if (!Array.isArray(urls) || urls.length === 0) continue;
          const canvases: HTMLCanvasElement[] = [];
          for (const url of urls) {
            try {
              const img = await loadImageFromDataUrl(url);
              if (cancelled) {
                freeWorldHydratedPolish(hydrated);
                for (const c of canvases) {
                  c.width = 0;
                  c.height = 0;
                }
                return;
              }
              const c = document.createElement('canvas');
              c.width = img.naturalWidth || img.width;
              c.height = img.naturalHeight || img.height;
              c.getContext('2d')!.drawImage(img, 0, 0);
              canvases.push(c);
            } catch {
              /* skip undecodable cached frame */
            }
          }
          if (canvases.length > 0) frames.set(dir, canvases);
        }
        if (frames.size > 0) {
          hydrated.push({
            record,
            angleSet: meta.angleSet,
            clip: meta.clip,
            manifest: {
              version: 1,
              image: 'sprites.png',
              character: name,
              artStyle: styleNow.id,
              renderStyleId: styleNow.id,
              cadence: { id: '24fps', fps: 24, holdFrames: 1, poseHoldFrames: 0, stepCameraTurn: false, source: 'style' },
              angleSet: meta.angleSet,
              treatment: 'standard',
              renderer: 'puppet',
              clip: meta.clip,
              loop: true,
              frameCount: 8,
              frameMs: meta.clip === 'walk' ? 100 : 500,
              durationMs: meta.clip === 'walk' ? 800 : 4000,
              anchor: { x: 64, y: 133 },
              coordinates: '',
              directionOrder: [],
              pixelsPerMetre: 148 / 2.4,
              strideMetres: 0,
              frameWidth: 128,
              frameHeight: 148,
              sheetWidth: 1024,
              sheetHeight: 148,
              frames: [],
            },
            frames,
          });
        }
      }
      if (!cancelled) worldHydratedPolish = hydrated;
      else freeWorldHydratedPolish(hydrated);
    })();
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
  const actorRigs = new Map<string, { rig: Rig3DInstance; key: string; x: number; z: number; yawRad: number }>();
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

  $effect(() => {
    return worldMultiplayer.onChange(() => {
      mpRevision++;
    });
  });

  function rebuildRoomGeometry() {
    if (!scene || !worldCtrl || !session.game) return;
    const zone = worldCtrl.getZone();
    const place = session.game.world.places[session.game.player.location];
    if (!place) return;
    builtZoneId = zone.zoneId;
    activeRoomId = zone.room.id;

    if (builtRoom) {
      builtRoom.dispose();
      builtRoom = null;
    } else if (roomGroup) {
      roomGroup.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material.dispose();
        }
      });
    }
    if (roomGroup) scene.remove(roomGroup);

    builtRoom = buildArchitecturalRoom({
      game: session.game,
      place,
      zone,
      cameraMode,
      actorAge: session.game.player.age ?? ADULT_AGE,
      allowAdultProps: adultAllowed && activeWear === 'uncensored',
      enabledPropIds: enabledRoomPropIds,
      minute: minuteOfDay(session.game.world.time),
    });
    roomGroup = builtRoom.group;
    frontCurbMesh = builtRoom.frontCurbMesh;
    frontWallMesh = builtRoom.frontWallMesh;
    ceilingMesh = builtRoom.ceilingMesh;
    frontPortalFrames = builtRoom.frontPortalFrames;

    const w = zone.space.width;
    const d = zone.space.depth;

    // Activity stations (tables, stove, sink, mat, couch/bed beacons)
    stations = buildRoomActivityStations(place, zone.room, zone);
    const stationColors: Record<string, string> = {
      chess: '#f59e0b',
      checkers: '#fbbf24',
      poker: '#34d399',
      solitaire: '#4ade80',
      cooking: '#fb923c',
      dishwash: '#22d3ee',
      workout: '#f472b6',
      shop: '#fbbf24',
      minigame: '#a78bfa',
    };
    for (const st of stations) {
      const col = stationColors[st.kind] || '#a78bfa';
      const isFloorSpot = st.furnitureType === 'mat' || st.furnitureType === 'couch' || st.furnitureType === 'bed';
      const meshH = st.furnitureType === 'mat' ? 0.04 : isFloorSpot ? 0.24 : 0.66;
      const offsetZ = st.z - 0.62 > -d / 2 + 0.45 ? -0.62 : 0.62;
      const propX = isFloorSpot ? st.x : st.x;
      const propZ = isFloorSpot ? st.z : st.z + offsetZ;
      const stMesh = new THREE.Mesh(
        isFloorSpot ? new THREE.BoxGeometry(0.95, meshH, 0.65) : new THREE.CylinderGeometry(0.28, 0.22, meshH, 16),
        new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.65 }),
      );
      stMesh.position.set(propX, meshH / 2, propZ);
      const beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 0.03, 18),
        new THREE.MeshStandardMaterial({ color: col, emissive: new THREE.Color(col), emissiveIntensity: 0.55 }),
      );
      beacon.position.set(propX, meshH + 0.02, propZ);
      const floorRing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 0.015, 20),
        new THREE.MeshStandardMaterial({ color: col, transparent: true, opacity: 0.35 }),
      );
      floorRing.position.set(st.x, 0.01, st.z);
      roomGroup.add(stMesh, beacon, floorRing);
    }

    scene.add(roomGroup);
  }

  function syncPlayerRig() {
    if (!scene || !worldCtrl) return;
    const p = worldCtrl.getPlayer();
    const pal = resolveActorPaletteForWorld(session.game, p, activeWear, adultAllowed);
    const key = actorRigCacheKey(p, pal, activeRenderStyle.id);
    if (playerRig && playerRigKey === key) return;
    if (playerRig) {
      scene.remove(playerRig.root);
      playerRig.dispose();
      playerRig = null;
    }
    playerPalette = pal;
    playerNameForPolish = p.name;
    playerRig = buildProceduralAnimeRig(pal, art.render, { detailPreset: ANATOMY_DETAIL_PRESETS.low });
    playerRig.applyPose(BUILTIN_POSES['studio-stand'] ?? Object.values(BUILTIN_POSES)[0]!);
    playerRigKey = key;
    styleDirty = true;
    scene.add(playerRig.root);
  }

  function actorVitalityOf(charId?: string): { energy01: number; mood01: number } {
    return actorVitalityFromGame(session.game, charId ?? session.game?.player.id);
  }

  function syncSecondaryActors(actors: readonly WorldActorState[], dt: number, elapsed: number) {
    if (!scene) return;
    const activeIds = new Set(actors.map((a) => a.id));
    for (const [id, entry] of actorRigs.entries()) {
      if (!activeIds.has(id)) {
        scene.remove(entry.rig.root);
        entry.rig.dispose();
        actorRigs.delete(id);
      }
    }
    for (const actor of actors.slice(0, 8)) {
      const pal = resolveActorPaletteForWorld(session.game, actor, undefined, adultAllowed);
      const key = actorRigCacheKey(actor, pal, activeRenderStyle.id);
      let entry = actorRigs.get(actor.id);
      if (!entry || entry.key !== key) {
        if (entry) {
          scene.remove(entry.rig.root);
          entry.rig.dispose();
        }
        const rig = buildProceduralAnimeRig(pal, art.render, { detailPreset: ANATOMY_DETAIL_PRESETS.low });
        rig.applyPose(BUILTIN_POSES['studio-stand'] ?? Object.values(BUILTIN_POSES)[0]!);
        entry = { rig, key, x: actor.x, z: actor.z, yawRad: actor.yawRad };
        actorRigs.set(actor.id, entry);
        styleDirty = true;
        scene.add(rig.root);
      }
      let rx = actor.x;
      let rz = actor.z;
      for (const st of stations) {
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
      if (actor.kind === 'peer' || (actor.kind === 'companion' && worldMultiplayer.connected)) {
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

      entry.rig.root.position.set(entry.x, actor.y, entry.z);
      entry.rig.root.rotation.y = entry.yawRad;
      entry.rig.setAnimationState?.({
        bodyLoop: postureToBodyLoop(actor.posture, actor.locomotion),
        locomotion: {
          speedMps,
          forwardSpeedMps: actor.forwardSpeedMps ?? speedMps,
          strafeSpeedMps: actor.strafeSpeedMps ?? 0,
          angularVelRadPerSec: angVel,
          distanceDeltaM: distDelta,
          energy01: vit.energy01,
          mood01: vit.mood01,
        },
      });
      entry.rig.update?.(dt, elapsed);
    }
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

  type PickedTarget =
    | { kind: 'npc'; id: string; label: string; x: number; z: number; dist: number }
    | { kind: 'station'; id: string; label: string; x: number; z: number; dist: number; station: ActivityStation }
    | {
        kind: 'portal';
        id: string;
        label: string;
        x: number;
        z: number;
        dist: number;
        portalKind: 'travel' | 'door' | 'exit';
        targetRoomId?: string;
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
      const lbl = p.kind === 'exit' ? 'Exit / Travel' : p.label;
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
        },
        34,
      );
    }
    return best;
  }

  function handleCanvasClick(e: MouseEvent) {
    if (dragMoved || !canvasEl || !perspCam || !orthoCam || !worldCtrl) return;
    const rect = canvasEl.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    const activeCam = cameraMode === 'isometric-25d' ? orthoCam : perspCam;
    const picked = pickWorldTarget(clickX, clickY, rect, activeCam);
    const player = worldCtrl.getPlayer();

    if (picked?.kind === 'npc') {
      pendingStationId = null;
      pendingPortalId = null;
      worldCtrl.setWalkTarget(picked.x, picked.z);
      if (onInspectNpc) onInspectNpc(picked.id);
      else ui.open('person', null, { id: picked.id });
      return;
    }
    if (picked?.kind === 'station') {
      pendingPortalId = null;
      if (Math.hypot(player.x - picked.x, player.z - picked.z) <= picked.station.radiusM + 0.35) {
        pendingStationId = null;
        interactWithStation(picked.station);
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
        if (picked.portalKind === 'door' && picked.targetRoomId) {
          const targetId = picked.targetRoomId;
          session.mutate(() => worldCtrl?.enterRoomById(targetId));
          statusNotice = `Entered ${picked.label.replace(/^To /, '')}`;
          rebuildRoomGeometry();
          styleDirty = true;
        } else {
          ui.open('act', null, { path: ['Go'] });
        }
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
    const hit = raycastFloorTarget(ndcX, ndcY, activeCam, 0);
    if (hit) worldCtrl.setWalkTarget(hit.x, hit.z);
  }

  function clearHeldKeys() {
    keysHeld.forward = false;
    keysHeld.backward = false;
    keysHeld.left = false;
    keysHeld.right = false;
    keysHeld.sprint = false;
    joystickActive = false;
    joystickVec = { x: 0, y: 0 };
    dragging = false;
  }

  $effect(() => {
    if (modalOpen || hairStationModal || mp.pendingPrompt) clearHeldKeys();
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

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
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
      return;
    }
    if (
      modalOpen ||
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
    const k = e.key.toLowerCase();
    if (k === 'w' || e.key === 'ArrowUp') keysHeld.forward = true;
    else if (k === 's' || e.key === 'ArrowDown') keysHeld.backward = true;
    else if (k === 'a' || e.key === 'ArrowLeft') keysHeld.left = true;
    else if (k === 'd' || e.key === 'ArrowRight') keysHeld.right = true;
    else if (e.key === 'Shift') keysHeld.sprint = true;
    else if (e.key === '0') {
      e.preventDefault();
      camCtrl.reset();
      statusNotice = 'Camera reset.';
    } else if (k === 'e' && nearestStation) {
      e.preventDefault();
      interactWithStation(nearestStation);
    }
  }

  function onKeyUp(e: KeyboardEvent) {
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

    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: false, alpha: true, preserveDrawingBuffer: true });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setClearColor('#151926', 1);
      scene = new THREE.Scene();
      scene.background = new THREE.Color('#151926');
      perspCam = new THREE.PerspectiveCamera(fovDeg, 16 / 9, 0.04, 50);
      orthoCam = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.05, 30);

      hemiLight = new THREE.HemisphereLight('#dce6ff', '#5c4938', 0.65);
      keyLight = new THREE.DirectionalLight('#fff2df', 1.2);
      keyLight.position.set(3, 5, 4);
      rimLight = new THREE.DirectionalLight('#b4d0ff', 0.45);
      rimLight.position.set(-3, 3, -3);
      fillLight = new THREE.DirectionalLight('#ffecda', 0.35);
      fillLight.position.set(0, 2, 4);
      const ceilingLamp = new THREE.PointLight('#fff4e4', 1.35, 14);
      ceilingLamp.position.set(0, 2.45, 0);
      scene.add(hemiLight, keyLight, rimLight, fillLight, ceilingLamp);

      rebuildRoomGeometry();
      syncPlayerRig();
    } catch {
      webglFailed = true;
      return;
    }

    let lastMs = performance.now();
    let elapsed = 0;
    let animElapsed = 0;
    const loop = (nowMs: number) => {
      rafId = requestAnimationFrame(loop);
      if (document.hidden || modalOpen) {
        lastMs = nowMs;
        return;
      }
      if (!renderer || !scene || !perspCam || !orthoCam || !worldCtrl || !canvasEl) return;
      const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      const frameMs = nowMs - lastMs;
      if (!dragging && frameMs > 0 && frameMs < 250) frameCostMs += 0.18 * (frameMs - frameCostMs);
      lastMs = nowMs;
      elapsed += rawDt;

      const cw = Math.max(240, canvasEl.clientWidth);
      const ch = Math.max(180, canvasEl.clientHeight);
      const adaptiveMs = slowGpuMode ? steadyFrameMs : undefined;
      const pixelRatio = effectiveStagePixelRatio(window.devicePixelRatio || 1, cw, dragging ? frameCostMs : undefined, adaptiveMs);
      let resized = false;
      if (
        renderer.getPixelRatio() !== pixelRatio ||
        canvasEl.width !== Math.floor(cw * pixelRatio) ||
        canvasEl.height !== Math.floor(ch * pixelRatio)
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
      worldCtrl.syncFromGame(false);
      const rs = activeRenderStyle;
      const studioLights = resolveStudioLighting(art.render);
      if (rs.id !== lastStyleId) {
        lastStyleId = rs.id;
        styleDirty = true;
      }
      if (session.game && hemiLight && keyLight && rimLight && fillLight && scene) {
        const g = session.game;
        const w = g.world.flags.weather as { id?: string } | undefined;
        const m = minuteOfDay(g.world.time);
        const sky = skyAt(m, w?.id);
        const daylight = Math.max(0.18, Math.sin(Math.max(0, Math.min(Math.PI, ((m - 330) / 840) * Math.PI))));
        hemiLight.color.set(studioLights.hemiSky);
        hemiLight.groundColor.set(studioLights.hemiGround);
        hemiLight.intensity = studioLights.hemiIntensity * (0.68 + daylight * 0.42);
        keyLight.color.set(studioLights.keyColor);
        keyLight.intensity = studioLights.keyIntensity * (0.62 + daylight * 0.5);
        rimLight.color.set(studioLights.rimColor);
        rimLight.intensity = studioLights.rimIntensity;
        fillLight.color.set(studioLights.fillColor);
        fillLight.intensity = studioLights.fillIntensity;
        if (scene.background instanceof THREE.Color) {
          scene.background.set(sky.horizon).lerp(new THREE.Color(studioLights.backdrop), 0.72);
        }
      }
      const zone = worldCtrl.getZone();
      if (zone.zoneId !== builtZoneId) {
        rebuildRoomGeometry();
        styleDirty = true;
      }

      const camYaw = camCtrl.getOptions().yawRad;
      const walk = computeWalkMoveVector(keysHeld, joystickVec, camYaw);
      const isFpv = cameraMode === 'first-person';
      const stepRes = worldCtrl.step(rawDt, {
        moveX: walk.moveX,
        moveZ: walk.moveZ,
        sprint: walk.sprint,
        facingYawRad: camYaw + Math.PI,
        strafeMode: isFpv,
      });
      const portal = stepRes.portalTriggered;
      if (portal?.kind === 'door' && portal.targetRoomId) {
        const targetId = portal.targetRoomId;
        session.mutate(() => worldCtrl?.enterRoomById(targetId));
        statusNotice = `Entered ${portal.label.replace(/^To /, '')}`;
        rebuildRoomGeometry();
        styleDirty = true;
      } else if (portal?.kind === 'exit') {
        ui.open('act', null, { path: ['Go'] });
      }

      const cadenceRes = motionStepper.step(rawDt, elapsed, effectiveMotionPolicy);
      const dt = cadenceRes.stepDt;
      animElapsed = cadenceRes.animElapsed;

      const player = worldCtrl.getPlayer();
      activePosture = player.posture;
      nearestStation = findNearestActivityStation(stations, player.x, player.z, 1.55);

      if (pendingStationId) {
        const st = stations.find((s) => s.id === pendingStationId);
        if (!st) pendingStationId = null;
        else if (Math.hypot(player.x - st.x, player.z - st.z) <= st.radiusM + 0.25) {
          pendingStationId = null;
          interactWithStation(st);
        }
      }
      if (pendingPortalId && !portal) {
        const p = zone.portals.find((pt) => pt.id === pendingPortalId);
        if (!p) pendingPortalId = null;
        else if (Math.hypot(player.x - p.x, player.z - p.z) <= p.radiusM + 0.3) {
          pendingPortalId = null;
          if (p.kind === 'door' && p.targetRoomId) {
            const targetId = p.targetRoomId;
            session.mutate(() => worldCtrl?.enterRoomById(targetId));
            statusNotice = `Entered ${p.label.replace(/^To /, '')}`;
            rebuildRoomGeometry();
            styleDirty = true;
          } else {
            ui.open('act', null, { path: ['Go'] });
          }
        }
      }

      if (worldMultiplayer.connected) {
        worldMultiplayer.sendTransform({
          roomId: player.roomId,
          x: player.x,
          z: player.z,
          yawRad: player.yawRad,
          posture: player.posture,
          locomotion: player.locomotion,
          wearMode: player.wearMode,
        });
      }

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
        player.x.toFixed(3),
        player.z.toFixed(3),
        player.yawRad.toFixed(3),
        player.posture,
        player.locomotion,
        player.wearMode,
        camOpts.yawRad.toFixed(3),
        camOpts.pitchRad.toFixed(3),
        camOpts.distanceM.toFixed(3),
        fovDeg,
        directorBodyLoop,
        directorModAnim,
      ].join('|');

      const shouldRender = styleDirty || resized || cadenceRes.advanced || stepRes.moved || dragging || renderSig !== lastRenderSig;
      if (!shouldRender) return;

      const drawStartMs = performance.now();
      lastRenderSig = renderSig;
      styleDirty = false;
      const animDt = dt > 0 ? dt : rawDt;

      syncPlayerRig();
      if (playerRig) {
        const vit = actorVitalityOf();
        playerRig.root.position.set(player.x, player.y, player.z);
        playerRig.root.rotation.y = player.yawRad;
        playerRig.setAnimationState?.({
          bodyLoop: directorBodyLoop !== 'auto' ? (directorBodyLoop as BodyAnimationId) : postureToBodyLoop(player.posture, player.locomotion),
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
            grounded: true,
          },
        });
        playerRig.update?.(animDt, animElapsed);
        playerRig.root.updateMatrixWorld(true);
      }

      const remotePeers: WorldActorState[] = [...worldMultiplayer.peers.values()]
        .filter((p) => !p.hidden && p.roomId === player.roomId)
        .map((p) => ({
          id: p.id,
          name: p.name,
          kind: 'peer',
          roomId: p.roomId,
          x: p.x,
          y: 0,
          z: p.z,
          yawRad: p.yawRad,
          posture: p.posture,
          locomotion: p.locomotion,
          wearMode: p.wearMode,
        }));

      const hostCompanions: WorldActorState[] = worldMultiplayer.connected
        ? worldMultiplayer.companions
            .filter((c) => c.roomId === player.roomId)
            .map((c) => ({
              id: c.id,
              name: c.name,
              kind: 'companion',
              roomId: c.roomId,
              x: c.x,
              y: 0,
              z: c.z,
              yawRad: c.yawRad,
              posture: c.posture,
              locomotion: 'walk',
              wearMode: 'clothed',
            }))
        : [];
      const secondary = [...worldCtrl.getNpcsInRoom(), ...hostCompanions, ...remotePeers];
      syncSecondaryActors(secondary, animDt, animElapsed);
      if (builtRoom) {
        builtRoom.updateProps(animDt, animElapsed);
        if (session.game) builtRoom.updateTimeOfDay(minuteOfDay(session.game.world.time));
      }

      const camRes = camCtrl.update({
        camera: perspCam,
        orthoCamera: orthoCam,
        aspect: cw / Math.max(1, ch),
        dtSeconds: rawDt,
        elapsedSeconds: animElapsed,
        playerRig,
        playerPos: { x: player.x, y: player.y, z: player.z },
        playerYawRad: player.yawRad,
        locomotion: player.locomotion,
        roomBounds: zone.bounds,
        allowFrontCutaway: !builtRoom?.theme.isOutdoor,
      });
      if (frontWallMesh) frontWallMesh.visible = camRes.isFirstPerson;
      if (ceilingMesh) ceilingMesh.visible = camRes.isFirstPerson;
      if (frontCurbMesh) frontCurbMesh.visible = !camRes.isFirstPerson;
      for (const frame of frontPortalFrames) frame.visible = camRes.isFirstPerson;

      const useFlat2D = mode === '2.5d' || camRes.isOrtho25D;
      applyCharacterToneMapping(renderer, studioLights.exposure, useFlat2D ? 'flat' : 'shaded');
      updateWorldAiSpriteBillboard({ useFlat2D, activeCam: camRes.activeCamera, player, elapsed: animElapsed });
      if (useFlat2D && hemiLight && keyLight && rimLight && fillLight) {
        const flatProfile = resolveStyleProfile(art.render);
        const restoreFlat = beginFlatAnimeScenePass(
          scene,
          { renderer, hemiLight, keyLight, rimLight, fillLight, floorGroup: null, shadowMesh: null },
          art.render,
          flatProfile,
          { renderStyle: 'auto', hideStageHelpers: false },
        );
        try {
          renderer.render(scene, camRes.activeCamera);
        } finally {
          restoreFlat();
        }
      } else {
        renderer.render(scene, camRes.activeCamera);
      }

      applyPixelPostPassIfNeeded({
        flat2DStyle: useFlat2D ? 'auto' : 'cel',
        overlayCanvas: overlayCanvasEl,
        baseCanvas: canvasEl,
        cw,
        ch,
        overlayPass: rs.surface.overlayPass,
      });

      if (!dragging) {
        const workMs = performance.now() - drawStartMs;
        if (workMs > 0 && workMs < 250) {
          steadyFrameMs = steadyDrawnSamples === 0 ? workMs : steadyFrameMs + 0.15 * (workMs - steadyFrameMs);
          steadyDrawnSamples++;
          if (!slowGpuMode && steadyDrawnSamples >= 20 && steadyFrameMs > 44) slowGpuMode = true;
          else if (slowGpuMode && steadyFrameMs < 28) slowGpuMode = false;
        }
      }
    };
    rafId = requestAnimationFrame(loop);
  });

  onDestroy(() => {
    cancelAnimationFrame(rafId);
    freeWorldHydratedPolish(worldHydratedPolish);
    worldHydratedPolish = [];
    clearOverlay2DSurface(overlayCanvasEl);
    if (builtRoom) {
      builtRoom.dispose();
      builtRoom = null;
      roomGroup = null;
    } else if (roomGroup) {
      roomGroup.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry?.dispose?.();
          if (Array.isArray(o.material)) o.material.forEach((m) => m?.dispose?.());
          else o.material?.dispose?.();
        }
      });
      roomGroup = null;
    }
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
    const g = session.game;
    return (g && g.world.places[g.player.location]?.name) || 'World';
  });

  const roomsInPlace = $derived.by(() => {
    session.version;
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
      peers: [...worldMultiplayer.peers.values()].filter((p) => p.roomId === activeRoomId),
    };
  });

  const peersInRoom = $derived(mp.peers);
</script>

<svelte:window onkeydown={onKeyDown} onkeyup={onKeyUp} onblur={onWindowBlur} />

<section
  class="world-stage"
  aria-label="Interactive 3D/2.5D World"
  data-testid="world-stage-3d"
  data-world-mode={mode}
  data-rig-style={activeRenderStyle.id}
  data-rig-cadence={effectiveCadence}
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
            const picked = pickWorldTarget(px, py, rect, activeCam);
            hoveredTarget = picked ? { label: picked.label, x: px, y: py } : null;
          }
        }}
        onpointerleave={() => {
          hoveredTarget = null;
        }}
        onpointerup={(e) => {
          dragging = false;
          if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
          snapIsoYaw();
        }}
        onpointercancel={() => {
          dragging = false;
          snapIsoYaw();
        }}
        onlostpointercapture={() => {
          dragging = false;
          snapIsoYaw();
        }}
        onwheel={(e) => {
          e.preventDefault();
          camCtrl.applyZoomDelta(Math.sign(e.deltaY));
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

    <div class="hud-top-bar">
      <div class="hud-top-left">
        <h1 class="stage-place-heading">
          <button type="button" class="stage-place-btn" onclick={(e) => ui.open('place', e.currentTarget)}>
            {placeName}
          </button>
        </h1>
        {#if roomsInPlace.length > 1}
          <div class="pill-group" role="group" aria-label="Rooms">
            {#each roomsInPlace as r (r.id)}
              <button
                type="button"
                class:active={activeRoomId === r.id}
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
        <div class="pill-group" role="group" aria-label="Camera perspective">
          {#each [['third-person', '3rd Person'], ['first-person', '1st Person (POV)'], ['isometric-25d', '2.5D Iso'], ['free-orbit', 'Free Orbit']] as [id, label] (id)}
            <button type="button" class:active={cameraMode === id} onclick={() => (cameraMode = id as WorldCameraMode)}>
              {label}
            </button>
          {/each}
          {#if cameraMode === 'isometric-25d'}
            <select
              class="iso-snap"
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
        <div class="pill-group" role="group" aria-label="Posture">
          {#each [['stand', 'Stand'], ['sit', 'Sit'], ['lie', 'Lie'], ['kneel', 'Kneel']] as [pId, pLabel] (pId)}
            <button
              type="button"
              class:active={activePosture === pId}
              onclick={() => {
                activePosture = pId as WorldPosture;
                worldCtrl?.setPosture(activePosture);
              }}
            >
              {pLabel}
            </button>
          {/each}
        </div>
        <div class="pill-group" role="group" aria-label="Presentation">
          <button type="button" class:active={activeWear === 'clothed'} onclick={() => changeWear('clothed')}>Clothed</button>
          <button type="button" class:active={activeWear === 'basewear'} onclick={() => changeWear('basewear')}>Loungewear</button>
          {#if adultAllowed}
            <button type="button" class:active={activeWear === 'uncensored'} onclick={() => changeWear('uncensored')}>Uncensored (18+)</button>
          {/if}
        </div>
      </div>

      <div class="hud-top-right">
        <button type="button" class="hud-btn" onclick={() => (directorOpen = !directorOpen)} data-testid="world-director-toggle">
          {directorOpen ? 'Close Director' : 'Director'}
        </button>
        <button type="button" class="hud-btn desktop-only-hud" onclick={() => ui.openMultiplayer()}>
          {mp.connected ? 'MP Connected' : 'MP'}
        </button>
      </div>
    </div>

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

    {#if nearestStation}
      <div class="interact-banner" data-testid="world-station-prompt">
        <span>Near <strong>{nearestStation.label}</strong></span>
        <button type="button" class="primary" onclick={() => nearestStation && interactWithStation(nearestStation)}>
          <span class="kbd-hint" aria-hidden="true">[E] </span>Use Station
        </button>
      </div>
    {/if}

    {#if statusNotice}
      <div class="status-toast">{statusNotice}</div>
    {/if}

    <ModHudOverlay surface="world" actorId={session.game?.player.id} age={session.game?.player.age ?? ADULT_AGE} />

    <!-- Mobile virtual joystick -->
    <div
      class="joystick"
      role="application"
      aria-label="Movement joystick"
      onpointerdown={onJoyPointerDown}
      onpointermove={onJoyPointerMove}
      onpointerup={onJoyPointerUp}
      onpointercancel={onJoyPointerUp}
    >
      <div class="joy-knob" style:transform={`translate(${joystickVec.x * 24}px, ${joystickVec.y * 24}px)`}></div>
    </div>

    {#if hairStationModal && session.game}
      {@const gHair = bodyHairOf(session.game, session.game.player.id)}
      <div
        class="consent-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Grooming &amp; Clinic Care"
        data-testid="world-hair-modal"
        tabindex="-1"
        use:cycleDialogTab
        style="max-width:440px;"
      >
        <div class="side-head">
          <strong>{hairStationModal === 'clinic-hair' ? 'Clinic Laser & Electrolysis' : 'Bathroom Grooming'}</strong>
          <button type="button" onclick={() => (hairStationModal = null)}>Close</button>
        </div>
        {#if hairStationModal === 'grooming'}
          <button
            type="button"
            onclick={() => {
              session.mutate((g) => {
                shaveHairZones(g, g.player.id);
                g.advance(15);
              });
              statusNotice = 'Shaved all body zones smoothly.';
            }}
          >
            Quick Shave All Zones
          </button>
        {/if}
        <div style="display:flex;flex-direction:column;gap:0.35rem;max-height:240px;overflow-y:auto;">
          {#each Object.entries(gHair.zones) as [zId, zState] (zId)}
            <div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;font-size:0.78rem;">
              <span>
                <strong>{hairZoneLabel(zId)}</strong>: {hairVisualStage(zState)} ({zState.lengthMm.toFixed(1)}mm)
                {#if zState.permanentReduction > 0}
                  · {Math.round(zState.permanentReduction * 100)}% perm{/if}
              </span>
              <span style="display:flex;gap:0.25rem;">
                {#if hairStationModal === 'grooming'}
                  <button
                    type="button"
                    onclick={() =>
                      session.mutate((g) => {
                        shaveHairZones(g, g.player.id, [zId]);
                        g.advance(8);
                      })}
                  >
                    Shave
                  </button>
                  <button
                    type="button"
                    onclick={() =>
                      session.mutate((g) => {
                        trimHairZones(g, g.player.id, [zId], 3);
                        g.advance(8);
                      })}
                  >
                    Trim
                  </button>
                  <button
                    type="button"
                    onclick={() =>
                      session.mutate((g) => {
                        waxHairZones(g, g.player.id, [zId], 11);
                        g.advance(20);
                      })}
                  >
                    Wax
                  </button>
                {:else}
                  <button
                    type="button"
                    onclick={() =>
                      session.mutate((g) => {
                        if (g.stat(g.player.id, 'stat.money') < LASER_COST_PER_ZONE) return;
                        g.addStats(g.player.id, { 'stat.money': -LASER_COST_PER_ZONE });
                        applyLaserHairReduction(g, g.player.id, zId);
                        g.advance(40);
                      })}
                  >
                    Laser (${LASER_COST_PER_ZONE})
                  </button>
                  <button
                    type="button"
                    onclick={() =>
                      session.mutate((g) => {
                        if (g.stat(g.player.id, 'stat.money') < ELECTROLYSIS_COST_PER_ZONE) return;
                        g.addStats(g.player.id, { 'stat.money': -ELECTROLYSIS_COST_PER_ZONE });
                        applyElectrolysisSession(g, g.player.id, zId);
                        g.advance(45);
                      })}
                  >
                    Electrolysis (${ELECTROLYSIS_COST_PER_ZONE})
                  </button>
                {/if}
              </span>
            </div>
          {/each}
        </div>
      </div>
    {/if}

    {#if mp.pendingPrompt}
      {@const promptReq = mp.pendingPrompt}
      <div
        class="consent-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Interaction Consent Prompt"
        data-testid="mp-consent-prompt"
        tabindex="-1"
        use:cycleDialogTab
      >
        <strong>{promptReq.fromName} requests: {promptReq.actionLabel}</strong>
        <div class="consent-actions">
          <button type="button" class="primary" onclick={() => worldMultiplayer.respondInteraction(promptReq.id, true)}> Accept </button>
          <button type="button" onclick={() => worldMultiplayer.respondInteraction(promptReq.id, false)}>Decline</button>
        </div>
      </div>
    {/if}
    {#if mp.connected}
      <div class="mp-peers-float side-block" data-testid="world-mp-peers">
        <div class="side-head">
          <strong>Peers in Room ({peersInRoom.length})</strong>
          <span class="mp-pill">{mp.clothedFallbackActive ? 'Clothed Fallback' : '18+ Opt-In'}</span>
        </div>
        {#each peersInRoom as peer (peer.id)}
          <div class="peer-row">
            <span>{peer.name} ({peer.wearMode})</span>
            <div class="peer-btns">
              <button type="button" onclick={() => worldMultiplayer.clothePeer(peer.id, !peer.clothedOverride)}>
                {peer.clothedOverride ? 'Uncover' : 'Clothe'}
              </button>
              <button type="button" onclick={() => worldMultiplayer.hidePeer(peer.id, !peer.hidden)}>
                {peer.hidden ? 'Show' : 'Hide'}
              </button>
              <button type="button" onclick={() => worldMultiplayer.mutePeer(peer.id, !peer.muted)}>
                {peer.muted ? 'Unmute' : 'Mute'}
              </button>
              <button type="button" onclick={() => worldMultiplayer.blockPeer(peer.id, !peer.blocked)}>
                {peer.blocked ? 'Unblock' : 'Block'}
              </button>
              <button type="button" onclick={() => worldMultiplayer.requestInteraction(peer.id, 'Wave / Chat', 'social')}> Interact </button>
            </div>
          </div>
        {/each}
        <button type="button" class="leave-btn" onclick={() => worldMultiplayer.disconnect()}>Leave World</button>
      </div>
    {/if}
  </div>
</section>

<style>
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
    top: 0.45rem;
    left: 0.45rem;
    right: 0.45rem;
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.35rem;
    pointer-events: none;
    z-index: 4;
  }
  .hud-top-left {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    pointer-events: auto;
    min-width: 0;
    max-width: calc(100% - 7.5rem);
  }
  .hud-top-right {
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 0.25rem;
    pointer-events: auto;
    flex: none;
  }
  .stage-place-heading {
    margin: 0;
    line-height: 1.1;
  }
  .stage-place-btn {
    font-family: var(--story);
    font-size: 0.95rem;
    font-weight: 700;
    color: var(--paper);
    background: rgba(15, 23, 42, 0.72);
    border: 1px solid rgba(255, 255, 255, 0.2);
    border-radius: 7px;
    padding: 0.16rem 0.48rem;
    cursor: pointer;
    text-align: left;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pill-group {
    display: flex;
    flex-wrap: wrap;
    gap: 0.24rem;
  }
  .pill-group button,
  .pill-group .iso-snap,
  .hud-btn {
    font-size: 0.7rem;
    padding: 0.2rem 0.46rem;
    border-radius: 7px;
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: rgba(15, 23, 42, 0.78);
    color: #f1f5f9;
    cursor: pointer;
    white-space: nowrap;
  }
  .pill-group button.active,
  button.primary {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
    font-weight: 600;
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
  @media (max-width: 640px) {
    .desktop-only-hud {
      display: none;
    }
    .hud-top-left {
      max-width: calc(100% - 4.7rem);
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
  .interact-banner {
    position: absolute;
    bottom: 0.75rem;
    left: 50%;
    transform: translateX(-50%);
    background: color-mix(in srgb, var(--sunken) 92%, transparent);
    color: var(--paper);
    border: 1px solid var(--sodium);
    border-radius: 10px;
    padding: 0.45rem 0.75rem;
    display: flex;
    align-items: center;
    gap: 0.65rem;
    z-index: 5;
    font-size: 0.82rem;
  }
  @media (max-width: 640px) {
    .interact-banner {
      bottom: 3.3rem;
      left: 5.75rem;
      right: 0.5rem;
      transform: none;
      justify-content: space-between;
      font-size: 0.74rem;
      padding: 0.32rem 0.55rem;
      white-space: nowrap;
    }
  }
  .interact-banner button,
  .consent-actions button {
    padding: 0.3rem 0.65rem;
    border-radius: 6px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    cursor: pointer;
  }
  .status-toast {
    position: absolute;
    bottom: 3.4rem;
    left: 50%;
    transform: translateX(-50%);
    background: color-mix(in srgb, var(--sunken) 92%, transparent);
    color: var(--paper);
    border: 1px solid var(--line);
    padding: 0.3rem 0.65rem;
    border-radius: 7px;
    font-size: 0.76rem;
    pointer-events: none;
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
  .kbd-hint {
    margin-right: 0.25rem;
  }
  @media (pointer: coarse) {
    .kbd-hint {
      display: none;
    }
  }
  .consent-modal {
    position: absolute;
    top: 4rem;
    left: 50%;
    transform: translateX(-50%);
    background: rgba(15, 23, 42, 0.96);
    color: #f8fafc;
    border: 1px solid #fbbf24;
    border-radius: 10px;
    padding: 0.65rem 0.9rem;
    z-index: 10;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .consent-actions {
    display: flex;
    gap: 0.5rem;
  }
  .mp-peers-float {
    position: absolute;
    top: 3.2rem;
    right: 0.65rem;
    width: min(260px, calc(100% - 1.3rem));
    max-height: 55%;
    overflow-y: auto;
    z-index: var(--z-float);
  }
  .side-block {
    background: color-mix(in srgb, var(--sunken) 92%, transparent);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 0.6rem;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    font-size: 0.8rem;
  }
  .side-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.4rem;
  }
  .leave-btn,
  .peer-btns button {
    padding: 0.28rem 0.52rem;
    border-radius: 6px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    background: rgba(255, 255, 255, 0.08);
    color: inherit;
    cursor: pointer;
    font-size: 0.73rem;
  }
  .peer-row {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    padding-top: 0.3rem;
    border-top: 1px solid rgba(255, 255, 255, 0.1);
  }
  .peer-btns {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }
  .mp-pill {
    font-size: 0.7rem;
    padding: 0.12rem 0.4rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--sodium) 24%, transparent);
  }
  .director-drawer {
    position: absolute;
    left: 0.75rem;
    top: 3.35rem;
    z-index: 15;
    width: min(260px, calc(100% - 1.5rem));
    background: rgba(15, 20, 32, 0.88);
    backdrop-filter: blur(8px);
    color: #f1f5f9;
    border: 1px solid rgba(255, 255, 255, 0.16);
    border-radius: 10px;
    padding: 0.65rem;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    font-size: 0.76rem;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
  }
  .director-drawer select,
  .director-drawer input[type='range'] {
    width: 100%;
    margin-top: 0.15rem;
  }
</style>
