import * as THREE from 'three';
import { clampZoom, STUDIO_ZOOM_MIN, viewHeightAt } from '../rig3d/studio-camera';
import type { Rig3DInstance } from '../rig3d/rig3d-types';
import type { MotionCadenceId } from '../presentation/motion-cadence';

export type Flat2DFramingMode = 'auto' | 'vn-portrait' | 'chibi';
export type Flat2DCadence = MotionCadenceId;

export const ORTHO_STANDOFF_M = 6.0;
export const ORTHO_NEAR_M = 0.05;
export const ORTHO_FAR_M = 20.0;

export interface SyncOrthoCameraInput {
  orthoCam: THREE.OrthographicCamera;
  perspCam: THREE.PerspectiveCamera;
  target: THREE.Vector3;
  dist: number;
  aspect: number;
  framingMode?: Flat2DFramingMode;
  rig?: Rig3DInstance | null;
  zoom?: number;
  panX?: number;
  panY?: number;
  yawRad?: number;
  preset?: string;
}

export interface OrthoSyncResult {
  halfHeight: number;
  worldHeight: number;
  target: THREE.Vector3;
}

function clamp(n: number, lo: number, hi: number): number {
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo;
}

/**
 * Align an orthographic camera seamlessly with the studio perspective orbit/framing state.
 * Uses a generous 6 m fixed standoff so extended limbs and macro close-ups never clip the near plane.
 */
export function syncOrthoCameraFromPerspective(input: SyncOrthoCameraInput): OrthoSyncResult {
  const {
    orthoCam,
    perspCam,
    target,
    dist,
    aspect,
    framingMode = 'auto',
    rig = null,
    zoom = 1,
    panX = 0,
    panY = 0,
    yawRad = 0,
    preset = 'full',
  } = input;

  const effectiveTarget = target.clone();
  const baseHalfH = Math.max(0.025, viewHeightAt(dist, perspCam.fov) * 0.5);
  let halfH = baseHalfH;

  if (framingMode === 'vn-portrait' && rig && preset !== 'mouth' && !preset.startsWith('port-') && preset !== 'perineal' && preset !== 'lower') {
    const m = rig.getBoundingMetrics();
    const joints = rig.getJointWorldPositions?.();
    const headSpan = rig.kind === 'procedural' && typeof rig.root.userData.headH === 'number' ? rig.root.userData.headH : m.height * 0.138;
    const headPos = joints?.head;
    const neckPos = joints?.neck;
    if (headPos && neckPos) {
      effectiveTarget.x = headPos.x * 0.45 + neckPos.x * 0.55;
      effectiveTarget.y = headPos.y * 0.48 + neckPos.y * 0.52 + headSpan * 0.06;
      effectiveTarget.z = headPos.z * 0.45 + neckPos.z * 0.55;
    } else {
      effectiveTarget.y = m.maxY - headSpan * 0.72;
    }
    if (panX) {
      effectiveTarget.x += Math.cos(yawRad) * panX;
      effectiveTarget.z -= Math.sin(yawRad) * panX;
    }
    if (panY) {
      effectiveTarget.y = clamp(effectiveTarget.y + panY, m.minY + 0.05, m.maxY + 0.18);
    }
    halfH = Math.max(0.04, (headSpan * 1.98) / Math.max(STUDIO_ZOOM_MIN, zoom));
  } else if (framingMode === 'chibi' && rig && preset === 'full') {
    const m = rig.getBoundingMetrics();
    effectiveTarget.y = m.minY + (target.y - m.minY) * 0.88;
    halfH = baseHalfH * 0.92;
  }

  const viewDir = perspCam.position.clone().sub(target);
  if (viewDir.lengthSq() < 1e-8) viewDir.set(0, 0, 1);
  else viewDir.normalize();

  const safeAspect = Math.max(0.15, Number.isFinite(aspect) ? aspect : 1);
  const halfW = halfH * safeAspect;
  const isCanalMacro = preset.startsWith('port-') || preset === 'perineal';
  const standoff = isCanalMacro ? Math.max(0.35, dist) : ORTHO_STANDOFF_M;

  orthoCam.position.copy(effectiveTarget).addScaledVector(viewDir, standoff);
  orthoCam.left = -halfW;
  orthoCam.right = halfW;
  orthoCam.top = halfH;
  orthoCam.bottom = -halfH;
  orthoCam.near = isCanalMacro ? -1.2 : ORTHO_NEAR_M;
  orthoCam.far = isCanalMacro ? 4.0 : ORTHO_FAR_M;
  orthoCam.zoom = 1;
  orthoCam.lookAt(effectiveTarget);
  orthoCam.updateProjectionMatrix();
  orthoCam.updateMatrixWorld(true);

  return {
    halfHeight: halfH,
    worldHeight: halfH * 2,
    target: effectiveTarget,
  };
}

