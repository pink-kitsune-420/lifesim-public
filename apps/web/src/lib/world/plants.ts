import type { Season } from '@lifesim/bundled';
import type { PropPart } from './prop-parts';
import { ball, box, cyl, shade } from './prop-parts';

// What grows, in the same shared parts as everything else: wood is solid, and leaves, blades and flower heads are soft.
// A tree is its trunk and boughs with a clump of leaves where each bough ends, so that it can lose its leaves in
// winter, or a bough to an axe, and still be the same tree. Every view draws these parts.

/** How the edge of a clump of leaves is cut. */
export type LeafCut = 'broad' | 'small' | 'needle';
/** What a flower looks like close to. */
export type BloomForm = 'daisy' | 'cup' | 'bell' | 'spike' | 'puff' | 'star';

/** Drawn soft: they move in the wind, and are laid over the wood that carries them. */
export const isSoft = (p: { s: string }): boolean => p.s === 'leaves' || p.s === 'blades' || p.s === 'bloom';

/** One clump of leaves, `w` across. `y` is its underside. */
export const leaves = (x: number, y: number, z: number, w: number, h: number, c: string, seed: number, cut: LeafCut = 'broad'): PropPart => ({
  s: 'leaves',
  x,
  y,
  z,
  w,
  h,
  d: w,
  c,
  cut,
  seed: Math.round(seed),
  over: true,
});
/** Blades out of one root: `n` of them, spreading `w` across at the top. `tip` is the colour they end in. */
export const blades = (x: number, z: number, w: number, h: number, c: string, tip: string, n: number, seed: number, frond = false): PropPart => ({
  s: 'blades',
  x,
  y: 0,
  z,
  w,
  h,
  d: w,
  c,
  cap: tip,
  n,
  seed,
  over: true,
  ...(frond ? { frond } : {}),
});
/** One flower on its stem: `w` across the head, `h` to the top of it. `eye` is its middle. */
export const bloom = (x: number, z: number, w: number, h: number, c: string, eye: string, form: BloomForm, seed: number): PropPart => ({
  s: 'bloom',
  x,
  y: 0,
  z,
  w,
  h,
  d: w,
  c,
  cap: eye,
  form,
  seed,
  over: true,
});
/** A bough from where it leaves the tree to its tip: `dx` and `dz` across, `h` up. */
export const limb = (x: number, y: number, z: number, dx: number, h: number, dz: number, thick: number, c: string, taper = 0.45): PropPart => ({
  s: 'limb',
  x,
  y,
  z,
  w: thick,
  h,
  d: thick,
  c,
  taper,
  lean: [dx, dz],
});

export interface Wind {
  /** Seconds that have gone by. */
  t: number;
  /** 0 for a still day, 1 for a fresh breeze, 2 and more for a storm. */
  force: number;
}
/** How far the air pushes at a spot, from -1 to 1 on a breezy day. The 3D views work out the same in their shader. */
export const gustAt = (wind: Wind | undefined, x: number, z: number): number => {
  if (!wind?.force) return 0;
  const phase = x * 0.35 + z * 0.27;
  return wind.force * (Math.sin(wind.t * 0.9 + phase) * 0.6 + Math.sin(wind.t * 2.3 + phase * 1.7) * 0.4);
};
/** The same sum for a shader: `uWind` is seconds and force. */
export const GUST_GLSL = /* glsl */ `
uniform vec2 uWind;
float gustAt(vec3 p) {
  float phase = p.x * 0.35 + p.z * 0.27;
  return uWind.y * (sin(uWind.x * 0.9 + phase) * 0.6 + sin(uWind.x * 2.3 + phase * 1.7) * 0.4);
}`;

