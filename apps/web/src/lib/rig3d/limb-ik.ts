import * as THREE from 'three';
import { BONE_ROM_LIMITS } from './anatomy-physiology';

function readInitialLegIkEnabled(): boolean {
  try {
    if (typeof window !== 'undefined' && typeof window.location?.search === 'string' && window.location.search.includes('legIk=')) {
      const val = new URLSearchParams(window.location.search).get('legIk');
      if (val === '0' || val === 'false') return false;
    }
  } catch {
    // Non-browser environment; default enabled.
  }
  return true;
}

let legIkEnabled = readInitialLegIkEnabled();

export function setLegIkEnabled(enabled: boolean): void {
  legIkEnabled = !!enabled;
}

export function isLegIkEnabled(): boolean {
  return legIkEnabled;
}

// The reach planner and the final arm solve need the same bend plane.
export function armPole(side: 'l' | 'r') {
  return new THREE.Vector3(side === 'l' ? 0.48 : -0.48, -0.78, -0.35).normalize();
}

/**
 * Adaptive outward wrap-around elbow pole for deep forward/across pair reaches
 * (hugs, dances, cuddles). Keeps `armPole` unchanged for furniture & single-actor poses,
 * flares elbows laterally around partner torsos, and separates over-shoulder arcs from
 * under-arm/waist arcs so arms never collide at the same height.
 */
export function wrapArmPole(side: 'l' | 'r', shoulderLocal: THREE.Vector3, targetLocal: THREE.Vector3): THREE.Vector3 {
  if (targetLocal.z <= 0.18) return armPole(side);
  const sgn = side === 'l' ? 1 : -1;
  const wrap01 = THREE.MathUtils.clamp((targetLocal.z - 0.18) / 0.34, 0, 1);
  const isHighReach = targetLocal.y >= shoulderLocal.y - 0.1;
  const x = THREE.MathUtils.lerp(0.48, 0.92, wrap01) * sgn;
  const y = isHighReach ? THREE.MathUtils.lerp(-0.78, -0.22, wrap01) : THREE.MathUtils.lerp(-0.78, -0.58, wrap01);
  const z = isHighReach ? THREE.MathUtils.lerp(-0.35, 0.12, wrap01) : THREE.MathUtils.lerp(-0.35, -0.18, wrap01);
  return new THREE.Vector3(x, y, z).normalize();
}

/**
 * Anatomical outward-and-forward knee pole vector for plantigrade & digitigrade Leg IK.
 * Rig convention: `+X` left, `+Y` up, `+Z` forward.
 */
export function legPole(side: 'l' | 'r', spreadRad = 0.12, forwardBias = 1.0): THREE.Vector3 {
  const sgn = side === 'l' ? 1 : -1;
  const spread = THREE.MathUtils.clamp(spreadRad, -0.25, 1.1);
  return new THREE.Vector3(sgn * Math.sin(spread), 0.04, Math.max(0.25, forwardBias) * Math.cos(spread)).normalize();
}

export interface LegJointLimits {
  hipFlexMinRad: number;
  hipFlexMaxRad: number;
  hipYawMinRad: number;
  hipYawMaxRad: number;
  hipSpreadMinRad: number;
  hipSpreadMaxRad: number;
  kneeFlexMinRad: number;
  kneeFlexMaxRad: number;
  kneeTwistMaxRad: number;
  anklePitchMinRad: number;
  anklePitchMaxRad: number;
}

export interface DigitigradeJointLimits extends LegJointLimits {
  hockMinRad: number;
  hockMaxRad: number;
  toePitchMinRad: number;
  toePitchMaxRad: number;
}

const DEG = Math.PI / 180;

export const DEFAULT_PLANTIGRADE_LIMITS: Readonly<LegJointLimits> = Object.freeze({
  hipFlexMinRad: -130 * DEG,
  hipFlexMaxRad: 40 * DEG,
  hipYawMinRad: -40 * DEG,
  hipYawMaxRad: 40 * DEG,
  hipSpreadMinRad: -28 * DEG,
  hipSpreadMaxRad: 60 * DEG,
  kneeFlexMinRad: 1 * DEG,
  kneeFlexMaxRad: 142 * DEG,
  kneeTwistMaxRad: 8 * DEG,
  anklePitchMinRad: -45 * DEG,
  anklePitchMaxRad: 60 * DEG,
});

