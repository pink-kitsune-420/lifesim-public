import type { LinkSpec, Pose, Quat, Shape, SolidSpec } from '../physics/solid';
import type { JointWorldMap } from '../rig3d/rig3d-types';
import { bend, headAt, outOf, type V3 } from './fight-body';
import { tween, type Joints } from './fallen-pose';
import { freshGait, gaitBody } from './gait-body';
import { turnedBy } from './tilted';

// A body as solid parts that hang together at its joints, for when it falls: made from the joints every view draws it from,
// and read back into the same joints. Nothing here knows about the game. `at` is where somebody stands, and which way they face.

export interface Stands {
  x: number;
  y: number;
  z: number;
  yawRad: number;
}
const PARTS = ['hips', 'chest', 'head', 'lThigh', 'rThigh', 'lShin', 'rShin', 'lUpper', 'rUpper', 'lFore', 'rFore'] as const;
export type BodyPart = (typeof PARTS)[number];
/** What share of somebody each part weighs. */
const SHARE: Record<BodyPart, number> = {
  hips: 0.17,
  chest: 0.31,
  head: 0.08,
  lThigh: 0.1,
  rThigh: 0.1,
  lShin: 0.06,
  rShin: 0.06,
  lUpper: 0.03,
  rUpper: 0.03,
  lFore: 0.03,
  rFore: 0.03, // prettier-ignore
};
/** What each joint is fixed to. */
const ON: Partial<Record<keyof Joints, BodyPart>> = {
  neck: 'chest',
  lShoulder: 'chest',
  rShoulder: 'chest',
  lHip: 'hips',
  rHip: 'hips',
  lKnee: 'lThigh',
  rKnee: 'rThigh',
  lAnkle: 'lShin',
  rAnkle: 'rShin', // prettier-ignore
  lElbow: 'lUpper',
  rElbow: 'rUpper',
  lWrist: 'lFore',
  rWrist: 'rFore',
};

const v = (x: number, y: number, z: number): V3 => ({ x, y, z });
const less = (a: V3, b: V3): V3 => v(a.x - b.x, a.y - b.y, a.z - b.z);
const plus = (a: V3, b: V3, k = 1): V3 => v(a.x + b.x * k, a.y + b.y * k, a.z + b.z * k);
const dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const size = (a: V3): number => Math.hypot(a.x, a.y, a.z);
const unit = (a: V3): V3 => plus(v(0, 0, 0), a, 1 / (size(a) || 1));
const cross = (a: V3, b: V3): V3 => v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const mid = (a: V3, b: V3, k = 0.5): V3 => plus(a, less(b, a), k);

/** The turn that has +y go `up`, and +x as near to `left` as that leaves it. */
function turnTo(up: V3, left: V3): Quat {
  const y = unit(up);
  let x = plus(left, y, -dot(left, y));
  if (size(x) < 1e-3) x = Math.abs(y.y) < 0.9 ? cross(y, v(0, 1, 0)) : v(1, 0, 0);
  x = unit(x);
  const z = cross(x, y);
  const t = x.x + y.y + z.z;
  const q: Quat =
    t > 0
      ? [y.z - z.y, z.x - x.z, x.y - y.x, 1 + t]
      : x.x > y.y && x.x > z.z
        ? [1 + x.x - y.y - z.z, x.y + y.x, z.x + x.z, y.z - z.y]
        : y.y > z.z
          ? [x.y + y.x, 1 + y.y - x.x - z.z, y.z + z.y, z.x - x.z]
          : [z.x + x.z, y.z + z.y, 1 + z.z - x.x - y.y, x.y - y.x];
  const l = Math.hypot(...q);
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}
const back = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];

const MID = Math.PI / 180;
/** How each joint bends, and how much it holds against it, in newton metres for somebody of 70 kg. */
const arm = (side: 1 | -1) => ({ a: [-0.55 * side, 0.45, -0.7] as const, b: [0, 1, 0] as const, most: 112 * MID });
const leg = (side: 1 | -1) => [
  { a: [-0.12 * side, Math.cos(48 * MID), -Math.sin(48 * MID)] as const, b: [0, 1, 0] as const, most: 68 * MID },
  // Knees and toes don't come round to the back.
  { a: [1, 0, 0] as const, b: [1, 0, 0] as const, most: 58 * MID },
];
const spine = (bends: number, turns: number) => [
  { a: [0, 1, 0] as const, b: [0, 1, 0] as const, most: bends * MID },
  { a: [1, 0, 0] as const, b: [1, 0, 0] as const, most: turns * MID },
];

