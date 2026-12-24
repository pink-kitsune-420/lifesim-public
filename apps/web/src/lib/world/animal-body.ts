import { shade } from './prop-parts';

/**
 * Animals as rounded tubes along a skeleton, in metres: facing +Z, +X to their own left, feet on 0. Every view draws
 * these same shapes, so an animal steps, grazes and lies down the same way whether it is painted or modelled.
 */

export type V3 = readonly [x: number, y: number, z: number];

/** A rounded limb or body through a few points, each with its own half-width. */
export interface Tube {
  pts: readonly (readonly [x: number, y: number, z: number, r: number])[];
  c: string;
  /** Lies against another shape: no outline of its own where they meet. */
  soft?: boolean;
}
/** A patch of another colour lying on a surface, seen only from the side it faces. */
export interface Mark {
  at: V3;
  /** Which way it faces; unit length. */
  n: V3;
  r: number;
  /** Longer along the body than it is high. */
  long?: number;
  c: string;
  /** Eyes: always drawn crisp. */
  eye?: boolean;
  /** Lies on the coat of the body, and ends where the body does. */
  skin?: boolean;
}
export interface AnimalShape {
  tubes: Tube[];
  /** Which of them is the body. */
  barrel: number;
  marks: Mark[];
}

/** What it is doing with its body. Everything is 0 to 1 unless it says otherwise. */
export interface AnimalPose {
  /** Where in a stride it is, in whole strides. */
  stride: number;
  /** 0 standing, 1 walking, 2 running. */
  pace: number;
  graze: number;
  sit: number;
  lie: number;
  /** Radians the head is turned to its left. */
  look: number;
  /** Side to side, -1 to 1. */
  tail: number;
  /** A slow breath, -1 to 1. */
  breath: number;
  /** Something in its mouth. */
  stick?: boolean;
}
export const STILL: AnimalPose = { stride: 0, pace: 0, graze: 0, sit: 0, lie: 0, look: 0, tail: 0, breath: 0 };

export type AnimalBody = 'dog' | 'horse' | 'cow' | 'sheep' | 'hen';
type FourLegged = Exclude<AnimalBody, 'hen'>;

interface Build {
  /** Height of the back over the front and hind legs, and where along the body each pair stands. */
  front: { y: number; z: number };
  hind: { y: number; z: number };
  /** Half-widths of the chest, belly and rump. */
  chest: number;
  belly: number;
  rump: number;
  /** Half the gap between left and right legs. */
  stance: number;
  /** Half-widths of a leg at the top, the knee and above the foot. */
  leg: readonly [number, number, number];
  foot: number;
  /** Where the top of the neck is held, from its root: up and forward. */
  neck: { up: number; out: number; r0: number; r1: number };
  /** Head: length to the nose, half-width at the brow and at the nose, and how steeply it points down. */
  head: { long: number; brow: number; nose: number; dip: number };
  /** Metres covered by a walking and a running stride. */
  stride: readonly [number, number];
}

const BUILDS: Record<FourLegged, Build> = {
  horse: {
    front: { y: 1.5, z: 0.5 },
    hind: { y: 1.5, z: -0.56 },
    chest: 0.31,
    belly: 0.33,
    rump: 0.33,
    stance: 0.17,
    leg: [0.13, 0.062, 0.044],
    foot: 0.07,
    neck: { up: 0.62, out: 0.5, r0: 0.24, r1: 0.13 },
    head: { long: 0.52, brow: 0.125, nose: 0.078, dip: 0.95 },
    stride: [1.75, 3.6],
  },
  cow: {
    front: { y: 1.32, z: 0.55 },
    hind: { y: 1.34, z: -0.62 },
    chest: 0.36,
    belly: 0.41,
    rump: 0.35,
    stance: 0.19,
    leg: [0.125, 0.07, 0.052],
    foot: 0.075,
    neck: { up: 0.12, out: 0.48, r0: 0.25, r1: 0.17 },
    head: { long: 0.44, brow: 0.145, nose: 0.105, dip: 0.72 },
    stride: [1.5, 2.6],
  },
  sheep: {
    front: { y: 0.72, z: 0.27 },
    hind: { y: 0.72, z: -0.3 },
    chest: 0.23,
    belly: 0.26,
    rump: 0.24,
    stance: 0.11,
    leg: [0.055, 0.033, 0.026],
    foot: 0.034,
    neck: { up: 0.17, out: 0.2, r0: 0.15, r1: 0.1 },
    head: { long: 0.21, brow: 0.078, nose: 0.052, dip: 0.6 },
    stride: [0.8, 1.6],
  },
  dog: {
    front: { y: 0.54, z: 0.21 },
    hind: { y: 0.52, z: -0.25 },
    chest: 0.115,
    belly: 0.095,
    rump: 0.1,
    stance: 0.075,
    leg: [0.05, 0.027, 0.022],
    foot: 0.034,
    neck: { up: 0.17, out: 0.14, r0: 0.085, r1: 0.068 },
    head: { long: 0.17, brow: 0.076, nose: 0.034, dip: 0.12 },
    stride: [0.75, 1.9],
  },
};