export const DEFAULT_DIGITIGRADE_LIMITS: Readonly<DigitigradeJointLimits> = Object.freeze({
  ...DEFAULT_PLANTIGRADE_LIMITS,
  kneeFlexMinRad: 5 * DEG,
  kneeFlexMaxRad: 135 * DEG,
  hockMinRad: -40 * DEG,
  hockMaxRad: 85 * DEG,
  toePitchMinRad: -65 * DEG,
  toePitchMaxRad: 55 * DEG,
});

/**
 * Analytical 2-bone limb IK solver (Law of Cosines + pole vector).
 * Returns the elbow or knee in the same coordinate frame as the inputs.
 */
export function solveTwoBone(
  origin: THREE.Vector3,
  target: THREE.Vector3,
  upperLen: number,
  lowerLen: number,
  poleDir: THREE.Vector3,
  joint = new THREE.Vector3(),
  margin = 0.012,
): THREE.Vector3 {
  const toTarget = target.clone().sub(origin);
  const rawDist = toTarget.length();
  const minReach = Math.abs(upperLen - lowerLen) + margin;
  const maxReach = Math.max(minReach + 0.01, upperLen + lowerLen - margin);
  const d = THREE.MathUtils.clamp(rawDist, minReach, maxReach);
  const dir = rawDist > 1e-5 ? toTarget.divideScalar(rawDist) : new THREE.Vector3(0, -1, 0);

  const orthoPole = poleDir.clone().addScaledVector(dir, -poleDir.dot(dir));
  if (orthoPole.lengthSq() < 1e-6) orthoPole.set(0, -1, 0);
  orthoPole.normalize();

  const cosAlpha = THREE.MathUtils.clamp((upperLen * upperLen + d * d - lowerLen * lowerLen) / (2 * upperLen * d), -1, 1);
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));
  joint
    .copy(origin)
    .addScaledVector(dir, upperLen * cosAlpha)
    .addScaledVector(orthoPole, upperLen * sinAlpha);
  return joint;
}

export interface LegIK2BoneInput {
  side: 'l' | 'r';
  hipPos: THREE.Vector3;
  ankleTarget: THREE.Vector3;
  upperLen: number;
  lowerLen: number;
  poleDir?: THREE.Vector3;
  actorForward?: THREE.Vector3;
  actorUp?: THREE.Vector3;
  desiredFootYaw?: number;
  limits?: Partial<LegJointLimits>;
  margin?: number;
}

export interface LegIK2BoneResult {
  kneePos: THREE.Vector3;
  resolvedAnklePos: THREE.Vector3;
  thighDir: THREE.Vector3;
  shinDir: THREE.Vector3;
  /** Interior flexion angle at the knee (`0` = straight, `> 0` = bent backward). */
  kneeFlexRad: number;
  /** Signed sagittal flexion estimate at the hip (`< 0` = leg forward/up). */
  hipFlexRad: number;
  /** Counter-pitch ankle estimate to keep the sole level. */
  anklePitchRad: number;
  reached: boolean;
  clamped: boolean;
}

function lawOfCosinesDistance(a: number, b: number, flexRad: number): number {
  const interior = Math.PI - THREE.MathUtils.clamp(flexRad, 0.005, Math.PI - 0.005);
  return Math.sqrt(Math.max(1e-8, a * a + b * b - 2 * a * b * Math.cos(interior)));
}

/**
 * Pole-constrained 2-bone plantigrade Leg IK with anatomical knee hinge limits
 * and sagittal anti-flip guard so knees cannot hyperextend, fold past 142 deg,
 * or snap inward across the leg midline.
 */
