<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import * as THREE from 'three';
  import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
  import { gradeHex, type CharacterVisualSpec, type MakeupConfig, type RigPalette, type SkeletonPose } from '@lifesim/bundled';
  import { currentArtStyle } from '../lib/art-style.svelte';
  import {
    alignRigToFurniture,
    buildProceduralAnimeRig,
    clampPitchDeg,
    clampZoom,
    detailFocusPoint,
    metresPerPixel,
    nearPlaneFor,
    pickFocusPoint,
    STUDIO_PAN_X_LIMIT,
    wheelZoomFactor,
    zoomTowardCursor,
    createInspectionController,
    createInteriorCameraController,
    createLinearDepthMaterial,
    createRebuildScheduler,
    drawOpenPose2D,
    exportAiTrainingKitZip,
    exportAiVideoSequenceZip,
    exportRigToGlbBlob,
    loadVrmOrGlbFromBuffer,
    positionCameraForRig,
    projectJointsToScreen2D,
    resolveStudioLighting,
    type AnatomyTelemetry,
    type FullAnimationInput,
    type FurnitureId,
    type InteriorCameraController,
    type InteriorCameraState,
    type OralAnimationInput,
    type Rig3DInspectionController,
    type Rig3DInspectionSettings,
    type RenderPassMode,
    type Rig3DInspectionPass,
    createCurvatureMaterial,
    createIsophoteMaterial,
    type Rig3DCameraPreset,
    type Rig3DAnatomyFrameStats,
    type Rig3DDetailState,
    type MeshQualityReport,
    type Rig3DInstance,
    type Rig3DBuildOptions,
    type AnatomyDetailPreset,
    getActiveAnatomyDetail,
    type RigDebugOverlayOptions,
    type RigPlaybackOptions,
  } from '../lib/rig3d';
  import PoseRigCanvas from './PoseRigCanvas.svelte';

  let {
    palette,
    pose,
    cameraMode = 'full',
    inspectionPortId = 'mouth',
    inspection = undefined,
    interiorCamera = undefined,
    playerLabel = 'Character',
    visualSpec = {},
    compact = false,
    oralState = undefined,
    animationState = undefined,
    makeupConfig = undefined,
    playback = undefined,
    debugOverlay = undefined,
    furnitureId = undefined,
    expressionOverride = undefined,
    onTelemetry = undefined,
    onFrameStep = undefined,
    onAnatomyStats = undefined,
    initialYawDeg = -28,
    initialPitchDeg = 4,
    initialZoom = 1,
  }: {
    palette: RigPalette;
    pose: SkeletonPose;
    cameraMode?: Rig3DCameraPreset;
    inspectionPortId?: string;
    inspection?: Rig3DInspectionSettings;
    interiorCamera?: InteriorCameraState;
    playerLabel?: string;
    visualSpec?: Partial<CharacterVisualSpec>;
    compact?: boolean;
    oralState?: OralAnimationInput;
    animationState?: Partial<FullAnimationInput>;
    makeupConfig?: MakeupConfig;
    playback?: RigPlaybackOptions;
    debugOverlay?: RigDebugOverlayOptions;
    furnitureId?: FurnitureId;
    expressionOverride?: string;
    onTelemetry?: (t: AnatomyTelemetry) => void;
    onFrameStep?: (dtSeconds: number, rig: Rig3DInstance) => void;
    /** Anatomy cost readout (T-2531), about twice a second: rig stats with the renderer's draw calls filled in. */
    /** `quality` is the torso skin's mesh quality, re-measured only after the skin is rebuilt (T-2546). */
    onAnatomyStats?: (stats: Rig3DAnatomyFrameStats, detail: Rig3DDetailState | null, quality: MeshQualityReport | null) => void;
    initialYawDeg?: number;
    initialPitchDeg?: number;
    initialZoom?: number;
  } = $props();

  const art = $derived(currentArtStyle());

  let canvasEl = $state<HTMLCanvasElement | null>(null);
  let openPoseCanvasEl = $state<HTMLCanvasElement | null>(null);
  let fileInputEl = $state<HTMLInputElement | null>(null);

  let rendererKind = $state<'3d' | '2d'>('3d');
  let webglFailed = $state(false);
  let passMode = $state<RenderPassMode | Rig3DInspectionPass>('color');
  let inspectMat: Record<Rig3DInspectionPass, THREE.Material> | null = null;
  let yawDeg = $state(untrack(() => initialYawDeg));
  let pitchDeg = $state(untrack(() => initialPitchDeg));
  let zoom = $state(untrack(() => initialZoom));
  let autoSpin = $state(false);
  let importedName = $state<string | null>(null);
  let importedBuffer = $state<ArrayBuffer | null>(null);
  let exportBusy = $state<string | null>(null);
  let exportStatus = $state<string | null>(null);
  let mobileToolsOpen = $state(false);

  const activePointers = new Map<number, { x: number; y: number }>();
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let pinchStartDist = 0;
  let pinchStartZoom = 1;
  let pointerDownX = 0;
  let pointerDownY = 0;
  let lastTapMs = 0;
  let lastMidY = 0;
  let mousePanning = false;
  let lastPointerType = $state('mouse');
  let panY = $state(0);
  let panX = $state(0);
  /** Orbit centre picked by double-click (world space); null = the framing preset's own target. */
  let focusPoint = $state<THREE.Vector3 | null>(null);
  /** Camera distance to its target on the last frame, for pan/zoom scaling and the near plane. */
  let lastCamDist = 1;
  let viewportEl = $state<HTMLDivElement | null>(null);
  const coarsePointer = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

  // Non-reactive Three.js runtime state
  let renderer: THREE.WebGLRenderer | null = null;
  let envRT: THREE.WebGLRenderTarget | null = null;
  let hemiLight: THREE.HemisphereLight | null = null;
  let keyLight: THREE.DirectionalLight | null = null;
  let rimLight: THREE.DirectionalLight | null = null;
  let fillLight: THREE.DirectionalLight | null = null;

  function applyStudioLighting(render: typeof art.render) {
    if (!renderer || !scene) return;
    const preset = resolveStudioLighting(render);
    renderer.toneMappingExposure = preset.exposure;
    if (hemiLight) {
      hemiLight.color.set(preset.hemiSky);
      hemiLight.groundColor.set(preset.hemiGround);
      hemiLight.intensity = preset.hemiIntensity;
    }
    if (keyLight) {
      keyLight.color.set(preset.keyColor);
      keyLight.intensity = preset.keyIntensity;
      keyLight.position.set(...preset.keyPos);
    }
    if (rimLight) {
      rimLight.color.set(preset.rimColor);
      rimLight.intensity = preset.rimIntensity;
      rimLight.position.set(...preset.rimPos);
    }
    if (fillLight) {
      fillLight.color.set(preset.fillColor);
      fillLight.intensity = preset.fillIntensity;
      fillLight.position.set(...preset.fillPos);
    }
  }
  let scene: THREE.Scene | null = null;
  let camera: THREE.PerspectiveCamera | null = null;
  let rig: Rig3DInstance | null = null;
  let inspectionController: Rig3DInspectionController | null = null;
  let interiorController: InteriorCameraController | null = null;
  let inspectionSignature = '';
  let floorGroup: THREE.Group | null = null;
  let rafId = 0;
  let startMs = 0;
  let prevMs = 0;
  let lastTelemetryMs = 0;
  let lastDetailFocusMs = 0;
  let lastAnatomyStatsMs = 0;
  let qualityRig: unknown = null;
  let qualityRebuilds = -1;
  let qualityContacts = false;
  let lastQuality: MeshQualityReport | null = null;
  let disposed = false;

  const is2DActive = $derived(rendererKind === '2d' || webglFailed);

  function triggerDownload(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function buildFloorStage(accentHex: string): THREE.Group {
    const g = new THREE.Group();
    g.userData.isStageHelper = true;
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(0.55, 40),
      new THREE.MeshBasicMaterial({ color: '#090b12', transparent: true, opacity: 0.55 }),
    );
    disc.rotation.x = -Math.PI * 0.5;
    disc.position.y = 0.002;
    disc.userData.isStageHelper = true;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.51, 0.535, 48),
      new THREE.MeshBasicMaterial({ color: accentHex, side: THREE.DoubleSide, transparent: true, opacity: 0.42 }),
    );
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.y = 0.004;
    ring.userData.isStageHelper = true;
    g.add(disc, ring);
    return g;
  }

  // Rebuild scheduling (T-2554, rebuild-scheduler.ts): one build per frame with the latest values, a draft without region
  // refinement while changes keep coming, raised in place once they stop; attachment-owned anatomy changes live. The old
  // rig stays on screen until the new one is ready, so its shader programs are reused.
  const SETTLE_MS = 250;
  // The device's own preset without region refinement: attachments size their parts as they will finally be, and the
  // settle only re-plans the skin.
  const draftPreset = (): AnatomyDetailPreset => ({ ...getActiveAnatomyDetail(), regionSubdivision: 0, adaptiveNearCamera: false });
  /** Replaced rigs, disposed after the next rendered frame. */
  const retiredRigs: Rig3DInstance[] = [];
  const disposeRetiredRigs = () => {
    for (const r of retiredRigs.splice(0)) r.dispose();
  };
  /**
   * Palette of the rig on screen, to tell what changed: without customAnatomy (that one may change live) and without the
   * 2D body layers derived from it, which the 3D rig never reads.
   */
  let builtSignature = '';
  let builtCustomSignature = '';
  let builtArtId = '';
  let builtImport: ArrayBuffer | null = null;

  const paletteSignature = (pal: RigPalette) => JSON.stringify({ ...pal, customAnatomy: undefined, customBodyLayers: undefined });
  const sameRigInputs = () => !!rig && art.id === builtArtId && importedBuffer === builtImport && paletteSignature(palette) === builtSignature;

  /** Palette of the rig on screen without the fields previewPalette() can show live. */
  let builtPreviewSignature = '';
  /** The rig shows a live preview (chest size) that differs from its build: the settle builds it for real. */
  let previewed = false;
  const previewSignature = (pal: RigPalette) =>
    JSON.stringify({ ...pal, customAnatomy: undefined, customBodyLayers: undefined, chestScale: undefined });

  const enterLiveDraft = () => {
    // Draft mode at the current preset: nothing to re-plan now; attachments put off their region changes until the
    // settle ends the draft, and the skin is re-planned once.
    if (rig?.getDetailState && !rig.getDetailState().override) rig.setDetailPreset?.(getActiveAnatomyDetail());
  };

  const scheduler = createRebuildScheduler({
    settleMs: SETTLE_MS,
    unchanged: () => !previewed && sameRigInputs() && JSON.stringify(palette.customAnatomy ?? {}) === builtCustomSignature,
    applyLive: () => {
      if (!rig || art.id !== builtArtId || importedBuffer !== builtImport) return false;
      if (!previewed && paletteSignature(palette) === builtSignature) {
        if (!rig.setCustomAnatomy?.(palette.customAnatomy)) return false;
        builtCustomSignature = JSON.stringify(palette.customAnatomy ?? {});
        enterLiveDraft();
        return true;
      }
      // Body proportions the rig can preview (chest size): deform it live and build once the slider is let go.
      if (previewSignature(palette) !== builtPreviewSignature || !rig.previewPalette?.(palette)) return false;
      builtCustomSignature = JSON.stringify(palette.customAnatomy ?? {});
      previewed = true;
      enterLiveDraft();
      return true;
    },
    build: (draft) => rebuildRig(draft && !importedBuffer),
    settle: () => {
      if (previewed) {
        if (paletteSignature(palette) !== builtSignature) return true;
        previewed = false;
      }
      if (rig?.getDetailState?.()?.override) rig.setDetailPreset?.(null);
    },
  });

  function requestRebuild() {
    if (!disposed) scheduler.request();
  }

  async function rebuildRig(draft = false) {
    if (!scene || !camera || is2DActive || disposed) return;
    const currentArt = art;
    applyStudioLighting(currentArt.render);
    const pal = palette;
    const p = pose;
    const oldRig = rig;
    const oldDetail = oldRig?.getDetailState?.();
    const options: Rig3DBuildOptions = {
      ...(oldDetail && typeof oldDetail.viewDistanceM === 'number'
        ? { distanceLod: { viewDistanceM: oldDetail.viewDistanceM, far: oldDetail.far } }
        : {}),
      ...(draft ? { detailPreset: draftPreset() } : {}),
    };

    let nextRig: Rig3DInstance;
    const buffer = importedBuffer;
    if (buffer) {
      try {
        nextRig = await loadVrmOrGlbFromBuffer(buffer.slice(0));
      } catch {
        importedBuffer = null;
        importedName = null;
        nextRig = buildProceduralAnimeRig(pal, currentArt.render, options);
      }
    } else {
      nextRig = buildProceduralAnimeRig(pal, currentArt.render, options);
    }

    if (disposed || !scene) {
      nextRig.dispose();
      return;
    }

    // Swap: the old rig was drawn until now; dispose it only after the new one is in the scene.
    interiorController?.dispose();
    interiorController = null;
    inspectionController?.dispose();
    inspectionController = null;
    inspectionSignature = '';
    rig = nextRig;
    builtSignature = paletteSignature(pal);
    builtPreviewSignature = previewSignature(pal);
    previewed = false;
    builtCustomSignature = JSON.stringify(pal.customAnatomy ?? {});
    builtArtId = currentArt.id;
    builtImport = importedBuffer;
    scene.add(nextRig.root);
    if (oldRig) {
      scene.remove(oldRig.root);
      // Disposed after the new rig's first frame: its materials then already hold the shared shader programs, which
      // would otherwise be released here and compiled again. It also keeps the dispose out of this build's frame.
      retiredRigs.push(oldRig);
    }
    inspectionController = createInspectionController(nextRig.root);
    interiorController = createInteriorCameraController({
      camera,
      scene,
      getPort: (id) => nextRig.getInspectionPort?.(id),
    });
    nextRig.applyPose(p);
    if (expressionOverride) nextRig.setExpression?.(expressionOverride);
    if (oralState) nextRig.setOralState?.(oralState);
    if (animationState) nextRig.setAnimationState?.(animationState);
    if (makeupConfig) nextRig.setMakeup?.(makeupConfig);
    if (playback) nextRig.setPlayback?.(playback);
    if (debugOverlay) nextRig.setDebugOverlay?.(debugOverlay);
    if (furnitureId) alignRigToFurniture(nextRig, furnitureId);

    // The floor never changes: built once and kept across rebuilds.
    if (!floorGroup) {
      floorGroup = buildFloorStage('#f5b942');
      scene.add(floorGroup);
    }
    // An imported model loads asynchronously: if the palette moved on meanwhile, build again with the latest.
    if (paletteSignature(palette) !== builtSignature || art.id !== builtArtId) requestRebuild();
  }

  function disposeFloor() {
    if (!floorGroup) return;
    scene?.remove(floorGroup);
    floorGroup.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
        else o.material.dispose();
      }
    });
    floorGroup = null;
  }

  function renderFrame(nowMs: number) {
    if (disposed) return;
    rafId = requestAnimationFrame(renderFrame);
    if (!renderer || !scene || !camera || !rig || is2DActive) {
      disposeRetiredRigs();
      return;
    }

    const dt = prevMs ? Math.min(0.05, (nowMs - prevMs) / 1000) : 1 / 60;
    prevMs = nowMs;
    const elapsed = (nowMs - startMs) / 1000;

    if (autoSpin && !dragging) {
      yawDeg = (yawDeg + dt * 36) % 360;
    }

    onFrameStep?.(dt, rig);
    rig.update(dt, elapsed);
    if (onTelemetry && nowMs - lastTelemetryMs > 150) {
      lastTelemetryMs = nowMs;
      const t = rig.getAnatomyTelemetry?.();
      if (t) onTelemetry(t);
    }
    const nextInspection: Rig3DInspectionSettings = {
      cutaway: inspection?.cutaway ?? false,
      cutawayAngleDeg: inspection?.cutawayAngleDeg ?? 0,
      cutawayConstant: inspection?.cutawayConstant ?? 0,
      xray: inspection?.xray ?? false,
      xrayOpacity: inspection?.xrayOpacity ?? 0.16,
      measurementOverlay: inspection?.measurementOverlay ?? false,
    };
    const nextInspectionSignature = JSON.stringify(nextInspection);
    if (nextInspectionSignature !== inspectionSignature) {
      inspectionSignature = nextInspectionSignature;
      inspectionController?.setSettings(nextInspection);
    }
    inspectionController?.update(rig.getInspectionPort?.(inspectionPortId));
    const wantsInterior = cameraMode === 'interior' && !!interiorCamera?.portId;
    if (wantsInterior && interiorCamera) interiorController?.enter(interiorCamera);
    else interiorController?.exit();
    const interiorActive = wantsInterior && (interiorController?.update(dt) ?? false);

    const yawRad = (yawDeg * Math.PI) / 180;
    const pitchRad = (pitchDeg * Math.PI) / 180;

    const rect = canvasEl?.getBoundingClientRect();
    const cw = Math.max(240, Math.round(rect?.width ?? 360));
    const ch = Math.max(220, Math.round(rect?.height ?? 340));
    const pixelRatio = Math.min(2, window.devicePixelRatio || 1);
    const portMacro = cameraMode === 'port-front' || cameraMode === 'port-oblique' || cameraMode === 'port-macro';
    const desiredNear = interiorActive ? camera.near : portMacro ? 0.001 : nearPlaneFor(lastCamDist);
    if (
      canvasEl &&
      (renderer.getPixelRatio() !== pixelRatio ||
        canvasEl.width !== Math.floor(cw * pixelRatio) ||
        canvasEl.height !== Math.floor(ch * pixelRatio) ||
        Math.abs(camera.near - desiredNear) > desiredNear * 0.15)
    ) {
      if (renderer.getPixelRatio() !== pixelRatio) renderer.setPixelRatio(pixelRatio);
      renderer.setSize(cw, ch, false);
      camera.aspect = cw / ch;
      camera.near = desiredNear;
      camera.updateProjectionMatrix();
    }

    if (!interiorActive) {
      const target = positionCameraForRig(camera, rig, cameraMode, yawRad, pitchRad, zoom, panY, inspectionPortId, { panX, focus: focusPoint });
      lastCamDist = Math.max(0.01, camera.position.distanceTo(target));
      // Focus boost (T-2531): the double-click focus, or the orbit target when zoomed in close. The rig keeps
      // hysteresis and throttles rebuilds; checking five times a second is plenty.
      if (nowMs - lastDetailFocusMs > 200) {
        lastDetailFocusMs = nowMs;
        rig.setDetailFocus?.(detailFocusPoint(focusPoint, target, lastCamDist), 20);
      }
    }
    rig.updateVisibility?.(camera);

    if (passMode === 'openpose') {
      if (openPoseCanvasEl) {
        if (openPoseCanvasEl.width !== cw || openPoseCanvasEl.height !== ch) {
          openPoseCanvasEl.width = cw;
          openPoseCanvasEl.height = ch;
        }
        const ctx = openPoseCanvasEl.getContext('2d');
        if (ctx) {
          const joints = projectJointsToScreen2D(rig.getJointWorldPositions(), camera, cw, ch);
          drawOpenPose2D(ctx, joints, cw, ch, true);
        }
      }
      disposeRetiredRigs();
      return;
    }

    const prevBg = scene.background;
    const prevOverride = scene.overrideMaterial;
    const hidden: { obj: THREE.Object3D; vis: boolean }[] = [];
    const savedMats: { mesh: THREE.Mesh; mat: THREE.Material | THREE.Material[] }[] = [];
    const outlineSaves: { mat: THREE.ShaderMaterial; col: THREE.Color }[] = [];
    let tempMat: THREE.Material | null = null;

    if (passMode === 'depth' || passMode === 'normal' || passMode === 'lineart' || passMode === 'zebra' || passMode === 'curvature') {
      scene.traverse((obj) => {
        if (obj.userData.isStageHelper) {
          hidden.push({ obj, vis: obj.visible });
          obj.visible = false;
        } else if (obj.userData.isOutline) {
          if (passMode === 'depth' || passMode === 'normal' || passMode === 'zebra' || passMode === 'curvature') {
            hidden.push({ obj, vis: obj.visible });
            obj.visible = false;
          } else if (
            passMode === 'lineart' &&
            obj instanceof THREE.Mesh &&
            obj.material instanceof THREE.ShaderMaterial &&
            obj.material.uniforms.uOutlineColor
          ) {
            outlineSaves.push({ mat: obj.material, col: (obj.material.uniforms.uOutlineColor.value as THREE.Color).clone() });
            (obj.material.uniforms.uOutlineColor.value as THREE.Color).set('#111111');
          }
        }
      });

      if (passMode === 'depth') {
        const m = rig.getBoundingMetrics();
        const camDist = camera.position.distanceTo(new THREE.Vector3(0, m.centerY, 0));
        tempMat = createLinearDepthMaterial(Math.max(0.1, camDist - 0.55), camDist + 0.55);
        scene.background = new THREE.Color('#000000');
        scene.overrideMaterial = tempMat;
      } else if (passMode === 'normal') {
        tempMat = new THREE.MeshNormalMaterial();
        scene.background = new THREE.Color('#8080ff');
        scene.overrideMaterial = tempMat;
      } else if (passMode === 'zebra' || passMode === 'curvature') {
        // Surface inspection (T-2547): kept between frames, the shader compiles once.
        inspectMat ??= { zebra: createIsophoteMaterial(), curvature: createCurvatureMaterial() };
        scene.background = new THREE.Color(passMode === 'zebra' ? '#3a3f52' : '#2a2e3d');
        scene.overrideMaterial = inspectMat[passMode];
      } else if (passMode === 'lineart') {
        tempMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
        scene.background = new THREE.Color('#ffffff');
        scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh && !obj.userData.isOutline && !obj.userData.isStageHelper) {
            savedMats.push({ mesh: obj, mat: obj.material });
            obj.material = tempMat!;
          }
        });
      }
    } else {
      scene.background = new THREE.Color(resolveStudioLighting(art.render).backdrop);
    }

    renderer.render(scene, camera);
    if (retiredRigs.length) setTimeout(disposeRetiredRigs, 0);
    if (onAnatomyStats && rig.getAnatomyFrameStats && nowMs - lastAnatomyStatsMs > 500) {
      lastAnatomyStatsMs = nowMs;
      const detail = rig.getDetailState?.() ?? null;
      // A whole-skin scan costs a few milliseconds: only after a rebuild or a new rig, and while skin contacts shape the
      // skin (or just stopped), so folds under a contact show in the readout (T-2549).
      const contactsOn = (rig.getSkinContacts?.() ?? []).length > 0;
      const stats = { ...rig.getAnatomyFrameStats(), drawCalls: renderer.info.render.calls };
      if (rig !== qualityRig || (detail?.rebuilds ?? 0) !== qualityRebuilds || contactsOn || qualityContacts) {
        qualityContacts = contactsOn;
        qualityRig = rig;
        qualityRebuilds = detail?.rebuilds ?? 0;
        // Scanned in a task after this frame, so the frame that first shows a rebuilt skin is not held back by it
        // (T-2554); the readout updates as soon as the scan is done.
        const scanned = rig;
        const onStats = onAnatomyStats;
        setTimeout(() => {
          if (rig !== scanned) return;
          lastQuality = scanned.inspectMeshQuality?.() ?? null;
          onStats(stats, detail, lastQuality);
        }, 0);
      } else onAnatomyStats(stats, detail, lastQuality);
    }

    if (tempMat) tempMat.dispose();
    scene.overrideMaterial = prevOverride;
    scene.background = prevBg;
    for (const s of savedMats) s.mesh.material = s.mat;
    for (const h of hidden) h.obj.visible = h.vis;
    for (const o of outlineSaves) (o.mat.uniforms.uOutlineColor!.value as THREE.Color).copy(o.col);
  }

  function initWebGL() {
    if (!canvasEl || renderer) return;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvasEl,
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.localClippingEnabled = true;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.78;
      scene = new THREE.Scene();
      scene.background = new THREE.Color('#121521');
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      roomEnv.dispose();
      pmrem.dispose();
      camera = new THREE.PerspectiveCamera(34, 1, 0.05, 30);

      hemiLight = new THREE.HemisphereLight('#dce6ff', '#4f3a30', 0.4);
      keyLight = new THREE.DirectionalLight('#fff0de', 1.25);
      rimLight = new THREE.DirectionalLight('#b4d0ff', 0.56);
      fillLight = new THREE.DirectionalLight('#ffecda', 0.18);
      scene.add(hemiLight, keyLight, rimLight, fillLight);
      applyStudioLighting(art.render);

      startMs = performance.now();
      prevMs = startMs;
      requestRebuild();
      rafId = requestAnimationFrame(renderFrame);
    } catch {
      webglFailed = true;
    }
  }

  // A slider's change event means the user let go: raise the draft now instead of after the quiet time (T-2554).
  const onSliderRelease = (event: Event) => {
    const t = event.target;
    if (t instanceof HTMLInputElement && t.type === 'range') scheduler.settleNow();
  };

  onMount(() => {
    initWebGL();
    window.addEventListener('change', onSliderRelease, true);
  });

  onDestroy(() => {
    if (inspectMat) for (const m of Object.values(inspectMat)) m.dispose();
    inspectMat = null;
    disposed = true;
    cancelAnimationFrame(rafId);
    window.removeEventListener('change', onSliderRelease, true);
    scheduler.dispose();
    disposeRetiredRigs();
    disposeFloor();
    interiorController?.dispose();
    interiorController = null;
    inspectionController?.dispose();
    inspectionController = null;
    if (rig) {
      rig.dispose();
      rig = null;
    }
    envRT?.dispose();
    envRT = null;
    renderer?.dispose();
    renderer = null;
    scene = null;
    camera = null;
  });

  // Rebuild geometry/textures smoothly whenever palette, style, or imported VRM changes
  $effect(() => {
    palette;
    art.id;
    importedBuffer;
    rendererKind;
    if (!is2DActive) {
      untrack(() => {
        requestRebuild();
      });
    }
  });

  // Update skeleton pose without rebuilding meshes
  $effect(() => {
    const p = pose;
    if (rig && !is2DActive) {
      rig.applyPose(p);
    }
  });

  // Forward live oral/throat/tongue, animation, makeup, playback, and debug controls without rebuilding meshes
  $effect(() => {
    const o = oralState;
    if (rig && o && !is2DActive) {
      rig.setOralState?.(o);
    }
  });
  $effect(() => {
    const a = animationState;
    if (rig && a && !is2DActive) {
      rig.setAnimationState?.(a);
    }
  });
  $effect(() => {
    const mk = makeupConfig;
    if (rig && mk && !is2DActive) {
      rig.setMakeup?.(mk);
    }
  });
  $effect(() => {
    const pb = playback;
    if (rig && pb && !is2DActive) {
      rig.setPlayback?.(pb);
    }
  });
  $effect(() => {
    const dbg = debugOverlay;
    if (rig && dbg && !is2DActive) {
      rig.setDebugOverlay?.(dbg);
    }
  });
  $effect(() => {
    const f = furnitureId;
    if (rig && f && !is2DActive) {
      alignRigToFurniture(rig, f);
    }
  });
  $effect(() => {
    const ex = expressionOverride;
    if (rig && ex && !is2DActive) {
      rig.setExpression?.(ex);
    }
  });

  function resetOrbit() {
    autoSpin = false;
    yawDeg = initialYawDeg;
    pitchDeg = initialPitchDeg;
    zoom = initialZoom;
    panY = 0;
    panX = 0;
    focusPoint = null;
  }

  // Re-centre orbit and vertical pan whenever the framing preset or initial orbit changes.
  $effect(() => {
    if (cameraMode === 'profile') {
      yawDeg = 76;
      pitchDeg = 2;
    } else if (cameraMode === 'rear') {
      yawDeg = 0;
      pitchDeg = -6;
    } else if (cameraMode === 'perineal') {
      yawDeg = 0;
      pitchDeg = -20;
    } else if (cameraMode === 'lower') {
      yawDeg = initialYawDeg;
      pitchDeg = -4;
    } else {
      yawDeg = initialYawDeg;
      pitchDeg = initialPitchDeg;
    }
    panY = 0;
    panX = 0;
    focusPoint = null;
  });

  /** Metres of camera travel per screen pixel, so a drag keeps the body under the finger. */
  function panMetresPerPixel(): number {
    const h = canvasEl?.getBoundingClientRect().height || 300;
    return metresPerPixel(lastCamDist, camera?.fov ?? 34, h);
  }

  /** Pan buttons move a fifth of the view. */
  function nudgePan(dir: 1 | -1) {
    autoSpin = false;
    panY = clampPan(panY + dir * panMetresPerPixel() * (canvasEl?.getBoundingClientRect().height || 300) * 0.2);
  }

  function nudgePanX(dir: 1 | -1) {
    autoSpin = false;
    panX = clampPanX(panX + dir * panMetresPerPixel() * (canvasEl?.getBoundingClientRect().height || 300) * 0.2);
  }

  function nudgeZoom(factor: number) {
    autoSpin = false;
    zoom = clampZoom(zoom * factor);
  }

  function clampPan(v: number): number {
    return Math.max(-1.1, Math.min(1.1, v));
  }

  function clampPanX(v: number): number {
    return Math.max(-STUDIO_PAN_X_LIMIT, Math.min(STUDIO_PAN_X_LIMIT, v));
  }

  /** Orbit around the body surface under a screen point; returns false when nothing is there. */
  function focusAt(clientX: number, clientY: number): boolean {
    if (!rig || !camera || !canvasEl) return false;
    const rect = canvasEl.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, camera);
    const hit = pickFocusPoint(raycaster, rig.root);
    if (!hit) return false;
    autoSpin = false;
    focusPoint = hit;
    panX = 0;
    panY = 0;
    zoom = clampZoom(zoom * 1.6);
    return true;
  }

  function onDoubleClick(e: MouseEvent) {
    if ((e.target as HTMLElement).closest('button')) return;
    if (!focusAt(e.clientX, e.clientY)) resetOrbit();
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.target !== e.currentTarget) return;
    let handled = true;
    const pan = panMetresPerPixel() * 30;
    const h = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    const v = e.key === 'ArrowDown' ? -1 : e.key === 'ArrowUp' ? 1 : 0;
    if (h && e.shiftKey) panX = clampPanX(panX + h * pan);
    else if (h) yawDeg = (yawDeg + h * 6 + 360) % 360;
    else if (v && e.shiftKey) panY = clampPan(panY + v * pan);
    else if (v) pitchDeg = clampPitchDeg(pitchDeg + v * 5);
    else if (e.key === '+' || e.key === '=') nudgeZoom(1.2);
    else if (e.key === '-' || e.key === '_') nudgeZoom(1 / 1.2);
    else if (e.key === '0' || e.key === 'Home') resetOrbit();
    else handled = false;
    if (handled) {
      autoSpin = false;
      e.preventDefault();
    }
  }

  function pointerDistance(): number {
    const pts = [...activePointers.values()];
    if (pts.length < 2) return 0;
    const dx = pts[0]!.x - pts[1]!.x;
    const dy = pts[0]!.y - pts[1]!.y;
    return Math.hypot(dx, dy);
  }

  function pointerMidY(): number {
    const pts = [...activePointers.values()];
    return pts.reduce((s, p) => s + p.y, 0) / Math.max(1, pts.length);
  }

  function onPointerDown(e: PointerEvent) {
    if ((e.target as HTMLElement).closest('button')) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    autoSpin = false;
    lastPointerType = e.pointerType;
    // Mouse: right/middle button or Shift+drag pans instead of spinning
    mousePanning = e.pointerType === 'mouse' && (e.button === 1 || e.button === 2 || e.shiftKey);
    if (activePointers.size >= 2) {
      dragging = false;
      pinchStartDist = Math.max(12, pointerDistance());
      pinchStartZoom = zoom;
      lastMidY = pointerMidY();
    } else {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    }
  }

  function onPointerMove(e: PointerEvent) {
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointers.size >= 2 && pinchStartDist > 0) {
      // Two fingers: pinch to zoom + drag together to pan up/down the body
      const dist = pointerDistance();
      if (dist > 0) {
        zoom = clampZoom(pinchStartZoom * (dist / pinchStartDist));
      }
      const midY = pointerMidY();
      panY = clampPan(panY + (midY - lastMidY) * panMetresPerPixel());
      lastMidY = midY;
      return;
    }
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    if (mousePanning) {
      const mpp = panMetresPerPixel();
      panY = clampPan(panY + dy * mpp);
      panX = clampPanX(panX - dx * mpp);
      return;
    }
    yawDeg = (yawDeg + dx * 0.65 + 360) % 360;
    // On touch, vertical swipes belong to page scrolling (touch-action: pan-y), so only mouse tilts.
    if (e.pointerType !== 'touch') {
      pitchDeg = clampPitchDeg(pitchDeg + dy * 0.35);
    }
  }

  // Two-finger gestures must not scroll or zoom the page underneath the viewer.
  function onTouchMove(e: TouchEvent) {
    if (e.touches.length >= 2 && e.cancelable) e.preventDefault();
  }

  $effect(() => {
    const el = viewportEl;
    if (!el) return;
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => el.removeEventListener('touchmove', onTouchMove);
  });

  function onPointerUp(e: PointerEvent) {
    const wasTap = dragging && activePointers.size === 1 && Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY) < 10;
    activePointers.delete(e.pointerId);
    if (activePointers.size === 0) mousePanning = false;
    if (activePointers.size < 2) {
      pinchStartDist = 0;
    }
    if (activePointers.size === 1) {
      const remaining = [...activePointers.values()][0]!;
      dragging = true;
      lastX = remaining.x;
      lastY = remaining.y;
    } else {
      dragging = false;
    }
    if (wasTap) {
      const now = performance.now();
      if (now - lastTapMs < 300) {
        // Mouse double-clicks are handled by ondblclick; a touch double-tap focuses (or resets on empty space).
        if (e.pointerType !== 'mouse' && !focusAt(e.clientX, e.clientY)) resetOrbit();
        lastTapMs = 0;
      } else {
        lastTapMs = now;
      }
    }
  }

  function onWheel(e: WheelEvent) {
    e.preventDefault();
    autoSpin = false;
    const rect = canvasEl?.getBoundingClientRect();
    if (!rect || !camera) {
      zoom = clampZoom(zoom * wheelZoomFactor(e.deltaY, e.deltaMode));
      return;
    }
    // Zoom toward the point under the cursor.
    const next = zoomTowardCursor({
      zoom,
      factor: wheelZoomFactor(e.deltaY, e.deltaMode),
      dist: lastCamDist,
      fovDeg: camera.fov,
      aspect: rect.width / Math.max(1, rect.height),
      ndcX: ((e.clientX - rect.left) / rect.width) * 2 - 1,
      ndcY: -((e.clientY - rect.top) / rect.height) * 2 + 1,
    });
    zoom = next.zoom;
    panX = clampPanX(panX + next.dPanX);
    panY = clampPan(panY + next.dPanY);
  }

  async function handleImportVrm(e: Event) {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      importedBuffer = await file.arrayBuffer();
      importedName = file.name;
      exportStatus = `Loaded ${file.name}`;
    } catch {
      exportStatus = 'Could not read VRM/GLB file';
    }
  }

  async function doExportGlb() {
    if (!rig || exportBusy) return;
    exportBusy = 'glb';
    try {
      // The portable mesh can be viewed from any angle after export.
      rig.updateVisibility?.();
      const blob = await exportRigToGlbBlob(rig.root);
      const slug = (playerLabel || 'character').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      triggerDownload(blob, `${slug}-lifesim.glb`);
      exportStatus = 'Exported .glb mesh';
    } finally {
      if (camera) rig?.updateVisibility?.(camera);
      exportBusy = null;
    }
  }

  async function doExportAiKit() {
    if (!renderer || !scene || !camera || !rig || exportBusy) return;
    exportBusy = 'kit';
    try {
      const blob = await exportAiTrainingKitZip({
        renderer,
        scene,
        camera,
        rig,
        name: playerLabel,
        spec: visualSpec,
        pal: palette,
      });
      const slug = (playerLabel || 'character').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      triggerDownload(blob, `${slug}-ai-training-kit.zip`);
      exportStatus = 'Downloaded 8-angle + multi-pass LoRA kit ZIP';
    } finally {
      exportBusy = null;
    }
  }

  async function doExportVideoSeq() {
    if (!renderer || !scene || !camera || !rig || exportBusy) return;
    exportBusy = 'seq';
    try {
      const blob = await exportAiVideoSequenceZip({
        renderer,
        scene,
        camera,
        rig,
        name: playerLabel,
        frames: 24,
      });
      const slug = (playerLabel || 'character').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      triggerDownload(blob, `${slug}-ai-video-sequence.zip`);
      exportStatus = 'Downloaded 24-frame Color/Depth/OpenPose ZIP';
    } finally {
      exportBusy = null;
    }
  }
