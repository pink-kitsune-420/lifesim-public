// Studio camera controls: limits, zoom toward the cursor, screen-space pan scale, adaptive near plane and focus
// picking. Pure helpers so the viewer component stays thin and the maths is testable.
import * as THREE from 'three';

export const STUDIO_ZOOM_MIN = 0.4;
/** Deep enough for millimetre detail from the closest framing preset. */
export const STUDIO_ZOOM_MAX = 14;
export const STUDIO_PITCH_MIN_DEG = -85;
export const STUDIO_PITCH_MAX_DEG = 85;
/** Horizontal pan limit either side of the framing target (metres). */
export const STUDIO_PAN_X_LIMIT = 0.9;

export function clampZoom(z: number): number {
  return Math.max(STUDIO_ZOOM_MIN, Math.min(STUDIO_ZOOM_MAX, z));
}

export function clampPitchDeg(p: number): number {
  return Math.max(STUDIO_PITCH_MIN_DEG, Math.min(STUDIO_PITCH_MAX_DEG, p));
}

/** Height (metres) of the view at the orbit target. */
export function viewHeightAt(dist: number, fovDeg: number): number {
  return 2 * dist * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
}

/** Metres at the orbit target per screen pixel, so a pan drag keeps the body under the pointer. */
export function metresPerPixel(dist: number, fovDeg: number, heightPx: number): number {
  return viewHeightAt(dist, fovDeg) / Math.max(1, heightPx);
}

/** Near clip plane for a camera `dist` metres from what it looks at: close enough for macro, far enough for depth. */
export function nearPlaneFor(dist: number): number {
  return Math.max(0.001, Math.min(0.04, dist * 0.02));
}

/** Wheel delta → zoom multiplier (smooth for trackpads, ~8 % per mouse notch). */
export function wheelZoomFactor(deltaY: number, deltaMode = 0): number {
  const px = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY;
  return Math.max(0.75, Math.min(1.33, Math.exp(-px * 0.0008)));
}

/**
 * Zoom by `factor` while keeping the point under the cursor fixed on screen. `ndcX`/`ndcY` are the cursor in
 * normalised device coordinates (-1..1, +y up); `dist` is the current camera distance. Returns the new zoom and the
 * pan change (metres along the camera's right and world up).
 */
export function zoomTowardCursor(input: { zoom: number; factor: number; dist: number; fovDeg: number; aspect: number; ndcX: number; ndcY: number }): {
  zoom: number;
  dPanX: number;
  dPanY: number;
} {
  const zoom = clampZoom(input.zoom * input.factor);
  const applied = zoom / input.zoom;
  if (!Number.isFinite(applied) || Math.abs(applied - 1) < 1e-9) return { zoom, dPanX: 0, dPanY: 0 };
  const h = viewHeightAt(input.dist, input.fovDeg);
  const k = 1 - 1 / applied;
  return { zoom, dPanX: input.ndcX * (h * input.aspect) * 0.5 * k, dPanY: input.ndcY * h * 0.5 * k };
}

/** Nearest visible surface of the character under the ray, ignoring ink outlines. */
export function pickFocusPoint(raycaster: THREE.Raycaster, root: THREE.Object3D): THREE.Vector3 | null {
  const targets: THREE.Object3D[] = [];
  root.traverseVisible((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || /outline/i.test(o.name)) return;
    const mat = mesh.material as THREE.Material | THREE.Material[];
    const first = Array.isArray(mat) ? mat[0] : mat;
    if (first && first.visible === false) return;
    targets.push(o);
  });
  const hits = raycaster.intersectObjects(targets, false);
  return hits.length ? hits[0]!.point.clone() : null;
}

/** Closer than this (camera to orbit target, metres), the studio asks the rig for a focus boost at the target. */
export const STUDIO_DETAIL_FOCUS_DIST_M = 0.6;

/**
 * Where the rig should refine one level deeper (T-2531): the double-click focus point when there is one, otherwise the
 * orbit target once the camera is close; null when neither applies.
 */
export function detailFocusPoint(focus: THREE.Vector3 | null, target: THREE.Vector3, camDist: number): THREE.Vector3 | null {
  if (focus) return focus;
  return camDist < STUDIO_DETAIL_FOCUS_DIST_M ? target : null;
}