const HEN_STRIDE = [0.34, 0.8] as const;
/** How far one stride carries it. */
export const strideOf = (body: AnimalBody, pace: number): number => {
  const [walk, run] = body === 'hen' ? HEN_STRIDE : BUILDS[body].stride;
  return pace <= 1 ? walk : walk + (run - walk) * Math.min(1, pace - 1);
};

/** The space it takes up, for ordering and for reaching it. */
export const ANIMAL_SIZE: Record<AnimalBody, { w: number; h: number; d: number }> = {
  horse: { w: 0.66, h: 2.15, d: 2.2 },
  cow: { w: 0.8, h: 1.55, d: 2.2 },
  sheep: { w: 0.56, h: 0.98, d: 1.15 },
  dog: { w: 0.26, h: 0.78, d: 0.95 },
  hen: { w: 0.24, h: 0.44, d: 0.44 },
};
/** Where a rider's seat is on its back. */
export const SADDLE = { y: 1.52, z: -0.02 } as const;

interface Coat {
  body: string;
  /** Legs below the knee, nose and tail when they differ. */
  legs?: string;
  face?: string;
  nose: string;
  hair: string;
  hoof: string;
  under?: string;
  spots?: string;
  blaze?: string;
}
const COATS: Record<FourLegged, Record<string, Coat>> = {
  horse: {
    bay: { body: '#8a5232', legs: '#3a2a24', nose: '#5a3a2c', hair: '#2e2320', hoof: '#4a4038', blaze: '#efe6d8' },
    chestnut: { body: '#a9653a', legs: '#e6d8c4', nose: '#7d4a30', hair: '#c98a50', hoof: '#7a6a58', blaze: '#f3eadc' },
    grey: { body: '#b9bcc0', legs: '#7c8087', nose: '#6b6e76', hair: '#e2e3e4', hoof: '#50525a' },
    black: { body: '#3d3a40', nose: '#2a282e', hair: '#221f26', hoof: '#2d2b30', blaze: '#e9e4dc' },
    dun: { body: '#c9a672', legs: '#5b4a3a', nose: '#7f664a', hair: '#4a3c30', hoof: '#4a4038' },
  },
  cow: {
    red: { body: '#9c5534', nose: '#d3a08c', hair: '#7a3f26', hoof: '#4b3f36', under: '#c08a66' },
    pied: { body: '#ede7dc', nose: '#d8a59a', hair: '#d8cfc0', hoof: '#4b4540', spots: '#3b3539', face: '#3b3539', blaze: '#ede7dc' },
    cream: { body: '#dcc59c', nose: '#c79a86', hair: '#c4a878', hoof: '#6a5b48' },
  },
  sheep: {
    white: { body: '#efe9dc', legs: '#d8c8b0', face: '#e6d8c4', nose: '#b58a7c', hair: '#efe9dc', hoof: '#4b443e' },
    blackface: { body: '#e8e2d4', legs: '#3a3638', face: '#3a3638', nose: '#2a282a', hair: '#e8e2d4', hoof: '#2c2a2c' },
    brown: { body: '#8d6f56', legs: '#5a4638', face: '#5a4638', nose: '#3c302a', hair: '#8d6f56', hoof: '#352c28' },
  },
  dog: {
    brown: { body: '#94694a', nose: '#2b2527', hair: '#7a5338', hoof: '#d9b894', under: '#d9b894' },
    grey: { body: '#8d8f94', nose: '#2b2a2e', hair: '#73757b', hoof: '#c9cacc', under: '#c9cacc' },
    black: { body: '#3f3b40', nose: '#1d1b1e', hair: '#2e2b2f', hoof: '#a97a4e', under: '#a97a4e' },
    golden: { body: '#d9ab66', nose: '#3a2c28', hair: '#c49250', hoof: '#efd9ac', under: '#efd9ac' },
    collie: { body: '#38343a', nose: '#1d1b1e', hair: '#38343a', hoof: '#f1ece2', under: '#f1ece2', blaze: '#f1ece2' },
  },
};

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const mix = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const on = (p: V3, r: number) => [p[0], p[1], p[2], r] as const;

/** The joint between two bones of these lengths, bending toward +z when `bend` is 1. */
function joint(a: V3, b: V3, la: number, lb: number, bend: 1 | -1): V3 {
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const d = Math.max(1e-4, Math.min(la + lb - 1e-4, Math.hypot(dy, dz)));
  const along = (la * la - lb * lb + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, la * la - along * along)) * bend;
  const [uy, uz] = [dy / d, dz / d];
  // Square to the leg, toward the front.
  return [lerp(a[0], b[0], la / (la + lb)), a[1] + uy * along + uz * off, a[2] + uz * along - uy * off];
}