/** A number from 0 to 1 that is always the same for the same two. */
export function speck(seed: number, i: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(i + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

type Rnd = () => number;
const whole = (rnd: Rnd) => Math.floor(rnd() * 1e6);
const LEAF = '#4f8d57';
const LEAF_LIGHT = '#74b06c';

/** Boughs in a ring, each with a clump of leaves at its end. */
function ring(
  out: PropPart[],
  rnd: Rnd,
  at: { n: number; from: number; up: number; reach: number; size: number; tall: number; turn: number; thick: number },
  bark: string,
  leaf: string,
  cut: LeafCut = 'broad',
) {
  for (let i = 0; i < at.n; i++) {
    const a = at.turn + ((i + rnd() * 0.4 - 0.2) / at.n) * Math.PI * 2;
    const reach = at.reach * (0.85 + rnd() * 0.3);
    const up = at.up * (0.85 + rnd() * 0.3);
    const [dx, dz] = [Math.cos(a) * reach, Math.sin(a) * reach];
    const size = at.size * (0.88 + rnd() * 0.26);
    if (at.thick) out.push(limb(0, at.from, 0, dx * 0.92, up, dz * 0.92, at.thick, shade(bark, rnd() * 0.1 - 0.05)));
    out.push(leaves(dx, at.from + up - size * at.tall * 0.42, dz, size, size * at.tall, shade(leaf, rnd() * 0.12 - 0.06), whole(rnd), cut));
  }
}

/** The usual tree of streets and parks. Its seed settles whether it is a lime, a maple or something slimmer. */
export function streetTree(rnd: Rnd, leaf = LEAF): PropPart[] {
  const tone = shade(leaf, rnd() * 0.16 - 0.08);
  const bark = shade('#6e4c34', rnd() * 0.16 - 0.08);
  const [fork, r, high, n] = ([
    [2.0, 1.35, 1.0, 4],
    [2.1, 1.6, 0.72, 5],
    [1.95, 1.0, 1.35, 4],
  ][Math.floor(rnd() * 3)] ?? [2, 1.35, 1, 4]) as [number, number, number, number];
  const h = fork + rnd() * 0.5;
  const turn = rnd() * 6;
  const out = [limb(0, 0, 0, 0, 0.22, 0, 0.42, shade(bark, -0.08), 0.72), cyl(0, 0.14, 0, 0.31, h, bark, 0.72)];
  ring(out, rnd, { n, from: h - 0.1, up: 0.7 * high, reach: r * 0.72, size: r * 1.12, tall: 0.84, turn, thick: 0.15 }, bark, shade(tone, -0.1));
  ring(out, rnd, { n: n - 1, from: h, up: 1.55 * high + 0.1, reach: r * 0.5, size: r * 1.1, tall: 0.86, turn: turn + 0.7, thick: 0.12 }, bark, shade(tone, 0.04)); // prettier-ignore
  out.push(limb(0, h, 0, 0.05, 2 * high, 0.03, 0.17, bark));
  out.push(leaves(0.04, h + 1.6 * high + 0.1, 0.02, r * 1.08, r * 0.92, shade(tone, 0.14), whole(rnd)));
  return out;
}

/** Low and wide: a short stout trunk that forks early. */
export function oakTree(rnd: Rnd, leaf = '#5b8a48'): PropPart[] {
  const tone = shade(leaf, rnd() * 0.16 - 0.08);
  const bark = shade('#64482f', rnd() * 0.12 - 0.06);
  const h = 1.75 + rnd() * 0.5;
  const r = 2 + rnd() * 0.7;
  const turn = rnd() * 6;
  const out = [limb(0, 0, 0, 0, 0.3, 0, 0.86, shade(bark, -0.1), 0.66), cyl(0, 0.2, 0, 0.56, h, bark, 0.78)];
  ring(out, rnd, { n: 5, from: h, up: 1.25, reach: r * 0.8, size: r * 0.98, tall: 0.68, turn, thick: 0.26 }, bark, shade(tone, -0.1));
  ring(out, rnd, { n: 3, from: h + 0.2, up: 2.1, reach: r * 0.42, size: r * 1.02, tall: 0.7, turn: turn + 0.5, thick: 0.2 }, bark, shade(tone, 0.05));
  out.push(leaves(rnd() * 0.4 - 0.2, h + 2.35, 0, r * 0.95, r * 0.62, shade(tone, 0.14), whole(rnd)));
  return out;
}

/** White bark with dark marks, and small leaves that hang. Often two stems from one root. */
export function birchTree(rnd: Rnd, leaf = '#8fb35c', bark = '#ebe7dc'): PropPart[] {
  const tone = shade(leaf, rnd() * 0.16 - 0.08);
  const stems = rnd() < 0.35 ? 2 : 1;
  const out: PropPart[] = [];
  for (let k = 0; k < stems; k++) {
    const h = (3.9 + rnd() * 1.1) * (k ? 0.8 : 1);
    const [fx, fz] = k ? [0.55, 0.1] : [stems > 1 ? -0.18 : 0.06, 0];
    const at = (t: number): [number, number] => [(k ? 0.14 : 0) + fx * t, fz * t];
    const foot = at(0)[0];
    out.push(limb(foot, 0, 0, fx, h, fz, k ? 0.17 : 0.21, bark, 0.4));
    for (const t of [0.13, 0.27, 0.36, 0.5]) {
      const [x, z] = at(t + rnd() * 0.05);
      out.push(cyl(x, h * t, z, (k ? 0.17 : 0.21) * (1.04 - t * 0.6) + 0.012, 0.045 + rnd() * 0.05, '#4c4a45', 0.98));
    }
    const n = k ? 4 : 5;
    for (let i = 0; i < n; i++) {
      const t = 0.56 + (i / n) * 0.42;
      const [x, z] = at(t);
      const a = i * 2.4 + rnd() + k * 2;
      const reach = (1 - (t - 0.56) * 1.5) * 0.62;
      const size = 1.3 - (t - 0.56) * 1.15 + rnd() * 0.16;
      if (reach > 0.2) out.push(limb(x, h * t - 0.15, z, Math.cos(a) * reach, 0.5, Math.sin(a) * reach, 0.07, shade(bark, -0.2), 0.3));
      out.push(leaves(x + Math.cos(a) * reach, h * t - size * 0.42, z + Math.sin(a) * reach, size, size * 1.08, shade(tone, (t - 0.76) * 0.5 + rnd() * 0.08), whole(rnd), 'small')); // prettier-ignore
    }
    out.push(leaves(at(1)[0], h - 0.5, at(1)[1], 0.86, 1.05, shade(tone, 0.16), whole(rnd), 'small'));
  }
  return out;
}

/** A spruce in tiers down from a point, or a bare red-barked trunk with dark clouds at its top. */
export function pineTree(rnd: Rnd, leaf = '#3c7250'): PropPart[] {
  const tone = shade(leaf, rnd() * 0.16 - 0.08);
  if (rnd() < 0.3) {
    const h = 4.4 + rnd() * 1.4;
    const lean = rnd() * 0.5 - 0.25;
    const bark = '#8d5a3c';
    const out = [limb(0, 0, 0, 0, 0.24, 0, 0.44, '#5d4331', 0.7), limb(0, 0, 0, lean, h, 0, 0.32, bark, 0.5)];
    for (const [t, a, reach, size] of [
      [0.68, 0.4, 0.95, 1.35],
      [0.76, 3.4, 1.05, 1.5],
      [0.88, 1.9, 0.7, 1.6],
      [0.98, 5, 0.6, 1.5],
      [1.08, 0, 0, 1.35],
    ] as const) {
      // prettier-ignore
      const b = a + rnd() * 0.8;
      const [dx, dz] = [Math.cos(b) * reach, Math.sin(b) * reach];
      if (reach) out.push(limb(lean * t, h * t - 0.45, 0, dx, 0.55, dz, 0.12, bark, 0.4));
      out.push(leaves(lean * Math.min(1, t) + dx, h * t - 0.2, dz, size, size * 0.52, shade(tone, (t - 0.9) * 0.5 + 0.04), whole(rnd), 'small'));
    }
    return out;
  }
  const h = 4.6 + rnd() * 2.6;
  const r = 1.9 + rnd() * 0.6;
  // Branches start above head height, and each tier hides the top of the one below.
  const tiers = 6;
  const out = [limb(0, 0, 0, 0, 0.2, 0, 0.36, '#4d3728', 0.8), cyl(0, 0.1, 0, 0.29, h * 0.7, '#5d4331', 0.5)];
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const w = r * 1.35 * (1 - t) ** 0.82 + 0.16;
    out.push(
      leaves(
        rnd() * 0.08 - 0.04,
        1.7 + h * t * 0.84,
        rnd() * 0.08 - 0.04,
        w,
        h * (0.34 - t * 0.06),
        shade(tone, t * 0.22 - 0.1),
        whole(rnd),
        'needle',
      ),
    );
  }
  return out;
}

/** Bare, with its bark going grey. */
export function deadTree(rnd: Rnd): PropPart[] {
  const h = 2.6 + rnd() * 1.6;
  const c = shade('#7d7468', rnd() * 0.14 - 0.07);
  const out = [limb(0, 0, 0, 0, 0.2, 0, 0.48, shade(c, -0.12), 0.72), limb(0, 0.05, 0, 0.1, h * 0.62, 0, 0.34, c, 0.72)];
  out.push(limb(0.1, h * 0.6, 0, 0.25, h * 0.42, 0.05, 0.24, c, 0.15));
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + rnd();
    const [y, long, tall] = [h * (0.4 + i * 0.09), 0.5 + rnd() * 0.5, 0.6 + rnd() * 0.4];
    const [dx, dz] = [Math.cos(a) * long, Math.sin(a) * long];
    out.push(limb(0.08, y, 0, dx, tall, dz, 0.15, c, 0.25));
    out.push(limb(0.08 + dx * 0.6, y + tall * 0.6, dz * 0.6, dx * 0.2 + 0.15, 0.4, dz * 0.5 - 0.1, 0.06, shade(c, 0.08), 0.2));
  }
  return out;
}