/** How hard it is thrown, by how high up a part of them is, in metres a second. */
export type Flung = (height: number) => V3;

export class Ragdoll {
  readonly solids: SolidSpec[] = [];
  readonly links: LinkSpec[] = [];
  private readonly own = new Map<keyof Joints, { part: BodyPart; p: readonly [number, number, number] }>();
  private readonly scale: number;
  /** Its joints as it starts, in the world. */
  readonly start: Joints;

  /** `tall` is next to an ordinary grown-up, and `tone` how much life is left in them: 1 is somebody who tries to stay up. */
  constructor(
    readonly id: string,
    from: JointWorldMap,
    at: Stands,
    o: { tall: number; kg: number; flung: Flung; tone?: number },
  ) {
    this.scale = o.tall;
    const own = from as unknown as Joints;
    const j = Object.fromEntries(
      Object.entries(own).map(([k, p]) => [k, outOf(v(p.x * o.tall, p.y * o.tall, p.z * o.tall), at)]),
    ) as unknown as Joints;
    this.start = j;
    const pelvis = mid(j.lHip, j.rHip);
    const waist = mid(pelvis, j.neck, 0.36);
    const k = o.tall;
    const box = (w: number, h: number, d: number, y = 0, z = 0): Shape => ({ kind: 'box', w: w * k, h: h * k, d: d * k, y: y * k, z: z * k });
    const poses = {} as Record<BodyPart, Pose>;
    const put = (part: BodyPart, low: V3, up: V3, left: V3, shapes: Shape[]) => {
      const q = turnTo(up, left);
      poses[part] = { ...low, q };
      const mass = o.kg * SHARE[part];
      const middle = plus(low, unit(up), size(up) / 2);
      const go = o.flung(Math.max(0, (middle.y - at.y) / k));
      this.solids.push({ id: this.of(part), kin: id, shapes, mass, grip: 0.6, bounce: 0.02, ...low, q, vx: go.x, vy: go.y, vz: go.z });
    };
    const across = less(j.lHip, j.rHip);
    const chestUp = less(j.neck, waist);
    const long = (a: V3, b: V3) => size(less(a, b)) / k;
    put('hips', plus(pelvis, unit(less(waist, pelvis)), -0.1 * k), less(waist, pelvis), across, [box(0.31, 0.1 + long(waist, pelvis), 0.19)]);
    put('chest', waist, chestUp, less(j.lShoulder, j.rShoulder), [box(0.32, long(j.neck, waist), 0.2)]);
    const headUp = less(j.head, j.neck);
    put('head', j.neck, headUp, less(j.lEar, j.rEar), [{ kind: 'ball', r: 0.1 * k, y: (long(j.head, j.neck) - 0.09) * k }]);
    for (const s of ['l', 'r'] as const) {
      const [hip, knee, ankle] = [j[`${s}Hip`], j[`${s}Knee`], j[`${s}Ankle`]];
      const [shoulder, elbow, wrist] = [j[`${s}Shoulder`], j[`${s}Elbow`], j[`${s}Wrist`]];
      put(`${s}Thigh`, knee, less(hip, knee), across, [box(0.13, long(hip, knee), 0.13)]);
      // A foot on the end of it, so that they don't lie with their heels in the floor.
      put(`${s}Shin`, ankle, less(knee, ankle), across, [box(0.1, long(knee, ankle), 0.1), box(0.085, 0.07, 0.23, -0.07, 0.06)]);
      // Elbows bend about whatever is across from the way they are bent now.
      const fold = cross(less(shoulder, elbow), less(elbow, wrist));
      const hinge = size(fold) > 1e-3 ? plus(v(0, 0, 0), fold, -1) : less(j.lShoulder, j.rShoulder);
      put(`${s}Upper`, elbow, less(shoulder, elbow), hinge, [box(0.085, long(shoulder, elbow), 0.085)]);
      // A hand on the end, past the wrist.
      put(`${s}Fore`, wrist, less(elbow, wrist), hinge, [box(0.07, long(elbow, wrist), 0.07), box(0.07, 0.1, 0.035, -0.1)]);
    }
    const local = (part: BodyPart, p: V3): readonly [number, number, number] => {
      const pose = poses[part];
      return turnedBy(back(pose.q), p.x - pose.x, p.y - pose.y, p.z - pose.z);
    };
    for (const [key, p] of Object.entries(j) as [keyof Joints, V3][]) {
      const part = ON[key] ?? 'head';
      this.own.set(key, { part, p: local(part, p) });
    }
    const strong = (o.tone ?? 0.5) * (o.kg / 70) * k;
    const link = (a: BodyPart, b: BodyPart, p: V3, stiff: number, how: Pick<LinkSpec, 'cones' | 'hinge'>) =>
      this.links.push({ a: this.of(a), b: this.of(b), pa: local(a, p), pb: local(b, p), stiff: stiff * strong, ...how });
    link('hips', 'chest', waist, 45, { cones: spine(38, 35) });
    link('chest', 'head', j.neck, 9, { cones: spine(42, 55) });
    for (const s of ['l', 'r'] as const) {
      const side = s === 'l' ? 1 : -1;
      link('hips', `${s}Thigh`, j[`${s}Hip`], 26, { cones: leg(side) });
      link(`${s}Thigh`, `${s}Shin`, j[`${s}Knee`], 20, { hinge: { axis: [1, 0, 0], least: 0, most: 2.4 } });
      link('chest', `${s}Upper`, j[`${s}Shoulder`], 9, { cones: [arm(side)] });
      link(`${s}Upper`, `${s}Fore`, j[`${s}Elbow`], 6, { hinge: { axis: [1, 0, 0], least: -2.5, most: 0 } });
    }
  }
  of(part: BodyPart): string {
    return `${this.id}:${part}`;
  }
  /** The part an id stands for, or null when it is somebody else's. */
  partOf(id: string): BodyPart | null {
    return id.startsWith(`${this.id}:`) ? (id.slice(this.id.length + 1) as BodyPart) : null;
  }
  /** Where its joints are by now, in the world. Null once any of it is gone. */
  joints(pose: (id: string) => Pose | null): Joints | null {
    const at = new Map<BodyPart, Pose>();
    for (const part of PARTS) {
      const p = pose(this.of(part));
      if (!p) return null;
      at.set(part, p);
    }
    const out = {} as Joints;
    for (const [key, { part, p }] of this.own) {
      const b = at.get(part)!;
      const [x, y, z] = turnedBy(b.q, ...p);
      out[key] = v(b.x + x, b.y + y, b.z + z);
    }
    return out;
  }
  get tall(): number {
    return this.scale;
  }
}