/** Where a foot is in its step: back along the ground, then up and forward. */
function step(phase: number, down: number): { z: number; y: number } {
  const p = ((phase % 1) + 1) % 1;
  if (p < down) return { z: 0.5 - p / down, y: 0 };
  const t = (p - down) / (1 - down);
  const ease = t * t * (3 - 2 * t);
  return { z: -0.5 + ease, y: Math.sin(t * Math.PI) };
}

/** When each foot lands: walking goes round the corners, running gathers and stretches. */
const WALK = { lh: 0, lf: 0.25, rh: 0.5, rf: 0.75 };
const TROT = { lh: 0, lf: 0.5, rh: 0.5, rf: 1 };
const RUN = { lh: 0, lf: 0.42, rh: 0.12, rf: 0.56 };

/** Feathers, wing, tail and neck of a hen. Comb and legs are the same on all of them. */
const HENS: Record<string, { body: string; wing: string; tail: string; neck: string }> = {
  red: { body: '#a9572f', wing: '#8d4424', tail: '#3f3230', neck: '#c97b3d' },
  speckled: { body: '#8d8a88', wing: '#6d6a6b', tail: '#4b484c', neck: '#c9c4bb' },
  white: { body: '#f0ebe0', wing: '#ded7c8', tail: '#e6e0d2', neck: '#f6f2e9' },
  black: { body: '#37343c', wing: '#2b2931', tail: '#26303a', neck: '#4a3a34' },
};

/** A hen: a boat of feathers on two thin legs, with a head that stays put while the rest walks on. */
function henShape(coatId: string, pose: AnimalPose): AnimalShape {
  const c = HENS[coatId] ?? HENS.red!;
  const go = Math.min(1, pose.pace);
  const low = pose.lie * 0.115;
  const peck = pose.graze * (0.62 + 0.38 * pose.breath);
  const jerk = Math.sin(pose.stride * Math.PI * 4) * 0.025 * go;
  const y = 0.2 - low + Math.abs(Math.sin(pose.stride * Math.PI * 2)) * 0.012 * go;
  const tubes: Tube[] = [];
  for (const side of [1, -1]) {
    const s = step(pose.stride + (side > 0 ? 0 : 0.5), 0.6);
    const foot: V3 = [side * 0.045, 0.012 + s.y * 0.05 * go, 0.01 + s.z * 0.13 * go];
    if (pose.lie < 0.6)
      tubes.push(
        { pts: [on([side * 0.045, y - 0.05, -0.01], 0.034), on(joint([side * 0.045, y - 0.06, -0.01], foot, 0.09, 0.09, -1), 0.013), on(foot, 0.01)], c: '#d9a441' },
        { pts: [on([foot[0], foot[1], foot[2] - 0.025], 0.008), on([foot[0], foot[1] - 0.003, foot[2] + 0.045], 0.009)], c: '#d9a441' },
      ); // prettier-ignore
  }
  const barrel = tubes.length;
  const puff = 1 + pose.lie * 0.12 + pose.breath * 0.01;
  tubes.push({ pts: [on([0, y + 0.045, -0.12], 0.055), on([0, y + 0.005, -0.045], 0.098 * puff), on([0, y + 0.01, 0.045], 0.1 * puff), on([0, y + 0.045, 0.105], 0.07)], c: c.body }); // prettier-ignore
  // Tail up, wings folded.
  tubes.push({
    pts: [on([0, y + 0.06, -0.12], 0.05), on([pose.tail * 0.01, y + 0.14, -0.18], 0.042), on([pose.tail * 0.02, y + 0.19, -0.2], 0.02)],
    c: c.tail,
  });
  for (const side of [1, -1]) tubes.push({ pts: [on([side * 0.082, y + 0.035, 0.05], 0.035), on([side * 0.092, y + 0.02, -0.03], 0.042), on([side * 0.06, y + 0.045, -0.13], 0.016)], c: c.wing, soft: true }); // prettier-ignore
  const root: V3 = [0, y + 0.055, 0.1];
  const head = mix([Math.sin(pose.look) * 0.05, y + 0.185, 0.135 + jerk], [Math.sin(pose.look) * 0.03, 0.05, 0.235], peck);
  const dip = lerp(0.1, 1.05, peck);
  const f: V3 = [Math.sin(pose.look) * Math.cos(dip), -Math.sin(dip), Math.cos(pose.look) * Math.cos(dip)];
  const brow: V3 = [0, Math.cos(dip), Math.sin(dip)];
  const at = (z: number, x = 0, up = 0): V3 => [head[0] + f[0] * z + x * Math.cos(pose.look), head[1] + f[1] * z + brow[1] * up, head[2] + f[2] * z + brow[2] * up - x * Math.sin(pose.look)]; // prettier-ignore
  const red = '#cc3b34';
  tubes.push(
    { pts: [on(root, 0.062), on(mix(root, head, 0.55), 0.043), on(head, 0.032)], c: c.neck, soft: true },
    { pts: [on(at(-0.012, 0, 0.034), 0.01), on(at(0.006, 0, 0.046), 0.013), on(at(0.026, 0, 0.034), 0.009)], c: red },
    { pts: [on(head, 0.035), on(at(0.018), 0.027)], c: c.neck, soft: true },
    { pts: [on(at(0.034), 0.014), on(at(0.062, 0, -0.006), 0.005)], c: '#e0ad4b' },
    { pts: [on(at(0.026, 0, -0.026), 0.011), on(at(0.026, 0, -0.044), 0.01)], c: red },
  );
  const marks: Mark[] = [1, -1].map((side) => ({
    at: at(0.012, side * 0.03, 0.008),
    n: [Math.cos(pose.look) * side, 0, -Math.sin(pose.look) * side] as const,
    r: 0.0075,
    c: '#1c1718',
    eye: true,
  }));
  if (coatId === 'speckled')
    for (let i = 0; i < 14; i++) {
      const [t, a, side] = [((i * 5) % 14) / 14, 0.1 + ((i * 3) % 7) / 6, i % 2 ? 1 : -1];
      const n: V3 = [Math.cos(a) * side, Math.sin(a), 0];
      marks.push({ at: [n[0] * 0.097, y + n[1] * 0.097, -0.09 + t * 0.17], n, r: 0.011, c: '#e9e4da', skin: true });
    }
  return { tubes, barrel, marks };
}

