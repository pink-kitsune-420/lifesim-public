import * as THREE from 'three';
import { orbitPositionFromSpherical, SHARED_CAMERA_PRESETS } from '../camera/camera-rig';
import { syncOrthoCameraDirect } from '../rig2d/flat-anime-camera';
import type { Rig3DInstance } from './rig3d-types';

export type WorldCameraMode = 'third-person' | 'over-shoulder' | 'first-person' | 'isometric-25d' | 'free-orbit' | 'photo' | 'top-down' | 'side';

export interface WorldCameraOptions {
  mode: WorldCameraMode;
  yawRad: number;
  pitchRad: number;
  distanceM: number;
  fovDeg: number;
  headBob: boolean;
  panX: number;
  panZ: number;
}

export interface WorldRoomBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  ceilingY?: number;
  /** The lowest floor, when that isn't the one at 0. */
  floorY?: number;
  /** What to call the middle, where that isn't halfway between the walls. */
  middle?: { x: number; z: number };
}

export interface WorldCameraUpdateInput {
  camera: THREE.PerspectiveCamera;
  orthoCamera?: THREE.OrthographicCamera | null;
  aspect: number;
  dtSeconds: number;
  elapsedSeconds: number;
  playerRig?: Rig3DInstance | null;
  playerPos: { x: number; y: number; z: number };
  playerYawRad: number;
  locomotion: 'idle' | 'walk' | 'run';
  roomBounds?: WorldRoomBounds | null;
  allowFrontCutaway?: boolean;
  /** On the street: longer sight lines, and `solidAt` keeps the follow camera out of buildings. */
  outdoors?: boolean;
  /** How far to step back (1 = the view's own distance) and look ahead in metres, from `CameraSense`. */
  wide?: number;
  lead?: { x: number; z: number };
  solidAt?: (x: number, y: number, z: number) => boolean;
}

export interface WorldCameraController {
  getMode(): WorldCameraMode;
  setMode(mode: WorldCameraMode): void;
  getOptions(): WorldCameraOptions;
  setOptions(patch: Partial<WorldCameraOptions>): void;
  applyLookDelta(dxPx: number, dyPx: number): void;
  applyZoomDelta(delta: number): void;
  reset(): void;
  /** The world has been moved by this much under the camera, as when a storey becomes the one you're on. */
  moveBy(dx: number, dy: number, dz: number): void;
  update(input: WorldCameraUpdateInput): { activeCamera: THREE.Camera; isFirstPerson: boolean; isOrtho25D: boolean };
}

/** Starting tilt, distance and lens for each fixed-framing camera. A long lens keeps characters large and rooms undistorted. */
const FRAMING: Partial<Record<WorldCameraMode, { pitch: number; distance: number; fov: number; lookY: number }>> = {
  'top-down': { pitch: 0.82, distance: 7.6, fov: 30, lookY: 0.6 },
  side: { pitch: 0.13, distance: 7.6, fov: 30, lookY: 1.1 },
};
export const ISO_YAW = Math.PI / 4;
const ZOOM_MIN = 1.2;
const ZOOM_MAX = 22;

function clamp(n: number, lo: number, hi: number): number {
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo;
}

const _lookAt = new THREE.Vector3();
const _target = new THREE.Vector3();
const _desired = new THREE.Vector3();
const _probe = new THREE.Vector3();
const _bounded = new THREE.Vector3();
const _rayNdc = new THREE.Vector2();
const _floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _floorHit = new THREE.Vector3();
const _floorRaycaster = new THREE.Raycaster();