/** Joints in the world as somebody's own, who is this tall and stands there. */
export function ownJoints(j: Joints, at: Stands, tall: number): Joints {
  const [sin, cos] = [Math.sin(at.yawRad), Math.cos(at.yawRad)];
  return Object.fromEntries(
    Object.entries(j).map(([key, p]) => {
      const [x, z] = [p.x - at.x, p.z - at.z];
      return [key, v((x * cos - z * sin) / tall, (p.y - at.y) / tall, (z * cos + x * sin) / tall)];
    }),
  ) as unknown as Joints;
}
/** Whether they lie on their face, and which way they would sit up or get on their knees. */
export function liesHow(j: Joints): { prone: boolean; yawRad: number; x: number; z: number } {
  const pelvis = mid(j.lHip, j.rHip);
  const along = less(j.neck, pelvis);
  const front = cross(less(j.lShoulder, j.rShoulder), along);
  const prone = front.y < 0;
  // Sitting up they look to where their feet are, and on hands and knees to where their head is.
  const way = prone ? along : plus(v(0, 0, 0), along, -1);
  return { prone, yawRad: Math.hypot(way.x, way.z) > 0.05 ? Math.atan2(way.x, way.z) : Math.atan2(front.x, front.z), x: pelvis.x, z: pelvis.z };
}