export function animalShape(body: AnimalBody, coatId: string, pose: AnimalPose): AnimalShape {
  if (body === 'hen') return henShape(coatId, pose);
  const b = BUILDS[body];
  const coat = COATS[body][coatId] ?? Object.values(COATS[body])[0]!;
  const tubes: Tube[] = [];
  const marks: Mark[] = [];
  const pace = Math.min(2, Math.max(0, pose.pace));
  const go = Math.min(1, pace);
  const fast = Math.max(0, pace - 1);
  const lie = pose.lie;
  const sit = pose.sit * (1 - lie);

  // The body rides up and down over the steps, and rocks when it runs.
  const bob = Math.sin(pose.stride * Math.PI * 4) * 0.012 * go * b.front.y + Math.sin(pose.stride * Math.PI * 2) * 0.05 * fast * b.front.y;
  const rock = Math.cos(pose.stride * Math.PI * 2) * 0.05 * fast * b.front.y;
  const lowFront = b.chest * 1.02 + b.chest;
  const lowHind = b.rump * 0.98 + b.rump;
  const frontTop = lerp(b.front.y, lowFront, lie) + bob + rock;
  const hindTop = lerp(lerp(b.hind.y, b.rump * 2.3, sit), lowHind, lie) + bob - rock;
  const sitIn = sit * 0.16 * b.front.y;
  const chest: V3 = [0, frontTop - b.chest, b.front.z - sitIn * 0.4];
  const rump: V3 = [0, hindTop - b.rump, b.hind.z + sitIn];
  const wool = body === 'sheep';

  // Legs, each from inside the body to the ground.
  const legC = coat.legs ?? (body === 'dog' && coat.under && coatId !== 'golden' ? coat.body : shade(coat.body, -0.08));
  const thighC = coat.legs && body !== 'sheep' ? coat.body : legC;
  const long = strideOf(body, pace);
  const feet: Record<string, V3> = {};
  for (const side of [1, -1] as const)
    for (const end of ['f', 'h'] as const) {
      const key = `${side > 0 ? 'l' : 'r'}${end}` as keyof typeof WALK;
      const trot = Math.max(0, 1 - Math.abs(pace - 1.25) * 2.5);
      const phase = pace < 1.3 ? lerp(WALK[key], TROT[key], trot) : RUN[key];
      const s = step(pose.stride + phase, lerp(0.62, 0.34, fast));
      const root = end === 'f' ? chest : rump;
      const homeZ = (end === 'f' ? b.front.z : b.hind.z - 0.02 * b.hind.y) + (end === 'h' ? sit * b.front.y * 0.42 : 0);
      const reach = long * 0.5 * lerp(0.62, 0.34, fast) * (end === 'f' ? 1 : 0.95) * 1.6;
      const lifted = s.y * go * b.front.y * lerp(0.1, 0.24, fast);
      let foot: V3 = [side * b.stance * (1 - fast * 0.25), b.foot * 0.6 + lifted, homeZ + s.z * reach * go];
      const hip: V3 = [side * b.stance * 0.86, root[1] - (end === 'f' ? b.chest * 0.15 : 0), root[2]];
      if (lie > 0) {
        // Folded underneath, hooves tucked in front of the chest or beside the belly.
        const tucked: V3 =
          body === 'dog' && end === 'f'
            ? [side * b.stance, b.foot, chest[2] + b.front.y * 0.5]
            : [side * b.stance * (end === 'f' ? 1.15 : 1.75), b.foot, root[2] + (end === 'f' ? 0.02 : 0.42) * b.front.y];
        foot = mix(foot, tucked, lie);
      }
      feet[key] = foot;
      const upright = (end === 'f' ? b.front.y - b.chest : b.hind.y - b.rump) - b.foot * 0.6;
      const [r0, r1, r2] = b.leg;
      if (end === 'f') {
        const knee = joint(hip, foot, upright * 0.53, upright * 0.5, 1);
        tubes.push({ pts: [on(hip, r0 * 1.25), on(mix(hip, knee, 0.55), lerp(r0, r1, 0.55)), on(knee, r1)], c: thighC });
        tubes.push({ pts: [on(knee, r1), on(mix(knee, foot, 0.8), r2), on(foot, r2 * 1.1)], c: legC, soft: true });
      } else {
        // Thigh forward to the stifle, back to the hock, then straight down.
        const hock0: V3 = [foot[0], foot[1] + upright * 0.4, foot[2] - upright * 0.1 - lifted * 0.5];
        const hock = lie > 0 || sit > 0 ? mix(hock0, [foot[0] * 1.05, b.foot * 1.6, foot[2] - upright * 0.42], Math.max(lie, sit)) : hock0;
        const stifle = joint(hip, hock, upright * 0.36, upright * 0.36, 1);
        tubes.push({ pts: [on(hip, r0 * 1.6), on(stifle, r0 * 1.05), on(mix(stifle, hock, 0.7), r1 * 1.1), on(hock, r1)], c: thighC });
        tubes.push({ pts: [on(hock, r1), on(mix(hock, foot, 0.8), r2), on(foot, r2 * 1.1)], c: legC, soft: true });
      }
      const paw = body === 'dog';
      const toe: V3 = [foot[0], foot[1] - (paw ? 0.004 : 0.006), foot[2] + b.foot * (paw ? 0.55 : 0.2)];
      tubes.push({
        pts: [on([foot[0], foot[1] + (paw ? 0 : b.foot * 0.35), foot[2]], b.foot * (paw ? 0.8 : 0.72)), on(toe, b.foot * 0.85)],
        c: coat.hoof,
      });
    }

  // Barrel: from the rump over the belly to the chest.
  const breath = 1 + pose.breath * 0.012;
  const sag = body === 'cow' ? 0.05 : body === 'horse' ? 0.03 : body === 'dog' ? -0.025 : 0;
  const mid = mix(rump, chest, 0.5);
  const barrel: V3 = [0, mid[1] - sag, mid[2]];
  const barrelAt = tubes.length;
  const tail0: V3 = [0, rump[1] + b.rump * 0.45, rump[2] - b.rump * 0.72];
  tubes.push({
    pts: [
      on([0, rump[1] + b.rump * 0.06, rump[2] - b.rump * 0.32], b.rump * 0.86),
      on(rump, b.rump),
      on(mix(rump, barrel, 0.6), lerp(b.rump, b.belly, 0.7) * breath),
      on(barrel, b.belly * breath),
      on(mix(barrel, chest, 0.6), lerp(b.belly, b.chest, 0.6) * breath),
      on(chest, b.chest),
      on([0, chest[1] - b.chest * 0.06, chest[2] + b.chest * 0.34], b.chest * 0.82),
    ],
    c: coat.body,
  });
  if (wool) {
    // Curls, in rows round the fleece.
    for (let i = 0; i < 8; i++)
      for (let k = 0; k < 9; k++) {
        const a = -0.75 + (k / 8) * (Math.PI + 1.5);
        const t = -0.42 + (i + (k % 2) * 0.5) * 0.225;
        const c = mix(rump, chest, t);
        // Closing in over the rump and the chest.
        const end = Math.max(0, -t, t - 1);
        const r = b.belly * 0.8 * Math.sqrt(Math.max(0.1, 1 - (end / 0.62) ** 2));
        tubes.push({
          pts: [on([Math.cos(a) * r, c[1] + Math.sin(a) * r, c[2]], 0.078 + ((i * 3 + k) % 4) * 0.006)],
          c: (i * 2 + k) % 5 ? coat.body : shade(coat.body, coat.body === '#8d6f56' ? 0.07 : -0.035),
          soft: true,
        });
      }
  }
  if (coat.under && body === 'dog') {
    const p: V3 = [0, chest[1] - b.chest * 0.2, chest[2] + b.chest * 0.62];
    tubes.push({
      pts: [on([p[0], p[1] + 0.05, p[2] - 0.01], b.chest * 0.55), on([p[0], p[1] - 0.05, p[2] - 0.05], b.chest * 0.45)],
      c: coat.under,
      soft: true,
    });
  }
  if (body === 'cow') {
    tubes.push({
      pts: [on([0, rump[1] - b.rump * 0.82, rump[2] + 0.1], 0.13), on([0, rump[1] - b.rump * 0.86, rump[2] + 0.24], 0.1)],
      c: coat.nose,
      soft: true,
    });
    // Dewlap.
    tubes.push({ pts: [on([0, chest[1] - 0.12, chest[2] + 0.3], 0.13), on([0, chest[1] - 0.24, chest[2] + 0.16], 0.12)], c: coat.body, soft: true });
  }
  if (coat.spots) {
    const c = coat.spots;
    const spot = (t: number, a: number, r: number, wide = 1.35) => {
      const at = mix(rump, chest, t);
      for (const side of [1, -1]) {
        // Not the same on both sides.
        const turn = side > 0 ? a : a + 0.35;
        const n: V3 = [Math.cos(turn) * side, Math.sin(turn), 0];
        marks.push({ at: [n[0] * b.belly * 0.98, at[1] + n[1] * b.belly * 0.98, at[2] + (side > 0 ? 0 : -0.12)], n, r, long: wide, c, skin: true });
      }
    };
    spot(0.02, 0.35, 0.25);
    spot(0.5, 0.62, 0.2, 1.5);
    spot(0.98, 0.1, 0.2, 1.1);
    spot(0.62, -0.25, 0.1, 1.2);
  }

  // Neck and head. Down to the grass, round to the side, or resting on the ground.
  const root: V3 = [0, chest[1] + b.chest * (body === 'dog' ? 0.45 : 0.3), chest[2] + b.chest * 0.45];
  const down = pose.graze * (1 - lie);
  const nod = Math.sin(pose.stride * Math.PI * 4 + 0.6) * 0.03 * go * b.front.y;
  const reachY = Math.max(0.06, root[1] - b.head.long * 0.72 - b.head.nose);
  const stretch = fast * 0.35;
  const up = lerp(b.neck.up * (1 - stretch), -reachY, down) + nod;
  const out = lerp(b.neck.out * (1 + stretch * 0.5), Math.min(b.neck.out * 1.15, 0.6), down);
  const [ls, lc] = [Math.sin(pose.look * 0.55), Math.cos(pose.look * 0.55)];
  const poll: V3 = [ls * out, root[1] + up, root[2] + lc * out];
  const turnY = pose.look;
  const dip = lerp(b.head.dip - stretch, 1.05, down);
  const f: V3 = [Math.sin(turnY) * Math.cos(dip), -Math.sin(dip), Math.cos(turnY) * Math.cos(dip)];
  // Square to the face: its left, and the way its brow points.
  const left: V3 = [Math.cos(turnY), 0, -Math.sin(turnY)];
  const brow: V3 = [Math.sin(turnY) * Math.sin(dip), Math.cos(dip), Math.cos(turnY) * Math.sin(dip)];
  const { long: hl, brow: hb, nose: hn } = b.head;
  /** A point on the head: along the face, to its left, and out of the brow. */
  const at = (z: number, x = 0, y = 0): V3 => [
    poll[0] + f[0] * z + left[0] * x + brow[0] * y,
    poll[1] + f[1] * z + left[1] * x + brow[1] * y,
    poll[2] + f[2] * z + left[2] * x + brow[2] * y,
  ];
  const faceC = coat.face ?? coat.body;
  const crest = mix(root, poll, 0.5);
  const arch = body === 'horse' ? 0.07 * (1 - down) : 0;
  tubes.push({
    pts: [on(root, b.neck.r0), on([crest[0], crest[1] + arch, crest[2] - arch * 0.4], lerp(b.neck.r0, b.neck.r1, 0.55)), on(poll, b.neck.r1)],
    c: coat.body,
    soft: true,
  });

  if (body === 'horse') {
    // Mane along the crest, falling to one side, and a forelock.
    const n = 7;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = t < 0.5 ? mix(root, crest, t * 2) : mix(crest, poll, t * 2 - 1);
      const r = lerp(b.neck.r0, b.neck.r1, t);
      const back: V3 = [0, 0.8, -0.6];
      const top: V3 = [p[0], p[1] + arch * Math.sin(t * Math.PI) + back[1] * r, p[2] + back[2] * r];
      tubes.push({
        pts: [
          on(top, 0.045),
          on([top[0] - r * 0.95, top[1] - 0.1, top[2] - 0.02], 0.05),
          on([top[0] - r * 1.1, top[1] - 0.26 - 0.02 * Math.sin(i * 2), top[2] - 0.03 - pace * 0.05], 0.016),
        ],
        c: coat.hair,
        soft: i > 0,
      });
    }
  }
  if (wool) {
    const top = at(-0.01, 0, hb * 0.75);
    tubes.push({ pts: [on(top, 0.075), on(at(-0.06, 0, 0), 0.1)], c: shade(coat.body, 0.05) });
  }

  // The skull: brow, cheek, nose.
  tubes.push({
    pts: [
      on(at(-hb * 0.15), hb),
      on(at(hl * 0.26, 0, -hb * 0.1), hb * 0.93),
      on(at(hl * (body === 'dog' ? 0.5 : 0.66), 0, body === 'dog' ? -hb * 0.35 : -hb * 0.12), lerp(hb, hn, body === 'dog' ? 0.9 : 0.8)),
      on(at(hl, 0, body === 'dog' ? -hb * 0.38 : -hb * 0.1), hn),
    ],
    c: faceC,
  });
  const noseY = body === 'dog' ? -hb * 0.38 : -hb * 0.1;
  if (body === 'dog') {
    if (coat.under)
      tubes.push({ pts: [on(at(hl * 0.55, 0, noseY - 0.004), hn * 1.05), on(at(hl * 0.98, 0, noseY), hn * 1.02)], c: coat.under, soft: true });
    if (pose.stick) tubes.push({ pts: [on(at(hl * 0.86, -0.17, noseY - 0.02), 0.013), on(at(hl * 0.86, 0.19, noseY - 0.02), 0.011)], c: '#7a5638' });
    tubes.push({ pts: [on(at(hl + hn * 0.72, 0, noseY + hn * 0.45), hn * 0.46)], c: coat.nose });
  } else {
    tubes.push({ pts: [on(at(hl * 0.93, 0, noseY), hn * 1.05), on(at(hl * 1.05, 0, noseY - hn * 0.1), hn * 0.92)], c: coat.nose, soft: true });
    for (const s of [1, -1]) {
      const n: V3 = [f[0] * 0.75 + left[0] * s * 0.66, f[1] * 0.75, f[2] * 0.75 + left[2] * s * 0.66];
      const c = at(hl * 1.05, 0, noseY);
      marks.push({ at: [c[0] + n[0] * hn * 0.92, c[1] + n[1] * hn * 0.92, c[2] + n[2] * hn * 0.92], n, r: hn * 0.2, c: shade(coat.nose, -0.55) });
    }
  }
  if (coat.blaze) {
    const k = body === 'dog' ? 0.32 : 0.3;
    tubes.push({
      pts: [
        on(at(hl * 0.05, 0, hb * 0.78), hb * k),
        on(at(hl * (body === 'dog' ? 0.42 : 0.6), 0, body === 'dog' ? hb * 0.22 : hb * 0.55), hb * k * 0.9),
      ],
      c: coat.blaze,
      soft: true,
    });
  }
  for (const s of [1, -1]) {
    // Prey see sideways, hunters ahead.
    const [ex, ey, ez] = body === 'dog' ? [0.62, 0.42, 0.66] : [0.93, 0.36, 0.1];
    const z = body === 'dog' ? hl * 0.1 : hl * 0.24;
    const n: V3 = [
      left[0] * s * ex + brow[0] * ey + f[0] * ez,
      left[1] * s * ex + brow[1] * ey + f[1] * ez,
      left[2] * s * ex + brow[2] * ey + f[2] * ez,
    ];
    const c = at(z);
    const eyeR = body === 'dog' ? 0.0155 : body === 'sheep' ? 0.016 : 0.027;
    const e: V3 = [c[0] + n[0] * hb * 0.96, c[1] + n[1] * hb * 0.96, c[2] + n[2] * hb * 0.96];
    marks.push({ at: e, n, r: eyeR, c: '#1d1719', eye: true });
    marks.push({ at: [e[0] + n[0] * 0.004, e[1] + n[1] * 0.004 + eyeR * 0.4, e[2] + n[2] * 0.004], n, r: eyeR * 0.34, c: '#ffffff', eye: true });

    // Ears.
    const flick = pose.tail * 0.12 * s;
    const ear = (from: V3, to: V3, r0: number, r1: number, c: string) =>
      tubes.push({ pts: [on(from, r0), on(mix(from, to, 0.5), (r0 + r1) * 0.62), on(to, r1)], c });
    if (body === 'horse') ear(at(-0.05, s * 0.07, hb * 0.75), at(-0.17 + flick * 0.2, s * 0.095, hb * 1.75), 0.034, 0.008, coat.body);
    else if (body === 'cow') {
      ear(at(0.02, s * hb * 0.85, hb * 0.15), at(0.03, s * hb * 2.25, hb * 0.05 + flick * 0.3), 0.045, 0.022, faceC);
      const h0 = at(-0.05, s * hb * 0.62, hb * 0.62);
      tubes.push({ pts: [on(h0, 0.034), on(at(-0.05, s * hb * 1.35, hb * 0.95), 0.026), on(at(0.0, s * hb * 1.6, hb * 1.75), 0.007)], c: '#e4dac4' });
    } else if (body === 'sheep') ear(at(0, s * hb * 0.8, 0.01), at(0.02, s * hb * 2.2, -0.012 + flick * 0.1), 0.026, 0.012, faceC);
    else {
      // Folded over at the tip.
      const base = at(-0.025, s * hb * 0.62, hb * 0.62);
      const bend = at(-0.03, s * hb * 0.95, hb * 1.35);
      tubes.push({ pts: [on(base, 0.026), on(bend, 0.024), on(at(0.03, s * hb * 1.25, hb * 0.85 + flick * 0.1), 0.01)], c: coat.hair });
    }
  }

  // Tail.
  const wag = pose.tail;
  if (body === 'dog') {
    const lift = lerp(0.055, 0.0, Math.max(lie, sit));
    tubes.push({
      pts: [
        on(tail0, 0.03),
        on([wag * 0.06, tail0[1] + lift * 0.2, tail0[2] - 0.1], 0.034),
        on([wag * 0.12, tail0[1] + lift * 1.6, tail0[2] - 0.18], 0.03),
        on([wag * 0.16, tail0[1] + lift * 3.4, tail0[2] - 0.22], 0.01),
      ],
      c: coat.hair,
    });
  } else if (body === 'horse') {
    const blow = fast * 0.5;
    tubes.push({
      pts: [
        on(tail0, 0.045),
        on([wag * 0.05, tail0[1] - 0.12 + blow * 0.14, tail0[2] - 0.13 - blow * 0.12], 0.07),
        on([wag * 0.14, tail0[1] - 0.46 + blow * 0.3, tail0[2] - 0.17 - blow * 0.4], 0.075),
        on([wag * 0.24, Math.max(0.12, tail0[1] - 0.84 + blow * 0.5), tail0[2] - 0.15 - blow * 0.6], 0.015),
      ],
      c: coat.hair,
    });
  } else if (body === 'cow') {
    const tip: V3 = [wag * 0.26, Math.max(0.1, tail0[1] - 0.86), tail0[2] - 0.07];
    tubes.push({ pts: [on(tail0, 0.035), on([wag * 0.06, tail0[1] - 0.3, tail0[2] - 0.07], 0.02), on(tip, 0.018)], c: coat.body });
    tubes.push({
      pts: [on(tip, 0.03), on([tip[0] * 1.1, tip[1] - 0.09, tip[2]], 0.035), on([tip[0] * 1.2, Math.max(0.04, tip[1] - 0.19), tip[2]], 0.008)],
      c: coat.hair,
    });
  } else
    tubes.push({ pts: [on([0, tail0[1] - 0.05, tail0[2] - 0.02], 0.05), on([wag * 0.03, tail0[1] - 0.17, tail0[2] - 0.04], 0.04)], c: coat.body });

  return { tubes, marks, barrel: barrelAt };
}

