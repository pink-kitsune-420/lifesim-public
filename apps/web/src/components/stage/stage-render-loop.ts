import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  beginFlatAnimeScenePass,
  createCurvatureMaterial,
  createIsophoteMaterial,
  createLinearDepthMaterial,
  detailFocusPoint,
  drawOpenPose2D,
  FLAT_ANIME_UNIFORMS,
  FlatAnimeLineartPass,
  isPixelShaderStyle,
  positionCameraForRig,
  projectJointsToScreen2D,
  resolveEffectiveFlat2DStyle,
  resolveStyleProfile,
  resolveStudioLighting,
  type AnatomyTelemetry,
  type Flat2DRenderStyle,
  type FullAnimationInput,
  type FurnitureId,
  type HumanoidJointKey,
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
  type ScreenJoint2D,
} from '../../lib/rig3d';
import {
  applyChibiProportionsTemporary,
  applyPixelArtPass,
  drawComicHalftoneOverlay2D,
  drawPolishedSpriteOn2DStage,
  illustrationForFlatStyle,
  pixelArtTargetHeight,
  puppetDrawsCharacter,
  renderFlatAnimeHudOverlay2D,
  renderFlatAnimeOverlay2D,
  renderRig2DStage,
  syncOrthoCameraFromPerspective,
  type AiPolish2DStatus,
  type Flat2DFramingMode,
  type HydratedPolishRecord,
  type Illustration,
} from '../../lib/rig2d';
import { readRims } from '../../lib/rig2d/port-section';
import { puppetDrawsTilt, puppetDrawsTrunk } from '../../lib/presentation/modes';
import type { Rig3DAnatomyLandmark } from '../../lib/rig3d/mod-hooks';
import type { createGhostStage } from '../../lib/rig3d/ghost-stage';
import { applyCharacterToneMapping } from '../../lib/rig3d/tone-mapping';
import { measure, profileUploads } from '../../lib/studio/profile';
import { figureKeyOf, type ArtStylePreset, type MakeupConfig, type RigPalette, type SkeletonPose } from '@lifesim/bundled';
export interface ProjectedLandmark {
  id: string;
  label: string;
  latin?: string;
  summary: string;
  sx: number;
  sy: number;
  ly: number;
  side: -1 | 1;
}
import { resolveLivePolishFrame } from './stage-polish-loader';
import { applyStudioLightingPreset, renderLineArtOverlay3D, type StageRigController } from './stage-rig-builder';

export type DrawingFallbackReason = 'tilt' | 'pose' | 'feature' | undefined;

export function selectDrawingFallback(
  illustrated: boolean,
  pitchDeg: number,
  supportedPose: () => boolean,
  supportedFeature = true,
): { draw: boolean; fallback: DrawingFallbackReason } {
  if (!illustrated) return { draw: false, fallback: undefined };
  const fallback: DrawingFallbackReason = !puppetDrawsTilt(pitchDeg) ? 'tilt' : !supportedFeature ? 'feature' : supportedPose() ? undefined : 'pose';
  return { draw: !fallback, fallback };
}

export function drawsPoseFromJoints(joints: ReturnType<Rig3DInstance['getJointWorldPositions']>): boolean {
  const pelvis = joints.lHip && joints.rHip ? joints.lHip.clone().add(joints.rHip).multiplyScalar(0.5) : undefined;
  return puppetDrawsTrunk(pelvis, joints.neck);
}

let last2DPaintKey = '';
export function reset2DPaintCache(): void {
  last2DPaintKey = '';
}

export function clearOverlay2DSurface(canvas: HTMLCanvasElement | null): void {
  last2DPaintKey = '';
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (ctx && canvas.width && canvas.height) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
}

export function paintDrawingSurface(params: {
  surface: HTMLCanvasElement;
  cw: number;
  ch: number;
  flat2DStyle: Flat2DRenderStyle;
  flat2DFraming: Flat2DFramingMode;
  artRender: ArtStylePreset['render'];
  paint: (ctx: CanvasRenderingContext2D, style: Illustration) => void;
}): void {
  const { surface, cw, ch, flat2DStyle, flat2DFraming, artRender, paint } = params;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(cw * dpr));
  const h = Math.max(1, Math.round(ch * dpr));
  if (surface.width !== w || surface.height !== h) {
    surface.width = w;
    surface.height = h;
  }
  const ctx = surface.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  paint(ctx, illustrationForFlatStyle(flat2DStyle, artRender));
  const shader = resolveEffectiveFlat2DStyle(flat2DStyle, resolveStyleProfile(artRender));
  const pixels = isPixelShaderStyle(shader);
  ctx.resetTransform();
  if (pixels) {
    const preset = shader === 'pixel-modern' ? 'modern' : 'retro';
    applyPixelArtPass(surface, surface, { preset, targetHeight: pixelArtTargetHeight(preset, flat2DFraming), transparent: false });
  }
}

