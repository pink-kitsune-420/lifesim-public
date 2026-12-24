import type { SkeletonPose } from '@lifesim/bundled';
import type { HumanoidJointKey, JointWorldMap } from '../rig3d/rig3d-types';

/** How high each joint is, in metres, when that part of the body rests on the floor. */
const REST: Partial<Record<HumanoidJointKey, number>> = {
  lAnkle: 0.08,
  rAnkle: 0.08,
  lKnee: 0.07,
  rKnee: 0.07,
  lWrist: 0.06,
  rWrist: 0.06,
  lHip: 0.12,
  rHip: 0.12,
};
const LEGS = ['lAnkle', 'rAnkle', 'lKnee', 'rKnee'] as const;
const HANDS = ['lWrist', 'rWrist'] as const;

/**
 * How to set a held pose down on the floor, for a body standing at `at`: tilt it forward by `pitch` about its feet
 * until the hands touch too (when the pose has them on the floor), then move it by `lift`, usually downward.
 */
export function groundPose(
  joints: JointWorldMap,
  pose: SkeletonPose,
  at: { x: number; y: number; z: number; yawRad: number },
): { pitch: number; lift: number } {
  const local = (key: HumanoidJointKey) => {
    const j = joints[key];
    return j ? { y: j.y - at.y - REST[key]!, z: (j.x - at.x) * Math.sin(at.yawRad) + (j.z - at.z) * Math.cos(at.yawRad) } : null;
  };
  const points = (keys: readonly HumanoidJointKey[]) => keys.flatMap((k) => local(k) ?? []);
  const lowest = (list: { y: number; z: number }[]) => list.reduce((a, b) => (b.y < a.y ? b : a));
  const all = points(Object.keys(REST) as HumanoidJointKey[]);
  const legs = points(LEGS);
  const hands = points(HANDS);
  if (!legs.length || !hands.length) return { pitch: 0, lift: 0 };

  // Drawn poses have the floor at 0.91; ease in, so a body going down doesn't jump.
  const low = Math.max(0, Math.min(1, (Math.min(pose.lWrist.y, pose.rWrist.y) - 0.78) / 0.07));
  const foot = lowest(legs);
  const hand = lowest(hands);
  const span = hand.z - foot.z;
  const pitch = low && Math.abs(span) > 0.3 ? low * Math.max(-0.6, Math.min(0.6, Math.atan((hand.y - foot.y) / span))) : 0;
  const lift = -Math.min(...all.map((p) => p.y * Math.cos(pitch) - p.z * Math.sin(pitch)));
  return { pitch, lift: Math.abs(lift) < 0.015 ? 0 : lift };
}
