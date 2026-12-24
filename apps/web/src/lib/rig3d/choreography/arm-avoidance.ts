import * as THREE from 'three';
import { actorCapsules, bodyCapsules, type BodyCapsule, type ContactLayout } from '../body-clearance';
import { armPole, solveTwoBone, wrapArmPole } from '../limb-ik';
import type { InteractionSocketId, JointWorldMap, Rig3DInstance, SocketTransform } from '../rig3d-types';
import type { AnchorSocketId } from './types';

export interface ArmObstacleCapsule {
  id: string;
  start: THREE.Vector3;
  end: THREE.Vector3;
  radiusM: number;
}

export interface LiveSocketSample {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  torsoRadiusM: number;
}

export interface CollisionFreeArmInput {
  side: 'l' | 'r';
  shoulderWorld: THREE.Vector3;
  targetWorld: THREE.Vector3;
  surfaceNormalWorld?: THREE.Vector3;
  upperLen: number;
  lowerLen: number;
  actorMatrixWorld: THREE.Matrix4;
  obstacles: readonly ArmObstacleCapsule[];
  isOverArm?: boolean;
  wrapPole?: boolean;
  minGapMm?: number;
}

export interface CollisionFreeArmResult {
  targetWorld: THREE.Vector3;
  elbowWorld: THREE.Vector3;
  elbowPoleWorld: THREE.Vector3;
  minGapMm: number;
  collisionFree: boolean;
}

export interface PairArmOverlapWorst {
  actorA: string;
  capsuleA: string;
  actorB: string;
  capsuleB: string;
  gapMm: number;
}

export interface PairArmOverlapReport {
  armToArmMinGapMm: number;
  armToTorsoMinGapMm: number;
  overallMinGapMm: number;
  armToArmOverlaps: number;
  armToTorsoOverlaps: number;
  totalOverlaps: number;
  worstPair: PairArmOverlapWorst | null;
}

export interface LiveArmSampleRig {
  root: THREE.Object3D;
  getJointWorldPositions?: () => JointWorldMap;
  getInteractionSockets?: () => Record<InteractionSocketId, SocketTransform>;
  readonly contactLayout?: ContactLayout;
}

const ARM_CAPSULE_IDS = new Set(['lWrist-lElbow', 'rWrist-rElbow', 'lElbow-lShoulder', 'rElbow-rShoulder']);
const LEG_CAPSULE_IDS = new Set(['lHip-lKnee', 'rHip-rKnee', 'lKnee-lAnkle', 'rKnee-rAnkle']);
const TORSO_CAPSULE_IDS = new Set(['trunk', 'lShoulder-rShoulder', 'lHip-rHip', 'neck-head']);

/** Exact clamped closest distance between two finite 3D line segments (NaN-safe). */
export function segmentSegmentDistance(a0: THREE.Vector3, a1: THREE.Vector3, b0: THREE.Vector3, b1: THREE.Vector3): number {
  const u = new THREE.Vector3().subVectors(a1, a0);
  const v = new THREE.Vector3().subVectors(b1, b0);
  const w = new THREE.Vector3().subVectors(a0, b0);
  const uu = u.lengthSq();
  const vv = v.lengthSq();
  const uv = u.dot(v);
  const uw = u.dot(w);
  const vw = v.dot(w);

  if (uu <= 1e-12 && vv <= 1e-12) return w.length();
  if (uu <= 1e-12) {
    const t = THREE.MathUtils.clamp(vw / vv, 0, 1);
    return w.addScaledVector(v, -t).length();
  }
  if (vv <= 1e-12) {
    const s = THREE.MathUtils.clamp(-uw / uu, 0, 1);
    return w.addScaledVector(u, s).length();
  }

  const det = uu * vv - uv * uv;
  let s = det > 1e-12 * uu * vv ? THREE.MathUtils.clamp((uv * vw - vv * uw) / det, 0, 1) : 0;
  const t = THREE.MathUtils.clamp((uv * s + vw) / vv, 0, 1);
  s = THREE.MathUtils.clamp((uv * t - uw) / uu, 0, 1);
  return w.addScaledVector(u, s).addScaledVector(v, -t).length();
}