export function paintFlatOverlay2DSurface(params: {
  overlayCanvas: HTMLCanvasElement | null;
  baseCanvas: HTMLCanvasElement | null;
  cw: number;
  ch: number;
  palette: RigPalette;
  joints2D: Partial<Record<HumanoidJointKey, ScreenJoint2D>>;
  elapsedSec: number;
  yawDeg: number;
  effPitchDeg: number;
  flat2DStyle: Flat2DRenderStyle;
  flat2DFraming: Flat2DFramingMode;
  flat2DShowVitals: boolean;
  flat2DShowSkeleton: boolean;
  playerLabel: string;
  art: ArtStylePreset;
  animationState?: Parameters<typeof renderFlatAnimeOverlay2D>[1]['animationState'];
}): void {
  const { overlayCanvas, baseCanvas, cw, ch } = params;
  if (!overlayCanvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.max(1, Math.round(cw * dpr));
  const targetH = Math.max(1, Math.round(ch * dpr));
  if (overlayCanvas.width !== targetW || overlayCanvas.height !== targetH) {
    overlayCanvas.width = targetW;
    overlayCanvas.height = targetH;
  }
  const ctx = overlayCanvas.getContext('2d');
  if (!ctx) return;
  const effectiveStyle = resolveEffectiveFlat2DStyle(params.flat2DStyle, resolveStyleProfile(params.art.render));
  const pixelMode = isPixelShaderStyle(effectiveStyle);
  const overlayOpts = {
    width: cw,
    height: ch,
    palette: params.palette,
    joints2D: params.joints2D,
    elapsedSeconds: params.elapsedSec,
    yawDeg: params.yawDeg,
    pitchDeg: params.effPitchDeg,
    framingMode: params.flat2DFraming,
    showVitalsFx: params.flat2DShowVitals,
    showSkeleton: params.flat2DShowSkeleton,
    showGroundShadow: true,
    renderStyle: effectiveStyle,
    skipHudOverlays: pixelMode,
    playerLabel: params.playerLabel,
    style: params.art,
    animationState: params.animationState,
  };
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  renderFlatAnimeOverlay2D(ctx, overlayOpts);
  if (pixelMode && baseCanvas) {
    const preset = effectiveStyle === 'pixel-modern' ? 'modern' : 'retro';
    applyPixelArtPass(baseCanvas, overlayCanvas, {
      preset,
      targetHeight: pixelArtTargetHeight(preset, params.flat2DFraming),
      overlayCanvas,
      transparent: false,
    });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderFlatAnimeHudOverlay2D(ctx, overlayOpts);
  }
}

export function applyPixelPostPassIfNeeded(params: {
  flat2DStyle: Flat2DRenderStyle;
  overlayCanvas: HTMLCanvasElement | null;
  baseCanvas: HTMLCanvasElement | null;
  cw: number;
  ch: number;
  overlayPass?: 'none' | 'watercolor-paper' | 'comic-frame' | 'pixel-retro' | 'pixel-modern';
}): void {
  const { flat2DStyle, overlayCanvas, baseCanvas, cw, ch, overlayPass } = params;
  const pixelActive = isPixelShaderStyle(flat2DStyle) || overlayPass === 'pixel-retro' || overlayPass === 'pixel-modern';
  if (pixelActive && overlayCanvas && baseCanvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(1, Math.round(cw * dpr));
    const targetH = Math.max(1, Math.round(ch * dpr));
    if (overlayCanvas.width !== targetW || overlayCanvas.height !== targetH) {
      overlayCanvas.width = targetW;
      overlayCanvas.height = targetH;
    }
    const preset = flat2DStyle === 'pixel-modern' || overlayPass === 'pixel-modern' ? 'modern' : 'retro';
    applyPixelArtPass(baseCanvas, overlayCanvas, {
      preset,
      targetHeight: pixelArtTargetHeight(preset, 'auto'),
      transparent: false,
    });
  } else if ((overlayPass === 'watercolor-paper' || overlayPass === 'comic-frame') && overlayCanvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(1, Math.round(cw * dpr));
    const targetH = Math.max(1, Math.round(ch * dpr));
    if (overlayCanvas.width !== targetW || overlayCanvas.height !== targetH) {
      overlayCanvas.width = targetW;
      overlayCanvas.height = targetH;
    }
    const ctx = overlayCanvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);
      if (overlayPass === 'watercolor-paper') {
        const grad = ctx.createRadialGradient(cw * 0.5, ch * 0.5, Math.min(cw, ch) * 0.35, cw * 0.5, ch * 0.5, Math.hypot(cw, ch) * 0.56);
        grad.addColorStop(0, 'rgba(255, 242, 224, 0)');
        grad.addColorStop(1, 'rgba(64, 42, 28, 0.26)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, cw, ch);
      } else {
        drawComicHalftoneOverlay2D(ctx, cw, ch);
      }
    }
  } else {
    clearOverlay2DSurface(overlayCanvas);
  }
}

const FULL_OVERVIEW_LANDMARK_IDS = new Set(['nipple', 'labia-majora', 'vaginal', 'shaft', 'scrotum', 'anal']);
const _lmToCam = new THREE.Vector3();
const _lmNdc = new THREE.Vector3();
const _frameCamTarget = new THREE.Vector3();
const _depthTarget = new THREE.Vector3();
const _blackBg = new THREE.Color('#000000');
const _originVec = new THREE.Vector3(0, 0, 0);
const _frameHidden: { obj: THREE.Object3D; vis: boolean }[] = [];
const _frameSavedMats: { mesh: THREE.Mesh; mat: THREE.Material | THREE.Material[] }[] = [];
const _frameOutlineSaves: { mat: THREE.ShaderMaterial; col: THREE.Color }[] = [];

export interface StageRenderCache {
  lastKey: string;
  drawnFrames: number;
  skippedFrames: number;
}

export function createStageRenderCache(): StageRenderCache {
  return { lastKey: '', drawnFrames: 0, skippedFrames: 0 };
}

export function computeStageRenderKey(params: {
  idCacheVersion?: number;
  cw: number;
  ch: number;
  pixelRatio: number;
  liveYaw: number;
  effPitchDeg: number;
  liveZoom: number;
  livePanX: number;
  livePanY: number;
  cameraMode: Rig3DCameraPreset;
  inspectionPortId: string;
  isFlat2D: boolean;
  illustrated: boolean;
  flat2DStyle: Flat2DRenderStyle;
  flat2DFraming: Flat2DFramingMode;
  flat2DShowVitals: boolean;
  flat2DShowSkeleton: boolean;
  showTailAside: boolean;
  showAiPolish2D: boolean;
  polishCount: number;
  polishStatus: AiPolish2DStatus;
  artId: string;
  renderStyleId?: string;
  /** The chosen body and face types. */
  figure?: string;
  viewAngleSet: string;
  drawingSeconds: number;
  expressionOverride?: string;
  inspectionSig: string;
  anatomyLabelMode: 'off' | 'hover' | 'all';
  hasActiveFluids: boolean;
  draw2D: boolean;
  fallback: DrawingFallbackReason;
}): string {
  return [
    params.idCacheVersion ?? -1,
    params.cw,
    params.ch,
    params.pixelRatio.toFixed(2),
    params.liveYaw.toFixed(3),
    params.effPitchDeg.toFixed(3),
    params.liveZoom.toFixed(4),
    params.livePanX.toFixed(4),
    params.livePanY.toFixed(4),
    params.cameraMode,
    params.inspectionPortId,
    params.isFlat2D ? 1 : 0,
    params.illustrated ? 1 : 0,
    params.flat2DStyle,
    params.flat2DFraming,
    params.flat2DShowVitals ? 1 : 0,
    params.flat2DShowSkeleton ? 1 : 0,
    params.showTailAside ? 1 : 0,
    params.showAiPolish2D ? 1 : 0,
    params.polishCount,
    params.polishStatus,
    params.artId,
    params.renderStyleId ?? '',
    params.figure ?? '',
    params.viewAngleSet,
    params.drawingSeconds.toFixed(4),
    params.expressionOverride ?? '',
    params.inspectionSig,
    params.anatomyLabelMode,
    params.hasActiveFluids ? 1 : 0,
    params.draw2D ? 1 : 0,
    params.fallback ?? '',
  ].join('|');
}

