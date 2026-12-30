import * as THREE from 'three';
import { BUILTIN_POSES, resolveArtStyle, type ArtStyleRender, type RigPalette, type SkeletonPose } from '@lifesim/bundled';
import { createBodyAnimationController } from './body-animation';
import { createRigPoseRetargeter } from './rig-pose-retarget';
import { resolveStyleProfile } from './style-profile';
import { evaluateUniversalHumanSkeleton, type EvaluatedUniversalHuman } from './universal-human-data';
import type { FullAnimationInput, HumanoidJointKey, JointWorldMap, Rig3DInstance } from './rig3d-types';
import type { createArmClearance } from './arm-clearance';
import type { createFloorContacts } from './floor-contacts';

const EMPTY_BODY = new Float32Array(0);
const NOOP_CLEARANCE: ReturnType<typeof createArmClearance> = {
  sleeveSpan: () => 0,
  aroundWrist: () => {},
  refit: () => {},
  apply: () => {},
};
const NOOP_FLOOR_CONTACTS: ReturnType<typeof createFloorContacts> = {
  prepareLap: () => 0,
  seatHeight: () => 0,
  lapGap: () => Infinity,
  l: () => Infinity,
  r: () => Infinity,
  deskAngle: () => 0,
  toLeg: () => Infinity,
  knees: () => Infinity,
};

const CHILD_TARGET_MAP: Record<number, number> = {
  1: 2,
  2: 3,
  3: 4,
  5: 6,
  6: 7,
  7: 8,
  9: 10,
  10: 11,
  11: 12,
  13: 14,
  14: 15,
  16: 17,
  17: 18,
};

const JOINT_BONE_KEYS: readonly [HumanoidJointKey, string][] = [
  ['neck', 'neck'],
  ['head', 'head'],
  ['lShoulder', 'lUpperArm'],
  ['lElbow', 'lForearm'],
  ['lWrist', 'lHand'],
  ['rShoulder', 'rUpperArm'],
  ['rElbow', 'rForearm'],
  ['rWrist', 'rHand'],
  ['lHip', 'lThigh'],
  ['lKnee', 'lShin'],
  ['lAnkle', 'lFoot'],
  ['rHip', 'rThigh'],
  ['rKnee', 'rShin'],
  ['rAnkle', 'rFoot'],
];

/**
 * Lightweight 41-bone skeleton rig for figures that supply their own shell meshes (such as 3D anime chibis).
 * Skips MakeHuman vertex morphing, wardrobe, hair, eyes, oral rig, soft tissue, fluids, physiology, and skin contacts.
 */
