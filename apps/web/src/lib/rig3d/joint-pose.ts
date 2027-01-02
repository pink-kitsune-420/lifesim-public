import * as THREE from 'three';
import { solveLegIK2Bone } from './limb-ik';
import type { RigPoseRetargetDeps } from './rig-pose-retarget';
import type { HumanoidJointKey } from './rig3d-types';

type Point = { x: number; y: number; z: number };
/** A whole body in metres: +Z ahead, +X to its own left. It may be any size; only its shape is taken from it. */
export type BodyJoints = Partial<Record<HumanoidJointKey, Point>>;
export interface JointPoseOptions {
  /** The way each foot points, from the heel to the toes. Level and straight ahead of the knee if left out. */
  toes?: { l?: Point; r?: Point };
  /** The body's lowest point is this far off the floor, in the joints' own metres. Left out, something of it touches the floor. */
  above?: number;
}

/** How thick a body is around its joints, for lying and kneeling on the floor, in parts of the leg's length. */
const FLESH: Partial<Record<string, number>> = {
  hips: 0.125,
  chest: 0.14,
  head: 0.02,
  lThigh: 0.1,
  rThigh: 0.1,
  lShin: 0.065,
  rShin: 0.065,
  lForearm: 0.05,
  rForearm: 0.05,
  lHand: 0.04,
  rHand: 0.04,
};
const BUILT_LEG = 0.85;