export function bush(rnd: Rnd, w: number, leaf = LEAF): PropPart[] {
  const tone = shade(leaf, rnd() * 0.18 - 0.09);
  const out: PropPart[] = [];
  const n = 4;
  for (let i = 0; i < n; i++) {
    const size = w * (0.5 + rnd() * 0.16);
    const x = ((i + 0.5) / n - 0.5) * w * 0.78;
    out.push(leaves(x, -0.06, (rnd() - 0.5) * 0.22, size, size * (0.82 + rnd() * 0.16), shade(tone, rnd() * 0.18 - 0.1), whole(rnd)));
  }
  out.push(leaves((rnd() - 0.5) * 0.2, 0.18, -0.04, w * 0.6, w * 0.5, shade(tone, 0.1), whole(rnd)));
  return out;
}

export function fern(rnd: Rnd, leaf = '#5a9552'): PropPart[] {
  const tone = shade(leaf, rnd() * 0.14 - 0.07);
  return [
    blades(-0.12, -0.04, 0.95, 0.5, shade(tone, -0.2), tone, 8, whole(rnd), true),
    blades(0.2, 0.08, 0.7, 0.36, shade(tone, -0.14), shade(tone, 0.14), 6, whole(rnd), true),
  ];
}

export function grassTuft(rnd: Rnd, w = 0.9, c = '#6f9a58', tip = '#a3c07c'): PropPart[] {
  const out: PropPart[] = [];
  for (let i = 0; i < 3; i++) {
    const h = 0.2 + rnd() * 0.24;
    out.push(
      blades((i / 2 - 0.5) * w * 0.7, (rnd() - 0.5) * 0.24, 0.34, h, shade(c, rnd() * 0.14 - 0.1), shade(tip, rnd() * 0.12 - 0.06), 7, whole(rnd)),
    );
  }
  return out;
}

