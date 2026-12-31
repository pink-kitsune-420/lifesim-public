import { evaluateAnimationClip, getBuiltinClip } from './animation-clip';
import './builtin-clips';
import { createSkeletonCrossFader } from './animation-mixer';
import { resolveBodyMotion } from './body-motion';
import type { LowerBodyPlanId } from './body-plan';
import { seatDuration, createStanceTransfer, createSwimTransfer, extensionStance } from './extension-motion';
import { gestureProgress, motionProfile, type MotionStyle } from './motion-style';
import {
  armPole,
  DEFAULT_PLANTIGRADE_LIMITS,
  isLegIkEnabled,
  legPole,
  solveLegIK2Bone,
  solveLegIK3Bone,
  solveTwoBone as solveTwoBoneArmIK,
  wrapArmPole,
} from './limb-ik';
import { getSpeciesPostureAdapter } from './species-posture-adapter';
import { forelegRest, restLean } from './centaur-contact';
import { fitKneeSupport, fitKneelingPose, type createFloorContacts } from './floor-contacts';
import { fingerMotion, handFrame, type fitHands } from './hand-articulation';
import { bench, palmDown, handRestHeight } from './brace';
import * as THREE from 'three';
import { bookOffset, spellPhase } from './fantasy-effects';
import { clampBoneRotation } from './anatomy-physiology';
import type { LegBuild } from './foot-path';
import { createGaitTracker, stepGaitAndEvaluate } from './locomotion-gait';
import type { OralFrameResult } from './oral-anatomy';
import type { BodyAnimationId, BodyPartRotationOffsets, FullAnimationInput, GazeMode, HandPoseId } from './rig3d-types';

