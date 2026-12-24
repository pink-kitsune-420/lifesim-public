import * as THREE from 'three';
import { BUILTIN_POSES, type RigPalette, type SkeletonPose } from '@lifesim/bundled';
import { fittedHipDepth, guideSeatedWrist, projectBentArm } from './arm-projection';
import { resolveLowerBodyPlan } from './body-plan';
import { createJointPoser, type BodyJoints, type JointPoseOptions } from './joint-pose';
import { isLegIkEnabled, solveLegIK2Bone, solveLegIK3Bone } from './limb-ik';
import { getSpeciesPostureAdapter } from './species-posture-adapter';
import type { createBodyAnimationController } from './body-animation';
import type { createArmClearance } from './arm-clearance';
import { clamp } from './rig-surface-math';
import type { HumanoidJointKey, JointWorldMap } from './rig3d-types';
import { fitStance } from './stance';
import type { EvaluatedUniversalHuman } from './universal-human-data';

export interface AimBoneHelper {
  aimBoneToward: (boneIdx: number, worldDir: THREE.Vector3, slerpAlpha?: number) => void;
  applyPose: (pose: SkeletonPose) => void;
  /** False when these legs can't be posed that way. */
  applyJoints: (joints: BodyJoints, options?: JointPoseOptions) => boolean;
}

export interface RigPoseRetargetDeps {
  root: THREE.Group;
  bones: THREE.Bone[];
  parents: readonly number[];
  restWorldPositions: readonly THREE.Vector3[];
  restWorldDirs: ReadonlyArray<THREE.Vector3 | null>;
  ev: EvaluatedUniversalHuman;
  pal: RigPalette;
  hideBipedalLegs: boolean;
  bodyController: ReturnType<typeof createBodyAnimationController>;
  clearance: ReturnType<typeof createArmClearance>;
  isExplicitBodyLoopSet: () => boolean;
  hasHandIkLeft: () => boolean;
  hasHandIkRight: () => boolean;
  onPoseApplied: (pose: SkeletonPose) => void;
  ensureMatrixWorld: (force?: boolean) => void;
  markMatrixWorldDirty: () => void;
}