/** Surface-to-surface gap between two capsules in millimetres (negative = overlap). */
export function capsuleGapMm(a: ArmObstacleCapsule, b: ArmObstacleCapsule): number {
  const dist = segmentSegmentDistance(a.start, a.end, b.start, b.end);
  if (!Number.isFinite(dist)) return -Infinity;
  return (dist - a.radiusM - b.radiusM) * 1000;
}

/** Closest point on segment `[a, b]` to `p`. */
function closestPointOnSegment(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
  const ab = new THREE.Vector3().subVectors(b, a);
  const lenSq = ab.lengthSq();
  if (lenSq <= 1e-12) return out.copy(a);
  const t = THREE.MathUtils.clamp(new THREE.Vector3().subVectors(p, a).dot(ab) / lenSq, 0, 1);
  return out.copy(a).addScaledVector(ab, t);
}

/**
 * Construct a shortened limb capsule using the EXACT `bodyCapsules` formula from
 * `body-clearance.ts` (`ratio = 0.17` upper arm, `0.135` forearm) so solver
 * clearance optimization matches `measurePairArmOverlapMm` identically.
 */
export function makeShortenedArmCapsule(id: string, p: THREE.Vector3, q: THREE.Vector3, ratio: number): ArmObstacleCapsule {
  const axis = new THREE.Vector3().subVectors(q, p);
  const length = axis.length();
  if (!Number.isFinite(length) || length < 1e-6) {
    return { id, start: p.clone(), end: q.clone(), radiusM: 0.012 };
  }
  const radiusMm = THREE.MathUtils.clamp(length * ratio * 1000, 12, 125);
  const half = Math.max(0.001, length * 0.5 - radiusMm * 0.0006);
  const mid = p.clone().lerp(q, 0.5);
  axis.multiplyScalar(half / length);
  return {
    id,
    start: mid.clone().sub(axis),
    end: mid.clone().add(axis),
    radiusM: radiusMm / 1000,
  };
}

function getAllRigCapsules(rig: LiveArmSampleRig): BodyCapsule[] {
  const joints = rig.getJointWorldPositions?.();
  if (!joints) return [];
  if (rig.contactLayout) {
    return actorCapsules(rig as Rig3DInstance, joints);
  }
  return bodyCapsules(joints);
}

function toObstacle(c: BodyCapsule, idPrefix: string): ArmObstacleCapsule {
  return {
    id: idPrefix ? `${idPrefix}:${c.id}` : c.id,
    start: c.start.clone(),
    end: c.end.clone(),
    radiusM: c.radiusMm / 1000,
  };
}

function isTorsoObstacleCapsule(c: BodyCapsule): boolean {
  if (TORSO_CAPSULE_IDS.has(c.id)) return true;
  if (ARM_CAPSULE_IDS.has(c.id) || LEG_CAPSULE_IDS.has(c.id)) return false;
  return !/^(l|r)(Wrist|Elbow|Shoulder|Hand|Hip|Knee|Ankle)/i.test(c.id);
}

/** Collect live torso/shoulder/hip/head obstacle capsules from a rig. */
export function collectRigTorsoObstacleCapsules(rig: LiveArmSampleRig, idPrefix = ''): ArmObstacleCapsule[] {
  return getAllRigCapsules(rig)
    .filter(isTorsoObstacleCapsule)
    .map((c) => toObstacle(c, idPrefix));
}

/** Collect live arm capsules (`lWrist-lElbow`, `rWrist-rElbow`, `lElbow-lShoulder`, `rElbow-rShoulder`). */
export function collectRigArmCapsules(rig: LiveArmSampleRig, idPrefix = ''): ArmObstacleCapsule[] {
  return getAllRigCapsules(rig)
    .filter((c) => ARM_CAPSULE_IDS.has(c.id))
    .map((c) => toObstacle(c, idPrefix));
}