export function reeds(rnd: Rnd, w: number, c = '#6f9150', tip = '#9db269'): PropPart[] {
  const out: PropPart[] = [];
  for (let i = 0; i < 3; i++) out.push(blades(w * (i / 2 - 0.5) * 0.76, rnd() * 0.3 - 0.15, 0.42, 0.95 + rnd() * 0.45, c, tip, 7, whole(rnd)));
  for (let i = 0; i < 3; i++) {
    const [x, z, h] = [w * ((i + 0.3 + rnd() * 0.4) / 3 - 0.5), rnd() * 0.3 - 0.15, 1.05 + rnd() * 0.5];
    out.push(cyl(x, 0, z, 0.022, h, '#7d8a4c'), cyl(x, h - 0.06, z, 0.075, 0.24, '#7a5334', 0.9));
  }
  return out;
}

export interface FlowerLook {
  form: BloomForm;
  /** Across the head, and from the ground to the top of it, in metres. */
  w: number;
  h: number;
  petals: readonly string[];
  eye: string;
  /** How many stand together. */
  n: number;
}
/** What flowers in the wild and in beds, a little larger than life so that they can be told apart from where you stand. */
export const FLOWERS = {
  daisy: { form: 'daisy', w: 0.13, h: 0.2, petals: ['#fbf9f0'], eye: '#f0c23c', n: 7 },
  poppy: { form: 'cup', w: 0.15, h: 0.4, petals: ['#d9432f', '#e2563b'], eye: '#2b2226', n: 5 },
  buttercup: { form: 'cup', w: 0.09, h: 0.26, petals: ['#f3cd36'], eye: '#d99f1e', n: 8 },
  cornflower: { form: 'star', w: 0.13, h: 0.38, petals: ['#4f6fd0', '#5f82de'], eye: '#3a3f8c', n: 5 },
  bluebell: { form: 'bell', w: 0.1, h: 0.34, petals: ['#6a6fd2', '#7c84dd'], eye: '#4f50a8', n: 6 },
  foxglove: { form: 'spike', w: 0.15, h: 0.86, petals: ['#c56aa6', '#d98bbd'], eye: '#f3dcea', n: 3 },
  lavender: { form: 'spike', w: 0.08, h: 0.42, petals: ['#8f78c8', '#a08ad6'], eye: '#6f5ba6', n: 9 },
  clover: { form: 'puff', w: 0.1, h: 0.18, petals: ['#d58fb4', '#efe3ea'], eye: '#b86a96', n: 8 },
  dandelion: { form: 'puff', w: 0.11, h: 0.2, petals: ['#f2c62e'], eye: '#dba018', n: 6 },
  tulip: { form: 'cup', w: 0.12, h: 0.36, petals: ['#d8475a', '#f0b73e', '#f3e9ee', '#a34fa0'], eye: '#3b2b30', n: 6 },
  daffodil: { form: 'star', w: 0.15, h: 0.34, petals: ['#f6de5a', '#fbf2c4'], eye: '#f0a02e', n: 6 },
  aster: { form: 'star', w: 0.12, h: 0.34, petals: ['#a27cc9', '#c79ad8'], eye: '#f0c23c', n: 7 },
  heather: { form: 'spike', w: 0.07, h: 0.3, petals: ['#a56fa8', '#c48bb4'], eye: '#8a558f', n: 11 },
  flag: { form: 'star', w: 0.16, h: 0.66, petals: ['#f0cf3a'], eye: '#b9861c', n: 4 },
  snowdrop: { form: 'bell', w: 0.08, h: 0.17, petals: ['#f8fbf6'], eye: '#9cc27e', n: 8 },
} as const satisfies Record<string, FlowerLook>;
export type FlowerId = keyof typeof FLOWERS;