export function createRigPoseRetargeter(deps: RigPoseRetargetDeps): AimBoneHelper {
  const {
    root,
    bones,
    parents,
    restWorldPositions,
    restWorldDirs,
    ev,
    pal,
    hideBipedalLegs,
    bodyController,
    clearance,
    isExplicitBodyLoopSet,
    hasHandIkLeft,
    hasHandIkRight,
    onPoseApplied,
    ensureMatrixWorld,
    markMatrixWorldDirty,
  } = deps;

  const tmpParentQ = new THREE.Quaternion();
  const tmpTargetDir = new THREE.Vector3();
  const tmpLocalDir = new THREE.Vector3();
  const tmpRotQ = new THREE.Quaternion();
  const hipDepth = fittedHipDepth(ev, restWorldPositions);

  const aimBoneToward = (boneIdx: number, worldDir: THREE.Vector3, slerpAlpha = 1.0) => {
    const restDir = restWorldDirs[boneIdx];
    const bone = bones[boneIdx];
    const parentIdx = parents[boneIdx]!;
    if (!restDir || !bone || parentIdx < 0) return;

    bones[parentIdx]!.getWorldQuaternion(tmpParentQ);
    tmpLocalDir.copy(worldDir).normalize().applyQuaternion(tmpParentQ.invert());
    tmpRotQ.setFromUnitVectors(restDir, tmpLocalDir);
    if (slerpAlpha < 0.999) bone.quaternion.slerp(tmpRotQ, slerpAlpha);
    else bone.quaternion.copy(tmpRotQ);
    bone.updateMatrixWorld(true);
  };

  const applyPose = (pose: SkeletonPose) => {
    markMatrixWorldDirty();
    onPoseApplied(pose);
    if (!isExplicitBodyLoopSet()) bodyController.setAnimationState({ bodyLoop: 'pose-static' });
    for (const b of bones) b.quaternion.identity();
    bones[0]!.position.copy(restWorldPositions[0]!);
    ensureMatrixWorld(true);

    const midHipY = (pose.rHip.y + pose.lHip.y) * 0.5;
    const midHipX = (pose.rHip.x + pose.lHip.x) * 0.5;
    const midShX = (pose.rShoulder.x + pose.lShoulder.x) * 0.5;

    const facing = clamp(((pose.lEye.x + pose.rEye.x) * 0.5 - pose.nose.x) / 0.006, -1, 1);
    const side = facing * clamp((0.16 - Math.abs(pose.lShoulder.x - pose.rShoulder.x)) / 0.1, 0, 1);
    const lateral = 1 - Math.abs(side);
    const spineLeanX = lateral * clamp((midShX - midHipX) * 1.6, -0.35, 0.35);
    const torsoPitch = side * Math.atan2(midShX - midHipX, Math.max(0.01, midHipY - (pose.lShoulder.y + pose.rShoulder.y) * 0.5));
    const hipDrop = clamp((midHipY - 0.508) * 1.4, -0.1, 0.45);
    bones[0]!.position.y = restWorldPositions[0]!.y - hipDrop * 0.45;
    const flex = 0.2 * torsoPitch * Math.cos(torsoPitch) ** 2;
    bones[0]!.rotation.x = torsoPitch - flex;
    bones[1]!.rotation.x = flex + (hipDrop > 0.04 ? lateral * hipDrop * 0.35 : 0);
    bones[1]!.rotation.z = -spineLeanX;
    root.updateMatrixWorld(true);

    const headYaw = clamp((pose.nose.x - pose.neck.x) * 2.2, -0.42, 0.42);
    const headPitch = clamp((pose.nose.y - (pose.neck.y - 0.072)) * 1.8, -0.28, 0.32);
    bones[4]!.rotation.set(headPitch, headYaw, clamp(-spineLeanX * 0.25, -0.2, 0.2));

    const dir2d = (a: { x: number; y: number }, b: { x: number; y: number }, zBias: number, spread = 0, frontSpread = 0) =>
      tmpTargetDir.set(lateral * (b.x - a.x + frontSpread) + Math.abs(side) * spread, a.y - b.y, lateral * zBias + side * (b.x - a.x)).normalize();

    const forward = Math.min((pose.lKnee.x - pose.lHip.x) * facing, (pose.rKnee.x - pose.rHip.x) * facing);
    const seat = THREE.MathUtils.smoothstep(forward, 0.045, 0.11) * THREE.MathUtils.smoothstep(hipDrop, 0.06, 0.145);
    const bendZ = clamp(hipDrop * 1.15, 0, 0.95);
    const lower = (a: SkeletonPose['lHip'], b: SkeletonPose['lKnee'], bias: number, width: number) =>
      dir2d(a, b, bias, 0, seat * (width - (b.x - a.x)));
    aimBoneToward(13, lower(pose.lHip, pose.lKnee, bendZ, 0.04), 0.95);
    aimBoneToward(14, lower(pose.lKnee, pose.lAnkle, -bendZ * 0.72, 0.01), 0.95);
    aimBoneToward(16, lower(pose.rHip, pose.rKnee, bendZ, -0.04), 0.95);
    aimBoneToward(17, lower(pose.rKnee, pose.rAnkle, -bendZ * 0.72, -0.01), 0.95);
    const useDeepLegIk = isLegIkEnabled() && !hideBipedalLegs && (hipDrop > 0.06 || seat > 0.2);
    if (useDeepLegIk) {
      const hipsQ = bones[0]!.quaternion;
      const hipsPos = bones[0]!.position;
      const isDig = resolveLowerBodyPlan(pal) === 'digitigrade';
      const digParams = getSpeciesPostureAdapter('digitigrade').digitigradeParams!;
      const actorFwd = new THREE.Vector3(0, 0, 1);
      const actorUp = new THREE.Vector3(0, 1, 0);
      const isSeated = seat > 0.2;
      const spreadRad = isSeated ? 0.14 : Math.min(0.32, 0.16 + hipDrop * 0.42);

      const computeHingeTargetQ = (restDir: THREE.Vector3, segDir: THREE.Vector3, hingeAxis: THREE.Vector3) => {
        const yAxis = segDir.clone().normalize().negate();
        const xAxis = hingeAxis.clone().addScaledVector(yAxis, -hingeAxis.dot(yAxis));
        if (xAxis.lengthSq() < 1e-6) xAxis.set(1, 0, 0).addScaledVector(yAxis, -yAxis.x);
        xAxis.normalize();
        const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();
        const targetQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
        const restAlign = new THREE.Quaternion().setFromUnitVectors(restDir, new THREE.Vector3(0, -1, 0));
        return targetQ.multiply(restAlign);
      };

      const legHingeAxis = (side: 'l' | 'r', firstDir: THREE.Vector3, secondDir: THREE.Vector3, spread: number) => {
        const sgn = side === 'l' ? 1 : -1;
        const expected = new THREE.Vector3(Math.cos(spread), 0, -sgn * Math.sin(spread)).normalize();
        const bendSide = new THREE.Vector3().crossVectors(firstDir, secondDir);
        if (bendSide.lengthSq() > 1e-5) {
          bendSide.normalize();
          if (bendSide.dot(expected) < 0) bendSide.negate();
          return bendSide;
        }
        return expected;
      };

      for (const side of ['l', 'r'] as const) {
        const sgn = side === 'l' ? 1 : -1;
        const thIdx = side === 'l' ? 13 : 16;
        const shIdx = thIdx + 1;
        const ftIdx = thIdx + 2;
        const toeBone = bones.find((b) => b.name === side + 'Toe');
        const thigh = bones[thIdx]!;
        const shin = bones[shIdx]!;
        const foot = bones[ftIdx]!;
        const hipLocal = thigh.position.clone().applyQuaternion(hipsQ).add(hipsPos);
        const curThighQ = hipsQ.clone().multiply(thigh.quaternion);
        const curKneePos = shin.position.clone().applyQuaternion(curThighQ).add(hipLocal);
        const curShinQ = curThighQ.clone().multiply(shin.quaternion);
        const curAnklePos = foot.position.clone().applyQuaternion(curShinQ).add(curKneePos);
        const curFootQ = curShinQ.clone().multiply(foot.quaternion);
        const curToePos = toeBone ? toeBone.position.clone().applyQuaternion(curFootQ).add(curAnklePos) : curAnklePos.clone();
        const upperLen = Math.max(0.12, shin.position.length());
        const lowerLen = Math.max(0.12, foot.position.length());
        const metaLen = toeBone ? Math.max(0.06, toeBone.position.length()) : 0.1;

        const fkPole = curKneePos.clone().sub(hipLocal);
        fkPole.z = Math.max(0.15, fkPole.z);
        if (fkPole.x * sgn < 0.04) fkPole.x = sgn * 0.04;
        fkPole.normalize();

        if (isDig) {
          const res = solveLegIK3Bone({
            side,
            hipPos: hipLocal,
            toeTarget: curToePos,
            femurLen: upperLen,
            tibiaLen: lowerLen,
            metatarsalLen: metaLen,
            poleDir: fkPole,
            actorForward: actorFwd,
            actorUp,
            hockRatio: digParams.hockRatio,
            springBias: digParams.springBias,
          });
          const hingeAxis = legHingeAxis(side, res.femurDir, res.tibiaDir, spreadRad);
          const restThigh = shin.position.clone().normalize();
          const thQ = new THREE.Quaternion().setFromUnitVectors(restThigh, res.femurDir);
          thigh.quaternion.copy(hipsQ.clone().invert().multiply(thQ));
          thigh.updateMatrixWorld(true);
          const shTargetQ = computeHingeTargetQ(foot.position.clone().normalize(), res.tibiaDir, hingeAxis);
          shin.quaternion.copy(thQ.clone().invert().multiply(shTargetQ));
          shin.updateMatrixWorld(true);
          if (toeBone) {
            const ftTargetQ = computeHingeTargetQ(toeBone.position.clone().normalize(), res.metatarsalDir, hingeAxis);
            foot.quaternion.copy(shTargetQ.clone().invert().multiply(ftTargetQ));
            foot.updateMatrixWorld(true);
            const toeCounterQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), res.toeCounterPitchRad);
            toeBone.quaternion.copy(ftTargetQ.clone().invert().multiply(toeCounterQ));
          }
        } else {
          const res = solveLegIK2Bone({
            side,
            hipPos: hipLocal,
            ankleTarget: curAnklePos,
            upperLen,
            lowerLen,
            poleDir: fkPole,
            actorForward: actorFwd,
            actorUp,
          });
          const restThigh = shin.position.clone().normalize();
          const thQ = new THREE.Quaternion().setFromUnitVectors(restThigh, res.thighDir);
          thigh.quaternion.copy(hipsQ.clone().invert().multiply(thQ));
          thigh.updateMatrixWorld(true);
          const shinLocalDir = res.shinDir.clone().applyQuaternion(thQ.clone().invert()).normalize();
          shin.quaternion.setFromUnitVectors(foot.position.clone().normalize(), shinLocalDir);
          shin.updateMatrixWorld(true);
          // Keep the sole level in actor space by cancelling shin pitch/roll directly.
          foot.quaternion.copy(thQ.clone().multiply(shin.quaternion).invert());
        }
      }
      root.updateMatrixWorld(true);
    }

    const guide = (left: boolean, goal: THREE.Vector3) => guideSeatedWrist(goal, pose, left, seat, facing, hipDepth, restWorldPositions, root, bones);
    const left = projectBentArm(pose, true, lateral, restWorldPositions, pal.armScale ?? 1, hipDepth);
    const right = projectBentArm(pose, false, lateral, restWorldPositions, pal.armScale ?? 1, hipDepth);
    aimBoneToward(6, dir2d(pose.lShoulder, pose.lElbow, left.upperZ, 0.052, left.outward), 0.92);
    aimBoneToward(7, guide(true, dir2d(pose.lElbow, pose.lWrist, left.lowerZ, 0, left.returnX)), 0.95);
    aimBoneToward(10, dir2d(pose.rShoulder, pose.rElbow, right.upperZ, -0.052, right.outward), 0.92);
    aimBoneToward(11, guide(false, dir2d(pose.rElbow, pose.rWrist, right.lowerZ, 0, right.returnX)), 0.95);

    const tucked =
      hideBipedalLegs &&
      hipDrop > 0.15 &&
      pose.lKnee.x > pose.lHip.x &&
      pose.rKnee.x < pose.rHip.x &&
      Math.abs(pose.lAnkle.x - pose.rAnkle.x) < 0.08 &&
      Math.max(pose.lAnkle.y, pose.rAnkle.y) < 0.86;
    const support = fitStance(pose, lateral, root, bones, seat);
    bodyController.capturePose(support, seat, tucked);
    if (pose !== BUILTIN_POSES['pushup-low']) clearance.apply(hasHandIkLeft() ? 0 : 1, hasHandIkRight() ? 0 : 1);
    ensureMatrixWorld(true);
  };

  const poseJoints = createJointPoser(deps, aimBoneToward);
  const applyJoints = (joints: BodyJoints, options?: JointPoseOptions) => {
    if (hideBipedalLegs || resolveLowerBodyPlan(pal) === 'digitigrade') return false;
    markMatrixWorldDirty();
    onPoseApplied(BUILTIN_POSES['studio-stand']!);
    if (!isExplicitBodyLoopSet()) bodyController.setAnimationState({ bodyLoop: 'pose-static' });
    const done = poseJoints(joints, options);
    ensureMatrixWorld(true);
    return done;
  };

  return { aimBoneToward, applyPose, applyJoints };
}