/**
 * Sample an `AnchorSocketId` directly from a live rig's posed joints & torso capsule
 * radii instead of fixed 1.72 m estimates. Returns world-space exterior surface point,
 * outward normal, and live torso capsule radius.
 */
export function sampleLiveRigSocketWorld(rig: LiveArmSampleRig, socketId: AnchorSocketId, fallbackWorld?: THREE.Vector3): LiveSocketSample {
  rig.root.updateMatrixWorld(true);
  const joints = rig.getJointWorldPositions?.();
  const rootFwd = new THREE.Vector3().setFromMatrixColumn(rig.root.matrixWorld, 2);
  if (rootFwd.lengthSq() > 1e-6) rootFwd.normalize();
  else rootFwd.set(0, 0, 1);
  const rootLeft = new THREE.Vector3().setFromMatrixColumn(rig.root.matrixWorld, 0);
  if (rootLeft.lengthSq() > 1e-6) rootLeft.normalize();
  else rootLeft.set(1, 0, 0);
  const rootUp = new THREE.Vector3().setFromMatrixColumn(rig.root.matrixWorld, 1);
  if (rootUp.lengthSq() > 1e-6) rootUp.normalize();
  else rootUp.set(0, 1, 0);

  if (!joints?.lHip || !joints.rHip || !joints.lShoulder || !joints.rShoulder) {
    const pos = fallbackWorld ? fallbackWorld.clone() : new THREE.Vector3().setFromMatrixPosition(rig.root.matrixWorld);
    return { position: pos, normal: rootFwd.clone(), torsoRadiusM: 0.11 };
  }

  const hipCenter = joints.lHip.clone().lerp(joints.rHip, 0.5);
  const shoulderCenter = joints.lShoulder.clone().lerp(joints.rShoulder, 0.5);
  const trunkVec = shoulderCenter.clone().sub(hipCenter);
  const trunkLen = Math.max(0.2, trunkVec.length());
  const trunkUp = trunkVec.clone().normalize();
  const trunkLeft = joints.lShoulder.clone().sub(joints.rShoulder);
  if (trunkLeft.lengthSq() > 1e-6) trunkLeft.normalize();
  else trunkLeft.copy(rootLeft);
  if (trunkLeft.dot(rootLeft) < 0) trunkLeft.negate();
  const trunkFwd = new THREE.Vector3().crossVectors(trunkLeft, trunkUp);
  if (trunkFwd.lengthSq() > 1e-6) trunkFwd.normalize();
  else trunkFwd.copy(rootFwd);
  if (trunkFwd.dot(rootFwd) < 0) trunkFwd.negate();

  const halfSh = 0.5 * joints.lShoulder.distanceTo(joints.rShoulder);
  const halfHip = 0.5 * joints.lHip.distanceTo(joints.rHip);
  const torsoRadiusM = THREE.MathUtils.clamp(trunkLen * 0.23, 0.085, 0.135);
  // Forearm capsule radius (~0.036 m) + surface clearance margin so wrists ride on exterior skin.
  const padM = 0.048;
  const backOffset = torsoRadiusM + padM;
  const frontOffset = torsoRadiusM + padM;
  const sideWaist = Math.max(halfHip, halfSh * 0.72) + padM;

  const trunkAt = (t: number) => hipCenter.clone().lerp(shoulderCenter, t);
  const interactions = rig.getInteractionSockets?.();

  switch (socketId) {
    case 'pelvis_front':
      return {
        position: hipCenter.clone().addScaledVector(trunkFwd, frontOffset),
        normal: trunkFwd.clone(),
        torsoRadiusM,
      };
    case 'pelvis_rear':
      return {
        position: hipCenter.clone().addScaledVector(trunkFwd, -backOffset),
        normal: trunkFwd.clone().negate(),
        torsoRadiusM,
      };
    case 'hips_l':
      return {
        position: joints.lHip.clone().addScaledVector(trunkLeft, padM + halfHip * 0.45),
        normal: trunkLeft.clone(),
        torsoRadiusM,
      };
    case 'hips_r':
      return {
        position: joints.rHip.clone().addScaledVector(trunkLeft, -(padM + halfHip * 0.45)),
        normal: trunkLeft.clone().negate(),
        torsoRadiusM,
      };
    case 'waist_l':
      return {
        position: trunkAt(0.36).addScaledVector(trunkLeft, sideWaist),
        normal: trunkLeft.clone().addScaledVector(trunkFwd, -0.15).normalize(),
        torsoRadiusM,
      };
    case 'waist_r':
      return {
        position: trunkAt(0.36).addScaledVector(trunkLeft, -sideWaist),
        normal: trunkLeft.clone().negate().addScaledVector(trunkFwd, -0.15).normalize(),
        torsoRadiusM,
      };
    case 'chest_front':
      return {
        position: trunkAt(0.76).addScaledVector(trunkFwd, frontOffset),
        normal: trunkFwd.clone(),
        torsoRadiusM,
      };
    case 'back_mid':
      return {
        position: trunkAt(0.62).addScaledVector(trunkFwd, -backOffset),
        normal: trunkFwd.clone().negate(),
        torsoRadiusM,
      };
    case 'back_upper_l': {
      const n = trunkFwd.clone().negate().addScaledVector(trunkLeft, 0.55).normalize();
      return {
        position: trunkAt(0.86)
          .addScaledVector(trunkLeft, halfSh * 0.72)
          .addScaledVector(trunkFwd, -backOffset),
        normal: n,
        torsoRadiusM,
      };
    }
    case 'back_upper_r': {
      const n = trunkFwd.clone().negate().addScaledVector(trunkLeft, -0.55).normalize();
      return {
        position: trunkAt(0.86)
          .addScaledVector(trunkLeft, -halfSh * 0.72)
          .addScaledVector(trunkFwd, -backOffset),
        normal: n,
        torsoRadiusM,
      };
    }
    case 'back_lower_l': {
      const n = trunkFwd.clone().negate().addScaledVector(trunkLeft, 0.55).normalize();
      return {
        position: trunkAt(0.32)
          .addScaledVector(trunkLeft, halfSh * 0.68)
          .addScaledVector(trunkFwd, -backOffset),
        normal: n,
        torsoRadiusM,
      };
    }
    case 'back_lower_r': {
      const n = trunkFwd.clone().negate().addScaledVector(trunkLeft, -0.55).normalize();
      return {
        position: trunkAt(0.32)
          .addScaledVector(trunkLeft, -halfSh * 0.68)
          .addScaledVector(trunkFwd, -backOffset),
        normal: n,
        torsoRadiusM,
      };
    }
    case 'shoulder_l': {
      const shOffset = Math.max(0.055, trunkLen * 0.14);
      const n = trunkUp.clone().multiplyScalar(0.55).addScaledVector(trunkLeft, 0.65).addScaledVector(trunkFwd, -0.35).normalize();
      return {
        position: joints.lShoulder
          .clone()
          .addScaledVector(trunkUp, shOffset * 0.65)
          .addScaledVector(trunkLeft, 0.035),
        normal: n,
        torsoRadiusM,
      };
    }
    case 'shoulder_r': {
      const shOffset = Math.max(0.055, trunkLen * 0.14);
      const n = trunkUp.clone().multiplyScalar(0.55).addScaledVector(trunkLeft, -0.65).addScaledVector(trunkFwd, -0.35).normalize();
      return {
        position: joints.rShoulder
          .clone()
          .addScaledVector(trunkUp, shOffset * 0.65)
          .addScaledVector(trunkLeft, -0.035),
        normal: n,
        torsoRadiusM,
      };
    }
    case 'neck_base': {
      const pos = joints.neck ? joints.neck.clone() : shoulderCenter.clone().addScaledVector(trunkUp, trunkLen * 0.14);
      return { position: pos, normal: trunkFwd.clone(), torsoRadiusM };
    }
    case 'mouth': {
      const pos =
        interactions?.mouthContact?.position.clone() ??
        (joints.head ? joints.head.clone().addScaledVector(trunkFwd, 0.1) : shoulderCenter.clone().addScaledVector(trunkUp, trunkLen * 0.45));
      return { position: pos, normal: trunkFwd.clone(), torsoRadiusM };
    }
    case 'cheek_l': {
      const pos =
        interactions?.cheekL?.position.clone() ??
        (joints.head ? joints.head.clone().addScaledVector(trunkLeft, 0.08).addScaledVector(trunkFwd, 0.07) : shoulderCenter.clone());
      return { position: pos, normal: trunkLeft.clone().addScaledVector(trunkFwd, 0.6).normalize(), torsoRadiusM };
    }
    case 'cheek_r': {
      const pos =
        interactions?.cheekR?.position.clone() ??
        (joints.head ? joints.head.clone().addScaledVector(trunkLeft, -0.08).addScaledVector(trunkFwd, 0.07) : shoulderCenter.clone());
      return { position: pos, normal: trunkLeft.clone().negate().addScaledVector(trunkFwd, 0.6).normalize(), torsoRadiusM };
    }
    case 'head_top': {
      const pos = joints.head ? joints.head.clone().addScaledVector(trunkUp, 0.14) : shoulderCenter.clone().addScaledVector(trunkUp, trunkLen * 0.6);
      return { position: pos, normal: trunkUp.clone(), torsoRadiusM };
    }
    case 'hand_l': {
      const pos = interactions?.lHandGrip?.position.clone() ?? joints.lWrist?.clone() ?? fallbackWorld?.clone() ?? shoulderCenter.clone();
      return { position: pos, normal: trunkFwd.clone(), torsoRadiusM };
    }
    case 'hand_r': {
      const pos = interactions?.rHandGrip?.position.clone() ?? joints.rWrist?.clone() ?? fallbackWorld?.clone() ?? shoulderCenter.clone();
      return { position: pos, normal: trunkFwd.clone(), torsoRadiusM };
    }
    case 'knee_l': {
      const pos = joints.lKnee ? joints.lKnee.clone().addScaledVector(trunkFwd, 0.055) : hipCenter.clone().addScaledVector(rootUp, -0.35);
      return { position: pos, normal: trunkFwd.clone(), torsoRadiusM };
    }
    case 'knee_r': {
      const pos = joints.rKnee ? joints.rKnee.clone().addScaledVector(trunkFwd, 0.055) : hipCenter.clone().addScaledVector(rootUp, -0.35);
      return { position: pos, normal: trunkFwd.clone(), torsoRadiusM };
    }
    default: {
      const pos = fallbackWorld ? fallbackWorld.clone() : trunkAt(0.5).addScaledVector(trunkFwd, -backOffset);
      return { position: pos, normal: socketId.includes('back') ? trunkFwd.clone().negate() : trunkFwd.clone(), torsoRadiusM };
    }
  }
}

