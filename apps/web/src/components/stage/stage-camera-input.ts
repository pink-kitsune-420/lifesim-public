import * as THREE from 'three';
import { createFreeCamera } from '../../lib/rig3d/free-camera';
import {
  STUDIO_PAN_X_LIMIT,
  clampPitchDeg,
  clampZoom,
  metresPerPixel,
  pickFocusPoint,
  wheelZoomFactor,
  zoomTowardCursor,
  type RenderPassMode,
  type Rig3DCameraPreset,
  type Rig3DInspectionPass,
  type Rig3DInstance,
} from '../../lib/rig3d';
import { orthoMetresPerPixel, zoomOrthoTowardCursor } from '../../lib/rig2d';
import { pickSurface } from '../../lib/rig3d/studio-camera';
import { parseStudioView, type StudioView } from '../../lib/rig3d/studio-review';
import { angleSet, type AngleSet } from '../../lib/presentation/modes';
import { sampleViewTurn, settleTarget, startViewTurn, stepView, type MotionCadencePolicy, type ViewTurn } from '../../lib/presentation/view-turn';
import { timed } from '../../lib/studio/profile';
export type ViewAngle = 'front' | 'three-quarter' | 'side' | 'back-three-quarter' | 'back' | 'below' | 'above';

export function clampPanY(v: number): number {
  return Math.max(-1.1, Math.min(1.1, v));
}

export function clampPanX(v: number): number {
  return Math.max(-STUDIO_PAN_X_LIMIT, Math.min(STUDIO_PAN_X_LIMIT, v));
}

export interface CameraSnapshot {
  yawDeg: number;
  pitchDeg: number;
  zoom: number;
  panX: number;
  panY: number;
}

export interface StageCameraInputDeps {
  initialYawDeg: number;
  initialPitchDeg: number;
  initialZoom: number;
  getCanvas: () => HTMLCanvasElement | null;
  getViewport: () => HTMLDivElement | null;
  getCamera: () => THREE.PerspectiveCamera | null;
  getOrthoCamera: () => THREE.OrthographicCamera | null;
  getRig: () => Rig3DInstance | null;
  getPairGroup: () => THREE.Object3D | null;
  getCameraMode: () => Rig3DCameraPreset;
  getPassMode: () => RenderPassMode | Rig3DInspectionPass;
  setPassMode: (p: RenderPassMode | Rig3DInspectionPass) => void;
  getInspectionPortId: () => string;
  isFlat2D: () => boolean;
  isIllustrated: () => boolean;
  isPaired: () => boolean;
  isSnapping: () => boolean;
  getSnapSet: () => AngleSet;
  getMotionCadence?: () => MotionCadencePolicy;
  isTiltUnlocked: () => boolean;
  setTiltUnlocked: (v: boolean) => void;
  isSculpting: () => boolean;
  isClothing: () => boolean;
  isTouchToolMode: () => boolean;
  getTouchNavMode: () => 'orbit' | 'pan';
  isAutoSpin: () => boolean;
  setAutoSpin: (v: boolean) => void;
  getFlightSpeed: () => number;
  isCanFly: () => boolean;
  getAnatomyLabelMode: () => 'off' | 'hover' | 'all';
  setPointerHover: (p: { x: number; y: number } | null) => void;
  setLastPointerType: (t: string) => void;
  setFocusPoint: (p: THREE.Vector3 | null) => void;
  getFocusPoint: () => THREE.Vector3 | null;
  setFlight: (f: ReturnType<typeof createFreeCamera> | undefined) => void;
  getFlight: () => ReturnType<typeof createFreeCamera> | undefined;
  onCameraUiSync: (snap: CameraSnapshot) => void;
  getOnSkinPointPick?: () => ((point?: ReturnType<typeof import('../../lib/rig3d/skin-pick').skinPoint>) => void) | undefined;
  pickSkinPoint?: (hit: THREE.Intersection | undefined) => unknown;
  canPickSkinPoint: () => boolean;
  onFluidBrush?: (hit: THREE.Intersection, force: boolean) => void;
  getTool: () =>
    | {
        start: (e: PointerEvent, hit: THREE.Intersection, rig: Rig3DInstance, w: number) => void;
        move: (e: PointerEvent) => boolean;
        finish: (e: PointerEvent) => void;
        cancel: () => void;
        nudge: (dir: 1 | -1) => void;
      }
    | undefined;
  getWardrobe: () =>
    | {
        start: (e: PointerEvent, hit: THREE.Intersection, w: number) => void;
        retrieve: () => boolean;
        move: (e: PointerEvent) => boolean;
        finish: (e: PointerEvent) => void;
        cancel: () => void;
      }
    | undefined;
  getFluidTool: () => 'emit' | 'lick' | 'wipe' | 'insert';
  getFluidBrushRadiusMm: () => number;
  getFluidTypeId: () => string;
  getOnFluidSurfaceInteract?: () =>
    | ((ev: {
        point: THREE.Vector3;
        normal?: THREE.Vector3;
        tool: 'emit' | 'lick' | 'wipe' | 'insert';
        brushRadiusMm: number;
        fluidTypeId: string;
      }) => void)
    | undefined;
}