/** Poses the rig from joints in space, so it can twist, lean, kneel and lie any way a body can. */
export function createJointPoser(deps: RigPoseRetargetDeps, aimBoneToward: (bone: number, dir: THREE.Vector3) => void) {
  const { root, bones, restWorldPositions, bodyController, clearance, hasHandIkLeft, hasHandIkRight } = deps;
  const index = new Map(bones.map((b, i) => [b.name, i]));
  const bone = (name: string) => bones[index.get(name) ?? -1];
  const at = (p: Point) => new THREE.Vector3(p.x, p.y, p.z);
  /** The turn that takes someone standing straight to one whose left is `left` and whose head is along `up`. */
  const frame = (left: THREE.Vector3, up: THREE.Vector3) => {
    const y = up.clone().normalize();
    const x = left.clone().addScaledVector(y, -left.dot(y)).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)));
  };
  /** A bone that points down when at rest, now along `dir`, bending about `axis`. */
  const hinged = (rest: THREE.Vector3, dir: THREE.Vector3, axis: THREE.Vector3) =>
    frame(axis, dir.clone().negate()).multiply(new THREE.Quaternion().setFromUnitVectors(rest.clone().normalize(), new THREE.Vector3(0, -1, 0)));
  const part = (from: THREE.Quaternion, to: THREE.Quaternion, k: number) => new THREE.Quaternion().slerp(from.clone().invert().multiply(to), k);

  return (joints: BodyJoints, { toes, above = 0 }: JointPoseOptions = {}): boolean => {
    const need = [
      'neck',
      'lHip',
      'rHip',
      'lShoulder',
      'rShoulder',
      'lElbow',
      'rElbow',
      'lWrist',
      'rWrist',
      'lKnee',
      'rKnee',
      'lAnkle',
      'rAnkle',
    ] as const;
    if (need.some((k) => !joints[k])) return false;
    const j = Object.fromEntries(Object.entries(joints).map(([k, p]) => [k, at(p!)])) as Record<HumanoidJointKey, THREE.Vector3>;
    const hips = bones[0]!;
    for (const b of bones) b.quaternion.identity();
    hips.position.copy(restWorldPositions[0]!);

    const middle = j.lHip.clone().add(j.rHip).multiplyScalar(0.5);
    const up = j.neck.clone().sub(middle).normalize();
    const pelvis = frame(j.lHip.clone().sub(j.rHip), up);
    const chest = frame(j.lShoulder.clone().sub(j.rShoulder), up);
    hips.quaternion.copy(pelvis);
    const twist = part(pelvis, chest, 0.5);
    bone('spine')?.quaternion.copy(twist);
    bone('chest')?.quaternion.copy(twist);
    if (j.nose && j.lEar && j.rEar) {
      const ears = j.lEar.clone().add(j.rEar).multiplyScalar(0.5);
      const face = j.nose.clone().sub(ears);
      const across = j.lEar.clone().sub(j.rEar);
      const head = frame(across, new THREE.Vector3().crossVectors(face, across));
      bone('neck')?.quaternion.copy(part(chest, head, 0.4));
      bone('head')?.quaternion.copy(part(chest, head, 0.6));
    }

    const legs = (['l', 'r'] as const).flatMap((side) => {
      const [thigh, shin, foot] = [bone(`${side}Thigh`), bone(`${side}Shin`), bone(`${side}Foot`)];
      return thigh && shin && foot ? [{ side, thigh, shin, foot, upper: shin.position.length(), lower: foot.position.length() }] : [];
    });
    const size = legs.length ? (legs[0]!.upper + legs[0]!.lower) / BUILT_LEG : 1;
    hips.position.set(restWorldPositions[0]!.x + middle.x * size, middle.y * size, restWorldPositions[0]!.z + middle.z * size);

    for (const { side, thigh, shin, foot, upper, lower } of legs) {
      const [hip, knee, ankle] = [j[`${side}Hip`], j[`${side}Knee`], j[`${side}Ankle`]];
      const way = ankle.clone().sub(hip);
      const pole = knee
        .clone()
        .sub(hip)
        .addScaledVector(way, -knee.clone().sub(hip).dot(way) / Math.max(1e-6, way.lengthSq()));
      // A straight knee still has a front to it.
      const front = new THREE.Vector3(0, 0, 1).applyQuaternion(pelvis);
      pole.addScaledVector(front, Math.max(0, 0.05 - pole.length()) + 0.002).normalize();
      const res = solveLegIK2Bone({
        side,
        hipPos: new THREE.Vector3(),
        ankleTarget: way.clone().multiplyScalar(size),
        upperLen: upper,
        lowerLen: lower,
        poleDir: pole,
        actorForward: front,
        actorUp: up,
      });
      const axis = new THREE.Vector3().crossVectors(pole, way).normalize();
      const thighTurn = hinged(shin.position, res.thighDir, axis);
      const shinTurn = hinged(foot.position, res.shinDir, axis);
      thigh.quaternion.copy(pelvis.clone().invert().multiply(thighTurn));
      shin.quaternion.copy(thighTurn.clone().invert().multiply(shinTurn));
      const toe = toes?.[side];
      if (toe) {
        const ahead = at(toe).normalize();
        const flat = axis.clone().addScaledVector(ahead, -axis.dot(ahead)).normalize();
        const turn = new THREE.Quaternion().setFromRotationMatrix(
          new THREE.Matrix4().makeBasis(flat, new THREE.Vector3().crossVectors(ahead, flat), ahead),
        );
        foot.quaternion.copy(shinTurn.clone().invert().multiply(turn));
      } else {
        // Flat on the floor while they stand, slack when they lie.
        const slack = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.45);
        const level = shinTurn
          .clone()
          .invert()
          .multiply(frame(axis.setY(0), new THREE.Vector3(0, 1, 0)));
        foot.quaternion.copy(slack.slerp(level, THREE.MathUtils.smoothstep(up.y, 0.35, 0.8)));
      }
    }
    root.updateMatrixWorld(true);
    for (const [name, a, b] of [
      ['lUpperArm', j.lShoulder, j.lElbow],
      ['lForearm', j.lElbow, j.lWrist],
      ['rUpperArm', j.rShoulder, j.rElbow],
      ['rForearm', j.rElbow, j.rWrist],
    ] as const)
      aimBoneToward(index.get(name)!, b.clone().sub(a).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion())));

    // Down until something touches the floor.
    root.updateMatrixWorld(true);
    const world = new THREE.Vector3();
    let low = Infinity;
    bones.forEach((b, i) => {
      const ground = /Foot$|Toe$/.test(b.name) ? restWorldPositions[i]!.y : (FLESH[b.name] ?? NaN) * size;
      if (Number.isFinite(ground)) low = Math.min(low, root.worldToLocal(b.getWorldPosition(world)).y - ground);
    });
    if (Number.isFinite(low)) hips.position.y += above * size - low;
    root.updateMatrixWorld(true);
    bodyController.capturePose(0, 0, false);
    clearance.apply(hasHandIkLeft() ? 0 : 1, hasHandIkRight() ? 0 : 1);
    return true;
  };
}