export function solveLegIK2Bone(input: LegIK2BoneInput): LegIK2BoneResult {
  const limits: LegJointLimits = { ...DEFAULT_PLANTIGRADE_LIMITS, ...input.limits };
  const sgn = input.side === 'l' ? 1 : -1;
  const u = Math.max(0.05, input.upperLen);
  const l = Math.max(0.05, input.lowerLen);
  const margin = input.margin ?? 0.006;

  const up = (input.actorUp ? input.actorUp.clone() : new THREE.Vector3(0, 1, 0)).normalize();
  const fwdRaw = input.actorForward ? input.actorForward.clone() : new THREE.Vector3(0, 0, 1);
  fwdRaw.addScaledVector(up, -fwdRaw.dot(up));
  const fwd = fwdRaw.lengthSq() > 1e-6 ? fwdRaw.normalize() : new THREE.Vector3(0, 0, 1);
  // Left vector (`+X` in canonical rig frame: `up x fwd` when up=+Y, fwd=+Z).
  const leftAxis = new THREE.Vector3().crossVectors(up, fwd).normalize();

  const toTarget = input.ankleTarget.clone().sub(input.hipPos);
  const rawDist = toTarget.length();
  const dir = rawDist > 1e-5 ? toTarget.clone().divideScalar(rawDist) : up.clone().negate();

  const maxFlexDist = lawOfCosinesDistance(u, l, limits.kneeFlexMinRad);
  const minFlexDist = lawOfCosinesDistance(u, l, limits.kneeFlexMaxRad);
  const minReach = Math.max(Math.abs(u - l) + margin, minFlexDist);
  const maxReach = Math.max(minReach + 0.005, Math.min(u + l - margin, maxFlexDist));
  const d = THREE.MathUtils.clamp(rawDist, minReach, maxReach);
  const clamped = Math.abs(d - rawDist) > 1e-4;
  const reached = !clamped;

  const rawPole = input.poleDir ? input.poleDir.clone() : legPole(input.side);
  if (rawPole.lengthSq() < 1e-6) rawPole.copy(fwd);
  rawPole.normalize();

  // Pole anti-flip: prevent the bend plane from pointing behind the leg or collapsing medially.
  const lateralComponent = rawPole.dot(leftAxis) * sgn;
  const forwardComponent = rawPole.dot(fwd);
  if (lateralComponent < -0.02) {
    rawPole.addScaledVector(leftAxis, sgn * (-lateralComponent + 0.08));
  }
  if (forwardComponent < 0.05) {
    rawPole.addScaledVector(fwd, 0.35 - forwardComponent);
  }

  let orthoPole = rawPole.clone().addScaledVector(dir, -rawPole.dot(dir));
  if (orthoPole.lengthSq() < 1e-6) {
    orthoPole = fwd.clone().addScaledVector(dir, -fwd.dot(dir));
    if (orthoPole.lengthSq() < 1e-6) orthoPole.copy(leftAxis).multiplyScalar(sgn);
  }
  orthoPole.normalize();

  // If orthogonal projection inverted relative to actor forward (e.g. near-horizontal leg),
  // restore the forward/outward anatomical side so the knee bends anteriorly.
  if (orthoPole.dot(fwd) < -0.15 && orthoPole.dot(leftAxis) * sgn < 0.1) {
    orthoPole.negate();
  }

  const cosAlpha = THREE.MathUtils.clamp((u * u + d * d - l * l) / (2 * u * d), -1, 1);
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));
  const resolvedAnklePos = input.hipPos.clone().addScaledVector(dir, d);
  const kneePos = input.hipPos
    .clone()
    .addScaledVector(dir, u * cosAlpha)
    .addScaledVector(orthoPole, u * sinAlpha);

  const thighDir = kneePos.clone().sub(input.hipPos).normalize();
  const shinDir = resolvedAnklePos.clone().sub(kneePos).normalize();
  const kneeCos = THREE.MathUtils.clamp(thighDir.dot(shinDir), -1, 1);
  const kneeFlexRad = THREE.MathUtils.clamp(Math.acos(kneeCos), limits.kneeFlexMinRad, limits.kneeFlexMaxRad);

  const rawHipFlex = Math.atan2(-thighDir.dot(fwd), -thighDir.dot(up));
  const hipFlexRad = THREE.MathUtils.clamp(rawHipFlex, limits.hipFlexMinRad, limits.hipFlexMaxRad);
  const shinPitch = Math.atan2(shinDir.dot(fwd), -shinDir.dot(up));
  const anklePitchRad = THREE.MathUtils.clamp(-shinPitch, limits.anklePitchMinRad, limits.anklePitchMaxRad);

  return {
    kneePos,
    resolvedAnklePos,
    thighDir,
    shinDir,
    kneeFlexRad,
    hipFlexRad,
    anklePitchRad,
    reached,
    clamped,
  };
}