// Rotate about the forearm shaft so pronation does not wring the wrist.
// Counter-rotate the hand to preserve both the target and palm direction.
export function distributeWristRoll(forearm: THREE.Object3D, hand: THREE.Bone) {
  const q = hand.quaternion;
  const axis = hand.position.clone().normalize();
  const w = axis.x * q.x + axis.y * q.y + axis.z * q.z;
  const roll = new THREE.Quaternion(axis.x * w, axis.y * w, axis.z * w, q.w).normalize();
  forearm.quaternion.multiply(roll);
  q.premultiply(roll.invert());
  forearm.updateMatrixWorld(true);
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

export { solveTwoBoneArmIK };

export interface WalkingSupport {
  upper: THREE.Bone;
  lower: THREE.Bone;
  end: THREE.Bone;
  // Displacement from the end joint to the centre of its bearing surface.
  sole: THREE.Vector3;
  phase: number;
  pole: THREE.Vector3;
}

/** Plant extensions in the same actor-local plane as the stage, including
 * translated and scaled pairs. Extension parents are rigid hip offsets. */
export function createWalkingSupport(hips: THREE.Bone, legs: WalkingSupport[], spider: boolean) {
  const gait = spider ? 'arachnid-skitter' : 'quadruped-trot';
  const segments = legs.map((leg) => {
    const { upper, lower, end, sole } = leg;
    const offset = upper.position.clone();
    for (let p = upper.parent; p && p !== hips; p = p.parent) offset.add(p.position);
    const distal = end.position.clone();
    // The spider tibia and femur move together. The horse's last segment
    // stays vertical so the hoof can meet the ground with its flat sole.
    if (spider) distal.add(sole);
    const rest = offset.clone().add(lower.position).add(end.position).add(sole);
    return { ...leg, offset, distal, rest, origin: new THREE.Vector3(), target: new THREE.Vector3() };
  });
  const baseHeight = Math.max(...segments.map((s) => -s.rest.y));
  let active = false;
  return (loop: string, t: number, intensity: number, fold?: number) => {
    const resting = !spider && fold !== undefined;
    const bend = fold ?? 0;
    if (!resting && loop !== gait) {
      if (active)
        for (const { upper, lower, end } of segments) {
          upper.quaternion.identity();
          lower.quaternion.identity();
          end.quaternion.identity();
        }
      active = false;
      return false;
    }
    active = true;
    const phase = t * (spider ? 6.5 : 5.4);
    const amplitude = resting ? 0 : Math.min(intensity, 1.45);
    const bounce = Math.cos(phase) ** 2 * (spider ? 0.012 : 0.018) * amplitude;
    // The fore knees tuck forwards, hocks behind. Keep the barrel
    // above the stage and the four soles flat as the legs fold.
    // The fitted equine barrel extends 313 mm below the hip pivot.
    let height = resting ? THREE.MathUtils.lerp(baseHeight - 0.018, 0.314, bend) : baseHeight + bounce;
    for (const leg of segments) {
      const { lower, distal, offset, rest, sole, origin, target } = leg;
      const a = phase + leg.phase;
      const lift = Math.max(0, Math.sin(a)) ** 2 * (spider ? 0.052 : 0.085) * amplitude;
      origin.copy(offset).applyQuaternion(hips.quaternion);
      target.copy(rest);
      target.y = lift;
      target.z -= Math.cos(a) * (spider ? 0.086 : 0.142) * amplitude;
      if (resting) {
        target.z += bend * (0.01 - leg.pole.z * 0.042);
        target.x += Math.sign(offset.x) * bend * 0.112;
      }
      if (!spider) target.sub(sole);
      const reach = lower.position.length() + distal.length() - 0.013;
      const horizontal = (target.x - origin.x) ** 2 + (target.z - origin.z) ** 2;
      const limit = target.y - origin.y + Math.sqrt(Math.max(0, reach * reach - horizontal));
      height = Math.min(height, limit);
    }
    hips.position.y = height;
    for (const { upper, lower, end, distal, origin, target, pole } of segments) {
      origin.y += height;
      const axis = resting ? new THREE.Vector3(Math.sign(origin.x) * bend * 0.18, -0.5 * bend, pole.z) : pole;
      const knee = solveTwoBoneArmIK(origin, target, lower.position.length(), distal.length(), axis);
      // A tall actor has longer links around the same barrel. Rotate the
      // bend plane just enough to clear the rounded knee, keeping the hoof
      // target and both segment lengths fixed.
      if (resting && knee.y < 0.058) {
        let low = axis.y,
          high = 0;
        for (let i = 0; i < 8; i++) {
          axis.y = (low + high) / 2;
          solveTwoBoneArmIK(origin, target, lower.position.length(), distal.length(), axis, knee);
          if (knee.y < 0.058) low = axis.y;
          else high = axis.y;
        }
        axis.y = high;
        solveTwoBoneArmIK(origin, target, lower.position.length(), distal.length(), axis, knee);
      }
      const parent = hips.quaternion.clone().invert();
      const first = knee.clone().sub(origin).normalize().applyQuaternion(parent);
      upper.quaternion.setFromUnitVectors(lower.position.clone().normalize(), first);
      parent.premultiply(upper.quaternion.clone().invert());
      const second = target.clone().sub(knee).normalize().applyQuaternion(parent);
      lower.quaternion.setFromUnitVectors(distal.clone().normalize(), second);
      if (spider) end.quaternion.identity();
      else end.quaternion.copy(parent).premultiply(lower.quaternion.clone().invert());
    }
    return true;
  };
}

export interface FingerSpec {
  thumb: [number, number, number];
  index: [number, number, number];
  middle: [number, number, number];
  ring: [number, number, number];
  pinky: [number, number, number];
}

export function resolveHandFingerSpec(pose: HandPoseId, curlOverride = 0, spreadOverride = 0, propDiameterMm = 14): FingerSpec {
  const propTight = clamp(1 - (propDiameterMm - 4) / 38, 0.25, 0.95);
  let spec: FingerSpec;
  switch (pose) {
    case 'open':
      spec = {
        thumb: [0.05, 0.05, 0.65],
        index: [0.04, 0.04, 0.55],
        middle: [0.04, 0.04, 0.1],
        ring: [0.05, 0.05, -0.35],
        pinky: [0.06, 0.06, -0.75],
      };
      break;
    case 'fist':
      spec = { thumb: [0.68, 0.72, -0.45], index: [0.95, 0.95, 0], middle: [0.98, 0.98, 0], ring: [0.98, 0.98, 0], pinky: [0.95, 0.95, 0] };
      break;
    case 'point':
      spec = { thumb: [0.68, 0.7, -0.4], index: [0.04, 0.04, 0.1], middle: [0.88, 0.92, 0], ring: [0.92, 0.94, 0], pinky: [0.92, 0.94, 0] };
      break;
    case 'pinch':
      spec = { thumb: [0.46, 0.52, -0.52], index: [0.52, 0.62, 0], middle: [0.28, 0.3, -0.15], ring: [0.4, 0.44, -0.25], pinky: [0.52, 0.56, -0.35] };
      break;
    case 'cylinder-grip':
    case 'popsicle-hold': {
      const c = clamp(0.45 + propTight * 0.44, 0.4, 0.92);
      spec = {
        thumb: [c * 0.62, c * 0.55, -0.42],
        index: [c, c * 0.92, 0.08],
        middle: [c * 1.02, c * 0.95, 0],
        ring: [c * 0.96, c * 0.92, -0.05],
        pinky: [c * 0.88, c * 0.86, -0.1],
      };
      break;
    }
    case 'cup-hold':
      spec = { thumb: [0.35, 0.32, 0.15], index: [0.52, 0.48, 0.12], middle: [0.56, 0.52, 0], ring: [0.58, 0.54, -0.08], pinky: [0.55, 0.5, -0.14] };
      break;
    case 'wave':
      spec = { thumb: [0.12, 0.1, 0.45], index: [0.08, 0.08, 0.35], middle: [0.06, 0.06, 0.08], ring: [0.08, 0.08, -0.22], pinky: [0.1, 0.1, -0.45] };
      break;
    case 'peace':
      spec = { thumb: [0.68, 0.7, -0.4], index: [0.04, 0.04, 0.48], middle: [0.04, 0.04, -0.35], ring: [0.92, 0.95, 0], pinky: [0.92, 0.95, 0] };
      break;
    case 'relaxed':
    default:
      spec = { thumb: [0.18, 0.14, 0.1], index: [0.22, 0.2, 0.06], middle: [0.28, 0.25, 0], ring: [0.34, 0.3, -0.05], pinky: [0.38, 0.34, -0.1] };
      break;
  }

  const applyOv = (arr: [number, number, number]): [number, number, number] => [
    clamp(arr[0] + curlOverride, 0, 1),
    clamp(arr[1] + curlOverride, 0, 1),
    clamp(arr[2] + spreadOverride, -1, 1),
  ];
  return {
    thumb: applyOv(spec.thumb),
    index: applyOv(spec.index),
    middle: applyOv(spec.middle),
    ring: applyOv(spec.ring),
    pinky: applyOv(spec.pinky),
  };
}

export interface EyeFrameState {
  gazeYaw: number;
  gazePitch: number;
  convergence: number;
  blinkL: number;
  blinkR: number;
  wideEyes: number;
  eyeSquint: number;
  pupilDilation: number;
}

export interface BodyFrameResult {
  motionTime: number;
  motionAmplitude: number;
  braceFit?: { top: number; step: number };
  riding?: boolean;
  gaitPhase?: number;
  bodyLoop: BodyAnimationId;
  breathWave: number;
  breathRateBpm: number;
  breathPhase: number;
  breathDepth: number;
  sighActive: boolean;
  armIkActiveR: boolean;
  armIkActiveL: boolean;
  gripLoadL: number;
  gripLoadR: number;
  tailEnergy?: number;
  wingEnergy?: number;
  eyes: EyeFrameState;
  flushBoost: number;
  faceOverrides: {
    smile: number;
    frown: number;
    pout: number;
    browsUp: number;
    browsFurrow: number;
    nostrilFlare: number;
    cheekPuff: number;
    neckStrain: number;
  };
}

export function createBodyAnimationController(opts: {
  wheelchair?: boolean;
  footrestHeight?: number;
  rimTarget?: (side: 'l' | 'r', time: number) => { point: THREE.Vector3; angle: number; tube: number; skeletal: boolean } | undefined;
  passiveExchange?: boolean;
  motionStyle?: MotionStyle;
  swingClearance?: ReturnType<typeof import('./swing-clearance').createSwingClearance>;
  clearance?: ReturnType<typeof import('./arm-clearance').createArmClearance>;
  handAxes?: ReturnType<typeof fitHands>;
  furnitureFit?: ReturnType<typeof import('./furniture-support').createFurnitureFit>;
  floorContacts: () => ReturnType<typeof createFloorContacts>;
  bones: THREE.Bone[];
  restWorldPositions: THREE.Vector3[];
  parents: number[];
  armScale?: number;
  shoulderScale?: number;
  /** Front of the fitted ribs relative to the chest pivot, in metres. */
  chestDepth?: number;
}) {
  const { bones, restWorldPositions, parents } = opts;
  // The bind A-pose changes with height. A fixed inward roll can pin
  // a swinging arm against the ribs, especially on a narrow frame.
  const fittedRoll = (left: boolean) => {
    const joint = left ? 6 : 10;
    const a = restWorldPositions[joint],
      b = restWorldPositions[joint + 1];
    if (!a || !b) return 0.48;
    const angle = Math.atan2(Math.abs(b.x - a.x), a.y - b.y);
    const girth = Math.max(0, (opts.armScale ?? 1) - 1);
    const narrow = Math.max(0, 1 - (opts.shoulderScale ?? 1));
    return clamp(angle - 0.34 - 0.4 * girth - 0.35 * narrow, 0.18, 0.48);
  };
  const rollL = fittedRoll(true),
    rollR = fittedRoll(false);
  // Flexing around the rib pivot consumes vertical surface length in
  // proportion to the front lever. On a short trunk the same pitch can
  // press the spring boundary through the abdomen. Share the requested
  // angle with a hip hinge. Keep the lumbar contribution and head aim.
  const trunkHeight = (restWorldPositions[3]?.y ?? 0) - (restWorldPositions[0]?.y ?? 0);
  const leanShare = clamp((0.68 * (opts.chestDepth ?? 0.17)) / Math.max(0.1, trunkHeight), 0.19, 0.32);
  const hipAxis =
    restWorldPositions[13] && restWorldPositions[16]
      ? new THREE.Vector3().lerpVectors(restWorldPositions[13], restWorldPositions[16], 0.5).sub(restWorldPositions[0]!)
      : new THREE.Vector3();
  const hingeShift = new THREE.Vector3();
  const boneByName = new Map<string, number>();
  bones.forEach((b, i) => boneByName.set(b.name, i));

  const axes = opts.handAxes;
  const hands = {
    l: fingerMotion(
      bones,
      axes?.l ??
        handFrame(
          'l',
          bones.map((b) => b.name),
          restWorldPositions,
        ),
    ),
    r: fingerMotion(
      bones,
      axes?.r ??
        handFrame(
          'r',
          bones.map((b) => b.name),
          restWorldPositions,
        ),
    ),
  };

  // Keep the free hand nearly in line with the forearm. The bind
  // palm leans in and clenches the projected thumb against the thigh.
  function wristRest(side: 'l' | 'r') {
    const hand = bones[boneByName.get(side + 'Hand') ?? -1];
    const finger = bones[boneByName.get(side + 'Middle1') ?? -1];
    if (!hand || !finger) return;
    const along = finger.position.clone().normalize();
    const forearm = hand.position.clone().normalize();
    const aim = new THREE.Quaternion().setFromUnitVectors(along, forearm);
    aim.slerp(new THREE.Quaternion(), 0.28);
    aim.multiply(new THREE.Quaternion().setFromAxisAngle(along, side === 'l' ? -0.24 : 0.24));
    return () => {
      if (Math.abs(hand.quaternion.w) > 1 - 1e-6) hand.quaternion.copy(aim);
    };
  }
  const leftRest = wristRest('l'),
    rightRest = wristRest('r');

  const state: FullAnimationInput = {
    reactiveExpressions: true,
    naturalRhythm: false,
    bodyLoop: 'idle',
    leftHandPose: 'relaxed',
    rightHandPose: 'relaxed',
    leftFingerCurl: 0,
    leftFingerSpread: 0,
    rightFingerCurl: 0,
    rightFingerSpread: 0,
    bodyParts: {},
    breathing: { rateBpm: 14, depth: 1, exertionPct: 15, sighTrigger: 0 },
    eyes: { gazeMode: 'auto', gazeYaw: 0, gazePitch: 0, convergence: 0, blinkL: -1, blinkR: -1, wideEyes: 0, eyeSquint: 0, pupilDilation: -1 },
    face: {},
    physiology: {},
  };

  let lastSighTrigger = 0;
  let previousRate = 0,
    phaseOffset = 0;
  let sighTimer = -1;
  const { blinkLength, expressionGain } = motionProfile(opts.motionStyle);
  let blinkTimer = 2.4;
  let blinkDur = 0;
  let saccadeNextAt = 0.9;
  let saccadeTargetYaw = 0;
  let saccadeTargetPitch = 0;
  let smoothGazeYaw = 0;
  let smoothGazePitch = 0;

  let anchor: THREE.Matrix4 | undefined;
  const tmpGround = new THREE.Matrix4();
  let localFloor = false;
  let supportLift = 0;
  let supportSoleDelta = 0;
  let supportStanding = false;
  let reclineWeight = 0;
  let cachedRestFootSig = '';
  let cachedRestFootLow = Infinity;
  let cachedRestHipY = 0;
  let kneelWeight = 0;
  let floorContacts: ReturnType<typeof opts.floorContacts> | undefined;
  let fold = 0;
  let travelOffset = 0;
  let unfoldTime = 0;
  let restHands = 0;
  let quadrupedTransfer = false;
  let floorWeight = 0;
  let floorTransfer = false;
  const plantedHands = { l: new THREE.Vector3(), r: new THREE.Vector3() };
  const locked = { l: false, r: false };
  let fittedTop: number | undefined;
  let pushPitch = 0;
  let retreatFeet: FullAnimationInput['retreatFeet'];
  function palm(side: 'l' | 'r') {
    const knuckle = (digit: string) => bones[boneByName.get(side + digit + '1') ?? -1]?.position;
    const index = knuckle('Index'),
      middle = knuckle('Middle'),
      pinky = knuckle('Pinky');
    return index && middle && pinky ? palmDown(side, index, middle, pinky) : null;
  }
  const palms = { l: palm('l'), r: palm('r') };
  let plant = false,
    fitHandReach = false;
  const setAnimationState = (next: Partial<FullAnimationInput>) => {
    if (next.pairPalm !== undefined) state.pairPalm = next.pairPalm;
    if (next.fitHandReach !== undefined) fitHandReach = next.fitHandReach;
    if (next.retreatFeet !== undefined) retreatFeet = next.retreatFeet;
    if (next.supportStanding !== undefined) supportStanding = next.supportStanding;
    if (next.supportSoleDelta !== undefined) supportSoleDelta = next.supportSoleDelta;
    if (next.supportLift !== undefined) supportLift = next.supportLift;
    if (next.localFloor !== undefined) localFloor = next.localFloor;
    if (next.plantFeet !== undefined) plant = next.plantFeet;
    if (next.bodyLoop !== undefined) state.bodyLoop = next.bodyLoop;
    if (next.leftHandPose !== undefined) state.leftHandPose = next.leftHandPose;
    if (next.rightHandPose !== undefined) state.rightHandPose = next.rightHandPose;
    if (next.leftFingerCurl !== undefined) state.leftFingerCurl = next.leftFingerCurl;
    if (next.leftFingerSpread !== undefined) state.leftFingerSpread = next.leftFingerSpread;
    if (next.rightFingerCurl !== undefined) state.rightFingerCurl = next.rightFingerCurl;
    if (next.rightFingerSpread !== undefined) state.rightFingerSpread = next.rightFingerSpread;
    if (next.bodyParts !== undefined) state.bodyParts = { ...state.bodyParts, ...next.bodyParts };
    if (next.breathing !== undefined) {
      state.breathing = { ...state.breathing, ...next.breathing };
      if (next.breathing.sighTrigger !== undefined && next.breathing.sighTrigger !== lastSighTrigger) {
        lastSighTrigger = next.breathing.sighTrigger;
        sighTimer = 0;
      }
    }
    if (next.eyes !== undefined) state.eyes = { ...state.eyes, ...next.eyes };
    if (next.face !== undefined) state.face = { ...state.face, ...next.face };
    if (next.physiology !== undefined) state.physiology = { ...state.physiology, ...next.physiology };
    if (next.reactiveExpressions !== undefined) state.reactiveExpressions = next.reactiveExpressions;
    if (next.naturalRhythm !== undefined) state.naturalRhythm = next.naturalRhythm;
    if (next.motionRhythm !== undefined) state.motionRhythm = next.motionRhythm;
    if (next.motionIntensity !== undefined) state.motionIntensity = next.motionIntensity;
    if (next.motionPhaseOffsetRad !== undefined) state.motionPhaseOffsetRad = next.motionPhaseOffsetRad;
    if (next.activeModAnimationId !== undefined) state.activeModAnimationId = next.activeModAnimationId;
    if (next.locomotion !== undefined) state.locomotion = { ...state.locomotion, ...next.locomotion };
  };

  // Capture only when the caller supplies a new authored pose. The rendered
  // rotations include breathing, IK and offsets and must never feed back into it.
  const poseRotations = bones.map((b) => b.quaternion.clone());
  const poseHip = bones[0]!.position.clone();
  // A grip change while seated only releases its own arm. Blend from
  // the last displayed chain, even if a second change interrupts it.
  function seatedArm(side: 'l' | 'r') {
    const chain = ['Shoulder', 'UpperArm', 'Forearm', 'Hand'].map((k) => bones[boneByName.get(side + k)!]!);
    const previous = chain.map((b) => b.quaternion.clone());
    const start = previous.map((q) => q.clone());
    let supported: boolean | undefined,
      elapsed = 1;
    return (seated: boolean, onLap: boolean, dt: number) => {
      if (!seated || dt <= 0) {
        supported = undefined;
        elapsed = 1;
        return;
      }
      if (supported !== undefined && supported !== onLap) {
        elapsed = 0;
        previous.forEach((q, i) => start[i]!.copy(q));
      }
      supported = onLap;
      if (elapsed < 1) {
        elapsed = Math.min(1, elapsed + dt / 0.34);
        const u = THREE.MathUtils.smoothstep(elapsed, 0, 1);
        chain.forEach((b, i) => b.quaternion.slerp(start[i]!, 1 - u));
        chain[0]!.updateMatrixWorld(true);
      }
      chain.forEach((b, i) => previous[i]!.copy(b.quaternion));
    };
  }
  const lapLeft = seatedArm('l'),
    lapRight = seatedArm('r');
  let entryLap = 0;
  const lapWeight = { l: 0, r: 0 };
  let poseSupport = 0,
    deskWeight = 0,
    stance = 0;
  function applyGait(gait: ReturnType<typeof stepGaitAndEvaluate>, scale = 1) {
    for (const [name, rotation] of Object.entries(gait.bones)) {
      // Elbows follow the fitted limb axes. Wrist drag would override the relaxed hand alignment.
      if (name === 'lForearm' || name === 'rForearm') continue;
      if (name === 'lHand' && state.leftHandPose === 'relaxed') continue;
      if (name === 'rHand' && state.rightHandPose === 'relaxed') continue;
      const gesture = name === 'lUpperArm' || name === 'rUpperArm' ? expressionGain : 1;
      addLocalEuler(name, rotation[0] * scale * gesture, rotation[1] * scale, rotation[2] * scale);
    }
  }

  // The fitted bind pose already flexes the elbow. Aim the forearm
  // relative to the actual upper-arm swing, before manual offsets or IK.
  function swingForearm(i: number, sign: number, swing: number, breath: number) {
    const upper = bones[i]!,
      forearm = bones[i + 1]!,
      hand = bones[i + 2]!;
    const side = -0.08 * sign;
    const axis = tmpLocalDir.copy(forearm.position).applyQuaternion(upper.quaternion).normalize();
    const angle = Math.atan2(axis.z, -axis.y) + 0.22 + 0.12 * Math.max(0, -swing) + 0.015 * breath;
    const u = tmpElbow.set(side, -Math.cos(angle), Math.sin(angle)).normalize().applyQuaternion(tmpQ.copy(upper.quaternion).invert());
    const l = axis.copy(hand.position).normalize();
    forearm.quaternion.setFromUnitVectors(l, u);
  }
  function restForearmOnLap(i: number, sign: number, inward: number, down: number, forward: number) {
    const upper = bones[i]!,
      forearm = bones[i + 1]!,
      hand = bones[i + 2]!;
    const u = tmpElbow
      .set(-inward * sign, -down, forward)
      .normalize()
      .applyQuaternion(tmpQ.copy(upper.quaternion).invert());
    const l = tmpLocalDir.copy(hand.position).normalize();
    forearm.quaternion.setFromUnitVectors(l, u);
  }
  let seatedPose = false;
  const capturePose = (support = 0, seat = 0, tucked = false) => {
    seatedPose = tucked || (seat > 0 && support > 0);
    poseSupport = support;
    for (let i = 0; i < bones.length; i++) poseRotations[i]!.copy(bones[i]!.quaternion);
    poseHip.copy(bones[0]!.position);
  };
  const smoothBoneQuats = bones.map(() => new THREE.Quaternion());
  const smoothHipPos = restWorldPositions[0]!.clone();
  const minRestFootY = Math.min(
    restWorldPositions[boneByName.get('lToe') ?? 0]?.y ?? 0,
    restWorldPositions[boneByName.get('rToe') ?? 0]?.y ?? 0,
    restWorldPositions[boneByName.get('lFoot') ?? 0]?.y ?? 0,
    restWorldPositions[boneByName.get('rFoot') ?? 0]?.y ?? 0,
  );
  const tmpEuler = new THREE.Euler(0, 0, 0, 'XYZ');
  const tmpQ = new THREE.Quaternion();
  const tmpParentQ = new THREE.Quaternion();
  const tmpLocalDir = new THREE.Vector3();
  const tmpRotQ = new THREE.Quaternion();
  const tmpElbow = new THREE.Vector3();

  const aimBoneWorld = (boneIdx: number, restDir: THREE.Vector3 | null, worldDir: THREE.Vector3, weight = 1) => {
    const bone = bones[boneIdx];
    const pIdx = parents[boneIdx] ?? -1;
    if (!bone || !restDir || pIdx < 0) return;
    bones[pIdx]!.getWorldQuaternion(tmpParentQ);
    tmpLocalDir.copy(worldDir).normalize().applyQuaternion(tmpParentQ.invert());
    tmpRotQ.setFromUnitVectors(restDir, tmpLocalDir);
    if (weight < 0.999) bone.quaternion.slerp(tmpRotQ, weight);
    else bone.quaternion.copy(tmpRotQ);
    bone.updateMatrixWorld(true);
  };

  const addLocalEuler = (boneName: string, rx: number, ry: number, rz: number) => {
    const idx = boneByName.get(boneName);
    if (idx === undefined) return;
    const b = bones[idx]!;
    tmpEuler.set(rx, ry, rz, 'XYZ');
    clampBoneRotation(boneName, tmpEuler);
    tmpQ.setFromEuler(tmpEuler);
    b.quaternion.multiply(tmpQ);
  };

  const applyFingerChain = (side: 'l' | 'r', pose: HandPoseId, curl: number, spread: number, diameter: number, alpha = 1, release = 0) => {
    hands[side]?.(
      resolveHandFingerSpec(pose, curl, spread, diameter),
      pose === 'pinch',
      alpha,
      undefined,
      pose === 'relaxed' ? 1 - THREE.MathUtils.smoothstep(Math.max(Math.abs(curl), Math.abs(spread)), 0, 0.5) : 0,
      // A released thumb must clear the worktop before it folds back.
      // Snapping it down makes the elbow solver lift the entire hand.
      state.pairPalm?.side === (side === 'l' ? 'left' : 'right') || (pose === 'relaxed' && !curl && !spread ? release : 0),
    );
  };

  const wristDepth: Partial<Record<'l' | 'r', number>> = {};
  let leftDeskWeight = 0;
  let initialized = false;
  const gaitTracker = createGaitTracker();
  // Their own legs as they stand at rest, for putting feet on the ground.
  const legBuild = ((): LegBuild | undefined => {
    const [hip, knee, ankle, ball] = ['lThigh', 'lShin', 'lFoot', 'lToe'].map((n) => restWorldPositions[boneByName.get(n) ?? -1]);
    if (!hip || !knee || !ankle || !ball) return undefined;
    const swing = (a: THREE.Vector3, b: THREE.Vector3) => Math.atan2(b.z - a.z, a.y - b.y);
    return {
      thigh: hip.distanceTo(knee),
      shin: knee.distanceTo(ankle),
      thighRest: swing(hip, knee),
      shinRest: swing(knee, ankle),
      drop: hip.y - ankle.y,
      ball: { ahead: Math.max(0.05, ball.z - ankle.z), below: Math.max(0, ankle.y - ball.y) },
      hip: Math.abs(hip.x),
    };
  })();
  const crossFader = createSkeletonCrossFader(bones.length);
  const swimTransfer = createSwimTransfer();
  const stanceTransfer = createStanceTransfer();
  let freeTransition = 1;
  let poseLanding = 1;
  let bookReach = 1;
  let prevBodyLoop: BodyAnimationId = 'idle';
  let loopTransitionRemain = 0;
  const isSupine = (id: BodyAnimationId) =>
    id === 'lying' || id === 'sleeping' || id === 'lying-reclined' || id === 'couch-side' || id === 'couch-sprawl';
  let transferProgress = 1;
  let restTransfer = false;

  const update = (
    dtSeconds: number,
    elapsedSeconds: number,
    ctx: {
      root: THREE.Group;
      restWorldDirs: (THREE.Vector3 | null)[];
      hasStaticPose: boolean;
      /** The held pose moves smoothly by itself, so it is followed without easing. */
      quickPose?: boolean;
      lowPushup?: boolean;
      fitChest?: (wave: number) => void;
      expression: string;
      oralAction: string;
      oralFrame?: OralFrameResult | null;
      roomStride?: import('../garment-stride').RoomStride;
      groundShoes?: THREE.SkinnedMesh;
      mantleHeight?: (toFloor: THREE.Matrix4) => number;
      restFootHeight?: (toFloor: THREE.Matrix4) => number | undefined;
      soleHeight?: (toFloor: THREE.Matrix4) => number;
      lowerBody: LowerBodyPlanId;
      poseLower?: (loop: string, t: number, intensity: number, dt: number, floor?: THREE.Matrix4, finStep?: number) => boolean;
      plantExtensions?: ReturnType<typeof createWalkingSupport>;
      garmentBend?: number;
      pelvisPitchOffset?: number;
      pelvisThrustZ?: number;
      speaking: boolean;
      propActive: boolean;
      propHandHeld: boolean;
      propDiameterMm: number;
      propHandTargetWorld?: THREE.Vector3;
      propAxisWorld?: THREE.Vector3;
      fitAidGrip?: (side: 'l' | 'r', target: THREE.Vector3, phase: number, walking: boolean, solve: () => void) => void;
      leftHandIkWeight?: number;
      rightHandIkWeight?: number;
      leftHandIkTargetWorld?: THREE.Vector3 | null;
      rightHandIkTargetWorld?: THREE.Vector3 | null;
      leftHandIkPose?: HandPoseId;
      rightHandIkPose?: HandPoseId;
      leftHandIkWrapPole?: boolean;
      rightHandIkWrapPole?: boolean;
      leftHandIkPoleWorld?: THREE.Vector3 | null;
      rightHandIkPoleWorld?: THREE.Vector3 | null;
      lookAtTargetWorld?: THREE.Vector3 | null;
      digitigrade?: boolean;
    },
  ): BodyFrameResult => {
    const dt = clamp(dtSeconds, 0, 0.1);
    const requested = state.bodyLoop ?? 'idle';
    const riding =
      opts.wheelchair &&
      !ctx.roomStride &&
      !opts.furnitureFit?.anchor &&
      !ctx.groundShoes?.visible &&
      (requested === 'idle' ||
        requested === 'talking' ||
        requested === 'walk' ||
        requested === 'run' ||
        requested === 'jog' ||
        requested === 'seated' ||
        requested === 'pose-static');
    const motion = resolveBodyMotion(ctx.lowerBody, riding ? 'seated' : requested, !!(riding || ctx.roomStride || supportLift), seatedPose);
    const { loop } = motion;
    // The skitter solver takes full ownership of the same joints the
    // seated shell uses. Unfold on planted legs before handing them over.
    if (ctx.lowerBody === 'arachnid') {
      if (motion.lower === 'seated') unfoldTime = seatDuration;
      else if (dt <= 0) unfoldTime = 0;
      else unfoldTime = Math.max(0, unfoldTime - dt);
    }
    const ownLegs = motion.bipedalLegs && !ctx.roomStride && !ctx.digitigrade;
    // Striding legs reach for the ground themselves, and a runner leaves it.
    const ownStride = ownLegs && !!legBuild && (loop === 'walk' || loop === 'run');
    const lower = unfoldTime > 0 && motion.lower === 'arachnid-skitter' ? 'idle' : motion.lower;
    const quadruped = ctx.lowerBody === 'quadruped';
    const pushing = riding && (requested === 'walk' || requested === 'run' || requested === 'jog');
    const bp: BodyPartRotationOffsets = state.bodyParts ?? {};
    const oral = ctx.oralFrame ?? null;
    const useReactive = state.reactiveExpressions !== false;

    let sighWave = 0;
    if (sighTimer >= 0) {
      sighTimer += dt;
      if (sighTimer <= 2.4) sighWave = Math.sin((sighTimer / 2.4) * Math.PI);
      else sighTimer = -1;
    }
    const baseRate =
      state.breathing?.rateBpm ?? (requested === 'run' ? 28 : loop === 'exercise' || loop === 'dance' ? 26 : requested === 'walk' ? 18 : 14);
    const rateHz = clamp(baseRate, 6, 45) / 60;
    const ex = clamp((state.breathing?.exertionPct ?? 15) / 100, 0, 1);
    const breathDepth = clamp((state.breathing?.depth ?? 1) * (1 + ex * 0.65) + sighWave * 0.85, 0.1, 2.2);
    // Preserve phase when changing the rate mid-breath.
    if (previousRate && previousRate !== rateHz) phaseOffset = (phaseOffset + (elapsedSeconds - dt) * (previousRate - rateHz)) % 1;
    previousRate = rateHz;
    const breathPhase = (((elapsedSeconds * rateHz + phaseOffset + 0.25) % 1) + 1) % 1;
    const breathWave = opts.passiveExchange ? 0 : -Math.cos(breathPhase * Math.PI * 2) * breathDepth;

    const gMode: GazeMode = state.eyes?.gazeMode ?? 'auto';
    if (elapsedSeconds >= saccadeNextAt) {
      saccadeNextAt = elapsedSeconds + 0.7 + (Math.sin(elapsedSeconds * 13.7) * 0.5 + 0.5) * 1.6;
      saccadeTargetYaw = Math.sin(elapsedSeconds * 3.1) * 0.045;
      saccadeTargetPitch = Math.cos(elapsedSeconds * 2.3) * 0.025;
    }

    let targetGazeYaw = 0;
    let targetGazePitch = 0;
    let autoConv = 0;
    const gazeBiasY = useReactive && oral ? oral.reactiveGazeBiasY : 0;

    if (ctx.lookAtTargetWorld) {
      const headIdx = boneByName.get('head') ?? 4;
      const headWorld = bones[headIdx]!.getWorldPosition(new THREE.Vector3());
      const headInvQ = bones[headIdx]!.getWorldQuaternion(new THREE.Quaternion()).invert();
      const localLook = ctx.lookAtTargetWorld.clone().sub(headWorld).applyQuaternion(headInvQ).normalize();
      targetGazeYaw = clamp(Math.atan2(localLook.x, Math.max(0.05, localLook.z)), -0.45, 0.45);
      targetGazePitch = clamp(Math.asin(clamp(-localLook.y, -0.9, 0.9)), -0.35, 0.35);
      autoConv = clamp(0.6 / Math.max(0.25, ctx.lookAtTargetWorld.distanceTo(headWorld)), 0.05, 0.55);
    } else if (gMode === 'manual') {
      targetGazeYaw = clamp(state.eyes?.gazeYaw ?? 0, -0.45, 0.45);
      targetGazePitch = clamp(state.eyes?.gazePitch ?? 0, -0.35, 0.35);
      autoConv = state.eyes?.convergence ?? 0;
    } else if (gMode === 'prop' || (gMode === 'auto' && ctx.propActive)) {
      targetGazeYaw = saccadeTargetYaw * 0.4;
      targetGazePitch = clamp(-0.14 + gazeBiasY * 0.8 + saccadeTargetPitch * 0.4, -0.35, 0.3);
      autoConv = 0.45;
    } else if (gMode === 'wander') {
      targetGazeYaw = Math.sin(elapsedSeconds * 0.85) * 0.24 + saccadeTargetYaw;
      targetGazePitch = Math.cos(elapsedSeconds * 0.65) * 0.12 + gazeBiasY * 0.4 + saccadeTargetPitch;
    } else {
      targetGazeYaw = saccadeTargetYaw;
      targetGazePitch = clamp(saccadeTargetPitch + gazeBiasY * 0.75, -0.35, 0.3);
    }
    const gAlpha = dt > 0 ? clamp(dt * 12, 0.18, 1) : 1;
    smoothGazeYaw = THREE.MathUtils.lerp(smoothGazeYaw, targetGazeYaw, gAlpha);
    smoothGazePitch = THREE.MathUtils.lerp(smoothGazePitch, targetGazePitch, gAlpha);

    blinkTimer -= dt;
    if (blinkTimer <= 0) {
      blinkTimer = 3.1 + (Math.sin(elapsedSeconds * 1.9) * 0.5 + 0.5) * 2.4;
      blinkDur = blinkLength;
    }
    let autoBlink = 0;
    if (blinkDur > 0) {
      blinkDur = Math.max(0, blinkDur - dt);
      autoBlink = Math.sin((1 - blinkDur / blinkLength) * Math.PI);
    }
    const sighEyeClose = sighWave > 0.25 ? Math.sin(((sighWave - 0.25) / 0.75) * Math.PI) * 0.55 : 0;
    const reactiveClose = useReactive ? Math.max(oral?.reactiveEyeClose ?? 0, sighEyeClose) : 0;
    const autoOrReactiveBlink = clamp(Math.max(autoBlink, reactiveClose), 0, 1);

    const yawnSquint = ctx.oralAction === 'yawn' ? 0.42 : 0;
    const blinkL = state.eyes?.blinkL !== undefined && state.eyes.blinkL >= 0 ? clamp(state.eyes.blinkL, 0, 1) : autoOrReactiveBlink;
    const blinkR = state.eyes?.blinkR !== undefined && state.eyes.blinkR >= 0 ? clamp(state.eyes.blinkR, 0, 1) : autoOrReactiveBlink;
    const wideEyes = clamp(state.eyes?.wideEyes ?? 0, 0, 1);
    const reactiveDroop = useReactive ? (oral?.reactiveEyeDroop ?? 0) : 0;
    const eyeSquint = clamp(Math.max(state.eyes?.eyeSquint ?? 0, yawnSquint, reactiveDroop * 0.65), 0, 1);
    const pupilDilation = clamp(
      state.eyes?.pupilDilation !== undefined && state.eyes.pupilDilation >= 0
        ? state.eyes.pupilDilation
        : 0.25 + ex * 0.3 + (useReactive && oral ? oral.wetnessLevel * 0.15 : 0),
      0,
      1,
    );

    const resetBodyBonesForLoop = () => {
      for (let i = 0; i < bones.length; i++) bones[i]!.quaternion.identity();
      bones[0]!.position.copy(restWorldPositions[0]!);
    };

    const rhythmMul = (state.naturalRhythm ? 1 + 0.08 * Math.sin(elapsedSeconds * 0.55) : 1) * clamp(state.motionRhythm ?? 1, 0.25, 3.0);
    const phaseOff = Number.isFinite(state.motionPhaseOffsetRad) ? state.motionPhaseOffsetRad! : 0;
    // Preserve the original timing and the user's intensity slider. Scale
    // expressive movement before IK and placement, never the contact goals.
    const motionAmp = clamp((state.motionIntensity ?? 1) * expressionGain, 0.25, 2.0);
    // Integrate changes in cadence. Multiplying absolute scene time by
    // the new tempo would teleport the feet when switching walk to run.
    if (!motion.travel || loop !== prevBodyLoop) travelOffset = 0;
    if (motion.travel) travelOffset += dt * (motion.tempo - 1);
    const t = (elapsedSeconds + travelOffset) * rhythmMul + phaseOff;
    const quadrupedRest = motion.folded;
    const folded = quadrupedRest ? 1 : 0;
    const onKnees = loop === 'all-fours' && supportLift === 0 && !!ctx.restFootHeight && !ctx.roomStride;
    let isLying = false;
    const activeClip = getBuiltinClip(loop);
    // A supine biped rotates as a whole. Joint range limits still apply
    // to local pelvis gestures layered over this orientation.
    const recline = (pitch: number, roll = 0) => {
      if (ctx.restFootHeight) bones[0]!.rotation.set(pitch, 0, roll);
      else addLocalEuler('hips', pitch, 0, roll);
    };

    if (!ctx.hasStaticPose || loop !== 'pose-static') {
      resetBodyBonesForLoop();
      if (loop === 'idle' || loop === 'talking') {
        const loco = state.locomotion;
        const turnInPlace = loop === 'idle' && Math.abs(loco?.angularVelRadPerSec ?? 0) > 0.28;
        const settling = loop === 'idle' && gaitTracker.moveBlend > 0.04;
        if (turnInPlace || settling) {
          const gait = stepGaitAndEvaluate(gaitTracker, dt, 'idle', loco, breathWave, rollL, rollR, ownLegs ? legBuild : undefined);
          bones[0]!.position.x += gait.hipOffset[0];
          bones[0]!.position.y += gait.hipOffset[1];
          applyGait(gait);
          swingForearm(6, 1, 0, breathWave);
          swingForearm(10, -1, 0, breathWave);
        } else {
          // Balanced upright contrapposto stance modulated subtly by mood/energy when locomotion state is active
          const hasVitality = loco?.energy01 !== undefined || loco?.mood01 !== undefined;
          const vitality = hasVitality ? clamp(0.6 * (loco?.energy01 ?? 0.72) + 0.4 * (loco?.mood01 ?? 0.65), 0, 1) : 1;
          const fatigueSlouch = hasVitality ? (1 - vitality) * 0.07 : 0;
          const shift = Math.sin(t * 0.42) * 0.035 * expressionGain;
          const sway = Math.sin(t * 0.84 - 0.35) * 0.024 * expressionGain;
          addLocalEuler('hips', 0, shift, sway * 0.6);
          addLocalEuler('spine', breathWave * 0.015 + fatigueSlouch * 0.6, -shift * 0.45, -sway * 0.65);
          addLocalEuler('chest', -breathWave * 0.024 + fatigueSlouch * 0.4, Math.sin(t * 0.42 - 0.4) * 0.02, -sway * 0.35);
          addLocalEuler(
            'neck',
            breathWave * 0.012 - fatigueSlouch * 0.3 + (ctx.speaking ? Math.sin(t * 2.6) * 0.04 : 0),
            Math.sin(t * 0.65) * 0.045,
            0,
          );
          addLocalEuler(
            'head',
            -breathWave * 0.01 - fatigueSlouch * 0.4 + (ctx.speaking ? Math.cos(t * 3.1) * 0.05 : 0),
            Math.sin(t * 0.52 - 0.3) * 0.055 * expressionGain,
            sway * 0.75,
          );
          if (loop === 'talking') {
            addLocalEuler('rUpperArm', -0.24 + Math.sin(t * 2.3) * 0.09 * expressionGain, -0.08, 0.34);
            addLocalEuler('rForearm', -0.62 + Math.cos(t * 2.7) * 0.14 * expressionGain, 0.25, 0.08);
            addLocalEuler('lUpperArm', -0.16 + Math.cos(t * 1.9) * 0.07 * expressionGain, 0.06, -0.34);
            addLocalEuler('lForearm', -0.48 + Math.sin(t * 2.1) * 0.11 * expressionGain, -0.2, -0.08);
          } else {
            addLocalEuler('lUpperArm', 0.04 + sway * 0.18, 0.04, -rollL - breathWave * 0.014);
            addLocalEuler('rUpperArm', 0.04 - sway * 0.18, -0.04, rollR + breathWave * 0.014);
            swingForearm(6, 1, 0, breathWave);
            swingForearm(10, -1, 0, breathWave);
          }
        }
      } else if (loop === 'walk' || loop === 'run') {
        if (ctx.roomStride) gaitTracker.phaseRad = ctx.roomStride.phase;
        const gait = stepGaitAndEvaluate(gaitTracker, dt, loop, state.locomotion, breathWave, rollL, rollR, ownLegs ? legBuild : undefined);
        bones[0]!.position.x += gait.hipOffset[0];
        bones[0]!.position.y += gait.hipOffset[1];
        applyGait(gait);
        const armSwingL = -(gait.bones.lUpperArm?.[0] ?? 0);
        const armSwingR = -(gait.bones.rUpperArm?.[0] ?? 0);
        swingForearm(6, 1, armSwingL, breathWave);
        swingForearm(10, -1, armSwingR, breathWave);
        if (gaitTracker.runMix > 0.05) {
          // Runners carry their elbows bent.
          const bent = (ownLegs ? -1.05 : -0.44) * gaitTracker.runMix;
          addLocalEuler('lForearm', bent, 0, 0);
          addLocalEuler('rForearm', bent, 0, 0);
        }
      } else if (loop === 'jog') {
        const gait = stepGaitAndEvaluate(gaitTracker, dt * 0.82, 'run', state.locomotion, breathWave, rollL, rollR);
        bones[0]!.position.x += gait.hipOffset[0] * 0.78;
        bones[0]!.position.y += gait.hipOffset[1] * 0.75;
        applyGait(gait, 0.82);
        const armSwingL = -(gait.bones.lUpperArm?.[0] ?? 0) * 0.82;
        const armSwingR = -(gait.bones.rUpperArm?.[0] ?? 0) * 0.82;
        swingForearm(6, 1, armSwingL, breathWave);
        swingForearm(10, -1, armSwingR, breathWave);
        addLocalEuler('lForearm', -0.58 * motionAmp, 0, 0);
        addLocalEuler('rForearm', -0.58 * motionAmp, 0, 0);
      } else if (activeClip) {
        if (activeClip.supine) {
          isLying = true;
          if (activeClip.hipBaseY !== undefined) bones[0]!.position.y = activeClip.hipBaseY;
          if (activeClip.reclinePitch !== undefined) recline(activeClip.reclinePitch, loop === 'sleeping' ? 0.06 * Math.sin(t * 0.2) : 0);
        }
        evaluateAnimationClip(activeClip, t, {
          addEuler: addLocalEuler,
          addHipPos: (dx, dy, dz) => {
            bones[0]!.position.x += dx;
            bones[0]!.position.y += dy;
            bones[0]!.position.z += dz;
          },
          breathWave,
          motionAmp,
          bipedalLegs: motion.bipedalLegs,
          hipDropScale: motion.hipDropScale,
          motionStyle: opts.motionStyle,
        });
        if (loop === 'lounging') {
          restForearmOnLap(6, 1, 0.34, 0.5, 0.78);
          restForearmOnLap(10, -1, 0.08, 0.42, 0.88);
          if (state.seatLegs === 'crossed') {
            addLocalEuler('rThigh', -0.22, -0.24, 0.18);
            addLocalEuler('rShin', 0.26, 0, 0);
            addLocalEuler('lThigh', 0, -0.06, -0.04);
          } else if (state.seatLegs === 'tucked') {
            addLocalEuler('lThigh', -0.42, 0.16, 0.12);
            addLocalEuler('rThigh', -0.42, 0.24, -0.06);
            addLocalEuler('lShin', 0.82, 0, 0);
            addLocalEuler('rShin', 0.82, 0, 0);
            addLocalEuler('lFoot', 0.35, 0, 0);
            addLocalEuler('rFoot', 0.35, 0, 0);
          }
        }
        if (loop === 'eating-drinking' && (!ctx.propActive || !ctx.propHandHeld)) {
          const sipLift = gestureProgress(0.5 + 0.5 * Math.sin(t * 1.8), opts.motionStyle);
          addLocalEuler('rUpperArm', -0.55 - sipLift * 0.35, -0.25, -0.18);
          addLocalEuler('rForearm', -1.15 - sipLift * 0.4, 0.45, 0.12);
        }
      } else if (loop === 'cast-ward' || loop === 'grimoire' || loop === 'mimic-surprise') {
        const { charge, snap, phase } = spellPhase(t);
        const recoil = loop === 'mimic-surprise' ? snap * Math.min(1.3, motionAmp) : 0;
        const cast = loop === 'cast-ward';
        const trace = Math.sin(phase * Math.PI * 2) * 0.14 * motionAmp;
        addLocalEuler('spine', 0.055 - recoil * 0.16, cast ? -0.12 : 0, 0);
        addLocalEuler('head', (cast ? 0.075 : 0.23) - recoil * 0.22, cast ? -0.23 : trace * 0.36, recoil * 0.08);
        addLocalEuler(
          'rUpperArm',
          -0.46 - 0.265 * charge + 0.53 * recoil,
          (cast ? -0.12 : 0.08) + trace,
          (cast ? 0.35 : 0.055) + trace * 0.6 + recoil * 0.4,
        );
        addLocalEuler('rForearm', -0.92 - 0.25 * charge - 0.52 * recoil, 0.21, 0.11);
        addLocalEuler('lUpperArm', cast ? -0.19 : -0.53 + 0.3 * recoil, cast ? 0.16 : -0.08, cast ? -0.36 : -0.08 - 0.42 * recoil);
        addLocalEuler('lForearm', cast ? -0.34 : -0.97 - 0.42 * recoil, -0.23, -0.12);
      } else if (loop === 'seated') {
        const settle = Math.sin(t * 0.65) * 0.025 * expressionGain;
        const femurLen = Math.max(0.2, bones[14]!.position.length());
        const seatedDrop = opts.furnitureFit?.anchor ? 0.36 : clamp(femurLen * 0.86, 0.24, 0.48);
        bones[0]!.position.y = restWorldPositions[0]!.y - seatedDrop;
        addLocalEuler('hips', -0.08, 0, settle * 0.4);
        const driveLean = pushing ? 0.095 - 0.045 * Math.cos(elapsedSeconds * Math.PI * 2) : 0;
        addLocalEuler('spine', 0.06 + driveLean + breathWave * 0.016, 0, -settle * 0.4);
        addLocalEuler('chest', -0.04 - breathWave * 0.022, Math.sin(t * 0.45) * 0.025, 0);
        addLocalEuler('head', -breathWave * 0.01, Math.sin(t * 0.5) * 0.05, settle);
        addLocalEuler('lThigh', -1.42, 0.04, 0.04);
        addLocalEuler('rThigh', -1.42, -0.04, -0.04);
        addLocalEuler('lShin', 1.45, 0, 0);
        addLocalEuler('rShin', 1.45, 0, 0);
        if (state.seatLegs === 'crossed') {
          addLocalEuler('rThigh', -0.22, -0.24, 0.18);
          addLocalEuler('rShin', 0.26, 0, 0);
          addLocalEuler('lThigh', 0, -0.06, -0.04);
        } else if (state.seatLegs === 'tucked') {
          addLocalEuler('lThigh', -0.42, 0.16, 0.12);
          addLocalEuler('rThigh', -0.42, 0.24, -0.06);
          addLocalEuler('lShin', 0.82, 0, 0);
          addLocalEuler('rShin', 0.82, 0, 0);
          addLocalEuler('lFoot', 0.35, 0, 0);
          addLocalEuler('rFoot', 0.35, 0, 0);
        }
        if (opts.furnitureFit?.anchor) {
          addLocalEuler('lUpperArm', -0.18, 0.06, -0.44);
          addLocalEuler('rUpperArm', -0.18, -0.06, 0.44);
          addLocalEuler('lForearm', -0.72, -0.24, 0);
          addLocalEuler('rForearm', -0.72, 0.24, 0);
        } else if (quadruped) {
          addLocalEuler('lUpperArm', -0.1, -0.04, -rollL);
          addLocalEuler('rUpperArm', -0.1, 0.04, rollR);
          restForearmOnLap(6, 1, 0.28, 0.42, 0.86);
          restForearmOnLap(10, -1, 0.28, 0.42, 0.86);
        } else {
          addLocalEuler('lUpperArm', -0.16, 0.05, -0.12);
          addLocalEuler('rUpperArm', -0.16, -0.05, 0.12);
          restForearmOnLap(6, 1, 0.34, 0.56, 0.74);
          restForearmOnLap(10, -1, 0.34, 0.56, 0.74);
        }
      } else if (loop === 'seated-lean') {
        const settle = Math.sin(t * 0.65) * 0.02 * expressionGain;
        const femurLen = Math.max(0.2, bones[14]!.position.length());
        const seatedDrop = clamp(femurLen * 0.86, 0.24, 0.48);
        bones[0]!.position.y = restWorldPositions[0]!.y - seatedDrop;
        bones[0]!.position.z += 0.04;
        addLocalEuler('hips', 0.12, 0, settle * 0.3);
        addLocalEuler('spine', 0.22 + breathWave * 0.015, 0, -settle * 0.3);
        addLocalEuler('chest', 0.16 - breathWave * 0.02, Math.sin(t * 0.45) * 0.02, 0);
        addLocalEuler('neck', -0.14, 0, 0);
        addLocalEuler('head', -0.12 - breathWave * 0.01, Math.sin(t * 0.5) * 0.04, settle);
        addLocalEuler('lThigh', -1.46, 0.08, 0.1);
        addLocalEuler('rThigh', -1.46, -0.08, -0.1);
        addLocalEuler('lShin', 1.52, 0, 0);
        addLocalEuler('rShin', 1.52, 0, 0);
        if (state.seatLegs === 'crossed') {
          addLocalEuler('rThigh', -0.22, -0.24, 0.18);
          addLocalEuler('rShin', 0.26, 0, 0);
          addLocalEuler('lThigh', 0, -0.06, -0.04);
        } else if (state.seatLegs === 'tucked') {
          addLocalEuler('lThigh', -0.42, 0.16, 0.12);
          addLocalEuler('rThigh', -0.42, 0.24, -0.06);
          addLocalEuler('lShin', 0.82, 0, 0);
          addLocalEuler('rShin', 0.82, 0, 0);
          addLocalEuler('lFoot', 0.35, 0, 0);
          addLocalEuler('rFoot', 0.35, 0, 0);
        }
        addLocalEuler('lUpperArm', -0.46, 0.08, -0.14);
        addLocalEuler('rUpperArm', -0.46, -0.08, 0.14);
        restForearmOnLap(6, 1, 0.36, 0.42, 0.84);
        restForearmOnLap(10, -1, 0.36, 0.42, 0.84);
      } else if (loop === 'cross-legged') {
        const settle = Math.sin(t * 0.65) * 0.02 * expressionGain;
        const femurLen = Math.max(0.2, bones[14]!.position.length());
        bones[0]!.position.y = restWorldPositions[0]!.y - clamp(femurLen * 0.88, 0.25, 0.5);
        addLocalEuler('hips', -0.06, 0, settle * 0.35);
        addLocalEuler('spine', 0.08 + breathWave * 0.015, 0, -settle * 0.35);
        addLocalEuler('chest', -0.04 - breathWave * 0.02, Math.sin(t * 0.45) * 0.02, 0);
        addLocalEuler('head', -breathWave * 0.01, Math.sin(t * 0.5) * 0.04, settle);
        addLocalEuler('lThigh', -1.36, -0.44, 0.58);
        addLocalEuler('rThigh', -1.36, 0.44, -0.58);
        addLocalEuler('lShin', 2.08, 0.18, -0.26);
        addLocalEuler('rShin', 2.08, -0.18, 0.26);
        addLocalEuler('lFoot', 0.35, 0, 0);
        addLocalEuler('rFoot', 0.35, 0, 0);
        addLocalEuler('lUpperArm', -0.14, 0.06, -0.14);
        addLocalEuler('rUpperArm', -0.14, -0.06, 0.14);
        restForearmOnLap(6, 1, 0.18, 0.52, 0.78);
        restForearmOnLap(10, -1, 0.18, 0.52, 0.78);
      } else if (loop === 'couch-side') {
        isLying = true;
        bones[0]!.position.y = 0.2;
        recline(-1.52);
        addLocalEuler('hips', 0, -0.72, 0);
        addLocalEuler('spine', 0.08 + breathWave * 0.015, 0, 0.05);
        addLocalEuler('chest', 0.06 - breathWave * 0.018, 0, 0.04);
        addLocalEuler('neck', 0.12, 0.16, -0.06);
        addLocalEuler('head', 0.1, 0.14 + Math.sin(t * 0.4) * 0.04 * expressionGain, -0.05);
        // Cozy curled knees stacked snugly together (-Z on lThigh, +Z on rThigh adduct inward on rolled hips)
        addLocalEuler('lThigh', -0.7, -0.25, -0.32);
        addLocalEuler('rThigh', -0.6, 0.1, 0.22);
        addLocalEuler('lShin', 1.15, 0, 0);
        addLocalEuler('rShin', 1.08, 0, 0);
        addLocalEuler('lFoot', 0.22, 0, 0);
        addLocalEuler('rFoot', 0.22, 0, 0);
        // Fold both arms snugly across ribs/chest (verified joint bounds x in [-0.25, 0.18], y in [0.13, 0.38])
        addLocalEuler('lUpperArm', 0.22, -1.45, -Math.max(rollL, 0.42));
        addLocalEuler('lForearm', -1.35, -0.45, 0);
        addLocalEuler('rUpperArm', -0.25, 0.35, Math.max(rollR, 0.45));
        addLocalEuler('rForearm', -0.65, 0, 1.25);
      } else if (loop === 'couch-sprawl') {
        isLying = true;
        bones[0]!.position.y = 0.16;
        recline(-1.42);
        addLocalEuler('spine', 0.1 + breathWave * 0.015, 0, 0);
        addLocalEuler('chest', 0.1 - breathWave * 0.02, 0, 0);
        addLocalEuler('neck', 0.2, 0, 0);
        addLocalEuler('head', 0.18, Math.sin(t * 0.4) * 0.05 * expressionGain, 0);
        // Relaxed bent knees keep shoes well inside the sofa armrests (no armrest poke-through)
        addLocalEuler('lThigh', -0.72, 0.04, -0.06);
        addLocalEuler('rThigh', -0.82, -0.06, 0.06);
        addLocalEuler('lShin', 1.18, 0, 0);
        addLocalEuler('rShin', 1.28, 0, 0);
        addLocalEuler('lFoot', 0.22, 0, 0);
        addLocalEuler('rFoot', 0.22, 0, 0);
        // Both arms folded relaxed across stomach/ribs (no backrest clipping, no raised waving hand)
        addLocalEuler('lUpperArm', 0.18, -0.35, -Math.max(rollL, 0.46));
        addLocalEuler('lForearm', -0.65, 0, -1.18);
        addLocalEuler('rUpperArm', 0.18, 0.35, Math.max(rollR, 0.46));
        addLocalEuler('rForearm', -0.58, 0, 0.96);
      } else if (loop === 'lying') {
        isLying = true;
        bones[0]!.position.y = 0.16;
        recline(-1.46);
        addLocalEuler('spine', -0.06 + breathWave * 0.016, 0, 0);
        addLocalEuler('chest', -0.06 - breathWave * 0.024, 0, 0);
        addLocalEuler('neck', 0.18, 0, 0);
        addLocalEuler('head', 0.16, Math.sin(t * 0.5) * 0.07 * expressionGain, 0);
        addLocalEuler('lUpperArm', 0.18, 0, -rollL);
        addLocalEuler('rUpperArm', 0.18, 0, rollR);
        addLocalEuler('lForearm', -0.14, 0, 0);
        addLocalEuler('rForearm', -0.14, 0, 0);
      } else if (loop === 'kneeling') {
        const sway = Math.sin(t * 0.72) * 0.025 * expressionGain;
        bones[0]!.position.y = restWorldPositions[0]!.y - 0.56;
        bones[0]!.position.z -= 0.02;
        addLocalEuler('hips', 0.08, 0, sway * 0.4);
        addLocalEuler('spine', 0.06 + breathWave * 0.016, 0, -sway * 0.35);
        addLocalEuler('chest', -breathWave * 0.02, sway * 0.25, 0);
        addLocalEuler('head', 0.03 - breathWave * 0.01, Math.sin(t * 0.55) * 0.04, sway * 0.5);
        addLocalEuler('lThigh', -0.95, 0.06, 0.06);
        addLocalEuler('rThigh', -0.95, -0.06, -0.06);
        addLocalEuler('lShin', 2.38, 0, 0);
        addLocalEuler('rShin', 2.38, 0, 0);
        addLocalEuler('lFoot', 0.72, 0, 0);
        addLocalEuler('rFoot', 0.72, 0, 0);
        addLocalEuler('lUpperArm', -0.12, 0.04, -0.12);
        addLocalEuler('rUpperArm', -0.12, -0.04, 0.12);
        restForearmOnLap(6, 1, 0.28, 0.54, 0.74);
        restForearmOnLap(10, -1, 0.28, 0.54, 0.74);
      } else if (loop === 'kneel-back') {
        const sway = Math.sin(t * 0.72) * 0.022 * expressionGain;
        bones[0]!.position.y = restWorldPositions[0]!.y - 0.56;
        bones[0]!.position.z -= 0.02;
        addLocalEuler('hips', 0.1, 0, sway * 0.4);
        addLocalEuler('spine', 0.12 + breathWave * 0.016, 0, -sway * 0.35);
        addLocalEuler('chest', 0.06 - breathWave * 0.02, sway * 0.25, 0);
        addLocalEuler('head', -0.06 - breathWave * 0.01, Math.sin(t * 0.55) * 0.04, sway * 0.4);
        addLocalEuler('lThigh', -0.95, 0.06, 0.06);
        addLocalEuler('rThigh', -0.95, -0.06, -0.06);
        addLocalEuler('lShin', 2.38, 0, 0);
        addLocalEuler('rShin', 2.38, 0, 0);
        addLocalEuler('lFoot', 0.72, 0, 0);
        addLocalEuler('rFoot', 0.72, 0, 0);
        addLocalEuler('lUpperArm', -0.78, 0.08, -0.16);
        addLocalEuler('rUpperArm', -0.78, -0.08, 0.16);
        addLocalEuler('lForearm', -0.92, -0.32, 0);
        addLocalEuler('rForearm', -0.92, 0.32, 0);
      } else if (loop === 'standing-wide') {
        const sway = Math.sin(t * 0.55) * 0.018 * expressionGain;
        addLocalEuler('hips', 0.02, sway, 0);
        addLocalEuler('spine', breathWave * 0.015, -sway * 0.5, 0);
        addLocalEuler('lThigh', -0.08, 0.04, 0.34);
        addLocalEuler('rThigh', -0.08, -0.04, -0.34);
        addLocalEuler('lShin', 0.12, 0, 0);
        addLocalEuler('rShin', 0.12, 0, 0);
        addLocalEuler('lFoot', -0.04, 0.12, -0.16);
        addLocalEuler('rFoot', -0.04, -0.12, 0.16);
        addLocalEuler('lUpperArm', 0.02, 0, -0.42);
        addLocalEuler('rUpperArm', 0.02, 0, 0.42);
      } else if (loop === 'kneeling-spread') {
        bones[0]!.position.y = restWorldPositions[0]!.y - 0.38;
        addLocalEuler('hips', 0.12, 0, 0);
        addLocalEuler('spine', -0.04 + breathWave * 0.015, 0, 0);
        addLocalEuler('lThigh', -0.42, 0.12, 0.46);
        addLocalEuler('rThigh', -0.42, -0.12, -0.46);
        addLocalEuler('lShin', 2.0, 0, 0);
        addLocalEuler('rShin', 2.0, 0, 0);
        addLocalEuler('lFoot', 0.42, 0, 0);
        addLocalEuler('rFoot', 0.42, 0, 0);
        addLocalEuler('lUpperArm', 0.04, 0, -0.48);
        addLocalEuler('rUpperArm', 0.04, 0, 0.48);
      } else if (loop === 'lying-reclined') {
        isLying = true;
        bones[0]!.position.y = 0.22;
        recline(-1.18);
        addLocalEuler('spine', 0.26 + breathWave * 0.014, 0, 0);
        addLocalEuler('chest', 0.22 - breathWave * 0.02, 0, 0);
        addLocalEuler('neck', -0.14, 0, 0);
        addLocalEuler('head', -0.12, Math.sin(t * 0.45) * 0.04 * expressionGain, 0);
        const flexion = ctx.restFootHeight && !ctx.soleHeight && !ctx.roomStride ? -1.2 : -0.82;
        addLocalEuler('lThigh', flexion, 0.1, 0.18);
        addLocalEuler('rThigh', flexion, -0.1, -0.18);
        addLocalEuler('lShin', 1.32, 0, 0);
        addLocalEuler('rShin', 1.32, 0, 0);
        addLocalEuler('lUpperArm', -0.12, 0.04, -rollL);
        addLocalEuler('rUpperArm', -0.12, -0.04, rollR);
        addLocalEuler('lForearm', -0.42, 0, 0);
        addLocalEuler('rForearm', -0.42, 0, 0);
      } else if (onKnees) {
        isLying = true;
        // Turn the whole body over the fitted hip sockets. Leave the
        // knees below the hips and point the toes away from the shin.
        bones[0]!.position.y = bones[14]!.position.length() + 0.06;
        bones[0]!.rotation.set(Math.PI / 2, 0, 0);
        addLocalEuler('spine', -0.1 + breathWave * 0.014, 0, 0);
        addLocalEuler('chest', -0.1 - breathWave * 0.016, 0, 0);
        addLocalEuler('neck', -0.38, 0, 0);
        addLocalEuler('head', -0.28, 0, 0);
        for (const side of ['l', 'r'] as const) {
          const sign = side === 'l' ? 1 : -1;
          addLocalEuler(side + 'Thigh', -Math.PI / 2, 0.05 * sign, 0.11 * sign);
          addLocalEuler(side + 'Shin', 1.68, 0, 0);
          addLocalEuler(side + 'Foot', 0.84, 0, 0);
          addLocalEuler(side + 'UpperArm', -1.3, 0.06 * sign, -0.43 * sign);
          addLocalEuler(side + 'Forearm', -0.16, 0, 0);
        }
      } else if (loop === 'all-fours') {
        isLying = true;
        bones[0]!.position.y = 0.56;
        addLocalEuler('hips', 1.32, 0, 0);
        addLocalEuler('spine', -0.18 + breathWave * 0.014, 0, 0);
        addLocalEuler('chest', -0.12 - breathWave * 0.016, 0, 0);
        addLocalEuler('neck', supportLift > 0 ? -0.28 : -0.54, 0, 0);
        addLocalEuler('head', supportLift > 0 ? -0.17 : -0.44, 0, 0);
        addLocalEuler('lThigh', -1.42, 0.08, 0.22);
        addLocalEuler('rThigh', -1.42, -0.08, -0.22);
        addLocalEuler('lShin', 1.48, 0, 0);
        addLocalEuler('rShin', 1.48, 0, 0);
        addLocalEuler('lFoot', 0.45, 0, 0);
        addLocalEuler('rFoot', 0.45, 0, 0);
        addLocalEuler('lUpperArm', -1.25, 0.06, -0.14);
        addLocalEuler('rUpperArm', -1.25, -0.06, 0.14);
        addLocalEuler('lForearm', -0.08, 0, 0);
        addLocalEuler('rForearm', -0.08, 0, 0);
      } else if (loop === 'leaning') {
        const counter = opts.furnitureFit?.anchor;
        let reachLean = 0,
          setback = 0,
          kneeBend = 0;
        if (
          counter?.bodyLoop === loop &&
          counter.surfaceHeightM !== undefined &&
          ctx.rightHandIkTargetWorld &&
          counter.handTarget?.equals(ctx.rightHandIkTargetWorld)
        ) {
          const shoulder = restWorldPositions[boneByName.get('rUpperArm')!]!;
          const reach = bones[boneByName.get('rForearm')!]!.position.length() + bones[boneByName.get('rHand')!]!.position.length();
          // Bend from the hip when a low worktop lies below a relaxed arm.
          const shortfall = shoulder.y - reach - counter.surfaceHeightM;
          reachLean = THREE.MathUtils.clamp((shortfall + 0.035) * 2.8, 0, 0.43);
          // Keep some elbow flexion when leaning over a low worktop. Share
          // the remaining drop between the knees without pitching the soles.
          const leg = bones[14]!.position.length() + bones[15]!.position.length();
          const drop = THREE.MathUtils.clamp((shortfall + 0.078) * 0.78, 0, leg * 0.17);
          kneeBend = Math.acos(1 - drop / leg);
          setback = 0.12 * THREE.MathUtils.smoothstep(drop, 0, leg * 0.14);
        }
        const lean = 0.24 + reachLean + Math.sin(t * 0.8) * 0.035 * expressionGain;
        const hinge = lean * leanShare;
        addLocalEuler('hips', 0.06, 0.08, 0);
        // Rotate about the line through the femoral heads, which is
        // offset from the pelvis bone. Otherwise a change of a few mm
        // can trip the floor clamp and lift the whole character.
        hingeShift.copy(hipAxis).applyQuaternion(bones[0]!.quaternion);
        addLocalEuler('hips', hinge, 0, 0);
        bones[0]!.position.add(hingeShift.sub(tmpLocalDir.copy(hipAxis).applyQuaternion(bones[0]!.quaternion)));
        // Apply the inverse below the hinge in the same local frame.
        // The legs keep the previous heading, even during the sway.
        addLocalEuler('lThigh', -hinge, 0, 0);
        addLocalEuler('rThigh', -hinge, 0, 0);
        if (kneeBend) {
          // Shift the pelvis back over the heels. Measure both segments so
          // unequal femur and shin lengths do not drag the feet forward.
          const ankle = (side: string) => {
            const thigh = bones[boneByName.get(side + 'Thigh')!]!,
              shin = bones[boneByName.get(side + 'Shin')!]!;
            return bones[boneByName.get(side + 'Foot')!]!.position.clone()
              .applyQuaternion(shin.quaternion)
              .add(shin.position)
              .applyQuaternion(thigh.quaternion)
              .applyQuaternion(bones[0]!.quaternion);
          };
          for (const side of ['l', 'r']) {
            const offset = ankle(side);
            addLocalEuler(side + 'Thigh', -kneeBend - setback, 0, 0);
            addLocalEuler(side + 'Shin', 2 * kneeBend, 0, 0);
            addLocalEuler(side + 'Foot', -kneeBend + setback, 0, 0);
            offset.sub(ankle(side)).y = 0;
            bones[0]!.position.addScaledVector(offset, 0.5);
          }
        }
        addLocalEuler('spine', lean * 0.55, 0, 0);
        addLocalEuler('chest', lean * 0.45 - hinge - breathWave * 0.022, 0, 0);
        addLocalEuler('neck', -lean * 0.42, 0, 0);
        addLocalEuler('head', -lean * 0.36, -0.06, 0.04);
        addLocalEuler('lUpperArm', -0.2, 0, -0.38);
        addLocalEuler('rUpperArm', -0.2, 0, 0.38);
        addLocalEuler('lForearm', -0.44, -0.1, 0);
        addLocalEuler('rForearm', -0.44, 0.1, 0);
      } else if (loop === 'eating-drinking') {
        addLocalEuler('spine', 0.04 + breathWave * 0.015, 0, 0);
        addLocalEuler('head', 0.06, 0, 0);
        addLocalEuler('lUpperArm', 0.04, 0, -0.48);
        addLocalEuler('lForearm', -0.24, 0, 0);
        if (!ctx.propActive || !ctx.propHandHeld) {
          const sipLift = gestureProgress(0.5 + 0.5 * Math.sin(t * 1.8), opts.motionStyle);
          addLocalEuler('rUpperArm', -0.55 - sipLift * 0.35, -0.25, -0.18);
          addLocalEuler('rForearm', -1.15 - sipLift * 0.4, 0.45, 0.12);
        }
      } else if (loop === 'reaching') {
        const reach = gestureProgress(0.5 + 0.5 * Math.sin(t * 1.4), opts.motionStyle);
        addLocalEuler('spine', 0.08 * reach, -0.18 * reach, 0);
        addLocalEuler('chest', 0.06 * reach, -0.15 * reach, 0);
        addLocalEuler('rShoulder', 0, 0, -0.16 * reach);
        addLocalEuler('rUpperArm', -1.25 * reach - 0.25, -0.25, -0.18);
        addLocalEuler('rForearm', -0.25 - 0.15 * (1 - reach), 0, 0);
        addLocalEuler('lUpperArm', 0.06, 0, -0.48);
      } else if (loop === 'stretching') {
        const st = gestureProgress(0.5 + 0.5 * Math.sin(t * 1.1), opts.motionStyle);
        addLocalEuler('spine', -0.1 * st, 0, Math.sin(t * 0.55) * 0.08 * expressionGain);
        addLocalEuler('chest', -0.12 * st - breathWave * 0.025, 0, 0);
        addLocalEuler('head', -0.12 * st, 0, 0);
        addLocalEuler('lShoulder', 0, 0, 0.22 * st);
        addLocalEuler('rShoulder', 0, 0, -0.22 * st);
        addLocalEuler('lUpperArm', -1.55 * st - 0.1, 0, 0.26 * (1 - st) + 0.16);
        addLocalEuler('rUpperArm', -1.55 * st - 0.1, 0, -0.26 * (1 - st) - 0.16);
        addLocalEuler('lForearm', -0.35 * st, 0, 0);
        addLocalEuler('rForearm', -0.35 * st, 0, 0);
      } else if (loop === 'exercise') {
        const sq = gestureProgress(0.5 - 0.5 * Math.cos(t * 2.5), opts.motionStyle);
        bones[0]!.position.y = restWorldPositions[0]!.y - sq * 0.28;
        addLocalEuler('hips', 0.18 * sq, 0, 0);
        addLocalEuler('spine', 0.22 * sq + breathWave * 0.02, 0, 0);
        addLocalEuler('chest', -0.08 - breathWave * 0.025, 0, 0);
        addLocalEuler('lThigh', -1.05 * sq, 0.12 * sq, 0.12 * sq);
        addLocalEuler('rThigh', -1.05 * sq, -0.12 * sq, -0.12 * sq);
        addLocalEuler('lShin', 1.65 * sq, 0, 0);
        addLocalEuler('rShin', 1.65 * sq, 0, 0);
        addLocalEuler('lFoot', -0.5 * sq, 0, 0);
        addLocalEuler('rFoot', -0.5 * sq, 0, 0);
        addLocalEuler('lToe', 0.25 * sq, 0, 0);
        addLocalEuler('rToe', 0.25 * sq, 0, 0);
        addLocalEuler('lUpperArm', -0.75 * sq - 0.1, 0, -0.34 * (1 - sq) - 0.12);
        addLocalEuler('rUpperArm', -0.75 * sq - 0.1, 0, 0.34 * (1 - sq) + 0.12);
        addLocalEuler('lForearm', -0.95 * sq - 0.15, 0, 0);
        addLocalEuler('rForearm', -0.95 * sq - 0.15, 0, 0);
      } else if (loop === 'quadruped-trot') {
        const trot = Math.sin(t * 5.4) * motionAmp;
        const bob = Math.abs(Math.cos(t * 5.4)) * 0.035 * motionAmp;
        bones[0]!.position.y = restWorldPositions[0]!.y + (ctx.plantExtensions ? 0 : 0.14) + bob;
        addLocalEuler('hips', 0.08 + trot * 0.04, trot * 0.05, 0);
        addLocalEuler('spine', -0.06 + breathWave * 0.015, -trot * 0.05, 0);
        addLocalEuler('chest', 0.05 - breathWave * 0.02, trot * 0.04, 0);
        addLocalEuler('lUpperArm', -0.18 + trot * 0.16, 0.05, -0.22);
        addLocalEuler('rUpperArm', -0.18 - trot * 0.16, -0.05, 0.22);
        addLocalEuler('lForearm', -0.42, 0, 0);
        addLocalEuler('rForearm', -0.42, 0, 0);
      } else if (loop === 'serpentine-slither') {
        const wave = Math.sin(t * 3.8) * motionAmp;
        bones[0]!.position.y = restWorldPositions[0]!.y - (ctx.poseLower ? 0 : 0.22) + Math.abs(wave) * 0.02;
        addLocalEuler('hips', 0.04, wave * 0.18, -wave * 0.06);
        addLocalEuler('spine', 0.04 + breathWave * 0.015, -wave * 0.12, wave * 0.06);
        addLocalEuler('chest', -0.04 - breathWave * 0.02, wave * 0.08, 0);
        addLocalEuler('head', -0.04, -wave * 0.06, 0);
        addLocalEuler('lUpperArm', 0.04 + wave * 0.08, 0.06, -0.38);
        addLocalEuler('rUpperArm', 0.04 - wave * 0.08, -0.06, 0.38);
      } else if (loop === 'serpentine-coil') {
        const sway = Math.sin(t * 1.1) * motionAmp;
        bones[0]!.position.y = restWorldPositions[0]!.y - (ctx.poseLower ? 0 : 0.26);
        addLocalEuler('hips', -0.04, sway * 0.06, 0);
        addLocalEuler('spine', 0.06 + breathWave * 0.016, sway * 0.04, 0);
        addLocalEuler('chest', -0.04 - breathWave * 0.02, 0, 0);
        addLocalEuler('lUpperArm', -0.22, 0.14, -0.42);
        addLocalEuler('rUpperArm', -0.22, -0.14, 0.42);
        addLocalEuler('lForearm', -0.58, -0.18, 0);
        addLocalEuler('rForearm', -0.58, 0.18, 0);
      } else if (loop === 'arachnid-skitter') {
        const sk = Math.sin(t * 6.5) * motionAmp;
        bones[0]!.position.y = restWorldPositions[0]!.y + (ctx.plantExtensions ? 0 : 0.08) + Math.abs(sk) * 0.018;
        addLocalEuler('hips', 0.1, sk * 0.04, -sk * 0.03);
        addLocalEuler('spine', -0.08 + breathWave * 0.014, -sk * 0.04, 0);
        addLocalEuler('chest', 0.06 - breathWave * 0.018, 0, 0);
        addLocalEuler('lUpperArm', -0.35 + sk * 0.12, 0.18, -0.34);
        addLocalEuler('rUpperArm', -0.35 - sk * 0.12, -0.18, 0.34);
        addLocalEuler('lForearm', -0.68, -0.14, 0);
        addLocalEuler('rForearm', -0.68, 0.14, 0);
      } else if (loop === 'avian-wing-flap') {
        const flap = Math.sin(t * 4.4) * motionAmp;
        bones[0]!.position.y = restWorldPositions[0]!.y + 0.08 + flap * 0.06;
        addLocalEuler('hips', -0.06 + flap * 0.05, 0, 0);
        addLocalEuler('spine', 0.08 + breathWave * 0.015, 0, 0);
        addLocalEuler('chest', -0.12 - flap * 0.08, 0, 0);
        addLocalEuler('lUpperArm', -0.12, 0.08, -0.55 - flap * 0.38);
        addLocalEuler('rUpperArm', -0.12, -0.08, 0.55 + flap * 0.38);
        addLocalEuler('lForearm', -0.24 - Math.max(0, flap) * 0.25, 0, 0);
        addLocalEuler('rForearm', -0.24 - Math.max(0, flap) * 0.25, 0, 0);
      } else if (loop === 'slime-bounce') {
        const bnc = Math.abs(Math.sin(t * 3.1)) * motionAmp;
        bones[0]!.position.y = restWorldPositions[0]!.y - 0.05 + bnc * 0.09;
        addLocalEuler('hips', (0.5 - bnc) * 0.08, 0, Math.sin(t * 1.55) * 0.05);
        addLocalEuler('spine', breathWave * 0.018, 0, -Math.sin(t * 1.55) * 0.04);
        addLocalEuler('lUpperArm', -0.12 - bnc * 0.18, 0, -0.44 - bnc * 0.12);
        addLocalEuler('rUpperArm', -0.12 - bnc * 0.18, 0, 0.44 + bnc * 0.12);
      } else if (loop === 'aquatic-swim') {
        const swim = Math.sin(t * 3.2) * motionAmp;
        bones[0]!.position.y = restWorldPositions[0]!.y + 0.06 + swim * 0.04;
        addLocalEuler('hips', 0.28 + swim * 0.1, 0, swim * 0.06);
        addLocalEuler('spine', -0.12 + breathWave * 0.015, 0, -swim * 0.05);
        addLocalEuler('chest', -0.16 - breathWave * 0.018, 0, 0);
        addLocalEuler('head', -0.22, 0, 0);
        addLocalEuler('lUpperArm', -0.42 + swim * 0.22, 0.12, -0.46);
        addLocalEuler('rUpperArm', -0.42 - swim * 0.22, -0.12, 0.46);
      } else if (loop === 'tentacle-sway' || loop === 'tentacle-wave' || loop === 'tentacle-fan') {
        const sway = Math.sin(t * 2.1) * motionAmp;
        bones[0]!.position.y = restWorldPositions[0]!.y - 0.04 + Math.cos(t * 2.1) * 0.03;
        addLocalEuler('hips', 0.03, sway * 0.08, sway * 0.05);
        addLocalEuler('spine', breathWave * 0.015, -sway * 0.06, -sway * 0.04);
        addLocalEuler('lUpperArm', -0.14 + sway * 0.1, 0.08, -0.42);
        addLocalEuler('rUpperArm', -0.14 - sway * 0.1, -0.08, 0.42);
      } else if (loop === 'multi-arm-gesture') {
        const gest = Math.sin(t * 2.4) * motionAmp;
        addLocalEuler('spine', 0.03 + breathWave * 0.015, gest * 0.06, 0);
        addLocalEuler('chest', -0.03 - breathWave * 0.02, -gest * 0.05, 0);
        addLocalEuler('lUpperArm', -0.45 + gest * 0.16, 0.22, -0.34);
        addLocalEuler('rUpperArm', -0.52 - gest * 0.16, -0.22, 0.34);
        addLocalEuler('lForearm', -0.78 + Math.cos(t * 2.4) * 0.18, -0.18, 0);
        addLocalEuler('rForearm', -0.82 - Math.cos(t * 2.4) * 0.18, 0.18, 0);
      }
    } else {
      for (let i = 0; i < bones.length; i++) bones[i]!.quaternion.copy(poseRotations[i]!);
      bones[0]!.position.copy(poseHip);
    }

    // Breathing + oral-to-head/neck coupling
    const oralPitch = oral?.headPitchOffset ?? (ctx.oralAction === 'lick' ? Math.sin(elapsedSeconds * 4.2) * 0.035 : 0);
    const oralYaw = oral?.headYawOffset ?? 0;
    const oralRoll = oral?.headRollOffset ?? 0;
    const chewNod = ctx.oralAction === 'chew' ? Math.sin(elapsedSeconds * 4.6) * 0.022 : 0;

    addLocalEuler('chest', -breathWave * 0.018 + sighWave * 0.03, 0, 0);
    // Keep the measured breathing signal and chest fit independent of the visual shoulder lift.
    const shoulderLift = breathWave * 0.024 * expressionGain;
    addLocalEuler('lShoulder', 0, 0, shoulderLift);
    addLocalEuler('rShoulder', 0, 0, -shoulderLift);
    addLocalEuler('neck', (oralPitch + chewNod) * 0.35, oralYaw * 0.35, oralRoll * 0.35);
    addLocalEuler('head', (oralPitch + chewNod) * 0.65, oralYaw * 0.65, oralRoll * 0.65);

    const d = Math.PI / 180;
    addLocalEuler('hips', (bp.hipsPitch ?? 0) * d + (ctx.pelvisPitchOffset ?? 0), (bp.hipsYaw ?? 0) * d, 0);
    bones[0]!.position.z += ctx.pelvisThrustZ ?? 0;
    addLocalEuler('spine', (bp.spinePitch ?? 0) * d, (bp.spineYaw ?? 0) * d, (bp.spineRoll ?? 0) * d);
    addLocalEuler('chest', (bp.chestPitch ?? 0) * d, (bp.chestYaw ?? 0) * d, 0);
    addLocalEuler('neck', (bp.neckPitch ?? 0) * d, (bp.neckYaw ?? 0) * d, 0);
    addLocalEuler('head', (bp.headPitch ?? 0) * d, (bp.headYaw ?? 0) * d, (bp.headRoll ?? 0) * d);
    addLocalEuler('lShoulder', 0, 0, (bp.lShoulderLift ?? 0) * d);
    addLocalEuler('rShoulder', 0, 0, -(bp.rShoulderLift ?? 0) * d);
    addLocalEuler('lUpperArm', (bp.lArmPitch ?? 0) * d, 0, (bp.lArmSpread ?? 0) * d);
    addLocalEuler('rUpperArm', (bp.rArmPitch ?? 0) * d, 0, -(bp.rArmSpread ?? 0) * d);
    addLocalEuler('lForearm', -(bp.lElbowBend ?? 0) * d, 0, 0);
    addLocalEuler('rForearm', -(bp.rElbowBend ?? 0) * d, 0, 0);
    // Apply before temporal blending. A supporting hand, manual wrist
    // pitch and a hand on a target keep their authored orientation.
    if (!ctx.lowPushup && !fitHandReach && loop !== 'all-fours') {
      if (state.leftHandPose === 'relaxed' && !ctx.leftHandIkTargetWorld && !bp.lWristPitch) leftRest?.();
      if (state.rightHandPose === 'relaxed' && !ctx.rightHandIkTargetWorld && !(ctx.propActive && ctx.propHandHeld) && !bp.rWristPitch) rightRest?.();
    }
    addLocalEuler('lHand', (bp.lWristPitch ?? 0) * d, 0, 0);
    addLocalEuler('rHand', (bp.rWristPitch ?? 0) * d, 0, 0);
    addLocalEuler('lThigh', -(bp.lHipPitch ?? 0) * d, 0, (bp.lHipSpread ?? 0) * d);
    addLocalEuler('rThigh', -(bp.rHipPitch ?? 0) * d, 0, -(bp.rHipSpread ?? 0) * d);
    addLocalEuler('lShin', (bp.lKneeBend ?? 0) * d, 0, 0);
    addLocalEuler('rShin', (bp.rKneeBend ?? 0) * d, 0, 0);
    addLocalEuler('lFoot', (bp.lAnklePitch ?? 0) * d, 0, 0);
    addLocalEuler('rFoot', (bp.rAnklePitch ?? 0) * d, 0, 0);
    addLocalEuler('lToe', (bp.lToeCurl ?? 0) * d, 0, 0);
    addLocalEuler('rToe', (bp.rToeCurl ?? 0) * d, 0, 0);

    const hasManualLeg = !!(
      bp.lHipPitch ||
      bp.rHipPitch ||
      bp.lHipSpread ||
      bp.rHipSpread ||
      bp.lKneeBend ||
      bp.rKneeBend ||
      bp.lAnklePitch ||
      bp.rAnklePitch
    );

    const alignLegSegmentHinge = (
      bone: THREE.Bone,
      parentActorQ: THREE.Quaternion,
      restDir: THREE.Vector3,
      segDirActor: THREE.Vector3,
      hingeAxisActor: THREE.Vector3,
    ): THREE.Quaternion => {
      // Swing restDir -> segDirActor, then remove axial twist so the bone's rest frontal X-axis (1,0,0)
      // aligns directly with hingeAxisActor (< 0.5 deg twist across all heights and rest femur cants).
      const dir = segDirActor.clone().normalize();
      const qSwing = new THREE.Quaternion().setFromUnitVectors(restDir, dir);
      const xAfter = new THREE.Vector3(1, 0, 0).applyQuaternion(qSwing);
      const curProj = xAfter.clone().addScaledVector(dir, -xAfter.dot(dir));
      const tgtProj = hingeAxisActor.clone().addScaledVector(dir, -hingeAxisActor.dot(dir));
      let targetActorQ = qSwing;
      if (curProj.lengthSq() > 1e-6 && tgtProj.lengthSq() > 1e-6) {
        curProj.normalize();
        tgtProj.normalize();
        const twistCos = clamp(curProj.dot(tgtProj), -1, 1);
        const twistSign = new THREE.Vector3().crossVectors(curProj, tgtProj).dot(dir) >= 0 ? 1 : -1;
        targetActorQ = new THREE.Quaternion().setFromAxisAngle(dir, twistSign * Math.acos(twistCos)).multiply(qSwing);
      }
      bone.quaternion.copy(parentActorQ.clone().invert().multiply(targetActorQ));
      return targetActorQ;
    };

    const computeLegHingeAxis = (side: 'l' | 'r', firstDir: THREE.Vector3, secondDir: THREE.Vector3, spreadRad: number): THREE.Vector3 => {
      const sgn = side === 'l' ? 1 : -1;
      const expected = new THREE.Vector3(Math.cos(spreadRad), 0, -sgn * Math.sin(spreadRad)).normalize();
      const bendSide = new THREE.Vector3().crossVectors(firstDir, secondDir);
      // Keep the hinge axis horizontal in the actor XZ plane to prevent axial thigh/shin twist.
      bendSide.y = 0;
      if (bendSide.lengthSq() > 1e-4) {
        bendSide.normalize();
        if (bendSide.dot(expected) < 0) bendSide.negate();
        const dot = clamp(bendSide.dot(expected), -1, 1);
        const angle = Math.acos(dot);
        if (angle > 0.05) {
          return expected
            .clone()
            .lerp(bendSide, 0.05 / angle)
            .normalize();
        }
        return bendSide;
      }
      return expected;
    };

    if (
      isLegIkEnabled() &&
      motion.bipedalLegs &&
      !hasManualLeg &&
      !isSupine(loop) &&
      !ctx.garmentBend &&
      !ctx.roomStride &&
      (!ctx.hasStaticPose || loop !== 'pose-static')
    ) {
      const hipsBone = bones[0]!;
      const hipsPos = hipsBone.position;
      const hipsQ = hipsBone.quaternion;
      const actorUp = new THREE.Vector3(0, 1, 0);
      const actorFwd = new THREE.Vector3(0, 0, 1);
      const digAdapter = getSpeciesPostureAdapter('digitigrade');

      const solveActorLeg = (
        side: 'l' | 'r',
        ankleOrToeTarget: THREE.Vector3,
        spreadRad: number,
        isDigitigrade: boolean,
        footPitchRad: number,
        levelSole = false,
      ) => {
        const sgn = side === 'l' ? 1 : -1;
        const thIdx = side === 'l' ? 13 : 16;
        const shIdx = thIdx + 1;
        const ftIdx = thIdx + 2;
        const toeIdx = boneByName.get(side + 'Toe');
        const thigh = bones[thIdx]!;
        const shin = bones[shIdx]!;
        const foot = bones[ftIdx]!;
        const toe = toeIdx !== undefined ? bones[toeIdx] : undefined;

        const hipPos = thigh.position.clone().applyQuaternion(hipsQ).add(hipsPos);
        const upperLen = Math.max(0.12, shin.position.length());
        const lowerLen = Math.max(0.12, foot.position.length());
        const metaLen = toe ? Math.max(0.06, toe.position.length()) : 0.1;
        const restThighDir = shin.position.clone().normalize();
        const restShinDir = foot.position.clone().normalize();
        const pole = legPole(side, spreadRad, 1.0);

        if (isDigitigrade) {
          const dp = digAdapter.digitigradeParams!;
          const res = solveLegIK3Bone({
            side,
            hipPos,
            toeTarget: ankleOrToeTarget,
            femurLen: upperLen,
            tibiaLen: lowerLen,
            metatarsalLen: metaLen,
            poleDir: pole,
            actorForward: actorFwd,
            actorUp,
            hockRatio: dp.hockRatio,
            springBias: dp.springBias,
          });
          const hingeAxis = computeLegHingeAxis(side, res.femurDir, res.tibiaDir, spreadRad);
          const thighQ = alignLegSegmentHinge(thigh, hipsQ, restThighDir, res.femurDir, hingeAxis);
          const shinQ = alignLegSegmentHinge(shin, thighQ, restShinDir, res.tibiaDir, hingeAxis);
          if (toe) {
            const restFootDir = toe.position.clone().normalize();
            const footQ = alignLegSegmentHinge(foot, shinQ, restFootDir, res.metatarsalDir, hingeAxis);
            const toeCounterQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), res.toeCounterPitchRad);
            toe.quaternion.copy(footQ.clone().invert().multiply(toeCounterQ));
          } else {
            foot.rotation.set(res.hockAngleRad * 0.4, 0, 0);
          }
          thigh.position.copy(restWorldPositions[thIdx]!.clone().sub(restWorldPositions[0]!));
          return;
        }

        const res = solveLegIK2Bone({
          side,
          hipPos,
          ankleTarget: ankleOrToeTarget,
          upperLen,
          lowerLen,
          poleDir: pole,
          actorForward: actorFwd,
          actorUp,
        });
        const hingeAxis = computeLegHingeAxis(side, res.thighDir, res.shinDir, spreadRad);
        const thighQ = alignLegSegmentHinge(thigh, hipsQ, restThighDir, res.thighDir, hingeAxis);
        alignLegSegmentHinge(shin, thighQ, restShinDir, res.shinDir, hingeAxis);
        if (levelSole) {
          // World-level sole pitch compensation clamped to anatomical ankle ROM using the actual shin bone frame.
          const shinActualQ = hipsQ.clone().multiply(thigh.quaternion).multiply(shin.quaternion);
          const levelFootQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), sgn * spreadRad);
          const localFootQ = shinActualQ.invert().multiply(levelFootQ);
          tmpEuler.setFromQuaternion(localFootQ, 'XYZ');
          tmpEuler.x = clamp(tmpEuler.x, DEFAULT_PLANTIGRADE_LIMITS.anklePitchMinRad, DEFAULT_PLANTIGRADE_LIMITS.anklePitchMaxRad);
          clampBoneRotation(`${side}Foot`, tmpEuler);
          foot.quaternion.setFromEuler(tmpEuler);
        } else {
          foot.quaternion.identity();
          foot.rotation.set(footPitchRad, 0, 0);
        }
        if (toe) toe.quaternion.identity();
      };

      if (loop === 'kneeling' || loop === 'kneeling-spread') {
        const isSpread = loop === 'kneeling-spread';
        const spread = isSpread ? 0.42 : 0.1;
        for (const side of ['l', 'r'] as const) {
          const sgn = side === 'l' ? 1 : -1;
          const thIdx = side === 'l' ? 13 : 16;
          const lowerLen = Math.max(0.12, bones[thIdx + 2]!.position.length());
          const hipPos = bones[thIdx]!.position.clone().applyQuaternion(hipsQ).add(hipsPos);
          const restAnkleY = Math.max(0.08, restWorldPositions[thIdx + 2]!.y + 0.02);
          const target = new THREE.Vector3(hipPos.x + sgn * (isSpread ? 0.18 : 0.025), restAnkleY, hipPos.z - lowerLen * (isSpread ? 0.86 : 0.92));
          solveActorLeg(side, target, spread, !!ctx.digitigrade, isSpread ? 0.42 : 0.45);
        }
      } else if (loop === 'all-fours' || onKnees) {
        for (const side of ['l', 'r'] as const) {
          const sgn = side === 'l' ? 1 : -1;
          const thIdx = side === 'l' ? 13 : 16;
          const lowerLen = Math.max(0.12, bones[thIdx + 2]!.position.length());
          const hipPos = bones[thIdx]!.position.clone().applyQuaternion(hipsQ).add(hipsPos);
          const restAnkleY = Math.max(0.08, restWorldPositions[thIdx + 2]!.y + 0.015);
          const target = new THREE.Vector3(hipPos.x + sgn * 0.045, restAnkleY, hipPos.z - lowerLen * 0.94);
          solveActorLeg(side, target, 0.14, !!ctx.digitigrade, 0.84);
        }
      } else if (loop === 'seated' && (state.seatLegs ?? 'relaxed') === 'relaxed') {
        for (const side of ['l', 'r'] as const) {
          const thIdx = side === 'l' ? 13 : 16;
          const thigh = bones[thIdx]!;
          const shin = bones[thIdx + 1]!;
          const foot = bones[thIdx + 2]!;
          const hipPos = thigh.position.clone().applyQuaternion(hipsQ).add(hipsPos);
          const curThighQ = hipsQ.clone().multiply(thigh.quaternion);
          const curKneePos = shin.position.clone().applyQuaternion(curThighQ).add(hipPos);
          const curShinQ = curThighQ.clone().multiply(shin.quaternion);
          const curAnklePos = foot.position.clone().applyQuaternion(curShinQ).add(curKneePos);
          solveActorLeg(side, curAnklePos, 0.12, !!ctx.digitigrade, 0, true);
        }
      } else if (loop === 'exercise') {
        const sq = gestureProgress(0.5 - 0.5 * Math.cos(t * 2.5), opts.motionStyle);
        if (sq > 0.15) {
          for (const side of ['l', 'r'] as const) {
            const sgn = side === 'l' ? 1 : -1;
            const thIdx = side === 'l' ? 13 : 16;
            const hipPos = bones[thIdx]!.position.clone().applyQuaternion(hipsQ).add(hipsPos);
            const target = new THREE.Vector3(
              restWorldPositions[thIdx + 2]!.x + sgn * 0.05 * sq,
              restWorldPositions[thIdx + 2]!.y,
              restWorldPositions[thIdx + 2]!.z + 0.03 * sq,
            );
            const exSpread = 0.14 + 0.24 * sq;
            const res = solveLegIK2Bone({
              side,
              hipPos,
              ankleTarget: target,
              upperLen: Math.max(0.12, bones[thIdx + 1]!.position.length()),
              lowerLen: Math.max(0.12, bones[thIdx + 2]!.position.length()),
              poleDir: legPole(side, exSpread, 1.0),
              actorForward: actorFwd,
              actorUp,
            });
            const hingeAxis = computeLegHingeAxis(side, res.thighDir, res.shinDir, exSpread);
            const thighQ = alignLegSegmentHinge(bones[thIdx]!, hipsQ, bones[thIdx + 1]!.position.clone().normalize(), res.thighDir, hingeAxis);
            alignLegSegmentHinge(bones[thIdx + 1]!, thighQ, bones[thIdx + 2]!.position.clone().normalize(), res.shinDir, hingeAxis);
            bones[thIdx + 2]!.quaternion.identity();
            bones[thIdx + 2]!.rotation.set(res.anklePitchRad, 0, 0);
          }
        }
      } else if (ctx.digitigrade) {
        // Compute each leg's current posed toe position (preserves gait swing in walk/run/jog)
        // and re-solve with 3-bone digitigrade IK so hocks stay raised posteriorly.
        for (const side of ['l', 'r'] as const) {
          const thIdx = side === 'l' ? 13 : 16;
          const shIdx = thIdx + 1;
          const ftIdx = thIdx + 2;
          const toeIdx = boneByName.get(side + 'Toe');
          const thigh = bones[thIdx]!;
          const shin = bones[shIdx]!;
          const foot = bones[ftIdx]!;
          const toe = toeIdx !== undefined ? bones[toeIdx] : undefined;
          const hipPos = thigh.position.clone().applyQuaternion(hipsQ).add(hipsPos);
          const curThighQ = hipsQ.clone().multiply(thigh.quaternion);
          const curKneePos = shin.position.clone().applyQuaternion(curThighQ).add(hipPos);
          const curShinQ = curThighQ.clone().multiply(shin.quaternion);
          const curAnklePos = foot.position.clone().applyQuaternion(curShinQ).add(curKneePos);
          const curFootQ = curShinQ.clone().multiply(foot.quaternion);
          const toeTarget = toe ? toe.position.clone().applyQuaternion(curFootQ).add(curAnklePos) : curAnklePos.clone();
          // Bring toe pad toward a natural standing/stride distance underneath the hip
          const upperLen = Math.max(0.12, shin.position.length());
          const lowerLen = Math.max(0.12, foot.position.length());
          const metaLen = toe ? Math.max(0.06, toe.position.length()) : 0.1;
          const maxReach = (upperLen + lowerLen + metaLen) * 0.9;
          const standToeY = Math.max(restWorldPositions[toeIdx ?? ftIdx]!.y, hipPos.y - maxReach);
          if (loop === 'idle' || loop === 'talking' || loop === 'standing-wide' || loop === 'flirting') {
            toeTarget.set(hipPos.x + (side === 'l' ? 0.015 : -0.015), standToeY, hipPos.z + 0.03);
          } else {
            toeTarget.y = Math.max(standToeY, toeTarget.y);
          }
          solveActorLeg(side, toeTarget, digAdapter.kneePoleSpreadRad, true, 0);
        }
      }
    } else if (
      ctx.digitigrade &&
      !isLying &&
      loop !== 'seated' &&
      loop !== 'kneeling' &&
      loop !== 'kneeling-spread' &&
      loop !== 'lying-reclined' &&
      loop !== 'all-fours'
    ) {
      addLocalEuler('lThigh', -0.22, 0, 0.03);
      addLocalEuler('rThigh', -0.22, 0, -0.03);
      addLocalEuler('lShin', 0.48, 0, 0);
      addLocalEuler('rShin', 0.48, 0, 0);
      addLocalEuler('lFoot', 0.34, 0, 0);
      addLocalEuler('rFoot', 0.34, 0, 0);
      addLocalEuler('lToe', -0.54, 0, 0);
      addLocalEuler('rToe', -0.54, 0, 0);
    }

    // Reach with the whole body. Opposing hip, knee and ankle flexion
    // keeps the soles level. The common grounding pass sets pelvis height.
    if (ctx.garmentBend) {
      const pitch = 1.16 * ctx.garmentBend;
      addLocalEuler('hips', pitch, 0, 0);
      addLocalEuler('spine', 0.13 * pitch, 0, 0);
      addLocalEuler('neck', -0.34 * pitch, 0, 0);
      for (const side of ['l', 'r']) {
        addLocalEuler(side + 'Thigh', -2 * pitch, 0, (side === 'l' ? 1 : -1) * 0.13 * pitch);
        addLocalEuler(side + 'Shin', 2 * pitch, 0, 0);
        addLocalEuler(side + 'Foot', -pitch, 0, 0);
      }
      bones[0]!.position.y -= restWorldPositions[0]!.y * (1 - Math.cos(pitch));
    }
    // Rest on the equine sternum. Keep the barrel level and give
    // the human spine and neck their own sleeping posture.
    if (quadrupedRest) {
      bones[0]!.quaternion.identity();
      if (isSupine(loop)) {
        const sleeping = loop === 'sleeping';
        addLocalEuler('spine', sleeping ? 0.38 : 0.23, 0, 0);
        addLocalEuler('chest', sleeping ? 0.31 : 0.17, 0, 0);
        addLocalEuler('neck', sleeping ? 0.35 : 0, 0, 0);
        for (const side of ['l', 'r'] as const) {
          addLocalEuler(side + 'UpperArm', -0.45, 0, side === 'l' ? -0.6 : 0.6);
          addLocalEuler(side + 'Forearm', -0.13, 0, 0);
        }
      }
    }
    const syncSkeletonWorld = () => {
      ctx.root.updateWorldMatrix(false, false);
      bones[0]!.updateMatrixWorld(true);
    };
    // Floor grounding clamp so feet/toes stay grounded in dynamic upright/squatting loops
    syncSkeletonWorld();
    // Native lower-body gestures use their own posed support after the
    // body blend. A hidden toe must not bias the next filtered hip target.
    const loadedExtension = ctx.poseLower && extensionStance(lower);
    if (!loadedExtension && !isLying && !ownStride && (!ctx.hasStaticPose || loop !== 'pose-static')) {
      const checkNames = ['lFoot', 'rFoot', 'lToe', 'rToe'];
      let lowY = Infinity;
      const wp = new THREE.Vector3();
      for (const n of checkNames) {
        const idx = boneByName.get(n);
        if (idx !== undefined) {
          bones[idx]!.getWorldPosition(wp);
          if (wp.y < lowY) lowY = wp.y;
        }
      }
      const floor = minRestFootY + (localFloor || ctx.groundShoes?.visible ? ctx.root.matrixWorld.elements[13]! : 0);
      const exactGround =
        !!activeClip?.grounded && motion.bipedalLegs && !ctx.roomStride && !ctx.groundShoes?.visible && !opts.furnitureFit?.anchor && !supportLift;
      if (exactGround && Number.isFinite(lowY)) {
        const deltaY = floor - lowY;
        if (Math.abs(deltaY) > 0.0005 && Math.abs(deltaY) < 0.22) {
          bones[0]!.position.y += deltaY;
          syncSkeletonWorld();
        }
      } else if (!ctx.roomStride && lowY < floor - 0.008) {
        bones[0]!.position.y += floor - lowY;
        syncSkeletonWorld();
      }
    }

    const solveArmSide = (side: 'l' | 'r', targetWorld: THREE.Vector3, alignPropAxis?: THREE.Vector3, lapFrame?: THREE.Quaternion): boolean => {
      const weight = (side === 'l' ? ctx.leftHandIkWeight : ctx.rightHandIkWeight) ?? 1;
      const shIdx = boneByName.get(`${side}UpperArm`);
      const elIdx = boneByName.get(`${side}Forearm`);
      const hdIdx = boneByName.get(`${side}Hand`);
      const midIdx = boneByName.get(`${side}Middle1`);
      if (shIdx === undefined || elIdx === undefined || hdIdx === undefined) return false;
      const shWorld = bones[shIdx]!.getWorldPosition(new THREE.Vector3());
      const elWorld = bones[elIdx]!.getWorldPosition(new THREE.Vector3());
      const hdWorld = bones[hdIdx]!.getWorldPosition(new THREE.Vector3());
      const upperLen = Math.max(0.15, elWorld.distanceTo(shWorld));
      const lowerLen = Math.max(0.14, hdWorld.distanceTo(elWorld));
      const isExplicitHandTarget = targetWorld === (side === 'l' ? ctx.leftHandIkTargetWorld : ctx.rightHandIkTargetWorld);
      const customPoleRaw =
        isExplicitHandTarget && !lapFrame && !ctx.roomStride && !ctx.groundShoes && !ctx.propActive && !(ctx.lowPushup && loop === 'pose-static')
          ? side === 'l'
            ? ctx.leftHandIkPoleWorld
            : ctx.rightHandIkPoleWorld
          : null;
      const customPoleWorld = customPoleRaw && customPoleRaw.lengthSq() > 1e-6 ? customPoleRaw : null;
      const isPairWrapReach =
        !customPoleWorld &&
        isExplicitHandTarget &&
        (side === 'l' ? ctx.leftHandIkWrapPole === true : ctx.rightHandIkWrapPole === true) &&
        !lapFrame &&
        !ctx.roomStride &&
        !ctx.groundShoes &&
        !ctx.propActive &&
        !opts.furnitureFit?.anchor &&
        !(ctx.lowPushup && loop === 'pose-static');
      let poleDir: THREE.Vector3;
      let shLocal: THREE.Vector3 | null = null;
      let tgtLocal: THREE.Vector3 | null = null;
      if (customPoleWorld) {
        poleDir = customPoleWorld.clone().normalize();
      } else if (isPairWrapReach) {
        shLocal = ctx.root.worldToLocal(shWorld.clone());
        tgtLocal = ctx.root.worldToLocal(targetWorld.clone());
        poleDir = wrapArmPole(side, shLocal, tgtLocal);
        poleDir.transformDirection(ctx.root.matrixWorld);
      } else {
        poleDir = ctx.lowPushup && loop === 'pose-static' ? new THREE.Vector3(side === 'l' ? 0.54 : -0.54, 0, -1).normalize() : armPole(side);
        // Wrist targets arrive in world space. Elbow bend is anatomical,
        // so rotate its pole with the actor even for a stationary reach.
        if (lapFrame) poleDir.applyQuaternion(lapFrame);
        else if (
          isExplicitHandTarget ||
          loop === 'grimoire' ||
          loop === 'mimic-surprise' ||
          fitHandReach ||
          (loop === 'all-fours' && supportLift > 0) ||
          (ctx.lowPushup && loop === 'pose-static') ||
          ctx.roomStride ||
          ctx.groundShoes ||
          ctx.garmentBend
        )
          poleDir.transformDirection(ctx.root.matrixWorld);
      }
      solveTwoBoneArmIK(shWorld, targetWorld, upperLen, lowerLen, poleDir, tmpElbow);
      // Flare deep wrap-around elbows cleanly outside the torso envelope while preserving exact upper-arm length.
      if (isPairWrapReach && shLocal && tgtLocal && tgtLocal.z > 0.22) {
        const sgn = side === 'l' ? 1 : -1;
        const elbowLocal = ctx.root.worldToLocal(tmpElbow.clone());
        const minOutX = 0.24;
        if (sgn * elbowLocal.x < minOutX) {
          const upperLocalLen = Math.hypot(elbowLocal.x - shLocal.x, elbowLocal.y - shLocal.y, elbowLocal.z - shLocal.z);
          const dx = sgn * minOutX - shLocal.x;
          const dy = elbowLocal.y - shLocal.y;
          const dz = elbowLocal.z - shLocal.z;
          const curLen = Math.hypot(dx, dy, dz);
          if (curLen > 1e-4 && upperLocalLen > 1e-4) {
            const lenScale = upperLocalLen / curLen;
            elbowLocal.set(shLocal.x + dx * lenScale, shLocal.y + dy * lenScale, shLocal.z + dz * lenScale);
            ctx.root.localToWorld(tmpElbow.copy(elbowLocal));
          }
        }
      }
      // The elbow pivot can move relative to its parent (a linked
      // forearm, for example). Aim the current segment, preserving length.
      const elbowAxis = bones[elIdx]!.position;
      const upperAxis = elbowAxis.lengthSq() > 1e-10 ? elbowAxis.clone().normalize() : (ctx.restWorldDirs[shIdx] ?? null);
      aimBoneWorld(shIdx, upperAxis, tmpElbow.clone().sub(shWorld), weight);
      bones[elIdx]!.getWorldPosition(elWorld);
      aimBoneWorld(elIdx, ctx.restWorldDirs[elIdx] ?? null, targetWorld.clone().sub(elWorld), weight);
      if (alignPropAxis && midIdx !== undefined) {
        // Gently align wrist forward toward prop/mouth approach axis for clean grip wrap
        const wristTarget = new THREE.Vector3().crossVectors(alignPropAxis, new THREE.Vector3(0, 1, 0));
        if (wristTarget.lengthSq() > 0.001) {
          aimBoneWorld(
            hdIdx,
            ctx.restWorldDirs[hdIdx] ?? null,
            wristTarget
              .normalize()
              .multiplyScalar(side === 'r' ? 1 : -1)
              .add(new THREE.Vector3(0, -0.35, 0.4))
              .normalize(),
            0.55,
          );
        }
      }
      return true;
    };

    const rightTarget = ctx.rightHandIkTargetWorld ?? (ctx.propActive && ctx.propHandHeld ? ctx.propHandTargetWorld : undefined);
    const surface = opts.furnitureFit?.anchor;
    const worktop =
      surface?.bodyLoop === loop &&
      surface.surfaceHeightM !== undefined &&
      surface.handTarget &&
      rightTarget?.equals(surface.handTarget) &&
      !state.pairPalm &&
      !ctx.roomStride &&
      !ctx.propActive &&
      palms.r
        ? surface.surfaceHeightM
        : undefined;
    // Solve the furniture arm only after the filtered trunk reaches its support.
    const armIkActiveR = worktop !== undefined || (rightTarget ? solveArmSide('r', rightTarget, ctx.propAxisWorld) : false);
    const armIkActiveL = ctx.leftHandIkTargetWorld ? solveArmSide('l', ctx.leftHandIkTargetWorld) : false;

    const leftPose: HandPoseId = ctx.leftHandIkPose ?? state.leftHandPose ?? 'relaxed';
    const rightPose: HandPoseId =
      ctx.rightHandIkPose ??
      (armIkActiveR && (!state.rightHandPose || state.rightHandPose === 'relaxed') ? 'cylinder-grip' : (state.rightHandPose ?? 'relaxed'));

    // Sample the authored pose before temporal filtering. Lock the top for
    // this stance so it cannot chase the shoulders during a breath or a step.
    const braced = loop === 'all-fours' && supportLift >= 0.15 && supportLift <= 0.55 && !ctx.roomStride;
    if (!braced) fittedTop = undefined;
    if (braced && fittedTop === undefined) {
      fittedTop = bench.top;
      for (const side of ['l', 'r'] as const) {
        const shoulder = bones[boneByName.get(side + 'UpperArm') ?? -1];
        const elbow = bones[boneByName.get(side + 'Forearm') ?? -1];
        const wrist = bones[boneByName.get(side + 'Hand') ?? -1];
        if (!shoulder || !elbow || !wrist) continue;
        const origin = ctx.root.worldToLocal(shoulder.getWorldPosition(new THREE.Vector3()));
        fittedTop = Math.max(fittedTop, handRestHeight(origin, elbow.position.length() + wrist.position.length(), side === 'l' ? 1 : -1));
      }
    }
    const braceFit = fittedTop === undefined ? undefined : { top: fittedTop, step: 0 };
    // Give free movement a soft lead-in while keeping authored inspection poses responsive.
    const inspectionPose = loop === 'all-fours' || loop === 'standing-wide' || loop === 'lying-reclined' || loop === 'kneeling-spread';
    const prevLoop = prevBodyLoop;
    const isLocomotion = (id: BodyAnimationId) => id === 'idle' || id === 'walk' || id === 'jog' || id === 'run';
    const locomotionSwitch = isLocomotion(prevLoop) && isLocomotion(loop);
    const loopChanged = loop !== prevBodyLoop;
    loopTransitionRemain = loopChanged ? 0.22 : Math.max(0, loopTransitionRemain - dt);
    if (loop !== prevBodyLoop || opts.furnitureFit?.startingSeat) {
      restTransfer = isSupine(prevBodyLoop) || isSupine(loop);
      // Changing to a gait after a deep supported seat otherwise moves
      // the hips by a fixed fraction of the leg length on the first tick.
      const seated = (id: BodyAnimationId) => id === 'seated' || (id === 'pose-static' && seatedPose);
      const seatTransfer = opts.furnitureFit?.changingSeat || (ctx.soleHeight && (seated(prevBodyLoop) || seated(loop)));
      // Preserve immediate control when switching to a directed
      // inspection pose. It has its own response rate below.
      const directed = inspectionPose && !isSupine(loop);
      const upright = (id: BodyAnimationId) => id === 'idle' || id === 'talking' || id === 'seated' || id === 'walk';
      floorTransfer =
        ((onKnees || loop === 'kneeling' || loop === 'kneeling-spread') && upright(prevBodyLoop)) ||
        ((floorWeight > 0 || kneelWeight > 0) && upright(loop));
      quadrupedTransfer = quadruped && (folded > 0 || fold > 0);
      transferProgress = quadrupedTransfer || floorTransfer || (!directed && (restTransfer || seatTransfer)) ? 0 : 1;
    }
    if (!initialized || dt <= 0 || (!ctx.restFootHeight && !quadrupedTransfer)) transferProgress = 1;
    const transferring = transferProgress < 1;
    const deskHeight = opts.furnitureFit?.deskHeight;
    const chairChange = opts.furnitureFit?.changingSeat;
    const rising = opts.furnitureFit?.rising;
    if (chairChange && initialized && dt > 0 && ctx.restFootHeight && !ctx.roomStride && !ctx.groundShoes?.visible)
      opts.furnitureFit!.prepare(loop, ctx.soleHeight ?? ctx.restFootHeight);
    // Use the same time constant for the first part of an unassisted
    // return at low and high frame rates, including raised arms.
    if (loop !== prevBodyLoop) {
      if (prevBodyLoop !== 'grimoire' && prevBodyLoop !== 'mimic-surprise') bookReach = initialized && dt > 0 ? 0 : 1;
      const freeReturn = loop === 'idle' && !['walk', 'jog', 'run', 'talking'].includes(prevBodyLoop);
      freeTransition = initialized && dt > 0 && (freeReturn || loop === 'pose-static' || (!ctx.restFootHeight && isSupine(loop))) ? 0 : 1;
      // An airborne authored pose must descend before idle can plant the soles.
      poseLanding = freeReturn && (prevBodyLoop === 'pose-static' || prevBodyLoop === 'avian-wing-flap') && dt > 0 ? 0 : 1;
    }
    poseLanding = Math.min(1, poseLanding + dt / 0.45);
    freeTransition = Math.min(1, freeTransition + dt / 0.46);
    prevBodyLoop = loop;
    const filterRate = loopTransitionRemain > 0 ? 7.5 : 14;
    let blendAlpha = !initialized || dt <= 0 ? 1 : inspectionPose ? clamp(dt * 12, 0.15, 1) : clamp(1 - Math.exp(-dt * filterRate), 0.12, 1);
    if (transferring) {
      // Interpolate the remaining angle so the whole movement follows
      // the same ease-in and ease-out at different update rates.
      const before = THREE.MathUtils.smoothstep(transferProgress, 0, 1);
      transferProgress = Math.min(
        1,
        transferProgress +
          dt / (chairChange || rising ? opts.furnitureFit!.period : quadrupedTransfer ? 1.12 : floorTransfer ? 1.14 : restTransfer ? 0.72 : 0.42),
      );
      const after = THREE.MathUtils.smoothstep(transferProgress, 0, 1);
      const ease = before < 1 ? (after - before) / (1 - before) : 1;
      blendAlpha = chairChange || quadrupedTransfer || restTransfer || floorTransfer ? ease : Math.min(ease, 1 - Math.exp(-dt * 14));
    }
    if (freeTransition < 1 && !transferring && dt > 0 && !anchor && !ctx.roomStride && !supportLift) {
      const rate = THREE.MathUtils.lerp(2.6, 14, THREE.MathUtils.smoothstep(freeTransition, 0, 1));
      blendAlpha = 1 - Math.exp(-dt * rate);
    }
    const swimStep = ctx.lowerBody === 'aquatic-fin' ? swimTransfer(lower, dt) : undefined;
    const stanceStep = ctx.poseLower && !ctx.roomStride && !supportLift ? stanceTransfer(lower, dt) : undefined;
    const finStep = swimStep ?? stanceStep;
    const canCrossFade =
      initialized &&
      dt > 0 &&
      !inspectionPose &&
      !transferring &&
      swimStep === undefined &&
      stanceStep === undefined &&
      !ctx.roomStride &&
      !chairChange &&
      !rising &&
      !ctx.groundShoes?.visible;
    if (loopChanged) {
      if (canCrossFade && !locomotionSwitch) {
        crossFader.begin(smoothBoneQuats, smoothHipPos, activeClip?.crossFadeSec ?? 0.3);
      } else {
        crossFader.cancel();
      }
    } else if (!canCrossFade) {
      crossFader.cancel();
    }
    // A stride is smooth already, and so is a blow. Filtered again, the feet would lag behind the ground they stand on.
    const striding = (ownStride || (ctx.quickPose && loop === 'pose-static')) && dt > 0 && !transferring ? 1 - loopTransitionRemain / 0.22 : 0;
    if (striding > 0) blendAlpha = Math.max(blendAlpha, striding ** 2);
    if (swimStep !== undefined) blendAlpha = swimStep;
    else if (stanceStep !== undefined) blendAlpha = Math.min(stanceStep, blendAlpha);
    const faded = canCrossFade && crossFader.step(dt, bones, bones[0]!.position, smoothBoneQuats, smoothHipPos);
    if (!faded) {
      if (!initialized || (dt <= 0 && finStep === undefined)) {
        smoothHipPos.copy(bones[0]!.position);
      } else {
        smoothHipPos.lerp(
          bones[0]!.position,
          transferring || finStep !== undefined || (freeTransition < 1 && !ctx.restFootHeight)
            ? blendAlpha
            : Math.max(striding ** 2, clamp(1 - Math.exp(-dt * (loopTransitionRemain > 0 ? 8 : 12)), 0.12, 1)),
        );
        bones[0]!.position.copy(smoothHipPos);
      }
      initialized = true;
      for (let i = 0; i < bones.length; i++) {
        smoothBoneQuats[i]!.slerp(bones[i]!.quaternion, blendAlpha);
        bones[i]!.quaternion.copy(smoothBoneQuats[i]!);
      }
    } else {
      initialized = true;
    }
    if (
      !!activeClip?.grounded &&
      motion.bipedalLegs &&
      !ownStride &&
      !loadedExtension &&
      !isLying &&
      !ctx.roomStride &&
      !ctx.groundShoes?.visible &&
      !opts.furnitureFit?.anchor &&
      !supportLift &&
      (!ctx.hasStaticPose || loop !== 'pose-static')
    ) {
      syncSkeletonWorld();
      const checkNames = ['lFoot', 'rFoot', 'lToe', 'rToe'];
      let lowY = Infinity;
      const wp = new THREE.Vector3();
      for (const n of checkNames) {
        const idx = boneByName.get(n);
        if (idx !== undefined) {
          bones[idx]!.getWorldPosition(wp);
          if (wp.y < lowY) lowY = wp.y;
        }
      }
      const floor = minRestFootY + (localFloor || ctx.groundShoes?.visible ? ctx.root.matrixWorld.elements[13]! : 0);
      if (Number.isFinite(lowY)) {
        const deltaY = floor - lowY;
        if (Math.abs(deltaY) > 0.0005 && Math.abs(deltaY) < 0.22) {
          bones[0]!.position.y += deltaY;
          smoothHipPos.y += deltaY;
          syncSkeletonWorld();
        }
      }
    }
    // Sit up and bend the knees before extending to stand.
    if (rising && transferring) {
      const bend = Math.sin(Math.PI * THREE.MathUtils.smoothstep(transferProgress, 0, 1));
      addLocalEuler('spine', 0.32 * bend, 0, 0);
      addLocalEuler('chest', 0.21 * bend, 0, 0);
      addLocalEuler('neck', 0.13 * bend, 0, 0);
      for (const side of ['l', 'r']) {
        addLocalEuler(side + 'Thigh', -0.49 * bend, 0, 0);
        addLocalEuler(side + 'Shin', 0.93 * bend, 0, 0);
        addLocalEuler(side + 'Foot', -0.44 * bend, 0, 0);
      }
    }
    // Act only on the filtered pose. Leave a supporting or targeted hand in
    // control and transfer ownership continuously during a gesture.
    floorWeight += ((onKnees ? 1 : 0) - floorWeight) * blendAlpha;
    if (floorWeight < 1e-4) floorWeight = 0;
    if (floorWeight > 0.9999) floorWeight = 1;
    const floorActive =
      floorWeight > 0 && !braced && !ctx.roomStride && !ctx.groundShoes?.visible && !!ctx.restFootHeight && (onKnees || floorTransfer);
    if (floorActive && floorTransfer && transferring) {
      // Flex the knees before pointing the toes so the hips don't rise
      // onto tiptoe during the first half of the descent.
      const bend = Math.sin(Math.PI * floorWeight);
      for (const shin of [14, 17]) {
        bones[shin]!.rotateX(0.28 * bend);
        bones[shin + 1]!.rotateX(-0.6 * bend);
      }
    }
    const handLoad = floorActive ? THREE.MathUtils.smoothstep(floorWeight, 0.38, 0.72) : 0;
    restHands += ((quadrupedRest && (isSupine(loop) || loop === 'seated' || loop === 'lounging') ? 1 : 0) - restHands) * blendAlpha;
    const resting = !handLoad && !braced && !ctx.roomStride && !supportLift && !ctx.lowPushup ? THREE.MathUtils.smoothstep(restHands, 0.25, 0.98) : 0;
    const free = !handLoad && !ctx.lowPushup && !fitHandReach && loop !== 'all-fours';
    const authoredL = bp.lWristPitch || bp.lArmPitch || bp.lArmSpread || bp.lElbowBend || bp.lShoulderLift;
    const authoredR = bp.rWristPitch || bp.rArmPitch || bp.rArmSpread || bp.rElbowBend || bp.rShoulderLift || (ctx.propActive && ctx.propHandHeld);
    // Only the unoccupied, relaxed hand rests beside the desk target.
    // A left-hand target, authored gesture or finger adjustment owns it immediately.
    const leftDesk =
      loop === 'seated' &&
      worktop !== undefined &&
      palms.l &&
      !ctx.leftHandIkTargetWorld &&
      !authoredL &&
      leftPose === 'relaxed' &&
      !state.leftFingerCurl &&
      !state.leftFingerSpread &&
      !fitHandReach;
    leftDeskWeight = leftDesk ? leftDeskWeight + (1 - leftDeskWeight) * blendAlpha : 0;
    if (leftDeskWeight > 0.9999) leftDeskWeight = 1;
    const approach = opts.furnitureFit?.approach(dt) ?? 1;
    const leftApproach = Math.min(approach, leftDeskWeight);
    const freedom = opts.furnitureFit?.freedom(dt) ?? 1;
    const freeL = armIkActiveL ? 1 - clamp(ctx.leftHandIkWeight ?? 1, 0, 1) : Math.min(1 - leftApproach, freedom);
    const freeR = worktop !== undefined ? Math.min(1 - approach, freedom) : armIkActiveR ? 1 - clamp(ctx.rightHandIkWeight ?? 1, 0, 1) : freedom;
    if (free) opts.clearance?.apply(freeL * (1 - resting), freeR * (1 - resting));
    const releasing = deskHeight !== undefined && !ctx.propActive && !state.pairPalm && worktop === undefined ? deskWeight : 0;
    const lap =
      loop === 'seated' &&
      ((riding && !pushing) || (surface?.bodyLoop === 'seated' && !surface.handTarget)) &&
      !state.pairPalm &&
      !ctx.propActive &&
      !ctx.roomStride &&
      !fitHandReach &&
      !quadruped;
    const lapL = lap && !armIkActiveL && !authoredL && leftPose === 'relaxed' && !state.leftFingerCurl && !state.leftFingerSpread;
    const lapR = lap && !armIkActiveR && !authoredR && rightPose === 'relaxed' && !state.rightFingerCurl && !state.rightFingerSpread;
    const toLap = chairChange ? blendAlpha : 1;
    lapWeight.l = lapL ? lapWeight.l + (1 - lapWeight.l) * toLap : 0;
    lapWeight.r = lapR ? lapWeight.r + (1 - lapWeight.r) * toLap : 0;
    if (lapL || leftDesk || (pushing && !armIkActiveL && !authoredL && !state.leftFingerCurl && !state.leftFingerSpread && leftPose === 'relaxed'))
      hands.l?.(resolveHandFingerSpec('open', 0, 0), false, blendAlpha, undefined, 1, true);
    else
      applyFingerChain(
        'l',
        leftPose,
        state.leftFingerCurl ?? 0,
        state.leftFingerSpread ?? 0,
        ctx.propDiameterMm,
        blendAlpha,
        ctx.leftHandIkTargetWorld || authoredL ? 0 : releasing,
      );
    if (
      lapR ||
      (pushing && !armIkActiveR && !authoredR && !state.rightFingerCurl && !state.rightFingerSpread && rightPose === 'relaxed') ||
      (worktop !== undefined && rightPose === 'relaxed' && !state.rightFingerCurl && !state.rightFingerSpread)
    ) {
      // Extend the fingers while retaining a relaxed, close spacing.
      hands.r?.(resolveHandFingerSpec('open', 0, 0), false, blendAlpha, undefined, 1, true);
    } else
      applyFingerChain(
        'r',
        rightPose,
        state.rightFingerCurl ?? 0,
        state.rightFingerSpread ?? 0,
        ctx.propDiameterMm,
        blendAlpha,
        rightTarget ? 0 : releasing,
      );
    // Rotate the whole filtered pose as one unit. Interpolating this
    // correction into the local hip target can twist the skin in transit.
    // First unfold the trunk. Only shift weight onto the arms once it
    // approaches horizontal, instead of pitching a still-folded pelvis.
    const push = ctx.lowPushup && loop === 'pose-static';
    const load = push ? THREE.MathUtils.smoothstep(Math.abs(smoothBoneQuats[0]!.x), 0.57, 0.65) : 0;
    pushPitch += (load * 0.12 - pushPitch) * blendAlpha;
    if (Math.abs(pushPitch) > 1e-6) bones[0]!.rotateX(pushPitch);
    syncSkeletonWorld();
    const standing = plant && !ctx.roomStride && (loop === 'idle' || loop === 'talking');
    if (!standing) anchor = undefined;
    if (standing) {
      const root = ctx.root.matrixWorld;
      const delta = new THREE.Vector3();
      // Replant when a new mark is beyond the supported stance, or the actor turns.
      if (
        !anchor ||
        (localFloor && anchor.elements[13] !== root.elements[13]) ||
        delta.setFromMatrixPosition(anchor).distanceToSquared(tmpLocalDir.setFromMatrixPosition(root)) > 0.08 ** 2 ||
        tmpLocalDir.setFromMatrixColumn(root, 2).dot(delta.setFromMatrixColumn(anchor, 2)) < 0.99999
      )
        anchor = root.clone();
    }
    const plantedPartner = supportStanding && loop === 'pose-static' && !ctx.roomStride;
    // Match the lower ankle to its fitted rest height after smoothing.
    // Interpolating the pelvis independently over a deep bend otherwise
    // pushes the foot through the floor on the way up.
    const targetSupport = ctx.hasStaticPose && loop === 'pose-static' ? poseSupport : loop === 'seated' ? 1 : 0;
    stance += (targetSupport - stance) * blendAlpha;
    if (stance < 1e-4) stance = 0;
    if (ctx.roomStride || anchor || braced || retreatFeet || plantedPartner) {
      stance = 0;
      // Foot targets are expressed against the fitted rest stance. Solve
      // after smoothing, otherwise the planted ankle chases its target.
      const turnAxis = new THREE.Vector3(0, 1, 0);
      const rootYaw = ctx.root.getWorldQuaternion(new THREE.Quaternion());
      const rest = { yaw: 0, lift: 0, forward: 0 };
      const targets = [ctx.roomStride?.left ?? rest, ctx.roomStride?.right ?? rest].map((foot, i) => {
        const thigh = i === 0 ? 13 : 16,
          shin = thigh + 1,
          ankle = thigh + 2;
        const target = restWorldPositions[ankle]!.clone().applyAxisAngle(turnAxis, foot.yaw);
        if (braced || plantedPartner) {
          target.x = (i === 0 ? 1 : -1) * (Math.abs(restWorldPositions[thigh]!.x) + 0.044);
          target.z = 0.03;
          target.y += supportSoleDelta - supportLift;
        }
        target.z += foot.forward;
        target.y += foot.lift;
        target.applyMatrix4(anchor ?? ctx.root.matrixWorld);
        if (retreatFeet) target.add(retreatFeet[i]!);
        const upper = bones[shin]!.position.length(),
          lower = bones[ankle]!.position.length();
        const hip = bones[thigh]!.getWorldPosition(new THREE.Vector3());
        const reach = upper + lower - 0.014;
        const vertical = Math.sqrt(Math.max(0, reach * reach - (hip.x - target.x) ** 2 - (hip.z - target.z) ** 2));
        return { thigh, shin, ankle, target, upper, lower, hip, foot, limit: vertical + target.y - hip.y };
      });
      // Lower the pelvis just enough to keep both legs within reach.
      // In a paired pose the pelvis is constrained by another actor. When
      // legs are short raise the foot targets together onto a shallow step.
      const shift = Math.min(0, targets[0]!.limit, targets[1]!.limit);
      if (braced) {
        for (const t of targets) t.target.y -= shift;
        if (braceFit) braceFit.step = -shift;
      } else {
        bones[0]!.position.y += shift;
        syncSkeletonWorld();
      }
      for (const { thigh, shin, ankle, target, upper, lower, hip, foot } of targets) {
        if (!braced) hip.y += shift;
        const direction = new THREE.Vector3(0, 0, 1).applyAxisAngle(turnAxis, foot.yaw * 0.5).applyQuaternion(rootYaw);
        const legSide: 'l' | 'r' = thigh === 13 ? 'l' : 'r';
        const knee = isLegIkEnabled()
          ? solveLegIK2Bone({
              side: legSide,
              hipPos: hip,
              ankleTarget: target,
              upperLen: upper,
              lowerLen: lower,
              poleDir: direction,
              actorForward: new THREE.Vector3(0, 0, 1).applyQuaternion(rootYaw),
              actorUp: new THREE.Vector3(0, 1, 0).applyQuaternion(rootYaw),
              desiredFootYaw: foot.yaw,
            }).kneePos
          : solveTwoBoneArmIK(hip, target, upper, lower, direction);
        aimBoneWorld(thigh, ctx.restWorldDirs[thigh]!, knee.clone().sub(hip));
        aimBoneWorld(shin, ctx.restWorldDirs[shin]!, target.sub(knee));
        const sole = bones[ankle]!;
        sole.quaternion
          .copy(bones[shin]!.getWorldQuaternion(tmpParentQ).invert())
          .multiply(rootYaw)
          .multiply(tmpQ.setFromAxisAngle(turnAxis, foot.yaw));
        const toe = boneByName.get(thigh === 13 ? 'lToe' : 'rToe');
        if (toe !== undefined) bones[toe]!.quaternion.identity();
        sole.updateMatrixWorld(true);
      }
    }
    if (stance && !ctx.groundShoes?.visible) {
      let lift = Infinity;
      for (const i of [15, 18]) {
        const ankle = ctx.root.worldToLocal(bones[i]!.getWorldPosition(tmpLocalDir));
        lift = Math.min(lift, ankle.y - restWorldPositions[i]!.y);
      }
      bones[0]!.position.y -= lift * stance;
      ctx.root.updateMatrixWorld(true);
    }
    if (ctx.groundShoes?.visible) {
      // A placement support and its grip are in the actor's frame. Ground
      // the fitted soles in that same frame, including translated stages.
      // Sample after smoothing, since it changes the leg and ankle angles.
      const wp = new THREE.Vector3(),
        shoes = ctx.groundShoes;
      const toFloor = tmpGround.copy(ctx.root.matrixWorld).invert().multiply(shoes.matrixWorld);
      const count = shoes.geometry.getAttribute('position').count;
      let sole = Infinity;
      for (let i = 0; i < count; i++) {
        shoes.getVertexPosition(i, wp).applyMatrix4(toFloor);
        sole = Math.min(sole, wp.y);
      }
      if (Number.isFinite(sole)) {
        bones[0]!.position.y -= sole;
        ctx.root.updateMatrixWorld(true);
      }
    }

    // A toe hinge can be above the floor while a pitched pad or hoof
    // penetrates it. Measure the actual soles after temporal blending.
    // Keep the correction out of the next frame's filtered hip target.
    fold += (folded - fold) * blendAlpha;
    if (fold < 1e-5) fold = 0;
    const foldedSupport = quadruped && !ctx.roomStride && !supportLift && (fold > 0 || quadrupedRest || loop === 'idle' || loop === 'talking');
    let extensionsPlanted = ctx.plantExtensions?.(lower, t, motionAmp, foldedSupport ? fold : undefined);
    // Pose flexible supports before the final wrist solve. A held pose,
    // furniture transfer or authored lift retains its own floor reference.
    if (ctx.poseLower) {
      const rest = loadedExtension && !floorActive && !supportLift && !ctx.roomStride && !transferring;
      const floor = rest ? tmpGround.copy(ctx.root.matrixWorld).invert() : undefined;
      if (ctx.poseLower(lower, t, motionAmp, dt, floor, finStep)) extensionsPlanted = true;
    }
    const supportedPose = loop === 'pose-static' && targetSupport > 0 && !braced && !plantedPartner;
    const sustained = loop === 'walk' || loop === 'idle' || loop === 'talking' || loop === 'seated' || supportedPose;
    const reclining = (transferring && restTransfer) || isSupine(loop);
    // Bring the seated surface and the heels to the same plane. A rigid
    // shift from the lowest shoe alone suspends the pelvis in midair.
    reclineWeight += ((loop === 'lying-reclined' ? 1 : 0) - reclineWeight) * blendAlpha;
    if (reclineWeight < 1e-4) reclineWeight = 0;
    const seatedLoad = THREE.MathUtils.smoothstep(reclineWeight, 0.75, 1);
    const fitRecline = seatedLoad > 0 && !ctx.roomStride && !ctx.groundShoes?.visible && ctx.restFootHeight && !ctx.soleHeight;
    const grounding = ctx.soleHeight && (sustained || loop === 'run' || loop === 'jog');
    const atRest =
      !(floorTransfer && kneelWeight > 0) &&
      !ctx.soleHeight &&
      ctx.restFootHeight &&
      !anchor &&
      (loop === 'idle' || loop === 'talking' || loop === 'seated');
    if (!floorActive && (grounding || reclining || atRest) && !ctx.roomStride && !ctx.groundShoes?.visible) {
      const toFloor = tmpGround.copy(ctx.root.matrixWorld).invert();
      let low = ctx.soleHeight?.(toFloor) ?? Infinity;
      // A reclining foot can rest on the heel or cuff instead of its pad.
      if (atRest) {
        if (!fitRecline && !reclining && !riding && ctx.restFootHeight) {
          const b0 = bones[0]!;
          const q = (idx: number) => {
            const b = bones[idx];
            if (!b) return '0';
            return `${Math.round(b.quaternion.x * 2000)},${Math.round(b.quaternion.y * 2000)},${Math.round(b.quaternion.z * 2000)},${Math.round(b.quaternion.w * 2000)}`;
          };
          const sig = `${Math.round(b0.position.x * 2000)}:${Math.round(b0.position.z * 2000)}|${q(0)}|${q(13)}|${q(14)}|${q(15)}|${q(16)}|${q(17)}|${q(18)}`;
          if (sig === cachedRestFootSig && Number.isFinite(cachedRestFootLow)) {
            low = cachedRestFootLow + (b0.position.y - cachedRestHipY);
          } else {
            low = ctx.restFootHeight(toFloor) ?? Infinity;
            cachedRestFootSig = sig;
            cachedRestFootLow = low;
            cachedRestHipY = b0.position.y;
          }
        } else {
          cachedRestFootSig = '';
          low = ctx.restFootHeight?.(toFloor) ?? Infinity;
        }
      }
      if (riding) {
        if (!Number.isFinite(low)) low = bones[15]!.getWorldPosition(tmpLocalDir).applyMatrix4(toFloor).y - 0.08;
        low -= opts.footrestHeight ?? 0.08;
      }
      if (reclining) {
        low = Math.min(low, ctx.restFootHeight?.(toFloor) ?? Infinity, ctx.mantleHeight?.(toFloor) ?? Infinity);
      }
      if (fitRecline && reclining) {
        const support = (floorContacts ??= opts.floorContacts());
        let seat = support.seatHeight(ctx.root, toFloor);
        const initial = Math.min(seat, low);
        const target = (seat - low) * (1 - seatedLoad);
        // For small pitch changes the vertical displacement is the
        // horizontal lever arm times the angle. Refine against the posed
        // garment and soles, including the heel as it takes the load.
        for (let step = 0; step < 4 && Number.isFinite(seat - low); ++step) {
          const error = seat - low - target;
          if (Math.abs(error) < 0.0005) break;
          const run = bones[15]!.getWorldPosition(tmpLocalDir).applyMatrix4(toFloor).z - bones[0]!.position.z;
          if (run < 0.12) break;
          const pitch = clamp(error / run, -0.12, 0.12);
          for (const thigh of [bones[13]!, bones[16]!]) {
            thigh.rotation.x -= pitch;
            thigh.updateMatrixWorld(true);
          }
          low = ctx.restFootHeight!(toFloor) ?? Infinity;
          seat = support.seatHeight(ctx.root, toFloor);
        }
        low = Math.min(seat, low);
        if (Number.isFinite(low) && Number.isFinite(initial)) low -= (1 - seatedLoad) * Math.max(0, initial);
      }
      // Preserve flight in faster gaits and raised feet during recovery.
      if (Number.isFinite(low) && ((sustained && !reclining) || (fitRecline && reclining) || low < 0)) {
        const load = supportedPose ? targetSupport : THREE.MathUtils.smoothstep(poseLanding, 0, 1);
        bones[0]!.position.y -= low > 0 ? low * load : low;
        extensionsPlanted = true;
      }
    }
    // Upright kneeling uses the knee and toe support without pitching the
    // trunk toward the floor or claiming either hand for a palm plant.
    const uprightKneel = loop === 'kneeling' || loop === 'kneeling-spread';
    kneelWeight += ((uprightKneel ? 1 : 0) - kneelWeight) * blendAlpha;
    if (kneelWeight < 1e-4) kneelWeight = 0;
    if (!floorActive && !quadruped && !ctx.roomStride && !ctx.groundShoes?.visible && !supportLift && ctx.restFootHeight && !ctx.soleHeight) {
      const toFloor = tmpGround.copy(ctx.root.matrixWorld).invert();
      if (uprightKneel || (floorTransfer && kneelWeight > 0)) {
        const fit = (floorContacts ??= opts.floorContacts());
        fitKneeSupport(fit, bones, bones[boneByName.get('lToe')!]!, toFloor, kneelWeight, ctx.restFootHeight);
        extensionsPlanted = true;
      } else if (loop === 'standing-wide' || loop === 'flirting') {
        const low = ctx.restFootHeight(toFloor);
        if (low !== undefined && Number.isFinite(low)) {
          bones[0]!.position.y -= low;
          extensionsPlanted = true;
        }
      }
    }
    if (floorActive) {
      if (handLoad) ctx.fitChest?.(breathWave);
      const fit = (floorContacts ??= opts.floorContacts());
      const toFloor = tmpGround.copy(ctx.root.matrixWorld).invert();
      fitKneelingPose(fit, bones, bones[boneByName.get('lToe')!]!, toFloor, floorWeight, ctx.restFootHeight!, ctx.soleHeight);
      extensionsPlanted = true;
    }
    if (extensionsPlanted) ctx.root.updateMatrixWorld(true);
    if (!ctx.roomStride && !ctx.groundShoes?.visible && !supportLift && !floorActive && ctx.restFootHeight && opts.furnitureFit) {
      const weight = transferring ? THREE.MathUtils.smoothstep(transferProgress, chairChange ? 0.71 : 0.45, 1) : loop === 'seated' ? stance : 1;
      // A resting digitigrade leg can land on the heel or the cuff before the pad.
      const foot =
        loop === 'lying' && ctx.soleHeight
          ? (m: THREE.Matrix4) => Math.min(ctx.soleHeight!(m), ctx.restFootHeight!(m) ?? Infinity)
          : (ctx.soleHeight ?? ctx.restFootHeight);
      opts.furnitureFit.release(dt);
      if (opts.furnitureFit.fit(loop, foot, weight, ctx.mantleHeight, dt <= 0)) extensionsPlanted = true;
      if (opts.furnitureFit.transfer(dt, foot)) extensionsPlanted = true;
    }
    // The planted stance can shift the hips after smoothing. Resolve the
    // constrained hand against the final shoulder position in the same frame.
    // A changing trunk pitch also moves the shoulder under an authored
    // world-space target. Resolve it again before fitting the free hand.
    if (braced || resting) ctx.fitChest?.(breathWave);
    const leftLeg = resting && !authoredL && !ctx.leftHandIkTargetWorld ? forelegRest(ctx.root, 'l') : undefined;
    const rightLeg = resting && !authoredR && !rightTarget ? forelegRest(ctx.root, 'r') : undefined;
    if (resting) {
      syncSkeletonWorld();
      const lean = (i: number, support: typeof leftLeg) =>
        support ? restLean(bones[1]!, bones[i]!, bones[i + 1]!.position.length() + bones[i + 2]!.position.length(), support.wrist) : 0;
      const pitch = Math.max(lean(6, leftLeg), lean(10, rightLeg)) * THREE.MathUtils.smoothstep(restHands, 0.2, 0.83);
      if (pitch) {
        bones[1]!.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitch));
        bones[1]!.updateMatrixWorld(true);
      }
    }
    const pitched = Math.abs(pushPitch) > 1e-6;
    // Keep using the final trunk transform throughout a recline. A heel
    // briefly clearing the ground must not switch the hand to an earlier pose.
    const finalReach = extensionsPlanted || fitHandReach || pitched || braced || reclining;
    if ((finalReach || ctx.rightHandIkPoleWorld) && rightTarget && worktop === undefined) solveArmSide('r', rightTarget, ctx.propAxisWorld);
    if ((finalReach || ctx.leftHandIkPoleWorld) && ctx.leftHandIkTargetWorld) solveArmSide('l', ctx.leftHandIkTargetWorld);
    // Hover over the covers, then pull away from a snapping mimic. An
    // externally controlled hand retains its authored interaction target.
    if (loop === 'grimoire' || loop === 'mimic-surprise') {
      bookReach = Math.min(1, bookReach + dt / 0.32);
      const centre = ctx.root.worldToLocal(bones[boneByName.get('chest')!]!.getWorldPosition(new THREE.Vector3())).add(bookOffset(loop, t));
      const { turn, snap } = spellPhase(t);
      const surprise = loop === 'mimic-surprise' ? snap : 0;
      for (const side of ['l', 'r'] as const) {
        if (side === 'l' ? ctx.leftHandIkTargetWorld : rightTarget) continue;
        const swing = loop === 'grimoire' && side === 'r' ? Math.sin(turn * Math.PI) : 0;
        const wrist = centre.clone();
        wrist.x += (side === 'l' ? 1 : -1) * (0.245 + 0.17 * surprise - 0.065 * swing);
        wrist.y += 0.04 + surprise * 0.19 + 0.125 * swing;
        wrist.z -= 0.127 + surprise * 0.086;
        solveArmSide(side, ctx.root.localToWorld(wrist));
        // Start the next gesture from the wrist that held the book.
        for (const part of ['UpperArm', 'Forearm', 'Hand']) {
          const index = boneByName.get(side + part)!;
          // The filtered joint still holds the approach pose before IK.
          const joint = bones[index]!;
          if (bookReach < 1) joint.quaternion.slerp(smoothBoneQuats[index]!, 1 - bookReach);
          smoothBoneQuats[index]!.copy(joint.quaternion);
        }
      }
    }
    // Blend from the cleared swing, including the first frame of transfer.
    if (free && resting > 0 && resting < 1) opts.swingClearance?.guide(freeL, freeR);
    const pushup = ctx.lowPushup && loop === 'pose-static' && !ctx.roomStride;
    if (!handLoad) locked.l = locked.r = false;
    if (braced || pushup || handLoad || resting) {
      // Work from the final, filtered pose. A toe pad and a palm pad have
      // different thicknesses, and the two toes can sit at different heights.
      const root = ctx.root.matrixWorld;
      const yaw = ctx.root.getWorldQuaternion(new THREE.Quaternion());
      const toeY = (name: string) => bones[boneByName.get(name) ?? -1]?.matrixWorld.elements[13] ?? Infinity;
      const floor = Math.min(toeY('lToe'), toeY('rToe')) - 0.035;
      for (const side of ['l', 'r'] as const) {
        if (side === 'l' ? ctx.leftHandIkTargetWorld : rightTarget) {
          locked[side] = false;
          continue;
        }
        const sign = side === 'l' ? 1 : -1;
        const shoulder = boneByName.get(side + 'UpperArm');
        const wrist = boneByName.get(side + 'Hand');
        if (shoulder === undefined || wrist === undefined) continue;
        const target = new THREE.Vector3(sign * bench.halfSpan, (braceFit?.top ?? bench.top) + bench.palm, bench.wrist).applyMatrix4(root);
        if (pushup) {
          if (!Number.isFinite(floor)) continue;
          const joint = bones[shoulder]!.getWorldPosition(new THREE.Vector3());
          target
            .set(sign * 0.068, 0, -0.04)
            .applyQuaternion(yaw)
            .add(joint);
          target.y = floor + bench.palm;
        }
        const upperBone = bones[shoulder]!;
        const handBone = bones[wrist]!;
        const forearm = handBone.parent!;
        const support = side === 'l' ? leftLeg : rightLeg;
        if (resting && !support) continue;
        const contact = support ? resting : handLoad;
        if (support) target.copy(support.wrist);
        const before = contact < 1 && contact > 0 ? [upperBone, forearm, handBone].map((b) => b.quaternion.clone()) : null;
        if (handLoad) {
          ctx.root.worldToLocal(upperBone.getWorldPosition(target));
          target.x += sign * 0.055;
          target.y = bench.palm;
          target.z += 0.094;
          // Keep the loaded hand fixed while the chest moves with breathing.
          if (!locked[side]) {
            plantedHands[side].copy(target);
            locked[side] = handLoad === 1;
          }
          target.copy(plantedHands[side]).applyMatrix4(root);
          if (handLoad < 1) locked[side] = false;
          const pose = side === 'l' ? leftPose : rightPose;
          if (pose === 'relaxed' || pose === 'open') hands[side]?.(resolveHandFingerSpec('open'), false, 1, undefined, 0, true);
        }
        for (let pass = 0; pass < (contact ? 3 : 1); pass++) {
          if (braced || contact) {
            // The rib cage scales nonuniformly as the actor breathes. Solve in
            // clavicle coordinates so that the scale cannot displace a planted palm.
            const upper = bones[shoulder]!,
              lower = bones[boneByName.get(side + 'Forearm') ?? -1];
            if (!upper.parent || !lower) continue;
            const end = upper.parent.worldToLocal(target.clone());
            const pole = (contact ? new THREE.Vector3(sign * 0.35, 0, -1) : new THREE.Vector3(sign * 0.48, -0.78, -0.35))
              .applyQuaternion(yaw)
              .transformDirection(new THREE.Matrix4().copy(upper.parent.matrixWorld).invert());
            const elbow = solveTwoBoneArmIK(
              upper.position,
              end,
              lower.position.length(),
              bones[wrist]!.position.length(),
              pole,
              tmpElbow,
              handLoad ? 0.004 : 0.012,
            );
            upper.quaternion.setFromUnitVectors(ctx.restWorldDirs[shoulder]!, tmpLocalDir.subVectors(elbow, upper.position).normalize());
            const forearmDir = tmpLocalDir.subVectors(end, elbow).normalize().applyQuaternion(tmpParentQ.copy(upper.quaternion).invert());
            lower.quaternion.setFromUnitVectors(ctx.restWorldDirs[boneByName.get(side + 'Forearm')!]!, forearmDir);
            upper.updateMatrixWorld(true);
          } else if (!solveArmSide(side, target)) continue;
          if (pushup && (side === 'l' ? leftPose : rightPose) === 'relaxed') applyFingerChain(side, 'open', 0, 0, 0);
          const hand = bones[wrist]!;
          const rest = palms[side];
          if (rest && hand.parent) {
            hand.quaternion
              .copy(hand.parent.getWorldQuaternion(tmpParentQ).invert())
              .multiply(support?.rotation ?? yaw)
              .multiply(rest);
            if (contact) {
              distributeWristRoll(forearm, hand);
            } else hand.updateMatrixWorld(true);
          }
          if (support && pass < 2) {
            const fit = (floorContacts ??= opts.floorContacts());
            // Sweep over the advancing knee before settling onto its surface.
            const gap = fit.toLeg(side, support.inverse, support.delta) - 0.135 * (1 - contact);
            if (!Number.isFinite(gap) || Math.abs(gap) < 0.0002) break;
            target.addScaledVector(support.offset, -gap);
          } else if (handLoad && pass < 2) {
            const low = floorContacts![side](tmpGround.copy(root).invert());
            if (Math.abs(low) < 0.00005) break;
            if (Number.isFinite(low)) {
              target.applyMatrix4(tmpGround).y -= low;
              target.applyMatrix4(root);
            }
          }
        }
        if (pushup) {
          for (const joint of [upperBone, forearm, handBone]) smoothBoneQuats[boneByName.get(joint.name)!]!.copy(joint.quaternion);
        }
        if (before) {
          [upperBone, forearm, handBone].forEach((b, i) => b.quaternion.slerp(before[i]!, 1 - contact));
          upperBone.updateMatrixWorld(true);
        }
      }
    }
    if (free && !resting) opts.swingClearance?.guide(freeL, freeR);
    // A furniture hand target identifies the resting wrist. Resolve the
    // actual palm and fingertips against the worktop after the arm solve.
    // Leave a separate interaction target in control of the hand.
    if (worktop !== undefined && rightTarget && palms.r && approach > 0) {
      for (const side of ['r', 'l'] as const) {
        const contact = side === 'r' ? approach : leftApproach;
        const rest = palms[side];
        if (!rest || !contact) continue;
        const wrist = bones[boneByName.get(side + 'Hand')!]!;
        const forearm = wrist.parent!;
        const yaw = ctx.root.getWorldQuaternion(new THREE.Quaternion());
        const target = rightTarget.clone();
        const height = worktop;
        if (side === 'l') {
          // Mirror the target about the body's midline. Turn the relaxed
          // hand in slightly to follow the forearm rather than the camera.
          target.applyMatrix4(tmpGround.copy(ctx.root.matrixWorld).invert());
          target.x = -target.x;
          target.applyMatrix4(ctx.root.matrixWorld);
          yaw.multiply(tmpQ.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -0.18));
        }
        // Start from the fitted wrist depth on subsequent frames. Always
        // measure the new pose and re-solve if the contact moved.
        if (contact === 1 && wristDepth[side] !== undefined) {
          target.applyMatrix4(tmpGround.copy(ctx.root.matrixWorld).invert()).y = height + wristDepth[side];
          target.applyMatrix4(ctx.root.matrixWorld);
        }

        const chain = [forearm.parent!, forearm, wrist];
        const before = contact < 1 ? chain.map((o) => o.quaternion.clone()) : undefined;
        const fit = (floorContacts ??= opts.floorContacts());
        for (let pass = 0; pass < 5; pass++) {
          solveArmSide(side, target);
          wrist.quaternion.copy(forearm.getWorldQuaternion(tmpParentQ).invert()).multiply(yaw).multiply(rest);
          distributeWristRoll(forearm, wrist);
          const bottom = fit[side](tmpGround.copy(ctx.root.matrixWorld).invert());
          if (!Number.isFinite(bottom)) break;
          const current = wrist.getWorldPosition(new THREE.Vector3()).applyMatrix4(tmpGround).y;
          if (contact === 1) wristDepth[side] = current - bottom;
          if (Math.abs(height - bottom) < 0.0001) break;
          // Slide along the plane when the requested depth is out of reach.
          const shoulder = forearm.parent!.getWorldPosition(new THREE.Vector3()).applyMatrix4(tmpGround);
          const reach = forearm.position.length() + wrist.position.length() - 0.012;
          target.applyMatrix4(tmpGround);
          target.y = current + height - bottom;
          const dy = target.y - shoulder.y;
          const span = Math.sqrt(Math.max(0, reach * reach - dy * dy));
          shoulder.y = target.y;
          target.sub(shoulder).clampLength(0, span).add(shoulder);
          target.applyMatrix4(ctx.root.matrixWorld);
        }
        if (before) {
          chain.forEach((joint, i) => joint.quaternion.slerp(before[i]!, 1 - contact));
          chain[0]!.updateMatrixWorld(true);
        }
        // Start a later release from the pose the player saw.
        if (contact === 1) for (const joint of chain) smoothBoneQuats[boneByName.get(joint.name)!]!.copy(joint.quaternion);
      }
    }
    // Draw the elbows back and flex them before extending the hands
    // above a desk. Reverse the arc on standing. Use the body filter
    // so a change of direction retains the current stage of the reach.
    deskWeight += ((loop === 'seated' && worktop !== undefined ? 1 : 0) - deskWeight) * blendAlpha;
    if (
      deskHeight !== undefined &&
      deskWeight > 0 &&
      dt > 0 &&
      !state.pairPalm &&
      !ctx.roomStride &&
      !ctx.propActive &&
      (loop === 'idle' || loop === 'seated')
    ) {
      // Retract first, then swing the forearms. Clear the edge before
      // lowering either hand on the way out.
      // An interrupted descent may still need the standing wind-up.
      // Once the elbows have drawn back, lift before reaching forward.
      const fromLap = opts.furnitureFit?.armLift === 0 && worktop !== undefined;
      const raised = THREE.MathUtils.smoothstep(entryLap, 0.12, 0.27);
      const extend = (fromLap ? 1 - raised : (opts.furnitureFit?.armLift ?? 1)) * (1 - THREE.MathUtils.smoothstep(deskWeight, 0.48, 0.95));
      const retract = THREE.MathUtils.smoothstep(deskWeight, 0, 0.125) * extend;
      const lift = THREE.MathUtils.smoothstep(deskWeight, 0, 0.24) * extend;
      const clearance = THREE.MathUtils.smoothstep(deskWeight, 0, fromLap ? THREE.MathUtils.lerp(0.26, 0.044, raised) : 0.26);
      const inv = tmpGround.copy(ctx.root.matrixWorld).invert();
      const yaw = ctx.root.getWorldQuaternion(new THREE.Quaternion());
      for (const side of ['l', 'r'] as const) {
        if (side === 'l' ? authoredL || ctx.leftHandIkTargetWorld : authoredR || (rightTarget && worktop === undefined)) continue;
        const upper = boneByName.get(side + 'UpperArm')!,
          lower = boneByName.get(side + 'Forearm')!;
        const arm = bones[upper]!,
          elbow = bones[lower]!;
        const sign = side === 'l' ? 1 : -1;
        const shoulder = arm.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
        const back = THREE.MathUtils.clamp((shoulder.z + 0.055) / elbow.position.length(), 0, 0.62);
        const upperDir = new THREE.Vector3(sign * 0.38, -Math.sqrt(0.86 - back * back), -back);
        const bend = THREE.MathUtils.clamp((deskHeight + 0.16 - shoulder.y) / 0.4, -0.6, 0.15);
        const lowerDir = new THREE.Vector3(sign * 0.1, bend, 1);
        const first = arm.quaternion.clone(),
          second = elbow.quaternion.clone();
        aimBoneWorld(upper, ctx.restWorldDirs[upper]!, upperDir.applyQuaternion(yaw));
        aimBoneWorld(lower, ctx.restWorldDirs[lower]!, lowerDir.applyQuaternion(yaw));
        arm.quaternion.slerp(first, 1 - retract);
        elbow.quaternion.slerp(second, 1 - lift);
        arm.updateMatrixWorld(true);
        const contacts = (floorContacts ??= opts.floorContacts());

        const origin = elbow.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
        const angle = contacts.deskAngle(side, inv, origin, deskHeight + 0.025 * lift) * clearance;
        if (angle > 0) {
          const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(yaw).applyQuaternion(arm.getWorldQuaternion(tmpParentQ).invert());
          elbow.quaternion.premultiply(tmpQ.setFromAxisAngle(axis, -angle));
          elbow.updateMatrixWorld(true);
        }
      }
    }
    // Follow the pelvis through a seat change. The scene root has
    // already rotated to the next seat when the first frame is drawn.
    if (lapL || lapR) {
      const inv = tmpGround.copy(ctx.root.matrixWorld).invert();
      const across = new THREE.Vector3().setFromMatrixColumn(bones[0]!.matrixWorld, 0).transformDirection(inv);
      const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-across.z, across.x));
      const frame = ctx.root.getWorldQuaternion(new THREE.Quaternion()).multiply(turn);
      const fit = (floorContacts ??= opts.floorContacts());
      // Keep the hands clear while bending. Only sample the drawn
      // triangles once the forearms are above the lap.
      const settle = 0.8;
      if (Math.max(lapWeight.l, lapWeight.r) > settle) fit.prepareLap(ctx.root, inv);
      for (const side of ['l', 'r'] as const) {
        const rest = palms[side],
          progress = lapWeight[side];
        if (!rest || !progress) continue;
        const weight = THREE.MathUtils.smoothstep(progress, 0, deskHeight === undefined ? 0.6 : 0.75);
        const sign = side === 'l' ? 1 : -1;
        const wrist = bones[boneByName.get(side + 'Hand')!]!;
        const elbow = wrist.parent!,
          upper = elbow.parent!;
        const thigh = bones[boneByName.get(side + 'Thigh')!]!.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
        const knee = bones[boneByName.get(side + 'Shin')!]!.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
        const target = thigh
          .clone()
          .lerp(knee, 0.35)
          .add(new THREE.Vector3(sign * 0.062, 0, -0.12 * (1 - progress)).applyQuaternion(turn));
        const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(turn);
        const shoulder = upper.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
        // Stay in front of the elbow pole as the shoulders move forward.
        target.addScaledVector(forward, Math.max(0, 0.098 + shoulder.sub(target).dot(forward)));
        const facing = frame
          .clone()
          .multiply(
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0.24 * THREE.MathUtils.smoothstep(progress, 0.45, 0.88), -sign * 0.68, 0, 'YXZ')),
          )
          .multiply(rest);
        const chain = [upper, elbow, wrist];
        const before = weight < 1 ? chain.map((j) => j.quaternion.clone()) : undefined;
        const aim = () => {
          solveArmSide(side, target.clone().applyMatrix4(ctx.root.matrixWorld), undefined, frame);
          wrist.quaternion.copy(elbow.getWorldQuaternion(tmpParentQ).invert()).multiply(facing);
          distributeWristRoll(elbow, wrist);
        };
        const raised = Math.max(0.83, thigh.y + 0.19);
        target.y = raised;
        if (progress > settle) {
          target.y = thigh.y + 0.16;
          aim();
          const gap = fit.lapGap(side, inv);
          // Match each palm to its own support, allowing a millimetre
          // between the skin and the cloth to avoid surface flicker.
          const height = Number.isFinite(gap) ? target.y - gap + 0.001 : target.y;
          target.y = THREE.MathUtils.lerp(raised, height, THREE.MathUtils.smoothstep(progress, settle, 1));
        }
        aim();
        if (before) {
          chain.forEach((j, i) => j.quaternion.slerp(before[i]!, 1 - weight));
          upper.updateMatrixWorld(true);
          // Fold the elbows back as the torso inclines. Preserve the
          // forearm direction so the hands do not swing past the knees.
          if (deskHeight === undefined) {
            const back = THREE.MathUtils.smoothstep(progress, 0.025, 0.26) * (1 - THREE.MathUtils.smoothstep(progress, 0.28, 0.58));
            const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(frame).applyQuaternion(upper.parent!.getWorldQuaternion(tmpParentQ).invert());
            const rotation = tmpQ.setFromAxisAngle(axis, 0.72 * back);
            const forearm = upper.quaternion.clone().multiply(elbow.quaternion);
            upper.quaternion.premultiply(rotation);
            elbow.quaternion.copy(upper.quaternion).invert().multiply(forearm);
            upper.updateMatrixWorld(true);
          }
        }
      }
    }
    if (ctx.fitAidGrip) {
      const walking = loop === 'walk' || loop === 'run' || loop === 'jog';
      const left = ctx.leftHandIkTargetWorld,
        right = ctx.rightHandIkTargetWorld;
      if (left) ctx.fitAidGrip('l', left, gaitTracker.phaseRad, walking, () => solveArmSide('l', left));
      if (right) ctx.fitAidGrip('r', right, gaitTracker.phaseRad, walking, () => solveArmSide('r', right));
    }
    if (state.pairPalm) {
      const { side, inward, raised } = state.pairPalm;
      const left = side === 'left';
      const prefix = left ? 'l' : 'r';
      const hand = bones[boneByName.get(prefix + 'Hand') ?? -1];
      const forearm = hand?.parent;
      const rest = palms[prefix];
      if (hand && forearm && rest && (left ? ctx.leftHandIkTargetWorld : ctx.rightHandIkTargetWorld)) {
        // The canonical palm faces down with fingers along +Z. Turn both
        // palms toward each other, keeping the fingers in the travel plane.
        const along = new THREE.Vector3(-inward.z, 0, inward.x).multiplyScalar(left ? 1 : -1);
        along.y = raised ? 2.2 : -1.25;
        const forward = along.normalize().addScaledVector(inward, 0.012).normalize();
        const across = new THREE.Vector3().crossVectors(forward, inward).normalize();
        const up = new THREE.Vector3().crossVectors(forward, across);
        const target = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, up, forward)).multiply(rest);
        hand.quaternion.copy(forearm.getWorldQuaternion(tmpParentQ).invert()).multiply(target);
        distributeWristRoll(forearm, hand);
      }
    }
    lapLeft(lap && !chairChange, lapL, dt);
    lapRight(lap && !chairChange, lapR, dt);
    // During propulsion the free palm follows the hand rim. Use the final
    // seated hips and chest, leaving external hand targets in control.
    if (pushing && opts.rimTarget && !state.pairPalm && !ctx.propActive) {
      syncSkeletonWorld();
      const frame = ctx.root.getWorldQuaternion(new THREE.Quaternion());
      for (const side of ['l', 'r'] as const) {
        if (side === 'l' ? armIkActiveL || authoredL : armIkActiveR || authoredR) continue;
        const contact = opts.rimTarget(side, elapsedSeconds);
        if (!contact) continue;
        const index = side === 'l' ? 8 : 12;
        const finger = bones[boneByName.get(side + 'Middle1')!];
        if (!finger) continue;
        const hand = bones[index]!,
          forearm = hand.parent!,
          rest = palms[side];
        if (!rest) continue;
        const inward = new THREE.Vector3(side === 'l' ? -1 : 1, 0, 0).applyQuaternion(frame);
        const forward = new THREE.Vector3(0, -Math.cos(contact.angle), -Math.sin(contact.angle)).applyQuaternion(frame);
        const across = new THREE.Vector3().crossVectors(forward, inward).normalize();
        const up = new THREE.Vector3().crossVectors(forward, across);
        const rotation = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, up, forward)).multiply(rest);
        // Bring the knuckles to the outside of the tube. Face the palm
        // inward and turn it about the axle through the entire drive.
        const scale = ctx.root.getWorldScale(new THREE.Vector3()).y;
        const reach = finger.position.length();
        const pad = reach * (contact.skeletal ? 0.04 : 0.135);
        const target = contact.point.addScaledVector(forward, -reach * scale).addScaledVector(inward, -(pad + contact.tube) * scale);
        solveArmSide(side, target, undefined, frame);
        hand.quaternion.copy(forearm.getWorldQuaternion(tmpParentQ).invert()).multiply(rotation);
        distributeWristRoll(forearm, hand);
      }
    }
    const gripLoadOf = (pose: HandPoseId, curl: number) =>
      pose === 'fist' || pose === 'cylinder-grip' || pose === 'popsicle-hold'
        ? clamp(0.65 + curl * 0.35, 0, 1)
        : pose === 'pinch' || pose === 'cup-hold'
          ? 0.45
          : clamp(0.1 + curl * 0.5, 0, 1);

    const manualBrowsUp = state.face?.browsUp ?? 0;
    const manualBrowsFurrow = state.face?.browsFurrow ?? 0;
    const manualNostrilFlare = state.face?.nostrilFlare ?? 0;

    return {
      bodyLoop: loop,
      riding,
      gaitPhase: gaitTracker.phaseRad,
      motionTime: t,
      motionAmplitude: motionAmp,
      braceFit,
      breathWave,
      breathRateBpm: rateHz * 60,
      breathPhase,
      breathDepth,
      sighActive: sighWave > 0.05,
      armIkActiveR,
      armIkActiveL,
      gripLoadL: gripLoadOf(leftPose, state.leftFingerCurl ?? 0),
      gripLoadR: gripLoadOf(rightPose, state.rightFingerCurl ?? 0),
      tailEnergy: activeClip?.tailEnergy ?? motion.tailEnergy,
      wingEnergy: activeClip?.wingEnergy ?? motion.wingEnergy,
      flushBoost: useReactive ? (oral?.reactiveFlushBoost ?? 0) : 0,
      eyes: {
        gazeYaw: smoothGazeYaw,
        gazePitch: smoothGazePitch,
        convergence: clamp(autoConv, 0, 1),
        blinkL,
        blinkR,
        wideEyes,
        eyeSquint,
        pupilDilation,
      },
      faceOverrides: {
        smile: clamp(state.face?.smile ?? 0, 0, 1),
        frown: clamp(state.face?.frown ?? 0, 0, 1),
        pout: clamp(state.face?.pout ?? 0, 0, 1),
        browsUp: clamp(Math.abs(manualBrowsUp) > 0.001 ? manualBrowsUp : useReactive ? (oral?.reactiveBrowLift ?? 0) : 0, 0, 1),
        browsFurrow: clamp(Math.abs(manualBrowsFurrow) > 0.001 ? manualBrowsFurrow : useReactive ? (oral?.reactiveBrowFurrow ?? 0) : 0, 0, 1),
        nostrilFlare: clamp(Math.abs(manualNostrilFlare) > 0.001 ? manualNostrilFlare : useReactive ? (oral?.reactiveNostrilFlare ?? 0) : 0, 0, 1),
        cheekPuff: clamp(state.face?.cheekPuff ?? 0, -1, 1),
        neckStrain: clamp(state.face?.neckStrain ?? 0, 0, 1),
      },
    };
  };

  // The stage root already points at the destination. Express both the
  // displayed pose and the filter history in that new coordinate system
  // before the step controller records the planted foot.
  function rebasePose(frame: THREE.Matrix4) {
    if (!initialized) return;
    const rotation = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(frame)).normalize();
    bones[0]!.position.applyMatrix4(frame);
    bones[0]!.quaternion.premultiply(rotation);
    smoothHipPos.applyMatrix4(frame);
    smoothBoneQuats[0]!.premultiply(rotation);
    crossFader.rebase(frame);
  }

  // A partial reach or lap contact can also move the collar. Start
  // the next transition from the whole visible arm chain.
  function rememberArms() {
    entryLap = Math.max(lapWeight.l, lapWeight.r);
    if (!initialized) return;
    for (const side of ['l', 'r'])
      for (const limb of ['Shoulder', 'UpperArm', 'Forearm', 'Hand']) {
        const i = boneByName.get(side + limb)!;
        smoothBoneQuats[i]!.copy(bones[i]!.quaternion);
      }
  }
  return { setAnimationState, capturePose, update, rebasePose, rememberArms };
}
