import type { JointWorldMap } from '../rig3d/rig3d-types';
import { targetsOfBody } from '../rig3d/anime-body-shape';

// A body type for drawn figures. The 3D rig builds its bones from the same numbers; here they scale the lengths a drawn
// figure is posed with, and the poses and strides that are kept as joints in metres.

/** Multiples of an ordinary drawn figure's measurements. */
export interface Body2D {
  head: number;
  leg: number;
  torso: number;
  upperArm: number;
  foreArm: number;
  neck: number;
  neckLen: number;
  shoulder: number;
  hip: number;
  waist: number;
  arm: number;
  thigh: number;
  calf: number;
}

const made = new WeakMap<object, Body2D>();
/** Null without a chosen body type: the figure is drawn as its art style draws everyone. */
export function body2DOf(shape: Readonly<Record<string, number>> | null | undefined): Body2D | null {
  if (!shape) return null;
  let body = made.get(shape);
  if (!body) {
    const t = targetsOfBody(shape);
    body = {
      head: t.head,
      leg: t.leg,
      torso: t.torso,
      upperArm: t.upperArmLen ?? 1,
      foreArm: t.forearmLen ?? 1,
      neck: t.neckGirth,
      neckLen: t.neckLength,
      shoulder: t.shoulder ?? 1,
      hip: t.hip ?? 1,
      waist: t.waist ?? 1,
      arm: t.armGirth,
      thigh: t.thigh ?? 1,
      calf: t.calf,
    };
    made.set(shape, body);
  }
  return body;
}

/** Super-deformed, about three heads tall: what a drawn figure turns into when it is seen from above or far off. */
export const CHIBI_SHAPE: Readonly<Record<string, number>> = {
  head: 1.7,
  legs: 0.56,
  torso: 0.68,
  upperArms: 0.64,
  forearms: 0.62,
  neck: 0.85,
  neckLength: 0.6,
  shoulders: 0.8,
  hips: 0.92,
  waist: 1.08,
  arms: 1.12,
  thighs: 0.98,
  calves: 1.12,
};
const eased = new Map<number, WeakMap<object, Readonly<Record<string, number>>>>();
const ORDINARY = {};
/** Every proportion part of the way from somebody's own body type to the chibi one, 0 to 1. */
export function chibiShape(own: Readonly<Record<string, number>> | undefined, amount: number): Readonly<Record<string, number>> | undefined {
  const k = Math.round(Math.max(0, Math.min(1, amount)) * 100) / 100;
  if (k <= 0) return own;
  if (k >= 1) return CHIBI_SHAPE;
  const from = own ?? ORDINARY;
  let of = eased.get(k);
  if (!of) eased.set(k, (of = new WeakMap()));
  let shape = of.get(from);
  if (!shape) {
    const mixed: Record<string, number> = { ...from };
    for (const [key, to] of Object.entries(CHIBI_SHAPE)) {
      const was = (from as Record<string, number>)[key] ?? 1;
      mixed[key] = was + (to - was) * k;
    }
    of.set(from, (shape = mixed));
  }
  return shape;
}

/** From the base of the neck to the middle of the head, as a multiple of the ordinary distance: a bigger head sits higher, so its chin stays clear. */
export const headRise = (b: Body2D): number => (0.036 * b.neckLen + 0.115 * b.head) / 0.151;

/** Hair is drawn in head sizes. On a bigger head or a shorter body it is this much shorter, so it ends at the same place on them. */
export const hairReach = (b: Body2D): number => Math.min(1, (0.48 * b.torso + 0.151 * headRise(b)) / (0.631 * b.head));

type V = { x: number; y: number; z: number };
const FACE = ['nose', 'lEye', 'rEye', 'lEar', 'rEar'] as const;
const LIMBS = [
  ['Shoulder', 'Elbow', 'Wrist'],
  ['Hip', 'Knee', 'Ankle'],
] as const;

/**
 * The same pose in a body of other proportions. Every part keeps its direction and only its length changes, and the
 * lowest point stays as far off the ground as it was. For poses in ordinary measurements only: joints read off a 3D rig
 * have the body's proportions already.
 */
export function reshapeJoints(joints: JointWorldMap, body: Body2D | null): JointWorldMap {
  const from = joints as unknown as Record<string, V | undefined>;
  const { neck, head, lHip, rHip, lShoulder, rShoulder } = from;
  if (!body || !neck || !lHip || !rHip) return joints;
  const out: Record<string, V> = {};
  const move = (key: string, base: V, start: V, k: number) => {
    const j = from[key];
    if (!j) return start;
    return (out[key] = { x: start.x + (j.x - base.x) * k, y: start.y + (j.y - base.y) * k, z: start.z + (j.z - base.z) * k });
  };
  const hips = { x: (lHip.x + rHip.x) / 2, y: (lHip.y + rHip.y) / 2, z: (lHip.z + rHip.z) / 2 };
  const newNeck = move('neck', hips, hips, body.torso);
  if (head) {
    const newHead = move('head', neck, newNeck, headRise(body));
    for (const key of FACE) move(key, head, newHead, body.head);
  }
  const yoke =
    lShoulder && rShoulder ? { x: (lShoulder.x + rShoulder.x) / 2, y: (lShoulder.y + rShoulder.y) / 2, z: (lShoulder.z + rShoulder.z) / 2 } : neck;
  const newYoke = { x: newNeck.x + yoke.x - neck.x, y: newNeck.y + yoke.y - neck.y, z: newNeck.z + yoke.z - neck.z };
  for (const side of ['l', 'r'])
    for (const [i, [root, mid, end]] of LIMBS.entries()) {
      const [at, knee] = [from[side + root], from[side + mid]];
      if (!at) continue;
      const start = i ? move(side + root, hips, hips, body.hip) : move(side + root, yoke, newYoke, body.shoulder);
      const bend = move(side + mid, at, start, i ? body.leg : body.upperArm);
      if (knee) move(side + end, knee, bend, i ? body.leg : body.foreArm);
    }
  const lowest = (all: Record<string, V | undefined>) => Math.min(...Object.values(all).map((j) => j?.y ?? Infinity));
  const lift = lowest(from) - lowest(out);
  for (const j of Object.values(out)) j.y += lift;
  return { ...joints, ...out } as unknown as JointWorldMap;
}