export interface LegIK3BoneInput {
  side: 'l' | 'r';
  hipPos: THREE.Vector3;
  toeTarget: THREE.Vector3;
  femurLen: number;
  tibiaLen: number;
  metatarsalLen: number;
  poleDir?: THREE.Vector3;
  actorForward?: THREE.Vector3;
  actorUp?: THREE.Vector3;
  /** Target hock elevation ratio (`0..1`) relative to the femur+tibia reach. */
  hockRatio?: number;
  /** Spring bias (`0..1`) pulling the hock posteriorly into a digitigrade Z-shape. */
  springBias?: number;
  /** Optional explicit metatarsal pitch from vertical (`0` = vertical, `> 0` = angled forward toward toe). */
  metatarsalPitchOverrideRad?: number;
  limits?: Partial<DigitigradeJointLimits>;
  margin?: number;
}

export interface LegIK3BoneResult {
  kneePos: THREE.Vector3;
  hockPos: THREE.Vector3;
  resolvedToePos: THREE.Vector3;
  femurDir: THREE.Vector3;
  tibiaDir: THREE.Vector3;
  metatarsalDir: THREE.Vector3;
  kneeFlexRad: number;
  hockAngleRad: number;
  toeCounterPitchRad: number;
  reached: boolean;
  clamped: boolean;
}

/**
 * Analytical 3-bone digitigrade Leg IK (femur -> tibia -> metatarsal) with hock ratio
 * and posterior spring bias. Places the hock posteriorly behind the hip-to-toe chord
 * and delegates femur/tibia to `solveLegIK2Bone` so the knee always bends anteriorly/outward
 * while the hock opens posteriorly.
 */
export function solveLegIK3Bone(input: LegIK3BoneInput): LegIK3BoneResult {
  const limits: DigitigradeJointLimits = { ...DEFAULT_DIGITIGRADE_LIMITS, ...input.limits };
  const sgn = input.side === 'l' ? 1 : -1;
  const f = Math.max(0.05, input.femurLen);
  const t = Math.max(0.05, input.tibiaLen);
  const m = Math.max(0.04, input.metatarsalLen);
  const margin = input.margin ?? 0.006;

  const up = (input.actorUp ? input.actorUp.clone() : new THREE.Vector3(0, 1, 0)).normalize();
  const fwdRaw = input.actorForward ? input.actorForward.clone() : new THREE.Vector3(0, 0, 1);
  fwdRaw.addScaledVector(up, -fwdRaw.dot(up));
  const fwd = fwdRaw.lengthSq() > 1e-6 ? fwdRaw.normalize() : new THREE.Vector3(0, 0, 1);
  const leftAxis = new THREE.Vector3().crossVectors(up, fwd).normalize();

  const poleDir = input.poleDir ? input.poleDir.clone().normalize() : legPole(input.side, 0.16, 1.0);
  const hockRatio = THREE.MathUtils.clamp(input.hockRatio ?? 0.55, 0.15, 0.92);
  const springBias = THREE.MathUtils.clamp(input.springBias ?? 0.35, 0.05, 0.85);

  const hipToToe = input.toeTarget.clone().sub(input.hipPos);
  const totalDist = hipToToe.length();
  const maxTotal = f + t + m - margin;
  const compression = THREE.MathUtils.clamp(1 - totalDist / Math.max(maxTotal, 1e-4), 0, 1);

  // Metatarsal leans forward from the raised posterior hock down to the toe pad.
  const defaultMetaPitch = THREE.MathUtils.clamp(
    THREE.MathUtils.lerp(0.28 + springBias * 0.65, 0.95 + springBias * 0.35, compression) * (0.65 + 0.55 * hockRatio),
    0.18,
    Math.max(0.25, limits.hockMaxRad),
  );
  const metaPitch =
    input.metatarsalPitchOverrideRad !== undefined
      ? THREE.MathUtils.clamp(input.metatarsalPitchOverrideRad, -0.35, limits.hockMaxRad)
      : defaultMetaPitch;

  const lateralLean = THREE.MathUtils.clamp(poleDir.dot(leftAxis) * sgn * 0.15, 0, 0.25);
  const metaUp = Math.cos(metaPitch);
  const metaBack = Math.sin(metaPitch);
  const toHockDir = up
    .clone()
    .multiplyScalar(metaUp)
    .addScaledVector(fwd, -metaBack)
    .addScaledVector(leftAxis, sgn * lateralLean)
    .normalize();

  const hockPos = input.toeTarget.clone().addScaledVector(toHockDir, m);

  // Ensure the hock target sits within the femur+tibia 2-bone reach envelope.
  const upperMin = Math.max(Math.abs(f - t) + margin, lawOfCosinesDistance(f, t, limits.kneeFlexMaxRad));
  const upperMax = Math.max(upperMin + 0.005, Math.min(f + t - margin, lawOfCosinesDistance(f, t, limits.kneeFlexMinRad)));
  const hipToHock = hockPos.clone().sub(input.hipPos);
  const hockDist = hipToHock.length();
  let hockClamped = false;
  if (hockDist > upperMax) {
    hockPos.copy(input.hipPos).addScaledVector(hipToHock, upperMax / hockDist);
    hockClamped = true;
  } else if (hockDist < upperMin && hockDist > 1e-5) {
    hockPos.copy(input.hipPos).addScaledVector(hipToHock, upperMin / hockDist);
    hockClamped = true;
  }

  const upperRes = solveLegIK2Bone({
    side: input.side,
    hipPos: input.hipPos,
    ankleTarget: hockPos,
    upperLen: f,
    lowerLen: t,
    poleDir,
    actorForward: fwd,
    actorUp: up,
    limits,
    margin,
  });

  const resolvedHock = upperRes.resolvedAnklePos;
  const metaVec = input.toeTarget.clone().sub(resolvedHock);
  const metaLenRaw = metaVec.length();
  const metatarsalDir = metaLenRaw > 1e-5 ? metaVec.divideScalar(metaLenRaw) : up.clone().negate();
  const resolvedToePos = resolvedHock.clone().addScaledVector(metatarsalDir, m);

  const hockCos = THREE.MathUtils.clamp(upperRes.shinDir.dot(metatarsalDir), -1, 1);
  const hockAngleRad = THREE.MathUtils.clamp(Math.acos(hockCos), Math.max(0, limits.hockMinRad), limits.hockMaxRad);
  const metaPitchFromDown = Math.atan2(metatarsalDir.dot(fwd), -metatarsalDir.dot(up));
  const toeCounterPitchRad = THREE.MathUtils.clamp(-metaPitchFromDown, limits.toePitchMinRad, limits.toePitchMaxRad);

  const clamped = hockClamped || upperRes.clamped || resolvedToePos.distanceTo(input.toeTarget) > 0.005;
  return {
    kneePos: upperRes.kneePos,
    hockPos: resolvedHock,
    resolvedToePos,
    femurDir: upperRes.thighDir,
    tibiaDir: upperRes.shinDir,
    metatarsalDir,
    kneeFlexRad: upperRes.kneeFlexRad,
    hockAngleRad,
    toeCounterPitchRad,
    reached: !clamped,
    clamped,
  };
}