</script>

{#if is2DActive}
  <div class="rig3d-fallback-wrap">
    <PoseRigCanvas
      {palette}
      {pose}
      prop="none"
      studioMode={true}
      cameraMode={cameraMode === 'face' || cameraMode === 'mouth' || cameraMode === 'profile'
        ? 'bust'
        : cameraMode === 'hands'
          ? 'upper'
          : cameraMode === 'perineal' || cameraMode === 'rear'
            ? 'lower'
            : cameraMode === 'interior' || cameraMode === 'port-front' || cameraMode === 'port-oblique' || cameraMode === 'port-macro'
              ? 'full'
              : cameraMode}
      accent="var(--warn)"
      theater={true}
      {playerLabel}
    />
    {#if !webglFailed}
      <div class="rig3d-bar">
        <button type="button" class="mini-pill on" onclick={() => (rendererKind = '3d')}>Switch to Interactive 3D</button>
      </div>
    {/if}
  </div>
{:else}
  <div
    class="rig3d-stage"
    class:compact
    data-rig-actor="player"
    data-rig-hair={`${palette.hairStyle ?? 'short'}:${palette.hair}`}
    data-rig-top={`${palette.topStyle ?? 'tee'}:${palette.top}`}
    data-rig-bottom={`${palette.bottomStyle ?? 'jeans'}:${palette.bottom}`}
    data-rig-chest={palette.chestStyle ?? 'flat'}
    data-rig-style={art.id}
    data-rig-renderer={importedName ? '3d-vrm' : '3d-procedural'}
    data-rig-pass={passMode}
  >
    <!-- A custom 3D widget: focusable for its keyboard camera controls (arrows orbit, Shift+arrows pan, +/− zoom). -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div
      bind:this={viewportEl}
      class="rig3d-viewport"
      role="application"
      aria-label="Interactive 360 degree 3D character viewer — drag to rotate, arrow keys to orbit, Shift+arrows to pan, plus and minus to zoom, 0 to reset"
      tabindex="0"
      onkeydown={onKeyDown}
      onpointerdown={onPointerDown}
      onpointermove={onPointerMove}
      onpointerup={onPointerUp}
      onpointercancel={onPointerUp}
      ondblclick={onDoubleClick}
      oncontextmenu={(e) => e.preventDefault()}
      onwheel={onWheel}
    >
      <canvas bind:this={canvasEl} class="rig3d-canvas" class:hidden={passMode === 'openpose'}></canvas>
      <canvas bind:this={openPoseCanvasEl} class="rig3d-canvas" class:hidden={passMode !== 'openpose'}></canvas>
      <div class="rig3d-hud-top">
        <span class="hud-badge">{importedName ? `VRM: ${importedName}` : art.label} · {Math.round((yawDeg + 360) % 360)}°</span>
        <button type="button" class="hud-btn" onclick={() => (rendererKind = '2d')} title="Switch to 2D SVG view">2D</button>
      </div>
      {#if !compact}
        <div class="rig3d-pan" role="group" aria-label="Camera controls">
          <button type="button" class="hud-btn pan-btn" aria-label="Zoom in" title="Zoom in (+)" onclick={() => nudgeZoom(1.25)}>+</button>
          <button type="button" class="hud-btn pan-btn" aria-label="Zoom out" title="Zoom out (−)" onclick={() => nudgeZoom(1 / 1.25)}>−</button>
          <button type="button" class="hud-btn pan-btn" aria-label="Move camera up" title="Move up (Shift+↑)" onclick={() => nudgePan(1)}> ▲ </button>
          <div class="pan-row">
            <button type="button" class="hud-btn pan-btn" aria-label="Move camera left" title="Move left (Shift+←)" onclick={() => nudgePanX(-1)}>
              ◀
            </button>
            <button type="button" class="hud-btn pan-btn" aria-label="Move camera right" title="Move right (Shift+→)" onclick={() => nudgePanX(1)}>
              ▶
            </button>
          </div>
          <button type="button" class="hud-btn pan-btn" aria-label="Move camera down" title="Move down (Shift+↓)" onclick={() => nudgePan(-1)}>
            ▼
          </button>
          <button type="button" class="hud-btn pan-btn" aria-label="Reset camera" title="Reset view (0)" onclick={resetOrbit}>⟲</button>
        </div>
        {#if focusPoint}
          <button type="button" class="hud-btn focus-chip" title="Orbit the framing preset again" onclick={() => (focusPoint = null)}>
            Focused · clear
          </button>
        {/if}
        <div class="rig3d-hud-hint">
          {coarsePointer || lastPointerType === 'touch'
            ? 'Swipe to spin · 2 fingers: pinch zoom, drag to pan · Double-tap to focus'
            : 'Drag to spin · Right/Shift-drag to pan · Scroll to zoom at cursor · Double-click to focus'}
        </div>
      {/if}
    </div>

    {#if !compact}
      <div class="rig3d-controls" class:tools-open={mobileToolsOpen}>
        <div class="rig3d-bar orbit-bar" role="group" aria-label="3D orbit angle">
          <button
            type="button"
            class="mini-pill"
            class:on={Math.abs(((yawDeg + 540) % 360) - 180) < 12 && !autoSpin}
            onclick={() => {
              autoSpin = false;
              yawDeg = 0;
              pitchDeg = 4;
            }}
          >
            Front
          </button>
          <button
            type="button"
            class="mini-pill"
            class:on={Math.abs(((yawDeg + 568) % 360) - 180) < 15 && !autoSpin}
            onclick={() => {
              autoSpin = false;
              yawDeg = -28;
              pitchDeg = 4;
            }}
          >
            3/4
          </button>
          <button
            type="button"
            class="mini-pill"
            class:on={Math.abs(yawDeg - 90) < 12 && !autoSpin}
            onclick={() => {
              autoSpin = false;
              yawDeg = 90;
              pitchDeg = 4;
            }}
          >
            Side
          </button>
          <button
            type="button"
            class="mini-pill"
            class:on={Math.abs(yawDeg - 180) < 12 && !autoSpin}
            onclick={() => {
              autoSpin = false;
              yawDeg = 180;
              pitchDeg = 4;
            }}
          >
            Back
          </button>
          <button
            type="button"
            class="mini-pill"
            class:on={pitchDeg < -55 && !autoSpin}
            title="Look up from below"
            onclick={() => {
              autoSpin = false;
              pitchDeg = -70;
            }}
          >
            Below
          </button>
          <button
            type="button"
            class="mini-pill"
            class:on={pitchDeg > 50 && !autoSpin}
            title="Look down from above"
            onclick={() => {
              autoSpin = false;
              pitchDeg = 60;
            }}
          >
            Above
          </button>
          <button type="button" class="mini-pill" class:on={autoSpin} onclick={() => (autoSpin = !autoSpin)}>Spin</button>
        </div>

        <div class="rig3d-bar pass-bar" role="group" aria-label="Multi-pass AI view">
          <button type="button" class="mini-pill" class:on={passMode === 'color'} onclick={() => (passMode = 'color')}>Anime</button>
          <button type="button" class="mini-pill" class:on={passMode === 'depth'} onclick={() => (passMode = 'depth')}>Depth</button>
          <button type="button" class="mini-pill" class:on={passMode === 'normal'} onclick={() => (passMode = 'normal')}>Normal</button>
          <button type="button" class="mini-pill" class:on={passMode === 'openpose'} onclick={() => (passMode = 'openpose')}>OpenPose</button>
          <button type="button" class="mini-pill" class:on={passMode === 'lineart'} onclick={() => (passMode = 'lineart')}>Lineart</button>
          <button
            type="button"
            class="mini-pill"
            class:on={passMode === 'zebra'}
            title="Reflection stripes: flat spots widen a stripe, dents pinch it, creases kink it"
            onclick={() => (passMode = 'zebra')}
          >
            Zebra
          </button>
          <button
            type="button"
            class="mini-pill"
            class:on={passMode === 'curvature'}
            title="Curvature: domed skin warm, dished skin blue, flat skin pale"
            onclick={() => (passMode = 'curvature')}
          >
            Curvature
          </button>
        </div>

        <div class="rig3d-bar export-bar" role="group" aria-label="Universal VRM and AI export tools">
          <input bind:this={fileInputEl} type="file" accept=".vrm,.glb" class="sr-file" onchange={handleImportVrm} />
          <button type="button" class="mini-pill mobile-secondary-tool" onclick={() => fileInputEl?.click()}>Import .VRM</button>
          {#if importedBuffer}
            <button
              type="button"
              class="mini-pill"
              onclick={() => {
                importedBuffer = null;
                importedName = null;
              }}
            >
              Built-in 3D
            </button>
          {/if}
          <button type="button" class="mini-pill" disabled={exportBusy !== null} onclick={doExportGlb}>Export .GLB</button>
          <button type="button" class="mini-pill accent mobile-secondary-tool" disabled={exportBusy !== null} onclick={doExportAiKit}>
            {exportBusy === 'kit' ? 'Packing…' : 'AI Kit ZIP'}
          </button>
          <button type="button" class="mini-pill accent mobile-secondary-tool" disabled={exportBusy !== null} onclick={doExportVideoSeq}>
            {exportBusy === 'seq' ? 'Capturing…' : 'Video Seq'}
          </button>
          <button
            type="button"
            class="mini-pill mobile-tools-btn"
            class:on={mobileToolsOpen}
            aria-expanded={mobileToolsOpen}
            onclick={() => (mobileToolsOpen = !mobileToolsOpen)}
          >
            {mobileToolsOpen ? 'Less ▴' : 'Tools ▾'}
          </button>
        </div>
        {#if exportStatus}
          <div class="rig3d-status">{exportStatus}</div>
        {/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  .rig3d-fallback-wrap {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }
  .rig3d-stage {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 0.38rem;
  }
  .rig3d-viewport {
    position: relative;
    width: 100%;
    height: 17.5rem;
    border-radius: var(--r-md, 10px);
    overflow: hidden;
    background: #121521;
    cursor: grab;
    /* Vertical one-finger swipes scroll the page; sideways swipes spin the character. */
    touch-action: pan-y;
    -webkit-user-select: none;
    user-select: none;
  }
  .rig3d-stage.compact .rig3d-viewport {
    height: 4.5rem;
  }
  .rig3d-viewport:active {
    cursor: grabbing;
  }
  .rig3d-canvas {
    width: 100%;
    height: 100%;
    display: block;
  }
  .rig3d-canvas.hidden {
    display: none;
  }
  .rig3d-hud-top {
    position: absolute;
    top: 0.4rem;
    left: 0.45rem;
    right: 0.45rem;
    display: flex;
    justify-content: space-between;
    align-items: center;
    pointer-events: none;
  }
  .hud-badge {
    background: rgba(11, 13, 20, 0.72);
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 999px;
    padding: 0.14rem 0.5rem;
    font-size: 0.68rem;
    color: #e5e7eb;
    max-width: 75%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .hud-btn {
    pointer-events: auto;
    border: 1px solid rgba(255, 255, 255, 0.18);
    background: rgba(15, 19, 30, 0.86);
    color: #f3efe6;
    border-radius: 6px;
    font: inherit;
    font-size: 0.66rem;
    font-weight: 700;
    padding: 0.15rem 0.45rem;
    cursor: pointer;
  }
  .rig3d-pan {
    position: absolute;
    right: 0.45rem;
    top: 50%;
    transform: translateY(-50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.3rem;
  }
  .pan-btn {
    width: 2.1rem;
    min-height: 2.1rem;
    padding: 0;
    font-size: 0.72rem;
    border-radius: 999px;
  }
  .pan-row {
    display: flex;
    gap: 0.3rem;
  }
  .focus-chip {
    position: absolute;
    top: 2.4rem;
    left: 0.5rem;
    font-size: 0.68rem;
    padding: 0.15rem 0.55rem;
  }
  .rig3d-stage.compact .rig3d-pan {
    display: none;
  }
  .rig3d-hud-hint {
    position: absolute;
    bottom: 0.32rem;
    left: 50%;
    transform: translateX(-50%);
    font-size: 0.64rem;
    color: rgba(226, 232, 240, 0.68);
    background: rgba(11, 13, 20, 0.52);
    padding: 0.1rem 0.45rem;
    border-radius: 999px;
    pointer-events: none;
    white-space: nowrap;
    max-width: calc(100% - 1rem);
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .rig3d-controls {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .rig3d-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 0.22rem;
  }
  .mini-pill {
    flex: 1 1 auto;
    min-height: 1.7rem;
    padding: 0.14rem 0.36rem;
    border-radius: var(--r-sm, 6px);
    border: 1px solid var(--line, #2a3144);
    background: var(--raised, #191e2b);
    color: var(--muted, #9aa4b8);
    font: inherit;
    font-size: 0.67rem;
    font-weight: 650;
    cursor: pointer;
    white-space: nowrap;
  }
  .mini-pill.on {
    border-color: var(--sodium, #f5b942);
    background: var(--sodium-dim, rgba(245, 185, 66, 0.15));
    color: var(--paper, #f3efe6);
  }
  .mini-pill.accent {
    border-color: rgba(245, 185, 66, 0.45);
    color: #fbbf24;
  }
  .mini-pill:disabled {
    opacity: 0.55;
    cursor: progress;
  }
  .rig3d-status {
    font-size: 0.66rem;
    color: var(--muted, #9aa4b8);
    text-align: center;
  }
  .sr-file,
  .mobile-tools-btn {
    display: none;
  }
  @media (max-width: 820px) {
    .rig3d-viewport {
      height: clamp(11.5rem, 29dvh, 17.5rem);
    }
    .rig3d-stage.compact .rig3d-viewport {
      height: 5rem;
    }
    .rig3d-bar {
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      gap: 0.3rem;
      padding-bottom: 1px;
    }
    .rig3d-bar::-webkit-scrollbar {
      display: none;
    }
    .mini-pill {
      flex: 1 0 auto;
      min-height: 2.15rem;
      padding: 0.22rem 0.58rem;
      font-size: 0.74rem;
    }
    .mobile-tools-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .rig3d-controls:not(.tools-open) .pass-bar,
    .rig3d-controls:not(.tools-open) .mobile-secondary-tool {
      display: none;
    }
  }
</style>
