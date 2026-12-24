import { stepLength, strideLegs, strideTurn, type LegBuild } from './foot-path';
import type { BodyAnimationId, LocomotionAnimState } from './rig3d-types';

const TAU = Math.PI * 2;

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function wrap01(x: number): number {
  const m = x % 1;
  return m < 0 ? m + 1 : m;
}

export interface LegCyclePose {
  thighPitch: number;
  thighSpread: number;
  kneeFlex: number;
  anklePitch: number;
  toePitch: number;
  /** 1 = peak midstance, 0 = swing */
  stanceWeight: number;
}

export interface GaitPoseOutput {
  hipOffset: [number, number, number];
  bones: Record<string, [number, number, number]>;
}

/**
 * 4-phase biomechanical leg cycle:
 *   Walk: 0.00..0.12 Heel-Strike -> 0.12..0.42 Loading/Midstance -> 0.42..0.60 Toe-Off/Push-Off -> 0.60..1.00 Swing
 *   Run:  0.00..0.35 Stance -> 0.35..1.00 Swing/Flight
 * Sign conventions match `universal-human.json`:
 *   thighPitch (- = forward flex, + = extend back)
 *   kneeFlex   (+ = bend backward)
 *   anklePitch (- = dorsiflex UP, + = plantarflex DOWN)
 *   toePitch   (- = dorsiflex/bend UP during push-off)
 */
export function evaluateLegCycle(phase01: number, runMix: number, vitality: number, sideSign: 1 | -1): LegCyclePose {
  const p = wrap01(phase01);
  const stanceEnd = lerp(0.6, 0.36, runMix);
  const strideGain = lerp(0.84, 1.08, vitality);

  let thighPitch = 0;
  let kneeFlex = 0.08;
  let anklePitch = 0;
  let toePitch = 0;
  let stanceWeight = 0;

  if (p < stanceEnd) {
    const u = p / stanceEnd; // 0..1 across stance
    stanceWeight = Math.sin(u * Math.PI);
    // 1) Heel-strike (u: 0..0.18) -> 2) Loading & midstance (0.18..0.70) -> 3) Toe-off (0.70..1.00)
    const strikeAmp = lerp(0.36, 0.64, runMix) * strideGain;
    const extAmp = lerp(0.26, 0.48, runMix) * strideGain;
    thighPitch = lerp(-strikeAmp, extAmp, smoothstep(0.0, 1.0, u));

    // Loading-response knee cushion (~18 deg walk, ~34 deg run) then midstance rebound then pre-swing flex
    const loadBump = Math.exp(-Math.pow((u - 0.2) / 0.13, 2)) * lerp(0.24, 0.56, runMix);
    const preSwing = smoothstep(0.72, 1.0, u) * lerp(0.34, 0.46, runMix);
    kneeFlex = lerp(0.05, 0.14, runMix) + loadBump + preSwing;

    // 3-rocker ankle: heel-strike dorsiflexion (-rx) -> flat foot -> terminal plantarflexion push-off (+rx)
    const heelStrikeDf = (1 - smoothstep(0.0, 0.16, u)) * lerp(-0.17, -0.1, runMix);
    const midDf = Math.exp(-Math.pow((u - 0.55) / 0.18, 2)) * -0.07;
    const pushOffPf = smoothstep(0.68, 0.98, u) * lerp(0.32, 0.46, runMix);
    anklePitch = heelStrikeDf + midDf + pushOffPf;

    // MTP toe dorsiflexion UP (-rx) over ball of foot during push-off
    toePitch = -smoothstep(0.65, 0.96, u) * lerp(0.42, 0.54, runMix);
  } else {
    // 4) Swing phase (p: stanceEnd..1.0)
    const s = (p - stanceEnd) / (1 - stanceEnd); // 0..1 across swing
    stanceWeight = 0;
    const extAmp = lerp(0.26, 0.48, runMix) * strideGain;
    const strikeAmp = lerp(0.36, 0.64, runMix) * strideGain;
    // Slight overshoot forward just before heel strike for crisp extension
    const swingCurve = smoothstep(0.0, 0.9, s);
    thighPitch = lerp(extAmp, -strikeAmp * 1.04, swingCurve);

    // High swing knee clearance peaking at s ~ 0.36, extending before heel strike
    const clearance = Math.exp(-Math.pow((s - 0.36) / 0.24, 2));
    const preExtend = smoothstep(0.75, 1.0, s);
    kneeFlex = lerp(0.36, 0.52, runMix) + clearance * lerp(0.78, 1.32, runMix) - preExtend * lerp(0.3, 0.42, runMix);

    // Ankle recovers from push-off into active dorsiflexion (-rx) to avoid toe drag
    const recPf = (1 - smoothstep(0.0, 0.22, s)) * lerp(0.18, 0.26, runMix);
    const clearDf = smoothstep(0.14, 0.45, s) * lerp(-0.16, -0.19, runMix);
    anklePitch = recPf + clearDf;
    toePitch = (1 - smoothstep(0.0, 0.22, s)) * -0.22;
  }

  return {
    thighPitch,
    thighSpread: sideSign * lerp(0.032, 0.045, runMix),
    kneeFlex: clamp(kneeFlex, 0.03, 2.35),
    anklePitch,
    toePitch,
    stanceWeight,
  };
}

