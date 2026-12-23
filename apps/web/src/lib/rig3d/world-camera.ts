import * as THREE from 'three';
import { syncOrthoCameraDirect } from '../rig2d/flat-anime-camera';
import type { Rig3DInstance } from './rig3d-types';

export type WorldCameraMode = 'third-person' | 'first-person' | 'isometric-25d' | 'free-orbit';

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
}

export interface WorldCameraController {
  getMode(): WorldCameraMode;
  setMode(mode: WorldCameraMode): void;
  getOptions(): WorldCameraOptions;
  setOptions(patch: Partial<WorldCameraOptions>): void;
  applyLookDelta(dxPx: number, dyPx: number): void;
  applyZoomDelta(delta: number): void;
  reset(): void;
  update(input: WorldCameraUpdateInput): { activeCamera: THREE.Camera; isFirstPerson: boolean; isOrtho25D: boolean };
}

function clamp(n: number, lo: number, hi: number): number {
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo;
}

/** Pull a camera position inward along the target->camera ray so it stays inside the instanced room walls. */
export function pullCameraInsideBounds(
  target: THREE.Vector3,
  desiredCam: THREE.Vector3,
  bounds: WorldRoomBounds | null | undefined,
  marginM = 0.18,
): THREE.Vector3 {
  if (!bounds) return desiredCam.clone();
  const minX = Math.min(bounds.minX, bounds.maxX) + marginM;
  const maxX = Math.max(bounds.minX, bounds.maxX) - marginM;
  const minZ = Math.min(bounds.minZ, bounds.maxZ) + marginM;
  const maxZ = Math.max(bounds.minZ, bounds.maxZ) - marginM;
  const maxY = (bounds.ceilingY ?? 3.1) - 0.14;
  const dx = desiredCam.x - target.x;
  const dy = desiredCam.y - target.y;
  const dz = desiredCam.z - target.z;
  let tMax = 1.0;

  if (dx > 1e-6 && desiredCam.x > maxX && maxX > target.x) tMax = Math.min(tMax, (maxX - target.x) / dx);
  if (dx < -1e-6 && desiredCam.x < minX && minX < target.x) tMax = Math.min(tMax, (minX - target.x) / dx);
  if (dz > 1e-6 && desiredCam.z > maxZ && maxZ > target.z) tMax = Math.min(tMax, (maxZ - target.z) / dz);
  if (dz < -1e-6 && desiredCam.z < minZ && minZ < target.z) tMax = Math.min(tMax, (minZ - target.z) / dz);
  if (dy > 1e-6 && desiredCam.y > maxY && maxY > target.y) tMax = Math.min(tMax, (maxY - target.y) / dy);
  if (dy < -1e-6 && desiredCam.y < 0.2) tMax = Math.min(tMax, (0.2 - target.y) / dy);

  tMax = clamp(tMax, 0.15, 1.0);
  return new THREE.Vector3(target.x + dx * tMax, Math.max(0.2, target.y + dy * tMax), target.z + dz * tMax);
}

/** Convert keyboard WASD/arrows + optional mobile joystick into camera-relative world XZ motion. */
export function computeWalkMoveVector(
  keys: { forward?: boolean; backward?: boolean; left?: boolean; right?: boolean; sprint?: boolean },
  joystick: { x: number; y: number } | null | undefined,
  cameraYawRad: number,
): { moveX: number; moveZ: number; magnitude: number; sprint: boolean } {
  let localX = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  let localZ = (keys.backward ? 1 : 0) - (keys.forward ? 1 : 0);
  if (joystick && (Math.abs(joystick.x) > 0.04 || Math.abs(joystick.y) > 0.04)) {
    localX += joystick.x;
    localZ += joystick.y;
  }
  const mag = Math.hypot(localX, localZ);
  if (mag < 1e-4) return { moveX: 0, moveZ: 0, magnitude: 0, sprint: !!keys.sprint };
  const norm = Math.min(1, mag) / mag;
  const lx = localX * norm;
  const lz = localZ * norm;
  const cosY = Math.cos(cameraYawRad);
  const sinY = Math.sin(cameraYawRad);
  // Forward in camera space points along (-sinY, -cosY) in Three.js world XZ
  const moveX = lx * cosY + lz * sinY;
  const moveZ = -lx * sinY + lz * cosY;
  return { moveX, moveZ, magnitude: Math.min(1, mag), sprint: !!keys.sprint };
}

