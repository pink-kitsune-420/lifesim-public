// VR comfort locomotion: teleport parabolic arc, smooth thumbstick walk,
// snap turn / smooth turn, and dynamic comfort vignette alpha.
// Pure TS, zero Three.js or DOM dependency, zero game.rng mutation.

import type { VRSettings } from './vr-settings';
import type { VRControllerState, VRHandedness, VRVec3 } from './xr-types';

export interface VRLocomotionInput {
  controllers: Record<VRHandedness, VRControllerState>;
  headYawRad: number;
  settings: VRSettings;
  groundAt: (x: number, z: number) => number;
  isBlocked: (x: number, y: number, z: number) => boolean;
  onTeleport?: (target: VRVec3) => boolean | void;
}

export interface VRLocomotionStepResult {
  /** World-space walk vector suitable for WorldController.step(). */
  moveX: number;
  moveZ: number;
  rigYawOffsetRad: number;
  vignetteAlpha: number;
  teleportAiming: boolean;
  teleportValid: boolean;
  teleportTarget: VRVec3 | null;
  teleportArc: readonly VRVec3[];
  snappedDeg: number;
  teleported: boolean;
}

const ARC_SAMPLES = 20;
const ARC_SPEED = 5.6;
const ARC_GRAVITY = 9.81;
const ARC_STEP_S = 0.055;
const MAX_TELEPORT_DIST_M = 8.0;

const STICK_DEADZONE = 0.18;
const SNAP_ENGAGE = 0.65;
const SNAP_RELEASE = 0.3;
const TELEPORT_ENGAGE = 0.65;
const TELEPORT_RELEASE = 0.35;

export function sampleTeleportArc(
  origin: VRVec3,
  forward: VRVec3,
  groundAt: (x: number, z: number) => number,
  isBlocked: (x: number, y: number, z: number) => boolean,
): { arc: VRVec3[]; target: VRVec3 | null; valid: boolean } {
  const len = Math.hypot(forward.x, forward.y, forward.z) || 1;
  let vx = (forward.x / len) * ARC_SPEED;
  let vy = (forward.y / len) * ARC_SPEED + 1.25;
  let vz = (forward.z / len) * ARC_SPEED;

  const arc: VRVec3[] = [{ x: origin.x, y: origin.y, z: origin.z }];
  let x = origin.x;
  let y = origin.y;
  let z = origin.z;

  for (let i = 1; i <= ARC_SAMPLES; i++) {
    vy -= ARC_GRAVITY * ARC_STEP_S;
    const nx = x + vx * ARC_STEP_S;
    const ny = y + vy * ARC_STEP_S;
    const nz = z + vz * ARC_STEP_S;

    if (Math.hypot(nx - origin.x, nz - origin.z) > MAX_TELEPORT_DIST_M) {
      arc.push({ x: nx, y: Math.max(groundAt(nx, nz), ny), z: nz });
      return { arc, target: null, valid: false };
    }
    if (isBlocked(nx, Math.max(ny, groundAt(nx, nz) + 0.5), nz)) {
      arc.push({ x: nx, y: Math.max(groundAt(nx, nz), ny), z: nz });
      return { arc, target: { x: nx, y: groundAt(nx, nz), z: nz }, valid: false };
    }
    const floor = groundAt(nx, nz);
    if (ny <= floor) {
      const target = { x: nx, y: floor, z: nz };
      arc.push(target);
      const valid = !isBlocked(target.x, floor + 0.5, target.z);
      return { arc, target, valid };
    }
    x = nx;
    y = ny;
    z = nz;
    arc.push({ x, y, z });
  }

  return { arc, target: null, valid: false };
}

export class VRLocomotionController {
  rigYawOffsetRad = 0;
  vignetteAlpha = 0;
  teleportAiming = false;
  teleportValid = false;
  teleportTarget: VRVec3 | null = null;
  teleportArc: VRVec3[] = [];

  private snapLatched = false;
  private pulseLeft = 0;

  reset(): void {
    this.rigYawOffsetRad = 0;
    this.vignetteAlpha = 0;
    this.teleportAiming = false;
    this.teleportValid = false;
    this.teleportTarget = null;
    this.teleportArc = [];
    this.snapLatched = false;
    this.pulseLeft = 0;
  }

