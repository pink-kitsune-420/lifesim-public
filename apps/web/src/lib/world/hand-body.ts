import type { JointWorldMap } from '../rig3d/rig3d-types';
import { bend, type V3 } from './fight-body';
import { freshGait, gaitBody } from './gait-body';

// Arms that go to where the hands are, on top of whatever the body does: reaching, holding with one hand or two, bending
// down for what lies on the floor, drawing back to throw. Every view draws from this, and so does every kind of body.

/** Where the hands are, in the body's own terms: +z ahead, +x toward its own left, the origin between its feet. */
export interface HandsAt {
  left?: V3;
  right?: V3;
  /** With their weight in it: 1 leaning all they have into a push, -1 hanging back from what they pull along. */
  strain?: number;
  /** 0 to 1: how heavy what they carry is for them. They lean back from it, and sink a little. */
  load?: number;
}

const HIP = 0.88;
const THIGH = 0.43;
const SHIN = 0.42;
const UPPER = 0.275;
const FORE = 0.245;
/** Lower than this they bend down for it. */
const STANDS_TO = 0.86;
const LEGS = new Set(['lHip', 'rHip', 'lKnee', 'rKnee', 'lAnkle', 'rAnkle']);

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const given = (h: HandsAt): V3[] => [h.left, h.right].filter((p): p is V3 => !!p);

/** 0 standing up, 1 right down by the floor. */
export const bentFor = (h: HandsAt): number => clamp((STANDS_TO - Math.min(STANDS_TO, ...given(h).map((p) => p.y))) / 0.78, 0, 1);

/** `joints` with the hands where they are wanted, as near as these arms get. */
export function reaching(joints: JointWorldMap, h: HandsAt): JointWorldMap {
  const wants = given(h);
  if (!wants.length) return joints;
  const was = joints as unknown as Record<string, V3>;
  const { strain = 0, load = 0 } = h;
  // Down by the knees for what is low, and a little under any weight.
  const k = clamp(bentFor(h) + 0.16 * Math.abs(strain) + 0.07 * load, 0, 1);
  const mid = { x: (was.lHip!.x + was.rHip!.x) / 2, y: (was.lHip!.y + was.rHip!.y) / 2, z: (was.lHip!.z + was.rHip!.z) / 2 };
  // Whoever pushes has their feet behind them, and whoever pulls or carries has them out in front.
  const down = { y: -0.5 * k * (mid.y / HIP), z: -0.17 * k + 0.13 * strain - 0.05 * load };
  const tipped = (lean: number) => {
    const [c, s] = [Math.cos(lean), Math.sin(lean)];
    return (p: V3): V3 => {
      const [y, z] = [p.y - mid.y, p.z - mid.z];
      return { x: p.x, y: mid.y + down.y + y * c - z * s, z: mid.z + down.z + z * c + y * s };
    };
  };
  // Bent from the knees and the hips, and a little further for what is out of arm's reach.
  let lean = 1.1 * bentFor(h) + (strain > 0 ? 0.42 : 0.3) * strain - 0.12 * load;
  const short = (at: (p: V3) => V3) =>
    Math.max(
      ...(['left', 'right'] as const).map((side) => {
        const to = h[side];
        if (!to) return 0;
        const from = at(was[side === 'left' ? 'lShoulder' : 'rShoulder']!);
        return Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) - (UPPER + FORE - 0.02);
      }),
    );
  lean += clamp(short(tipped(lean)) * 1.5, 0, 0.55);
  const upper = tipped(lean);
  const out: Record<string, V3> = {};
  for (const [key, p] of Object.entries(was)) if (p) out[key] = LEGS.has(key) ? { ...p } : upper(p);
  for (const side of ['l', 'r'] as const) {
    const sign = side === 'l' ? 1 : -1;
    if (k > 0 || strain) {
      const hip = was[`${side}Hip`]!;
      const at = { x: hip.x, y: hip.y + down.y, z: hip.z + down.z };
      const leg = bend(at, was[`${side}Ankle`]!, THIGH, SHIN, { x: 0.35 * sign * k, y: 0, z: 1 });
      Object.assign(out, { [`${side}Hip`]: at, [`${side}Knee`]: leg.mid, [`${side}Ankle`]: leg.end });
    }
    const to = side === 'l' ? h.left : h.right;
    if (!to) continue;
    // Elbows hang down and out, and go out to the side when the hand is up by the head.
    const from = out[`${side}Shoulder`]!;
    const up = clamp((to.y - from.y) / 0.2, 0, 1);
    const arm = bend(from, to, UPPER, FORE, { x: (0.45 + 0.75 * up) * sign, y: -1 + 0.6 * up, z: -0.35 });
    Object.assign(out, { [`${side}Elbow`]: arm.mid, [`${side}Wrist`]: arm.end });
  }
  return out as unknown as JointWorldMap;
}

/** The same for a body that stands still, breathing. */
export const reachingStill = (h: HandsAt, seconds: number): JointWorldMap => reaching(gaitBody({ ...freshGait(), t: seconds }), h);

/** With both hands on something big the whole body has to do with it, and not only the arms. */
export const wholeBody = (h: HandsAt | undefined): boolean => !!h && (bentFor(h) > 0.04 || h.strain !== undefined || !!h.load);