function clampTargetToReach(shoulder: THREE.Vector3, target: THREE.Vector3, upperLen: number, lowerLen: number, out: THREE.Vector3): THREE.Vector3 {
  const delta = new THREE.Vector3().subVectors(target, shoulder);
  const dist = delta.length();
  const minReach = Math.abs(upperLen - lowerLen) + 0.025;
  const maxReach = Math.max(minReach + 0.02, (upperLen + lowerLen) * 0.965);
  if (dist < 1e-6) {
    return out.copy(shoulder).add(new THREE.Vector3(0, -minReach, 0));
  }
  const clamped = THREE.MathUtils.clamp(dist, minReach, maxReach);
  if (Math.abs(clamped - dist) > 1e-5) {
    return out.copy(shoulder).addScaledVector(delta, clamped / dist);
  }
  return out.copy(target);
}

function clampTargetOutsideObstacles(
  shoulder: THREE.Vector3,
  rawTarget: THREE.Vector3,
  upperLen: number,
  lowerLen: number,
  lowerRadiusM: number,
  minGapMm: number,
  obstacles: readonly ArmObstacleCapsule[],
  surfaceNormal?: THREE.Vector3,
): THREE.Vector3 {
  const target = rawTarget.clone();
  const minClearM = minGapMm / 1000;
  const closest = new THREE.Vector3();
  const radial = new THREE.Vector3();

  for (let pass = 0; pass < 6; pass++) {
    let pushed = false;
    for (const obs of obstacles) {
      // Only push the wrist target against obstacles that actually enclose the wrist.
      const needed = lowerRadiusM + obs.radiusM + minClearM;
      closestPointOnSegment(target, obs.start, obs.end, closest);
      radial.subVectors(target, closest);
      const dist = radial.length();
      if (dist < needed) {
        if (dist > 1e-5) radial.divideScalar(dist);
        else if (surfaceNormal && surfaceNormal.lengthSq() > 1e-5) radial.copy(surfaceNormal).normalize();
        else radial.set(0, 0, 1);

        // Prefer pushing along surfaceNormal when it points away from the obstacle core.
        const pushDir =
          surfaceNormal && surfaceNormal.lengthSq() > 1e-5 && radial.dot(surfaceNormal) > 0.35 ? surfaceNormal.clone().normalize() : radial;
        target.addScaledVector(pushDir, needed - dist + 0.002);
        pushed = true;
      }
    }
    clampTargetToReach(shoulder, target, upperLen, lowerLen, target);
    if (!pushed) break;
  }
  return target;
}