export function createStageCameraInput(deps: StageCameraInputDeps) {
  let liveYaw = deps.initialYawDeg;
  let livePitch = deps.initialPitchDeg;
  let liveZoom = deps.initialZoom;
  let livePanX = 0;
  let livePanY = 0;
  let lastCameraUiSyncMs = 0;

  let lastCamDist = 1;
  let lastOrthoWorldHeight = 1.8;

  let cachedCw = 0;
  let cachedCh = 0;
  let cachedRectW = 0;
  let cachedRectH = 0;
  let cachedLeft = 0;
  let cachedTop = 0;

  const activePointers = new Map<number, { x: number; y: number }>();
  let dragging = false;
  let touchBrushPainting = false;
  let lastBrushMs = 0;
  let viewTurn: ViewTurn | null = null;
  let settlePending = false;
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
  let mousePanning = false;
  let beforeTrackingZoom: number | undefined;

  function syncCachedRect() {
    const el = deps.getCanvas();
    if (!el) return;
    const rect = el.getBoundingClientRect();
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
    deps.onCameraUiSync({ yawDeg: liveYaw, pitchDeg: livePitch, zoom: liveZoom, panX: livePanX, panY: livePanY });
  }

  function panMetresPerPixel(): number {
    const h = getCanvasBounds().height || 300;
    const orthoCam = deps.getOrthoCamera();
    if (deps.isFlat2D() && orthoCam) return orthoMetresPerPixel(orthoCam, h);
    return metresPerPixel(lastCamDist, deps.getCamera()?.fov ?? 34, h);
  }

  function applyZoomAtClientPoint(factor: number, clientX: number, clientY: number, immediateUi = false) {
    const rect = getCanvasBounds();
    const camera = deps.getCamera();
    const orthoCam = deps.getOrthoCamera();
    if (!deps.getCanvas() || !camera) {
      liveZoom = clampZoom(liveZoom * factor);
      syncCameraUiState(immediateUi);
      return;
    }
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    const aspect = rect.width / Math.max(1, rect.height);
    const next =
      deps.isFlat2D() && orthoCam
        ? zoomOrthoTowardCursor({ zoom: liveZoom, factor, worldHeight: lastOrthoWorldHeight, aspect, ndcX, ndcY })
        : zoomTowardCursor({ zoom: liveZoom, factor, dist: lastCamDist, fovDeg: camera.fov, aspect, ndcX, ndcY });
    liveZoom = next.zoom;
    livePanX = clampPanX(livePanX + next.dPanX);
    livePanY = clampPanY(livePanY + next.dPanY);
    syncCameraUiState(immediateUi);
  }

  function nudgePan(dir: 1 | -1) {
    deps.setAutoSpin(false);
    livePanY = clampPanY(livePanY + dir * panMetresPerPixel() * (getCanvasBounds().height || 300) * 0.2);
    syncCameraUiState(true);
  }

  function nudgePanX(dir: 1 | -1) {
    deps.setAutoSpin(false);
    livePanX = clampPanX(livePanX + dir * panMetresPerPixel() * (getCanvasBounds().height || 300) * 0.2);
    syncCameraUiState(true);
  }

  function nudgeZoom(factor: number) {
    deps.setAutoSpin(false);
    liveZoom = clampZoom(liveZoom * factor);
    syncCameraUiState(true);
  }

  function focusAt(clientX: number, clientY: number): boolean {
    const pickCam = deps.isFlat2D() && deps.getOrthoCamera() ? deps.getOrthoCamera() : deps.getCamera();
    const rig = deps.getRig();
    if (!rig || !pickCam || !deps.getCanvas()) return false;
    const rect = getCanvasBounds();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, pickCam);
    const hit = pickFocusPoint(raycaster, deps.getPairGroup() ?? rig.root);
    if (!hit) return false;
    deps.setAutoSpin(false);
    deps.setFocusPoint(hit);
    livePanX = 0;
    livePanY = 0;
    liveZoom = clampZoom(liveZoom * 1.6);
    syncCameraUiState(true);
    return true;
  }

  function readView(): StudioView {
    syncCameraUiState(true);
    return {
      yaw: liveYaw,
      pitch: livePitch,
      zoom: liveZoom,
      panX: livePanX,
      panY: livePanY,
      focus: deps.getFocusPoint()?.toArray() ?? null,
      pass: deps.getPassMode(),
    };
  }

  function applyView(view: StudioView) {
    deps.setAutoSpin(false);
    liveYaw = view.yaw;
    livePitch = view.pitch;
    liveZoom = view.zoom;
    livePanX = view.panX;
    livePanY = view.panY;
    syncCameraUiState(true);
    deps.setFocusPoint(view.focus ? new THREE.Vector3().fromArray(view.focus) : null);
    deps.setPassMode(view.pass);
  }

  function parseAndApplyView(raw: StudioView, forcePaired = false) {
    const view = parseStudioView(raw);
    if (view && (forcePaired || !deps.isPaired())) applyView(view);
  }

  function resetOrbit() {
    const cameraMode = deps.getCameraMode();
    const paired = deps.isPaired();
    deps.setAutoSpin(false);
    touchVelYaw = 0;
    touchVelPitch = 0;
    liveYaw = paired || cameraMode.startsWith('port-') ? 0 : deps.initialYawDeg;
    livePitch = paired ? 4 : cameraMode.startsWith('port-') ? 0 : deps.initialPitchDeg;
    liveZoom = paired ? 1 : deps.initialZoom;
    livePanY = 0;
    livePanX = 0;
    syncCameraUiState(true);
    deps.setFocusPoint(null);
  }

  function applyPresetOrbit(cameraMode: Rig3DCameraPreset, initialYawDeg: number, initialPitchDeg: number) {
    leaveFlight();
    if (!cameraMode.startsWith('port-') && beforeTrackingZoom !== undefined) {
      liveZoom = beforeTrackingZoom;
      beforeTrackingZoom = undefined;
    }
    if (cameraMode.startsWith('port-')) {
      beforeTrackingZoom ??= liveZoom;
      liveYaw = livePitch = 0;
      liveZoom = 1;
      deps.setAutoSpin(false);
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
    deps.setFocusPoint(null);
  }

  function fly() {
    const camera = deps.getCamera();
    if (!camera || !deps.isCanFly()) return;
    deps.setAutoSpin(false);
    touchVelYaw = touchVelPitch = 0;
    deps.setFlight(createFreeCamera(camera));
    deps.getViewport()?.focus({ preventScroll: true });
  }

  function leaveFlight() {
    deps.getFlight()?.clear();
    deps.setFlight(undefined);
  }

  function flightStep(step: readonly [string, number, number, number]) {
    const d = deps.getFlightSpeed() * 0.18;
    deps.getFlight()?.move(step[1] * d, step[2] * d, step[3] * d);
    deps.getViewport()?.focus({ preventScroll: true });
  }

  function turnCameraTo(yaw: number, pitch: number) {
    settlePending = false;
    const motion = deps.getMotionCadence?.();
    const shouldEase = deps.isIllustrated() || (motion?.stepCameraTurn && motion.cadence !== 'smooth');
    if (shouldEase) viewTurn = startViewTurn(liveYaw, livePitch, yaw, pitch, performance.now(), motion);
    else {
      viewTurn = null;
      liveYaw = yaw;
      livePitch = pitch;
    }
    syncCameraUiState(true);
  }

  function viewAngle(id: ViewAngle) {
    deps.setAutoSpin(false);
    if (id === 'below' || id === 'above') deps.setTiltUnlocked(true);
    const v = angleSet('studio')!.views.find((view) => view.id === id)!;
    const keepsTilt = id === 'back-three-quarter' || ((id === 'side' || id === 'back') && deps.isFlat2D() && !deps.isTiltUnlocked());
    turnCameraTo(v.yawDeg ?? liveYaw, keepsTilt ? livePitch : v.pitchDeg);
  }

  function goToView(setId: string, viewId: string) {
    if (setId === 'studio') return viewAngle(viewId as ViewAngle);
    const v = angleSet(setId)?.views.find((view) => view.id === viewId);
    if (!v) return;
    deps.setAutoSpin(false);
    if (deps.isFlat2D() && Math.abs(v.pitchDeg - 4) > 6) deps.setTiltUnlocked(true);
    turnCameraTo(v.yawDeg ?? liveYaw, !deps.isFlat2D() || deps.isTiltUnlocked() ? v.pitchDeg : livePitch);
  }

  function stepOrbitMotion(dt: number, stepDt = dt) {
    const autoSpin = deps.isAutoSpin();
    const motion = deps.getMotionCadence?.();
    if (viewTurn) {
      if (dragging || autoSpin) viewTurn = null;
      else {
        const steppedTurn = !!(motion?.stepCameraTurn && motion.cadence !== 'smooth');
        const step = sampleViewTurn(viewTurn, performance.now(), motion);
        const changed = Math.abs(step.yawDeg - liveYaw) > 1e-4 || Math.abs(step.pitchDeg - livePitch) > 1e-4;
        liveYaw = step.yawDeg;
        livePitch = step.pitchDeg;
        if (step.done) viewTurn = null;
        if (step.done || (steppedTurn && changed)) syncCameraUiState(true);
        else if (!steppedTurn) syncCameraUiState(false);
      }
    } else if (
      settlePending &&
      !dragging &&
      !autoSpin &&
      activePointers.size === 0 &&
      Math.abs(touchVelYaw) <= 0.4 &&
      Math.abs(touchVelPitch) <= 0.4
    ) {
      settlePending = false;
      if (deps.isSnapping() && !deps.getFlight()) {
        const target = settleTarget(deps.getSnapSet(), liveYaw, livePitch);
        if (target) viewTurn = startViewTurn(liveYaw, livePitch, target.yawDeg, target.pitchDeg, performance.now(), motion);
      }
    }
    if (autoSpin && !dragging) {
      const steppedSpin = !!(motion?.stepCameraTurn && motion.cadence !== 'smooth');
      touchVelYaw = 0;
      touchVelPitch = 0;
      if (steppedSpin) {
        if (stepDt > 0) {
          liveYaw = (liveYaw + stepDt * 36) % 360;
          syncCameraUiState(true);
        }
      } else {
        liveYaw = (liveYaw + dt * 36) % 360;
        syncCameraUiState(false);
      }
    } else if (!dragging && activePointers.size === 0 && (Math.abs(touchVelYaw) > 0.4 || Math.abs(touchVelPitch) > 0.4)) {
      const cameraMode = deps.getCameraMode();
      liveYaw = (liveYaw + touchVelYaw * dt + 360) % 360;
      if (!deps.isFlat2D() || deps.isTiltUnlocked() || cameraMode.startsWith('port-') || cameraMode === 'perineal') {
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
  }

  function pointerDistance(): number {
    const pts = [...activePointers.values()];
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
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
    const rig = deps.getRig();
    const camera = deps.getCamera();
    const canvasEl = deps.getCanvas();
    const tool = deps.getTool();
    const wardrobe = deps.getWardrobe();
    if (!rig || !camera || !canvasEl || !(tool || wardrobe) || rig.kind !== 'procedural') return false;
    const rect = canvasEl.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((2 * (e.clientX - rect.left)) / rect.width - 1, 1 - (2 * (e.clientY - rect.top)) / rect.height), camera);
    const root = rig.root;
    const hit = timed('surface pick', () => pickSurface(ray, root));
    if (!hit && deps.isClothing() && rig.dressing?.stowed && !rig.dressing.active) {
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
    if (deps.isClothing()) wardrobe?.start(e, hit, rect.width);
    else tool?.start(e, hit, rig, rect.width);
    return true;
  }

  function applyFluidBrushAt(e: PointerEvent, force = false): boolean {
    const rig = deps.getRig();
    const camera = deps.getCamera();
    const canvasEl = deps.getCanvas();
    if (!rig || !camera || !canvasEl || !deps.isTouchToolMode()) return false;
    const now = performance.now();
    if (!force && now - lastBrushMs < 32) return true;
    const rect = getCanvasBounds();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((2 * (e.clientX - rect.left)) / rect.width - 1, 1 - (2 * (e.clientY - rect.top)) / rect.height), camera);
    const hit = pickSurface(ray, rig.root);
    if (!hit) return false;
    lastBrushMs = now;
    const onFluid = deps.getOnFluidSurfaceInteract?.();
    if (onFluid) {
      onFluid({
        point: hit.point.clone(),
        normal: hit.face?.normal?.clone(),
        tool: deps.getFluidTool(),
        brushRadiusMm: deps.getFluidBrushRadiusMm(),
        fluidTypeId: deps.getFluidTypeId(),
      });
    } else if (rig.fluidSystem) {
      const tool = deps.getFluidTool();
      const radiusMm = deps.getFluidBrushRadiusMm();
      if (tool === 'emit') {
        rig.fluidSystem.depositSurfaceFluid({ point: hit.point, space: 'world', radiusMm, wetness: 0.75, thickness: 0.65 });
      } else if (tool === 'lick') {
        rig.fluidSystem.lickSurface({ point: hit.point, space: 'world', radiusMm });
      } else if (tool === 'wipe') {
        rig.fluidSystem.wipeSurface({ point: hit.point, space: 'world', radiusMm: radiusMm * 1.4 });
      } else if (tool === 'insert') {
        const portId = deps.getInspectionPortId() || 'mouth';
        rig.fluidSystem.depositPortFluid(portId, 2.5);
        rig.fluidSystem.setPortLeakEnabled(portId, true);
      }
    }
    return true;
  }

  function onDoubleClick(e: MouseEvent) {
    if (deps.getFlight() || deps.isSculpting() || deps.isClothing()) return;
    if ((e.target as HTMLElement).closest('button')) return;
    if (!focusAt(e.clientX, e.clientY)) resetOrbit();
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.target !== e.currentTarget) return;
    const flight = deps.getFlight();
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
    const cameraMode = deps.getCameraMode();
    if (deps.isSculpting() && (e.key === '[' || e.key === ']')) deps.getTool()?.nudge(e.key === ']' ? 1 : -1);
    else if (h && e.shiftKey) {
      livePanX = clampPanX(livePanX + h * pan);
      syncCameraUiState(true);
    } else if (h && deps.isSnapping()) {
      const yaw = stepView(deps.getSnapSet(), liveYaw, h as -1 | 1);
      if (yaw !== null) turnCameraTo(yaw, livePitch);
    } else if (h) {
      liveYaw = (liveYaw + h * 6 + 360) % 360;
      syncCameraUiState(true);
    } else if (v && e.shiftKey) {
      livePanY = clampPanY(livePanY + v * pan);
      syncCameraUiState(true);
    } else if (v) {
      if (!deps.isFlat2D() || deps.isTiltUnlocked() || cameraMode.startsWith('port-') || cameraMode === 'perineal') {
        livePitch = clampPitchDeg(livePitch + v * 5);
        syncCameraUiState(true);
      }
    } else if (e.key === '+' || e.key === '=') nudgeZoom(1.2);
    else if (e.key === '-' || e.key === '_') nudgeZoom(1 / 1.2);
    else if (e.key === '0' || e.key === 'Home') resetOrbit();
    else handled = false;
    if (handled) {
      deps.setAutoSpin(false);
      e.preventDefault();
    }
  }

  function onPointerDown(e: PointerEvent) {
    if ((e.target as HTMLElement).closest('button, summary, details, select, input')) return;
    if (deps.getFlight()) deps.getViewport()?.focus({ preventScroll: true });
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    deps.setAutoSpin(false);
    touchVelYaw = 0;
    touchVelPitch = 0;
    deps.setLastPointerType(e.pointerType);
    mousePanning = e.pointerType === 'mouse' && (e.button === 1 || e.button === 2 || e.shiftKey);
    const onSkin = deps.getOnSkinPointPick?.();
    if (onSkin && e.isPrimary && e.button === 0 && !e.shiftKey && activePointers.size === 1) {
      dragging = false;
      const rig = deps.getRig();
      const camera = deps.getCamera();
      const canvasEl = deps.getCanvas();
      if (!rig || !camera || !canvasEl || !deps.canPickSkinPoint()) {
        onSkin();
        return;
      }
      const rect = canvasEl.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((2 * (e.clientX - rect.left)) / rect.width - 1, 1 - (2 * (e.clientY - rect.top)) / rect.height), camera);
      const hit = pickSurface(ray, rig.root);
      onSkin(deps.pickSkinPoint?.(hit) as never);
      return;
    }
    if (
      deps.isTouchToolMode() &&
      !deps.isSculpting() &&
      !deps.isClothing() &&
      activePointers.size === 1 &&
      e.isPrimary &&
      e.button === 0 &&
      !e.shiftKey
    ) {
      if (applyFluidBrushAt(e, true)) {
        touchBrushPainting = true;
        dragging = false;
        return;
      }
    }
    if ((deps.isSculpting() || deps.isClothing()) && activePointers.size === 1 && e.isPrimary && e.button === 0 && !e.shiftKey && pick(e)) {
      dragging = false;
      return;
    }
    if (activePointers.size >= 2) {
      deps.getTool()?.cancel();
      deps.getWardrobe()?.cancel();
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
    const viewportEl = deps.getViewport();
    if (deps.getAnatomyLabelMode() !== 'off' && !dragging && !deps.isSculpting() && !deps.isClothing() && !deps.isTouchToolMode() && viewportEl) {
      const rect = viewportEl.getBoundingClientRect();
      deps.setPointerHover({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    } else if (dragging) {
      deps.setPointerHover(null);
    }
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touchBrushPainting && deps.isTouchToolMode()) {
      applyFluidBrushAt(e, false);
      return;
    }
    if (deps.getTool()?.move(e) || deps.getWardrobe()?.move(e)) return;
    const flight = deps.getFlight();
    if (activePointers.size >= 2 && pinchStartDist > 0) {
      const dist = pointerDistance();
      const midX = pointerMidX();
      const midY = pointerMidY();
      if (flight) {
        const unit = deps.getFlightSpeed() / 300;
        flight.move((lastMidX - midX) * unit, (midY - lastMidY) * unit, (dist - lastPinchDist) * unit);
        lastMidX = midX;
        lastMidY = midY;
        lastPinchDist = dist;
        return;
      }
      const mpp = panMetresPerPixel();
      livePanX = clampPanX(livePanX - (midX - lastMidX) * mpp);
      livePanY = clampPanY(livePanY + (midY - lastMidY) * mpp);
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
      if (mousePanning || deps.getTouchNavMode() === 'pan') flight.move((-dx * deps.getFlightSpeed()) / 300, (dy * deps.getFlightSpeed()) / 300, 0);
      else flight.look(dx * 0.004, dy * 0.004);
      return;
    }
    if (mousePanning || deps.getTouchNavMode() === 'pan') {
      const mpp = panMetresPerPixel();
      livePanY = clampPanY(livePanY + dy * mpp);
      livePanX = clampPanX(livePanX - dx * mpp);
      touchVelYaw = 0;
      touchVelPitch = 0;
      syncCameraUiState(false);
      return;
    }
    const touchScale = e.pointerType === 'touch' ? 1 / Math.sqrt(Math.max(1, liveZoom)) : 1;
    const dYaw = dx * (e.pointerType === 'touch' ? 0.56 * touchScale : 0.65);
    const cameraMode = deps.getCameraMode();
    const allowTilt = !deps.isFlat2D() || deps.isTiltUnlocked() || cameraMode.startsWith('port-') || cameraMode === 'perineal';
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

  function onPointerUp(e: PointerEvent) {
    if (!activePointers.has(e.pointerId)) return;
    touchBrushPainting = false;
    deps.getTool()?.finish(e);
    deps.getWardrobe()?.finish(e);
    const wasTap =
      !deps.isSculpting() &&
      !deps.isClothing() &&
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
      settlePending = true;
      if (e.pointerType !== 'touch' || wasTap || wasPinching || performance.now() - lastTouchMoveMs > 90) {
        touchVelYaw = 0;
        touchVelPitch = 0;
      }
    }
    if (wasTap && !deps.getFlight()) {
      const now = performance.now();
      if (now - lastTapMs < 300) {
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
    deps.setAutoSpin(false);
    const flight = deps.getFlight();
    if (flight) {
      flight.move(0, 0, deps.getFlightSpeed() * Math.log(wheelZoomFactor(e.deltaY, e.deltaMode)));
      return;
    }
    applyZoomAtClientPoint(wheelZoomFactor(e.deltaY, e.deltaMode), e.clientX, e.clientY, true);
  }

  function abandon(e: FocusEvent) {
    if (e.target !== window) return;
    deps.getTool()?.cancel();
    deps.getWardrobe()?.cancel();
    activePointers.clear();
    dragging = false;
    pinchStartDist = 0;
    lastPinchDist = 0;
    pinchActivated = false;
    touchVelYaw = 0;
    touchVelPitch = 0;
  }

  return {
    get yaw() {
      return liveYaw;
    },
    get pitch() {
      return livePitch;
    },
    get zoom() {
      return liveZoom;
    },
    get panX() {
      return livePanX;
    },
    get panY() {
      return livePanY;
    },
    get lastCamDist() {
      return lastCamDist;
    },
    set lastCamDist(v: number) {
      lastCamDist = v;
    },
    get lastOrthoWorldHeight() {
      return lastOrthoWorldHeight;
    },
    set lastOrthoWorldHeight(v: number) {
      lastOrthoWorldHeight = v;
    },
    get dragging() {
      return dragging;
    },
    markSettlePending() {
      settlePending = true;
    },
    syncCachedRect,
    getCanvasBounds,
    syncCameraUiState,
    stepOrbitMotion,
    readView,
    applyView,
    parseAndApplyView,
    resetOrbit,
    applyPresetOrbit,
    nudgePan,
    nudgePanX,
    nudgeZoom,
    fly,
    leaveFlight,
    flightStep,
    viewAngle,
    goToView,
    onDoubleClick,
    onKeyDown,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onWheel,
    abandon,
  };
}

export type StageCameraInput = ReturnType<typeof createStageCameraInput>;