/** Pull a camera position inward along the target->camera ray so it stays inside the instanced room walls. */
export function pullCameraInsideBounds(
  target: THREE.Vector3,
  desiredCam: THREE.Vector3,
  bounds: WorldRoomBounds | null | undefined,
  marginM = 0.18,
  out?: THREE.Vector3,
): THREE.Vector3 {
  const dest = out ?? new THREE.Vector3();
  if (!bounds) return dest.copy(desiredCam);
  const minX = Math.min(bounds.minX, bounds.maxX) + marginM;
  const maxX = Math.max(bounds.minX, bounds.maxX) - marginM;
  const minZ = Math.min(bounds.minZ, bounds.maxZ) + marginM;
  const maxZ = Math.max(bounds.minZ, bounds.maxZ) - marginM;
  const maxY = (bounds.ceilingY ?? 3.1) - 0.14;
  const minY = (bounds.floorY ?? 0) + 0.2;
  const dx = desiredCam.x - target.x;
  const dy = desiredCam.y - target.y;
  const dz = desiredCam.z - target.z;
  let tMax = 1.0;

  if (dx > 1e-6 && desiredCam.x > maxX && maxX > target.x) tMax = Math.min(tMax, (maxX - target.x) / dx);
  if (dx < -1e-6 && desiredCam.x < minX && minX < target.x) tMax = Math.min(tMax, (minX - target.x) / dx);
  if (dz > 1e-6 && desiredCam.z > maxZ && maxZ > target.z) tMax = Math.min(tMax, (maxZ - target.z) / dz);
  if (dz < -1e-6 && desiredCam.z < minZ && minZ < target.z) tMax = Math.min(tMax, (minZ - target.z) / dz);
  if (dy > 1e-6 && desiredCam.y > maxY && maxY > target.y) tMax = Math.min(tMax, (maxY - target.y) / dy);
  if (dy < -1e-6 && desiredCam.y < minY) tMax = Math.min(tMax, (minY - target.y) / dy);

  tMax = clamp(tMax, 0.15, 1.0);
  return dest.set(target.x + dx * tMax, Math.max(minY, target.y + dy * tMax), target.z + dz * tMax);
}

export { computeWalkMoveVector } from '../world/walk-input';

/** Intersect screen NDC coordinates with the horizontal floor plane for click/tap-to-walk. */
export function raycastFloorTarget(ndcX: number, ndcY: number, camera: THREE.Camera, floorY = 0): { x: number; z: number } | null {
  _rayNdc.set(ndcX, ndcY);
  _floorRaycaster.setFromCamera(_rayNdc, camera);
  _floorPlane.constant = -floorY;
  const ok = _floorRaycaster.ray.intersectPlane(_floorPlane, _floorHit);
  if (!ok || !Number.isFinite(_floorHit.x) || !Number.isFinite(_floorHit.z)) return null;
  return { x: _floorHit.x, z: _floorHit.z };
}