export function shouldSkipStageRedraw(params: {
  forceRedraw?: boolean;
  stepAdvanced?: boolean;
  sculpting: boolean;
  clothing: boolean;
  hasFlight: boolean;
  interiorActive: boolean;
  passMode: RenderPassMode | Rig3DInspectionPass;
  isGhostActor: boolean;
  resized: boolean;
  renderKey: string;
  lastKey: string;
}): boolean {
  if (params.forceRedraw) return false;
  if (params.stepAdvanced !== false) return false;
  if (params.sculpting || params.clothing || params.hasFlight || params.interiorActive) return false;
  if (params.passMode !== 'color') return false;
  if (params.isGhostActor || params.resized) return false;
  return params.lastKey !== '' && params.renderKey === params.lastKey;
}

export function projectAnatomyLandmarksToViewport(params: {
  rawLms: readonly Rig3DAnatomyLandmark[];
  activeCam: THREE.Camera;
  cameraMode: Rig3DCameraPreset;
  inspectionPortId: string;
  liveZoom: number;
  cw: number;
  ch: number;
  anatomyLabelMode: 'off' | 'hover' | 'all';
}): ProjectedLandmark[] {
  const { rawLms, activeCam, cameraMode, inspectionPortId, liveZoom, cw, ch, anatomyLabelMode } = params;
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
    return liveZoom >= 1.8 || FULL_OVERVIEW_LANDMARK_IDS.has(lm.id);
  });
  const camPos = activeCam.position;
  const projList: ProjectedLandmark[] = [];
  const seenIds = new Set<string>();
  for (const lm of visibleLms) {
    if (seenIds.has(lm.id)) continue;
    if (lm.worldNormal) {
      _lmToCam.subVectors(camPos, lm.worldPos).normalize();
      if (lm.worldNormal.dot(_lmToCam) < -0.22) continue;
    }
    _lmNdc.copy(lm.worldPos).project(activeCam);
    if (_lmNdc.z < -1 || _lmNdc.z > 1) continue;
    const sx = (_lmNdc.x * 0.5 + 0.5) * cw;
    const sy = (-_lmNdc.y * 0.5 + 0.5) * ch;
    if (!Number.isFinite(sx) || !Number.isFinite(sy) || sx < 8 || sx > cw - 8 || sy < 8 || sy > ch - 8) continue;
    seenIds.add(lm.id);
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
  return projList;
}

export function landmarkListsEqual(a: readonly ProjectedLandmark[], b: readonly ProjectedLandmark[]): boolean {
  return (
    a.length === b.length &&
    b.every((p, i) => {
      const prev = a[i]!;
      return prev.id === p.id && Math.abs(prev.sx - p.sx) < 0.75 && Math.abs(prev.sy - p.sy) < 0.75 && Math.abs(prev.ly - p.ly) < 0.75;
    })
  );
}

export interface StageWebGLContext {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  orthoCamera: THREE.OrthographicCamera;
  envRT: THREE.WebGLRenderTarget;
  hemiLight: THREE.HemisphereLight;
  keyLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  fillLight: THREE.DirectionalLight;
}

export function initStageWebGL(canvas: HTMLCanvasElement, render: ArtStylePreset['render']): StageWebGLContext {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, stencil: true });
  profileUploads(renderer.getContext());
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.localClippingEnabled = true;
  applyCharacterToneMapping(renderer, 0.78);
  renderer.setClearColor('#121521', 1);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#121521');
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envRT = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envRT.texture;
  roomEnv.dispose();
  pmrem.dispose();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 30);
  const orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 20);
  scene.add(camera);
  const hemiLight = new THREE.HemisphereLight('#dce6ff', '#4f3a30', 0.4);
  const keyLight = new THREE.DirectionalLight('#fff0de', 1.25);
  const rimLight = new THREE.DirectionalLight('#b4d0ff', 0.56);
  const fillLight = new THREE.DirectionalLight('#ffecda', 0.18);
  scene.add(hemiLight, keyLight, rimLight, fillLight);
  applyStudioLightingPreset({ renderer, scene, hemiLight, keyLight, rimLight, fillLight }, render);
  return { renderer, scene, camera, orthoCamera, envRT, hemiLight, keyLight, rimLight, fillLight };
}