/** The kinds of ground wild things choose between. */
export type Habitat = 'town' | 'meadow' | 'wood' | 'moor' | 'marsh' | 'hill';
/** What is out where, and when. Nothing listed means nothing in flower. */
const IN_FLOWER: Record<Habitat, Partial<Record<Season, readonly FlowerId[]>>> = {
  town: { spring: ['tulip', 'daffodil', 'daisy'], summer: ['lavender', 'daisy', 'clover', 'poppy'], autumn: ['aster'], winter: [] },
  meadow: { spring: ['buttercup', 'daisy', 'dandelion'], summer: ['poppy', 'cornflower', 'daisy', 'clover'], autumn: ['aster', 'clover'] },
  wood: { spring: ['bluebell', 'bluebell', 'daffodil'], summer: ['foxglove', 'daisy'], winter: ['snowdrop'] },
  moor: { spring: ['buttercup', 'heather'], summer: ['heather'], autumn: ['heather'] },
  marsh: { spring: ['buttercup', 'flag'], summer: ['flag', 'clover'] },
  hill: { spring: ['daffodil', 'dandelion'], summer: ['cornflower', 'foxglove', 'daisy'], autumn: ['aster'] },
};
/** Which flower grows at a spot now, or null while there is none. Without seasons it is always early summer. */
export function flowerAt(habitat: Habitat, season: Season | undefined, seed: number): FlowerId | null {
  const out = IN_FLOWER[habitat][season ?? 'summer'] ?? [];
  return out.length ? out[Math.floor(speck(seed, 7) * out.length)]! : null;
}