// -------------------------------------------------------------------------------------------------------- getting up

const THIGH = 0.43;
const SHIN = 0.42;
interface Sketch {
  hip: V3;
  up: V3;
  look: V3;
  hands: [V3, V3];
  feet: [V3, V3];
  /** Which way the knees go. */
  knees: [V3, V3];
}
/** A whole body from a few spots: where its hips, hands and feet are, and which way it is up. */
function body({ hip, up, look, hands, feet, knees }: Sketch): Joints {
  const neck = plus(hip, unit(up), 0.48);
  const out = { ...headAt(neck, unit(plus(up, v(0, 0.4, 0))), unit(look)) } as Joints;
  for (const [i, s] of (['l', 'r'] as const).entries()) {
    const side = i ? -1 : 1;
    const shoulder = plus(plus(neck, unit(up), -0.036), v(0.148 * side, 0, 0));
    const hipAt = plus(hip, v(0.094 * side, 0, 0));
    const a = bend(shoulder, hands[i]!, 0.275, 0.245, v(0.6 * side, -0.1, -0.8));
    const l = bend(hipAt, feet[i]!, THIGH, SHIN, knees[i]!);
    Object.assign(out, { [`${s}Shoulder`]: shoulder, [`${s}Elbow`]: a.mid, [`${s}Wrist`]: a.end });
    Object.assign(out, { [`${s}Hip`]: hipAt, [`${s}Knee`]: l.mid, [`${s}Ankle`]: l.end });
  }
  return out;
}
const SITS = body({
  hip: v(0, 0.13, -0.05),
  up: v(0, 0.92, -0.34),
  look: v(0, -0.25, 1),
  hands: [v(0.27, 0.05, -0.36), v(-0.27, 0.05, -0.36)],
  feet: [v(0.13, 0.08, 0.5), v(-0.15, 0.08, 0.4)],
  knees: [v(0.1, 1, 0.1), v(-0.1, 1, 0.1)],
});
const CROUCHES = body({
  hip: v(0, 0.4, -0.16),
  up: v(0, 0.72, 0.66),
  look: v(0, -0.3, 1),
  hands: [v(0.2, 0.42, 0.3), v(-0.24, 0.2, 0.2)],
  feet: [v(0.13, 0.07, 0.1), v(-0.13, 0.07, -0.04)],
  knees: [v(0.3, 0.1, 1), v(-0.3, 0.1, 1)],
});
const ALL_FOURS = body({
  hip: v(0, 0.48, -0.22),
  up: v(0, 0.14, 1),
  look: v(0, -0.7, 0.8),
  hands: [v(0.17, 0.05, 0.3), v(-0.17, 0.05, 0.26)],
  feet: [v(0.11, 0.09, -0.6), v(-0.11, 0.09, -0.62)],
  knees: [v(0, -1, 0.5), v(0, -1, 0.5)],
});
const ONE_KNEE = body({
  hip: v(0, 0.48, -0.1),
  up: v(0, 0.92, 0.36),
  look: v(0, -0.25, 1),
  hands: [v(0.14, 0.54, 0.22), v(-0.24, 0.45, 0.14)],
  feet: [v(0.12, 0.07, 0.2), v(-0.1, 0.1, -0.46)],
  knees: [v(0.1, 0.4, 1), v(0, -1, 0.5)],
});
const STANDS = gaitBody(freshGait()) as unknown as Joints;
const GETS_UP = {
  back: [[0.55, SITS], [1.05, CROUCHES], [1.5, STANDS]], // prettier-ignore
  front: [[0.6, ALL_FOURS], [1.15, ONE_KNEE], [1.65, STANDS]], // prettier-ignore
} as const;
export const upAfter = (prone: boolean): number => GETS_UP[prone ? 'front' : 'back'].at(-1)![0] as number;
const ease = (k: number) => k * k * (3 - 2 * k);
/** Limbs swing round their joints, and not through the floor. */
function aboveFloor(j: Joints): Joints {
  for (const key of ['lWrist', 'rWrist', 'lElbow', 'rElbow', 'lKnee', 'rKnee', 'lAnkle', 'rAnkle'] as const)
    if (j[key].y < 0.035) j[key] = { ...j[key], y: 0.035 };
  return j;
}
/** So many seconds into getting up, from how they lay. */
export function gettingUp(lay: Joints, prone: boolean, t: number): Joints {
  let [since, was] = [0, lay];
  for (const [until, pose] of GETS_UP[prone ? 'front' : 'back']) {
    if (t < until) return aboveFloor(tween(was, pose, ease(Math.max(0, (t - since) / (until - since)))));
    [since, was] = [until, pose];
  }
  return STANDS;
}

