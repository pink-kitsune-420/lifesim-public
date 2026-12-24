import type { HumanoidJointKey } from '../rig3d/rig3d-types';

type V3 = { x: number; y: number; z: number };
export type Joints = Record<HumanoidJointKey, V3>;

const at = (x: number, y: number, z: number): V3 => ({ x, y, z });

/** Flat on their back where they fell, one arm flung out: feet toward +Z of the body, in metres above the ground. */
const SUPINE = {
  neck: at(0, 0.13, -0.42),
  head: at(0.02, 0.12, -0.57),
  nose: at(0.02, 0.215, -0.58),
  lEye: at(0.056, 0.2, -0.6),
  rEye: at(-0.016, 0.2, -0.6),
  lEar: at(0.095, 0.12, -0.59),
  rEar: at(-0.055, 0.12, -0.59),
  lShoulder: at(0.148, 0.12, -0.38),
  rShoulder: at(-0.148, 0.12, -0.38),
  lElbow: at(0.36, 0.06, -0.24),
  lWrist: at(0.42, 0.05, -0.01),
  rElbow: at(-0.4, 0.06, -0.47),
  rWrist: at(-0.55, 0.05, -0.66),
  lHip: at(0.094, 0.12, 0.06),
  rHip: at(-0.094, 0.12, 0.06),
  lKnee: at(0.16, 0.17, 0.47),
  lAnkle: at(0.17, 0.07, 0.88),
  rKnee: at(-0.2, 0.3, 0.42),
  rAnkle: at(-0.22, 0.07, 0.76),
} as Joints;
/** On their face, looking to their left, one arm up by the head and the other under them. */
const PRONE = {
  neck: at(0, 0.13, 0.64),
  head: at(0.02, 0.12, 0.79),
  nose: at(0.115, 0.1, 0.78),
  lEye: at(0.1, 0.082, 0.81),
  rEye: at(0.1, 0.153, 0.81),
  lEar: at(0.02, 0.045, 0.8),
  rEar: at(0.02, 0.195, 0.8),
  lShoulder: at(0.148, 0.12, 0.6),
  rShoulder: at(-0.148, 0.12, 0.6),
  lElbow: at(0.41, 0.06, 0.66),
  lWrist: at(0.43, 0.05, 0.9),
  rElbow: at(-0.33, 0.07, 0.4),
  rWrist: at(-0.36, 0.05, 0.16),
  lHip: at(0.094, 0.12, 0.17),
  rHip: at(-0.094, 0.12, 0.17),
  lKnee: at(0.2, 0.07, -0.24),
  lAnkle: at(0.18, 0.08, -0.65),
  rKnee: at(-0.27, 0.07, -0.2),
  rAnkle: at(-0.22, 0.08, -0.62),
} as Joints;

export const fallenJoints = (prone: boolean): Joints => (prone ? PRONE : SUPINE);
/** The same person always lies the same way, whoever draws them and after any reload. */
export const fallsForward = (id: string): boolean => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7) % 3 === 0;

/** Each joint and what it hangs from. */
const TREE: readonly [HumanoidJointKey, HumanoidJointKey | 'hips'][] = [
  ['lHip', 'hips'],
  ['rHip', 'hips'],
  ['neck', 'hips'],
  ['head', 'neck'],
  ['nose', 'head'],
  ['lEye', 'head'],
  ['rEye', 'head'],
  ['lEar', 'head'],
  ['rEar', 'head'],
  ['lShoulder', 'neck'],
  ['rShoulder', 'neck'],
  ['lElbow', 'lShoulder'],
  ['lWrist', 'lElbow'],
  ['rElbow', 'rShoulder'],
  ['rWrist', 'rElbow'],
  ['lKnee', 'lHip'],
  ['lAnkle', 'lKnee'],
  ['rKnee', 'rHip'],
  ['rAnkle', 'rKnee'],
];
/** Part of the way from one body to another, every bone swinging round and none of them getting shorter. */
export function tween(a: Joints, b: Joints, k: number): Joints {
  const hips = (j: Joints): V3 => at((j.lHip.x + j.rHip.x) / 2, (j.lHip.y + j.rHip.y) / 2, (j.lHip.z + j.rHip.z) / 2);
  const [ha, hb] = [hips(a), hips(b)];
  const from = (j: Joints, h: V3, key: HumanoidJointKey | 'hips') => (key === 'hips' ? h : j[key]);
  const out = { hips: at(ha.x + (hb.x - ha.x) * k, ha.y + (hb.y - ha.y) * k, ha.z + (hb.z - ha.z) * k) } as Joints & { hips: V3 };
  for (const [key, parent] of TREE) {
    const [p, q] = [from(a, ha, parent), from(b, hb, parent)];
    const [u, w] = [at(a[key].x - p.x, a[key].y - p.y, a[key].z - p.z), at(b[key].x - q.x, b[key].y - q.y, b[key].z - q.z)];
    const long = Math.hypot(u.x, u.y, u.z) * (1 - k) + Math.hypot(w.x, w.y, w.z) * k;
    const m = at(u.x + (w.x - u.x) * k, u.y + (w.y - u.y) * k, u.z + (w.z - u.z) * k);
    const n = long / (Math.hypot(m.x, m.y, m.z) || 1);
    const o = out[parent];
    out[key] = at(o.x + m.x * n, o.y + m.y * n, o.z + m.z * n);
  }
  const { hips: _, ...joints } = out;
  return joints as Joints;
}

/** In flat views they lie more or less across the screen: end on, nobody could tell what it was. */
export const lyingYawDeg = (yawDeg: number): number => (Math.sin((yawDeg * Math.PI) / 180) >= 0 ? 78 : -78);