/** A few of the same flower, standing in their own leaves. */
export function flowerPatch(id: FlowerId, w: number, d: number, seed: number): PropPart[] {
  const f: FlowerLook = FLOWERS[id];
  const r = (i: number) => speck(seed, i);
  const c = f.petals[Math.floor(r(1) * f.petals.length)]!;
  const out: PropPart[] = [
    blades(-w * 0.18, 0, 0.42, f.h * 0.55, '#55813f', '#7fa85a', 7, seed + 3),
    blades(w * 0.2, 0.06, 0.38, f.h * 0.48, '#4d7a3c', '#77a052', 6, seed + 5),
  ];
  for (let i = 0; i < f.n; i++) {
    const [a, q] = [i * 2.4 + r(i + 20), Math.sqrt((i + 0.5) / f.n)];
    out.push(bloom(Math.cos(a) * q * w * 0.44, Math.sin(a) * q * d * 0.4, f.w * (0.85 + r(i + 40) * 0.3), f.h * (0.78 + r(i + 60) * 0.4), shade(c, r(i + 80) * 0.14 - 0.07), f.eye, f.form, seed + i)); // prettier-ignore
  }
  return out;
}

/** Something green in a pot: leafy, upright or trailing, as its seed has it. */
export function pottedPlant(rnd: Rnd, size: number, pot: PropPart[], top: number): PropPart[] {
  const pick = Math.floor(rnd() * 3);
  const up = (p: PropPart): PropPart => ({ ...p, y: p.y + top });
  if (pick === 0)
    return [
      ...pot,
      up(blades(0, 0, size * 0.62, 0.78, '#3f7a4a', '#8dbb6a', 9, whole(rnd))),
      up(blades(0.03, 0.04, size * 0.8, 0.5, '#4a8651', '#a5c878', 7, whole(rnd))),
    ];
  if (pick === 1)
    return [
      ...pot,
      up(blades(0, -0.02, size * 1.35, 0.62, '#3d7a4b', '#74b06c', 9, whole(rnd), true)),
      up(blades(0.02, 0.05, size * 1.1, 0.34, '#4f8d57', '#8cc27a', 7, whole(rnd), true)),
    ];
  return [
    ...pot,
    cyl(0, top, 0, 0.045, 0.42, '#7a5b3f', 0.8),
    up(leaves(0, 0.2, 0, 0.46, 0.42, LEAF, whole(rnd), 'small')),
    up(leaves(-0.15, 0.4, 0.05, 0.36, 0.34, shade(LEAF_LIGHT, -0.06), whole(rnd), 'small')),
    up(leaves(0.15, 0.44, -0.04, 0.35, 0.34, shade(LEAF, 0.06), whole(rnd), 'small')),
    up(leaves(0.02, 0.6, 0.02, 0.34, 0.32, LEAF_LIGHT, whole(rnd), 'small')),
  ];
}

/** A tree cut down or fallen, with moss along the top. */
export const fallenLog = (w: number): PropPart[] => [
  limb(-w / 2, 0.19, 0, w, 0.012, 0, 0.38, '#6e4f37', 0.9),
  limb(-w / 2 - 0.012, 0.19, 0, 0.024, 0.01, 0, 0.32, '#c9a678', 1),
  limb(w / 2 - 0.012, 0.19, 0, 0.024, 0.01, 0, 0.29, '#c9a678', 1),
  limb(w * 0.18, 0.3, 0.06, 0.12, 0.2, 0.1, 0.09, '#6e4f37', 0.7),
  { ...ball(w * 0.12, 0.3, 0, w * 0.4, '#7d9a55', 0.16), d: 0.3 },
];
