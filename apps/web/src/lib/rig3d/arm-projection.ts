import { MathUtils, Vector3, type Bone, type Object3D } from 'three';
import type { EvaluatedUniversalHuman } from './universal-human-data';
import type { SkeletonPose } from '@lifesim/bundled';

// The pose library is an orthographic drawing. Recover missing depth only
// for inward bends and lowered hands near a fitted hip. Side views already
// supply depth from the horizontal component of the drawing.
export function projectBentArm(pose: SkeletonPose, left: boolean, front: number, joints: readonly Vector3[], armScale: number, hipDepth = 0) {
  const shoulder = left ? pose.lShoulder : pose.rShoulder;
  const elbow = left ? pose.lElbow : pose.rElbow;
  const wrist = left ? pose.lWrist : pose.rWrist;
  const sign = left ? 1 : -1;
  const inward = sign * (shoulder.x - elbow.x);
  const rise = elbow.y - wrist.y;
  const upper = Math.hypot(inward, shoulder.y - elbow.y);
  const lower = Math.hypot(elbow.x - wrist.x, rise);
  const influence =
    front * MathUtils.smoothstep(inward, 0, 0.03) * MathUtils.smoothstep(rise, 0, 0.06) * (1 - MathUtils.smoothstep(upper, 0.1, 0.15));
  const reach = 0.02 + Math.min(0.08, 1.6 * Math.max(0, inward));
  const depth = (projected: number, length: number, bias: number) =>
    MathUtils.lerp(bias, Math.sqrt(Math.max(bias * bias, length * length - projected * projected)), influence);

  // Estimate how far the curled arm and fingers extend medially from the
  // elbow. Reserve room on this side of the rib cage, using the fitted
  // wrist, index finger and shoulder. Convert metres to drawing units.
  const i = left ? 6 : 10;
  const hand = joints[i + 2]!;
  const finger = hand.distanceTo(joints[left ? 22 : 32]!);
  const forearm = hand.distanceTo(joints[i + 1]!);
  const width = Math.abs(joints[i]!.x - joints[2]!.x);
  const margin = finger + 0.32 * forearm - width + 0.05 * (armScale - 1);
  const spread = MathUtils.clamp(0.01 + 0.5 * Math.max(0, margin - 0.035), 0.01, 0.06);
  const original = sign * 0.052 * MathUtils.clamp(inward / 0.06, 0, 1) * 0.72;
  const down =
    hipDepth > 0
      ? front *
        MathUtils.smoothstep(-rise, 0.036, 0.095) *
        MathUtils.smoothstep(sign * (elbow.x - wrist.x), 0, 0.032) *
        MathUtils.smoothstep(upper, 0.093, 0.135)
      : 0;
  // Compare the projected wrist depth with the fitted waist and hand clearance.
  const estimated =
    joints[i]!.z -
    joints[0]!.z +
    (reach / Math.hypot(upper, reach)) * joints[i]!.distanceTo(joints[i + 1]!) +
    (0.06 / Math.hypot(lower, 0.06)) * forearm;
  const frontGap = MathUtils.clamp(hipDepth + 0.044 - estimated, 0, 0.07);
  const opening = MathUtils.clamp((margin - 0.045) * 0.25, 0, 0.031);
  return {
    returnX: sign * down * opening,
    upperZ: depth(upper, 0.15, reach),
    lowerZ: depth(lower, 0.145, 0.06) + down * frontGap * 0.79,
    outward: MathUtils.lerp(original, sign * (inward + spread), influence),
  };
}

/** Front of the waistband and upper thigh in the fitted hip frame. */
export function fittedHipDepth(ev: EvaluatedUniversalHuman, joints: readonly Vector3[]) {
  let front = 0;
  const p = ev.bodyPos,
    hip = joints[0]!,
    length = joints[13]!.distanceTo(joints[14]!);
  for (let i = 0; i < p.length; i += 3) {
    const y = p[i + 1]! - hip.y;
    if (y < -0.46 * length || y > 0.1 * length) continue;
    const primary = ev.asset.bodySkinIdx[(i / 3) * 4]!;
    if (primary === 0 || primary === 1 || primary === 13 || primary === 16) front = Math.max(front, p[i + 2]! - hip.z);
  }
  return front;
}

/** Guide a low, forward wrist above its own thigh after posing the legs.
 * Preserve some of the authored reach, letting later explicit IK win. */
export function guideSeatedWrist(
  goal: Vector3,
  pose: SkeletonPose,
  left: boolean,
  seat: number,
  facing: number,
  hipDepth: number,
  joints: readonly Vector3[],
  root: Object3D,
  bones: readonly Bone[],
) {
  if (!seat) return goal;
  const wrist = left ? pose.lWrist : pose.rWrist,
    source = left ? pose.lElbow : pose.rElbow;
  const hipY = (pose.lHip.y + pose.rHip.y) / 2;
  const weight = seat * MathUtils.smoothstep(facing * (wrist.x - source.x), 0.018, 0.045) * MathUtils.smoothstep(wrist.y - hipY, -0.17, -0.104);
  if (!weight) return goal;
  const elbow = left ? 7 : 11,
    leg = left ? 13 : 16,
    sign = left ? 1 : -1;
  const local = (i: number) => root.worldToLocal(bones[i]!.getWorldPosition(new Vector3()));
  const e = local(elbow),
    k = local(leg + 1),
    h = local(leg);
  const length = joints[elbow]!.distanceTo(joints[elbow + 1]!);
  if (!(length > 0)) return goal;
  const x = MathUtils.clamp((k.x + sign * 0.042 - e.x) / length, -0.56, 0.56);
  const above = MathUtils.lerp(h.y, k.y, 0.62) + hipDepth * 0.75 + 0.052;
  const y = MathUtils.clamp(Math.max((above - e.y) / length, goal.y), -0.62, 0.44);
  const dir = new Vector3(x, y, Math.sqrt(Math.max(0.01, 1 - x * x - y * y)));
  return goal.lerp(dir, weight * 0.85).normalize();
}