export interface GaitTrackerState {
  phaseRad: number;
  moveBlend: number;
  runMix: number;
  turnPhase: number;
  smoothStrafe: number;
  smoothForward: number;
  smoothTurnRate: number;
}

export function createGaitTracker(): GaitTrackerState {
  return {
    phaseRad: 0,
    moveBlend: 0,
    runMix: 0,
    turnPhase: 0,
    smoothStrafe: 0,
    smoothForward: 0,
    smoothTurnRate: 0,
  };
}

export function stepGaitAndEvaluate(
  tracker: GaitTrackerState,
  dtSeconds: number,
  loop: BodyAnimationId,
  loco: LocomotionAnimState | undefined,
  breathWave: number,
  rollL: number,
  rollR: number,
  /** Someone's own legs, to put their feet where the ground is. Without them the legs swing by a fixed amount. */
  build?: LegBuild,
): GaitPoseOutput {
  const dt = clamp(dtSeconds, 0, 0.1);
  const energy01 = clamp(loco?.energy01 ?? 0.72, 0, 1);
  const mood01 = clamp(loco?.mood01 ?? 0.65, 0, 1);
  const vitality = clamp(0.6 * energy01 + 0.4 * mood01, 0, 1);

  const isMovingLoop = loop === 'walk' || loop === 'run';
  const rawSpeed = loco?.speedMps ?? (loop === 'run' ? 3.2 : loop === 'walk' ? 1.65 : 0);
  const targetMove = isMovingLoop || rawSpeed > 0.08 ? 1 : 0;
  const targetRun = loop === 'run' ? 1 : loop === 'walk' ? 0 : clamp((rawSpeed - 2.15) / 1.0, 0, 1);

  const blendRate = dt > 0 ? clamp(dt * 8.5, 0.12, 1) : 1;
  tracker.moveBlend = lerp(tracker.moveBlend, targetMove, blendRate);
  tracker.runMix = lerp(tracker.runMix, targetRun, dt > 0 ? clamp(dt * 6.5, 0.1, 1) : 1);

  const forwardVel = loco?.forwardSpeedMps ?? (targetMove ? rawSpeed : 0);
  const strafeVel = loco?.strafeSpeedMps ?? 0;
  const turnRate = loco?.angularVelRadPerSec ?? 0;

  tracker.smoothForward = lerp(tracker.smoothForward, forwardVel, blendRate);
  tracker.smoothStrafe = lerp(tracker.smoothStrafe, strafeVel, blendRate);
  tracker.smoothTurnRate = lerp(tracker.smoothTurnRate, turnRate, blendRate);

  // People lengthen their step as they go faster. Short legs take shorter steps and more of them.
  const legs = build && (build.thigh + build.shin) / 0.85;
  const pace = Math.max(0.3, Math.hypot(tracker.smoothForward, tracker.smoothStrafe));
  const strideLen = legs
    ? 2 * legs * stepLength(pace / Math.sqrt(legs), tracker.runMix) * lerp(0.88, 0.97, vitality)
    : lerp(1.26, 2.08, tracker.runMix) * lerp(0.86, 1.06, vitality);
  const distDelta = loco?.distanceDeltaM !== undefined ? loco.distanceDeltaM : (targetMove ? Math.max(0.25, rawSpeed) : 0) * dt;
  const dirSign = tracker.smoothForward < -0.18 && Math.abs(tracker.smoothForward) > Math.abs(tracker.smoothStrafe) * 0.5 ? -1 : 1;

  if (targetMove > 0 || tracker.moveBlend > 0.05) {
    // Distance-locked stride eliminates foot skate and keeps walk <-> run phase continuous
    const effectiveDist = targetMove > 0 ? Math.max(distDelta, loco?.distanceDeltaM === undefined ? rawSpeed * dt : 0) : 0;
    tracker.phaseRad = (tracker.phaseRad + dirSign * (effectiveDist / Math.max(0.5, strideLen)) * TAU) % TAU;
  }

  // Turn-in-place stepping when stationary in POV / turning briskly
  const isTurningInPlace = targetMove === 0 && Math.abs(tracker.smoothTurnRate) > 0.28;
  if (isTurningInPlace) {
    tracker.turnPhase = (tracker.turnPhase + Math.abs(tracker.smoothTurnRate) * dt * 2.2) % TAU;
  }

  const m = tracker.moveBlend;
  const r = tracker.runMix;
  const leftPhase01 = wrap01(tracker.phaseRad / TAU);
  const rightPhase01 = wrap01(leftPhase01 + 0.5);

  const legL = evaluateLegCycle(leftPhase01, r, vitality, 1);
  const legR = evaluateLegCycle(rightPhase01, r, vitality, -1);

  // Fatigue/mood posture flavor (tired/low-mood slightly slumped; energetic upright)
  const fatigue = 1 - vitality;
  const postureSlouch = fatigue * 0.085;
  const armEnergy = lerp(0.72, 1.12, vitality);

  // Pelvic lateral weight shift over stance leg & physiological Trendelenburg drop on swing side
  const stanceBalance = legL.stanceWeight - legR.stanceWeight; // +1 on L stance, -1 on R stance
  const latShiftX = stanceBalance * lerp(0.024, 0.016, r) * m;
  const pelvicObliquityZ = stanceBalance * lerp(0.048, 0.068, r) * m;

  // Vertical CoM: walk double-support drop & midstance rise; run genuine airborne flight lift
  const doubleWave = Math.cos(tracker.phaseRad * 2);
  const walkY = -0.024 + (0.5 - 0.5 * doubleWave) * 0.022;
  const flightLift = Math.pow(Math.max(0, -doubleWave), 1.4) * 0.056 * r;
  const runY = -0.04 + Math.abs(Math.sin(tracker.phaseRad)) * 0.042 + flightLift;
  const hipY = lerp(walkY, runY, r) * m;

  // Pelvic axial yaw (pelvis turns right (-ry) when left leg swings forward, left (+ry) when right leg swings forward)
  const phaseSin = Math.sin(tracker.phaseRad);
  const way = Math.hypot(tracker.smoothForward, tracker.smoothStrafe);
  const stride = {
    phase: leftPhase01,
    run: r,
    length: strideLen,
    ahead: way > 0.05 ? Math.abs(tracker.smoothForward) / way : 1,
    aside: way > 0.05 ? (-tracker.smoothStrafe * dirSign) / way : 0,
  };
  const pelvicYaw = (build ? strideTurn(stride) : (legL.thighPitch - legR.thighPitch) * lerp(0.14, 0.19, r)) * m;
  const cornerBank = clamp(tracker.smoothTurnRate * lerp(0.028, 0.055, r) * clamp(rawSpeed / 2.2, 0, 1.3), -0.14, 0.14);
  const turnLead = clamp(tracker.smoothTurnRate * 0.08, -0.22, 0.22);

  // Strafe & turn-in-place overlays
  const strafeNorm = clamp(tracker.smoothStrafe / 1.8, -1, 1);
  const strafeAbs = Math.abs(strafeNorm);
  const strafeStep = Math.sin(tracker.phaseRad);
  const turnStepAmp = isTurningInPlace ? clamp(Math.abs(tracker.smoothTurnRate) / 2.5, 0.2, 1.0) : 0;
  const turnStepL = Math.max(0, Math.sin(tracker.turnPhase)) * turnStepAmp;
  const turnStepR = Math.max(0, -Math.sin(tracker.turnPhase)) * turnStepAmp;

  const hipPitch = lerp(0.04, build ? 0.07 : 0.15, r) * m + postureSlouch * 0.35;
  const spinePitch = lerp(0.04, build ? 0.06 : 0.15, r) * m + breathWave * 0.014 + postureSlouch * 0.7;
  const chestPitch = lerp(-0.02, 0.05, r) * m - breathWave * 0.02 + postureSlouch * 0.4;
  const neckPitch = lerp(0.02, -0.07, r) * m - postureSlouch * 0.35;
  const headPitch = lerp(-0.03, build ? -0.06 : -0.11, r) * m - postureSlouch * 0.45;

  // Arm swing opposes legs (L arm swings forward -rx when L leg extends back +rx)
  const lArmDrive = (legR.thighPitch - legL.thighPitch) * 0.5;
  const rArmDrive = (legL.thighPitch - legR.thighPitch) * 0.5;
  const armAmp = lerp(1.06, 1.16, r) * armEnergy * m;
  const lUpperPitch = lArmDrive * armAmp + lerp(0.03, 0.14, r) * m;
  const rUpperPitch = rArmDrive * armAmp + lerp(0.03, 0.14, r) * m;

  // Bind-aware damped elbow flexion + subtle inertial wrist drag
  const lElbow = lerp(-0.18, -0.88, r) * m - Math.max(0, -lUpperPitch) * lerp(0.32, 0.42, r) * m;
  const rElbow = lerp(-0.18, -0.88, r) * m - Math.max(0, -rUpperPitch) * lerp(0.32, 0.42, r) * m;

  // Lateral strafe leg abduction & hip shift
  const strafeAbductL = strafeAbs * (0.18 * Math.max(0, strafeStep) + 0.06) * (strafeNorm < 0 ? 1.2 : 0.7);
  const strafeAbductR = -strafeAbs * (0.18 * Math.max(0, -strafeStep) + 0.06) * (strafeNorm > 0 ? 1.2 : 0.7);

  const bones: Record<string, [number, number, number]> = {
    hips: [hipPitch, pelvicYaw, pelvicObliquityZ + cornerBank * 0.5],
    spine: [spinePitch, -pelvicYaw * 0.85 + turnLead * 0.45, -pelvicObliquityZ * 0.65 + cornerBank * 0.5],
    chest: [chestPitch, -pelvicYaw * 1.05 + turnLead * 0.55, -pelvicObliquityZ * 0.45 + cornerBank * 0.35],
    neck: [neckPitch, pelvicYaw * 0.55 + turnLead * 0.35, -cornerBank * 0.35],
    head: [headPitch, pelvicYaw * 0.45 + turnLead * 0.25, -pelvicObliquityZ * 0.25 - cornerBank * 0.35],

    lShoulder: [0, -pelvicYaw * 0.35, Math.max(0, -lUpperPitch) * 0.08 * m],
    rShoulder: [0, -pelvicYaw * 0.35, -Math.max(0, -rUpperPitch) * 0.08 * m],
    lUpperArm: [lUpperPitch, 0.04, -rollL - breathWave * 0.012],
    rUpperArm: [rUpperPitch, -0.04, rollR + breathWave * 0.012],
    lForearm: [lElbow, 0.14 * m, 0],
    rForearm: [rElbow, -0.14 * m, 0],
    lHand: [phaseSin * 0.07 * m, 0, 0],
    rHand: [-phaseSin * 0.07 * m, 0, 0],

    lThigh: [legL.thighPitch * m - turnStepL * 0.22, 0, legL.thighSpread * m + strafeAbductL],
    rThigh: [legR.thighPitch * m - turnStepR * 0.22, 0, legR.thighSpread * m + strafeAbductR],
    lShin: [legL.kneeFlex * m + turnStepL * 0.45, 0, 0],
    rShin: [legR.kneeFlex * m + turnStepR * 0.45, 0, 0],
    lFoot: [legL.anklePitch * m - turnStepL * 0.12, 0, 0],
    rFoot: [legR.anklePitch * m - turnStepR * 0.12, 0, 0],
    lToe: [legL.toePitch * m, 0, 0],
    rToe: [legR.toePitch * m, 0, 0],
  };

  if (build && m > 0.01) {
    const set = strideLegs(build, { ...stride, tip: hipPitch / Math.max(m, 0.01), turn: pelvicYaw });
    for (const [side, leg, step] of [
      ['l', set.left, turnStepL],
      ['r', set.right, turnStepR],
    ] as const) {
      bones[`${side}Thigh`] = [leg.thigh * m - step * 0.22, 0, leg.spread * m];
      bones[`${side}Shin`] = [leg.knee * m + step * 0.45, 0, 0];
      bones[`${side}Foot`] = [leg.ankle * m - step * 0.12, 0, 0];
      bones[`${side}Toe`] = [leg.toe * m, 0, 0];
    }
    return { hipOffset: [latShiftX, set.hipY * m - (turnStepL + turnStepR) * 0.012, 0], bones };
  }

  return {
    hipOffset: [latShiftX + strafeNorm * 0.02 * m, hipY - (turnStepL + turnStepR) * 0.012, 0],
    bones,
  };
}
