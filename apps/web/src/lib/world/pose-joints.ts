import type { SkeletonPose } from '@lifesim/bundled';
import type { JointWorldMap } from '../rig3d/rig3d-types';

type V = { x: number; y: number; z: number };
type P = { x: number; y: number };

/** Metres per unit of a drawn pose. */
const K = 1.9;
/** Where the floor is in a drawn pose. */
const FLOOR = 0.91;

const add = (a: V, b: V, k = 1): V => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
const unit = (v: V): V => {
  const n = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / n, y: v.y / n, z: v.z / n };
};

/**
 * A body in metres from a flat pose drawing, so a held pose can be shown from any side: feet on the floor, facing +Z,
 * +X toward its own left. Poses drawn from the side run along Z; in ones drawn from the front, whatever a limb
 * lacks in length points toward or away from the viewer.
 */
export function jointsFromPose(pose: SkeletonPose): JointWorldMap {
  const turn = (pose.lEye.x + pose.rEye.x) / 2 - pose.nose.x;
  const facing = Math.abs(turn) < 0.002 ? 0 : turn > 0 ? 1 : -1;
  const reach = (from: P, to: P, length: number, depth: 1 | -1, out = 0): V => {
    const dx = (to.x - from.x) * K;
    const dy = (from.y - to.y) * K;
    if (facing) return unit({ x: out, y: dy, z: dx * facing });
    const flat = Math.hypot(dx, dy);
    return unit({ x: dx, y: dy, z: flat < length * 0.9 ? Math.sqrt(length * length - flat * flat) * depth : 0 });
  };
  const midHip = { x: (pose.lHip.x + pose.rHip.x) / 2, y: (pose.lHip.y + pose.rHip.y) / 2 };
  const up = unit({
    x: facing ? 0 : (pose.neck.x - midHip.x) * K,
    y: (midHip.y - pose.neck.y) * K,
    z: facing * (pose.neck.x - midHip.x) * K,
  });
  const ahead = unit({ x: 0, y: -up.z, z: Math.max(0.2, up.y) });

  const hips: V = { x: 0, y: 0, z: 0 };
  const neck = add(hips, up, 0.48);
  const head = add(neck, unit({ x: up.x, y: up.y + 0.5, z: up.z }), 0.15);
  const nose = add(add(head, ahead, 0.095), up, -0.015);
  const face = (side: number, forward: number, high: number) => add(add({ ...head, x: head.x + side }, ahead, forward), up, high);
  const arm = (side: 1 | -1) => {
    const [s, e, w] = side === 1 ? [pose.lShoulder, pose.lElbow, pose.lWrist] : [pose.rShoulder, pose.rElbow, pose.rWrist];
    const shoulder = add({ ...neck, x: neck.x + 0.148 * side }, up, -0.036);
    const elbow = add(shoulder, reach(s, e, 0.275, 1, 0.12 * side), 0.275);
    return [shoulder, elbow, add(elbow, reach(e, w, 0.245, 1, 0), 0.245)] as const;
  };
  const leg = (side: 1 | -1) => {
    const [h, k, a] = side === 1 ? [pose.lHip, pose.lKnee, pose.lAnkle] : [pose.rHip, pose.rKnee, pose.rAnkle];
    const hip = add({ ...hips, x: 0.094 * side }, up, -0.02);
    const knee = add(hip, reach(h, k, 0.43, 1, 0.06 * side), 0.43);
    return [hip, knee, add(knee, reach(k, a, 0.42, -1), 0.42)] as const;
  };
  const [lShoulder, lElbow, lWrist] = arm(1);
  const [rShoulder, rElbow, rWrist] = arm(-1);
  const [lHip, lKnee, lAnkle] = leg(1);
  const [rHip, rKnee, rAnkle] = leg(-1);
  const joints = {
    neck,
    head,
    nose,
    lEye: face(0.036, 0.08, 0.018),
    rEye: face(-0.036, 0.08, 0.018),
    lEar: face(0.075, 0, 0.004),
    rEar: face(-0.075, 0, 0.004),
    lShoulder,
    lElbow,
    lWrist,
    rShoulder,
    rElbow,
    rWrist,
    lHip,
    lKnee,
    lAnkle,
    rHip,
    rKnee,
    rAnkle,
  };
  const lowest = Math.min(...[lAnkle, rAnkle, lKnee, rKnee, lWrist, rWrist, lHip, rHip].map((j) => j.y));
  // Hanging from a bar: the drawing says how far off the floor the feet are.
  const hanging = pose.lWrist.y < pose.nose.y && pose.rWrist.y < pose.nose.y;
  const raise = 0.05 - lowest + (hanging ? Math.max(0, FLOOR - Math.max(pose.lAnkle.y, pose.rAnkle.y)) * K : 0);
  for (const j of Object.values(joints)) j.y += raise;
  return joints as unknown as JointWorldMap;
}