/** Saddle and reins. */
export function tack(shape: AnimalShape): AnimalShape {
  const leather = '#5b3a28';
  const { y, z } = SADDLE;
  const cloth: Tube[] = [1, -1].map((s) => ({
    pts: [
      [s * 0.06, y - 0.01, z, 0.05],
      [s * 0.25, y - 0.1, z, 0.06],
      [s * 0.335, y - 0.3, z, 0.05],
    ],
    c: '#7b3b3a',
    soft: true,
  }));
  return {
    ...shape,
    tubes: [
      ...shape.tubes,
      ...cloth,
      {
        pts: [
          [0, y + 0.07, z - 0.24, 0.05],
          [0, y + 0.01, z - 0.1, 0.09],
          [0, y + 0.01, z + 0.1, 0.075],
          [0, y + 0.09, z + 0.23, 0.035],
        ],
        c: leather,
      },
    ],
  };
}

/** The neck and head apart from the rest, so that a rider can be drawn between them. */
export function splitAtNeck(shape: AnimalShape): { body: AnimalShape; neck: AnimalShape } {
  const mid = (t: Tube) => t.pts.reduce((n, p) => n + p[2], 0) / t.pts.length;
  const low = (t: Tube) => Math.min(...t.pts.map((p) => p[1]));
  const fore = (t: Tube) => mid(t) > 0.55 && low(t) > 0.95;
  const barrel = shape.tubes[shape.barrel];
  const rest = shape.tubes.filter((t) => t === barrel || !fore(t));
  return {
    body: { ...shape, tubes: rest, barrel: Math.max(0, rest.indexOf(barrel!)), marks: shape.marks.filter((m) => m.at[2] <= 0.6 || m.skin) },
    neck: {
      ...shape,
      tubes: shape.tubes.filter((t) => t !== barrel && fore(t)),
      barrel: 0,
      marks: shape.marks.filter((m) => m.at[2] > 0.6 && !m.skin),
    },
  };
}

/** The part of an animal nearest to a hand at (x, y, z), all in world metres, as a spot on its coat. */
export function coatNear(
  a: { x: number; y: number; z: number; yawRad: number; shape: AnimalShape },
  x: number,
  y: number,
  z: number,
): { x: number; y: number; z: number } {
  const [sin, cos] = [Math.sin(a.yawRad), Math.cos(a.yawRad)];
  let best = { x: a.x, y: a.y, z: a.z };
  let least = Infinity;
  for (const t of a.shape.tubes)
    for (const [px, py, pz, r] of t.pts) {
      // Not by the ears or the tail.
      if (r < 0.055 || py < 0.25) continue;
      const at = { x: a.x + px * cos + pz * sin, y: a.y + py, z: a.z + pz * cos - px * sin };
      const d = Math.hypot(x - at.x, y - at.y, z - at.z);
      if (d - r >= least || d < 1e-3) continue;
      least = d - r;
      const k = r / d;
      best = { x: at.x + (x - at.x) * k, y: at.y + (y - at.y) * k, z: at.z + (z - at.z) * k };
    }
  return best;
}