export interface SingleActorFrameParams {
  rig: Rig3DInstance;
  rigCtrl: StageRigController;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  orthoCamera: THREE.OrthographicCamera | null;
  hemiLight: THREE.HemisphereLight | null;
  keyLight: THREE.DirectionalLight | null;
  rimLight: THREE.DirectionalLight | null;
  fillLight: THREE.DirectionalLight | null;
  ghosts: ReturnType<typeof createGhostStage>;
  getLineartPass: () => FlatAnimeLineartPass;
  getInspectMat: () => Record<Rig3DInspectionPass, THREE.Material>;
  lineArtInk: THREE.Color;
  getBackdropColor: (hex: string) => THREE.Color;
  canvasEl: HTMLCanvasElement | null;
  overlay2DCanvasEl: HTMLCanvasElement | null;
  openPoseCanvasEl: HTMLCanvasElement | null;
  marker?: HTMLDivElement;
  sculpting: boolean;
  clothing: boolean;
  touchToolMode: boolean;
  sectionOpen: boolean;
  sectionTargetId?: string;
  paintSection?: () => void;
  frameWardrobe?: () => void;
  projectTool?: (root: THREE.Object3D, cam: THREE.Camera) => THREE.Vector3 | null;
  fabricEnabled: boolean;
  fabricBlockedByTrack: boolean;
  stepDt: number;
  stepAdvanced?: boolean;
  forceRedraw?: boolean;
  renderCache?: StageRenderCache;
  idCacheVersion?: number;
  dt: number;
  animElapsed: number;
  drawingSeconds: number;
  nowMs: number;
  cameraMode: Rig3DCameraPreset;
  inspectionPortId: string;
  inspection?: Rig3DInspectionSettings;
  interiorCamera?: InteriorCameraState;
  furnitureId?: FurnitureId;
  passMode: RenderPassMode | Rig3DInspectionPass;
  isFlat2D: boolean;
  illustrated: boolean;
  flat2DStyle: Flat2DRenderStyle;
  flat2DFraming: Flat2DFramingMode;
  flat2DTiltUnlocked: boolean;
  flat2DShowVitals: boolean;
  flat2DShowSkeleton: boolean;
  showTailAside: boolean;
  compact: boolean;
  importedBuffer: ArrayBuffer | null;
  palette: RigPalette;
  pose: SkeletonPose;
  art: ArtStylePreset;
  playerLabel: string;
  animationState?: Partial<FullAnimationInput>;
  oralState?: OralAnimationInput;
  makeupConfig?: MakeupConfig;
  expressionOverride?: string;
  flight?: { apply: (cam: THREE.PerspectiveCamera, dt: number, speed: number) => void };
  flightSpeed: number;
  focusPoint: THREE.Vector3 | null;
  liveYaw: number;
  livePitch: number;
  liveZoom: number;
  livePanX: number;
  livePanY: number;
  lastCamDist: number;
  lastOrthoWorldHeight: number;
  dragging: boolean;
  desiredNear: (interiorActive: boolean, portMacro: boolean) => number;
  sizeViewport: (desiredNear: number) => { cw: number; ch: number; pixelRatio?: number; resized?: boolean };
  setLastCamDist: (d: number) => void;
  setLastOrthoWorldHeight: (h: number) => void;
  setInteriorActiveState: (v: boolean) => void;
  setDrawingFallback: (f: DrawingFallbackReason) => void;
  setAiPolish2DStatus: (s: AiPolish2DStatus) => void;
  showAiPolish2D: boolean;
  hydratedPolishRecords: readonly HydratedPolishRecord[];
  viewAngleSet: string;
  lastTelemetryMs: number;
  setLastTelemetryMs: (t: number) => void;
  onTelemetry?: (t: AnatomyTelemetry) => void;
  lastDetailFocusMs: number;
  setLastDetailFocusMs: (t: number) => void;
  lastAnatomyStatsMs: number;
  setLastAnatomyStatsMs: (t: number) => void;
  onAnatomyStats?: (stats: Rig3DAnatomyFrameStats, detail: Rig3DDetailState | null, quality: MeshQualityReport | null) => void;
  qualityState: { rig: unknown; rebuilds: number; contacts: boolean; last: MeshQualityReport | null };
  isCurrentRig: (r: Rig3DInstance) => boolean;
  anatomyLabelMode: 'off' | 'hover' | 'all';
  onLandmarks: (hasLms: boolean, cw: number, ch: number, projList: ProjectedLandmark[] | null) => void;
  onFrameStep?: (dtSeconds: number, rig: Rig3DInstance) => void;
}

