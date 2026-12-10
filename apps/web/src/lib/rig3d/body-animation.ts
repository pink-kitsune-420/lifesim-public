import * as THREE from 'three';
import { clampBoneRotation } from './anatomy-physiology';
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
      spec = { thumb: [0.52, 0.45, -0.3], index: [0.04, 0.04, 0.1], middle: [0.88, 0.92, 0], ring: [0.92, 0.94, 0], pinky: [0.92, 0.94, 0] };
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
      spec = { thumb: [0.58, 0.54, -0.4], index: [0.04, 0.04, 0.48], middle: [0.04, 0.04, -0.35], ring: [0.92, 0.95, 0], pinky: [0.92, 0.95, 0] };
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

export function createBodyAnimationController(opts: { bones: THREE.Bone[]; restWorldPositions: THREE.Vector3[]; parents: number[] }) {
  const { bones, restWorldPositions, parents } = opts;
  const boneByName = new Map<string, number>();
  bones.forEach((b, i) => boneByName.set(b.name, i));

  const handAxisCache = new Map<string, { flexAxis: THREE.Vector3; spreadAxis: THREE.Vector3 }>();
  const setupFingerAxes = (side: 'l' | 'r') => {
    const handIdx = boneByName.get(`${side}Hand`);
    const idx1 = boneByName.get(`${side}Index1`);
    const pky1 = boneByName.get(`${side}Pinky1`);
    if (handIdx === undefined || idx1 === undefined || pky1 === undefined) return;
    const acrossHand = restWorldPositions[pky1]!.clone().sub(restWorldPositions[idx1]!).normalize();
    const fwdHand = restWorldPositions[idx1]!.clone().sub(restWorldPositions[handIdx]!).normalize();
    const palmNormal = new THREE.Vector3().crossVectors(fwdHand, acrossHand).normalize();
    if (side === 'l') palmNormal.negate();

    for (const fname of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) {
      const b1 = boneByName.get(`${side}${fname}1`);
      const b2 = boneByName.get(`${side}${fname}2`);
      if (b1 === undefined || b2 === undefined) continue;
      const fDir = restWorldPositions[b2]!.clone().sub(restWorldPositions[b1]!).normalize();
      const spreadAxis = palmNormal.clone();
      const flexAxis =
        fname === 'Thumb'
          ? acrossHand
              .clone()
              .multiplyScalar(side === 'l' ? -1 : 1)
              .addScaledVector(palmNormal, 0.55)
              .normalize()
          : new THREE.Vector3().crossVectors(fDir, palmNormal).normalize();
      if (fname !== 'Thumb' && flexAxis.dot(acrossHand) * (side === 'l' ? 1 : -1) < 0) {
        flexAxis.negate();
      }
      handAxisCache.set(`${side}${fname}1`, { flexAxis, spreadAxis });
      handAxisCache.set(`${side}${fname}2`, { flexAxis, spreadAxis });
    }
  };
  setupFingerAxes('l');
  setupFingerAxes('r');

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

  const setAnimationState = (next: Partial<FullAnimationInput>) => {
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

  const applyFingerChain = (side: 'l' | 'r', poseId: HandPoseId, curlOv: number, spreadOv: number, propDiamMm: number) => {
    const spec = resolveHandFingerSpec(poseId, curlOv, spreadOv, propDiamMm);
    const rows: ['Thumb' | 'Index' | 'Middle' | 'Ring' | 'Pinky', [number, number, number]][] = [
      ['Thumb', spec.thumb],
      ['Index', spec.index],
      ['Middle', spec.middle],
      ['Ring', spec.ring],
      ['Pinky', spec.pinky],
    ];
    for (const [fname, [c1, c2, sp]] of rows) {
      const b1Idx = boneByName.get(`${side}${fname}1`);
      const b2Idx = boneByName.get(`${side}${fname}2`);
      const ax1 = handAxisCache.get(`${side}${fname}1`);
      const ax2 = handAxisCache.get(`${side}${fname}2`);
      if (b1Idx !== undefined && ax1) {
        const qFlex = new THREE.Quaternion().setFromAxisAngle(ax1.flexAxis, c1 * (fname === 'Thumb' ? 0.95 : 1.38));
        const qSpread = new THREE.Quaternion().setFromAxisAngle(ax1.spreadAxis, sp * 0.24);
        bones[b1Idx]!.quaternion.copy(qSpread).multiply(qFlex);
      }
      if (b2Idx !== undefined && ax2) {
        bones[b2Idx]!.quaternion.setFromAxisAngle(ax2.flexAxis, c2 * (fname === 'Thumb' ? 1.05 : 1.48));
      }
    }
  };

  let initialized = false;

  const update = (
    dtSeconds: number,
    elapsedSeconds: number,
    ctx: {
      root: THREE.Group;
      restWorldDirs: (THREE.Vector3 | null)[];
      hasStaticPose: boolean;
      expression: string;
      oralAction: string;
      oralFrame?: OralFrameResult | null;
      pelvisPitchOffset?: number;
      pelvisThrustZ?: number;
      speaking: boolean;
      propActive: boolean;
      propHandHeld: boolean;
      propDiameterMm: number;
      propHandTargetWorld?: THREE.Vector3;
      propAxisWorld?: THREE.Vector3;
      leftHandIkTargetWorld?: THREE.Vector3 | null;
      rightHandIkTargetWorld?: THREE.Vector3 | null;
      leftHandIkPose?: HandPoseId;
      rightHandIkPose?: HandPoseId;
      lookAtTargetWorld?: THREE.Vector3 | null;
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
    const baseRate = state.breathing?.rateBpm ?? (loop === 'exercise' || loop === 'dance' ? 26 : loop === 'walk' ? 18 : 14);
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

    const savedRotations = bones.map((b) => b.quaternion.clone());
    const savedHipY = bones[0]!.position.y;

    const resetBodyBonesForLoop = () => {
      for (let i = 0; i < bones.length; i++) bones[i]!.quaternion.identity();
      bones[0]!.position.copy(restWorldPositions[0]!);
    };

    const rhythmMul = state.naturalRhythm ? 1 + 0.08 * Math.sin(elapsedSeconds * 0.55) : 1;
    const t = elapsedSeconds * rhythmMul;
    let isLying = false;

    if (!ctx.hasStaticPose || loop !== 'pose-static') {
      resetBodyBonesForLoop();
      if (loop === 'idle' || loop === 'talking') {
        // Balanced upright contrapposto stance: subtle yaw/roll shift without forward pitch offset
        const shift = Math.sin(t * 0.42) * 0.035;
        const sway = Math.sin(t * 0.84 - 0.35) * 0.024;
        addLocalEuler('hips', 0, shift, sway * 0.6);
        addLocalEuler('spine', breathWave * 0.015, -shift * 0.45, -sway * 0.65);
        addLocalEuler('chest', -breathWave * 0.024, Math.sin(t * 0.42 - 0.4) * 0.02, -sway * 0.35);
        addLocalEuler('neck', breathWave * 0.012 + (ctx.speaking ? Math.sin(t * 2.6) * 0.04 : 0), Math.sin(t * 0.65) * 0.045, 0);
        addLocalEuler('head', -breathWave * 0.01 + (ctx.speaking ? Math.cos(t * 3.1) * 0.05 : 0), Math.sin(t * 0.52 - 0.3) * 0.055, sway * 0.75);
        if (loop === 'talking') {
          addLocalEuler('rUpperArm', -0.24 + Math.sin(t * 2.3) * 0.09, -0.08, 0.34);
          addLocalEuler('rForearm', -0.62 + Math.cos(t * 2.7) * 0.14, 0.25, 0.08);
          addLocalEuler('lUpperArm', -0.16 + Math.cos(t * 1.9) * 0.07, 0.06, -0.34);
          addLocalEuler('lForearm', -0.48 + Math.sin(t * 2.1) * 0.11, -0.2, -0.08);
        } else {
          addLocalEuler('lUpperArm', 0.04 + sway * 0.18, 0.04, -0.52 - breathWave * 0.014);
          addLocalEuler('rUpperArm', 0.04 - sway * 0.18, -0.04, 0.52 + breathWave * 0.014);
          addLocalEuler('lForearm', -0.16 - breathWave * 0.015, -0.08, -0.05);
          addLocalEuler('rForearm', -0.16 - breathWave * 0.015, 0.08, 0.05);
        }
      } else if (loop === 'walk') {
        // Multi-harmonic bipedal gait cycle with contrapposto counter-rotation, knee swing, ankle toe-off & natural arm swing
        const g = t * 3.4;
        const stepSin = Math.sin(g);
        const stepCos = Math.cos(g);
        const doubleBounce = Math.abs(Math.cos(g));
        bones[0]!.position.y = restWorldPositions[0]!.y - 0.032 + doubleBounce * 0.028;
        addLocalEuler('hips', 0.04, -stepSin * 0.1, stepCos * 0.055);
        addLocalEuler('spine', 0.04 + breathWave * 0.015, stepSin * 0.09, -stepCos * 0.04);
        addLocalEuler('chest', -0.02 - breathWave * 0.02, stepSin * 0.12, -stepCos * 0.03);
        addLocalEuler('neck', 0.02, -stepSin * 0.08, 0);
        addLocalEuler('head', -0.02, -stepSin * 0.07, stepCos * 0.02);

        const lSwing = stepSin;
        const rSwing = -stepSin;
        addLocalEuler('lThigh', -lSwing * 0.42 - 0.04, 0, 0.03);
        addLocalEuler('rThigh', -rSwing * 0.42 - 0.04, 0, -0.03);
        addLocalEuler('lShin', clamp(0.18 + (stepCos > 0 ? stepCos : 0) * 0.68, 0.05, 0.95), 0, 0);
        addLocalEuler('rShin', clamp(0.18 + (stepCos < 0 ? -stepCos : 0) * 0.68, 0.05, 0.95), 0, 0);
        addLocalEuler('lFoot', -lSwing * 0.16 + 0.06, 0, 0);
        addLocalEuler('rFoot', -rSwing * 0.16 + 0.06, 0, 0);
        addLocalEuler('lToe', clamp(-lSwing * 0.35, -0.1, 0.45), 0, 0);
        addLocalEuler('rToe', clamp(-rSwing * 0.35, -0.1, 0.45), 0, 0);

        addLocalEuler('lUpperArm', lSwing * 0.38 + 0.03, 0.05, -0.48);
        addLocalEuler('rUpperArm', rSwing * 0.38 + 0.03, -0.05, 0.48);
        addLocalEuler('lForearm', -0.26 - Math.max(0, -lSwing) * 0.25, -0.08, 0);
        addLocalEuler('rForearm', -0.26 - Math.max(0, -rSwing) * 0.25, 0.08, 0);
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
        addLocalEuler('neck', -0.54, 0, 0);
        addLocalEuler('head', -0.44, 0, 0);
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
        addLocalEuler('hips', 0.06, 0.08, 0);
        addLocalEuler('spine', lean * 0.55, 0, 0);
        addLocalEuler('chest', lean * 0.45 - breathWave * 0.022, 0, 0);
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
      }
    } else if (ctx.hasStaticPose) {
      for (let i = 0; i < bones.length; i++) bones[i]!.quaternion.copy(savedRotations[i]!);
      bones[0]!.position.y = savedHipY;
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
      if (lowY < minRestFootY - 0.008) {
        bones[0]!.position.y += minRestFootY - lowY;
        ctx.root.updateMatrixWorld(true);
      }
    }

    const solveArmSide = (side: 'l' | 'r', targetWorld: THREE.Vector3, alignPropAxis?: THREE.Vector3): boolean => {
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
      const poleDir = new THREE.Vector3(side === 'l' ? 0.48 : -0.48, -0.78, -0.35).normalize();
      solveTwoBoneArmIK(shWorld, targetWorld, upperLen, lowerLen, poleDir, tmpElbow);
      aimBoneWorld(shIdx, ctx.restWorldDirs[shIdx] ?? null, tmpElbow.clone().sub(shWorld), 1);
      bones[elIdx]!.getWorldPosition(elWorld);
      aimBoneWorld(elIdx, ctx.restWorldDirs[elIdx] ?? null, targetWorld.clone().sub(elWorld), 1);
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
    applyFingerChain('l', leftPose, state.leftFingerCurl ?? 0, state.leftFingerSpread ?? 0, ctx.propDiameterMm);
    applyFingerChain('r', rightPose, state.rightFingerCurl ?? 0, state.rightFingerSpread ?? 0, ctx.propDiameterMm);

    const blendAlpha = !initialized || dt <= 0 ? 1 : clamp(dt * 12, 0.15, 1);
    if (!initialized || dt <= 0) {
      smoothHipPos.copy(bones[0]!.position);
    } else {
      smoothHipPos.lerp(bones[0]!.position, clamp(dt * 10, 0.12, 1));
      bones[0]!.position.copy(smoothHipPos);
    }
    initialized = true;
    for (let i = 0; i < bones.length; i++) {
      smoothBoneQuats[i]!.slerp(bones[i]!.quaternion, blendAlpha);
      bones[i]!.quaternion.copy(smoothBoneQuats[i]!);
    }
    ctx.root.updateMatrixWorld(true);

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

  return { setAnimationState, update };
}