export function buildSkeletonOnlyRig(pal: RigPalette, styleRender?: ArtStyleRender): Rig3DInstance & { skeleton: THREE.Skeleton } {
  const render = styleRender ?? resolveArtStyle().render;
  const profile = resolveStyleProfile(render);
  const evSkel = evaluateUniversalHumanSkeleton(pal, render, profile);
  const { asset, joints } = evSkel;
  const root = new THREE.Group();
  root.name = 'lifesim_skeleton_rig';

  const bones: THREE.Bone[] = [];
  const bonesByName: Record<string, THREE.Bone> = {};
  const restWorldPositions: THREE.Vector3[] = [];
  const restWorldDirs: (THREE.Vector3 | null)[] = [];
  for (let i = 0; i < asset.meta.boneNames.length; i++) {
    const b = new THREE.Bone();
    b.name = asset.meta.boneNames[i]!;
    bones.push(b);
    bonesByName[b.name] = b;
    restWorldPositions.push(new THREE.Vector3(joints[i * 3]!, joints[i * 3 + 1]!, joints[i * 3 + 2]!));
  }
  const parents = asset.meta.parentIndices;
  for (let i = 0; i < bones.length; i++) {
    const p = parents[i]!;
    if (p < 0) {
      bones[i]!.position.copy(restWorldPositions[i]!);
      root.add(bones[i]!);
    } else {
      bones[i]!.position.copy(restWorldPositions[i]!).sub(restWorldPositions[p]!);
      bones[p]!.add(bones[i]!);
    }
  }
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  skeleton.calculateInverses();

  for (let i = 0; i < bones.length; i++) {
    const childIdx = CHILD_TARGET_MAP[i];
    restWorldDirs.push(childIdx !== undefined ? restWorldPositions[childIdx]!.clone().sub(restWorldPositions[i]!).normalize() : null);
  }

  let matrixWorldTick = 1;
  let syncedMatrixWorldTick = 0;
  const ensureMatrixWorld = (force = false) => {
    if (force || syncedMatrixWorldTick !== matrixWorldTick) {
      root.updateMatrixWorld(true);
      syncedMatrixWorldTick = matrixWorldTick;
    }
  };

  let explicitBodyLoopSet = false;
  let lastPose: SkeletonPose | null = BUILTIN_POSES['studio-stand'] ?? null;
  let leftHandIk: THREE.Vector3 | null = null;
  let rightHandIk: THREE.Vector3 | null = null;

  const bodyController = createBodyAnimationController({
    motionStyle: pal.motionStyle,
    clearance: NOOP_CLEARANCE,
    handAxes: evSkel.handAxes,
    floorContacts: () => NOOP_FLOOR_CONTACTS,
    bones,
    restWorldPositions,
    parents,
    chestDepth: 0.11,
    armScale: pal.armScale,
    shoulderScale: pal.shoulderScale,
  });

  // `createRigPoseRetargeter` only reads `ev.asset` and `ev.bodyPos` (via `fittedHipDepth`).
  const evShim = { ...evSkel, bodyPos: EMPTY_BODY } as unknown as EvaluatedUniversalHuman;
  const { aimBoneToward, applyPose, applyJoints } = createRigPoseRetargeter({
    root,
    bones,
    parents,
    restWorldPositions,
    restWorldDirs,
    ev: evShim,
    pal,
    hideBipedalLegs: false,
    bodyController,
    clearance: NOOP_CLEARANCE,
    isExplicitBodyLoopSet: () => explicitBodyLoopSet,
    hasHandIkLeft: () => !!leftHandIk,
    hasHandIkRight: () => !!rightHandIk,
    onPoseApplied: (p) => {
      lastPose = p;
    },
    ensureMatrixWorld,
    markMatrixWorldDirty: () => {
      matrixWorldTick++;
    },
  });

  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const solveArmIk = (upperIdx: number, foreIdx: number, handIdx: number, targetWorld: THREE.Vector3) => {
    ensureMatrixWorld();
    const sPos = bones[upperIdx]!.getWorldPosition(tmpA);
    const l1 = Math.max(0.05, restWorldPositions[foreIdx]!.distanceTo(restWorldPositions[upperIdx]!));
    const l2 = Math.max(0.05, restWorldPositions[handIdx]!.distanceTo(restWorldPositions[foreIdx]!));
    const toTarget = tmpDir.copy(targetWorld).sub(sPos);
    const d = Math.max(0.02, Math.min(l1 + l2 - 0.004, toTarget.length()));
    toTarget.normalize();
    const cosA = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const pole = tmpB.set(0, -0.35, -1).normalize();
    const perp = pole.addScaledVector(toTarget, -pole.dot(toTarget));
    if (perp.lengthSq() < 1e-6) perp.set(0, -1, 0);
    perp.normalize();
    const upperDir = toTarget.clone().multiplyScalar(cosA).addScaledVector(perp, sinA).normalize();
    aimBoneToward(upperIdx, upperDir, 1);
    ensureMatrixWorld(true);
    const ePos = bones[foreIdx]!.getWorldPosition(tmpB);
    aimBoneToward(foreIdx, tmpDir.copy(targetWorld).sub(ePos).normalize(), 1);
    ensureMatrixWorld(true);
  };

  let simTime = 0;
  let headVisible = true;
  const rig: Rig3DInstance & { skeleton: THREE.Skeleton } = {
    kind: 'procedural',
    root,
    skeleton,
    applyPose: (pose) => {
      explicitBodyLoopSet = false;
      applyPose(pose);
    },
    applyJoints: (j, opts) => {
      explicitBodyLoopSet = false;
      return applyJoints(j, opts);
    },
    setAnimationState: (next: Partial<FullAnimationInput>) => {
      if (next.bodyLoop && next.bodyLoop !== 'pose-static') explicitBodyLoopSet = true;
      bodyController.setAnimationState(next);
    },
    setHandIkTarget: (side, worldPos) => {
      if (side === 'left') leftHandIk = worldPos ? worldPos.clone() : null;
      else rightHandIk = worldPos ? worldPos.clone() : null;
    },
    update: (dtSeconds, elapsedSeconds) => {
      const stepDt = Math.min(0.05, Math.max(0, dtSeconds));
      simTime = Number.isFinite(elapsedSeconds) ? elapsedSeconds : simTime + stepDt;
      bodyController.update(stepDt, simTime, {
        root,
        restWorldDirs,
        hasStaticPose: lastPose !== null && !explicitBodyLoopSet,
        expression: pal.expression ?? 'calm',
        oralAction: 'auto',
        speaking: false,
        propActive: false,
        propHandHeld: false,
        propDiameterMm: 0,
        lowerBody: 'biped',
      });
      matrixWorldTick++;
      if (leftHandIk) solveArmIk(6, 7, 8, leftHandIk);
      if (rightHandIk) solveArmIk(10, 11, 12, rightHandIk);
      ensureMatrixWorld();
    },
    getJointWorldPositions: () => {
      ensureMatrixWorld();
      const map: JointWorldMap = {};
      for (const [key, boneName] of JOINT_BONE_KEYS) {
        const b = bonesByName[boneName];
        if (b) map[key] = b.getWorldPosition(new THREE.Vector3());
      }
      return map;
    },
    getBoundingMetrics: () => {
      ensureMatrixWorld();
      let minY = Infinity;
      let maxY = -Infinity;
      for (const b of bones) {
        const y = b.getWorldPosition(tmpA).y;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      if (!Number.isFinite(minY)) return { minY: 0, maxY: 1.4, centerY: 0.7, height: 1.4 };
      return { minY, maxY, centerY: (minY + maxY) * 0.5, height: maxY - minY };
    },
    setHeadVisible: (on) => {
      headVisible = on;
      const head = bonesByName.head;
      if (head) head.scale.setScalar(headVisible ? 1 : 0.0001);
    },
    setWet: () => {},
    setFar: () => {},
    dispose: () => {
      skeleton.dispose();
    },
  };
  return rig;
}