  step(dtSeconds: number, input: VRLocomotionInput): VRLocomotionStepResult {
    const dt = Math.max(0, Math.min(0.1, dtSeconds));
    const { controllers, headYawRad, settings, groundAt, isBlocked, onTeleport } = input;
    const left = controllers.left;
    const right = controllers.right;

    let moveX = 0;
    let moveZ = 0;
    let moving = false;
    let turning = false;
    let snappedDeg = 0;
    let teleported = false;

    // 1. Smooth thumbstick walk (left stick)
    if (settings.locomotion === 'smooth' || settings.locomotion === 'both') {
      const sx = Math.abs(left.stickX) > STICK_DEADZONE ? left.stickX : 0;
      const sy = Math.abs(left.stickY) > STICK_DEADZONE ? left.stickY : 0;
      if (sx !== 0 || sy !== 0) {
        moving = true;
        // Forward in WebXR is -Z at yaw 0; stickY negative means push forward.
        const forward = -sy;
        const strafe = sx;
        const yaw = headYawRad;
        const fwdX = -Math.sin(yaw);
        const fwdZ = -Math.cos(yaw);
        const rightX = Math.cos(yaw);
        const rightZ = -Math.sin(yaw);
        moveX = fwdX * forward + rightX * strafe;
        moveZ = fwdZ * forward + rightZ * strafe;
        const mag = Math.hypot(moveX, moveZ);
        if (mag > 1) {
          moveX /= mag;
          moveZ /= mag;
        }
      }
    }

    // 2. Snap or smooth turn (right stick X)
    const rx = right.stickX;
    if (settings.turnMode === 'snap') {
      if (!this.snapLatched && Math.abs(rx) >= SNAP_ENGAGE) {
        const dir = rx > 0 ? -1 : 1;
        snappedDeg = dir * settings.snapAngleDeg;
        this.rigYawOffsetRad += (snappedDeg * Math.PI) / 180;
        this.snapLatched = true;
        this.pulseLeft = 0.12;
      } else if (this.snapLatched && Math.abs(rx) <= SNAP_RELEASE) {
        this.snapLatched = false;
      }
    } else if (Math.abs(rx) > STICK_DEADZONE) {
      turning = true;
      const radPerSec = (settings.smoothTurnDegPerSec * Math.PI) / 180;
      this.rigYawOffsetRad += -rx * radPerSec * dt;
    }

    // 3. Teleport arc (right stick pushed forward: stickY < -TELEPORT_ENGAGE)
    const allowTeleport = settings.locomotion === 'teleport' || settings.locomotion === 'both';
    const wantsAim = allowTeleport && right.connected && -right.stickY >= TELEPORT_ENGAGE;
    const keepsAim = allowTeleport && right.connected && this.teleportAiming && -right.stickY > TELEPORT_RELEASE;

    if (wantsAim || keepsAim) {
      this.teleportAiming = true;
      const sampled = sampleTeleportArc(right.pose.position, right.pose.forward, groundAt, isBlocked);
      this.teleportArc = sampled.arc;
      this.teleportTarget = sampled.target;
      this.teleportValid = sampled.valid;
    } else if (this.teleportAiming) {
      if (allowTeleport && this.teleportValid && this.teleportTarget) {
        const res = onTeleport?.(this.teleportTarget);
        if (res !== false) {
          teleported = true;
          this.pulseLeft = 0.12;
        }
      }
      this.teleportAiming = false;
      this.teleportArc = [];
      this.teleportTarget = null;
      this.teleportValid = false;
    }

    // 4. Comfort vignette smoothing
    if (this.pulseLeft > 0) this.pulseLeft = Math.max(0, this.pulseLeft - dt);
    const maxAlpha = settings.vignette === 'strong' ? 0.8 : settings.vignette === 'light' ? 0.45 : 0;
    const targetAlpha = maxAlpha === 0 ? 0 : this.pulseLeft > 0 ? maxAlpha * 0.85 : moving || turning ? maxAlpha : 0;
    const rate = targetAlpha > this.vignetteAlpha ? 12 : 7;
    this.vignetteAlpha += (targetAlpha - this.vignetteAlpha) * (1 - Math.exp(-dt * rate));
    if (this.vignetteAlpha < 0.002 && targetAlpha === 0) this.vignetteAlpha = 0;

    return {
      moveX,
      moveZ,
      rigYawOffsetRad: this.rigYawOffsetRad,
      vignetteAlpha: this.vignetteAlpha,
      teleportAiming: this.teleportAiming,
      teleportValid: this.teleportValid,
      teleportTarget: this.teleportTarget,
      teleportArc: this.teleportArc,
      snappedDeg,
      teleported,
    };
  }
}