export interface SpineChainIKInput {
  /** Requested total pitch/yaw/roll (radians) distributed across hips -> spine -> chest. */
  targetEuler?: THREE.Euler;
  /** Optional pelvis position + spine/chest segment lengths + spatial chest target for bounded CCD. */
  pelvisPos?: THREE.Vector3;
  chestTargetPos?: THREE.Vector3;
  spineLen?: number;
  chestLen?: number;
  /** Distribution weights `[hips, spine, chest]`; normalized automatically. */
  weights?: readonly [number, number, number];
  iterations?: number;
}

export interface SpineChainIKResult {
  hipsEuler: THREE.Euler;
  spineEuler: THREE.Euler;
  chestEuler: THREE.Euler;
  resolvedChestPos: THREE.Vector3;
  residualMm: number;
  clamped: boolean;
}

function clampAxis(val: number, min: number, max: number): { value: number; hit: boolean } {
  if (val < min) return { value: min, hit: true };
  if (val > max) return { value: max, hit: true };
  return { value: val, hit: false };
}

function clampSpineBone(name: 'hips' | 'spine' | 'chest', e: THREE.Euler): boolean {
  const lim = BONE_ROM_LIMITS[name]!;
  const x = clampAxis(e.x, lim.minX, lim.maxX);
  const y = clampAxis(e.y, lim.minY, lim.maxY);
  const z = clampAxis(e.z, lim.minZ, lim.maxZ);
  e.set(x.value, y.value, z.value, 'XYZ');
  return x.hit || y.hit || z.hit;
}

/**
 * Bounded pelvis-to-chest spine chain IK distributing requested orientation and/or
 * spatial reach across `hips -> spine -> chest` strictly inside `BONE_ROM_LIMITS`.
 */
