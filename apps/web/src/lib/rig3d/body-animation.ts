import { fingerMotion, handFrame, type fitHands } from './hand-articulation';
import { bench, palmDown, handRestHeight } from './brace';
import * as THREE from 'three';
import { clampBoneRotation } from './anatomy-physiology';
import { createGaitTracker, stepGaitAndEvaluate } from './locomotion-gait';
import type { OralFrameResult } from './oral-anatomy';
import type { BodyAnimationId, BodyPartRotationOffsets, FullAnimationInput, GazeMode, HandPoseId } from './rig3d-types';

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

/**
 * Analytical 2-bone limb IK solver (Law of Cosines + pole vector).
 * Returns world-space elbow joint position for aiming upperArm -> elbow -> targetHand.
 */
export function solveTwoBoneArmIK(
  shoulderWorld: THREE.Vector3,
  targetWorld: THREE.Vector3,
  upperLen: number,
  lowerLen: number,
  poleDir: THREE.Vector3,
  outElbow = new THREE.Vector3(),
): THREE.Vector3 {
  const toTarget = targetWorld.clone().sub(shoulderWorld);
  const rawDist = toTarget.length();
  const minReach = Math.abs(upperLen - lowerLen) + 0.012;
  const maxReach = Math.max(minReach + 0.01, upperLen + lowerLen - 0.012);
  const d = clamp(rawDist, minReach, maxReach);
  const dir = rawDist > 1e-5 ? toTarget.divideScalar(rawDist) : new THREE.Vector3(0, -1, 0);

  const orthoPole = poleDir.clone().addScaledVector(dir, -poleDir.dot(dir));
  if (orthoPole.lengthSq() < 1e-6) orthoPole.set(0, -1, 0);
  orthoPole.normalize();

  const cosAlpha = clamp((upperLen * upperLen + d * d - lowerLen * lowerLen) / (2 * upperLen * d), -1, 1);
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));
  outElbow
    .copy(shoulderWorld)
    .addScaledVector(dir, upperLen * cosAlpha)
    .addScaledVector(orthoPole, upperLen * sinAlpha);
  return outElbow;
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
  braceFit?: { top: number; step: number };
  bodyLoop: BodyAnimationId;
  breathWave: number;
  breathRateBpm: number;
  breathDepth: number;
  sighActive: boolean;
  armIkActiveR: boolean;
  armIkActiveL: boolean;
  gripLoadL: number;
  gripLoadR: number;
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
  swingClearance?: ReturnType<typeof import('./swing-clearance').createSwingClearance>;
  clearance?: ReturnType<typeof import('./arm-clearance').createArmClearance>;
  handAxes?: ReturnType<typeof fitHands>;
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
  let sighTimer = -1;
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
    if (next.activeModAnimationId !== undefined) state.activeModAnimationId = next.activeModAnimationId;
    if (next.locomotion !== undefined) state.locomotion = { ...state.locomotion, ...next.locomotion };
  };

  // Capture only when the caller supplies a new authored pose. The rendered
  // rotations include breathing, IK and offsets and must never feed back into it.
  const poseRotations = bones.map((b) => b.quaternion.clone());
  const poseHip = bones[0]!.position.clone();
  let poseSupport = 0,
    stance = 0;
  function applyGait(gait: ReturnType<typeof stepGaitAndEvaluate>, scale = 1) {
    for (const [name, rotation] of Object.entries(gait.bones)) {
      // Elbows follow the fitted limb axes. Wrist drag would override the relaxed hand alignment.
      if (name === 'lForearm' || name === 'rForearm') continue;
      if (name === 'lHand' && state.leftHandPose === 'relaxed') continue;
      if (name === 'rHand' && state.rightHandPose === 'relaxed') continue;
      addLocalEuler(name, rotation[0] * scale, rotation[1] * scale, rotation[2] * scale);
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
  const capturePose = (support = 0) => {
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

  const applyFingerChain = (side: 'l' | 'r', pose: HandPoseId, curl: number, spread: number, diameter: number, alpha = 1) => {
    hands[side]?.(
      resolveHandFingerSpec(pose, curl, spread, diameter),
      pose === 'pinch',
      alpha,
      undefined,
      pose === 'relaxed' ? 1 - THREE.MathUtils.smoothstep(Math.max(Math.abs(curl), Math.abs(spread)), 0, 0.5) : 0,
    );
  };

  let initialized = false;
  const gaitTracker = createGaitTracker();
  let prevBodyLoop: BodyAnimationId = 'idle';
  let loopTransitionRemain = 0;

  const update = (
    dtSeconds: number,
    elapsedSeconds: number,
    ctx: {
      root: THREE.Group;
      restWorldDirs: (THREE.Vector3 | null)[];
      hasStaticPose: boolean;
      lowPushup?: boolean;
      fitChest?: (wave: number) => void;
      expression: string;
      oralAction: string;
      oralFrame?: OralFrameResult | null;
      roomStride?: import('../garment-stride').RoomStride;
      groundShoes?: THREE.SkinnedMesh;
      garmentBend?: number;
      pelvisPitchOffset?: number;
      pelvisThrustZ?: number;
      speaking: boolean;
      propActive: boolean;
      propHandHeld: boolean;
      propDiameterMm: number;
      propHandTargetWorld?: THREE.Vector3;
      propAxisWorld?: THREE.Vector3;
      leftHandIkWeight?: number;
      rightHandIkWeight?: number;
      leftHandIkTargetWorld?: THREE.Vector3 | null;
      rightHandIkTargetWorld?: THREE.Vector3 | null;
      leftHandIkPose?: HandPoseId;
      rightHandIkPose?: HandPoseId;
      lookAtTargetWorld?: THREE.Vector3 | null;
      digitigrade?: boolean;
    },
  ): BodyFrameResult => {
    const dt = clamp(dtSeconds, 0, 0.1);
    const loop: BodyAnimationId = state.bodyLoop ?? 'idle';
    const bp: BodyPartRotationOffsets = state.bodyParts ?? {};
    const oral = ctx.oralFrame ?? null;
    const useReactive = state.reactiveExpressions !== false;

    let sighWave = 0;
    if (sighTimer >= 0) {
      sighTimer += dt;
      if (sighTimer <= 2.4) sighWave = Math.sin((sighTimer / 2.4) * Math.PI);
      else sighTimer = -1;
    }
    const baseRate = state.breathing?.rateBpm ?? (loop === 'run' ? 28 : loop === 'exercise' || loop === 'dance' ? 26 : loop === 'walk' ? 18 : 14);
    const rateHz = clamp(baseRate, 6, 45) / 60;
    const ex = clamp((state.breathing?.exertionPct ?? 15) / 100, 0, 1);
    const breathDepth = clamp((state.breathing?.depth ?? 1) * (1 + ex * 0.65) + sighWave * 0.85, 0.1, 2.2);
    const breathWave = Math.sin(elapsedSeconds * rateHz * Math.PI * 2) * breathDepth;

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
      blinkDur = 0.16;
    }
    let autoBlink = 0;
    if (blinkDur > 0) {
      blinkDur = Math.max(0, blinkDur - dt);
      autoBlink = Math.sin((1 - blinkDur / 0.16) * Math.PI);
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
    const motionAmp = clamp(state.motionIntensity ?? 1, 0.25, 2.0);
    const t = elapsedSeconds * rhythmMul + phaseOff;
    let isLying = false;

    if (!ctx.hasStaticPose || loop !== 'pose-static') {
      resetBodyBonesForLoop();
      if (loop === 'idle' || loop === 'talking') {
        const loco = state.locomotion;
        const turnInPlace = loop === 'idle' && Math.abs(loco?.angularVelRadPerSec ?? 0) > 0.28;
        const settling = loop === 'idle' && gaitTracker.moveBlend > 0.04;
        if (turnInPlace || settling) {
          const gait = stepGaitAndEvaluate(gaitTracker, dt, 'idle', loco, breathWave, rollL, rollR);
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
          const shift = Math.sin(t * 0.42) * 0.035;
          const sway = Math.sin(t * 0.84 - 0.35) * 0.024;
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
            Math.sin(t * 0.52 - 0.3) * 0.055,
            sway * 0.75,
          );
          if (loop === 'talking') {
            addLocalEuler('rUpperArm', -0.24 + Math.sin(t * 2.3) * 0.09, -0.08, 0.34);
            addLocalEuler('rForearm', -0.62 + Math.cos(t * 2.7) * 0.14, 0.25, 0.08);
            addLocalEuler('lUpperArm', -0.16 + Math.cos(t * 1.9) * 0.07, 0.06, -0.34);
            addLocalEuler('lForearm', -0.48 + Math.sin(t * 2.1) * 0.11, -0.2, -0.08);
          } else {
            addLocalEuler('lUpperArm', 0.04 + sway * 0.18, 0.04, -rollL - breathWave * 0.014);
            addLocalEuler('rUpperArm', 0.04 - sway * 0.18, -0.04, rollR + breathWave * 0.014);
            swingForearm(6, 1, 0, breathWave);
            swingForearm(10, -1, 0, breathWave);
          }
        }
      } else if (loop === 'walk' || loop === 'run') {
        if (ctx.roomStride) gaitTracker.phaseRad = ctx.roomStride.phase;
        const gait = stepGaitAndEvaluate(gaitTracker, dt, loop, state.locomotion, breathWave, rollL, rollR);
        bones[0]!.position.x += gait.hipOffset[0];
        bones[0]!.position.y += gait.hipOffset[1];
        applyGait(gait);
        const armSwingL = -(gait.bones.lUpperArm?.[0] ?? 0);
        const armSwingR = -(gait.bones.rUpperArm?.[0] ?? 0);
        swingForearm(6, 1, armSwingL, breathWave);
        swingForearm(10, -1, armSwingR, breathWave);
        if (gaitTracker.runMix > 0.05) {
          addLocalEuler('lForearm', -0.44 * gaitTracker.runMix, 0, 0);
          addLocalEuler('rForearm', -0.44 * gaitTracker.runMix, 0, 0);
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
      } else if (loop === 'turn') {
        const tw = Math.sin(t * 2.1) * motionAmp;
        const step = Math.max(0, Math.sin(t * 4.2));
        addLocalEuler('hips', 0.02, tw * 0.28, tw * 0.04);
        addLocalEuler('spine', breathWave * 0.015, tw * 0.12, -tw * 0.04);
        addLocalEuler('chest', -breathWave * 0.02, -tw * 0.16, 0);
        addLocalEuler('head', -0.02, -tw * 0.14, 0);
        addLocalEuler('lThigh', -0.14 * Math.max(0, tw) * step, tw * 0.16, 0.06);
        addLocalEuler('rThigh', -0.14 * Math.max(0, -tw) * step, tw * 0.16, -0.06);
        addLocalEuler('lShin', 0.24 * Math.max(0, tw) * step, 0, 0);
        addLocalEuler('rShin', 0.24 * Math.max(0, -tw) * step, 0, 0);
        addLocalEuler('lUpperArm', 0.06, 0, -0.44);
        addLocalEuler('rUpperArm', 0.06, 0, 0.44);
      } else if (loop === 'lounging') {
        const relax = Math.sin(t * 0.55) * 0.03 * motionAmp;
        bones[0]!.position.y = restWorldPositions[0]!.y - 0.34;
        addLocalEuler('hips', -0.24, relax * 0.5, relax * 0.4);
        addLocalEuler('spine', -0.12 + breathWave * 0.015, 0, -relax * 0.5);
        addLocalEuler('chest', -0.16 - breathWave * 0.02, 0.05, 0);
        addLocalEuler('head', 0.12, Math.sin(t * 0.42) * 0.08, relax);
        addLocalEuler('lThigh', -1.24, 0.14, 0.18);
        addLocalEuler('rThigh', -1.12, -0.18, -0.22);
        addLocalEuler('lShin', 1.15, 0, 0);
        addLocalEuler('rShin', 1.38, 0, 0);
        addLocalEuler('lUpperArm', -0.18, 0.12, -0.58);
        addLocalEuler('rUpperArm', -0.26, -0.1, 0.54);
        addLocalEuler('lForearm', -0.52, -0.15, 0);
        addLocalEuler('rForearm', -0.68, 0.18, 0);
      } else if (loop === 'sleeping') {
        isLying = true;
        bones[0]!.position.y = 0.15;
        addLocalEuler('hips', -1.48, 0, 0.06 * Math.sin(t * 0.2));
        addLocalEuler('spine', -0.04 + breathWave * 0.024 * motionAmp, 0, 0);
        addLocalEuler('chest', -0.04 - breathWave * 0.034 * motionAmp, 0, 0);
        addLocalEuler('neck', 0.12, 0.06, 0);
        addLocalEuler('head', 0.1, 0.12 + Math.sin(t * 0.25) * 0.04, 0.05);
        addLocalEuler('lUpperArm', 0.08, 0.1, -0.52);
        addLocalEuler('rUpperArm', -0.12, -0.14, 0.48);
        addLocalEuler('lForearm', -0.32, 0, 0);
        addLocalEuler('rForearm', -0.58, 0.2, 0);
      } else if (loop === 'cooking') {
        const stir = Math.sin(t * 3.1) * motionAmp;
        const circle = Math.cos(t * 3.1) * motionAmp;
        addLocalEuler('hips', 0.04, stir * 0.03, 0);
        addLocalEuler('spine', 0.07 + breathWave * 0.015, -0.06 + stir * 0.025, 0);
        addLocalEuler('chest', 0.05 - breathWave * 0.02, -0.06, 0);
        addLocalEuler('head', 0.22, -0.08, 0);
        addLocalEuler('rUpperArm', -0.58 + stir * 0.12, -0.18 + circle * 0.1, 0.28 + circle * 0.1);
        addLocalEuler('rForearm', -1.08 + Math.sin(t * 6.2) * 0.06, 0.35, 0.15);
        addLocalEuler('lUpperArm', -0.32, 0.14, -0.44);
        addLocalEuler('lForearm', -0.78, -0.22, 0);
      } else if (loop === 'flirting') {
        const sway = Math.sin(t * 1.15) * motionAmp;
        addLocalEuler('hips', 0.03, sway * 0.08, sway * 0.085);
        addLocalEuler('spine', breathWave * 0.015, -sway * 0.05, -sway * 0.06);
        addLocalEuler('chest', -breathWave * 0.022, sway * 0.04, -sway * 0.03);
        addLocalEuler('neck', 0.04, 0.08 + sway * 0.05, 0.06);
        addLocalEuler('head', -0.04, 0.1 + sway * 0.06, 0.1);
        addLocalEuler('rUpperArm', -0.42 + Math.sin(t * 1.4) * 0.06, -0.26, 0.32);
        addLocalEuler('rForearm', -1.28 + Math.cos(t * 1.4) * 0.08, 0.32, 0.12);
        addLocalEuler('lUpperArm', 0.06, 0, -0.46);
        addLocalEuler('lThigh', -0.05, 0.04, 0.08);
        addLocalEuler('rThigh', 0.04, -0.04, -0.08);
      } else if (loop === 'hugging') {
        const breatheHug = Math.sin(t * 1.3) * 0.04 * motionAmp;
        addLocalEuler('hips', -0.02, 0, 0);
        addLocalEuler('spine', 0.09 + breathWave * 0.014, 0, 0);
        addLocalEuler('chest', 0.08 - breathWave * 0.02, breatheHug, 0);
        addLocalEuler('head', 0.06, 0.18, -0.08);
        addLocalEuler('lUpperArm', -0.82 - breatheHug, 0.34, -0.22);
        addLocalEuler('rUpperArm', -0.86 - breatheHug, -0.34, 0.22);
        addLocalEuler('lForearm', -1.18, -0.42, -0.18);
        addLocalEuler('rForearm', -1.18, 0.42, 0.18);
      } else if (loop === 'dance') {
        // Fluid figure-8 hip sway, torso groove, expressive shoulder roll, gentle knee bounce & alternating arms
        const b1 = t * 2.2;
        const swayX = Math.sin(b1);
        const bounce = 0.5 - 0.5 * Math.cos(b1 * 2);
        bones[0]!.position.y = restWorldPositions[0]!.y - 0.035 - bounce * 0.045;
        addLocalEuler('hips', -0.04 + bounce * 0.06, swayX * 0.16, swayX * 0.11);
        addLocalEuler('spine', 0.05 + breathWave * 0.015, -swayX * 0.1, -swayX * 0.08);
        addLocalEuler('chest', -0.06 * bounce - breathWave * 0.02, swayX * 0.14, Math.cos(b1) * 0.07);
        addLocalEuler('neck', 0.03, -swayX * 0.08, -Math.cos(b1) * 0.05);
        addLocalEuler('head', -0.04 + bounce * 0.05, Math.sin(b1 * 0.5) * 0.1, Math.cos(b1) * 0.08);
        addLocalEuler('lThigh', -0.16 - bounce * 0.18, 0.06, 0.08 + swayX * 0.04);
        addLocalEuler('rThigh', -0.16 - bounce * 0.18, -0.06, -0.08 + swayX * 0.04);
        addLocalEuler('lShin', 0.26 + bounce * 0.28, 0, 0);
        addLocalEuler('rShin', 0.26 + bounce * 0.28, 0, 0);
        addLocalEuler('lShoulder', 0, 0, Math.sin(b1) * 0.09);
        addLocalEuler('rShoulder', 0, 0, Math.sin(b1) * 0.09);
        addLocalEuler('lUpperArm', -0.32 - Math.sin(b1) * 0.26, 0.14, -0.24 + Math.cos(b1) * 0.14);
        addLocalEuler('rUpperArm', -0.32 + Math.sin(b1) * 0.26, -0.14, 0.24 + Math.cos(b1) * 0.14);
        addLocalEuler('lForearm', -0.78 - Math.cos(b1) * 0.26, -0.25, 0);
        addLocalEuler('rForearm', -0.78 + Math.cos(b1) * 0.26, 0.25, 0);
      } else if (loop === 'seated') {
        const settle = Math.sin(t * 0.65) * 0.025;
        bones[0]!.position.y = restWorldPositions[0]!.y - 0.36;
        addLocalEuler('hips', -0.08, 0, settle * 0.4);
        addLocalEuler('spine', 0.06 + breathWave * 0.016, 0, -settle * 0.4);
        addLocalEuler('chest', -0.04 - breathWave * 0.022, Math.sin(t * 0.45) * 0.025, 0);
        addLocalEuler('head', -breathWave * 0.01, Math.sin(t * 0.5) * 0.05, settle);
        addLocalEuler('lThigh', -1.42, 0.08, 0.08);
        addLocalEuler('rThigh', -1.42, -0.08, -0.08);
        addLocalEuler('lShin', 1.46, 0, 0);
        addLocalEuler('rShin', 1.46, 0, 0);
        addLocalEuler('lUpperArm', -0.18, 0.06, -0.44);
        addLocalEuler('rUpperArm', -0.18, -0.06, 0.44);
        addLocalEuler('lForearm', -0.72, -0.24, 0);
        addLocalEuler('rForearm', -0.72, 0.24, 0);
      } else if (loop === 'lying') {
        isLying = true;
        bones[0]!.position.y = 0.16;
        addLocalEuler('hips', -1.46, 0, 0);
        addLocalEuler('spine', -0.06 + breathWave * 0.016, 0, 0);
        addLocalEuler('chest', -0.06 - breathWave * 0.024, 0, 0);
        addLocalEuler('neck', 0.18, 0, 0);
        addLocalEuler('head', 0.16, Math.sin(t * 0.5) * 0.07, 0);
        addLocalEuler('lUpperArm', 0.06, 0, -0.46);
        addLocalEuler('rUpperArm', 0.06, 0, 0.46);
        addLocalEuler('lForearm', -0.24, 0, 0);
        addLocalEuler('rForearm', -0.24, 0, 0);
      } else if (loop === 'kneeling') {
        const sway = Math.sin(t * 0.72) * 0.03;
        bones[0]!.position.y = restWorldPositions[0]!.y - 0.38;
        addLocalEuler('hips', 0.08, 0, sway * 0.5);
        addLocalEuler('spine', 0.04 + breathWave * 0.016, 0, -sway * 0.4);
        addLocalEuler('chest', -breathWave * 0.02, sway * 0.3, 0);
        addLocalEuler('head', 0.03 - breathWave * 0.01, Math.sin(t * 0.55) * 0.04, sway * 0.6);
        addLocalEuler('lThigh', -0.28, 0.08, 0.08);
        addLocalEuler('rThigh', -0.28, -0.08, -0.08);
        addLocalEuler('lShin', 2.05, 0, 0);
        addLocalEuler('rShin', 2.05, 0, 0);
        addLocalEuler('lFoot', 0.45, 0, 0);
        addLocalEuler('rFoot', 0.45, 0, 0);
        addLocalEuler('lUpperArm', 0.04, 0, -0.48);
        addLocalEuler('rUpperArm', 0.04, 0, 0.48);
        addLocalEuler('lForearm', -0.22, -0.12, 0);
        addLocalEuler('rForearm', -0.22, 0.12, 0);
      } else if (loop === 'standing-wide') {
        const sway = Math.sin(t * 0.55) * 0.018;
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
        addLocalEuler('hips', -1.18, 0, 0);
        addLocalEuler('spine', 0.26 + breathWave * 0.014, 0, 0);
        addLocalEuler('chest', 0.22 - breathWave * 0.02, 0, 0);
        addLocalEuler('neck', -0.14, 0, 0);
        addLocalEuler('head', -0.12, Math.sin(t * 0.45) * 0.04, 0);
        addLocalEuler('lThigh', -0.82, 0.2, 0.42);
        addLocalEuler('rThigh', -0.82, -0.2, -0.42);
        addLocalEuler('lShin', 1.32, 0, 0);
        addLocalEuler('rShin', 1.32, 0, 0);
        addLocalEuler('lUpperArm', -0.22, 0.08, -0.56);
        addLocalEuler('rUpperArm', -0.22, -0.08, 0.56);
        addLocalEuler('lForearm', -0.62, 0, 0);
        addLocalEuler('rForearm', -0.62, 0, 0);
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
        const lean = 0.24 + Math.sin(t * 0.8) * 0.035;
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
          const sipLift = 0.5 + 0.5 * Math.sin(t * 1.8);
          addLocalEuler('rUpperArm', -0.55 - sipLift * 0.35, -0.25, -0.18);
          addLocalEuler('rForearm', -1.15 - sipLift * 0.4, 0.45, 0.12);
        }
      } else if (loop === 'reaching') {
        const reach = 0.5 + 0.5 * Math.sin(t * 1.4);
        addLocalEuler('spine', 0.08 * reach, -0.18 * reach, 0);
        addLocalEuler('chest', 0.06 * reach, -0.15 * reach, 0);
        addLocalEuler('rShoulder', 0, 0, -0.16 * reach);
        addLocalEuler('rUpperArm', -1.25 * reach - 0.25, -0.25, -0.18);
        addLocalEuler('rForearm', -0.25 - 0.15 * (1 - reach), 0, 0);
        addLocalEuler('lUpperArm', 0.06, 0, -0.48);
      } else if (loop === 'stretching') {
        const st = 0.5 + 0.5 * Math.sin(t * 1.1);
        addLocalEuler('spine', -0.1 * st, 0, Math.sin(t * 0.55) * 0.08);
        addLocalEuler('chest', -0.12 * st - breathWave * 0.025, 0, 0);
        addLocalEuler('head', -0.12 * st, 0, 0);
        addLocalEuler('lShoulder', 0, 0, 0.22 * st);
        addLocalEuler('rShoulder', 0, 0, -0.22 * st);
        addLocalEuler('lUpperArm', -1.55 * st - 0.1, 0, 0.26 * (1 - st) + 0.16);
        addLocalEuler('rUpperArm', -1.55 * st - 0.1, 0, -0.26 * (1 - st) - 0.16);
        addLocalEuler('lForearm', -0.35 * st, 0, 0);
        addLocalEuler('rForearm', -0.35 * st, 0, 0);
      } else if (loop === 'exercise') {
        const sq = 0.5 - 0.5 * Math.cos(t * 2.5);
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
        bones[0]!.position.y = restWorldPositions[0]!.y + 0.14 + bob;
        addLocalEuler('hips', 0.08 + trot * 0.04, trot * 0.05, 0);
        addLocalEuler('spine', -0.06 + breathWave * 0.015, -trot * 0.05, 0);
        addLocalEuler('chest', 0.05 - breathWave * 0.02, trot * 0.04, 0);
        addLocalEuler('lUpperArm', -0.18 + trot * 0.16, 0.05, -0.22);
        addLocalEuler('rUpperArm', -0.18 - trot * 0.16, -0.05, 0.22);
        addLocalEuler('lForearm', -0.42, 0, 0);
        addLocalEuler('rForearm', -0.42, 0, 0);
      } else if (loop === 'serpentine-slither') {
        const wave = Math.sin(t * 3.8) * motionAmp;
        bones[0]!.position.y = restWorldPositions[0]!.y - 0.22 + Math.abs(wave) * 0.02;
        addLocalEuler('hips', 0.04, wave * 0.18, -wave * 0.06);
        addLocalEuler('spine', 0.04 + breathWave * 0.015, -wave * 0.12, wave * 0.06);
        addLocalEuler('chest', -0.04 - breathWave * 0.02, wave * 0.08, 0);
        addLocalEuler('head', -0.04, -wave * 0.06, 0);
        addLocalEuler('lUpperArm', 0.04 + wave * 0.08, 0.06, -0.38);
        addLocalEuler('rUpperArm', 0.04 - wave * 0.08, -0.06, 0.38);
      } else if (loop === 'serpentine-coil') {
        const sway = Math.sin(t * 1.1) * motionAmp;
        bones[0]!.position.y = restWorldPositions[0]!.y - 0.26;
        addLocalEuler('hips', -0.04, sway * 0.06, 0);
        addLocalEuler('spine', 0.06 + breathWave * 0.016, sway * 0.04, 0);
        addLocalEuler('chest', -0.04 - breathWave * 0.02, 0, 0);
        addLocalEuler('lUpperArm', -0.22, 0.14, -0.42);
        addLocalEuler('rUpperArm', -0.22, -0.14, 0.42);
        addLocalEuler('lForearm', -0.58, -0.18, 0);
        addLocalEuler('rForearm', -0.58, 0.18, 0);
      } else if (loop === 'arachnid-skitter') {
        const sk = Math.sin(t * 6.5) * motionAmp;
        bones[0]!.position.y = restWorldPositions[0]!.y + 0.08 + Math.abs(sk) * 0.018;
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
      } else if (loop === 'tentacle-sway') {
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
    addLocalEuler('lShoulder', 0, 0, breathWave * 0.024);
    addLocalEuler('rShoulder', 0, 0, -breathWave * 0.024);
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

    if (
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
    // Floor grounding clamp so feet/toes stay grounded in dynamic upright/squatting loops
    ctx.root.updateMatrixWorld(true);
    if (!isLying && (!ctx.hasStaticPose || loop !== 'pose-static')) {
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
      if (!ctx.roomStride && lowY < floor - 0.008) {
        bones[0]!.position.y += floor - lowY;
        ctx.root.updateMatrixWorld(true);
      }
    }

    const solveArmSide = (side: 'l' | 'r', targetWorld: THREE.Vector3, alignPropAxis?: THREE.Vector3): boolean => {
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
      const poleDir =
        ctx.lowPushup && loop === 'pose-static'
          ? new THREE.Vector3(side === 'l' ? 0.54 : -0.54, 0, -1).normalize()
          : new THREE.Vector3(side === 'l' ? 0.48 : -0.48, -0.78, -0.35).normalize();
      // The elbow pole follows the actor through the room, including the
      // final reach after the walk has stopped.
      if (
        fitHandReach ||
        (loop === 'all-fours' && supportLift > 0) ||
        (ctx.lowPushup && loop === 'pose-static') ||
        ctx.roomStride ||
        ctx.groundShoes ||
        ctx.garmentBend
      )
        poleDir.transformDirection(ctx.root.matrixWorld);
      solveTwoBoneArmIK(shWorld, targetWorld, upperLen, lowerLen, poleDir, tmpElbow);
      aimBoneWorld(shIdx, ctx.restWorldDirs[shIdx] ?? null, tmpElbow.clone().sub(shWorld), weight);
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
    const armIkActiveR = rightTarget ? solveArmSide('r', rightTarget, ctx.propAxisWorld) : false;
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
    loopTransitionRemain = loop !== prevBodyLoop ? 0.22 : Math.max(0, loopTransitionRemain - dt);
    prevBodyLoop = loop;
    const filterRate = loopTransitionRemain > 0 ? 7.5 : 14;
    const blendAlpha = !initialized || dt <= 0 ? 1 : inspectionPose ? clamp(dt * 12, 0.15, 1) : clamp(1 - Math.exp(-dt * filterRate), 0.12, 1);
    if (!initialized || dt <= 0) {
      smoothHipPos.copy(bones[0]!.position);
    } else {
      smoothHipPos.lerp(bones[0]!.position, clamp(1 - Math.exp(-dt * (loopTransitionRemain > 0 ? 8 : 12)), 0.12, 1));
      bones[0]!.position.copy(smoothHipPos);
    }
    initialized = true;
    for (let i = 0; i < bones.length; i++) {
      smoothBoneQuats[i]!.slerp(bones[i]!.quaternion, blendAlpha);
      bones[i]!.quaternion.copy(smoothBoneQuats[i]!);
    }
    // Act only on the filtered pose. Leave a supporting or targeted hand in
    // control and transfer ownership continuously during a gesture.
    const free = !ctx.lowPushup && !fitHandReach && loop !== 'all-fours';
    const freeL = armIkActiveL ? 1 - clamp(ctx.leftHandIkWeight ?? 1, 0, 1) : 1;
    const freeR = armIkActiveR ? 1 - clamp(ctx.rightHandIkWeight ?? 1, 0, 1) : 1;
    if (free) opts.clearance?.apply(freeL, freeR);
    applyFingerChain('l', leftPose, state.leftFingerCurl ?? 0, state.leftFingerSpread ?? 0, ctx.propDiameterMm, blendAlpha);
    applyFingerChain('r', rightPose, state.rightFingerCurl ?? 0, state.rightFingerSpread ?? 0, ctx.propDiameterMm, blendAlpha);
    // Rotate the whole filtered pose as one unit. Interpolating this
    // correction into the local hip target can twist the skin in transit.
    // First unfold the trunk. Only shift weight onto the arms once it
    // approaches horizontal, instead of pitching a still-folded pelvis.
    const push = ctx.lowPushup && loop === 'pose-static';
    const load = push ? THREE.MathUtils.smoothstep(Math.abs(smoothBoneQuats[0]!.x), 0.57, 0.65) : 0;
    pushPitch += (load * 0.12 - pushPitch) * blendAlpha;
    if (Math.abs(pushPitch) > 1e-6) bones[0]!.rotateX(pushPitch);
    ctx.root.updateMatrixWorld(true);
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
        ctx.root.updateMatrixWorld(true);
      }
      for (const { thigh, shin, ankle, target, upper, lower, hip, foot } of targets) {
        if (!braced) hip.y += shift;
        const direction = new THREE.Vector3(0, 0, 1).applyAxisAngle(turnAxis, foot.yaw * 0.5).applyQuaternion(rootYaw);
        const knee = solveTwoBoneArmIK(hip, target, upper, lower, direction);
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

    // The planted stance can shift the hips after smoothing. Resolve the
    // constrained hand against the final shoulder position in the same frame.
    // A changing trunk pitch also moves the shoulder under an authored
    // world-space target. Resolve it again before fitting the free hand.
    if (braced) ctx.fitChest?.(breathWave);
    const pitched = Math.abs(pushPitch) > 1e-6;
    if ((fitHandReach || pitched || braced) && rightTarget) solveArmSide('r', rightTarget, ctx.propAxisWorld);
    if ((pitched || braced) && ctx.leftHandIkTargetWorld) solveArmSide('l', ctx.leftHandIkTargetWorld);
    const pushup = ctx.lowPushup && loop === 'pose-static' && !ctx.roomStride;
    if (braced || pushup) {
      // Work from the final, filtered pose. A toe pad and a palm pad have
      // different thicknesses, and the two toes can sit at different heights.
      const root = ctx.root.matrixWorld;
      const yaw = ctx.root.getWorldQuaternion(new THREE.Quaternion());
      const toeY = (name: string) => bones[boneByName.get(name) ?? -1]?.matrixWorld.elements[13] ?? Infinity;
      const floor = Math.min(toeY('lToe'), toeY('rToe')) - 0.035;
      for (const side of ['l', 'r'] as const) {
        if (side === 'l' ? ctx.leftHandIkTargetWorld : rightTarget) continue;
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
        if (braced) {
          // The rib cage scales nonuniformly as the actor breathes. Solve in
          // clavicle coordinates so that the scale cannot displace a planted palm.
          const upper = bones[shoulder]!,
            lower = bones[boneByName.get(side + 'Forearm') ?? -1];
          if (!upper.parent || !lower) continue;
          const end = upper.parent.worldToLocal(target.clone());
          const pole = new THREE.Vector3(sign * 0.48, -0.78, -0.35)
            .applyQuaternion(yaw)
            .transformDirection(new THREE.Matrix4().copy(upper.parent.matrixWorld).invert());
          const elbow = solveTwoBoneArmIK(upper.position, end, lower.position.length(), bones[wrist]!.position.length(), pole, tmpElbow);
          upper.quaternion.setFromUnitVectors(ctx.restWorldDirs[shoulder]!, tmpLocalDir.subVectors(elbow, upper.position).normalize());
          const forearmDir = tmpLocalDir.subVectors(end, elbow).normalize().applyQuaternion(tmpParentQ.copy(upper.quaternion).invert());
          lower.quaternion.setFromUnitVectors(ctx.restWorldDirs[boneByName.get(side + 'Forearm')!]!, forearmDir);
          upper.updateMatrixWorld(true);
        } else if (!solveArmSide(side, target)) continue;
        if (pushup && (side === 'l' ? leftPose : rightPose) === 'relaxed') applyFingerChain(side, 'open', 0, 0, 0);
        const hand = bones[wrist]!;
        const rest = palms[side];
        if (rest && hand.parent) {
          hand.quaternion.copy(hand.parent.getWorldQuaternion(tmpParentQ).invert()).multiply(yaw).multiply(rest);
          hand.updateMatrixWorld(true);
        }
      }
    }
    if (free) opts.swingClearance?.guide(freeL, freeR);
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
      braceFit,
      breathWave,
      breathRateBpm: baseRate,
      breathDepth,
      sighActive: sighWave > 0.05,
      armIkActiveR,
      armIkActiveL,
      gripLoadL: gripLoadOf(leftPose, state.leftFingerCurl ?? 0),
      gripLoadR: gripLoadOf(rightPose, state.rightFingerCurl ?? 0),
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

  return { setAnimationState, capturePose, update };
}