export function createJointWorldReader(deps: {
  bones: THREE.Bone[];
  ev: EvaluatedUniversalHuman;
  headJoint: THREE.Vector3;
  headRx: number;
  lEyeMesh: THREE.Object3D;
  rEyeMesh: THREE.Object3D;
  pal: RigPalette;
  hideBipedalLegs: boolean;
  leftFoot: boolean;
  rightFoot: boolean;
  hasResidual: boolean;
  ensureMatrixWorld: () => void;
}) {
  const { bones, ev, headJoint, headRx, lEyeMesh, rEyeMesh, pal, hideBipedalLegs, leftFoot, rightFoot, hasResidual, ensureMatrixWorld } = deps;
  return function getJointWorldPositions(): JointWorldMap {
    ensureMatrixWorld();
    const out: JointWorldMap = {};
    const wp = (boneIdx: number) => bones[boneIdx]!.getWorldPosition(new THREE.Vector3());

    out.neck = wp(3);
    out.head = wp(4);
    out.rShoulder = wp(10);
    out.rElbow = wp(11);
    out.rWrist = wp(12);
    out.lShoulder = wp(6);
    out.lElbow = wp(7);
    out.lWrist = wp(8);
    out.lHip = wp(13);
    out.rHip = wp(16);
    if (!hideBipedalLegs) {
      out.lKnee = wp(14);
      out.rKnee = wp(17);
    }
    if (leftFoot) out.lAnkle = wp(15);
    if (rightFoot) out.rAnkle = wp(18);
    if (hasResidual) {
      if (pal.leftForearm === 'residual') delete out.lWrist;
      if (pal.rightForearm === 'residual') delete out.rWrist;
    }

    const wHeadQ = bones[4]!.getWorldQuaternion(new THREE.Quaternion());
    const noseLocal = new THREE.Vector3(0, ev.eyeCenterL.y - headJoint.y - 0.025, 0.112).applyQuaternion(wHeadQ);
    out.nose = out.head.clone().add(noseLocal);
    out.lEye = lEyeMesh.getWorldPosition(new THREE.Vector3());
    out.rEye = rEyeMesh.getWorldPosition(new THREE.Vector3());
    const earOffset = headRx * 0.96;
    out.lEar = out.head.clone().add(new THREE.Vector3(earOffset, ev.eyeCenterL.y - headJoint.y - 0.005, -0.01).applyQuaternion(wHeadQ));
    out.rEar = out.head.clone().add(new THREE.Vector3(-earOffset, ev.eyeCenterR.y - headJoint.y - 0.005, -0.01).applyQuaternion(wHeadQ));

    return out as Partial<Record<HumanoidJointKey, THREE.Vector3>>;
  };
}

