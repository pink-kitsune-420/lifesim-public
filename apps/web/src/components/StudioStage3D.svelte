<script lang="ts">
  import { onDestroy, onMount, tick, untrack } from 'svelte';
  import * as THREE from 'three';
  import {
    isAdultHooksAllowed,
    onEditionChange,
    onOuterwearChange,
    resolveArtStyle,
    type CharacterVisualSpec,
    type MakeupConfig,
    type RigPalette,
    type SkeletonPose,
    type SkinPoint,
    figureKeyOf,
  } from '@lifesim/bundled';
  import { useStudio } from '../lib/studio/session.svelte';
  import { resolveBodyPlanDescriptor } from '../lib/rig3d/body-plan';
  import { subscribeRig3DModHooks } from '../lib/rig3d/mod-hooks';
  import { skinPoint } from '../lib/rig3d/skin-pick';
  import { measure } from '../lib/studio/profile';
  import { createGhostStage } from '../lib/rig3d/ghost-stage';
  import { createPairPreview } from '../lib/rig3d/pair-preview';
  import type { PairSession } from '../lib/studio/pair-session.svelte';
  import type { createFreeCamera } from '../lib/rig3d/free-camera';
  import { chooseArtStyle, currentArtStyle } from '../lib/art-style.svelte';
  import {
    alignRigToFurniture,
    buildProceduralAnimeRig,
    createInspectionController,
    FLAT_2D_STYLE_OPTIONS,
    isPixelShaderStyle,
    listRenderStyles,
    nearPlaneFor,
    renderStyleToArtSetting,
    resolveEffectiveFlat2DStyle,
    resolveRenderStyleFromRender,
    resolveStyleProfile,
    type AnatomyTelemetry,
    type Flat2DRenderStyle,
    type FullAnimationInput,
    type FurnitureId,
    type InteriorCameraState,
    type MeshQualityReport,
    type OralAnimationInput,
    type RenderPassMode,
    type Rig3DAnatomyFrameStats,
    type Rig3DCameraPreset,
    type Rig3DDetailState,
    type Rig3DInspectionPass,
    type Rig3DInspectionSettings,
    type Rig3DInstance,
    type RigDebugOverlayOptions,
    type RigPlaybackOptions,
  } from '../lib/rig3d';
  import {
    SpritePolishStore,
    characterPolishSignature,
    liveClipFromAnimationState,
    onSpritePolishChange,
    type AiPolish2DStatus,
    type Flat2DFramingMode,
    type HydratedPolishRecord,
    type SpriteClip,
  } from '../lib/rig2d';
  import { createMotionCadenceStepper, resolveEffectiveCadencePolicy, type CadenceOverride } from '../lib/presentation/motion-cadence';
  import { effectiveStagePixelRatio, type StudioView } from '../lib/rig3d/studio-review';
  import { angleSet, angleSetsFor, presentationOfStudioRenderer } from '../lib/presentation/modes';
  import type { CastMember } from '../lib/rig2d/illustrated-cast';
  import type StudioClothing from './StudioClothing.svelte';
  import type StudioSculpt from './StudioSculpt.svelte';
  import PortSection from './PortSection.svelte';
  import PoseRigCanvas from './PoseRigCanvas.svelte';
  import StageHud from './stage/StageHud.svelte';
  import StageFramingBar from './stage/StageFramingBar.svelte';
  import SpritePreview from './stage/SpritePreview.svelte';
  import StageViewPanel from './stage/StageViewPanel.svelte';
  import StageModeCompare from './stage/StageModeCompare.svelte';
  import { captureCompareModeSnapshots, compareModeSignature, type CompareModeId, type CompareModeSnapshot } from './stage/stage-mode-compare';
  import StageToolbar from './stage/StageToolbar.svelte';
  import StageLandmarkOverlay from './stage/StageLandmarkOverlay.svelte';
  import { freeHydratedPolish, hydratePolishRecordsForCharacter } from './stage/stage-polish-loader';
  import {
    captureCanvasReferenceDataUrl,
    exportStageAiKit,
    exportStageGlb,
    exportStageSpriteSheet2D,
    exportStageVideoSeq,
    triggerStageDownload,
  } from './stage/stage-exports';
  import { applyStudioLightingPreset, createStageRigController } from './stage/stage-rig-builder';
  import { createStageCameraInput } from './stage/stage-camera-input';
  import {
    clearOverlay2DSurface,
    createCurvatureMaterial,
    createIsophoteMaterial,
    createStageRenderCache,
    drawSingleActorStageFrame,
    FlatAnimeLineartPass,
    initStageWebGL,
    landmarkListsEqual,
    reset2DPaintCache,
    type DrawingFallbackReason,
    type ProjectedLandmark,
  } from './stage/stage-render-loop';
  import { drawPairedStageFrame, type PairedStageState } from './stage/stage-pair-frame';

  const editor = useStudio();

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
    allowSculpt = true,
    reviewMode,
    onMatchCamera,
    framings = undefined,
    onPausePreview,
    onSkinPoint = undefined,
    touchToolMode = false,
    fluidTool = 'emit',
    fluidBrushRadiusMm = 14,
    fluidTypeId = 'clear',
    onToggleTouchMode = undefined,
    onFluidToolChange = undefined,
    onFluidSurfaceInteract = undefined,
    onToggleInspection = undefined,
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
    allowSculpt?: boolean;
    reviewMode?: 'creator' | 'lab';
    onMatchCamera?: (preset: Rig3DCameraPreset) => void;
    framings?: readonly import('../lib/studio/framing').Framing[];
    onPausePreview?: () => void;
    onSkinPoint?: (point?: SkinPoint) => void;
    touchToolMode?: boolean;
    fluidTool?: 'emit' | 'lick' | 'wipe' | 'insert';
    fluidBrushRadiusMm?: number;
    fluidTypeId?: string;
    onToggleTouchMode?: (active: boolean) => void;
    onFluidToolChange?: (tool: 'emit' | 'lick' | 'wipe' | 'insert') => void;
    onFluidSurfaceInteract?: (ev: {
      point: THREE.Vector3;
      normal?: THREE.Vector3;
      tool: 'emit' | 'lick' | 'wipe' | 'insert';
      brushRadiusMm: number;
      fluidTypeId: string;
    }) => void;
    onToggleInspection?: (key: 'cutaway' | 'xray') => void;
    oralState?: OralAnimationInput;
    animationState?: Partial<FullAnimationInput>;
    makeupConfig?: MakeupConfig;
    playback?: RigPlaybackOptions;
    debugOverlay?: RigDebugOverlayOptions;
    furnitureId?: FurnitureId;
    expressionOverride?: string;
    onTelemetry?: (t: AnatomyTelemetry) => void;
    onFrameStep?: (dtSeconds: number, rig: Rig3DInstance) => void;
    onAnatomyStats?: (stats: Rig3DAnatomyFrameStats, detail: Rig3DDetailState | null, quality: MeshQualityReport | null) => void;
    initialYawDeg?: number;
    initialPitchDeg?: number;
    initialZoom?: number;
  } = $props();

  const art = $derived(currentArtStyle());
  const activeRenderStyle = $derived(resolveRenderStyleFromRender(art.render));
  const activeRenderStyleId = $derived(activeRenderStyle.id);
  const artChoices = $derived(listRenderStyles().map((s) => ({ id: s.id, label: s.label })));
  const coarsePointer = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

  let canvasEl = $state<HTMLCanvasElement | null>(null);
  let overlay2DCanvasEl = $state<HTMLCanvasElement | null>(null);
  let openPoseCanvasEl = $state<HTMLCanvasElement | null>(null);
  let viewportEl = $state<HTMLDivElement | null>(null);
  let marker = $state<HTMLDivElement>();
  let section = $state<PortSection>();
  let wardrobe = $state<StudioClothing>();
  let tool = $state<StudioSculpt>();

  let lookOpen = $state(false);
  let sectionOpen = $state(false);
  let clothing = $state(false);
  let sculpting = $state(false);
  let fabricEnabled = $state(typeof matchMedia !== 'function' || !matchMedia('(prefers-reduced-motion: reduce)').matches);
  let rendererKind = $state<'3d' | '2d' | 'drawing'>('3d');
  let flat2DStyle = $state<Flat2DRenderStyle>('auto');
  let flat2DFraming = $state<Flat2DFramingMode>('auto');
  let cadenceOverride = $state<CadenceOverride>('auto');
  let flat2DTiltUnlocked = $state(true);
  let flat2DShowVitals = $state(true);
  let flat2DShowSkeleton = $state(false);
  let tailAside = $state<boolean | undefined>();
  const showTailAside = $derived(tailAside ?? (cameraMode === 'rear' || cameraMode === 'perineal' || cameraMode.startsWith('port-')));
  let webglFailed = $state(false);
  let passMode = $state<RenderPassMode | Rig3DInspectionPass>('color');
  let yawDeg = $state(untrack(() => initialYawDeg));
  let pitchDeg = $state(untrack(() => initialPitchDeg));
  let autoSpin = $state(false);
  let importedName = $state<string | null>(null);
  let importedBuffer = $state<ArrayBuffer | null>(null);
  let exportBusy = $state<string | null>(null);
  let exportStatus = $state<string | null>(null);
  let mobileToolsOpen = $state(false);
  let viewExportOpen = $state(false);
  let viewAngleSet = $state('studio');
  let snapToViews = $state(true);
  let spritesOpen = $state(false);
  let spritesInit = $state<{ angleSet: string; clip: SpriteClip; polishOpen: boolean }>({ angleSet: 'top-down-8', clip: 'walk', polishOpen: false });
  let compareModesOpen = $state(false);
  let compareSnapshots = $state.raw<CompareModeSnapshot[]>([]);
  let compareBusy = $state(false);
  let compareTimer: ReturnType<typeof setTimeout> | null = null;
  let flight = $state.raw<ReturnType<typeof createFreeCamera>>();
  let flightSpeed = $state(0.45);
  let focusPoint = $state<THREE.Vector3 | null>(null);
  let touchNavMode = $state<'orbit' | 'pan'>('orbit');
  let lastPointerType = $state('mouse');
  let anatomyLabelMode = $state<'off' | 'hover' | 'all'>('hover');
  let hasAnatomyLandmarks = $state(false);
  let pointerHover = $state<{ x: number; y: number } | null>(null);
  let viewportW = $state(480);
  let viewportH = $state(360);
  let projectedLandmarks = $state.raw<ProjectedLandmark[]>([]);
  let lastProjCache: ProjectedLandmark[] = [];
  let drawingFallback = $state<DrawingFallbackReason>();
  let paired = $state.raw<PairedStageState | null>(null);
  let reference = $state.raw<{ image: string; mode: Rig3DCameraPreset; view: StudioView } | null>(null);
  let split = $state(50);
  let compareMessage = $state('');
  let capturing = $state(false);
  let revision = 0;

  const is2DFallback = $derived(webglFailed);
  const illustrated = $derived.by(() => rendererKind === 'drawing' && !importedBuffer);
  const isFlat2D = $derived((rendererKind === '2d' || illustrated) && !webglFailed);
  const effectiveFlatStyle = $derived(resolveEffectiveFlat2DStyle(flat2DStyle, resolveStyleProfile(art.render)));
  const effectiveOverlayPass = $derived(
    flat2DStyle !== 'auto'
      ? effectiveFlatStyle === 'pixel-art'
        ? 'pixel-retro'
        : effectiveFlatStyle === 'pixel-modern'
          ? 'pixel-modern'
          : effectiveFlatStyle === 'watercolor'
            ? 'watercolor-paper'
            : effectiveFlatStyle === 'comic-halftone'
              ? 'comic-frame'
              : 'none'
      : activeRenderStyle.surface.overlayPass,
  );
  const isPixelShaderActive = $derived(
    isPixelShaderStyle(effectiveFlatStyle) || effectiveOverlayPass === 'pixel-retro' || effectiveOverlayPass === 'pixel-modern',
  );
  const effectiveMotionPolicy = $derived(resolveEffectiveCadencePolicy(activeRenderStyle.motion, cadenceOverride));
  const effectiveCadence = $derived(effectiveMotionPolicy.cadence);
  const activeShaderOption = $derived(FLAT_2D_STYLE_OPTIONS.find((s) => s.id === flat2DStyle) ?? FLAT_2D_STYLE_OPTIONS[0]!);
  const presentation = $derived(presentationOfStudioRenderer(illustrated ? 'drawing' : isFlat2D ? '2d' : '3d'));
  const snapSet = $derived(angleSetsFor(presentation).find((set) => set.id === viewAngleSet) ?? angleSet('studio')!);
  const snapping = $derived(illustrated && snapToViews);
  const canFly = $derived(
    !paired && !isFlat2D && !importedBuffer && !reference && !sculpting && !clothing && !touchToolMode && cameraMode !== 'interior',
  );
  const showDirectTools = $derived(
    !isFlat2D &&
      !!editor?.view.stage &&
      !compact &&
      allowSculpt &&
      !reference &&
      !importedBuffer &&
      passMode === 'color' &&
      cameraMode !== 'interior' &&
      !cameraMode.startsWith('port-'),
  );
  const hoveredLandmark = $derived.by(() => {
    if (anatomyLabelMode === 'off' || !pointerHover || camInput.dragging || sculpting || clothing || touchToolMode) return null;
    let best: ProjectedLandmark | null = null;
    let bestDist = 36;
    for (const lm of projectedLandmarks) {
      const d = Math.hypot(lm.sx - pointerHover.x, lm.sy - pointerHover.y);
      if (d <= bestDist) {
        bestDist = d;
        best = lm;
      }
    }
    return best;
  });

  // Sync active renderer mode into Studio context so declarative controls show accurate hints.
  $effect(() => {
    editor?.setRenderer(illustrated ? '2d' : isFlat2D ? '2.5d' : '3d');
  });

  // AI Sprite Polish hydration for 2D mode
  const polishStore2D = new SpritePolishStore();
  let polishRevision = $state(0);
  let showAiPolish2D = $state(true);
  let aiPolish2DStatus = $state<AiPolish2DStatus>('none');
  let hydratedPolishRecords = $state.raw<HydratedPolishRecord[]>([]);
  const aiPolish2DAvailable = $derived(hydratedPolishRecords.length > 0);
  const charPolishSig = $derived(
    characterPolishSignature({ name: playerLabel, palette, style: art, makeup: makeupConfig, expression: expressionOverride }),
  );
  $effect(() =>
    onSpritePolishChange(() => {
      polishRevision++;
    }),
  );
  $effect(() => {
    const sig = charPolishSig;
    void polishRevision;
    freeHydratedPolish(untrack(() => hydratedPolishRecords));
    hydratedPolishRecords = [];
    if (!sig || paired || importedBuffer) {
      aiPolish2DStatus = 'none';
      return;
    }
    let cancelled = false;
    void hydratePolishRecordsForCharacter({ store: polishStore2D, signature: sig, playerLabel, artId: art.id, isCancelled: () => cancelled }).then(
      (h) => {
        if (h && !cancelled) hydratedPolishRecords = h;
        else if (h) freeHydratedPolish(h);
      },
    );
    return () => {
      cancelled = true;
    };
  });

  // Non-reactive WebGL runtime state
  const ghosts = createGhostStage();
  const lineArtInk = new THREE.Color();
  const cachedBackdropColor = new THREE.Color('#121521');
  let cachedBackdropHex = '';
  const getBackdropColor = (hex: string) =>
    cachedBackdropHex === hex ? cachedBackdropColor : ((cachedBackdropHex = hex), cachedBackdropColor.set(hex));
  let renderer: THREE.WebGLRenderer | null = null;
  let scene: THREE.Scene | null = null;
  let camera: THREE.PerspectiveCamera | null = null;
  let orthoCamera: THREE.OrthographicCamera | null = null;
  let envRT: THREE.WebGLRenderTarget | null = null;
  let hemiLight: THREE.HemisphereLight | null = null;
  let keyLight: THREE.DirectionalLight | null = null;
  let rimLight: THREE.DirectionalLight | null = null;
  let fillLight: THREE.DirectionalLight | null = null;
  let flatLineartPass: FlatAnimeLineartPass | null = null;
  let inspectMat: Record<Rig3DInspectionPass, THREE.Material> | null = null;
  const getLineartPass = () => (flatLineartPass ??= new FlatAnimeLineartPass());
  const getInspectMat = () => (inspectMat ??= { zebra: createIsophoteMaterial(), curvature: createCurvatureMaterial() });
  let canvasResizeObserver: ResizeObserver | null = null;
  let rafId = 0,
    startMs = 0,
    prevMs = 0,
    drawingSeconds = 0;
  let lastTelemetryMs = 0,
    lastDetailFocusMs = 0,
    lastAnatomyStatsMs = 0;
  const motionStepper = createMotionCadenceStepper();
  const renderCache = createStageRenderCache();
  let lastMotionPoseKey = '';
  let rigSceneVersion = 0;
  let lastObservedRig: Rig3DInstance | null = null;
  let steadyFrameMs = 16;
  let steadyDrawnSamples = 0;
  let slowGpuMode = false;
  let isSoftwareRenderer = false;
  const qualityState = { rig: null as unknown, rebuilds: -1, contacts: false, last: null as MeshQualityReport | null };
  let disposed = false,
    sliderPointer: number | null = null,
    pendingInput = false,
    frameCostMs = 16,
    dragRatio: number | null = null,
    releaseVersion = 0;

  const rigCtrl = createStageRigController({
    getScene: () => scene,
    getCamera: () => camera,
    getPalette: () => palette,
    getArt: () => art,
    getImportedBuffer: () => importedBuffer,
    clearImported: () => {
      importedBuffer = null;
      importedName = null;
    },
    getPose: () => pose,
    getExpressionOverride: () => expressionOverride,
    getOralState: () => oralState,
    getFurnitureId: () => furnitureId,
    getAnimationState: () => animationState,
    getMakeupConfig: () => makeupConfig,
    getPlayback: () => playback,
    getDebugOverlay: () => debugOverlay,
    getReviewMode: () => reviewMode,
    isPaired: () => !!paired,
    isFallback2D: () => is2DFallback,
    isDisposed: () => disposed,
    isDraggingSlider: () => sliderPointer !== null,
    cancelWardrobe: () => wardrobe?.cancel(),
    applyLighting: (render) => applyStudioLightingPreset({ renderer, scene, hemiLight, keyLight, rimLight, fillLight }, render),
    onLiveUpdate: () => {
      rigSceneVersion++;
      reset2DPaintCache();
      renderCache.lastKey = '';
    },
    getRegistryMeta: editor ? (id) => editor.registry.get(id) : undefined,
  });

  const camInput = createStageCameraInput({
    initialYawDeg: untrack(() => initialYawDeg),
    initialPitchDeg: untrack(() => initialPitchDeg),
    initialZoom: untrack(() => initialZoom),
    getCanvas: () => canvasEl,
    getViewport: () => viewportEl,
    getCamera: () => camera,
    getOrthoCamera: () => orthoCamera,
    getRig: () => rigCtrl.rig,
    getPairGroup: () => paired?.preview.group ?? null,
    getCameraMode: () => cameraMode,
    getPassMode: () => passMode,
    setPassMode: (p) => (passMode = p),
    getInspectionPortId: () => inspectionPortId,
    isFlat2D: () => isFlat2D,
    isIllustrated: () => illustrated,
    isPaired: () => !!paired,
    isSnapping: () => snapping,
    getSnapSet: () => snapSet,
    getMotionCadence: () => effectiveMotionPolicy,
    isTiltUnlocked: () => flat2DTiltUnlocked,
    setTiltUnlocked: (v) => (flat2DTiltUnlocked = v),
    isSculpting: () => sculpting,
    isClothing: () => clothing,
    isTouchToolMode: () => touchToolMode,
    getTouchNavMode: () => touchNavMode,
    isAutoSpin: () => autoSpin,
    setAutoSpin: (v) => (autoSpin = v),
    getFlightSpeed: () => flightSpeed,
    isCanFly: () => canFly,
    getAnatomyLabelMode: () => anatomyLabelMode,
    setPointerHover: (p) => (pointerHover = p),
    setLastPointerType: (t) => (lastPointerType = t),
    getFocusPoint: () => focusPoint,
    setFocusPoint: (p) => (focusPoint = p),
    getFlight: () => flight,
    setFlight: (f) => (flight = f),
    onCameraUiSync: (s) => {
      yawDeg = s.yawDeg;
      pitchDeg = s.pitchDeg;
    },
    getOnSkinPointPick: () => onSkinPoint,
    pickSkinPoint: (hit) => skinPoint(hit),
    canPickSkinPoint: () => !paired && !isFlat2D && !importedBuffer && !reference && !sculpting && !clothing,
    getTool: () => tool,
    getWardrobe: () => wardrobe,
    getFluidTool: () => fluidTool,
    getFluidBrushRadiusMm: () => fluidBrushRadiusMm,
    getFluidTypeId: () => fluidTypeId,
    getOnFluidSurfaceInteract: () => onFluidSurfaceInteract,
  });

  function requestRebuild() {
    if (disposed) return;
    measure('update requests')();
    if (sliderPointer !== null && rigCtrl.rig && !importedBuffer) pendingInput = true;
    else rigCtrl.scheduler.request();
  }

  function sizeViewport(desiredNear: number) {
    const { cw, ch } = camInput.getCanvasBounds();
    const adaptiveMs = slowGpuMode ? steadyFrameMs : undefined;
    const full = dragRatio ?? effectiveStagePixelRatio(window.devicePixelRatio, cw, undefined, adaptiveMs);
    let pixelRatio = paired?.session.nativePlayback && !paired.session.paused ? Math.min(full, Math.max(1, window.devicePixelRatio)) : full;
    if (paired && (isSoftwareRenderer || slowGpuMode || steadyFrameMs > 36)) {
      const activeCount = paired.session.actorCount === 4 ? 4 : paired.session.actorCount === 3 ? 3 : 2;
      const cap = isSoftwareRenderer ? (activeCount >= 3 ? 0.42 : 0.5) : activeCount >= 3 ? 0.55 : 0.68;
      pixelRatio = Math.min(pixelRatio, cap);
    }
    let resized = false;
    if (
      canvasEl &&
      (renderer!.getPixelRatio() !== pixelRatio || canvasEl.width !== Math.floor(cw * pixelRatio) || canvasEl.height !== Math.floor(ch * pixelRatio))
    ) {
      renderer!.setDrawingBufferSize(cw, ch, pixelRatio);
      resized = true;
    }
    const aspect = cw / ch;
    if (Math.abs(camera!.near - desiredNear) > desiredNear * 0.15 || Math.abs(camera!.aspect - aspect) > 1e-4) {
      camera!.aspect = aspect;
      camera!.near = desiredNear;
      camera!.updateProjectionMatrix();
    }
    return { cw, ch, pixelRatio, resized };
  }

  function drawFrame(nowMs: number, forceRedraw = false) {
    const rig = rigCtrl.rig;
    if (disposed) return;
    if (!renderer || !scene || !camera || !rig || is2DFallback) {
      rigCtrl.disposeRetiredRigs();
      return;
    }
    if (pendingInput) {
      pendingInput = false;
      dragRatio ??= effectiveStagePixelRatio(
        window.devicePixelRatio,
        camInput.getCanvasBounds().cw,
        frameCostMs,
        slowGpuMode ? steadyFrameMs : undefined,
      );
      rigCtrl.scheduler.request();
    }
    const frameMs = nowMs - prevMs;
    if (prevMs && dragRatio === null && frameMs > 0 && frameMs < 250) frameCostMs += 0.18 * (frameMs - frameCostMs);
    const dt = prevMs ? Math.min(0.05, (nowMs - prevMs) / 1000) : 1 / 60;
    prevMs = nowMs;
    const elapsed = (nowMs - startMs) / 1000;
    const stepRes = motionStepper.step(dt, elapsed, effectiveMotionPolicy);
    const stepDt = stepRes.stepDt;
    const animElapsed = stepRes.animElapsed;
    camInput.stepOrbitMotion(dt, stepDt);
    if (rig !== lastObservedRig) {
      lastObservedRig = rig;
      rigSceneVersion++;
      reset2DPaintCache();
      renderCache.lastKey = '';
    }
    if (stepRes.advanced) rigSceneVersion++;

    if (paired) {
      renderCache.lastKey = '';
      const pairStartMs = performance.now();
      const pairActorCount = paired.session.actorCount === 4 ? 4 : paired.session.actorCount === 3 ? 3 : 2;
      const pairLowCost = isSoftwareRenderer || slowGpuMode || (pairActorCount >= 3 && steadyFrameMs > 34);
      drawPairedStageFrame({
        paired,
        stepDt,
        frameMs,
        nowMs,
        renderer,
        scene,
        camera,
        orthoCamera,
        hemiLight,
        keyLight,
        rimLight,
        fillLight,
        floorGroup: rigCtrl.floorGroup,
        shadowMesh: rigCtrl.shadow?.mesh ?? null,
        ghosts,
        getLineartPass,
        lineArtInk,
        overlay2DCanvasEl,
        canvasEl,
        section,
        sectionOpen,
        lowCost: pairLowCost,
        sizeViewport,
        liveYaw: camInput.yaw,
        livePitch: camInput.pitch,
        liveZoom: camInput.zoom,
        livePanX: camInput.panX,
        livePanY: camInput.panY,
        focusPoint,
        art,
        rendererKind,
        isFlat2D,
        illustrated,
        flat2DStyle,
        flat2DFraming,
        flat2DTiltUnlocked,
        flat2DShowSkeleton,
        passMode,
        inspection,
        animationState,
        pose,
        setLastCamDist: (d) => (camInput.lastCamDist = d),
        setLastOrthoWorldHeight: (h) => (camInput.lastOrthoWorldHeight = h),
        setDrawingFallback: (f) => {
          if (drawingFallback !== f && f) clearOverlay2DSurface(overlay2DCanvasEl);
          drawingFallback = f;
        },
        disposeRetiredRigs: rigCtrl.disposeRetiredRigs,
      });
      const pairWorkMs = performance.now() - pairStartMs;
      if (!paired.session.paused && pairWorkMs > 0 && pairWorkMs < 500) {
        steadyFrameMs = steadyDrawnSamples === 0 ? pairWorkMs : steadyFrameMs + 0.25 * (pairWorkMs - steadyFrameMs);
        steadyDrawnSamples++;
        if (!slowGpuMode && steadyDrawnSamples >= 6 && steadyFrameMs > 40) slowGpuMode = true;
        else if (slowGpuMode && steadyFrameMs < 24) slowGpuMode = false;
      }
      return;
    }
    if (!playback?.paused) drawingSeconds += stepDt * (playback?.speed ?? 1);
    const prevDrawn = renderCache.drawnFrames;
    const drawStartMs = performance.now();
    drawSingleActorStageFrame({
      rig,
      rigCtrl,
      renderer,
      scene,
      camera,
      orthoCamera,
      hemiLight,
      keyLight,
      rimLight,
      fillLight,
      ghosts,
      getLineartPass,
      getInspectMat,
      lineArtInk,
      getBackdropColor,
      canvasEl,
      overlay2DCanvasEl,
      openPoseCanvasEl,
      marker,
      sculpting,
      clothing,
      touchToolMode,
      sectionOpen,
      sectionTargetId: section?.targetId(),
      paintSection: () => section?.paint(rig),
      frameWardrobe: () => wardrobe?.frame(),
      projectTool: (root, cam) => tool?.project(root, cam) ?? null,
      fabricEnabled,
      fabricBlockedByTrack: !!editor?.track.scrubbing || !!(editor?.track.preview && !editor.track.playing),
      stepDt,
      stepAdvanced: stepRes.advanced,
      forceRedraw,
      renderCache,
      idCacheVersion: rigSceneVersion,
      dt,
      animElapsed,
      drawingSeconds,
      nowMs,
      cameraMode,
      inspectionPortId,
      inspection,
      interiorCamera,
      furnitureId,
      passMode,
      isFlat2D,
      illustrated,
      flat2DStyle,
      flat2DFraming,
      flat2DTiltUnlocked,
      flat2DShowVitals,
      flat2DShowSkeleton,
      showTailAside,
      compact,
      importedBuffer,
      palette,
      pose,
      art,
      playerLabel,
      animationState,
      oralState,
      makeupConfig,
      expressionOverride,
      flight,
      flightSpeed,
      focusPoint,
      liveYaw: camInput.yaw,
      livePitch: camInput.pitch,
      liveZoom: camInput.zoom,
      livePanX: camInput.panX,
      livePanY: camInput.panY,
      lastCamDist: camInput.lastCamDist,
      lastOrthoWorldHeight: camInput.lastOrthoWorldHeight,
      dragging: camInput.dragging,
      desiredNear: (intAct, portMacro) => (intAct ? camera!.near : flight ? 0.0005 : portMacro ? 0.001 : nearPlaneFor(camInput.lastCamDist)),
      sizeViewport,
      setLastCamDist: (d) => (camInput.lastCamDist = d),
      setLastOrthoWorldHeight: (h) => (camInput.lastOrthoWorldHeight = h),
      setInteriorActiveState: () => {},
      setDrawingFallback: (f) => {
        if (drawingFallback !== f && f) clearOverlay2DSurface(overlay2DCanvasEl);
        drawingFallback = f;
      },
      setAiPolish2DStatus: (s) => {
        if (aiPolish2DStatus !== s) aiPolish2DStatus = s;
      },
      showAiPolish2D,
      hydratedPolishRecords,
      viewAngleSet,
      lastTelemetryMs,
      setLastTelemetryMs: (t) => (lastTelemetryMs = t),
      onTelemetry,
      lastDetailFocusMs,
      setLastDetailFocusMs: (t) => (lastDetailFocusMs = t),
      lastAnatomyStatsMs,
      setLastAnatomyStatsMs: (t) => (lastAnatomyStatsMs = t),
      onAnatomyStats,
      qualityState,
      isCurrentRig: (r) => !disposed && rigCtrl.rig === r,
      anatomyLabelMode,
      onLandmarks: (hasLms, cw, ch, projList) => {
        if (hasAnatomyLandmarks !== hasLms) hasAnatomyLandmarks = hasLms;
        if (projList) {
          if (viewportW !== cw) viewportW = cw;
          if (viewportH !== ch) viewportH = ch;
          if (!landmarkListsEqual(lastProjCache, projList)) {
            lastProjCache = projList;
            projectedLandmarks = projList;
          }
        } else if (lastProjCache.length) {
          lastProjCache = [];
          projectedLandmarks = [];
        }
      },
      onFrameStep,
    });
    if (renderCache.drawnFrames > prevDrawn && !isFlat2D && dragRatio === null) {
      const workMs = performance.now() - drawStartMs;
      if (workMs > 0 && workMs < 250) {
        steadyFrameMs = steadyDrawnSamples === 0 ? workMs : steadyFrameMs + 0.15 * (workMs - steadyFrameMs);
        steadyDrawnSamples++;
        if (!slowGpuMode && steadyDrawnSamples >= 20 && steadyFrameMs > 44) slowGpuMode = true;
        else if (slowGpuMode && steadyFrameMs < 28) slowGpuMode = false;
      }
    }
  }

  function renderFrame(nowMs: number) {
    if (disposed || document.hidden) {
      rafId = 0;
      return;
    }
    rafId = requestAnimationFrame(renderFrame);
    drawFrame(nowMs);
  }

  function onStageVisibility() {
    if (disposed || document.hidden) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      return;
    }
    if (!rafId && renderer) {
      prevMs = performance.now();
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  export function startPair(session: PairSession, palettes: [RigPalette, RigPalette, ...RigPalette[]]) {
    if (paired || disposed || !scene || !renderer || !rigCtrl.rig || is2DFallback || importedBuffer || exportBusy)
      throw Error('Choose the built-in 3D rig and wait for the preview to load.');
    const style = art.render;
    const cast = new WeakMap<THREE.Object3D, CastMember>();
    const preview = createPairPreview(
      palettes,
      (p) => {
        const actor = buildProceduralAnimeRig(p, style);
        cast.set(actor.root, { rig: actor, palette: p });
        return actor;
      },
      session.figures,
    );
    const inspectionCtrl = createInspectionController(preview.group);
    preview.group.add(inspectionCtrl.group);
    session.canGreet = preview.canGreet;
    session.phaseA = preview.phaseA;
    session.phaseB = preview.phaseB;
    session.actions = preview.actions;
    session.actionsForPair = (from, to) => preview.actionsForPair(from, to);
    session.correction = preview.correction;
    session.adjust = preview.adjust;
    paired = {
      session,
      palettes,
      cast,
      preview,
      intervals: [],
      elapsed: 0,
      view: camInput.readView(),
      spin: autoSpin,
      started: performance.now(),
      last: -Infinity,
      inspectionCtrl,
      inspectionSig: '',
    };
    scene.add(preview.group);
    rigCtrl.rig.root.visible = false;
    if (rigCtrl.scaleRuler) rigCtrl.scaleRuler.visible = false;
    if (rigCtrl.furnitureGhosts) rigCtrl.furnitureGhosts.visible = false;
    passMode = 'color';
    camInput.resetOrbit();
    prevMs = 0;
  }
  export function stopPair() {
    if (!paired) return;
    const { preview, view, spin, started, inspectionCtrl } = paired;
    paired = null;
    inspectionCtrl.dispose();
    preview.dispose();
    if (rigCtrl.rig) rigCtrl.rig.root.visible = true;
    camInput.applyView(view);
    autoSpin = spin;
    renderCache.lastKey = '';
    startMs += performance.now() - started;
    prevMs = 0;
  }
  export function readView(): StudioView {
    return camInput.readView();
  }
  export async function restoreView(value: StudioView, forcePaired = false) {
    await tick();
    camInput.parseAndApplyView(value, forcePaired);
  }
  export function hasReviewMesh() {
    return !is2DFallback && !importedBuffer && passMode !== 'openpose';
  }
  export function getExportRoot(): THREE.Object3D | null {
    return rigCtrl.rig?.root ?? null;
  }
  export function scanSkin() {
    const rig = rigCtrl.rig;
    if (!rig || pendingInput || !hasReviewMesh() || rigCtrl.scheduler.busy || !rigCtrl.sameRigInputs() || rig.getDetailState?.()?.override)
      return null;
    const quality = rig.inspectMeshQuality?.(),
      stats = rig.getAnatomyFrameStats?.(),
      detail = rig.getDetailState?.();
    if (!quality || !stats || !detail) return null;
    qualityState.last = quality;
    onAnatomyStats?.({ ...stats, drawCalls: renderer?.info.render.calls ?? 0 }, detail, quality);
    return { quality, stats, detail };
  }

  const onSliderStart = (e: PointerEvent) => {
    if (e.isPrimary && e.button === 0 && e.target instanceof HTMLInputElement && e.target.type === 'range') {
      releaseVersion++;
      sliderPointer = e.pointerId;
    }
  };
  function settleGesture() {
    sliderPointer = null;
    dragRatio = null;
    if (pendingInput) {
      pendingInput = false;
      rigCtrl.scheduler.request();
    }
    rigCtrl.scheduler.settleNow();
  }
  function surfaceGesture(id: number | null) {
    if (id !== null) {
      sliderPointer = id;
      releaseVersion++;
    } else {
      const v = ++releaseVersion;
      void tick().then(() => {
        if (!disposed && v === releaseVersion) settleGesture();
      });
    }
  }
  const onSliderEnd = (e: PointerEvent | FocusEvent) => {
    if (!tool?.busy() && sliderPointer !== null && (!('pointerId' in e) || sliderPointer === e.pointerId)) settleGesture();
  };
  const onSliderRelease = (e: Event) => {
    if (sliderPointer === null && e.target instanceof HTMLInputElement && e.target.type === 'range') rigCtrl.scheduler.settleNow();
  };

  const onContextRestored = () => {
    renderCache.lastKey = '';
    reset2DPaintCache();
  };
  onMount(() => {
    canvasEl?.addEventListener('webglcontextrestored', onContextRestored);
    const offOuter = onOuterwearChange(() => {
      rigCtrl.markHooksChanged();
      requestRebuild();
    });
    const offMod = subscribeRig3DModHooks(() => {
      rigCtrl.markHooksChanged();
      requestRebuild();
    });
    const offEd = onEditionChange(() => {
      rigCtrl.markHooksChanged();
      requestRebuild();
    });
    const offClear = reviewMode ? onEditionChange(clearReference) : undefined;
    if (canvasEl && !renderer) {
      try {
        const gl = initStageWebGL(canvasEl, art.render);
        ({ renderer, scene, camera, orthoCamera, envRT, hemiLight, keyLight, rimLight, fillLight } = gl);
        try {
          const ctx = renderer.getContext();
          const dbg = ctx.getExtension('WEBGL_debug_renderer_info');
          const ren = dbg ? String(ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '') : String(ctx.getParameter(ctx.RENDERER) ?? '');
          isSoftwareRenderer = /swiftshader|llvmpipe|software/i.test(ren);
        } catch {
          isSoftwareRenderer = false;
        }
        startMs = performance.now();
        prevMs = startMs;
        requestRebuild();
        rafId = requestAnimationFrame(renderFrame);
      } catch {
        webglFailed = true;
      }
    }
    camInput.syncCachedRect();
    window.addEventListener('resize', camInput.syncCachedRect, { passive: true });
    window.addEventListener('scroll', camInput.syncCachedRect, { passive: true, capture: true });
    window.addEventListener('change', onSliderRelease, true);
    window.addEventListener('pointerdown', onSliderStart, true);
    window.addEventListener('pointerup', onSliderEnd, true);
    window.addEventListener('pointercancel', onSliderEnd, true);
    document.addEventListener('visibilitychange', onStageVisibility);
    window.addEventListener('blur', camInput.abandon, true);
    window.addEventListener('blur', onSliderEnd);
    return () => {
      canvasEl?.removeEventListener('webglcontextrestored', onContextRestored);
      offOuter();
      offMod();
      offEd();
      offClear?.();
    };
  });

  $effect(() => {
    const el = canvasEl;
    if (!el || typeof ResizeObserver === 'undefined') return;
    camInput.syncCachedRect();
    canvasResizeObserver?.disconnect();
    canvasResizeObserver = new ResizeObserver(() => camInput.syncCachedRect());
    canvasResizeObserver.observe(el);
    return () => {
      canvasResizeObserver?.disconnect();
      canvasResizeObserver = null;
    };
  });

  $effect(() => {
    const el = viewportEl;
    if (!el) return;
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length >= 1 && e.cancelable) e.preventDefault();
    };
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => el.removeEventListener('touchmove', onTouchMove);
  });

  onDestroy(() => {
    freeHydratedPolish(hydratedPolishRecords);
    hydratedPolishRecords = [];
    stopPair();
    if (inspectMat) for (const m of Object.values(inspectMat)) m.dispose();
    inspectMat = null;
    disposed = true;
    cancelAnimationFrame(rafId);
    canvasResizeObserver?.disconnect();
    canvasResizeObserver = null;
    window.removeEventListener('resize', camInput.syncCachedRect);
    window.removeEventListener('scroll', camInput.syncCachedRect, true);
    window.removeEventListener('change', onSliderRelease, true);
    window.removeEventListener('pointerdown', onSliderStart, true);
    window.removeEventListener('pointerup', onSliderEnd, true);
    window.removeEventListener('pointercancel', onSliderEnd, true);
    document.removeEventListener('visibilitychange', onStageVisibility);
    window.removeEventListener('blur', camInput.abandon, true);
    window.removeEventListener('blur', onSliderEnd);
    rigCtrl.dispose();
    envRT?.dispose();
    envRT = null;
    ghosts.dispose();
    flatLineartPass?.dispose();
    flatLineartPass = null;
    if (compareTimer) {
      clearTimeout(compareTimer);
      compareTimer = null;
    }
    renderer?.dispose();
    renderer = null;
    scene = null;
    camInput.leaveFlight();
    camera = null;
    orthoCamera = null;
  });

  $effect(() => {
    void [palette, art.id, figureKeyOf(art.render), activeRenderStyleId, importedBuffer];
    if (!is2DFallback) untrack(requestRebuild);
  });
  $effect(() => {
    const poseKey = `${animationState?.bodyLoop ?? 'idle'}|${pose?.lHip?.x?.toFixed(2) ?? ''}:${pose?.lHip?.y?.toFixed(2) ?? ''}:${pose?.lKnee?.y?.toFixed(2) ?? ''}:${pose?.rKnee?.y?.toFixed(2) ?? ''}`;
    if (lastMotionPoseKey && lastMotionPoseKey !== poseKey && effectiveMotionPolicy.poseHoldFrames > 0) {
      motionStepper.triggerPoseHold(effectiveMotionPolicy.poseHoldFrames);
    }
    lastMotionPoseKey = poseKey;
  });
  $effect(() => {
    const p = pose;
    if (rigCtrl.rig && !is2DFallback) {
      rigCtrl.rig.applyPose(p);
      rigSceneVersion++;
    }
  });
  $effect(() => {
    const o = oralState;
    if (rigCtrl.rig && o && !is2DFallback) {
      rigCtrl.rig.setOralState?.(o);
      rigSceneVersion++;
    }
  });
  $effect(() => {
    const f = furnitureId;
    if (rigCtrl.rig && f && !is2DFallback) {
      alignRigToFurniture(rigCtrl.rig, f);
      rigSceneVersion++;
    }
  });
  $effect(() => {
    const a = animationState;
    if (rigCtrl.rig && a && !is2DFallback) {
      rigCtrl.rig.setAnimationState?.(a);
      rigSceneVersion++;
    }
  });
  $effect(() => {
    const { fingernails, toenails } = palette;
    if (rigCtrl.rig && !is2DFallback) {
      rigCtrl.rig.setNailFinishes?.({ fingernails, toenails });
      rigSceneVersion++;
    }
  });
  $effect(() => {
    const mk = makeupConfig;
    if (rigCtrl.rig && mk && !is2DFallback) {
      rigCtrl.rig.setMakeup?.(mk);
      rigSceneVersion++;
    }
  });
  $effect(() => {
    const pb = playback;
    if (rigCtrl.rig && pb && !is2DFallback) {
      rigCtrl.rig.setPlayback?.(pb);
      rigSceneVersion++;
    }
  });
  $effect(() => {
    const dbg = debugOverlay;
    if (rigCtrl.rig && dbg && !is2DFallback) {
      rigCtrl.rig.setDebugOverlay?.(dbg);
      rigSceneVersion++;
    }
  });
  $effect(() => {
    const ex = expressionOverride;
    if (rigCtrl.rig && ex && !is2DFallback) {
      rigCtrl.rig.setExpression?.(ex);
      rigSceneVersion++;
    }
  });
  $effect(() => {
    void [
      sculpting,
      clothing,
      touchToolMode,
      sectionOpen,
      inspection,
      flat2DStyle,
      rendererKind,
      art.id,
      figureKeyOf(art.render),
      activeRenderStyleId,
      compareModesOpen,
    ];
    rigSceneVersion++;
    renderCache.lastKey = '';
  });
  $effect(() => {
    void [snapping, viewAngleSet, autoSpin];
    camInput.markSettlePending();
  });
  $effect(() => {
    if (!canFly) camInput.leaveFlight();
  });
  $effect(() => {
    camInput.applyPresetOrbit(cameraMode, initialYawDeg, initialPitchDeg);
  });
  const reviewScope = $derived(reviewMode ? String(palette.age) + '/' + palette.dressState : '');
  $effect(() => {
    if (reviewScope) {
      void importedBuffer;
      void rendererKind;
      clearReference();
    }
  });

  function refreshCompareModes() {
    if (disposed || paired || importedBuffer || !renderer || !scene || !camera || !orthoCamera || !rigCtrl.rig) return;
    compareBusy = true;
    try {
      const effPitch = isFlat2D && !flat2DTiltUnlocked && !cameraMode.startsWith('port-') && cameraMode !== 'perineal' ? 0 : camInput.pitch;
      compareSnapshots = captureCompareModeSnapshots({
        renderer,
        scene,
        camera,
        orthoCamera,
        rig: rigCtrl.rig,
        lineartPass: getLineartPass(),
        inkColorScratch: lineArtInk,
        hemiLight,
        keyLight,
        rimLight,
        fillLight,
        floorGroup: rigCtrl.floorGroup,
        shadowMesh: rigCtrl.shadow?.mesh ?? null,
        palette,
        pose,
        art,
        playerLabel,
        cameraMode,
        inspectionPortId,
        yawDeg: camInput.yaw,
        pitchDeg: effPitch,
        zoom: camInput.zoom,
        panX: camInput.panX,
        panY: camInput.panY,
        focusPoint,
        flat2DStyle,
        flat2DFraming,
        flat2DShowVitals,
        flat2DShowSkeleton,
        showTailAside,
        drawingSeconds,
        animElapsed: drawingSeconds,
        animationState,
        oralState,
        makeupConfig,
        expressionOverride,
        redrawMain: () => {
          reset2DPaintCache();
          renderCache.lastKey = '';
          drawFrame(performance.now(), true);
        },
      });
    } finally {
      compareBusy = false;
    }
  }
  const activeCompareMode = $derived<CompareModeId>(spritesOpen ? 'sprite' : illustrated ? '2d' : isFlat2D ? '2.5d' : '3d');
  const compareSig = $derived(
    compareModeSignature({
      styleId: activeRenderStyleId,
      flat2DStyle,
      flat2DFraming,
      cameraMode,
      yawDeg,
      pitchDeg,
      zoom: camInput.zoom,
      speciesModel: palette.speciesModel,
      coatColor: palette.coatColor,
      coatHex: palette.speciesPigment?.base,
      markingHex: palette.speciesPigment?.accent,
      markingPattern: palette.speciesPigment?.motif,
      topStyle: palette.topStyle,
      bottomStyle: palette.bottomStyle,
      dressState: palette.dressState,
      hairStyle: palette.hairStyle,
      expression: expressionOverride ?? palette.expression,
      bodyLoop: animationState?.bodyLoop,
      showVitals: flat2DShowVitals,
      showSkeleton: flat2DShowSkeleton,
    }),
  );
  $effect(() => {
    void compareSig;
    if (!compareModesOpen || paired || importedBuffer || autoSpin || compact) return;
    if (compareTimer) clearTimeout(compareTimer);
    compareTimer = setTimeout(() => {
      compareTimer = null;
      if (compareModesOpen && !camInput.dragging && !autoSpin) refreshCompareModes();
    }, 220);
    return () => {
      if (compareTimer) {
        clearTimeout(compareTimer);
        compareTimer = null;
      }
    };
  });
  export function setRendererKind(kind: '3d' | '2d' | 'drawing') {
    rendererKind = kind;
  }
  function selectCompareMode(id: CompareModeId) {
    if (id === 'sprite') {
      spritesInit = { angleSet: 'top-down-8', clip: 'walk', polishOpen: false };
      spritesOpen = true;
    } else if (id === '2d') rendererKind = 'drawing';
    else if (id === '2.5d') rendererKind = '2d';
    else rendererKind = '3d';
  }

  function clearReference() {
    revision++;
    reference = null;
    compareMessage = '';
  }
  function matchReference() {
    if (reference) {
      onMatchCamera?.(reference.mode);
      void restoreView(reference.view);
    }
  }
  async function pinView() {
    if (capturing) return;
    const token = ++revision;
    capturing = true;
    compareMessage = '';
    autoSpin = false;
    try {
      await tick();
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      if (token !== revision || disposed) return;
      const canvas = passMode === 'openpose' ? openPoseCanvasEl : canvasEl;
      if (
        !canvas?.width ||
        !rigCtrl.rig ||
        pendingInput ||
        dragRatio !== null ||
        rigCtrl.scheduler.busy ||
        !rigCtrl.sameRigInputs() ||
        rigCtrl.rig.getDetailState?.()?.override
      ) {
        compareMessage = 'Wait for the model to finish updating, then pin again.';
        return;
      }
      if (passMode !== 'openpose' && !is2DFallback) drawFrame(performance.now(), true);
      const image = captureCanvasReferenceDataUrl({
        baseCanvas: canvas,
        overlayCanvas: overlay2DCanvasEl,
        mergeOverlay: isFlat2D && passMode === 'color',
      });
      reference = { image, mode: cameraMode, view: camInput.readView() };
      split = 50;
    } catch {
      compareMessage = 'This view could not be captured.';
    } finally {
      capturing = false;
    }
  }

  const flightSteps = [
    ['Forward', 0, 0, 1],
    ['Back', 0, 0, -1],
    ['Left', -1, 0, 0],
    ['Right', 1, 0, 0],
    ['Up', 0, 1, 0],
    ['Down', 0, -1, 0],
  ] as const;
  const hudBadge = $derived(
    (illustrated
      ? drawingFallback
        ? drawingFallback === 'tilt'
          ? '2D drawing, from 3D at this tilt · '
          : drawingFallback === 'feature'
            ? '2D drawing, from 3D for this look · '
            : '2D drawing, from 3D for this pose · '
        : '2D drawing · '
      : isFlat2D
        ? flat2DStyle === 'auto'
          ? '2.5D · '
          : `2.5D ${activeShaderOption.shortLabel} · `
        : flat2DStyle === 'auto'
          ? ''
          : `3D ${activeShaderOption.shortLabel} · `) +
      (importedName ? `VRM: ${importedName}` : activeRenderStyle.label) +
      (aiPolish2DStatus === 'active' ? ' + AI' : '') +
      ` · ${Math.round((yawDeg + 360) % 360)}°` +
      (!paired &&
      !importedBuffer &&
      (cameraMode === 'full' || cameraMode === 'side-body') &&
      ((palette.heightScale ?? 1) < 0.9 ||
        (palette.heightScale ?? 1) > 1.08 ||
        ['giant', 'pixie', 'dwarf', 'gnome', 'halfling', 'goblin'].includes(palette.speciesModel ?? ''))
        ? ` · ${Math.round(170 * (palette.heightScale ?? 1))} cm`
        : ''),
  );
  const hudHint = $derived(
    flight
      ? 'Drag to look · WASD to fly · Q/E down/up · Pinch or scroll to move · Esc to return'
      : sculpting
        ? 'Drag background to orbit · [ ] adjust · Shift-drag pans'
        : coarsePointer || lastPointerType === 'touch'
          ? 'Swipe to spin · 2 fingers: pinch zoom, drag to pan · Double-tap to focus'
          : 'Drag to spin · Right/Shift-drag to pan · Scroll to zoom at cursor · Double-click to focus',
  );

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
  async function runExport(kind: string, fn: () => Promise<string>) {
    if (exportBusy) return;
    exportBusy = kind;
    try {
      exportStatus = await fn();
    } finally {
      exportBusy = null;
    }
  }
