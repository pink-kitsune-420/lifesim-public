<script lang="ts">
  import { useStudio } from '../lib/studio/session.svelte';
  import { resolveBodyPlanDescriptor } from '../lib/rig3d/body-plan';
  import {drawCast,visibleCast,type CastMember} from '../lib/rig2d/illustrated-cast';
  import type {Illustration} from '../lib/rig2d/illustration';
  import PortSection from './PortSection.svelte';
  import { readRims } from '../lib/rig2d/port-section';
  import { renderRig2DStage } from '../lib/rig2d';
  import { artStylePresets, isAdultHooksAllowed, resolveArtStyle, onOuterwearChange } from '@lifesim/bundled';
  import { subscribeRig3DModHooks, type Rig3DAnatomyLandmark } from '../lib/rig3d/mod-hooks';
  const editor = useStudio();
  import StudioClothing from './StudioClothing.svelte';
  let wardrobe = $state<StudioClothing>();
  let clothing = $state(false);
  let fabricEnabled = $state(typeof matchMedia !== 'function' || !matchMedia('(prefers-reduced-motion: reduce)').matches);
  import StudioSculpt from './StudioSculpt.svelte';
  import { skinPoint } from '../lib/rig3d/skin-pick';
  import type { SkinPoint } from '@lifesim/bundled';
  import { pickSurface } from '../lib/rig3d/studio-camera';
  import { timed } from '../lib/studio/profile';
  let tool = $state<StudioSculpt>();
  let sculpting = $state(false);
  let marker = $state<HTMLDivElement>();

  import { measure, profileUploads } from '../lib/studio/profile';
  import { createGhostStage } from '../lib/rig3d/ghost-stage';
  import { createStageShadow } from '../lib/rig3d/stage-shadow';
  import { createPairPreview } from '../lib/rig3d/pair-preview';
  import type { PairSession } from '../lib/studio/pair-session.svelte';
  import { onDestroy, onMount, tick, untrack } from 'svelte';
  import * as THREE from 'three';
  import { createFreeCamera } from '../lib/rig3d/free-camera';
  import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
  import { onEditionChange, gradeHex, type CharacterVisualSpec, type MakeupConfig, type RigPalette, type SkeletonPose } from '@lifesim/bundled';
  import { chooseArtStyle, currentArtStyle } from '../lib/art-style.svelte';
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
    beginFlatAnimeScenePass,
    FLAT_ANIME_UNIFORMS,
    FlatAnimeLineartPass,
    FLAT_2D_STYLE_OPTIONS,
    isPixelShaderStyle,
    resolveEffectiveFlat2DStyle,
    resolveStyleProfile,
    resolveStudioLighting,
    viewHeightAt,
    type AnatomyTelemetry,
    type Flat2DRenderStyle,
    type FullAnimationInput,
    type FurnitureId,
    type HumanoidJointKey,
    type InteriorCameraController,
    type InteriorCameraState,
    type OralAnimationInput,
    type Rig3DInspectionController,
    type Rig3DInspectionSettings,
    type RenderPassMode,
    type Rig3DInspectionPass,
    type ScreenJoint2D,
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
  import {
    applyChibiProportionsTemporary,
    applyPixelArtPass,
    exportFlatAnimeSpriteSheetZip,
    orthoMetresPerPixel,
    pixelArtTargetHeight,
    renderFlatAnimeHudOverlay2D,
    renderFlatAnimeOverlay2D,
    syncOrthoCameraDirect,
    syncOrthoCameraFromPerspective,
    zoomOrthoTowardCursor,
    type Flat2DCadence,
    type Flat2DFramingMode,
  } from '../lib/rig2d';
  import { studioPixelRatio, parseStudioView, type StudioView } from '../lib/rig3d/studio-review';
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
    /** Camera framings to offer in the Frame row (see lib/studio/framing.ts); picking one calls onMatchCamera. */
    framings?: readonly import('../lib/studio/framing').Framing[];
    onPausePreview?: () => void;
    onSkinPoint?: (point?:SkinPoint)=>void;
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
    /** Anatomy cost readout (T-2531), about twice a second: rig stats with the renderer's draw calls filled in. */
    /** `quality` is the torso skin's mesh quality, re-measured only after the skin is rebuilt (T-2546). */
    onAnatomyStats?: (stats: Rig3DAnatomyFrameStats, detail: Rig3DDetailState | null, quality: MeshQualityReport | null) => void;
    initialYawDeg?: number;
    initialPitchDeg?: number;
    initialZoom?: number;
  } = $props();

  const art = $derived(currentArtStyle());
  const artChoices = artStylePresets();
  let lookOpen = $state(false);

  let canvasEl = $state<HTMLCanvasElement | null>(null);
  let overlay2DCanvasEl = $state<HTMLCanvasElement | null>(null);
  let openPoseCanvasEl = $state<HTMLCanvasElement | null>(null);
  let fileInputEl = $state<HTMLInputElement | null>(null);

  let section = $state<PortSection>();
  let sectionOpen = $state(false);
  let rendererKind = $state<'3d' | '2d' | 'drawing'>('3d');
  let flat2DStyle = $state<Flat2DRenderStyle>('auto');
  let flat2DFraming = $state<Flat2DFramingMode>('auto');
  let flat2DCadence = $state<Flat2DCadence>('smooth');
  let flat2DTiltUnlocked = $state(true);
  let flat2DShowVitals = $state(true);
  let flat2DShowSkeleton = $state(false);
  let tailAside = $state<boolean | undefined>();
  const showTailAside = $derived(tailAside ?? (cameraMode==='rear' || cameraMode==='perineal' || cameraMode.startsWith('port-')));
  let webglFailed = $state(false);
  let passMode = $state<RenderPassMode | Rig3DInspectionPass>('color');
  let inspectMat: Record<Rig3DInspectionPass, THREE.Material> | null = null;
  let liveYaw = untrack(() => initialYawDeg);
  let livePitch = untrack(() => initialPitchDeg);
  let liveZoom = untrack(() => initialZoom);
  let livePanX = 0;
  let livePanY = 0;
  let lastCameraUiSyncMs = 0;

  let yawDeg = $state(untrack(() => initialYawDeg));
  let pitchDeg = $state(untrack(() => initialPitchDeg));
  let zoom = $state(untrack(() => initialZoom));
  let autoSpin = $state(false);
  let importedName = $state<string | null>(null);
  let importedBuffer = $state<ArrayBuffer | null>(null);
  let exportBusy = $state<string | null>(null);
  let exportStatus = $state<string | null>(null);
  let mobileToolsOpen = $state(false);
  let viewExportOpen = $state(false);
  let touchBrushPainting = false;
  let lastBrushMs = 0;

  type ProjectedLandmark = {
    id: string;
    label: string;
    latin?: string;
    summary: string;
    sx: number;
    sy: number;
    ly: number;
    side: -1 | 1;
  };
  let anatomyLabelMode = $state<'off' | 'hover' | 'all'>('hover');
  let hasAnatomyLandmarks = $state(false);
  let pointerHover = $state<{ x: number; y: number } | null>(null);
  let viewportW = $state(480);
  let viewportH = $state(360);
  let projectedLandmarks = $state.raw<ProjectedLandmark[]>([]);
  let lastProjCache: ProjectedLandmark[] = [];
  const hoveredLandmark = $derived.by(() => {
    if (anatomyLabelMode === 'off' || !pointerHover || dragging || sculpting || clothing || touchToolMode) return null;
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
  function cycleAnatomyLabelMode() {
    anatomyLabelMode = anatomyLabelMode === 'off' ? 'hover' : anatomyLabelMode === 'hover' ? 'all' : 'off';
    if (anatomyLabelMode === 'off') projectedLandmarks = lastProjCache = [];
  }

  const activePointers = new Map<number, { x: number; y: number }>();
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let pinchStartDist = 0;
  let lastPinchDist = 0;
  let pinchActivated = false;
  let touchVelYaw = 0;
  let touchVelPitch = 0;
  let lastTouchMoveMs = 0;
  let pointerDownX = 0;
  let pointerDownY = 0;
  let lastTapMs = 0;
  let lastMidX = 0;
  let lastMidY = 0;
  let postPinchIgnoreUntil = 0;
  let touchNavMode = $state<'orbit' | 'pan'>('orbit');
  let mousePanning = false;
  let lastPointerType = $state('mouse');
  let panY = $state(0);
  let panX = $state(0);

  let cachedCw = 0;
  let cachedCh = 0;
  let cachedRectW = 0;
  let cachedRectH = 0;
  let cachedLeft = 0;
  let cachedTop = 0;
  let canvasResizeObserver: ResizeObserver | null = null;
  function syncCachedRect() {
    if (!canvasEl) return;
    const rect = canvasEl.getBoundingClientRect();
    cachedLeft = rect.left;
    cachedTop = rect.top;
    cachedRectW = rect.width;
    cachedRectH = rect.height;
    cachedCw = Math.max(240, Math.round(rect.width));
    cachedCh = Math.max(220, Math.round(rect.height));
  }
  function getCanvasBounds() {
    if (!cachedCw || !cachedRectW) syncCachedRect();
    return {
      left: cachedLeft,
      top: cachedTop,
      width: cachedRectW || 360,
      height: cachedRectH || 340,
      cw: cachedCw || 360,
      ch: cachedCh || 340,
    };
  }
  function syncCameraUiState(force = false) {
    const now = performance.now();
    if (!force && now - lastCameraUiSyncMs < 100) return;
    lastCameraUiSyncMs = now;
    // The preset effect calls this too. Reading the UI values here would
    // subscribe it to orbit changes and reset the camera after each drag.
    yawDeg = liveYaw;
    pitchDeg = livePitch;
    zoom = liveZoom;
    panX = livePanX;
    panY = livePanY;
  }
  let cachedBackdropHex = '';
  const cachedBackdropColor = new THREE.Color('#121521');
  function getBackdropColor(hex: string): THREE.Color {
    if (cachedBackdropHex !== hex) {
      cachedBackdropHex = hex;
      cachedBackdropColor.set(hex);
    }
    return cachedBackdropColor;
  }
  /** Orbit centre picked by double-click (world space); null = the framing preset's own target. */
  let focusPoint = $state<THREE.Vector3 | null>(null);
  /** Camera distance to its target on the last frame, for pan/zoom scaling and the near plane. */
  let lastCamDist = 1;
  let lastOrthoWorldHeight = 1.8;
  let viewportEl = $state<HTMLDivElement | null>(null);
  const coarsePointer = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

  // Non-reactive Three.js runtime state
  const ghosts = createGhostStage();
  let renderer: THREE.WebGLRenderer | null = null;
  let flatLineartPass: FlatAnimeLineartPass | null = null;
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
  let orthoCamera: THREE.OrthographicCamera | null = null;
  let rig: Rig3DInstance | null = null;
  let inspectionController: Rig3DInspectionController | null = null;
  let interiorController: InteriorCameraController | null = null;
  let inspectionSignature = '';
  let interiorSignature = '';
  let floorGroup: THREE.Group | null = null;
  let shadow: ReturnType<typeof createStageShadow> | undefined;
  let rafId = 0;
  let startMs = 0;
  let prevMs = 0;
  let stepAccumSec = 0;
  let drawingSeconds=0;
  function paintDrawing(surface:HTMLCanvasElement,cw:number,ch:number,paint:(ctx:CanvasRenderingContext2D,style:Illustration)=>void){
    const dpr=Math.min(window.devicePixelRatio||1,2);
    const w=Math.max(1,Math.round(cw*dpr)), h=Math.max(1,Math.round(ch*dpr));
    if(surface.width!==w || surface.height!==h){surface.width=w; surface.height=h;}
    const ctx=surface.getContext('2d')!;
    const shader=resolveEffectiveFlat2DStyle(flat2DStyle,resolveStyleProfile(art.render));
    const pixels=isPixelShaderStyle(shader);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    paint(ctx,pixels?'pixel':shader==='drawn-anime'?'ink':shader==='watercolor'?'paint':shader==='comic-halftone'?'paper':'cel');
    ctx.resetTransform();
    if(pixels){
      const preset=shader==='pixel-modern'?'modern':'retro';
      applyPixelArtPass(surface,surface,{preset,targetHeight:pixelArtTargetHeight(preset,flat2DFraming),transparent:false});
    }
  }
  let steppedElapsedSec = 0;
  let lastTelemetryMs = 0;
  let lastDetailFocusMs = 0;
  let lastAnatomyStatsMs = 0;
  let qualityRig: unknown = null;
  let qualityRebuilds = -1;
  let qualityContacts = false;
  let lastQuality: MeshQualityReport | null = null;
  let disposed = false;

  const is2DFallback = $derived(webglFailed);
  const illustrated = $derived.by(() => rendererKind === 'drawing' && !importedBuffer);
  const isFlat2D = $derived((rendererKind === '2d' || illustrated) && !webglFailed);
  const isPixelShaderActive = $derived(isPixelShaderStyle(flat2DStyle));
  const activeShaderOption = $derived(FLAT_2D_STYLE_OPTIONS.find((s) => s.id === flat2DStyle) ?? FLAT_2D_STYLE_OPTIONS[0]!);

  function clearOverlay2D() {
    if (!overlay2DCanvasEl) return;
    const ctx = overlay2DCanvasEl.getContext('2d');
    if (ctx && overlay2DCanvasEl.width && overlay2DCanvasEl.height) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, overlay2DCanvasEl.width, overlay2DCanvasEl.height);
    }
  }

  function paintOverlay2D(
    cw: number,
    ch: number,
    joints2D: Partial<Record<HumanoidJointKey, ScreenJoint2D>>,
    elapsedSec: number,
    effPitchDeg: number,
  ) {
    if (!overlay2DCanvasEl) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(1, Math.round(cw * dpr));
    const targetH = Math.max(1, Math.round(ch * dpr));
    if (overlay2DCanvasEl.width !== targetW || overlay2DCanvasEl.height !== targetH) {
      overlay2DCanvasEl.width = targetW;
      overlay2DCanvasEl.height = targetH;
    }
    const ctx = overlay2DCanvasEl.getContext('2d');
    if (!ctx) return;
    const effectiveStyle = resolveEffectiveFlat2DStyle(flat2DStyle, resolveStyleProfile(art.render));
    const pixelMode = isPixelShaderStyle(effectiveStyle);
    const overlayOpts = {
      width: cw,
      height: ch,
      palette,
      joints2D,
      elapsedSeconds: elapsedSec,
      yawDeg: liveYaw,
      pitchDeg: effPitchDeg,
      framingMode: flat2DFraming,
      showVitalsFx: flat2DShowVitals,
      showSkeleton: flat2DShowSkeleton,
      showGroundShadow: true,
      renderStyle: effectiveStyle,
      skipHudOverlays: pixelMode,
      playerLabel,
      style: art,
      animationState,
    };
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderFlatAnimeOverlay2D(ctx, overlayOpts);
    if (pixelMode && canvasEl) {
      const preset = effectiveStyle === 'pixel-modern' ? 'modern' : 'retro';
      applyPixelArtPass(canvasEl, overlay2DCanvasEl, {
        preset,
        targetHeight: pixelArtTargetHeight(preset, flat2DFraming),
        overlayCanvas: overlay2DCanvasEl,
        transparent: false,
      });
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderFlatAnimeHudOverlay2D(ctx, overlayOpts);
    }
  }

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
    for (const r of retiredRigs.splice(0)) {
      const finish = measure('retired rig disposal');
      r.dispose();
      finish();
    }
  };
  /**
   * Palette of the rig on screen, to tell what changed: without customAnatomy (that one may change live) and without the
   * 2D body layers derived from it, which the 3D rig never reads.
   */
  // Registration changes can invalidate an otherwise identical palette.
  let hooksChanged = false;
  onMount(() =>
    onOuterwearChange(() => {
      rig?.dressing?.cancel();
      rig?.adjustments?.cancel();
      hooksChanged = true;
      requestRebuild();
    }),
  );
  onMount(() =>
    subscribeRig3DModHooks(() => {
      hooksChanged = true;
      requestRebuild();
    }),
  );
  onMount(() =>
    onEditionChange(() => {
      hooksChanged = true;
      requestRebuild();
    }),
  );
  let builtSignature = '';
  let builtCustomSignature = '';
  let builtArtId = '';
  let builtImport: ArrayBuffer | null = null;

  function customSignature(pal: RigPalette) {
    const entries = Object.entries(pal.customAnatomy ?? {});
    const skipAdult = pal.dressState !== 'uncensored';
    return JSON.stringify(
      entries.filter(([id]) => {
        if (skipAdult && (id.startsWith('adult.') || editor?.registry.get(id)?.private)) return false;
        if (!editor) return true;
        const systems = editor.registry.get(id)?.affects;
        return !systems?.length || systems.some((system) => system !== 'ui');
      }),
    );
  }
  const paletteSignature = (pal: RigPalette) =>
    JSON.stringify({
      ...pal,
      customAnatomy: undefined,
      customBodyLayers: undefined,
      fingernails: undefined,
      toenails: undefined,
      expression: undefined,
      exertionPct: undefined,
      makeupConfig: undefined,
      oralState: undefined,
    });
  const sameRigInputs = () =>
    !!rig && !hooksChanged && art.id === builtArtId && importedBuffer === builtImport && paletteSignature(palette) === builtSignature;

  /** Palette of the rig on screen without the fields previewPalette() can show live. */
  // A jacket and its inner shirt have identical fitted topology on either
  // side of a layer change. Compare the original colors behind the 2D fallback.
  const handleSignature = (pal: RigPalette) =>
    paletteSignature({
      ...pal,
      garmentAdjustments: undefined,
      stowedJacket: undefined,
      topStyle: pal.stowedJacket?.style ?? pal.topStyle,
      topLayer: pal.stowedJacket ? undefined : pal.topLayer,
      top: pal.stowedJacket?.color ?? pal.top,
      topAccent: pal.stowedJacket?.accent ?? pal.topAccent,
    });
  let builtHandleSignature = '';
  let builtFitSignature = '';
  const fitSignature = (pal: RigPalette) => paletteSignature({ ...pal, garmentEasePct: undefined, garmentDrapePct: undefined });
  let builtPreviewSignature = '';
  /** The rig shows a live preview (chest size) that differs from its build: the settle builds it for real. */
  let previewed = false;
  const fitScope = {};
  const previewSignature = (pal: RigPalette) =>
    JSON.stringify({
      ...pal,
      customAnatomy: undefined,
      customBodyLayers: undefined,
      fingernails: undefined,
      toenails: undefined,
      expression: undefined,
      exertionPct: undefined,
      makeupConfig: undefined,
      oralState: undefined,
      chestScale: undefined,
      chestContourPct: undefined,
      pectoralPct: undefined,
      bellySoftnessPct: undefined,
      abdominalPct: undefined,
      ribDepthPct: undefined,
      ribWidthPct: undefined,
    });

  const enterLiveDraft = () => {
    // Draft mode at the current preset: nothing to re-plan now; attachments put off their region changes until the
    // settle ends the draft, and the skin is re-planned once.
    if (rig?.getDetailState && !rig.getDetailState().override) rig.setDetailPreset?.(getActiveAnatomyDetail());
  };

  let sliderPointer: number | null = null;
  let pendingInput = false;
  let frameCostMs = 16;
  let dragRatio: number | null = null;
  const scheduler = createRebuildScheduler({
    dragging: () => sliderPointer !== null,
    settleMs: SETTLE_MS,
    unchanged: () => !previewed && sameRigInputs() && customSignature(palette) === builtCustomSignature,
    applyLive: () => {
      if (!rig || hooksChanged || art.id !== builtArtId || importedBuffer !== builtImport) return false;
      if (!previewed && paletteSignature(palette) === builtSignature) {
        if (!rig.setCustomAnatomy?.(palette.customAnatomy)) return false;
        builtCustomSignature = customSignature(palette);
        enterLiveDraft();
        return true;
      }
      if (
        !previewed &&
        (rig.dressing || rig.adjustments) &&
        handleSignature(palette) === builtHandleSignature &&
        customSignature(palette) === builtCustomSignature
      ) {
        const values = palette.stowedJacket?.handles ?? palette.garmentAdjustments ?? {};
        if (rig.dressing && (palette.stowedJacket || rig.dressing.stowed)) {
          if (!timed('jacket layer', () => rig?.syncJacket?.(!!palette.stowedJacket, values))) return false;
        } else if (!timed('garment adjustment', () => rig?.adjustments?.set(values))) return false;
        builtSignature = paletteSignature(palette);
        builtFitSignature = fitSignature(palette);
        builtPreviewSignature = previewSignature(palette);
        return true;
      }
      // The refit is already final quality. Keep the pose, springs and rig
      // identity through preview, cancellation, undo and release.
      if (
        !previewed &&
        fitSignature(palette) === builtFitSignature &&
        customSignature(palette) === builtCustomSignature &&
        rig.refitGarments?.(palette.garmentEasePct ?? 0, palette.garmentDrapePct ?? 0)
      ) {
        builtHandleSignature = handleSignature(palette);
        builtSignature = paletteSignature(palette);
        builtPreviewSignature = previewSignature(palette);
        return true;
      }
      // Body proportions the rig can preview (chest size): deform it live and build once the slider is let go.
      if (previewSignature(palette) !== builtPreviewSignature || !rig.previewPalette?.(palette)) return false;
      builtCustomSignature = customSignature(palette);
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
    if (disposed) return;
    measure('update requests')();
    // Range events can arrive much faster than frames. The live path also
    // does CPU work, so only hand it the most recent palette before drawing.
    if (sliderPointer !== null && rig && !importedBuffer) pendingInput = true;
    else scheduler.request();
  }

  let exchangeOwner: string | undefined;
  async function rebuildRig(draft = false) {
    if (!scene || !camera || is2DFallback || disposed) return;
    const currentArt = art;
    applyStudioLighting(currentArt.render);
    const pal = palette;
    const endBuild = measure(draft ? 'draft build' : 'full build');
    const oldRig = rig;
    const oldDetail = oldRig?.getDetailState?.();
    const owner = JSON.stringify([pal.actorId, pal.speciesModel, pal.age, pal.lungType, pal.pumpType, pal.internalOrganOverride, pal.biology]);
    const options: Rig3DBuildOptions = {
      previousCirculation: pal.exchangeModel === 'dynamic' && owner === exchangeOwner
        ? oldRig?.getAnatomyTelemetry?.()?.circulatory : undefined,
      fitScope,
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
        if (disposed || buffer !== importedBuffer) return;
        importedBuffer = null;
        importedName = null;
        nextRig = buildProceduralAnimeRig(pal, currentArt.render, options);
      }
    } else {
      nextRig = buildProceduralAnimeRig(pal, currentArt.render, options);
    }

    if (
      disposed ||
      !scene ||
      (buffer && importedBuffer && (buffer !== importedBuffer || pal !== palette || currentArt.id !== art.id)) ||
      (buffer && !importedBuffer && nextRig.kind !== 'procedural')
    ) {
      nextRig.dispose();
      return;
    }

    // Swap: the old rig was drawn until now; dispose it only after the new one is in the scene.
    interiorController?.dispose();
    interiorController = null;
    inspectionController?.dispose();
    inspectionController = null;
    inspectionSignature = '';
    interiorSignature = '';
    wardrobe?.cancel();
    exchangeOwner = owner;
    rig = nextRig;
    if (paired) rig.root.visible = false;
    hooksChanged = false;
    builtHandleSignature = handleSignature(pal);
    builtSignature = paletteSignature(pal);
    builtFitSignature = fitSignature(pal);
    builtPreviewSignature = previewSignature(pal);
    previewed = false;
    builtCustomSignature = customSignature(pal);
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
    nextRig.applyPose(pose);
    endBuild();
    if (expressionOverride) nextRig.setExpression?.(expressionOverride);
    if (oralState) nextRig.setOralState?.(oralState);
    // Alignment sets the furniture's default loop, including idle on the
    // floor. Restore the selected motion last so edits keep the current pose.
    if (furnitureId) alignRigToFurniture(nextRig, furnitureId);
    if (animationState) nextRig.setAnimationState?.(animationState);
    nextRig.setNailFinishes?.(palette);
    if (makeupConfig) nextRig.setMakeup?.(makeupConfig);
    if (playback) nextRig.setPlayback?.(playback);
    if (debugOverlay) nextRig.setDebugOverlay?.(debugOverlay);

    // The floor never changes: built once and kept across rebuilds.
    if (!floorGroup) {
      floorGroup = buildFloorStage('#f5b942');
      scene.add(floorGroup);
      if (reviewMode === 'lab') {
        shadow = createStageShadow();
        scene.add(shadow.mesh);
      }
    }
    // An imported model loads asynchronously: if the palette moved on meanwhile, build again with the latest.
    if (paletteSignature(palette) !== builtSignature || art.id !== builtArtId) requestRebuild();
  }

  function disposeFloor() {
    shadow?.dispose();
    shadow = undefined;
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

  function sizeViewport(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, desiredNear: number) {
    const { cw, ch } = getCanvasBounds();
    const full = dragRatio ?? studioPixelRatio(window.devicePixelRatio);
    const pixelRatio = paired?.session.nativePlayback && !paired.session.paused ? Math.min(full, Math.max(1, window.devicePixelRatio)) : full;
    const sizeChanged =
      !!canvasEl &&
      (renderer.getPixelRatio() !== pixelRatio ||
        canvasEl.width !== Math.floor(cw * pixelRatio) ||
        canvasEl.height !== Math.floor(ch * pixelRatio));
    if (sizeChanged && canvasEl) {
      renderer.setDrawingBufferSize(cw, ch, pixelRatio);
    }
    const aspect = cw / ch;
    const nearChanged = Math.abs(camera.near - desiredNear) > desiredNear * 0.15;
    const aspectChanged = Math.abs(camera.aspect - aspect) > 1e-4;
    if (sizeChanged || nearChanged || aspectChanged) {
      camera.aspect = aspect;
      camera.near = desiredNear;
      camera.updateProjectionMatrix();
    }
    return { cw, ch };
  }

  let paired = $state.raw<{
    session: PairSession;
    palettes: [RigPalette, RigPalette, ...RigPalette[]];
    preview: ReturnType<typeof createPairPreview>;
    cast: WeakMap<THREE.Object3D,CastMember>;
    intervals: number[];
    elapsed: number;
    drawn?: string;
    view: StudioView;
    spin: boolean;
    started: number;
    last: number;
    inspectionCtrl: Rig3DInspectionController;
    inspectionSig: string;
  } | null>(null);
  export function startPair(session: PairSession, palettes: [RigPalette, RigPalette, ...RigPalette[]]) {
    if (paired || disposed || !scene || !renderer || !rig || is2DFallback || importedBuffer || exportBusy)
      throw Error('Choose the built-in 3D rig and wait for the preview to load.');
    const style = session.figures ? resolveArtStyle('soft-anime-cel').render : art.render;
    const cast=new WeakMap<THREE.Object3D,CastMember>();
    const preview = createPairPreview(palettes, (p) => {
      const actor=buildProceduralAnimeRig(p,style);
      cast.set(actor.root,{rig:actor,palette:p});
      return actor;
    }, session.figures);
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
      view: readView(),
      spin: autoSpin,
      started: performance.now(),
      last: -Infinity,
      inspectionCtrl,
      inspectionSig: '',
    };
    scene.add(preview.group);
    rig.root.visible = false;
    passMode = 'color';
    resetOrbit();
    prevMs = 0;
  }
  export function stopPair() {
    if (!paired) return;
    const { preview, view, spin, started, inspectionCtrl } = paired;
    paired = null;
    inspectionCtrl.dispose();
    preview.dispose();
    if (rig) rig.root.visible = true;
    applyView(view);
    autoSpin = spin;
    startMs += performance.now() - started;
    prevMs = 0;
  }
  function renderFrame(nowMs: number) {
    if (disposed) return;
    rafId = requestAnimationFrame(renderFrame);
    drawFrame(nowMs);
  }
  function drawFrame(nowMs: number) {
    if (disposed) return;
    if (!renderer || !scene || !camera || !rig || is2DFallback) {
      disposeRetiredRigs();
      return;
    }

    if (pendingInput) {
      pendingInput = false;
      dragRatio ??= studioPixelRatio(window.devicePixelRatio, frameCostMs);
      scheduler.request();
    }
    const frameMs = nowMs - prevMs;
    if (prevMs && dragRatio === null && frameMs > 0 && frameMs < 250) frameCostMs += 0.18 * (frameMs - frameCostMs);
    const dt = prevMs ? Math.min(0.05, (nowMs - prevMs) / 1000) : 1 / 60;
    prevMs = nowMs;
    const elapsed = (nowMs - startMs) / 1000;

    // Optional stepped 12/24 FPS anime motion cadence in 2D mode while camera drag/inertia remains 60 FPS
    let stepDt = dt;
    if (isFlat2D && flat2DCadence !== 'smooth') {
      const stepInterval = flat2DCadence === '12fps' ? 1 / 12 : 1 / 24;
      stepAccumSec += dt;
      if (stepAccumSec >= stepInterval) {
        stepDt = Math.floor(stepAccumSec / stepInterval) * stepInterval;
        stepAccumSec -= stepDt;
        steppedElapsedSec += stepDt;
      } else {
        stepDt = 0;
      }
    } else {
      stepAccumSec = 0;
      steppedElapsedSec = elapsed;
    }
    const animElapsed = isFlat2D && flat2DCadence !== 'smooth' ? steppedElapsedSec : elapsed;

    if (autoSpin && !dragging) {
      liveYaw = (liveYaw + dt * 36) % 360;
      touchVelYaw = 0;
      touchVelPitch = 0;
      syncCameraUiState(false);
    } else if (!dragging && activePointers.size === 0 && (Math.abs(touchVelYaw) > 0.4 || Math.abs(touchVelPitch) > 0.4)) {
      liveYaw = (liveYaw + touchVelYaw * dt + 360) % 360;
      if (!isFlat2D || flat2DTiltUnlocked || cameraMode.startsWith('port-') || cameraMode === 'perineal') {
        livePitch = clampPitchDeg(livePitch + touchVelPitch * dt);
      } else {
        touchVelPitch = 0;
      }
      const decay = Math.exp(-8.5 * dt);
      touchVelYaw *= decay;
      touchVelPitch *= decay;
      const stopped = Math.abs(touchVelYaw) <= 0.4 && Math.abs(touchVelPitch) <= 0.4;
      if (Math.abs(touchVelYaw) <= 0.4) touchVelYaw = 0;
      if (Math.abs(touchVelPitch) <= 0.4) touchVelPitch = 0;
      syncCameraUiState(stopped);
    }

    if (paired) {
      if (shadow) shadow.mesh.visible = false;
      const { session, preview } = paired;
      session.advance(stepDt);
      const previousRoster = preview.rosterVersion();
      const { center, braced, reading, incomplete, seconds, frame, extraMm, unresolved, swept, reachMm, gestureIssue, status, support, reachGapMm } = preview.step(
        session,
        stepDt,
      );
      if (previousRoster !== preview.rosterVersion()) session.rosterVersion++;
      if (floorGroup) floorGroup.visible = !braced && !isFlat2D;
      if (!session.showPerformance || session.paused || !frameMs || frameMs >= 1000) {
        paired.intervals.length = 0;
        paired.elapsed = 0;
        if (session.fps) session.fps = 0;
      } else if (frameMs > 0) {
        paired.elapsed += frameMs;
        paired.intervals.push(frameMs);
        if (paired.elapsed >= 1000) {
          session.fps = (1000 * paired.intervals.length) / paired.elapsed;
          paired.intervals.sort((a, b) => a - b);
          session.p95 = paired.intervals[Math.ceil(0.95 * paired.intervals.length) - 1]!;
          paired.intervals.length = 0;
          paired.elapsed = 0;
        }
      }
      if (swept) session.swept = true;
      if (session.gestureIssue !== gestureIssue) session.gestureIssue = gestureIssue;
      if (session.status !== status) session.status = status;
      if (session.paused || nowMs - paired.last >= 150 || session.unresolved !== unresolved) {
        paired.last = nowMs;
        session.incomplete = incomplete;
        session.reading = reading;
        session.seconds = seconds;
        session.extraMm = extraMm;
        session.unresolved = unresolved;
        session.reachMm = reachMm;
        session.reachGapMm = reachGapMm;
        session.support = support;
      }
      const { cw, ch } = sizeViewport(renderer, camera, 0.03);
      const nextPairInsp: Rig3DInspectionSettings = {
        cutaway: inspection?.cutaway ?? false,
        cutawayAngleDeg: inspection?.cutawayAngleDeg ?? 0,
        cutawayConstant: inspection?.cutawayConstant ?? 0,
        xray: inspection?.xray ?? false,
        xrayOpacity: inspection?.xrayOpacity ?? 0.22,
        measurementOverlay: false,
      };
      const nextPairInspSig = `${!!nextPairInsp.cutaway}|${nextPairInsp.cutawayAngleDeg}|${nextPairInsp.cutawayConstant}|${!!nextPairInsp.xray}|${nextPairInsp.xrayOpacity}|${!!inspection?.probeLight}`;
      if (nextPairInspSig !== paired.inspectionSig) {
        paired.inspectionSig = nextPairInspSig;
        paired.inspectionCtrl.setSettings(nextPairInsp);
        preview.setInspectionVisibility?.({
          xray: !!nextPairInsp.xray,
          cutaway: !!nextPairInsp.cutaway,
          interiorPortId: null,
          probeLight: !!inspection?.probeLight,
        });
      }
      // A paused, unchanged pose can keep its composited frame. Editing,
      // orbit, auto-spin and resize must still work while paused.
      const signature = session.paused
        ? [
            frame,
            cw,
            ch,
            renderer.getPixelRatio(),
            liveYaw,
            livePitch,
            liveZoom,
            livePanX,
            livePanY,
            focusPoint?.x,
            focusPoint?.y,
            focusPoint?.z,
            art.id,
            rendererKind,
            flat2DStyle,
            flat2DTiltUnlocked,
            flat2DShowSkeleton,
            nextPairInspSig,
          ].join('/')
        : undefined;
      if(section) section.paintCast(visibleCast(preview.group,paired.cast));
      if (signature && paired.drawn === signature) return;
      paired.drawn = signature;
      const lift = Number(session.values['pair.y'] ?? 0) / 1000;
      const activeCount = session.actorCount === 4 ? 4 : session.actorCount === 3 ? 3 : 2;
      const scaleA = Math.max(0.08, Math.min(6, session.scaleA ?? 1));
      const scaleB = Math.max(0.08, Math.min(6, session.scaleB ?? 1));
      const pairX = Number(session.values['pair.x'] ?? 0) / 1000;
      const pairZ = Number(session.values['pair.z'] ?? 0) / 1000;
      let minX = Math.min(-pairX / 2 - 0.25 * scaleA, pairX / 2 - 0.25 * scaleB);
      let maxX = Math.max(-pairX / 2 + 0.25 * scaleA, pairX / 2 + 0.25 * scaleB);
      let minZ = Math.min(-pairZ / 2 - 0.25 * scaleA, pairZ / 2 - 0.25 * scaleB);
      let maxZ = Math.max(-pairZ / 2 + 0.25 * scaleA, pairZ / 2 + 0.25 * scaleB);
      const [heightA = 1.75, heightB = 1.75] = preview.standingHeights;
      const tall = Math.max(heightA * scaleA, heightB * scaleB);
      let maxY = Math.max(1.75 * scaleA, lift + 1.75 * scaleB, heightA * scaleA, lift + heightB * scaleB);
      if (activeCount > 2 && session.extraActors?.length) {
        for (const ext of session.extraActors.slice(0, activeCount - 2)) {
          const ex = (ext.x ?? 0) / 1000;
          const ey = (ext.y ?? 0) / 1000;
          const ez = (ext.z ?? 0) / 1000;
          const es = Math.max(0.08, Math.min(6, ext.scale ?? 1));
          minX = Math.min(minX, ex - 0.3 * es);
          maxX = Math.max(maxX, ex + 0.3 * es);
          minZ = Math.min(minZ, ez - 0.3 * es);
          maxZ = Math.max(maxZ, ez + 0.3 * es);
          maxY = Math.max(maxY, ey + 1.75 * es);
        }
      }
      // The six radial arms extend beyond the standard shoulder box.
      for (const [i, radius] of preview.tentacleRadii.entries()) {
        if (!radius) continue;
        const sign = i === 0 ? -1 : 1;
        const r = radius * (i === 0 ? scaleA : scaleB);
        minX = Math.min(minX, (sign * pairX) / 2 - r);
        maxX = Math.max(maxX, (sign * pairX) / 2 + r);
        minZ = Math.min(minZ, (sign * pairZ) / 2 - r);
        maxZ = Math.max(maxZ, (sign * pairZ) / 2 + r);
      }
      const midX = (minX + maxX) * 0.5;
      const midZ = (minZ + maxZ) * 0.5;
      const midY = Math.max(0.45, maxY * 0.5);
      const target =
        focusPoint?.clone() ??
        new THREE.Vector3(midX, activeCount > 2 ? midY : Math.max(0.9, tall * 0.5) + (braced ? Math.min(0, lift) : lift / 2), midZ);
      if (!focusPoint) target.add(center);
      const effPairPitch = isFlat2D && !flat2DTiltUnlocked ? 0 : livePitch;
      const yaw = THREE.MathUtils.degToRad(liveYaw),
        pitch = THREE.MathUtils.degToRad(effPairPitch);
      // Camera-aligned pan in Pair mode (matches single-actor mode from front, side, back, and steep angles).
      if (livePanX) {
        target.x += Math.cos(yaw) * livePanX;
        target.z -= Math.sin(yaw) * livePanX;
      }
      if (livePanY) {
        const sinP = Math.sin(pitch);
        target.x -= Math.sin(yaw) * sinP * livePanY;
        target.y += Math.cos(pitch) * livePanY;
        target.z -= Math.cos(yaw) * sinP * livePanY;
      }
      const spanX = Math.max(1.1, maxX - minX + 0.45);
      const spanZ = Math.max(0.45, maxZ - minZ + 0.35);
      const halfWidth = spanX * 0.5;
      const halfDepth = spanZ * 0.5;
      const spanY = Math.max(1.08 + Math.abs(lift) / 2, maxY * 0.58);
      const distance = (Math.max(spanY, halfWidth / camera.aspect) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) + halfDepth) / liveZoom;
      lastCamDist = Math.max(0.01, distance);
      camera.position.setFromSphericalCoords(distance, Math.PI / 2 - pitch, yaw).add(target);
      camera.lookAt(target);
      const finish = measure('pair render submission');
      if(illustrated && overlay2DCanvasEl && passMode==='color'){
        const cast=visibleCast(preview.group,paired.cast);
        lastOrthoWorldHeight=viewHeightAt(distance,camera.fov);
        paintDrawing(overlay2DCanvasEl,cw,ch,(ctx,illustration)=>drawCast(ctx,cast,{
          width:cw,height:ch,worldHeight:lastOrthoWorldHeight,target,yaw,pose,
          style:art,elapsedSeconds:seconds,illustration,
        }));
      } else if (isFlat2D && orthoCamera) {
        const orthoRes = syncOrthoCameraDirect({
          orthoCam: orthoCamera,
          target,
          worldHeight: viewHeightAt(distance, camera.fov),
          aspect: camera.aspect,
          yawRad: yaw,
          pitchRad: pitch,
        });
        lastOrthoWorldHeight = orthoRes.worldHeight;
        const styleToUse = paired.session.figures ? resolveArtStyle('soft-anime-cel').render : art.render;
        const restoreFlat = beginFlatAnimeScenePass(
          scene,
          { renderer, hemiLight, keyLight, rimLight, fillLight, floorGroup, shadowMesh: shadow?.mesh ?? null },
          styleToUse,
          resolveStyleProfile(styleToUse),
          { renderStyle: flat2DStyle },
        );
        try {
          (flatLineartPass ??= new FlatAnimeLineartPass()).render(renderer, scene, orthoCamera, {
            inkColor: FLAT_ANIME_UNIFORMS.uFlatInkColor.value,
            inkGain: FLAT_ANIME_UNIFORMS.uFlatInkGain.value,
            enableCreaseLines: true,
          });
        } finally {
          restoreFlat();
        }
        if (isPixelShaderStyle(flat2DStyle) && overlay2DCanvasEl && canvasEl) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const targetW = Math.max(1, Math.round(cw * dpr));
          const targetH = Math.max(1, Math.round(ch * dpr));
          if (overlay2DCanvasEl.width !== targetW || overlay2DCanvasEl.height !== targetH) {
            overlay2DCanvasEl.width = targetW;
            overlay2DCanvasEl.height = targetH;
          }
          const preset = flat2DStyle === 'pixel-modern' ? 'modern' : 'retro';
          applyPixelArtPass(canvasEl, overlay2DCanvasEl, {
            preset,
            targetHeight: pixelArtTargetHeight(preset, 'auto'),
            transparent: false,
          });
        } else {
          clearOverlay2D();
        }
      } else {
        if (flat2DStyle !== 'auto') {
          const styleToUse = paired.session.figures ? resolveArtStyle('soft-anime-cel').render : art.render;
          const restoreFlat = beginFlatAnimeScenePass(
            scene,
            { renderer, hemiLight, keyLight, rimLight, fillLight, floorGroup, shadowMesh: shadow?.mesh ?? null },
            styleToUse,
            resolveStyleProfile(styleToUse),
            { renderStyle: flat2DStyle, hideStageHelpers: false },
          );
          try {
            if (passMode === 'color') ghosts.draw(renderer, scene, camera, preview.group.children);
            else renderer.render(scene, camera);
          } finally {
            restoreFlat();
          }
          if (isPixelShaderStyle(flat2DStyle) && overlay2DCanvasEl && canvasEl) {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const targetW = Math.max(1, Math.round(cw * dpr));
            const targetH = Math.max(1, Math.round(ch * dpr));
            if (overlay2DCanvasEl.width !== targetW || overlay2DCanvasEl.height !== targetH) {
              overlay2DCanvasEl.width = targetW;
              overlay2DCanvasEl.height = targetH;
            }
            const preset = flat2DStyle === 'pixel-modern' ? 'modern' : 'retro';
            applyPixelArtPass(canvasEl, overlay2DCanvasEl, {
              preset,
              targetHeight: pixelArtTargetHeight(preset, 'auto'),
              transparent: false,
            });
          } else {
            clearOverlay2D();
          }
        } else {
          if (passMode === 'color') ghosts.draw(renderer, scene, camera, preview.group.children);
          else renderer.render(scene, camera);
          clearOverlay2D();
        }
      }
      finish();
      disposeRetiredRigs();
      return;
    }
    onFrameStep?.(stepDt, rig);
    rig.fabric?.enable(fabricEnabled && !editor?.track.scrubbing && !(editor?.track.preview && !editor.track.playing));
    rig.update(stepDt, animElapsed);
    if(!playback?.paused)drawingSeconds+=stepDt*(playback?.speed??1);
    section?.paint(rig);
    wardrobe?.frame();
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
    const nextInspectionSignature = `${!!nextInspection.cutaway}|${nextInspection.cutawayAngleDeg}|${nextInspection.cutawayConstant}|${!!nextInspection.xray}|${nextInspection.xrayOpacity}|${!!nextInspection.measurementOverlay}|${cameraMode}|${interiorCamera?.portId ?? ''}|${!!inspection?.probeLight}`;
    if (nextInspectionSignature !== inspectionSignature) {
      inspectionSignature = nextInspectionSignature;
      inspectionController?.setSettings(nextInspection);
      rig.setInspectionVisibility?.({
        xray: !!nextInspection.xray,
        cutaway: !!nextInspection.cutaway,
        interiorPortId: cameraMode === 'interior' && interiorCamera?.portId ? interiorCamera.portId : null,
        probeLight: !!inspection?.probeLight,
      });
    }
    inspectionController?.update(rig.getInspectionPort?.(inspectionPortId));
    const wantsInterior = cameraMode === 'interior' && !!interiorCamera?.portId;
    if (wantsInterior && interiorCamera) {
      const nextInteriorSig = `${interiorCamera.portId}|${interiorCamera.depthMm}|${interiorCamera.lookPitch}|${interiorCamera.lookYaw}|${interiorCamera.fovDeg}`;
      if (!interiorController?.active || nextInteriorSig !== interiorSignature) {
        interiorSignature = nextInteriorSig;
        interiorController?.enter(interiorCamera);
      }
    } else if (interiorSignature || interiorController?.active) {
      interiorSignature = '';
      interiorController?.exit();
    }
    const interiorActive = wantsInterior && (interiorController?.update(dt) ?? false);

    const effPitchDeg = isFlat2D && !flat2DTiltUnlocked && !cameraMode.startsWith('port-') && cameraMode !== 'perineal' ? 0 : livePitch;
    const yawRad = (liveYaw * Math.PI) / 180;
    const pitchRad = (effPitchDeg * Math.PI) / 180;

    const portMacro = cameraMode === 'port-front' || cameraMode === 'port-oblique' || cameraMode === 'port-macro';
    const showShadow = !isFlat2D && shadow && cameraMode === 'full' && passMode === 'color' && furnitureId === 'floor';
    const sockets = showShadow ? rig.getInteractionSockets?.() : undefined;
    if (shadow) {
      if (floorGroup) floorGroup.visible = false;
      if (showShadow) {
        const pose = animationState?.bodyLoop === 'pose-static';
        const supports = rig.getStageContacts?.();
        shadow.update(sockets, pose, pose && !supports ? rig.getPosedSoleY?.() : undefined, supports);
      } else shadow.mesh.visible = false;
    }
    const desiredNear = interiorActive ? camera.near : flight ? 0.0005 : portMacro ? 0.001 : nearPlaneFor(lastCamDist);
    const { cw, ch } = sizeViewport(renderer, camera, desiredNear);
    let camTarget = new THREE.Vector3();
    if (flight && !interiorActive) {
      flight.apply(camera, dt, flightSpeed);
    } else if (!interiorActive) {
      camTarget = positionCameraForRig(camera, rig, cameraMode, yawRad, pitchRad, liveZoom, livePanY, inspectionPortId, {
        panX: livePanX,
        focus: focusPoint,
        followOrbit: portMacro,
        sockets,
      });
      lastCamDist = Math.max(0.01, camera.position.distanceTo(camTarget));
      // Focus boost (T-2531): the double-click focus, or the orbit target when zoomed in close. The rig keeps
      // hysteresis and throttles rebuilds; skip while orbiting so focus boosts don't contend with active drag.
      if (!dragging && nowMs - lastDetailFocusMs > 200) {
        lastDetailFocusMs = nowMs;
        rig.setDetailFocus?.(detailFocusPoint(focusPoint, camTarget, lastCamDist), 20);
      }
    }
    let activeCam: THREE.Camera = camera;
    if (isFlat2D && orthoCamera && !interiorActive) {
      const orthoInfo = syncOrthoCameraFromPerspective({
        orthoCam: orthoCamera,
        perspCam: camera,
        target: camTarget,
        dist: lastCamDist,
        aspect: cw / Math.max(1, ch),
        framingMode: flat2DFraming,
        rig,
        zoom: liveZoom,
        panX: livePanX,
        panY: livePanY,
        yawRad,
        preset: cameraMode,
      });
      lastOrthoWorldHeight = orthoInfo.worldHeight;
      activeCam = orthoCamera;
    }
    rig.updateVisibility?.(activeCam);

    if (passMode === 'openpose') {
      clearOverlay2D();
      if (openPoseCanvasEl) {
        if (openPoseCanvasEl.width !== cw || openPoseCanvasEl.height !== ch) {
          openPoseCanvasEl.width = cw;
          openPoseCanvasEl.height = ch;
        }
        const ctx = openPoseCanvasEl.getContext('2d');
        if (ctx) {
          const joints = projectJointsToScreen2D(rig.getJointWorldPositions(), activeCam, cw, ch);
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
        scene.background = getBackdropColor('#8080ff');
        scene.overrideMaterial = tempMat;
      } else if (passMode === 'zebra' || passMode === 'curvature') {
        // Surface inspection (T-2547): kept between frames, the shader compiles once.
        inspectMat ??= { zebra: createIsophoteMaterial(), curvature: createCurvatureMaterial() };
        scene.background = getBackdropColor(passMode === 'zebra' ? '#3a3f52' : '#2a2e3d');
        scene.overrideMaterial = inspectMat[passMode];
      } else if (passMode === 'lineart') {
        tempMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
        scene.background = getBackdropColor('#ffffff');
        scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh && !obj.userData.isOutline && !obj.userData.isStageHelper) {
            savedMats.push({ mesh: obj, mat: obj.material });
            obj.material = tempMat!;
          }
        });
      }
    } else {
      scene.background = getBackdropColor(resolveStudioLighting(art.render).backdrop);
    }

    const endRender = measure('render submission');
    if (illustrated && overlay2DCanvasEl && passMode === 'color' && !interiorActive) {
      const actor=rig;
      paintDrawing(overlay2DCanvasEl,cw,ch,(ctx,illustration)=>renderRig2DStage(ctx, {
        width:cw, height:ch, style:art, elapsedSeconds:drawingSeconds,
        inspectionId:section?.targetId() ?? inspectionPortId,
        primary:{palette, pose, actorAge:palette.age, actorId:palette.actorId, yawDeg:-liveYaw,
          animationState, oralState, expressionOverride, liveJoints3D:actor.getJointWorldPositions(), pitchDeg:effPitchDeg,
          legLoad:actor.getQuadrupedLoad?.(),
          readRim:readRims(actor),illustration,tailAside:showTailAside},
        cameraMode,representationMode:flat2DFraming==='auto'?'anime':flat2DFraming,
        userZoom:liveZoom, userPanX:-livePanX*ch*.5, userPanY:livePanY*ch*.5,
        showVitalsFx:flat2DShowVitals, showSkeleton:flat2DShowSkeleton,
      }));
    } else if (isFlat2D && orthoCamera && passMode === 'color' && !interiorActive) {
      const flatProfile = resolveStyleProfile(art.render);
      const restoreFlat = beginFlatAnimeScenePass(
        scene,
        { renderer, hemiLight, keyLight, rimLight, fillLight, floorGroup, shadowMesh: shadow?.mesh ?? null },
        art.render,
        flatProfile,
        { renderStyle: flat2DStyle },
      );
      const restoreChibi = flat2DFraming === 'chibi' ? applyChibiProportionsTemporary(rig) : null;
      let joints2D: Partial<Record<HumanoidJointKey, ScreenJoint2D>> = {};
      try {
        (flatLineartPass ??= new FlatAnimeLineartPass()).render(renderer, scene, orthoCamera, {
          inkColor: FLAT_ANIME_UNIFORMS.uFlatInkColor.value,
          inkGain: FLAT_ANIME_UNIFORMS.uFlatInkGain.value,
          enableCreaseLines: true,
        });
        joints2D = projectJointsToScreen2D(rig.getJointWorldPositions(), orthoCamera, cw, ch);
      } finally {
        restoreChibi?.();
        restoreFlat();
      }
      paintOverlay2D(cw, ch, joints2D, animElapsed, effPitchDeg);
    } else if (!isFlat2D && passMode === 'color' && !interiorActive && flat2DStyle !== 'auto') {
      const flatProfile = resolveStyleProfile(art.render);
      const restoreFlat = beginFlatAnimeScenePass(
        scene,
        { renderer, hemiLight, keyLight, rimLight, fillLight, floorGroup, shadowMesh: shadow?.mesh ?? null },
        art.render,
        flatProfile,
        { renderStyle: flat2DStyle, hideStageHelpers: false },
      );
      try {
        if (passMode === 'color' && !interiorActive) ghosts.draw(renderer, scene, activeCam, [rig.root]);
        else renderer.render(scene, activeCam);
      } finally {
        restoreFlat();
      }
      if (isPixelShaderStyle(flat2DStyle) && overlay2DCanvasEl && canvasEl) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.max(1, Math.round(cw * dpr));
        const targetH = Math.max(1, Math.round(ch * dpr));
        if (overlay2DCanvasEl.width !== targetW || overlay2DCanvasEl.height !== targetH) {
          overlay2DCanvasEl.width = targetW;
          overlay2DCanvasEl.height = targetH;
        }
        const preset = flat2DStyle === 'pixel-modern' ? 'modern' : 'retro';
        applyPixelArtPass(canvasEl, overlay2DCanvasEl, {
          preset,
          targetHeight: pixelArtTargetHeight(preset, 'auto'),
          transparent: false,
        });
      } else {
        clearOverlay2D();
      }
    } else {
      clearOverlay2D();
      if (passMode === 'color' && !interiorActive) ghosts.draw(renderer, scene, activeCam, [rig.root]);
      else renderer.render(scene, activeCam);
    }
    endRender();
    if (sculpting && marker) {
      const p = tool?.project(rig.root, activeCam);
      marker.hidden = !p || Math.abs(p.z) > 1;
      if (p) {
        marker.style.left = (p.x + 1) * 50 + '%';
        marker.style.top = (1 - p.y) * 50 + '%';
      }
    }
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
          if (disposed || rig !== scanned) return;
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

    // Project 3D anatomy landmarks into viewport coordinates for Off / Hover / All labels
    const rawLms: Rig3DAnatomyLandmark[] = rig?.getAnatomyLandmarks?.() ?? [];
    const nextHasLms = rawLms.length > 0;
    if (hasAnatomyLandmarks !== nextHasLms) hasAnatomyLandmarks = nextHasLms;
    if (anatomyLabelMode !== 'off' && nextHasLms && passMode === 'color' && !interiorActive && !compact && !paired && !importedBuffer) {
      if (viewportW !== cw) viewportW = cw;
      if (viewportH !== ch) viewportH = ch;
      const fullOverviewIds = new Set(['nipple', 'labia-majora', 'vaginal', 'shaft', 'scrotum', 'anal']);
      const visibleLms = rawLms.filter((lm) => {
        if (cameraMode === 'upper' || cameraMode === 'bust') return lm.region === 'chest';
        if (cameraMode === 'lower' || cameraMode === 'perineal') return lm.region === 'lower';
        if (cameraMode === 'rear') return lm.region === 'rear';
        if (cameraMode === 'face' || cameraMode === 'mouth' || cameraMode === 'hands') return false;
        if (cameraMode.startsWith('port-')) {
          if (inspectionPortId === 'anal') return lm.region === 'rear';
          if (inspectionPortId === 'mouth' || inspectionPortId === 'oral') return false;
          return lm.region === 'lower';
        }
        return liveZoom >= 1.8 || fullOverviewIds.has(lm.id);
      });
      const camPos = activeCam.position;
      const projList: ProjectedLandmark[] = [];
      const toCam = new THREE.Vector3();
      const ndc = new THREE.Vector3();
      for (const lm of visibleLms) {
        if (lm.worldNormal) {
          toCam.subVectors(camPos, lm.worldPos).normalize();
          if (lm.worldNormal.dot(toCam) < -0.22) continue;
        }
        ndc.copy(lm.worldPos).project(activeCam);
        if (ndc.z < -1 || ndc.z > 1) continue;
        const sx = (ndc.x * 0.5 + 0.5) * cw;
        const sy = (-ndc.y * 0.5 + 0.5) * ch;
        if (!Number.isFinite(sx) || !Number.isFinite(sy) || sx < 8 || sx > cw - 8 || sy < 8 || sy > ch - 8) continue;
        projList.push({
          id: lm.id,
          label: lm.label,
          latin: lm.latin,
          summary: lm.summary,
          sx,
          sy,
          ly: sy,
          side: sx < cw * 0.5 ? -1 : 1,
        });
      }
      if (anatomyLabelMode === 'all' && projList.length) {
        const left = projList.filter((p) => p.side < 0).sort((a, b) => a.sy - b.sy);
        const right = projList.filter((p) => p.side >= 0).sort((a, b) => a.sy - b.sy);
        const minGap = 28;
        const pack = (col: ProjectedLandmark[]) => {
          for (let i = 0; i < col.length; i++) {
            const prev = i === 0 ? 34 - minGap : col[i - 1]!.ly;
            col[i]!.ly = Math.max(col[i]!.sy, prev + minGap);
          }
          if (col.length && col[col.length - 1]!.ly > ch - 26) {
            col[col.length - 1]!.ly = ch - 26;
            for (let i = col.length - 2; i >= 0; i--) {
              col[i]!.ly = Math.min(col[i]!.ly, col[i + 1]!.ly - minGap);
            }
          }
        };
        pack(left);
        pack(right);
      }
      const unchanged =
        lastProjCache.length === projList.length &&
        projList.every((p, i) => {
          const prev = lastProjCache[i]!;
          return prev.id === p.id && Math.abs(prev.sx - p.sx) < 0.75 && Math.abs(prev.sy - p.sy) < 0.75 && Math.abs(prev.ly - p.ly) < 0.75;
        });
      if (!unchanged) {
        lastProjCache = projList;
        projectedLandmarks = projList;
      }
    } else if (lastProjCache.length) {
      lastProjCache = [];
      projectedLandmarks = [];
    }
  }

  function initWebGL() {
    if (!canvasEl || renderer) return;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvasEl,
        // Use supersampling in the editors. Multisample resolves can dominate
        // the frame budget on software WebGL, even at low resolutions.
        antialias: false,
        alpha: true,
        stencil: true,
      });
      profileUploads(renderer.getContext());
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.localClippingEnabled = true;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.78;
      renderer.setClearColor('#121521', 1);
      scene = new THREE.Scene();
      scene.background = new THREE.Color('#121521');
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      roomEnv.dispose();
      pmrem.dispose();
      camera = new THREE.PerspectiveCamera(34, 1, 0.05, 30);
      orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 20);
      scene.add(camera);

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

  // Pointer-up also covers a drag back to its initial value (no change
  // event). Keyboard edits still settle on change. Release even outside the control.
  const onSliderStart = (event: PointerEvent) => {
    if (event.isPrimary && event.button === 0 && event.target instanceof HTMLInputElement && event.target.type === 'range') {
      releaseVersion++;
      sliderPointer = event.pointerId;
    }
  };
  let releaseVersion = 0;
  function surfaceGesture(id: number | null) {
    if (id !== null) sliderPointer = id;
    else {
      // The final move can arrive with pointerup. Flush its palette before
      // settling, unless another gesture has taken ownership in the meantime.
      const version = ++releaseVersion;
      void tick().then(() => {
        if (!disposed && version === releaseVersion) settleGesture();
      });
    }
    if (id !== null) releaseVersion++;
  }
  const onSliderEnd = (event: PointerEvent | FocusEvent) => {
    if (tool?.busy() || sliderPointer === null || ('pointerId' in event && sliderPointer !== event.pointerId)) return;
    settleGesture();
  };
  function settleGesture() {
    sliderPointer = null;
    dragRatio = null;
    if (pendingInput) {
      pendingInput = false;
      scheduler.request();
    }
    scheduler.settleNow();
  }
  const onSliderRelease = (event: Event) => {
    const t = event.target;
    if (sliderPointer === null && t instanceof HTMLInputElement && t.type === 'range') scheduler.settleNow();
  };

  onMount(() => {
    initWebGL();
    syncCachedRect();
    window.addEventListener('resize', syncCachedRect, { passive: true });
    window.addEventListener('scroll', syncCachedRect, { passive: true, capture: true });
    window.addEventListener('change', onSliderRelease, true);
    window.addEventListener('pointerdown', onSliderStart, true);
    window.addEventListener('pointerup', onSliderEnd, true);
    window.addEventListener('pointercancel', onSliderEnd, true);
    window.addEventListener('blur', abandon, true);
    window.addEventListener('blur', onSliderEnd);
  });

  $effect(() => {
    const el = canvasEl;
    if (!el || typeof ResizeObserver === 'undefined') return;
    syncCachedRect();
    canvasResizeObserver?.disconnect();
    canvasResizeObserver = new ResizeObserver(() => syncCachedRect());
    canvasResizeObserver.observe(el);
    return () => {
      canvasResizeObserver?.disconnect();
      canvasResizeObserver = null;
    };
  });

  onDestroy(() => {
    stopPair();
    if (inspectMat) for (const m of Object.values(inspectMat)) m.dispose();
    inspectMat = null;
    disposed = true;
    cancelAnimationFrame(rafId);
    canvasResizeObserver?.disconnect();
    canvasResizeObserver = null;
    window.removeEventListener('resize', syncCachedRect);
    window.removeEventListener('scroll', syncCachedRect, true);
    window.removeEventListener('change', onSliderRelease, true);
    window.removeEventListener('pointerdown', onSliderStart, true);
    window.removeEventListener('pointerup', onSliderEnd, true);
    window.removeEventListener('pointercancel', onSliderEnd, true);
    window.removeEventListener('blur', abandon, true);
    window.removeEventListener('blur', onSliderEnd);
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
    ghosts.dispose();
    flatLineartPass?.dispose();
    flatLineartPass = null;
    renderer?.dispose();
    renderer = null;
    scene = null;
    leaveFlight();
    camera = null;
    orthoCamera = null;
  });

  // Rebuild geometry/textures smoothly whenever palette, style, or imported VRM changes
  $effect(() => {
    palette;
    art.id;
    importedBuffer;
    // Switching projections must preserve the solver, active contacts and playback.
    if (!is2DFallback) {
      untrack(() => {
        requestRebuild();
      });
    }
  });

  // Update skeleton pose without rebuilding meshes
  $effect(() => {
    const p = pose;
    if (rig && !is2DFallback) {
      rig.applyPose(p);
    }
  });

  // Forward live oral/throat/tongue, animation, makeup, playback, and debug controls without rebuilding meshes
  $effect(() => {
    const o = oralState;
    if (rig && o && !is2DFallback) {
      rig.setOralState?.(o);
    }
  });
  $effect(() => {
    const f = furnitureId;
    if (rig && f && !is2DFallback) {
      alignRigToFurniture(rig, f);
    }
  });
  $effect(() => {
    const a = animationState;
    if (rig && a && !is2DFallback) {
      rig.setAnimationState?.(a);
    }
  });
  $effect(() => {
    const { fingernails, toenails } = palette;
    if (rig && !is2DFallback) rig.setNailFinishes?.({ fingernails, toenails });
  });
  $effect(() => {
    const mk = makeupConfig;
    if (rig && mk && !is2DFallback) {
      rig.setMakeup?.(mk);
    }
  });
  $effect(() => {
    const pb = playback;
    if (rig && pb && !is2DFallback) {
      rig.setPlayback?.(pb);
    }
  });
  $effect(() => {
    const dbg = debugOverlay;
    if (rig && dbg && !is2DFallback) {
      rig.setDebugOverlay?.(dbg);
    }
  });
  $effect(() => {
    const ex = expressionOverride;
    if (rig && ex && !is2DFallback) {
      rig.setExpression?.(ex);
    }
  });

  // The reference is a single raster in this component only. No second live
  // skeleton, no storage, and no images in exported lab settings.
  let reference = $state.raw<{ image: string; mode: Rig3DCameraPreset; view: StudioView } | null>(null);
  let split = $state(50);
  let compareMessage = $state('');
  let capturing = $state(false);
  let revision = 0;
  function clearReference() {
    revision++;
    reference = null;
    compareMessage = '';
  }
  const reviewScope = $derived(reviewMode ? String(palette.age) + '/' + palette.dressState : '');
  $effect(() => {
    if (!reviewScope) return;
    void importedBuffer;
    void rendererKind;
    clearReference();
  });
  onMount(() => (reviewMode ? onEditionChange(clearReference) : undefined));

  export function readView(): StudioView {
    syncCameraUiState(true);
    return { yaw: liveYaw, pitch: livePitch, zoom: liveZoom, panX: livePanX, panY: livePanY, focus: focusPoint?.toArray() ?? null, pass: passMode };
  }
  export async function restoreView(value: StudioView) {
    const view = parseStudioView(value);
    if (!view) return;
    await tick(); // wait for the preset's orbit effect
    if (!paired) applyView(view);
  }
  function applyView(view: StudioView) {
    autoSpin = false;
    liveYaw = view.yaw;
    livePitch = view.pitch;
    liveZoom = view.zoom;
    livePanX = view.panX;
    livePanY = view.panY;
    syncCameraUiState(true);
    focusPoint = view.focus ? new THREE.Vector3().fromArray(view.focus) : null;
    passMode = view.pass;
  }
  function matchReference() {
    if (!reference) return;
    onMatchCamera?.(reference.mode);
    void restoreView(reference.view);
  }
  export function hasReviewMesh() {
    return !is2DFallback && !importedBuffer && passMode !== 'openpose';
  }
  export function scanSkin() {
    if (!rig || pendingInput || !hasReviewMesh() || scheduler.busy || !sameRigInputs() || rig.getDetailState?.()?.override) return null;
    const quality = rig.inspectMeshQuality?.();
    const stats = rig.getAnatomyFrameStats?.();
    const detail = rig.getDetailState?.();
    if (!quality || !stats || !detail) return null;
    lastQuality = quality;
    onAnatomyStats?.({ ...stats, drawCalls: renderer?.info.render.calls ?? 0 }, detail, quality);
    return { quality, stats, detail };
  }
  async function pinView() {
    if (capturing) return;
    const token = ++revision;
    capturing = true;
    compareMessage = '';
    autoSpin = false;
    try {
      await tick();
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      if (token !== revision || disposed) return;
      const canvas = passMode === 'openpose' ? openPoseCanvasEl : canvasEl;
      if (!canvas?.width || !rig || pendingInput || dragRatio !== null || scheduler.busy || !sameRigInputs() || rig.getDetailState?.()?.override) {
        compareMessage = 'Wait for the model to finish updating, then pin again.';
        return;
      }
      if (passMode !== 'openpose' && !is2DFallback) {
        drawFrame(performance.now());
      }
      let image = '';
      if (isFlat2D && passMode === 'color' && overlay2DCanvasEl?.width && overlay2DCanvasEl?.height) {
        const merged = document.createElement('canvas');
        merged.width = canvas.width;
        merged.height = canvas.height;
        const mctx = merged.getContext('2d');
        if (mctx) {
          mctx.drawImage(canvas, 0, 0);
          mctx.drawImage(overlay2DCanvasEl, 0, 0, canvas.width, canvas.height);
          image = merged.toDataURL('image/png');
        }
      }
      if (!image) image = canvas.toDataURL('image/png');
      if (!image.startsWith('data:image/png')) throw Error();
      reference = { image, mode: cameraMode, view: readView() };
      split = 50;
    } catch {
      compareMessage = 'This view could not be captured.';
    } finally {
      capturing = false;
    }
  }

  function resetOrbit() {
    autoSpin = false;
    touchVelYaw = 0;
    touchVelPitch = 0;
    liveYaw = paired || cameraMode.startsWith('port-') ? 0 : initialYawDeg;
    livePitch = paired ? 4 : cameraMode.startsWith('port-') ? 0 : initialPitchDeg;
    liveZoom = paired ? 1 : initialZoom;
    livePanY = 0;
    livePanX = 0;
    syncCameraUiState(true);
    focusPoint = null;
  }

  let beforeTrackingZoom: number | undefined;
  // Re-centre orbit and vertical pan whenever the framing preset or initial orbit changes.
  $effect(() => {
    untrack(leaveFlight);
    if (!cameraMode.startsWith('port-') && beforeTrackingZoom !== undefined) {
      liveZoom = beforeTrackingZoom;
      beforeTrackingZoom = undefined;
    }
    if (cameraMode.startsWith('port-')) {
      beforeTrackingZoom ??= liveZoom;
      liveYaw = livePitch = 0;
      liveZoom = 1;
      autoSpin = false;
    } else if (cameraMode === 'profile') {
      liveYaw = 76;
      livePitch = 2;
    } else if (cameraMode === 'rear') {
      liveYaw = 0;
      livePitch = -6;
    } else if (cameraMode === 'perineal') {
      liveYaw = 0;
      livePitch = -20;
    } else if (cameraMode === 'lower') {
      liveYaw = initialYawDeg;
      livePitch = -4;
    } else {
      liveYaw = initialYawDeg;
      livePitch = initialPitchDeg;
    }
    livePanY = 0;
    livePanX = 0;
    syncCameraUiState(true);
    focusPoint = null;
  });

  /** Metres of camera travel per screen pixel, so a drag keeps the body under the finger. */
  function panMetresPerPixel(): number {
    const h = getCanvasBounds().height || 300;
    if (isFlat2D && orthoCamera) return orthoMetresPerPixel(orthoCamera, h);
    return metresPerPixel(lastCamDist, camera?.fov ?? 34, h);
  }

  function applyZoomAtClientPoint(factor: number, clientX: number, clientY: number, immediateUi = false) {
    const rect = getCanvasBounds();
    if (!canvasEl || !camera) {
      liveZoom = clampZoom(liveZoom * factor);
      syncCameraUiState(immediateUi);
      return;
    }
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    const aspect = rect.width / Math.max(1, rect.height);
    const next =
      isFlat2D && orthoCamera
        ? zoomOrthoTowardCursor({ zoom: liveZoom, factor, worldHeight: lastOrthoWorldHeight, aspect, ndcX, ndcY })
        : zoomTowardCursor({ zoom: liveZoom, factor, dist: lastCamDist, fovDeg: camera.fov, aspect, ndcX, ndcY });
    liveZoom = next.zoom;
    livePanX = clampPanX(livePanX + next.dPanX);
    livePanY = clampPan(livePanY + next.dPanY);
    syncCameraUiState(immediateUi);
  }

  function cycleFlat2DCadence() {
    flat2DCadence = flat2DCadence === 'smooth' ? '24fps' : flat2DCadence === '24fps' ? '12fps' : 'smooth';
  }

  /** Pan buttons move a fifth of the view. */
  function nudgePan(dir: 1 | -1) {
    autoSpin = false;
    livePanY = clampPan(livePanY + dir * panMetresPerPixel() * (getCanvasBounds().height || 300) * 0.2);
    syncCameraUiState(true);
  }

  function nudgePanX(dir: 1 | -1) {
    autoSpin = false;
    livePanX = clampPanX(livePanX + dir * panMetresPerPixel() * (getCanvasBounds().height || 300) * 0.2);
    syncCameraUiState(true);
  }

  function nudgeZoom(factor: number) {
    autoSpin = false;
    liveZoom = clampZoom(liveZoom * factor);
    syncCameraUiState(true);
  }

  function clampPan(v: number): number {
    return Math.max(-1.1, Math.min(1.1, v));
  }

  function clampPanX(v: number): number {
    return Math.max(-STUDIO_PAN_X_LIMIT, Math.min(STUDIO_PAN_X_LIMIT, v));
  }

  /** Orbit around the body surface under a screen point; returns false when nothing is there. */
  function focusAt(clientX: number, clientY: number): boolean {
    const pickCam = isFlat2D && orthoCamera ? orthoCamera : camera;
    if (!rig || !pickCam || !canvasEl) return false;
    const rect = getCanvasBounds();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, pickCam);
    const hit = pickFocusPoint(raycaster, paired?.preview.group ?? rig.root);
    if (!hit) return false;
    autoSpin = false;
    focusPoint = hit;
    livePanX = 0;
    livePanY = 0;
    liveZoom = clampZoom(liveZoom * 1.6);
    syncCameraUiState(true);
    return true;
  }

  let flight = $state.raw<ReturnType<typeof createFreeCamera>>();
  let flightSpeed = $state(0.45);
  const canFly = $derived(
    !paired && !isFlat2D && !importedBuffer && !reference && !sculpting && !clothing && !touchToolMode && cameraMode !== 'interior',
  );
  const flightSteps = [
    ['Forward', 0, 0, 1],
    ['Back', 0, 0, -1],
    ['Left', -1, 0, 0],
    ['Right', 1, 0, 0],
    ['Up', 0, 1, 0],
    ['Down', 0, -1, 0],
  ] as const;
  function fly() {
    if (!camera || !canFly) return;
    autoSpin = false;
    touchVelYaw = touchVelPitch = 0;
    flight = createFreeCamera(camera);
    viewportEl?.focus({ preventScroll: true });
  }
  function leaveFlight() {
    flight?.clear();
    flight = undefined;
  }
  $effect(() => {
    if (!canFly) leaveFlight();
  });
  function onDoubleClick(e: MouseEvent) {
    if (flight) return;
    if (sculpting || clothing) return;
    if ((e.target as HTMLElement).closest('button')) return;
    if (!focusAt(e.clientX, e.clientY)) resetOrbit();
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.target !== e.currentTarget) return;
    if (flight) {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === 'Escape') leaveFlight();
      else if (e.key === '0' || e.key === 'Home') flight.reset();
      else if (!flight.key(e.code, true)) return;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    let handled = true;
    const pan = panMetresPerPixel() * 30;
    const h = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    const v = e.key === 'ArrowDown' ? -1 : e.key === 'ArrowUp' ? 1 : 0;
    if (sculpting && (e.key === '[' || e.key === ']')) tool?.nudge(e.key === ']' ? 1 : -1);
    else if (h && e.shiftKey) {
      livePanX = clampPanX(livePanX + h * pan);
      syncCameraUiState(true);
    } else if (h) {
      liveYaw = (liveYaw + h * 6 + 360) % 360;
      syncCameraUiState(true);
    } else if (v && e.shiftKey) {
      livePanY = clampPan(livePanY + v * pan);
      syncCameraUiState(true);
    } else if (v) {
      if (!isFlat2D || flat2DTiltUnlocked || cameraMode.startsWith('port-') || cameraMode === 'perineal') {
        livePitch = clampPitchDeg(livePitch + v * 5);
        syncCameraUiState(true);
      }
    } else if (e.key === '+' || e.key === '=') nudgeZoom(1.2);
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

  function pointerMidX(): number {
    const pts = [...activePointers.values()];
    return pts.reduce((s, p) => s + p.x, 0) / Math.max(1, pts.length);
  }

  function pointerMidY(): number {
    const pts = [...activePointers.values()];
    return pts.reduce((s, p) => s + p.y, 0) / Math.max(1, pts.length);
  }

  function pick(e: PointerEvent) {
    if (!rig || !camera || !canvasEl || !(tool || wardrobe) || rig.kind !== 'procedural') return false;
    const rect = canvasEl.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((2 * (e.clientX - rect.left)) / rect.width - 1, 1 - (2 * (e.clientY - rect.top)) / rect.height), camera);
    const root = rig.root;
    const hit = timed('surface pick', () => pickSurface(ray, root));
    // At full-body framing the folded jacket can be just a few pixels high.
    // Pad gaps between folds without taking a press away from a visible mesh.
    if (!hit && clothing && rig.dressing?.stowed && !rig.dressing.active) {
      const folded = root.getObjectByName('jacket_in_motion') as THREE.Mesh | undefined;
      const center = folded?.geometry.boundingSphere?.center;
      if (folded?.visible && center) {
        const ndc = folded.localToWorld(center.clone()).project(camera);
        const x = rect.left + ((ndc.x + 1) * rect.width) / 2;
        const y = rect.top + ((1 - ndc.y) * rect.height) / 2;
        if (Math.abs(ndc.z) <= 1 && Math.hypot(e.clientX - x, e.clientY - y) <= 22) return wardrobe?.retrieve() ?? false;
      }
    }
    if (!hit) return false;
    if (clothing) wardrobe?.start(e, hit, rect.width);
    else tool?.start(e, hit, rig, rect.width);
    return true;
  }

  function abandon(e: FocusEvent) {
    if (e.target !== window) return;
    tool?.cancel();
    wardrobe?.cancel();
    activePointers.clear();
    dragging = false;
    pinchStartDist = 0;
    lastPinchDist = 0;
    pinchActivated = false;
    touchVelYaw = 0;
    touchVelPitch = 0;
  }

  function applyFluidBrushAt(e: PointerEvent, force = false): boolean {
    if (!rig || !camera || !canvasEl || !touchToolMode) return false;
    const now = performance.now();
    if (!force && now - lastBrushMs < 32) return true;
    const rect = getCanvasBounds();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((2 * (e.clientX - rect.left)) / rect.width - 1, 1 - (2 * (e.clientY - rect.top)) / rect.height), camera);
    const hit = pickSurface(ray, rig.root);
    if (!hit) return false;
    lastBrushMs = now;
    if (onFluidSurfaceInteract) {
      onFluidSurfaceInteract({
        point: hit.point.clone(),
        normal: hit.face?.normal?.clone(),
        tool: fluidTool,
        brushRadiusMm: fluidBrushRadiusMm,
        fluidTypeId,
      });
    } else if (rig.fluidSystem) {
      if (fluidTool === 'emit') {
        rig.fluidSystem.depositSurfaceFluid({ point: hit.point, space: 'world', radiusMm: fluidBrushRadiusMm, wetness: 0.75, thickness: 0.65 });
      } else if (fluidTool === 'lick') {
        rig.fluidSystem.lickSurface({ point: hit.point, space: 'world', radiusMm: fluidBrushRadiusMm });
      } else if (fluidTool === 'wipe') {
        rig.fluidSystem.wipeSurface({ point: hit.point, space: 'world', radiusMm: fluidBrushRadiusMm * 1.4 });
      } else if (fluidTool === 'insert') {
        const portId = inspectionPortId || 'mouth';
        rig.fluidSystem.depositPortFluid(portId, 2.5);
        rig.fluidSystem.setPortLeakEnabled(portId, true);
      }
    }
    return true;
  }

  function onPointerDown(e: PointerEvent) {
    if ((e.target as HTMLElement).closest('button')) return;
    if (flight) viewportEl?.focus({ preventScroll: true });
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    autoSpin = false;
    touchVelYaw = 0;
    touchVelPitch = 0;
    lastPointerType = e.pointerType;
    // Mouse: right/middle button or Shift+drag pans instead of spinning
    mousePanning = e.pointerType === 'mouse' && (e.button === 1 || e.button === 2 || e.shiftKey);
    if(onSkinPoint && e.isPrimary && e.button===0 && !e.shiftKey && activePointers.size===1){
      dragging=false;
      if (!rig || !camera || !canvasEl || paired || isFlat2D || importedBuffer || reference || sculpting || clothing) {
        onSkinPoint();return;
      }
      const rect=canvasEl.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((2*(e.clientX-rect.left))/rect.width-1,1-(2*(e.clientY-rect.top))/rect.height),camera);
      onSkinPoint(skinPoint(pickSurface(ray,rig.root)));
      return;
    }
    if (touchToolMode && !sculpting && !clothing && activePointers.size === 1 && e.isPrimary && e.button === 0 && !e.shiftKey) {
      if (applyFluidBrushAt(e, true)) {
        touchBrushPainting = true;
        dragging = false;
        return;
      }
    }
    if ((sculpting || clothing) && activePointers.size === 1 && e.isPrimary && e.button === 0 && !e.shiftKey && pick(e)) {
      dragging = false;
      return;
    }
    if (activePointers.size >= 2) {
      tool?.cancel();
      wardrobe?.cancel();
      dragging = false;
      pinchStartDist = Math.max(12, pointerDistance());
      lastPinchDist = pinchStartDist;
      pinchActivated = false;
      lastMidX = pointerMidX();
      lastMidY = pointerMidY();
    } else {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      lastTouchMoveMs = performance.now();
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    }
  }

  function onPointerMove(e: PointerEvent) {
    if (anatomyLabelMode !== 'off' && !dragging && !sculpting && !clothing && !touchToolMode && viewportEl) {
      const rect = viewportEl.getBoundingClientRect();
      pointerHover = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    } else if (dragging && pointerHover) {
      pointerHover = null;
    }
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touchBrushPainting && touchToolMode) {
      applyFluidBrushAt(e, false);
      return;
    }
    if (tool?.move(e) || wardrobe?.move(e)) return;
    if (activePointers.size >= 2 && pinchStartDist > 0) {
      // Two fingers: drag together to pan smoothly + pinch toward the live midpoint (8 px deadzone prevents pan/zoom jitter).
      const dist = pointerDistance();
      const midX = pointerMidX();
      const midY = pointerMidY();
      if (flight) {
        const unit = flightSpeed / 300;
        flight.move((lastMidX - midX) * unit, (midY - lastMidY) * unit, (dist - lastPinchDist) * unit);
        lastMidX = midX;
        lastMidY = midY;
        lastPinchDist = dist;
        return;
      }
      const mpp = panMetresPerPixel();
      livePanX = clampPanX(livePanX - (midX - lastMidX) * mpp);
      livePanY = clampPan(livePanY + (midY - lastMidY) * mpp);
      lastMidX = midX;
      lastMidY = midY;
      if (!pinchActivated && Math.abs(dist - pinchStartDist) >= 8) {
        pinchActivated = true;
        lastPinchDist = Math.max(12, dist);
      }
      if (pinchActivated && dist > 10 && lastPinchDist > 10) {
        const factor = dist / lastPinchDist;
        lastPinchDist = dist;
        applyZoomAtClientPoint(factor, midX, midY);
      } else {
        syncCameraUiState(false);
      }
      return;
    }
    if (!dragging) return;
    const now = performance.now();
    if (e.pointerType === 'touch' && now < postPinchIgnoreUntil) {
      lastX = e.clientX;
      lastY = e.clientY;
      lastTouchMoveMs = now;
      return;
    }
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    const moveDt = Math.max(0.008, (now - lastTouchMoveMs) / 1000);
    lastX = e.clientX;
    lastY = e.clientY;
    lastTouchMoveMs = now;
    if (flight) {
      if (mousePanning || touchNavMode === 'pan') flight.move((-dx * flightSpeed) / 300, (dy * flightSpeed) / 300, 0);
      else flight.look(dx * 0.004, dy * 0.004);
      return;
    }
    if (mousePanning || touchNavMode === 'pan') {
      const mpp = panMetresPerPixel();
      livePanY = clampPan(livePanY + dy * mpp);
      livePanX = clampPanX(livePanX - dx * mpp);
      touchVelYaw = 0;
      touchVelPitch = 0;
      syncCameraUiState(false);
      return;
    }
    // Scale touch orbit precision smoothly as zoom increases so macro close-ups never feel twitchy.
    const touchScale = e.pointerType === 'touch' ? 1 / Math.sqrt(Math.max(1, liveZoom)) : 1;
    const dYaw = dx * (e.pointerType === 'touch' ? 0.56 * touchScale : 0.65);
    const allowTilt = !isFlat2D || flat2DTiltUnlocked || cameraMode.startsWith('port-') || cameraMode === 'perineal';
    const dPitch = allowTilt ? dy * (e.pointerType === 'touch' ? 0.44 * touchScale : 0.35) : 0;
    liveYaw = (liveYaw + dYaw + 360) % 360;
    if (allowTilt) livePitch = clampPitchDeg(livePitch + dPitch);
    syncCameraUiState(false);
    if (e.pointerType === 'touch') {
      const instYaw = Math.max(-280, Math.min(280, dYaw / moveDt));
      const instPitch = allowTilt ? Math.max(-180, Math.min(180, dPitch / moveDt)) : 0;
      touchVelYaw = touchVelYaw * 0.55 + instYaw * 0.45;
      touchVelPitch = allowTilt ? touchVelPitch * 0.55 + instPitch * 0.45 : 0;
    }
  }

  // Native 3D touch inside the viewport: prevent browser scroll/pinch stealing orbit & pan gestures.
  function onTouchMove(e: TouchEvent) {
    if (e.touches.length >= 1 && e.cancelable) e.preventDefault();
  }

  $effect(() => {
    const el = viewportEl;
    if (!el) return;
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => el.removeEventListener('touchmove', onTouchMove);
  });

  function onPointerUp(e: PointerEvent) {
    if (!activePointers.has(e.pointerId)) return;
    touchBrushPainting = false;
    tool?.finish(e);
    wardrobe?.finish(e);
    const wasTap =
      !sculpting &&
      !clothing &&
      e.type === 'pointerup' &&
      dragging &&
      activePointers.size === 1 &&
      Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY) < 10;
    const wasPinching = activePointers.size >= 2;
    activePointers.delete(e.pointerId);
    if (activePointers.size === 0) mousePanning = false;
    if (activePointers.size < 2) {
      pinchStartDist = 0;
      lastPinchDist = 0;
      pinchActivated = false;
    }
    if (activePointers.size === 1) {
      if (wasPinching) postPinchIgnoreUntil = performance.now() + 180;
      const remaining = [...activePointers.values()][0]!;
      dragging = true;
      lastX = remaining.x;
      lastY = remaining.y;
      lastTouchMoveMs = performance.now();
      touchVelYaw = 0;
      touchVelPitch = 0;
    } else {
      dragging = false;
      if (e.pointerType !== 'touch' || wasTap || wasPinching || performance.now() - lastTouchMoveMs > 90) {
        touchVelYaw = 0;
        touchVelPitch = 0;
      }
    }
    if (wasTap && !flight) {
      const now = performance.now();
      if (now - lastTapMs < 300) {
        // Mouse double-clicks are handled by ondblclick; a touch double-tap focuses (or resets on empty space).
        if (e.pointerType !== 'mouse' && !focusAt(e.clientX, e.clientY)) resetOrbit();
        lastTapMs = 0;
      } else {
        lastTapMs = now;
      }
    }
    syncCameraUiState(true);
  }

  function onWheel(e: WheelEvent) {
    e.preventDefault();
    autoSpin = false;
    if (flight) {
      flight.move(0, 0, flightSpeed * Math.log(wheelZoomFactor(e.deltaY, e.deltaMode)));
      return;
    }
    applyZoomAtClientPoint(wheelZoomFactor(e.deltaY, e.deltaMode), e.clientX, e.clientY, true);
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

  async function doExportSpriteSheet2D() {
    if (!renderer || !scene || !camera || !orthoCamera || !rig || exportBusy || paired) return;
    exportBusy = 'sheet2d';
    try {
      const blob = await exportFlatAnimeSpriteSheetZip({
        renderer,
        scene,
        perspCam: camera,
        orthoCam: orthoCamera,
        rig,
        palette,
        style: art,
        framingMode: flat2DFraming,
        renderStyle: flat2DStyle,
        showVitalsFx: flat2DShowVitals,
        name: playerLabel,
        hemiLight,
        keyLight,
        rimLight,
        fillLight,
        floorGroup,
        shadowMesh: shadow?.mesh ?? null,
      });
      const slug = (playerLabel || 'character').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      triggerDownload(blob, `${slug}-2d-turnaround-sheet.zip`);
      exportStatus = 'Downloaded transparent 5-angle 2D Sprite Sheet ZIP';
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
    {#if !webglFailed}
      <div class="rig3d-bar">
        <button type="button" class="mini-pill on" onclick={() => (rendererKind = '3d')}>Switch to Interactive 3D</button>
      </div>
    {/if}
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
    data-rig-style={art.id}
    data-rig-renderer={illustrated ? 'illustrated-2d' : isFlat2D ? 'flat-anime-2d' : importedName ? '3d-vrm' : '3d-procedural'}
    data-rig-2d-mode={isFlat2D ? flat2DFraming : undefined}
    data-rig-pass={passMode}
  >
    {#if isFlat2D && activeLayers?.length}
      <div class="pr-layer-meta" aria-hidden="true">
        {#each activeLayers as layer (layer.id)}
          <span data-rig-layer-id={layer.id}></span>
        {/each}
      </div>
    {/if}
    {#if (!isFlat2D && editor?.view.stage && !compact && allowSculpt && !reference && !importedBuffer && passMode === 'color' && cameraMode !== 'interior' && !cameraMode.startsWith('port-')) || (reviewMode && !compact && !paired)}
      <div class="stage-toolbar">
        {#if !isFlat2D && editor?.view.stage && !compact && allowSculpt && !reference && !importedBuffer && passMode === 'color' && cameraMode !== 'interior' && !cameraMode.startsWith('port-')}
          {#key editor.registry}
            <div class="direct-tools">
              {#if !clothing}<StudioSculpt bind:this={tool} bind:active={sculpting} gesture={surfaceGesture} />{/if}
              {#if !sculpting && (palette.dressState ?? 'clothed') === 'clothed'}
                <StudioClothing
                  bind:this={wardrobe}
                  bind:active={clothing}
                  bind:fabricEnabled
                  motion={() => rig?.garments}
                  currentRig={() => rig}
                  style={palette.stowedJacket?.style ?? palette.topStyle}
                />
              {/if}
            </div>
          {/key}
        {/if}
        {#if reviewMode && !compact && !paired}
          <div class="compare-bar" role="group" aria-label="Stage mode and quick inspection">
            {#if !isFlat2D && onToggleTouchMode}
              <button
                type="button"
                class="mini-pill"
                class:on={touchToolMode}
                aria-pressed={touchToolMode}
                onclick={() => onToggleTouchMode(!touchToolMode)}
                title="Direct click and drag fluid or touch interaction on 3D mesh"
              >
                Touch / Fluid
              </button>
              {#if touchToolMode && onFluidToolChange}
                {#each [['emit', 'Emit'], ['lick', 'Lick'], ['wipe', 'Wipe'], ['insert', 'Insert']] as [tid, tlabel]}
                  <button
                    type="button"
                    class="mini-pill"
                    class:on={fluidTool === tid}
                    aria-pressed={fluidTool === tid}
                    onclick={() => onFluidToolChange(tid as 'emit' | 'lick' | 'wipe' | 'insert')}
                  >
                    {tlabel}
                  </button>
                {/each}
              {/if}
            {/if}
            {#if reviewMode === 'lab' && onToggleInspection}
              <button
                type="button"
                class="mini-pill"
                class:on={!!inspection?.xray}
                aria-pressed={!!inspection?.xray}
                onclick={() => onToggleInspection('xray')}
              >
                X-Ray
              </button>
              <button
                type="button"
                class="mini-pill"
                class:on={!!inspection?.cutaway}
                aria-pressed={!!inspection?.cutaway}
                onclick={() => onToggleInspection('cutaway')}
              >
                Cutaway
              </button>
            {/if}
            {#if onPausePreview}
              <button type="button" class="mini-pill" class:on={playback?.paused} onclick={onPausePreview}>
                {playback?.paused ? 'Resume motion' : 'Pause motion'}
              </button>
            {/if}
            {#if reference}
              <button type="button" class="mini-pill" onclick={matchReference}>Match view</button>
              <button type="button" class="mini-pill" onclick={clearReference}>Clear pin</button>
            {:else}
              <button
                type="button"
                class="mini-pill pin"
                onclick={pinView}
                disabled={capturing}
                title="Freeze an image for a local before and after comparison"
              >
                <svg width="14" height="14" viewBox="0 0 20 20" stroke="currentColor" stroke-width="1.6" fill="none" aria-hidden="true">
                  <rect x="2" y="3" width="16" height="14" rx="3" /><path d="M10 3v14M5 7h2M5 10h2M5 13h2" />
                </svg>
                {capturing ? 'Pinning…' : 'Pin view'}
              </button>
            {/if}
            {#if reference}
              <label class="split-control">Pinned<input aria-label="Comparison split" type="range" min="0" max="100" bind:value={split} />Live</label>
            {/if}
          </div>
          {#if compareMessage}<small role="status">{compareMessage}</small>{/if}
        {/if}
      </div>
    {/if}
    <!-- A custom 3D widget: focusable for its keyboard camera controls (arrows orbit, Shift+arrows pan, +/− zoom). -->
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
      onkeydown={onKeyDown}
      onkeyup={(e) => flight?.key(e.code, false)}
      onblur={() => flight?.clear()}
      onpointerdown={onPointerDown}
      onpointermove={onPointerMove}
      onpointerleave={() => (pointerHover = null)}
      onpointerup={onPointerUp}
      onpointercancel={onPointerUp}
      onlostpointercapture={onPointerUp}
      ondblclick={onDoubleClick}
      oncontextmenu={(e) => e.preventDefault()}
      onwheel={onWheel}
    >
      <canvas bind:this={canvasEl} class="rig3d-canvas" class:hidden={passMode === 'openpose'}></canvas>
      <canvas
        bind:this={overlay2DCanvasEl}
        class="rig3d-overlay-2d"
        class:hidden={(!isFlat2D && !isPixelShaderActive) || passMode !== 'color'}
        aria-label="2D anime vitals and shader overlay"
      ></canvas>
      <canvas bind:this={openPoseCanvasEl} class="rig3d-canvas" class:hidden={passMode !== 'openpose'}></canvas>
      {#if reference && !compact && !paired}
        <div class="reference" style:width={split + '%'}><img alt="Pinned preview" src={reference.image} /></div>
      {/if}
      {#if sculpting}<div class="sculpt-marker" hidden aria-hidden="true" bind:this={marker}></div>{/if}
      {#if anatomyLabelMode !== 'off' && hasAnatomyLandmarks && !compact && !paired && !importedBuffer && passMode === 'color'}
        <div class="rig3d-landmark-overlay" aria-hidden="true">
          <svg class="rig3d-landmark-svg" viewBox={`0 0 ${viewportW} ${viewportH}`}>
            {#each projectedLandmarks as lm (lm.id)}
              {@const isHot = hoveredLandmark?.id === lm.id}
              {#if anatomyLabelMode === 'all'}
                {@const edgeX = lm.side < 0 ? 12 : viewportW - 12}
                <polyline
                  points={`${lm.sx},${lm.sy} ${(lm.sx + edgeX) * 0.5},${lm.ly} ${edgeX},${lm.ly}`}
                  fill="none"
                  stroke="rgba(8,16,20,0.88)"
                  stroke-width={isHot ? 4.0 : 3.2}
                  opacity={hoveredLandmark && !isHot ? 0.35 : 0.95}
                />
                <polyline
                  points={`${lm.sx},${lm.sy} ${(lm.sx + edgeX) * 0.5},${lm.ly} ${edgeX},${lm.ly}`}
                  fill="none"
                  stroke={isHot ? '#ffd695' : 'rgba(116,255,226,0.85)'}
                  stroke-width={isHot ? 2.2 : 1.6}
                  opacity={hoveredLandmark && !isHot ? 0.35 : 0.98}
                />
              {/if}
              {#if isHot || anatomyLabelMode === 'all' || pointerHover}
                <circle
                  cx={lm.sx}
                  cy={lm.sy}
                  r={isHot ? 5.5 : anatomyLabelMode === 'hover' ? 4.0 : 3.4}
                  fill={isHot ? '#ffd695' : 'rgba(116,255,226,0.88)'}
                  stroke="rgba(8,16,20,0.92)"
                  stroke-width="1.5"
                />
              {/if}
            {/each}
          </svg>
          {#if anatomyLabelMode === 'all'}
            {#each projectedLandmarks as lm (lm.id)}
              {@const isHot = hoveredLandmark?.id === lm.id}
              <div
                class="lm-pill"
                class:hot={isHot}
                class:dim={!!hoveredLandmark && !isHot}
                class:right={lm.side >= 0}
                style={`top:${lm.ly}px;${lm.side < 0 ? 'left:12px;' : 'right:12px;'}`}
              >
                {lm.label}
              </div>
            {/each}
          {/if}
          {#if hoveredLandmark}
            {@const tipLeft = hoveredLandmark.sx > viewportW * 0.55}
            <div
              class="lm-tooltip"
              style={`left:${Math.max(12, Math.min(viewportW - 262, tipLeft ? hoveredLandmark.sx - 258 : hoveredLandmark.sx + 16))}px;top:${Math.max(12, Math.min(viewportH - 96, hoveredLandmark.sy - 36))}px;`}
            >
              <strong>{hoveredLandmark.label}</strong>
              {#if hoveredLandmark.latin}<em>{hoveredLandmark.latin}</em>{/if}
              <span>{hoveredLandmark.summary}</span>
            </div>
          {/if}
        </div>
      {/if}
    {#if sectionOpen && reviewMode && !importedBuffer}
      {#key reviewScope + (paired?'cast':'solo')}
        <PortSection bind:this={section} id={inspectionPortId} pair={!!paired} creator={reviewMode==='creator'}
          allowed={palette.dressState==='uncensored' && isAdultHooksAllowed(palette.age ?? -1)} />
      {/key}
    {/if}
      <div class="rig3d-hud-top">
        <span class="hud-badge">
          {illustrated ? '2D drawing · ' : isFlat2D
            ? flat2DStyle === 'auto'
              ? '2.5D · '
              : `2.5D ${activeShaderOption.shortLabel} · `
            : flat2DStyle === 'auto'
              ? ''
              : `3D ${activeShaderOption.shortLabel} · `}{importedName
            ? `VRM: ${importedName}`
            : paired?.session.figures
              ? resolveArtStyle('soft-anime-cel').label
              : art.label} · {Math.round((yawDeg + 360) % 360)}°
        </span>
        <div class="hud-actions">
          <button
            type="button"
            class="hud-btn"
            class:on={touchNavMode === 'pan'}
            aria-pressed={touchNavMode === 'pan'}
            onclick={() => (touchNavMode = touchNavMode === 'orbit' ? 'pan' : 'orbit')}
            title="Switch drag between Orbit (rotate) and Pan (move)"
          >
            {touchNavMode === 'orbit' ? 'Touch: Orbit' : 'Touch: Pan'}
          </button>
          {#if reviewMode && !importedBuffer}
            <button type="button" class="hud-btn" class:on={sectionOpen} aria-pressed={sectionOpen}
              onclick={() => (sectionOpen = !sectionOpen)} title="Inspect the opening and contact depth">Section</button>
          {/if}
          {#if hasAnatomyLandmarks && !compact && !paired && !importedBuffer && passMode === 'color'}
            <button
              type="button"
              class="hud-btn"
              class:on={anatomyLabelMode !== 'off'}
              aria-pressed={anatomyLabelMode !== 'off'}
              onclick={cycleAnatomyLabelMode}
              title="Cycle on-anatomy reference labels: Off / Hover / All"
            >
              {anatomyLabelMode === 'off' ? 'Labels: Off' : anatomyLabelMode === 'hover' ? 'Labels: Hover' : 'Labels: All'}
            </button>
          {/if}
          <div class="hud-seg" role="group" aria-label="Render mode">
            <button
              type="button"
              class="hud-btn"
              class:on={!isFlat2D}
              aria-pressed={!isFlat2D}
              onclick={() => (rendererKind = '3d')}
              title="Interactive 3D perspective studio"
            >
              3D
            </button>
            <button
              type="button"
              class="hud-btn"
              class:on={isFlat2D && !illustrated}
              aria-pressed={isFlat2D && !illustrated}
              onclick={() => (rendererKind = '2d')}
              title="2.5D Flat-Anime orthographic cel view"
            >
              2.5D
            </button>
            {#if !importedBuffer}
              <button type="button" class="hud-btn" class:on={illustrated} aria-pressed={illustrated}
                onclick={() => (rendererKind = 'drawing')} title="Illustrated 2D puppet with live joints and contacts">2D</button>
            {/if}
          </div>
          <details class="look-menu" bind:open={lookOpen}>
            <summary class="hud-btn" class:on={lookOpen} title="Art style and shader for this view">Look</summary>
            <div class="look-pop" role="group" aria-label="Look">
              <label>
                <span>Art style</span>
                <select aria-label="Art style" value={art.id} onchange={(e) => chooseArtStyle({ id: e.currentTarget.value as (typeof artChoices)[number]['id'] })}>
                  {#each artChoices as st (st.id)}<option value={st.id}>{st.label}</option>{/each}
                </select>
              </label>
              <label>
                <span>Shader</span>
                <select
                  aria-label="Viewport shader"
                  title="Auto follows the art style; override with a cel, halftone, watercolor or pixel shader in 3D or 2D"
                  bind:value={flat2DStyle}
                >
                  {#each FLAT_2D_STYLE_OPTIONS as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
                </select>
              </label>
              <small>{flat2DStyle === 'auto' ? `Shader follows the art style (${art.label}).` : `Shader overrides ${art.label} in this view.`}
                The art style is saved with your life.</small>
              {#if flat2DStyle !== 'auto'}
                <button type="button" class="hud-btn" onclick={() => (flat2DStyle = 'auto')}>Reset shader to Auto</button>
              {/if}
            </div>
          </details>
        </div>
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
          {flight
            ? 'Drag to look · WASD to fly · Q/E down/up · Pinch or scroll to move · Esc to return'
            : sculpting
              ? 'Drag background to orbit · [ ] adjust · Shift-drag pans'
              : coarsePointer || lastPointerType === 'touch'
                ? 'Swipe to spin · 2 fingers: pinch zoom, drag to pan · Double-tap to focus'
                : 'Drag to spin · Right/Shift-drag to pan · Scroll to zoom at cursor · Double-click to focus'}
        </div>
      {/if}
    </div>

    {#if framings?.length && onMatchCamera && !flight}
      <div class="rig3d-bar frame-bar" role="group" aria-label="Camera framing">
        {#each framings as f (f.id)}
          <button type="button" class="mini-pill" class:on={cameraMode === f.id} aria-pressed={cameraMode === f.id} onclick={() => onMatchCamera?.(f.id)}>
            {f.label}
          </button>
        {/each}
      </div>
    {/if}
    {#if !compact}
      <div class="rig3d-controls" class:tools-open={mobileToolsOpen}>
        <div class="rig3d-bar orbit-bar" role="group" aria-label="3D orbit angle">
          {#if flight}
            <button type="button" class="mini-pill on" onclick={leaveFlight}>Exit free cam</button>
            <button type="button" class="mini-pill" onclick={() => flight?.reset()}>Reset view</button>
            <select class="mini-pill" aria-label="Flight speed" bind:value={flightSpeed}>
              <option value={0.04}>Fine</option><option value={0.45}>Normal</option><option value={1.8}>Fast</option>
            </select>
            {#each flightSteps as step}
              <button
                type="button"
                class="mini-pill"
                onclick={() => {
                  const d = flightSpeed * 0.18;
                  flight?.move(step[1] * d, step[2] * d, step[3] * d);
                  viewportEl?.focus({ preventScroll: true });
                }}
              >
                {step[0]}
              </button>
            {/each}
          {:else}
            {#if canFly}<button type="button" class="mini-pill" onclick={fly}>Free cam</button>{/if}
            <button
              type="button"
              class="mini-pill"
              class:on={Math.abs(((yawDeg + 540) % 360) - 180) < 12 && !autoSpin}
              onclick={() => {
                autoSpin = false;
                liveYaw = 0;
                livePitch = 4;
                syncCameraUiState(true);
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
                liveYaw = -28;
                livePitch = 4;
                syncCameraUiState(true);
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
                liveYaw = 90;
                if (!isFlat2D || flat2DTiltUnlocked) livePitch = 4;
                syncCameraUiState(true);
              }}
            >
              Side
            </button>
            {#if isFlat2D}
              <button
                type="button"
                class="mini-pill"
                class:on={Math.abs(yawDeg - 145) < 12 && !autoSpin}
                onclick={() => {
                  autoSpin = false;
                  liveYaw = 145;
                  syncCameraUiState(true);
                }}
              >
                3/4 Back
              </button>
            {/if}
            <button
              type="button"
              class="mini-pill"
              class:on={Math.abs(yawDeg - 180) < 12 && !autoSpin}
              onclick={() => {
                autoSpin = false;
                liveYaw = 180;
                if (!isFlat2D || flat2DTiltUnlocked) livePitch = 4;
                syncCameraUiState(true);
              }}
            >
              Back
            </button>
            <button
              type="button"
              class="mini-pill"
              class:on={pitchDeg < -55 && !autoSpin && (!isFlat2D || flat2DTiltUnlocked)}
              title="Look up from below"
              onclick={() => {
                autoSpin = false;
                flat2DTiltUnlocked = true;
                livePitch = -70;
                syncCameraUiState(true);
              }}
            >
              Below
            </button>
            <button
              type="button"
              class="mini-pill"
              class:on={pitchDeg > 50 && !autoSpin && (!isFlat2D || flat2DTiltUnlocked)}
              title="Look down from above"
              onclick={() => {
                autoSpin = false;
                flat2DTiltUnlocked = true;
                livePitch = 60;
                syncCameraUiState(true);
              }}
            >
              Above
            </button>
            <button type="button" class="mini-pill" class:on={autoSpin} onclick={() => (autoSpin = !autoSpin)}>Spin</button>
            <button
              type="button"
              class="mini-pill"
              class:on={viewExportOpen}
              aria-expanded={viewExportOpen}
              onclick={() => (viewExportOpen = !viewExportOpen)}
            >
              {viewExportOpen ? 'View & Export ▴' : 'View & Export ▾'}
            </button>
            {#if isFlat2D}
              <button
                type="button"
                class="mini-pill"
                class:on={flat2DTiltUnlocked}
                title="Lock level horizon turntable or unlock vertical tilt in 2D mode"
                onclick={() => (flat2DTiltUnlocked = !flat2DTiltUnlocked)}
              >
                {flat2DTiltUnlocked ? 'Tilt: Free' : 'Tilt: Level'}
              </button>
            {/if}
          {/if}
        </div>

        {#if isFlat2D}
          <div class="rig3d-bar flat2d-bar" role="group" aria-label="2D framing">
            {#if isFlat2D}
              <button type="button" class="mini-pill" class:on={flat2DFraming === 'auto'} onclick={() => (flat2DFraming = 'auto')}>Full</button>
              <button type="button" class="mini-pill" class:on={flat2DFraming === 'vn-portrait'} onclick={() => (flat2DFraming = 'vn-portrait')}>
                VN Bust
              </button>
              <button type="button" class="mini-pill" class:on={flat2DFraming === 'chibi'} onclick={() => (flat2DFraming = 'chibi')}>Chibi</button>
              <button
                type="button"
                class="mini-pill"
                class:on={flat2DCadence !== 'smooth'}
                title="Toggle 2D anime animation framerate cadence (60 / 24 / 12 FPS)"
                onclick={cycleFlat2DCadence}
              >
                {flat2DCadence === 'smooth' ? '60 FPS' : flat2DCadence === '24fps' ? '24 FPS' : '12 FPS'}
              </button>
              <button type="button" class="mini-pill" class:on={flat2DShowVitals} onclick={() => (flat2DShowVitals = !flat2DShowVitals)}>
                Vitals FX
              </button>
              {#if illustrated && !paired && resolveBodyPlanDescriptor(palette).lowerBody==='quadruped'}
                <button type="button" class="mini-pill" class:on={showTailAside} aria-pressed={showTailAside}
                  onclick={() => (tailAside=!showTailAside)}>Tail aside</button>
              {/if}
              <button type="button" class="mini-pill" class:on={flat2DShowSkeleton} onclick={() => (flat2DShowSkeleton = !flat2DShowSkeleton)}>
                Bones
              </button>
              {#if !paired}
                <button
                  type="button"
                  class="mini-pill accent"
                  disabled={exportBusy !== null}
                  title="Export transparent 5-angle 2D Turnaround Sprite Sheet PNG + JSON rig metadata ZIP"
                  onclick={doExportSpriteSheet2D}
                >
                  {exportBusy === 'sheet2d' ? 'Baking…' : '2D Sheet ZIP'}
                </button>
              {/if}
            {/if}
          </div>
        {/if}
        {#if viewExportOpen || isFlat2D}
          {#if !paired}<div class="rig3d-bar pass-bar" role="group" aria-label="Multi-pass AI view">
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
              <div class="rig3d-status">{exportStatus}</div>{/if}
          {/if}
        {/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  .compare-bar,
  .split-control,
  .mini-pill.pin {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }
  .compare-bar {
    flex-wrap: wrap;
    color: var(--muted);
    font-size: 0.78rem;
    min-width: 0;
  }
  .compare-bar .mini-pill {
    flex: 0 0 auto;
    font-size: 0.78rem;
    min-height: 2rem;
    padding: 0.3rem 0.65rem;
    background: var(--sunken);
    color: var(--paper);
  }
  .compare-bar .pin {
    color: var(--sodium);
    border-color: color-mix(in srgb, var(--sodium) 45%, var(--line));
    justify-content: center;
  }
  .split-control {
    flex: 1 1 12rem;
    min-width: 0;
  }
  .split-control input {
    flex: 1;
    min-width: 0;
    accent-color: var(--sodium);
    width: 4rem;
  }
  .creator .compare-bar {
    padding: 0.2rem 0.25rem 0;
  }
  .creator .compare-bar .mini-pill {
    flex: 1;
  }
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
  .creator .rig3d-hud-hint,
  .creator.compact .hud-badge, .creator.compact .hud-actions > button:first-child {
    display: none;
  }
  @media (min-width: 821px) {
    .creator .rig3d-controls:not(.tools-open) .pass-bar,
    .creator .rig3d-controls:not(.tools-open) .mobile-secondary-tool {
      display: none;
    }
    .creator .mobile-tools-btn {
      display: block;
    }
  }
  .creator .rig3d-pan {
    top: 56%;
  }
  .creator .rig3d-controls {
    padding: 0 0.2rem 0.25rem;
  }
  .creator .rig3d-bar {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: thin;
  }
  .creator .mini-pill {
    padding-inline: 0.28rem;
  }
  .rig3d-stage.reviewing,
  .reviewing .rig3d-controls,
  .reviewing .rig3d-bar {
    min-width: 0;
    max-width: 100%;
  }
  .creator .pan-btn {
    width: 1.75rem;
    min-height: 1.75rem;
  }
  @container (height < 280px) {
    .reviewing .rig3d-pan {
      top: 56%;
    }
    .reviewing .rig3d-pan .pan-row,
    .reviewing .rig3d-pan .pan-btn:nth-child(3),
    .reviewing .rig3d-pan .pan-btn:nth-child(5),
    .reviewing .rig3d-hud-hint {
      display: none;
    }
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
    /* Native 3D touch controls inside the viewer (1-finger orbit/pan, 2-finger pinch + pan); page scrolls outside. */
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
  }
  .hud-actions {
    display: flex;
    gap: 0.35rem;
    align-items: center;
  }
  .rig3d-stage.compact .rig3d-viewport {
    height: 4.5rem;
  }
  .rig3d-viewport:active {
    cursor: grabbing;
  }
  @media (max-width: 960px) {
    .rig3d-stage.sculpting .compare-bar {
      order: 1;
    }
    .rig3d-stage.sculpting .rig3d-controls {
      order: 2;
    }
  }
  .stage-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
    min-width: 0;
  }
  .direct-tools {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
    min-width: 0;
  }
  .rig3d-stage.sculpting .direct-tools {
    flex: 1 1 100%;
  }
  .rig3d-stage.sculpting .direct-tools :global(> :only-child) {
    width: 100%;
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
  .rig3d-landmark-overlay {
    position: absolute;
    inset: 0;
    pointer-events: none;
    overflow: hidden;
    z-index: 3;
  }
  .rig3d-landmark-svg {
    width: 100%;
    height: 100%;
    display: block;
  }
  .lm-pill {
    position: absolute;
    transform: translateY(-50%);
    background: rgba(9, 17, 23, 0.94);
    border: 1px solid rgba(116, 255, 226, 0.65);
    color: #ffffff;
    border-radius: 6px;
    padding: 0.16rem 0.5rem;
    font-size: 0.76rem;
    font-weight: 700;
    white-space: nowrap;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.45);
    transition: opacity 0.12s, border-color 0.12s;
  }
  .lm-pill.hot {
    border-color: #ffd695;
    color: #ffd695;
    background: rgba(9, 17, 23, 0.98);
  }
  .lm-pill.dim {
    opacity: 0.38;
  }
  .lm-tooltip {
    position: absolute;
    width: 248px;
    background: rgba(9, 17, 23, 0.96);
    border: 1px solid rgba(255, 214, 149, 0.78);
    border-radius: 8px;
    padding: 0.52rem 0.68rem;
    display: grid;
    gap: 0.14rem;
    box-shadow: 0 8px 22px rgba(0, 0, 0, 0.48);
  }
  .lm-tooltip strong {
    font-size: 0.82rem;
    color: #ffffff;
  }
  .lm-tooltip em {
    font-size: 0.74rem;
    color: #ffd695;
    font-style: italic;
  }
  .lm-tooltip span {
    font-size: 0.74rem;
    color: #d6e4e7;
    line-height: 1.36;
  }
  .rig3d-canvas.hidden,
  .rig3d-overlay-2d.hidden,
  .pr-layer-meta {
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
  .hud-btn.on {
    border-color: var(--sodium, #f5b942);
    background: rgba(245, 185, 66, 0.24);
    color: #fff6e0;
  }
  .hud-actions {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    pointer-events: auto;
  }
  .hud-actions { flex-shrink:0; }
  .hud-seg {
    display: inline-flex;
    align-items: center;
    padding: 1px;
    border-radius: 7px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: rgba(11, 14, 24, 0.88);
  }
  .hud-seg .hud-btn {
    border: none;
    background: transparent;
    border-radius: 5px;
    padding: 0.13rem 0.44rem;
  }
  .hud-seg .hud-btn.on {
    background: rgba(245, 185, 66, 0.28);
    color: #fde68a;
    box-shadow: inset 0 0 0 1px rgba(245, 185, 66, 0.72);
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
  .frame-bar .mini-pill {
    min-height: 1.9rem;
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
    .rig3d-stage.flat2d .rig3d-viewport {
      height: clamp(10.2rem, 24.5dvh, 15.5rem);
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
      min-height: 1.85rem;
      padding: 0.16rem 0.48rem;
      font-size: 0.7rem;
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
  .look-menu {
    position: relative;
  }
  .look-menu > summary {
    list-style: none;
  }
  .look-menu > summary::-webkit-details-marker {
    display: none;
  }
  .look-menu > summary::after {
    content: ' ▾';
  }
  .look-pop {
    position: absolute;
    z-index: 30;
    top: calc(100% + 0.3rem);
    right: 0;
    display: grid;
    gap: 0.45rem;
    width: 14rem;
    padding: 0.55rem;
    border: 1px solid rgba(255, 255, 255, 0.16);
    border-radius: 0.6rem;
    background: rgba(11, 14, 24, 0.96);
    box-shadow: 0 8px 24px #0009;
    font-size: 0.72rem;
    color: #e5e7eb;
  }
  .look-pop label {
    display: grid;
    gap: 0.2rem;
  }
  .look-pop select {
    font: inherit;
    padding: 0.3rem;
    border-radius: 0.4rem;
    background: #111827;
    color: #f3efe6;
    border: 1px solid rgba(255, 255, 255, 0.2);
  }
  .look-pop small {
    opacity: 0.75;
    line-height: 1.35;
  }
</style>
