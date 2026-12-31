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

/** Relaxed supine sprawl along sofa cushions (metres above cushion surface, feet toward +Z, head toward -Z). */
const COUCH_SPRAWL = {
  neck: at(0, 0.27, -0.49),
  head: at(0, 0.36, -0.64),
  nose: at(0, 0.44, -0.62),
  lEye: at(0.036, 0.42, -0.65),
  rEye: at(-0.036, 0.42, -0.65),
  lEar: at(0.075, 0.35, -0.65),
  rEar: at(-0.075, 0.35, -0.65),
  lShoulder: at(0.16, 0.26, -0.45),
  rShoulder: at(-0.16, 0.26, -0.45),
  lElbow: at(0.22, 0.18, -0.24),
  lWrist: at(0.07, 0.35, -0.15),
  rElbow: at(-0.22, 0.18, -0.24),
  rWrist: at(-0.07, 0.35, -0.15),
  lHip: at(0.1, 0.16, -0.04),
  rHip: at(-0.1, 0.16, -0.04),
  lKnee: at(0.13, 0.41, 0.3),
  lAnkle: at(0.14, 0.14, 0.63),
  rKnee: at(-0.13, 0.43, 0.28),
  rAnkle: at(-0.13, 0.16, 0.6),
} as Joints;

/** Cozy curled side-lying pose along sofa cushions (metres above cushion surface, stacked bent knees, tucked arms). */
const COUCH_SIDE = {
  neck: at(-0.04, 0.26, -0.49),
  head: at(-0.09, 0.3, -0.64),
  nose: at(-0.16, 0.34, -0.63),
  lEye: at(-0.13, 0.37, -0.65),
  rEye: at(-0.16, 0.31, -0.65),
  lEar: at(-0.04, 0.37, -0.65),
  rEar: at(-0.14, 0.24, -0.65),
  lShoulder: at(0.08, 0.34, -0.45),
  rShoulder: at(-0.16, 0.14, -0.44),
  lElbow: at(0.12, 0.34, -0.22),
  lWrist: at(-0.12, 0.37, -0.29),
  rElbow: at(-0.22, 0.14, -0.2),
  rWrist: at(-0.24, 0.36, -0.24),
  lHip: at(0.09, 0.25, -0.03),
  rHip: at(-0.07, 0.13, -0.03),
  lKnee: at(-0.18, 0.38, 0.3),
  lAnkle: at(0.02, 0.28, 0.64),
  rKnee: at(-0.2, 0.33, 0.32),
  rAnkle: at(-0.1, 0.13, 0.65),
} as Joints;

export const couchLieJoints = (style: 'supine-sprawl' | 'curled-side'): Joints => (style === 'curled-side' ? COUCH_SIDE : COUCH_SPRAWL);

/** Relaxed bed lying poses (metres above mattress surface, head toward -Z pillows, feet toward +Z). */
const BED_SLEEP = {
  neck: at(-0.02, 0.2, -0.49),
  head: at(-0.05, 0.24, -0.64),
  nose: at(-0.11, 0.29, -0.63),
  lEye: at(-0.08, 0.31, -0.65),
  rEye: at(-0.11, 0.25, -0.65),
  lEar: at(-0.01, 0.3, -0.65),
  rEar: at(-0.1, 0.18, -0.65),
  lShoulder: at(0.15, 0.2, -0.45),
  rShoulder: at(-0.16, 0.18, -0.45),
  lElbow: at(0.24, 0.16, -0.22),
  lWrist: at(0.12, 0.24, -0.14),
  rElbow: at(-0.24, 0.16, -0.24),
  rWrist: at(-0.16, 0.22, -0.18),
  lHip: at(0.095, 0.14, -0.02),
  rHip: at(-0.095, 0.14, -0.02),
  lKnee: at(0.14, 0.24, 0.38),
  lAnkle: at(0.15, 0.12, 0.78),
  rKnee: at(-0.12, 0.22, 0.39),
  rAnkle: at(-0.14, 0.12, 0.79),
} as Joints;