export function createWorldCameraController(initial?: Partial<WorldCameraOptions>): WorldCameraController {
  const options: WorldCameraOptions = {
    mode: initial?.mode ?? 'third-person',
    yawRad: initial?.yawRad ?? Math.PI,
    pitchRad: initial?.pitchRad ?? 0.34,
    distanceM: initial?.distanceM ?? 3.35,
    fovDeg: clamp(initial?.fovDeg ?? 68, 55, 105),
    headBob: initial?.headBob ?? false,
    panX: initial?.panX ?? 0,
    panZ: initial?.panZ ?? 0,
  };

  const smoothCamPos = new THREE.Vector3(0, 1.8, 3.1);
  let hasSmooth = false;

  return {
    getMode: () => options.mode,
    // Level eye-line when switching into 1st-person POV (never inherit 3rd-person downward/upward tilt).
    setMode(mode) {
      const prevMode = options.mode;
      const from = FRAMING[prevMode];
      const to = FRAMING[mode];
      if (mode !== prevMode && (from || to)) {
        // These cameras have their own framing; leaving one goes back to the ordinary follow distance.
        options.pitchRad = to?.pitch ?? initial?.pitchRad ?? 0.34;
        options.distanceM = to?.distance ?? initial?.distanceM ?? 3.35;
        if (to) options.yawRad = 0;
        hasSmooth = false;
      }
      if (mode === 'over-shoulder' && prevMode !== mode) {
        const spec = SHARED_CAMERA_PRESETS['over-shoulder'];
        options.pitchRad = spec.pitchRad;
        options.distanceM = spec.distanceM;
        hasSmooth = false;
      } else if (mode === 'photo' && prevMode !== mode) {
        const spec = SHARED_CAMERA_PRESETS.photo;
        options.pitchRad = spec.pitchRad;
        options.distanceM = spec.distanceM;
        hasSmooth = false;
      }
      // Isometric reads best on the diagonal, where two sides of everything show.
      if (mode === 'isometric-25d' && prevMode !== mode)
        options.yawRad = Math.round((options.yawRad - ISO_YAW) / (Math.PI / 2)) * (Math.PI / 2) + ISO_YAW;
      options.mode = mode;
      if (mode === 'first-person') {
        options.pitchRad = prevMode !== 'first-person' ? 0 : clamp(options.pitchRad, -1.25, 1.25);
      } else if (mode === 'isometric-25d') {
        options.pitchRad = 0.59; // ~34 deg
      }
    },
    getOptions: () => ({ ...options }),
    setOptions(patch) {
      if (patch.mode) this.setMode(patch.mode);
      if (patch.yawRad !== undefined && Number.isFinite(patch.yawRad)) options.yawRad = patch.yawRad;
      if (patch.pitchRad !== undefined && Number.isFinite(patch.pitchRad)) {
        const minP = options.mode === 'first-person' ? -1.25 : 0.04;
        const maxP = options.mode === 'first-person' ? 1.25 : 1.35;
        options.pitchRad = clamp(patch.pitchRad, minP, maxP);
      }
      if (patch.distanceM !== undefined && Number.isFinite(patch.distanceM)) {
        options.distanceM = clamp(patch.distanceM, ZOOM_MIN, ZOOM_MAX);
      }
      if (patch.fovDeg !== undefined && Number.isFinite(patch.fovDeg)) {
        options.fovDeg = clamp(patch.fovDeg, 55, 105);
      }
      if (patch.headBob !== undefined) options.headBob = !!patch.headBob;
      if (patch.panX !== undefined && Number.isFinite(patch.panX)) options.panX = patch.panX;
      if (patch.panZ !== undefined && Number.isFinite(patch.panZ)) options.panZ = patch.panZ;
    },
    applyLookDelta(dxPx, dyPx) {
      options.yawRad -= dxPx * 0.0055;
      const minP = options.mode === 'first-person' ? -1.25 : 0.04;
      const maxP = options.mode === 'first-person' ? 1.25 : 1.35;
      const dir = options.mode === 'first-person' ? -1 : 1;
      options.pitchRad = clamp(options.pitchRad + dir * dyPx * 0.0045, minP, maxP);
    },
    applyZoomDelta(delta) {
      // Proportional, so each notch feels the same near and far.
      options.distanceM = clamp(options.distanceM * (1 + clamp(delta, -3, 3) * 0.09), ZOOM_MIN, FRAMING[options.mode] ? ZOOM_MAX : 14);
    },
    reset() {
      options.yawRad = initial?.yawRad ?? 0;
      const framing = FRAMING[options.mode];
      if (framing) options.yawRad = 0;
      else if (options.mode === 'isometric-25d') options.yawRad = ISO_YAW;
      options.pitchRad =
        framing?.pitch ?? (options.mode === 'first-person' ? 0 : options.mode === 'isometric-25d' ? 0.59 : (initial?.pitchRad ?? 0.34));
      options.distanceM = framing?.distance ?? initial?.distanceM ?? 3.35;
      options.panX = 0;
      options.panZ = 0;
      hasSmooth = false;
    },
    moveBy(dx, dy, dz) {
      smoothCamPos.x += dx;
      smoothCamPos.y += dy;
      smoothCamPos.z += dz;
    },
    update(input) {
      const {
        camera,
        orthoCamera,
        aspect,
        dtSeconds,
        elapsedSeconds,
        playerRig,
        playerPos,
        locomotion,
        roomBounds,
        allowFrontCutaway = false,
        outdoors = false,
        wide = 1,
        lead = { x: 0, z: 0 },
        solidAt,
      } = input;
      const framing = FRAMING[options.mode];
      const safeAspect = Math.max(0.2, Number.isFinite(aspect) ? aspect : 1);
      const isFirstPerson = options.mode === 'first-person';
      const isIso = options.mode === 'isometric-25d';

      playerRig?.setHeadVisible?.(!isFirstPerson);

      if (isFirstPerson) {
        const sockets = playerRig?.getInteractionSockets?.();
        const eyeSocket = sockets?.eyesCenter?.position;
        const bobY =
          options.headBob && locomotion !== 'idle'
            ? Math.sin(elapsedSeconds * (locomotion === 'run' ? 11.5 : 7.0)) * (locomotion === 'run' ? 0.032 : 0.016)
            : 0;
        const eyeX = eyeSocket ? eyeSocket.x : playerPos.x;
        const eyeY = (eyeSocket ? eyeSocket.y : playerPos.y + 1.54) + bobY;
        const eyeZ = eyeSocket ? eyeSocket.z : playerPos.z;
        camera.position.set(eyeX, eyeY, eyeZ);
        const lookDist = 1.5;
        const cosP = Math.cos(options.pitchRad);
        _lookAt.set(
          eyeX - Math.sin(options.yawRad) * cosP * lookDist,
          eyeY + Math.sin(options.pitchRad) * lookDist,
          eyeZ - Math.cos(options.yawRad) * cosP * lookDist,
        );
        camera.near = 0.03;
        camera.far = outdoors ? 420 : 45;
        camera.fov = options.fovDeg;
        camera.aspect = safeAspect;
        camera.lookAt(_lookAt);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        hasSmooth = false;
        return { activeCamera: camera, isFirstPerson: true, isOrtho25D: false };
      }

      const middle =
        roomBounds?.middle ??
        (roomBounds ? { x: (roomBounds.minX + roomBounds.maxX) / 2, z: (roomBounds.minZ + roomBounds.maxZ) / 2 } : { x: 0, z: 0 });
      const isShoulder = options.mode === 'over-shoulder';
      const isPhoto = options.mode === 'photo';
      const shoulderSpec = SHARED_CAMERA_PRESETS['over-shoulder'];
      const target =
        options.mode === 'free-orbit' || isPhoto
          ? _target.set(playerPos.x + options.panX, playerPos.y + (isPhoto ? 1.2 : 1.05), playerPos.z + options.panZ)
          : isShoulder
            ? _target.set(playerPos.x, playerPos.y + shoulderSpec.lookHeightM, playerPos.z)
            : isIso && roomBounds && !outdoors
              ? _target.set(playerPos.x * 0.55 + middle.x * 0.45, playerPos.y + 0.9, playerPos.z * 0.55 + middle.z * 0.45)
              : _target.set(playerPos.x, playerPos.y + (framing?.lookY ?? (allowFrontCutaway ? 1.04 : 1.24)), playerPos.z);

      if (framing && roomBounds && !outdoors) {
        // Drift toward the middle of the room so less of the view falls outside its walls.
        target.x += (middle.x - target.x) * 0.4;
        if (options.mode === 'top-down') target.z += (middle.z - target.z) * 0.3;
      }

      // The follow camera already looks the way you go, so it needs less.
      const ahead = options.mode === 'third-person' || isShoulder ? 0.3 : options.mode === 'free-orbit' || isPhoto ? 0 : 1;
      target.x += lead.x * ahead;
      target.z += lead.z * ahead;

      const pitch = isIso ? 0.59 : clamp(options.pitchRad, isPhoto ? -0.35 : 0.04, 1.35);
      // Streets need more surroundings in frame than a room does.
      const distance = options.distanceM * (framing && outdoors ? 1.15 : 1) * (options.mode === 'free-orbit' || isPhoto ? 1 : wide);
      const orb = orbitPositionFromSpherical(target, options.yawRad, pitch, distance, isShoulder ? shoulderSpec.shoulderOffsetM : 0);
      const desired = _desired.set(orb.x, orb.y, orb.z);

      const effectiveBounds =
        (options.mode === 'third-person' || isShoulder) && allowFrontCutaway && roomBounds
          ? { ...roomBounds, maxZ: roomBounds.maxZ + 1.55 }
          : roomBounds;
      let bounded = desired;
      if (options.mode === 'third-person' || isShoulder) {
        if (outdoors) {
          desired.y = Math.max(0.25, desired.y);
          bounded = _bounded.copy(desired);
          // Stop just short of the first wall between the player and the camera, without shoving into the player's face.
          const minT = Math.min(1, Math.max(0.42, 1.35 / Math.max(1.35, distance)));
          for (let i = 1; i <= 24; i++) {
            _probe.lerpVectors(target, desired, i / 24);
            if (!solidAt?.(_probe.x, _probe.y, _probe.z)) continue;
            bounded = _bounded.lerpVectors(target, desired, Math.max(minT, (i - 1.5) / 24));
            break;
          }
        } else bounded = pullCameraInsideBounds(target, desired, effectiveBounds, 0.18, _bounded);
      }
      if (!hasSmooth || (options.mode !== 'third-person' && !isShoulder)) {
        smoothCamPos.copy(bounded);
        hasSmooth = true;
      } else {
        const alpha = 1 - Math.exp(-Math.max(0.001, dtSeconds) * 14);
        smoothCamPos.lerp(bounded, alpha);
      }

      if (options.mode === 'side') {
        // Keep side view above ground so skyward drags never dive beneath the street plane.
        desired.y = Math.max(playerPos.y + 0.45, desired.y);
      }
      camera.position.copy(smoothCamPos);
      if (options.mode === 'side') camera.position.y = Math.max(playerPos.y + 0.45, camera.position.y);
      camera.near = framing ? 0.5 : outdoors ? 0.15 : 0.05;
      camera.far = outdoors ? 420 : 45;
      camera.fov = framing?.fov ?? (isShoulder ? shoulderSpec.fovDeg : isPhoto ? SHARED_CAMERA_PRESETS.photo.fovDeg : options.fovDeg);
      camera.aspect = safeAspect;
      camera.lookAt(target);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();

      if (isIso && orthoCamera) {
        // A phone is narrow, so it gets a taller view rather than a sliver of the street.
        const zoomed = options.distanceM / 3.35;
        const tall = Math.max(options.distanceM * (outdoors ? 2.9 : 1.42), ((outdoors ? 6 : 4.2) * zoomed) / safeAspect);
        syncOrthoCameraDirect({
          orthoCam: orthoCamera,
          target,
          worldHeight: clamp(tall * wide, 2.4, outdoors ? 40 : 12),
          aspect: safeAspect,
          yawRad: options.yawRad,
          pitchRad: pitch,
        });
        if (outdoors) {
          // Stay just inside the outdoor fog near-plane (45m) so streets stay crisp, with generous far plane for sky/hills.
          orthoCamera.position.lerpVectors(target, orthoCamera.position, 7);
          orthoCamera.near = 0.25;
          orthoCamera.far = 260;
          orthoCamera.updateProjectionMatrix();
          orthoCamera.updateMatrixWorld(true);
        }
        return { activeCamera: orthoCamera, isFirstPerson: false, isOrtho25D: true };
      }

      return { activeCamera: camera, isFirstPerson: false, isOrtho25D: false };
    },
  };
}