// -------------------------------------------------------------------------------------------------------- losing balance

/** How far off the floor a body is that falls: joints lie a little above it even when it touches. */
export function offFloor(joints: JointWorldMap): number {
  let low = Infinity;
  for (const [key, p] of Object.entries(joints))
    if (p && !/Ear|Eye|nose|head/.test(key)) low = Math.min(low, p.y - (/Wrist|Elbow/.test(key) ? 0.045 : 0.075));
  return Math.max(0, low);
}
/** How far somebody is off balance in their own terms, in radians: ahead, and toward their left. */
export interface OffBalance {
  ahead: number;
  aside: number;
}
/** Somebody about to go over: the upper body gone that way, and the arms out against it. */
export function unsteady(joints: JointWorldMap, off: OffBalance, hands?: { left?: unknown; right?: unknown }): JointWorldMap {
  const much = Math.hypot(off.ahead, off.aside);
  if (much < 0.01) return joints;
  const was = joints as unknown as Joints;
  const hip = mid(was.lHip, was.rHip);
  const way = v(off.aside / much, 0, off.ahead / much);
  const [c, s] = [Math.cos(much), Math.sin(much)];
  // The hips go the other way, and a little down.
  const moved = plus(v(0, -0.16 * much * much - 0.03 * much, 0), way, -0.12 * much);
  const tip = (p: V3): V3 => {
    const d = less(p, hip);
    const along = dot(d, way);
    const flat = along * c + d.y * s;
    return plus(plus(plus(hip, plus(d, way, -along)), way, flat), v(moved.x, d.y * c - along * s - d.y + moved.y, moved.z));
  };
  const out = { ...was } as Joints;
  for (const key of Object.keys(was) as (keyof Joints)[]) if (was[key] && !/Hip|Knee|Ankle/.test(key)) out[key] = tip(was[key]);
  const k = Math.min(1, much / 0.35);
  for (const [s, side, held] of [
    ['l', 1, hands?.left],
    ['r', -1, hands?.right],
  ] as const) {
    // prettier-ignore
    const hipAt = plus(was[`${s}Hip`], moved);
    const l = bend(hipAt, was[`${s}Ankle`], THIGH, SHIN, v(0.15 * side, 0, 1));
    Object.assign(out, { [`${s}Hip`]: hipAt, [`${s}Knee`]: l.mid, [`${s}Ankle`]: l.end });
    const shoulder = out[`${s}Shoulder`];
    if (held) {
      // What they have hold of they don't let go.
      const a = bend(shoulder, was[`${s}Wrist`], 0.275, 0.245, v(0.5 * side, -1, -0.35));
      Object.assign(out, { [`${s}Elbow`]: a.mid, [`${s}Wrist`]: a.end });
      continue;
    }
    // The arm on the side they go to reaches for something, and the other one goes up.
    const to = Math.sign(off.aside || 1) === side && Math.abs(off.aside) > Math.abs(off.ahead);
    const flung = plus(shoulder, v(0.4 * side, to ? -0.16 : 0.12, 0.1 + 0.28 * Math.max(0, way.z)));
    const a = bend(shoulder, mid(out[`${s}Wrist`], flung, k), 0.275, 0.245, v(0.4 * side, -0.6, -0.6));
    Object.assign(out, { [`${s}Elbow`]: a.mid, [`${s}Wrist`]: a.end });
  }
  return out as unknown as JointWorldMap;
}