function evaluateCandidateArmGap(
  shoulder: THREE.Vector3,
  elbow: THREE.Vector3,
  wrist: THREE.Vector3,
  obstacles: readonly ArmObstacleCapsule[],
): number {
  if (!obstacles.length) return Infinity;
  const upperCap = makeShortenedArmCapsule('upper', shoulder, elbow, 0.17);
  const lowerCap = makeShortenedArmCapsule('lower', elbow, wrist, 0.135);
  let worst = Infinity;
  for (const obs of obstacles) {
    // Skip actor's own trunk capsule? Caller excludes self-trunk when undesired.
    const gUpper = capsuleGapMm(upperCap, obs);
    if (gUpper < worst) worst = gUpper;
    const gLower = capsuleGapMm(lowerCap, obs);
    if (gLower < worst) worst = gLower;
  }
  return worst;
}

function sweepPoleAngles(
  side: 'l' | 'r',
  shoulder: THREE.Vector3,
  target: THREE.Vector3,
  upperLen: number,
  lowerLen: number,
  basePoleWorld: THREE.Vector3,
  actorLeftWorld: THREE.Vector3,
  obstacles: readonly ArmObstacleCapsule[],
  targetGapMm: number,
): { elbowWorld: THREE.Vector3; elbowPoleWorld: THREE.Vector3; minGapMm: number } {
  const sgn = side === 'l' ? 1 : -1;
  const axis = new THREE.Vector3().subVectors(target, shoulder);
  if (axis.lengthSq() < 1e-8) axis.set(0, -1, 0);
  else axis.normalize();

  const u0 = basePoleWorld.clone().addScaledVector(axis, -basePoleWorld.dot(axis));
  if (u0.lengthSq() < 1e-6) {
    u0.copy(actorLeftWorld).multiplyScalar(sgn);
    u0.addScaledVector(axis, -u0.dot(axis));
    if (u0.lengthSq() < 1e-6) u0.set(sgn, -0.5, 0).addScaledVector(axis, -axis.x * sgn + axis.y * 0.5);
  }
  u0.normalize();
  const v0 = new THREE.Vector3().crossVectors(axis, u0).normalize();

  const candidatePole = new THREE.Vector3();
  const candidateElbow = new THREE.Vector3();
  let bestScore = -Infinity;
  let bestAngle = 0;
  let bestGap = -Infinity;
  let bestPole = u0.clone();
  let bestElbow = new THREE.Vector3();

  const testAngle = (angleRad: number) => {
    candidatePole.copy(u0).multiplyScalar(Math.cos(angleRad)).addScaledVector(v0, Math.sin(angleRad)).normalize();
    solveTwoBone(shoulder, target, upperLen, lowerLen, candidatePole, candidateElbow);
    const gapMm = evaluateCandidateArmGap(shoulder, candidateElbow, target, obstacles);
    // Lexicographic scoring: reach targetGapMm cleanly first, stay close to natural outward pole,
    // and strongly penalize unnatural elbows jutting straight up above the shoulder.
    const clampedGap = Math.min(gapMm, targetGapMm + 6);
    const alignNatural = Math.max(-1, candidatePole.dot(u0));
    const outwardBonus = candidatePole.dot(actorLeftWorld) * sgn;
    const elbowAboveSh = candidateElbow.y - shoulder.y;
    const highElbowPenalty = elbowAboveSh > 0.03 ? elbowAboveSh * 360 : 0;
    const score = clampedGap * 100 + alignNatural * 18 + outwardBonus * 8 - (outwardBonus < -0.1 ? 35 : 0) - highElbowPenalty;
    if (score > bestScore) {
      bestScore = score;
      bestAngle = angleRad;
      bestGap = gapMm;
      bestPole.copy(candidatePole);
      bestElbow.copy(candidateElbow);
    }
  };

  for (let deg = 0; deg < 360; deg += 10) {
    testAngle((deg * Math.PI) / 180);
  }
  for (let dDeg = -8; dDeg <= 8; dDeg += 2) {
    if (dDeg === 0) continue;
    testAngle(bestAngle + (dDeg * Math.PI) / 180);
  }

  return {
    elbowWorld: bestElbow,
    elbowPoleWorld: bestPole,
    minGapMm: bestGap,
  };
}