</script>

{#if is2DFallback}
  <div class="rig3d-fallback-wrap">
    <PoseRigCanvas
      palette={paired ? paired.palettes[0] : palette}
      {pose}
      companionPose={paired ? pose : null}
      companionPalette={paired ? paired.palettes[1] : null}
      companionLabel={paired ? (paired.palettes[1].displayName ?? 'Partner') : ''}
      prop="none"
      studioMode={true}
      usePuppet2D={true}
      {cameraMode}
      {animationState}
      {oralState}
      {expressionOverride}
      {playback}
      {yawDeg}
      actorAge={(paired ? paired.palettes[0] : palette).age}
      companionAge={paired ? paired.palettes[1].age : undefined}
      pairActionId={paired?.session.permittedAction ?? null}
      pairPermitted={!!paired?.session.permittedAction}
      accent="var(--warn)"
      theater={true}
      {playerLabel}
    />
  </div>
{:else}
  {@const activeLayers = (paired ? paired.palettes[0] : palette).customBodyLayers}
  <div
    class="rig3d-stage"
    class:sculpting={sculpting || clothing}
    class:compact
    class:creator={reviewMode === 'creator'}
    class:reviewing={!!reviewMode}
    class:flat2d={isFlat2D}
    data-rig-actor="player"
    data-rig-hair={`${palette.hairStyle ?? 'short'}:${palette.hair}`}
    data-rig-top={`${palette.topStyle ?? 'tee'}:${palette.top}`}
    data-rig-bottom={`${palette.bottomStyle ?? 'jeans'}:${palette.bottom}`}
    data-rig-chest={palette.chestStyle ?? 'flat'}
    data-rig-style={activeRenderStyleId}
    data-rig-legacy-style={art.id}
    data-rig-cadence={effectiveCadence}
    data-rig-cadence-override={cadenceOverride}
    data-rig-renderer={illustrated ? 'illustrated-2d' : isFlat2D ? 'flat-anime-2d' : importedName ? '3d-vrm' : '3d-procedural'}
    data-drawing-fallback={drawingFallback}
    data-ai-polish-2d={aiPolish2DStatus}
    data-rig-2d-mode={isFlat2D ? flat2DFraming : undefined}
    data-rig-pass={passMode}
  >
    {#if isFlat2D && activeLayers?.length}
      <div class="pr-layer-meta" aria-hidden="true">
        {#each activeLayers as layer (layer.id)}<span data-rig-layer-id={layer.id}></span>{/each}
      </div>
    {/if}
    <StageToolbar
      {showDirectTools}
      editorRegistry={editor?.registry}
      paletteDressState={palette.dressState}
      stowedJacketStyle={palette.stowedJacket?.style}
      topStyle={palette.topStyle}
      getRig={() => rigCtrl.rig}
      {reviewMode}
      {compact}
      paired={!!paired}
      {isFlat2D}
      {touchToolMode}
      {fluidTool}
      {onToggleTouchMode}
      {onFluidToolChange}
      {inspection}
      {onToggleInspection}
      playbackPaused={playback?.paused}
      {onPausePreview}
      hasReference={!!reference}
      {capturing}
      {compareMessage}
      {matchReference}
      {clearReference}
      {pinView}
      {surfaceGesture}
      bind:wardrobe
      bind:tool
      bind:sculpting
      bind:clothing
      bind:fabricEnabled
      bind:split
    />
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div
      bind:this={viewportEl}
      class="rig3d-viewport"
      class:sculpting={sculpting || clothing || touchToolMode}
      role="application"
      aria-label={flight
        ? 'Free camera. WASD moves, Q and E descend and ascend, arrows or drag turn, Escape returns.'
        : clothing
          ? 'Interactive 360 degree 3D character viewer — drag a garment to pull, drop it on Take off, or use the clothing controls'
          : sculpting
            ? 'Interactive 360 degree 3D character viewer — drag on model to sculpt, bracket keys adjust the selected property, drag background or use arrow keys to orbit, Shift+arrows to pan, plus and minus to zoom, 0 to reset'
            : 'Interactive 360 degree 3D character viewer — drag to rotate, arrow keys to orbit, Shift+arrows to pan, plus and minus to zoom, 0 to reset'}
      tabindex="0"
      onkeydown={camInput.onKeyDown}
      onkeyup={(e) => flight?.key(e.code, false)}
      onblur={() => flight?.clear()}
      onpointerdown={camInput.onPointerDown}
      onpointermove={camInput.onPointerMove}
      onpointerleave={() => (pointerHover = null)}
      onpointerup={camInput.onPointerUp}
      onpointercancel={camInput.onPointerUp}
      onlostpointercapture={camInput.onPointerUp}
      ondblclick={camInput.onDoubleClick}
      oncontextmenu={(e) => e.preventDefault()}
      onwheel={camInput.onWheel}
    >
      <div class="rig3d-canvas-slot">
        <canvas bind:this={canvasEl} class="rig3d-canvas" class:hidden={passMode === 'openpose'}></canvas>
        <canvas
          bind:this={overlay2DCanvasEl}
          class="rig3d-overlay-2d"
          class:hidden={(!isFlat2D && !isPixelShaderActive && effectiveOverlayPass === 'none') || passMode !== 'color'}
          aria-label="2D anime vitals and shader overlay"
        ></canvas>
        <canvas bind:this={openPoseCanvasEl} class="rig3d-canvas" class:hidden={passMode !== 'openpose'}></canvas>
        {#if reference && !compact && !paired}<div class="reference" style:width={split + '%'}>
            <img alt="Pinned preview" src={reference.image} />
          </div>{/if}
        {#if sculpting}<div class="sculpt-marker" hidden aria-hidden="true" bind:this={marker}></div>{/if}
        {#if anatomyLabelMode !== 'off' && hasAnatomyLandmarks && !compact && !paired && !importedBuffer && passMode === 'color'}
          <StageLandmarkOverlay {anatomyLabelMode} {viewportW} {viewportH} {projectedLandmarks} {hoveredLandmark} {pointerHover} />
        {/if}
        {#if sectionOpen && reviewMode && !importedBuffer}
          {#key reviewScope + (paired ? 'cast' : 'solo')}
            <PortSection
              bind:this={section}
              id={inspectionPortId}
              pair={!!paired}
              creator={reviewMode === 'creator'}
              allowed={palette.dressState === 'uncensored' && isAdultHooksAllowed(palette.age ?? -1)}
            />
          {/key}
        {/if}
      </div>
      <StageHud
        badge={hudBadge}
        hint={hudHint}
        {compact}
        {reviewMode}
        imported={!!importedBuffer}
        {isFlat2D}
        {illustrated}
        labelsAvailable={hasAnatomyLandmarks && !compact && !paired && !importedBuffer && passMode === 'color'}
        {anatomyLabelMode}
        cycleLabels={() => {
          anatomyLabelMode = anatomyLabelMode === 'off' ? 'hover' : anatomyLabelMode === 'hover' ? 'all' : 'off';
          if (anatomyLabelMode === 'off') projectedLandmarks = lastProjCache = [];
        }}
        art={{ id: activeRenderStyleId, label: activeRenderStyle.label }}
        {artChoices}
        chooseArt={(id) => chooseArtStyle(renderStyleToArtSetting(id))}
        styleDefaultCadence={activeRenderStyle.motion.cadence}
        focused={!!focusPoint}
        clearFocus={() => (focusPoint = null)}
        nudgeZoom={camInput.nudgeZoom}
        nudgePan={camInput.nudgePan}
        nudgePanX={camInput.nudgePanX}
        resetOrbit={camInput.resetOrbit}
        bind:touchNavMode
        bind:sectionOpen
        bind:rendererKind
        bind:lookOpen
        bind:flat2DStyle
        bind:cadenceOverride
      />
    </div>
    {#if framings?.length && onMatchCamera && !flight}<StageFramingBar {framings} {cameraMode} {onMatchCamera} />{/if}
    {#if !compact}
      {#if spritesOpen && !paired && !importedBuffer}
        <SpritePreview
          {palette}
          style={art}
          makeup={makeupConfig}
          expression={expressionOverride}
          name={playerLabel}
          initialAngleSet={spritesInit.angleSet}
          initialClip={spritesInit.clip}
          initialPolishOpen={spritesInit.polishOpen}
          download={triggerStageDownload}
          close={() => (spritesOpen = false)}
        />
      {/if}
      {#if compareModesOpen && !paired && !importedBuffer}
        <StageModeCompare
          snapshots={compareSnapshots}
          activeMode={activeCompareMode}
          styleLabel={activeRenderStyle.label}
          {yawDeg}
          busy={compareBusy}
          onSelect={selectCompareMode}
          onRefresh={refreshCompareModes}
          onClose={() => (compareModesOpen = false)}
        />
      {/if}
      <StageViewPanel
        openSprites={() => {
          spritesInit = { angleSet: 'top-down-8', clip: 'walk', polishOpen: false };
          spritesOpen = true;
        }}
        openPolish2D={() => {
          const s = angleSetsFor('sprite').map((x) => x.id);
          spritesInit = {
            angleSet: s.includes(viewAngleSet) ? viewAngleSet : 'side-scroller',
            clip: liveClipFromAnimationState(animationState, pose) ?? 'idle',
            polishOpen: true,
          };
          spritesOpen = true;
        }}
        {aiPolish2DAvailable}
        {aiPolish2DStatus}
        bind:showAiPolish2D
        flying={!!flight}
        {canFly}
        fly={camInput.fly}
        leaveFlight={camInput.leaveFlight}
        resetFlight={() => flight?.reset()}
        {flightSteps}
        flightStep={camInput.flightStep}
        {yawDeg}
        {pitchDeg}
        {isFlat2D}
        {presentation}
        goToView={camInput.goToView}
        snapAvailable={illustrated}
        bind:angleSetId={viewAngleSet}
        bind:snapToViews
        paired={!!paired}
        imported={!!importedBuffer}
        tailAsideAvailable={illustrated && !paired && resolveBodyPlanDescriptor(palette).lowerBody === 'quadruped'}
        {showTailAside}
        toggleTailAside={() => (tailAside = !showTailAside)}
        flat2DCadence={effectiveCadence}
        {cadenceOverride}
        cycleCadence={() => {
          cadenceOverride =
            cadenceOverride === 'auto' ? 'smooth' : cadenceOverride === 'smooth' ? '24fps' : cadenceOverride === '24fps' ? '12fps' : 'auto';
        }}
        {exportBusy}
        {exportStatus}
        exportSpriteSheet2D={(setId) => {
          if (renderer && scene && camera && orthoCamera && rigCtrl.rig && !paired)
            void runExport('sheet2d', () =>
              exportStageSpriteSheet2D({
                setId,
                renderer: renderer!,
                scene: scene!,
                perspCam: camera!,
                orthoCam: orthoCamera!,
                rig: rigCtrl.rig!,
                palette,
                style: art,
                framingMode: flat2DFraming,
                renderStyle: flat2DStyle,
                cadenceOverride,
                showVitalsFx: flat2DShowVitals,
                playerLabel,
                hemiLight,
                keyLight,
                rimLight,
                fillLight,
                floorGroup: rigCtrl.floorGroup,
                shadowMesh: rigCtrl.shadow?.mesh ?? null,
                animationState,
                pose,
                showAiPolish2D,
                hydratedPolishRecords,
                drawingSeconds,
                makeupConfig,
                expressionOverride,
              }),
            );
        }}
        importVrm={handleImportVrm}
        useBuiltIn={() => {
          importedBuffer = null;
          importedName = null;
        }}
        exportGlb={() => {
          if (rigCtrl.rig) void runExport('glb', () => exportStageGlb({ rig: rigCtrl.rig!, camera, playerLabel }));
        }}
        exportAiKit={() => {
          if (renderer && scene && camera && rigCtrl.rig)
            void runExport('kit', () =>
              exportStageAiKit({ renderer: renderer!, scene: scene!, camera: camera!, rig: rigCtrl.rig!, playerLabel, visualSpec, palette }),
            );
        }}
        exportVideoSeq={() => {
          if (renderer && scene && camera && rigCtrl.rig)
            void runExport('seq', () => exportStageVideoSeq({ renderer: renderer!, scene: scene!, camera: camera!, rig: rigCtrl.rig!, playerLabel }));
        }}
        bind:flightSpeed
        bind:autoSpin
        bind:viewExportOpen
        bind:flat2DTiltUnlocked
        bind:flat2DFraming
        bind:flat2DShowVitals
        bind:flat2DShowSkeleton
        bind:passMode
        bind:mobileToolsOpen
        bind:compareModesOpen
      />
    {/if}
  </div>
{/if}

<style>
  .reference {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    overflow: hidden;
    pointer-events: none;
    border-right: 2px solid var(--sodium);
    box-sizing: border-box;
  }
  .reference img {
    height: 100%;
    width: auto;
    max-width: none;
    position: absolute;
    left: 0;
    top: 0;
  }
  .reviewing .rig3d-viewport {
    container-type: size;
  }
  .reviewing .reference img {
    width: 100cqw;
    height: 100cqh;
    object-fit: contain;
    background: #121521;
  }
  .rig3d-stage.reviewing {
    min-width: 0;
    max-width: 100%;
  }
  .rig3d-fallback-wrap {
    width: 100%;
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }
  .rig3d-stage {
    position: relative;
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 0.38rem;
  }
  .rig3d-viewport {
    position: relative;
    width: 100%;
    height: 17.5rem;
    flex: 1 1 auto;
    min-height: 220px;
    border-radius: var(--r-md, 10px);
    overflow: hidden;
    background: #121521;
    cursor: grab;
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
  }
  .rig3d-stage.compact .rig3d-viewport {
    height: 4.5rem;
  }
  .rig3d-viewport:active {
    cursor: grabbing;
  }
  .rig3d-viewport.sculpting {
    cursor: crosshair;
    touch-action: none;
  }
  .sculpt-marker {
    pointer-events: none;
    position: absolute;
    width: 1.3rem;
    height: 1.3rem;
    border-radius: 50%;
    border: 2px solid #ffcb64;
    box-shadow:
      0 0 0 1px #241b10,
      inset 0 0 0 1px #241b10;
    transform: translate(-50%, -50%);
    background: #ffba3036;
  }
  .rig3d-canvas-slot {
    position: relative;
    width: 100%;
    height: 100%;
    flex: 1 1 auto;
    min-height: 0;
  }
  .rig3d-canvas,
  .rig3d-overlay-2d {
    width: 100%;
    height: 100%;
    display: block;
  }
  .rig3d-overlay-2d {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .rig3d-canvas.hidden,
  .rig3d-overlay-2d.hidden,
  .pr-layer-meta {
    display: none;
  }
  @media (max-width: 820px) {
    .rig3d-viewport {
      height: clamp(11.5rem, 29dvh, 17.5rem);
    }
    .rig3d-stage.flat2d .rig3d-viewport {
      height: clamp(10.2rem, 24.5dvh, 15.5rem);
    }
    .rig3d-stage.compact .rig3d-viewport {
      height: 5rem;
    }
  }
  @media (max-width: 640px), (max-height: 450px) {
    .rig3d-stage:not(.compact) .rig3d-viewport {
      display: flex;
      flex-direction: column;
    }
    .rig3d-stage:not(.compact) .rig3d-canvas-slot {
      height: auto;
    }
  }
</style>