export function createBoundingMetricsReader(deps: { headBone: THREE.Bone; maxHy: number; ensureMatrixWorld: () => void }) {
  const { headBone, maxHy, ensureMatrixWorld } = deps;
  const boxVersion = new WeakMap<THREE.BufferGeometry, { attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute; version: number }>();
  const worldBox = new THREE.Box3();
  const crownLocal = new THREE.Vector3(0, maxHy + 0.02, 0);
  const crownWorld = new THREE.Vector3();

  return () => {
    ensureMatrixWorld();
    const minY = 0;
    crownWorld.copy(crownLocal).applyMatrix4(headBone.matrixWorld);
    let maxY = Math.max(crownWorld.y, 0.5);
    headBone.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.visible && obj.geometry && !obj.userData.isNonStructural) {
        const g = obj.geometry as THREE.BufferGeometry;
        const attr = g.getAttribute('position');
        const seen = boxVersion.get(g);
        if (!g.boundingBox || !attr || !seen || seen.attr !== attr || seen.version !== (attr as THREE.BufferAttribute).version) {
          g.computeBoundingBox();
          if (attr) boxVersion.set(g, { attr, version: (attr as THREE.BufferAttribute).version });
        }
        if (g.boundingBox) {
          const b = worldBox.copy(g.boundingBox).applyMatrix4(obj.matrixWorld);
          if (b.max.y > maxY) maxY = b.max.y;
        }
      }
    });
    const height = Math.max(0.4, maxY - minY);
    return {
      minY,
      maxY,
      centerY: minY + height * 0.5,
      height,
    };
  };
}