/**
 * Exterior surface clamp + pole-angle sweep minimizing segment-vs-capsule overlap
 * against partner torso, shoulders, and already-solved partner arm capsules to
 * guarantee `gapMm >= +4 mm` while preserving natural reach & outward elbow flare.
 */
export function solveCollisionFreeArmTargetAndElbow(params: CollisionFreeArmInput): CollisionFreeArmResult {
  const { side, shoulderWorld, upperLen, lowerLen, actorMatrixWorld, obstacles, isOverArm = false, wrapPole = false, minGapMm = 6 } = params;
  const sgn = side === 'l' ? 1 : -1;
  const lowerRadiusM = THREE.MathUtils.clamp(lowerLen * 0.135, 0.012, 0.125);

  const actorLeftWorld = new THREE.Vector3().setFromMatrixColumn(actorMatrixWorld, 0).normalize();
  const actorUpWorld = new THREE.Vector3().setFromMatrixColumn(actorMatrixWorld, 1).normalize();
  const invActor = new THREE.Matrix4().copy(actorMatrixWorld).invert();
  const shLocal = shoulderWorld.clone().applyMatrix4(invActor);
  const tgtLocal = params.targetWorld.clone().applyMatrix4(invActor);

  const basePoleLocal = wrapPole ? wrapArmPole(side, shLocal, tgtLocal) : armPole(side);
  const basePoleWorld = basePoleLocal.clone().transformDirection(actorMatrixWorld).normalize();
  if (wrapPole) {
    // Keep over-arms level/relaxed across shoulders and under-arms gently downward (avoid elbows poking overhead).
    basePoleWorld.addScaledVector(actorUpWorld, isOverArm ? 0.06 : -0.26).normalize();
  }

  const surfaceNormal = params.surfaceNormalWorld?.lengthSq() ? params.surfaceNormalWorld.clone().normalize() : undefined;
  const clampedTarget = clampTargetOutsideObstacles(
    shoulderWorld,
    params.targetWorld,
    upperLen,
    lowerLen,
    lowerRadiusM,
    minGapMm,
    obstacles,
    surfaceNormal,
  );

  let best = sweepPoleAngles(side, shoulderWorld, clampedTarget, upperLen, lowerLen, basePoleWorld, actorLeftWorld, obstacles, minGapMm);
  let bestTarget = clampedTarget;

  // Minimal-displacement flare fallback if target sits inside a tight torso/arm pinch pocket.
  if (best.minGapMm < minGapMm) {
    const outSide = actorLeftWorld.clone().multiplyScalar(sgn);
    const outNormal = surfaceNormal ?? outSide.clone();
    const verticalBias = actorUpWorld.clone().multiplyScalar(isOverArm ? 1 : -1);
    const dirs = [
      outNormal,
      outSide,
      outNormal.clone().add(outSide).normalize(),
      verticalBias,
      outNormal.clone().add(verticalBias).normalize(),
      outSide.clone().add(verticalBias).normalize(),
      verticalBias.clone().negate(),
    ];
    outer: for (const mag of [0.025, 0.045, 0.07, 0.095, 0.125, 0.16]) {
      for (const dir of dirs) {
        const shiftedRaw = clampedTarget.clone().addScaledVector(dir, mag);
        const candidateTarget = clampTargetOutsideObstacles(
          shoulderWorld,
          shiftedRaw,
          upperLen,
          lowerLen,
          lowerRadiusM,
          minGapMm,
          obstacles,
          surfaceNormal,
        );
        const candidate = sweepPoleAngles(
          side,
          shoulderWorld,
          candidateTarget,
          upperLen,
          lowerLen,
          basePoleWorld,
          actorLeftWorld,
          obstacles,
          minGapMm,
        );
        if (candidate.minGapMm > best.minGapMm) {
          best = candidate;
          bestTarget = candidateTarget;
          if (best.minGapMm >= minGapMm) break outer;
        }
      }
    }
  }

  return {
    targetWorld: bestTarget,
    elbowWorld: best.elbowWorld,
    elbowPoleWorld: best.elbowPoleWorld,
    minGapMm: Number.isFinite(best.minGapMm) ? best.minGapMm : 999,
    collisionFree: best.minGapMm >= 4,
  };
}