const BED_FLAT = {
  neck: at(0, 0.16, -0.49),
  head: at(0, 0.18, -0.64),
  nose: at(0, 0.27, -0.64),
  lEye: at(0.036, 0.25, -0.66),
  rEye: at(-0.036, 0.25, -0.66),
  lEar: at(0.075, 0.18, -0.65),
  rEar: at(-0.075, 0.18, -0.65),
  lShoulder: at(0.155, 0.16, -0.45),
  rShoulder: at(-0.155, 0.16, -0.45),
  lElbow: at(0.24, 0.12, -0.2),
  lWrist: at(0.25, 0.1, 0.04),
  rElbow: at(-0.24, 0.12, -0.2),
  rWrist: at(-0.25, 0.1, 0.04),
  lHip: at(0.095, 0.14, -0.02),
  rHip: at(-0.095, 0.14, -0.02),
  lKnee: at(0.12, 0.15, 0.4),
  lAnkle: at(0.12, 0.1, 0.82),
  rKnee: at(-0.12, 0.15, 0.4),
  rAnkle: at(-0.12, 0.1, 0.82),
} as Joints;

const BED_RECLINED = {
  neck: at(0, 0.42, -0.42),
  head: at(0, 0.56, -0.52),
  nose: at(0, 0.59, -0.43),
  lEye: at(0.036, 0.59, -0.45),
  rEye: at(-0.036, 0.59, -0.45),
  lEar: at(0.075, 0.56, -0.52),
  rEar: at(-0.075, 0.56, -0.52),
  lShoulder: at(0.16, 0.39, -0.4),
  rShoulder: at(-0.16, 0.39, -0.4),
  lElbow: at(0.22, 0.24, -0.2),
  lWrist: at(0.12, 0.24, -0.05),
  rElbow: at(-0.22, 0.24, -0.2),
  rWrist: at(-0.12, 0.24, -0.05),
  lHip: at(0.095, 0.14, -0.02),
  rHip: at(-0.095, 0.14, -0.02),
  lKnee: at(0.13, 0.32, 0.34),
  lAnkle: at(0.13, 0.12, 0.72),
  rKnee: at(-0.13, 0.32, 0.34),
  rAnkle: at(-0.13, 0.12, 0.72),
} as Joints;

const BED_STRETCH = {
  neck: at(0, 0.18, -0.49),
  head: at(0, 0.2, -0.64),
  nose: at(0, 0.29, -0.64),
  lEye: at(0.036, 0.27, -0.66),
  rEye: at(-0.036, 0.27, -0.66),
  lEar: at(0.075, 0.2, -0.65),
  rEar: at(-0.075, 0.2, -0.65),
  lShoulder: at(0.155, 0.17, -0.45),
  rShoulder: at(-0.155, 0.17, -0.45),
  lElbow: at(0.22, 0.2, -0.7),
  lWrist: at(0.14, 0.22, -0.9),
  rElbow: at(-0.22, 0.2, -0.7),
  rWrist: at(-0.14, 0.22, -0.9),
  lHip: at(0.095, 0.14, -0.02),
  rHip: at(-0.095, 0.14, -0.02),
  lKnee: at(0.11, 0.14, 0.4),
  lAnkle: at(0.11, 0.11, 0.82),
  rKnee: at(-0.11, 0.14, 0.4),
  rAnkle: at(-0.11, 0.11, 0.82),
} as Joints;

export const bedLieJoints = (mode: 'lying' | 'lying-reclined' | 'sleeping' | 'stretching'): Joints =>
  mode === 'sleeping' ? BED_SLEEP : mode === 'lying' ? BED_FLAT : mode === 'stretching' ? BED_STRETCH : BED_RECLINED;

/** Relaxed soak posture inside a hollow bathtub basin (metres above tub floor, feet toward +Z faucet end). */
const BATH_SOAK = {
  neck: at(0, 0.34, -0.42),
  head: at(0, 0.46, -0.52),
  nose: at(0, 0.49, -0.43),
  lEye: at(0.036, 0.49, -0.45),
  rEye: at(-0.036, 0.49, -0.45),
  lEar: at(0.075, 0.46, -0.52),
  rEar: at(-0.075, 0.46, -0.52),
  lShoulder: at(0.15, 0.3, -0.38),
  rShoulder: at(-0.15, 0.3, -0.38),
  lElbow: at(0.2, 0.22, -0.18),
  lWrist: at(0.16, 0.26, -0.04),
  rElbow: at(-0.2, 0.22, -0.18),
  rWrist: at(-0.16, 0.26, -0.04),
  lHip: at(0.09, 0.16, -0.04),
  rHip: at(-0.09, 0.16, -0.04),
  lKnee: at(0.1, 0.3, 0.28),
  lAnkle: at(0.09, 0.16, 0.56),
  rKnee: at(-0.1, 0.3, 0.28),
  rAnkle: at(-0.09, 0.16, 0.56),
} as Joints;

export const bathSoakJoints = (): Joints => BATH_SOAK;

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