/** Position an orthographic camera directly from orbit target, world height, yaw and pitch. */
export function syncOrthoCameraDirect(input: {
  orthoCam: THREE.OrthographicCamera;
  target: THREE.Vector3;
  worldHeight: number;
  aspect: number;
  yawRad: number;
  pitchRad: number;
}): OrthoSyncResult {
  const { orthoCam, target, worldHeight, aspect, yawRad, pitchRad } = input;
  const halfH = Math.max(0.025, worldHeight * 0.5);
  const safeAspect = Math.max(0.15, Number.isFinite(aspect) ? aspect : 1);
  const halfW = halfH * safeAspect;
  const cosP = Math.cos(pitchRad);

  orthoCam.position.set(
    target.x + Math.sin(yawRad) * cosP * ORTHO_STANDOFF_M,
    target.y + Math.sin(pitchRad) * ORTHO_STANDOFF_M,
    target.z + Math.cos(yawRad) * cosP * ORTHO_STANDOFF_M,
  );
  orthoCam.left = -halfW;
  orthoCam.right = halfW;
  orthoCam.top = halfH;
  orthoCam.bottom = -halfH;
  orthoCam.near = ORTHO_NEAR_M;
  orthoCam.far = ORTHO_FAR_M;
  orthoCam.zoom = 1;
  orthoCam.lookAt(target);
  orthoCam.updateProjectionMatrix();
  orthoCam.updateMatrixWorld(true);

  return { halfHeight: halfH, worldHeight: halfH * 2, target: target.clone() };
}

/** Exact world metres per screen pixel in orthographic projection. */
export function orthoMetresPerPixel(orthoCam: THREE.OrthographicCamera, heightPx: number): number {
  const span = Math.abs(orthoCam.top - orthoCam.bottom) / Math.max(0.01, orthoCam.zoom || 1);
  return span / Math.max(1, heightPx);
}

/** Orthographic cursor-anchored zoom maintaining exact pointer world coordinate under the cursor. */
export function zoomOrthoTowardCursor(input: { zoom: number; factor: number; worldHeight: number; aspect: number; ndcX: number; ndcY: number }): {
  zoom: number;
  dPanX: number;
  dPanY: number;
} {
  const zoom = clampZoom(input.zoom * input.factor);
  const applied = zoom / Math.max(0.01, input.zoom);
  if (!Number.isFinite(applied) || Math.abs(applied - 1) < 1e-9) return { zoom, dPanX: 0, dPanY: 0 };
  const h = Math.max(0.05, input.worldHeight);
  const k = 1 - 1 / applied;
  return {
    zoom,
    dPanX: input.ndcX * (h * Math.max(0.15, input.aspect)) * 0.5 * k,
    dPanY: input.ndcY * h * 0.5 * k,
  };
}

/**
 * Non-destructively apply stylized 2D Chibi head/body bone scaling for a single orthographic draw call.
 * Always invoke the returned `restore()` callback in `finally` before physics, picking, or next frame ticks run.
 */
export function applyChibiProportionsTemporary(rig: Rig3DInstance | null | undefined): () => void {
  if (!rig) return () => {};
  const hips = rig.root.getObjectByName('hips') as THREE.Bone | undefined;
  const head = rig.root.getObjectByName('head') as THREE.Bone | undefined;
  if (!hips && !head) return () => {};

  const savedHipsScale = hips?.scale.clone();
  const savedHipsY = hips?.position.y ?? 0;
  const savedHeadScale = head?.scale.clone();

  if (hips) {
    hips.scale.set(savedHipsScale!.x * 1.05, savedHipsScale!.y * 0.82, savedHipsScale!.z * 1.05);
    hips.position.y = savedHipsY * 0.82;
  }
  if (head && savedHeadScale) {
    head.scale.set(savedHeadScale.x * 1.32, savedHeadScale.y * 1.56, savedHeadScale.z * 1.32);
  }
  rig.root.updateMatrixWorld(true);

  let restored = false;
  return () => {
    if (restored) return;
    restored = true;
    if (hips && savedHipsScale) {
      hips.scale.copy(savedHipsScale);
      hips.position.y = savedHipsY;
    }
    if (head && savedHeadScale) {
      head.scale.copy(savedHeadScale);
    }
    rig.root.updateMatrixWorld(true);
  };
}
