import { type Bone, Euler, MathUtils, type Object3D, Quaternion, Vector3 } from 'three';
import type { SkeletonPose } from '@lifesim/bundled';
import { clampBoneRotation } from './anatomy-physiology';

// A front-facing stance with both ankles on the same baseline
// represents weight on both feet. The drawing supplies no toe markers.
// Restore the fitted sole orientation in actor space, before pose capture
// so authored offsets, later IK targets and the regular blend still apply.
export function fitStance(pose: SkeletonPose, front: number, root: Object3D, bones: readonly Bone[], seat = 0) {
  const { lAnkle, rAnkle } = pose;
  const level = 1 - MathUtils.smoothstep(Math.abs(lAnkle.y - rAnkle.y), 0.01, 0.06);
  const grounded = MathUtils.smoothstep(Math.min(lAnkle.y, rAnkle.y), 0.875, 0.905);
  const apart = MathUtils.smoothstep(lAnkle.x - rAnkle.x, 0.08, 0.12);
  // A side-view seat has no reliable ankle separation in the drawing.
  // Only support level feet that reach the seated baseline.
  const weight = level * Math.max(grounded * apart * front, seat * MathUtils.smoothstep(Math.min(lAnkle.y, rAnkle.y), 0.8, 0.856));
  if (!(weight > 0)) return 0;
  const basis = root.getWorldQuaternion(new Quaternion());
  const local = new Vector3(),
    q = new Quaternion(),
    angles = new Euler();

  for (const i of [15, 18]) {
    const shin = bones[i - 1]!,
      foot = bones[i]!;
    const ankle = root.worldToLocal(foot.getWorldPosition(local));

    const knee = root.worldToLocal(shin.getWorldPosition(new Vector3()));
    const yaw = MathUtils.clamp(Math.atan2(knee.x - ankle.x, Math.max(0.16, knee.z - ankle.z)), -0.32, 0.32);
    shin
      .getWorldQuaternion(q)
      .invert()
      .multiply(basis)
      .multiply(new Quaternion().setFromEuler(angles.set(0, yaw, 0)));
    q.setFromEuler(clampBoneRotation(foot.name, angles.setFromQuaternion(q)));
    foot.quaternion.slerp(q, weight);
  }
  return weight;
}