export function drawSingleActorStageFrame(p: SingleActorFrameParams): void {
  const { rig, rigCtrl, renderer, scene, camera, orthoCamera, nowMs } = p;
  if (p.stepAdvanced !== false) {
    p.onFrameStep?.(p.stepDt, rig);
    rig.fabric?.enable(p.fabricEnabled && !p.fabricBlockedByTrack);
    rig.update(p.stepDt, p.animElapsed);
  }
  p.paintSection?.();
  p.frameWardrobe?.();
  if (p.onTelemetry && nowMs - p.lastTelemetryMs > 150) {
    p.setLastTelemetryMs(nowMs);
    const t = rig.getAnatomyTelemetry?.();
    if (t) p.onTelemetry(t);
  }

  const nextInsp: Rig3DInspectionSettings = {
    cutaway: p.inspection?.cutaway ?? false,
    cutawayAngleDeg: p.inspection?.cutawayAngleDeg ?? 0,
    cutawayConstant: p.inspection?.cutawayConstant ?? 0,
    xray: p.inspection?.xray ?? false,
    xrayOpacity: p.inspection?.xrayOpacity ?? 0.16,
    measurementOverlay: p.inspection?.measurementOverlay ?? false,
  };
  const nextInspSig = `${!!nextInsp.cutaway}|${nextInsp.cutawayAngleDeg}|${nextInsp.cutawayConstant}|${!!nextInsp.xray}|${nextInsp.xrayOpacity}|${!!nextInsp.measurementOverlay}|${p.cameraMode}|${p.interiorCamera?.portId ?? ''}|${!!p.inspection?.probeLight}`;
  if (nextInspSig !== rigCtrl.inspectionSignature) {
    rigCtrl.inspectionSignature = nextInspSig;
    rigCtrl.inspectionController?.setSettings(nextInsp);
    rig.setInspectionVisibility?.({
      xray: !!nextInsp.xray,
      cutaway: !!nextInsp.cutaway,
      interiorPortId: p.cameraMode === 'interior' && p.interiorCamera?.portId ? p.interiorCamera.portId : null,
      probeLight: !!p.inspection?.probeLight,
    });
  }
  rigCtrl.inspectionController?.update(rig.getInspectionPort?.(p.inspectionPortId));
  const wantsInterior = p.cameraMode === 'interior' && !!p.interiorCamera?.portId;
  if (wantsInterior && p.interiorCamera) {
    const nextIntSig = `${p.interiorCamera.portId}|${p.interiorCamera.depthMm}|${p.interiorCamera.lookPitch}|${p.interiorCamera.lookYaw}|${p.interiorCamera.fovDeg}`;
    if (!rigCtrl.interiorController?.active || nextIntSig !== rigCtrl.interiorSignature) {
      rigCtrl.interiorSignature = nextIntSig;
      rigCtrl.interiorController?.enter(p.interiorCamera);
    }
  } else if (rigCtrl.interiorSignature || rigCtrl.interiorController?.active) {
    rigCtrl.interiorSignature = '';
    rigCtrl.interiorController?.exit();
  }
  const interiorActive = wantsInterior && (rigCtrl.interiorController?.update(p.dt) ?? false);
  p.setInteriorActiveState(interiorActive);

  if (rigCtrl.scaleRuler) {
    const hs = Number.isFinite(p.palette.heightScale) ? p.palette.heightScale! : 1;
    const extremeStature = hs < 0.9 || hs > 1.08 || ['giant', 'pixie', 'dwarf', 'gnome', 'halfling', 'goblin'].includes(p.palette.speciesModel ?? '');
    rigCtrl.scaleRuler.visible =
      !p.isFlat2D && !interiorActive && p.passMode === 'color' && (p.cameraMode === 'full' || p.cameraMode === 'side-body') && extremeStature;
  }
  if (rigCtrl.furnitureGhosts) {
    const activeFurn = !p.isFlat2D && !interiorActive && p.passMode === 'color' && p.furnitureId && p.furnitureId !== 'floor' ? p.furnitureId : '';
    rigCtrl.furnitureGhosts.visible = !!activeFurn;
    for (const child of rigCtrl.furnitureGhosts.children) {
      child.visible = !!activeFurn && child.name === `ghost_${activeFurn}`;
    }
  }

  const effPitchDeg = p.isFlat2D && !p.flat2DTiltUnlocked && !p.cameraMode.startsWith('port-') && p.cameraMode !== 'perineal' ? 0 : p.livePitch;
  const yawRad = (p.liveYaw * Math.PI) / 180;
  const pitchRad = (effPitchDeg * Math.PI) / 180;
  const portMacro = p.cameraMode === 'port-front' || p.cameraMode === 'port-oblique' || p.cameraMode === 'port-macro';
  const showShadow = !p.isFlat2D && !!rigCtrl.shadow && p.cameraMode === 'full' && p.passMode === 'color' && p.furnitureId === 'floor';
  const sockets = showShadow ? rig.getInteractionSockets?.() : undefined;
  if (rigCtrl.shadow) {
    if (rigCtrl.floorGroup) rigCtrl.floorGroup.visible = false;
    if (showShadow) {
      const isStatic = p.animationState?.bodyLoop === 'pose-static';
      const supports = rig.getStageContacts?.();
      rigCtrl.shadow.update(sockets, isStatic, isStatic && !supports ? rig.getPosedSoleY?.() : undefined, supports);
    } else rigCtrl.shadow.mesh.visible = false;
  }

  const { cw, ch, pixelRatio = renderer.getPixelRatio(), resized = false } = p.sizeViewport(p.desiredNear(interiorActive, portMacro));
  let camTarget = _frameCamTarget.set(0, 0, 0);
  let nextDist = p.lastCamDist;
  if (p.flight && !interiorActive) p.flight.apply(camera, p.dt, p.flightSpeed);
  else if (!interiorActive) {
    camTarget = positionCameraForRig(camera, rig, p.cameraMode, yawRad, pitchRad, p.liveZoom, p.livePanY, p.inspectionPortId, {
      panX: p.livePanX,
      focus: p.focusPoint,
      followOrbit: portMacro,
      sockets,
    });
    nextDist = Math.max(0.01, camera.position.distanceTo(camTarget));
    p.setLastCamDist(nextDist);
    if (!p.dragging && nowMs - p.lastDetailFocusMs > 200) {
      p.setLastDetailFocusMs(nowMs);
      rig.setDetailFocus?.(detailFocusPoint(p.focusPoint, camTarget, nextDist), 20);
    }
  }
  let activeCam: THREE.Camera = camera;
  let orthoH = p.lastOrthoWorldHeight;
  if (p.isFlat2D && orthoCamera && !interiorActive) {
    orthoH = syncOrthoCameraFromPerspective({
      orthoCam: orthoCamera,
      perspCam: camera,
      target: camTarget,
      dist: nextDist,
      aspect: cw / Math.max(1, ch),
      framingMode: p.flat2DFraming,
      rig,
      zoom: p.liveZoom,
      panX: p.livePanX,
      panY: p.livePanY,
      yawRad,
      preset: p.cameraMode,
    }).worldHeight;
    p.setLastOrthoWorldHeight(orthoH);
    activeCam = orthoCamera;
  }
  rig.updateVisibility?.(activeCam);

  if (p.passMode === 'openpose') {
    if (p.renderCache) p.renderCache.lastKey = '';
    clearOverlay2DSurface(p.overlay2DCanvasEl);
    if (p.openPoseCanvasEl) {
      if (p.openPoseCanvasEl.width !== cw || p.openPoseCanvasEl.height !== ch) {
        p.openPoseCanvasEl.width = cw;
        p.openPoseCanvasEl.height = ch;
      }
      const ctx = p.openPoseCanvasEl.getContext('2d');
      if (ctx) drawOpenPose2D(ctx, projectJointsToScreen2D(rig.getJointWorldPositions(), activeCam, cw, ch), cw, ch, true);
    }
    rigCtrl.disposeRetiredRigs();
    return;
  }

  const hasActiveFluids =
    !!rig.fluidSystem &&
    (rig.fluidSystem.activeTexelCount() > 0 || rig.fluidSystem.listPortReservoirs().some((r) => r.leakEnabled && r.volumeMl > 0.01));
  const liveJoints = p.illustrated ? rig.getJointWorldPositions() : undefined;
  const poseSupported2D = !liveJoints || drawsPoseFromJoints(liveJoints);
  const decision = selectDrawingFallback(
    p.illustrated,
    effPitchDeg,
    () => poseSupported2D,
    puppetDrawsCharacter(p.palette, { makeup: p.makeupConfig, animationState: p.animationState, hasActiveFluids, surface: 'studio' }),
  );
  p.setDrawingFallback(decision.fallback);
  const polishRes = resolveLivePolishFrame({
    enabledByContext:
      p.isFlat2D &&
      !p.importedBuffer &&
      p.passMode === 'color' &&
      !interiorActive &&
      !p.sculpting &&
      !p.clothing &&
      !p.touchToolMode &&
      !p.sectionOpen &&
      p.cameraMode === 'full' &&
      p.flat2DFraming === 'auto',
    showAiPolish2D: p.showAiPolish2D,
    hydratedRecords: p.hydratedPolishRecords,
    viewAngleSet: p.viewAngleSet,
    poseSupported: poseSupported2D,
    animationState: p.animationState,
    pose: p.pose,
    yawDeg: p.liveYaw,
    pitchDeg: effPitchDeg,
    drawingSeconds: p.drawingSeconds,
    palette: p.palette,
    style: p.art,
    playerLabel: p.playerLabel,
    makeupConfig: p.makeupConfig,
    expressionOverride: p.expressionOverride,
  });
  p.setAiPolish2DStatus(polishRes.status);

  const renderKey = p.renderCache
    ? computeStageRenderKey({
        idCacheVersion: p.idCacheVersion,
        cw,
        ch,
        pixelRatio,
        liveYaw: p.liveYaw,
        effPitchDeg,
        liveZoom: p.liveZoom,
        livePanX: p.livePanX,
        livePanY: p.livePanY,
        cameraMode: p.cameraMode,
        inspectionPortId: p.inspectionPortId,
        isFlat2D: p.isFlat2D,
        illustrated: p.illustrated,
        flat2DStyle: p.flat2DStyle,
        flat2DFraming: p.flat2DFraming,
        flat2DShowVitals: p.flat2DShowVitals,
        flat2DShowSkeleton: p.flat2DShowSkeleton,
        showTailAside: p.showTailAside,
        showAiPolish2D: p.showAiPolish2D,
        polishCount: p.hydratedPolishRecords.length,
        polishStatus: polishRes.status,
        artId: p.art.id,
        renderStyleId: p.art.renderStyleId,
        figure: figureKeyOf(p.art.render),
        viewAngleSet: p.viewAngleSet,
        drawingSeconds: p.drawingSeconds,
        expressionOverride: p.expressionOverride,
        inspectionSig: nextInspSig,
        anatomyLabelMode: p.anatomyLabelMode,
        hasActiveFluids,
        draw2D: decision.draw,
        fallback: decision.fallback,
      })
    : '';

  if (
    p.renderCache &&
    shouldSkipStageRedraw({
      forceRedraw: p.forceRedraw,
      stepAdvanced: p.stepAdvanced,
      sculpting: p.sculpting,
      clothing: p.clothing,
      hasFlight: !!p.flight,
      interiorActive,
      passMode: p.passMode,
      isGhostActor: !!rig.root.userData.ghostTouch,
      resized,
      renderKey,
      lastKey: p.renderCache.lastKey,
    })
  ) {
    p.renderCache.skippedFrames++;
    if (rigCtrl.hasRetiredRigs) setTimeout(rigCtrl.disposeRetiredRigs, 0);
    return;
  }

  const prevBg = scene.background;
  const prevOverride = scene.overrideMaterial;
  const hidden = _frameHidden;
  const savedMats = _frameSavedMats;
  const outlineSaves = _frameOutlineSaves;
  hidden.length = 0;
  savedMats.length = 0;
  outlineSaves.length = 0;
  let tempMat: THREE.Material | null = null;
  if (p.passMode !== 'color') {
    scene.traverse((obj) => {
      if (obj.userData.isStageHelper) {
        hidden.push({ obj, vis: obj.visible });
        obj.visible = false;
      } else if (obj.userData.isOutline) {
        if (
          p.passMode === 'lineart' &&
          obj instanceof THREE.Mesh &&
          obj.material instanceof THREE.ShaderMaterial &&
          obj.material.uniforms.uOutlineColor
        ) {
          outlineSaves.push({ mat: obj.material, col: (obj.material.uniforms.uOutlineColor.value as THREE.Color).clone() });
          (obj.material.uniforms.uOutlineColor.value as THREE.Color).set('#111111');
        } else {
          hidden.push({ obj, vis: obj.visible });
          obj.visible = false;
        }
      }
    });
    if (p.passMode === 'depth') {
      const camDist = camera.position.distanceTo(_depthTarget.set(0, rig.getBoundingMetrics().centerY, 0));
      tempMat = createLinearDepthMaterial(Math.max(0.1, camDist - 0.55), camDist + 0.55);
      scene.background = _blackBg;
      scene.overrideMaterial = tempMat;
    } else if (p.passMode === 'normal') {
      tempMat = new THREE.MeshNormalMaterial();
      scene.background = p.getBackdropColor('#8080ff');
      scene.overrideMaterial = tempMat;
    } else if (p.passMode === 'zebra' || p.passMode === 'curvature') {
      scene.background = p.getBackdropColor(p.passMode === 'zebra' ? '#3a3f52' : '#2a2e3d');
      scene.overrideMaterial = p.getInspectMat()[p.passMode];
    } else if (p.passMode === 'lineart') {
      tempMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
      scene.background = p.getBackdropColor('#ffffff');
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh && !obj.userData.isOutline && !obj.userData.isStageHelper) {
          savedMats.push({ mesh: obj, mat: obj.material });
          obj.material = tempMat!;
        }
      });
    }
  } else scene.background = p.getBackdropColor(resolveStudioLighting(p.art.render).backdrop);

  const endRender = measure('render submission');

  const styleProfile = resolveStyleProfile(p.art.render);
  const effectiveFlatStyle = resolveEffectiveFlat2DStyle(p.flat2DStyle, styleProfile);
  const effectiveOverlayPass =
    p.flat2DStyle !== 'auto'
      ? effectiveFlatStyle === 'pixel-art'
        ? 'pixel-retro'
        : effectiveFlatStyle === 'pixel-modern'
          ? 'pixel-modern'
          : effectiveFlatStyle === 'watercolor'
            ? 'watercolor-paper'
            : effectiveFlatStyle === 'comic-halftone'
              ? 'comic-frame'
              : 'none'
      : (styleProfile.overlayPass ?? 'none');
  const useStylized3DPass = !p.isFlat2D && p.passMode === 'color' && !interiorActive && (p.flat2DStyle !== 'auto' || effectiveOverlayPass !== 'none');

  if (polishRes.frame && p.overlay2DCanvasEl && p.passMode === 'color' && !interiorActive) {
    last2DPaintKey = '';
    const lp = polishRes.frame;
    if (decision.draw) {
      paintDrawingSurface({
        surface: p.overlay2DCanvasEl,
        cw,
        ch,
        flat2DStyle: p.flat2DStyle,
        flat2DFraming: p.flat2DFraming,
        artRender: p.art.render,
        paint: (ctx) =>
          drawPolishedSpriteOn2DStage(ctx, {
            width: cw,
            height: ch,
            style: p.art,
            cell: lp.cell,
            cellWidth: lp.cell.width,
            cellHeight: lp.cell.height,
            manifest: lp.manifest,
            stagePpm: (ch * 0.68) / 1.68,
            destAnchorX: cw * 0.5,
            destAnchorY: ch * 0.78,
            userZoom: p.liveZoom,
            userPanX: -p.livePanX * ch * 0.5,
            userPanY: p.livePanY * ch * 0.5,
          }),
      });
    } else if (p.isFlat2D && orthoCamera) {
      const originProj = _originVec.set(0, 0, 0).project(orthoCamera);
      paintDrawingSurface({
        surface: p.overlay2DCanvasEl,
        cw,
        ch,
        flat2DStyle: p.flat2DStyle,
        flat2DFraming: p.flat2DFraming,
        artRender: p.art.render,
        paint: (ctx) =>
          drawPolishedSpriteOn2DStage(ctx, {
            width: cw,
            height: ch,
            style: p.art,
            cell: lp.cell,
            cellWidth: lp.cell.width,
            cellHeight: lp.cell.height,
            manifest: lp.manifest,
            stagePpm: ch / Math.max(0.05, orthoH),
            destAnchorX: (originProj.x * 0.5 + 0.5) * cw,
            destAnchorY: (-originProj.y * 0.5 + 0.5) * ch,
            userZoom: 1,
            userPanX: 0,
            userPanY: 0,
          }),
      });
    }
  } else if (decision.draw && p.overlay2DCanvasEl && p.passMode === 'color' && !interiorActive) {
    const dpr2d = Math.min(window.devicePixelRatio || 1, 2);
    const paintKey = `${p.idCacheVersion ?? -1}|${cw}|${ch}|${dpr2d}|${p.liveYaw.toFixed(2)}|${effPitchDeg.toFixed(2)}|${p.liveZoom.toFixed(3)}|${p.livePanX.toFixed(4)}|${p.livePanY.toFixed(4)}|${p.flat2DStyle}|${p.flat2DFraming}|${p.art.id}|${p.art.renderStyleId ?? ''}|${figureKeyOf(p.art.render)}|${p.cameraMode}|${p.sectionTargetId ?? ''}|${p.inspectionPortId}|${p.flat2DShowVitals ? 1 : 0}|${p.flat2DShowSkeleton ? 1 : 0}|${p.showTailAside ? 1 : 0}|${p.drawingSeconds.toFixed(4)}|${p.expressionOverride ?? ''}`;
    if (p.stepAdvanced !== false || p.idCacheVersion === undefined || paintKey !== last2DPaintKey) {
      last2DPaintKey = paintKey;
      paintDrawingSurface({
        surface: p.overlay2DCanvasEl,
        cw,
        ch,
        flat2DStyle: p.flat2DStyle,
        flat2DFraming: p.flat2DFraming,
        artRender: p.art.render,
        paint: (ctx, illustration) =>
          renderRig2DStage(ctx, {
            width: cw,
            height: ch,
            style: p.art,
            elapsedSeconds: p.drawingSeconds,
            inspectionId: p.sectionTargetId ?? p.inspectionPortId,
            primary: {
              palette: p.palette,
              pose: p.pose,
              actorAge: p.palette.age,
              actorId: p.palette.actorId,
              yawDeg: -p.liveYaw,
              animationState: p.animationState,
              oralState: p.oralState,
              expressionOverride: p.expressionOverride,
              liveJoints3D: liveJoints,
              liveMotion: rig.getLiveMotionState?.(),
              pitchDeg: effPitchDeg,
              legLoad: rig.getQuadrupedLoad?.(),
              readRim: readRims(rig),
              illustration,
              tailAside: p.showTailAside,
            },
            cameraMode: p.cameraMode,
            representationMode: p.flat2DFraming === 'auto' ? (styleProfile.chibiMode ? 'chibi' : 'anime') : p.flat2DFraming,
            userZoom: p.liveZoom,
            userPanX: -p.livePanX * ch * 0.5,
            userPanY: p.livePanY * ch * 0.5,
            showVitalsFx: p.flat2DShowVitals,
            showSkeleton: p.flat2DShowSkeleton,
          }),
      });
    }
  } else if (p.isFlat2D && orthoCamera && p.passMode === 'color' && !interiorActive) {
    last2DPaintKey = '';
    clearOverlay2DSurface(p.overlay2DCanvasEl);
    const restoreFlat = beginFlatAnimeScenePass(
      scene,
      {
        renderer,
        hemiLight: p.hemiLight,
        keyLight: p.keyLight,
        rimLight: p.rimLight,
        fillLight: p.fillLight,
        floorGroup: rigCtrl.floorGroup,
        shadowMesh: rigCtrl.shadow?.mesh ?? null,
      },
      p.art.render,
      styleProfile,
      { renderStyle: p.flat2DStyle },
    );
    const restoreChibi = p.flat2DFraming === 'chibi' && !styleProfile.chibiMode ? applyChibiProportionsTemporary(rig) : null;
    let joints2D: Partial<Record<HumanoidJointKey, ScreenJoint2D>> = {};
    try {
      p.getLineartPass().render(renderer, scene, orthoCamera, {
        inkColor: FLAT_ANIME_UNIFORMS.uFlatInkColor.value,
        inkGain: FLAT_ANIME_UNIFORMS.uFlatInkGain.value,
        enableCreaseLines: true,
        idCacheVersion: p.idCacheVersion,
      });
      joints2D = projectJointsToScreen2D(rig.getJointWorldPositions(), orthoCamera, cw, ch);
    } finally {
      restoreChibi?.();
      restoreFlat();
    }
    paintFlatOverlay2DSurface({
      overlayCanvas: p.overlay2DCanvasEl,
      baseCanvas: p.canvasEl,
      cw,
      ch,
      palette: p.palette,
      joints2D,
      elapsedSec: p.animElapsed,
      yawDeg: p.liveYaw,
      effPitchDeg,
      flat2DStyle: p.flat2DStyle,
      flat2DFraming: p.flat2DFraming,
      flat2DShowVitals: p.flat2DShowVitals,
      flat2DShowSkeleton: p.flat2DShowSkeleton,
      playerLabel: p.playerLabel,
      art: p.art,
      animationState: p.animationState,
    });
  } else if (useStylized3DPass) {
    last2DPaintKey = '';
    clearOverlay2DSurface(p.overlay2DCanvasEl);
    const restoreFlat = beginFlatAnimeScenePass(
      scene,
      {
        renderer,
        hemiLight: p.hemiLight,
        keyLight: p.keyLight,
        rimLight: p.rimLight,
        fillLight: p.fillLight,
        floorGroup: rigCtrl.floorGroup,
        shadowMesh: rigCtrl.shadow?.mesh ?? null,
      },
      p.art.render,
      styleProfile,
      { renderStyle: p.flat2DStyle, hideStageHelpers: false },
    );
    try {
      p.ghosts.draw(renderer, scene, activeCam, [rig.root]);
      renderLineArtOverlay3D({
        renderer,
        scene,
        camera: activeCam,
        render: p.art.render,
        lineartPass: p.getLineartPass(),
        inkColorScratch: p.lineArtInk,
        inkColor: FLAT_ANIME_UNIFORMS.uFlatInkColor.value,
        idCacheVersion: p.idCacheVersion,
      });
    } finally {
      restoreFlat();
    }
    applyPixelPostPassIfNeeded({
      flat2DStyle: effectiveFlatStyle,
      overlayCanvas: p.overlay2DCanvasEl,
      baseCanvas: p.canvasEl,
      cw,
      ch,
      overlayPass: effectiveOverlayPass,
    });
  } else {
    clearOverlay2DSurface(p.overlay2DCanvasEl);
    if (p.passMode === 'color' && !interiorActive) {
      p.ghosts.draw(renderer, scene, activeCam, [rig.root]);
      renderLineArtOverlay3D({
        renderer,
        scene,
        camera: activeCam,
        render: p.art.render,
        lineartPass: p.getLineartPass(),
        inkColorScratch: p.lineArtInk,
        idCacheVersion: p.idCacheVersion,
      });
    } else renderer.render(scene, activeCam);
  }
  endRender();
  if (p.renderCache) {
    p.renderCache.drawnFrames++;
    p.renderCache.lastKey = p.passMode === 'color' && !interiorActive ? renderKey : '';
  }

  if (p.sculpting && p.marker) {
    const pt = p.projectTool?.(rig.root, activeCam);
    p.marker.hidden = !pt || Math.abs(pt.z) > 1;
    if (pt) {
      p.marker.style.left = (pt.x + 1) * 50 + '%';
      p.marker.style.top = (1 - pt.y) * 50 + '%';
    }
  }
  if (rigCtrl.hasRetiredRigs) setTimeout(rigCtrl.disposeRetiredRigs, 0);
  if (p.onAnatomyStats && rig.getAnatomyFrameStats && nowMs - p.lastAnatomyStatsMs > 500) {
    p.setLastAnatomyStatsMs(nowMs);
    const detail = rig.getDetailState?.() ?? null;
    const contactsOn = (rig.getSkinContacts?.() ?? []).length > 0;
    const stats = { ...rig.getAnatomyFrameStats(), drawCalls: renderer.info.render.calls };
    const qs = p.qualityState;
    if (rig !== qs.rig || (detail?.rebuilds ?? 0) !== qs.rebuilds || contactsOn || qs.contacts) {
      qs.contacts = contactsOn;
      qs.rig = rig;
      qs.rebuilds = detail?.rebuilds ?? 0;
      const scanned = rig;
      const onStats = p.onAnatomyStats;
      setTimeout(() => {
        if (p.isCurrentRig(scanned)) {
          qs.last = scanned.inspectMeshQuality?.() ?? null;
          onStats(stats, detail, qs.last);
        }
      }, 0);
    } else p.onAnatomyStats(stats, detail, qs.last);
  }

  if (tempMat) tempMat.dispose();
  scene.overrideMaterial = prevOverride;
  scene.background = prevBg;
  for (const s of savedMats) s.mesh.material = s.mat;
  for (const h of hidden) h.obj.visible = h.vis;
  for (const o of outlineSaves) (o.mat.uniforms.uOutlineColor!.value as THREE.Color).copy(o.col);
  savedMats.length = 0;
  hidden.length = 0;
  outlineSaves.length = 0;

  const rawLms = rig.getAnatomyLandmarks?.() ?? [];
  if (p.anatomyLabelMode !== 'off' && rawLms.length > 0 && p.passMode === 'color' && !interiorActive && !p.compact && !p.importedBuffer) {
    const projList = projectAnatomyLandmarksToViewport({
      rawLms,
      activeCam,
      cameraMode: p.cameraMode,
      inspectionPortId: p.inspectionPortId,
      liveZoom: p.liveZoom,
      cw,
      ch,
      anatomyLabelMode: p.anatomyLabelMode,
    });
    p.onLandmarks(true, cw, ch, projList);
  } else {
    p.onLandmarks(rawLms.length > 0, cw, ch, null);
  }
}

export { beginFlatAnimeScenePass, FLAT_ANIME_UNIFORMS, FlatAnimeLineartPass, resolveStudioLighting, createCurvatureMaterial, createIsophoteMaterial };
