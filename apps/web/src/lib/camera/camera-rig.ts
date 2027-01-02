// Shared camera preset & framing math unifying gameplay 3D camera, Live FPV,
// HUD-less Photo Mode, and Scene Studio director shots.
// Pure TS, zero DOM dependency, zero game.rng mutation.

export type SharedCameraPresetId =
  | 'third-person'
  | 'over-shoulder'
  | 'first-person'
  | 'top-down'
  | 'side'
  | 'isometric-25d'
  | 'free-orbit'
  | 'photo'
  | 'closeup'
  | 'medium'
  | 'ots'
  | 'two-shot'
  | 'wide';

export type DirectorShotPresetId = 'closeup' | 'medium' | 'ots' | 'two-shot' | 'wide';

export interface CameraFramingSpec {
  yawOffsetRad: number;
  pitchRad: number;
  distanceM: number;
  fovDeg: number;
  shoulderOffsetM: number;
  lookHeightM: number;
}

export interface SharedShotResult {
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export interface PhotoModeState {
  active: boolean;
  yawRad: number;
  pitchRad: number;
  distanceM: number;
  fovDeg: number;
  tiltDeg: number;
  panX: number;
  panY: number;
}

export const SHARED_CAMERA_PRESETS: Record<SharedCameraPresetId, CameraFramingSpec> = {
  'third-person': { yawOffsetRad: 0, pitchRad: 0.34, distanceM: 3.35, fovDeg: 68, shoulderOffsetM: 0, lookHeightM: 1.1 },
  'over-shoulder': { yawOffsetRad: 0, pitchRad: 0.14, distanceM: 1.95, fovDeg: 52, shoulderOffsetM: 0.38, lookHeightM: 1.46 },
  'first-person': { yawOffsetRad: 0, pitchRad: 0, distanceM: 0, fovDeg: 68, shoulderOffsetM: 0, lookHeightM: 1.56 },
  'top-down': { yawOffsetRad: 0, pitchRad: 0.82, distanceM: 7.6, fovDeg: 30, shoulderOffsetM: 0, lookHeightM: 0.6 },
  side: { yawOffsetRad: 0, pitchRad: 0.13, distanceM: 7.6, fovDeg: 30, shoulderOffsetM: 0, lookHeightM: 1.1 },
  'isometric-25d': { yawOffsetRad: Math.PI / 4, pitchRad: 0.59, distanceM: 7.6, fovDeg: 36, shoulderOffsetM: 0, lookHeightM: 0.9 },
  'free-orbit': { yawOffsetRad: 0, pitchRad: 0.34, distanceM: 3.6, fovDeg: 58, shoulderOffsetM: 0, lookHeightM: 1.15 },
  photo: { yawOffsetRad: 0, pitchRad: 0.18, distanceM: 2.8, fovDeg: 45, shoulderOffsetM: 0, lookHeightM: 1.2 },
  closeup: { yawOffsetRad: 0, pitchRad: 0.06, distanceM: 1.18, fovDeg: 32, shoulderOffsetM: 0.28, lookHeightM: 1.48 },
  medium: { yawOffsetRad: 0, pitchRad: 0.11, distanceM: 2.32, fovDeg: 38, shoulderOffsetM: 0.55, lookHeightM: 1.18 },
  ots: { yawOffsetRad: Math.PI, pitchRad: 0.12, distanceM: 1.26, fovDeg: 38, shoulderOffsetM: 0.52, lookHeightM: 1.38 },
  'two-shot': { yawOffsetRad: 0, pitchRad: 0.14, distanceM: 3.2, fovDeg: 42, shoulderOffsetM: 0, lookHeightM: 1.12 },
  wide: { yawOffsetRad: 0.68, pitchRad: 0.27, distanceM: 5.9, fovDeg: 46, shoulderOffsetM: 0, lookHeightM: 1.0 },
};

function clamp(n: number, lo: number, hi: number): number {
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo;
}

/** Spherical orbit camera position with optional horizontal shoulder offset perpendicular to view direction. */
export function orbitPositionFromSpherical(
  target: { x: number; y: number; z: number },
  yawRad: number,
  pitchRad: number,
  distanceM: number,
  shoulderOffsetM = 0,
): { x: number; y: number; z: number } {
  const cp = Math.cos(pitchRad);
  const sp = Math.sin(pitchRad);
  const sy = Math.sin(yawRad);
  const cy = Math.cos(yawRad);
  // Camera sits along (sy * cp, sp, cy * cp) from target; right vector perpendicular on XZ plane is (cy, 0, -sy).
  return {
    x: target.x + sy * cp * distanceM + cy * shoulderOffsetM,
    y: target.y + sp * distanceM,
    z: target.z + cy * cp * distanceM - sy * shoulderOffsetM,
  };
}

export function createDefaultPhotoState(initial?: Partial<PhotoModeState>): PhotoModeState {
  const spec = SHARED_CAMERA_PRESETS.photo;
  return clampPhotoState({
    active: initial?.active ?? false,
    yawRad: initial?.yawRad ?? Math.PI,
    pitchRad: initial?.pitchRad ?? spec.pitchRad,
    distanceM: initial?.distanceM ?? spec.distanceM,
    fovDeg: initial?.fovDeg ?? spec.fovDeg,
    tiltDeg: initial?.tiltDeg ?? 0,
    panX: initial?.panX ?? 0,
    panY: initial?.panY ?? 0,
  });
}

export function clampPhotoState(state: PhotoModeState): PhotoModeState {
  return {
    active: Boolean(state.active),
    yawRad: Number.isFinite(state.yawRad) ? state.yawRad : Math.PI,
    pitchRad: clamp(state.pitchRad, -0.45, 1.35),
    distanceM: clamp(state.distanceM, 0.85, 24),
    fovDeg: clamp(state.fovDeg, 22, 88),
    tiltDeg: clamp(state.tiltDeg, -25, 25),
    panX: clamp(state.panX, -4, 4),
    panY: clamp(state.panY, -2, 3),
  };
}

/** Shared director shot framing used by Scene Studio 3D (matches legacy computeShotPreset outputs exactly). */
export function computeSharedDirectorShot(
  preset: DirectorShotPresetId,
  actors: readonly { x: number; y: number; z: number; yawDeg: number }[],
): SharedShotResult {
  const primary = actors[0] ?? { x: 0, y: 0, z: 0, yawDeg: 0 };
  const second = actors[1] ?? primary;
  const rad = (primary.yawDeg * Math.PI) / 180;
  const fwdX = Math.sin(rad);
  const fwdZ = Math.cos(rad);
  const rightX = Math.cos(rad);
  const rightZ = -Math.sin(rad);

  switch (preset) {
    case 'closeup':
      return {
        pos: [primary.x + fwdX * 1.15 + rightX * 0.28, primary.y + 1.56, primary.z + fwdZ * 1.15 + rightZ * 0.28],
        target: [primary.x, primary.y + 1.48, primary.z],
        fov: SHARED_CAMERA_PRESETS.closeup.fovDeg,
      };
    case 'medium':
      return {
        pos: [primary.x + fwdX * 2.25 + rightX * 0.55, primary.y + 1.45, primary.z + fwdZ * 2.25 + rightZ * 0.55],
        target: [primary.x, primary.y + 1.18, primary.z],
        fov: SHARED_CAMERA_PRESETS.medium.fovDeg,
      };
    case 'ots':
      return {
        pos: [primary.x - fwdX * 1.15 + rightX * 0.52, primary.y + 1.58, primary.z - fwdZ * 1.15 + rightZ * 0.52],
        target: [
          actors.length > 1 ? second.x : primary.x + fwdX * 2.0,
          (actors.length > 1 ? second.y : primary.y) + 1.38,
          actors.length > 1 ? second.z : primary.z + fwdZ * 2.0,
        ],
        fov: SHARED_CAMERA_PRESETS.ots.fovDeg,
      };
    case 'two-shot': {
      const mx = (primary.x + second.x) * 0.5;
      const my = (primary.y + second.y) * 0.5;
      const mz = (primary.z + second.z) * 0.5;
      const dist = Math.max(2.6, Math.hypot(second.x - primary.x, second.z - primary.z) * 1.45 + 1.6);
      return {
        pos: [mx + fwdX * dist * 0.72 + rightX * dist * 0.45, my + 1.55, mz + fwdZ * dist * 0.72 + rightZ * dist * 0.45],
        target: [mx, my + 1.12, mz],
        fov: SHARED_CAMERA_PRESETS['two-shot'].fovDeg,
      };
    }
    case 'wide':
    default: {
      const cx = actors.length ? actors.reduce((s, a) => s + a.x, 0) / actors.length : 0;
      const cy = actors.length ? actors.reduce((s, a) => s + a.y, 0) / actors.length : 0;
      const cz = actors.length ? actors.reduce((s, a) => s + a.z, 0) / actors.length : 0;
      return {
        pos: [cx + 3.6, cy + 2.55, cz + 4.4],
        target: [cx, cy + 1.0, cz],
        fov: SHARED_CAMERA_PRESETS.wide.fovDeg,
      };
    }
  }
}