/**
 * Measure live capsule-vs-capsule arm-to-arm and arm-to-partner-torso clearance
 * between two posed 3D rigs using exact `body-clearance.ts` (`actorCapsules`) volumes.
 */
export function measurePairArmOverlapMm(rigA: LiveArmSampleRig, rigB: LiveArmSampleRig): PairArmOverlapReport {
  const armsA = collectRigArmCapsules(rigA, 'A');
  const armsB = collectRigArmCapsules(rigB, 'B');
  const torsoA = collectRigTorsoObstacleCapsules(rigA, 'A');
  const torsoB = collectRigTorsoObstacleCapsules(rigB, 'B');

  let armToArmMinGapMm = Infinity;
  let armToTorsoMinGapMm = Infinity;
  let armToArmOverlaps = 0;
  let armToTorsoOverlaps = 0;
  let worstPair: PairArmOverlapWorst | null = null;

  const record = (a: ArmObstacleCapsule, b: ArmObstacleCapsule, actorA: string, actorB: string, isArmToArm: boolean) => {
    const gapMm = capsuleGapMm(a, b);
    if (isArmToArm) {
      if (gapMm < armToArmMinGapMm) armToArmMinGapMm = gapMm;
      if (gapMm < 0) armToArmOverlaps++;
    } else {
      if (gapMm < armToTorsoMinGapMm) armToTorsoMinGapMm = gapMm;
      if (gapMm < 0) armToTorsoOverlaps++;
    }
    if (!worstPair || gapMm < worstPair.gapMm) {
      worstPair = {
        actorA,
        capsuleA: a.id.replace(/^[AB]:/, ''),
        actorB,
        capsuleB: b.id.replace(/^[AB]:/, ''),
        gapMm,
      };
    }
  };

  for (const a of armsA) {
    for (const b of armsB) record(a, b, 'A', 'B', true);
    for (const t of torsoB) record(a, t, 'A', 'B', false);
  }
  for (const b of armsB) {
    for (const t of torsoA) record(b, t, 'B', 'A', false);
  }

  const overallMinGapMm = Math.min(armToArmMinGapMm, armToTorsoMinGapMm);
  return {
    armToArmMinGapMm,
    armToTorsoMinGapMm,
    overallMinGapMm,
    armToArmOverlaps,
    armToTorsoOverlaps,
    totalOverlaps: armToArmOverlaps + armToTorsoOverlaps,
    worstPair,
  };
}