/** Intersect screen NDC coordinates with the horizontal floor plane for click/tap-to-walk. */
export function raycastFloorTarget(ndcX: number, ndcY: number, camera: THREE.Camera, floorY = 0): { x: number; z: number } | null {
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -floorY);
  const hit = new THREE.Vector3();
  const ok = raycaster.ray.intersectPlane(plane, hit);
  if (!ok || !Number.isFinite(hit.x) || !Number.isFinite(hit.z)) return null;
  return { x: hit.x, z: hit.z };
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
    setMode(mode) {
      options.mode = mode;
      if (mode === 'first-person') {
        options.pitchRad = clamp(options.pitchRad, -1.25, 1.25);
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
        options.distanceM = clamp(patch.distanceM, 1.2, 8.5);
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
      options.distanceM = clamp(options.distanceM + delta * 0.25, 1.2, 8.5);
    },
    reset() {
      options.yawRad = initial?.yawRad ?? 0;
      options.pitchRad = options.mode === 'isometric-25d' ? 0.59 : (initial?.pitchRad ?? 0.34);
      options.distanceM = initial?.distanceM ?? 3.35;
      options.panX = 0;
      options.panZ = 0;
      hasSmooth = false;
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
      } = input;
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
        const lookAtPos = new THREE.Vector3(
          eyeX - Math.sin(options.yawRad) * cosP * lookDist,
          eyeY + Math.sin(options.pitchRad) * lookDist,
          eyeZ - Math.cos(options.yawRad) * cosP * lookDist,
        );
        camera.near = 0.03;
        camera.far = 40;
        camera.fov = options.fovDeg;
        camera.aspect = safeAspect;
        camera.lookAt(lookAtPos);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        hasSmooth = false;
        return { activeCamera: camera, isFirstPerson: true, isOrtho25D: false };
      }

      const target =
        options.mode === 'free-orbit'
          ? new THREE.Vector3(playerPos.x + options.panX, playerPos.y + 1.05, playerPos.z + options.panZ)
          : isIso && roomBounds
            ? new THREE.Vector3(
                playerPos.x * 0.55 + ((roomBounds.minX + roomBounds.maxX) / 2) * 0.45,
                playerPos.y + 0.9,
                playerPos.z * 0.55 + ((roomBounds.minZ + roomBounds.maxZ) / 2) * 0.45,
              )
            : new THREE.Vector3(playerPos.x, playerPos.y + (allowFrontCutaway ? 1.04 : 1.24), playerPos.z);

      const pitch = isIso ? 0.59 : clamp(options.pitchRad, 0.04, 1.35);
      const cosP = Math.cos(pitch);
      const desired = new THREE.Vector3(
        target.x + Math.sin(options.yawRad) * cosP * options.distanceM,
        target.y + Math.sin(pitch) * options.distanceM,
        target.z + Math.cos(options.yawRad) * cosP * options.distanceM,
      );

      const effectiveBounds =
        options.mode === 'third-person' && allowFrontCutaway && roomBounds ? { ...roomBounds, maxZ: roomBounds.maxZ + 1.55 } : roomBounds;
      const bounded = options.mode === 'third-person' ? pullCameraInsideBounds(target, desired, effectiveBounds) : desired;
      if (!hasSmooth || options.mode !== 'third-person') {
        smoothCamPos.copy(bounded);
        hasSmooth = true;
      } else {
        const alpha = 1 - Math.exp(-Math.max(0.001, dtSeconds) * 14);
        smoothCamPos.lerp(bounded, alpha);
      }

      camera.position.copy(smoothCamPos);
      camera.near = 0.05;
      camera.far = 45;
      camera.fov = options.fovDeg;
      camera.aspect = safeAspect;
      camera.lookAt(target);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();

      if (isIso && orthoCamera) {
        syncOrthoCameraDirect({
          orthoCam: orthoCamera,
          target,
          worldHeight: clamp(options.distanceM * 1.42, 3.2, 8.6),
          aspect: safeAspect,
          yawRad: options.yawRad,
          pitchRad: pitch,
        });
        return { activeCamera: orthoCamera, isFirstPerson: false, isOrtho25D: true };
      }

      return { activeCamera: camera, isFirstPerson: false, isOrtho25D: false };
    },
  };
}