export function solveSpineChainIK(input: SpineChainIKInput): SpineChainIKResult {
  const rawW = input.weights ?? [0.25, 0.4, 0.35];
  const wSum = Math.max(1e-6, rawW[0] + rawW[1] + rawW[2]);
  const w0 = rawW[0] / wSum;
  const w1 = rawW[1] / wSum;
  const w2 = rawW[2] / wSum;

  const hipsEuler = new THREE.Euler(0, 0, 0, 'XYZ');
  const spineEuler = new THREE.Euler(0, 0, 0, 'XYZ');
  const chestEuler = new THREE.Euler(0, 0, 0, 'XYZ');
  let clamped = false;

  if (input.targetEuler) {
    hipsEuler.set(input.targetEuler.x * w0, input.targetEuler.y * w0, input.targetEuler.z * w0, 'XYZ');
    spineEuler.set(input.targetEuler.x * w1, input.targetEuler.y * w1, input.targetEuler.z * w1, 'XYZ');
    chestEuler.set(input.targetEuler.x * w2, input.targetEuler.y * w2, input.targetEuler.z * w2, 'XYZ');
    clamped = clampSpineBone('hips', hipsEuler) || clamped;
    clamped = clampSpineBone('spine', spineEuler) || clamped;
    clamped = clampSpineBone('chest', chestEuler) || clamped;
  }

  const pelvis = input.pelvisPos ? input.pelvisPos.clone() : new THREE.Vector3(0, 0.9, 0);
  const spineLen = Math.max(0.05, input.spineLen ?? 0.16);
  const chestLen = Math.max(0.05, input.chestLen ?? 0.22);

  const q0 = new THREE.Quaternion();
  const q1 = new THREE.Quaternion();
  const q2 = new THREE.Quaternion();
  const qAccum = new THREE.Quaternion();
  const evalChain = () => {
    q0.setFromEuler(hipsEuler);
    q1.setFromEuler(spineEuler);
    q2.setFromEuler(chestEuler);
    const mid = pelvis.clone().add(new THREE.Vector3(0, spineLen, 0).applyQuaternion(q0));
    qAccum.copy(q0).multiply(q1);
    const end = mid.clone().add(new THREE.Vector3(0, chestLen, 0).applyQuaternion(qAccum));
    return { mid, end };
  };

  let residualMm = 0;
  let { end: resolvedChestPos } = evalChain();

  if (input.chestTargetPos) {
    const iters = Math.min(12, Math.max(1, input.iterations ?? 6));
    const names = ['hips', 'spine', 'chest'] as const;
    const eulers = [hipsEuler, spineEuler, chestEuler];
    const tmpA = new THREE.Vector3();
    const tmpB = new THREE.Vector3();
    const deltaQ = new THREE.Quaternion();
    const parentQ = new THREE.Quaternion();
    const boneQ = new THREE.Quaternion();

    for (let it = 0; it < iters; it++) {
      for (let bi = 1; bi >= 0; bi--) {
        const state = evalChain();
        const pivot = bi === 0 ? pelvis : state.mid;
        tmpA.subVectors(state.end, pivot);
        tmpB.subVectors(input.chestTargetPos, pivot);
        if (tmpA.lengthSq() < 1e-8 || tmpB.lengthSq() < 1e-8) continue;
        tmpA.normalize();
        tmpB.normalize();
        deltaQ.setFromUnitVectors(tmpA, tmpB);
        parentQ.identity();
        if (bi === 1) parentQ.setFromEuler(hipsEuler);
        boneQ.setFromEuler(eulers[bi]!);
        const worldQ = parentQ.clone().multiply(boneQ);
        worldQ.premultiply(deltaQ);
        const localQ = parentQ.clone().invert().multiply(worldQ);
        eulers[bi]!.setFromQuaternion(localQ, 'XYZ');
        if (clampSpineBone(names[bi]!, eulers[bi]!)) clamped = true;
      }
      resolvedChestPos = evalChain().end;
      residualMm = resolvedChestPos.distanceTo(input.chestTargetPos) * 1000;
      if (residualMm < 0.5) break;
    }
    // Keep chest upright counter-bias lightly clamped if targetEuler was not supplied.
    if (!input.targetEuler) {
      chestEuler.set(-spineEuler.x * 0.2, 0, -spineEuler.z * 0.2, 'XYZ');
      clamped = clampSpineBone('chest', chestEuler) || clamped;
    }
  }

  return {
    hipsEuler,
    spineEuler,
    chestEuler,
    resolvedChestPos,
    residualMm,
    clamped,
  };
}
