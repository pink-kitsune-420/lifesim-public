import type { PlantForm, PlantLook } from '@lifesim/bundled';
import type { PropPart } from './prop-parts';
import { ball, box, cyl, shade } from './prop-parts';

// What grows, in the same shared parts as everything else: wood is solid, and leaves, blades and flower heads are soft.
// A tree is its trunk and boughs with a clump of leaves where each bough ends, so that it can lose its leaves in
// winter, or a bough to an axe, and still be the same tree. Every view draws these parts.

/** How the edge of a clump of leaves is cut. */
export type LeafCut = 'broad' | 'small' | 'needle';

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
export const bloom = (x: number, z: number, w: number, h: number, c: string, eye: string, form: PlantForm, seed: number): PropPart => ({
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

export type TreeSpeciesKind = 'tree' | 'oak' | 'birch' | 'pine' | 'dead-tree' | 'palm' | 'cypress' | 'willow' | 'dome-flora';

/** Coastal/arid palm: lean segmented trunk with radiating frond blades. */
export function palmTree(rnd: Rnd, leaf = '#5a944a'): PropPart[] {
  const bark = shade('#85684b', rnd() * 0.14 - 0.07);
  const tone = shade(leaf, rnd() * 0.14 - 0.07);
  const leanX = (rnd() - 0.5) * 0.65;
  const leanZ = (rnd() - 0.5) * 0.45;
  const h = 3.8 + rnd() * 1.4;
  const seg = h / 4;
  const out: PropPart[] = [];
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let i = 0; i < 4; i++) {
    const t = (i + 1) / 4;
    const dx = (leanX * t) / 2;
    const dz = (leanZ * t) / 2;
    out.push(limb(cx, cy, cz, dx, seg, dz, 0.28 - i * 0.035, shade(bark, i % 2 ? 0.06 : -0.05), 0.88));
    cx += dx;
    cy += seg;
    cz += dz;
  }
  out.push(blades(cx, cz, 2.3 + rnd() * 0.4, 0.72, tone, shade(tone, 0.16), 5, whole(rnd), true));
  out.push(leaves(cx, cy - 0.25, cz, 1.35, 0.65, shade(tone, -0.06), whole(rnd), 'broad'));
  return out;
}

/** Narrow tall columnar evergreen for Mediterranean, hillside, and medieval streets. */
export function cypressTree(rnd: Rnd, leaf = '#356045'): PropPart[] {
  const bark = shade('#5f4733', rnd() * 0.1 - 0.05);
  const tone = shade(leaf, rnd() * 0.12 - 0.06);
  const h = 3.6 + rnd() * 1.3;
  return [
    cyl(0, 0, 0, 0.26, 0.9, bark, 0.82),
    leaves(0, 0.72, 0, 0.92, h * 0.42, shade(tone, -0.08), whole(rnd), 'needle'),
    leaves(0, 0.72 + h * 0.28, 0, 0.76, h * 0.4, tone, whole(rnd), 'needle'),
    leaves(0, 0.72 + h * 0.56, 0, 0.52, h * 0.34, shade(tone, 0.1), whole(rnd), 'needle'),
  ];
}

/** Wide arched willow with softly drooping foliage skirts for riverbanks and old parks. */
export function willowTree(rnd: Rnd, leaf = '#6c9c57'): PropPart[] {
  const bark = shade('#6a533b', rnd() * 0.12 - 0.06);
  const tone = shade(leaf, rnd() * 0.14 - 0.07);
  const h = 2.1 + rnd() * 0.4;
  const r = 1.6 + rnd() * 0.4;
  const turn = rnd() * 6;
  const out = [cyl(0, 0, 0, 0.44, h, bark, 0.76)];
  ring(
    out,
    rnd,
    { n: 5, from: h - 0.25, up: 0.45, reach: r * 0.72, size: r * 0.72, tall: 1.15, turn, thick: 0.14 },
    bark,
    shade(tone, -0.08),
    'small',
  );
  out.push(leaves(0, h + 0.55, 0, r * 1.15, 0.9, shade(tone, 0.12), whole(rnd), 'small'));
  return out;
}

/** Futuristic / solarpunk sculpted canopy in a sleek planter with subtle bioluminescent tip. */
export function domeFloraTree(rnd: Rnd, leaf = '#4cc4a4', accent = '#82f0d8'): PropPart[] {
  const metal = '#cbd5e1';
  const tone = shade(leaf, rnd() * 0.14 - 0.07);
  const h = 2.3 + rnd() * 0.8;
  return [
    cyl(0, 0, 0, 0.76, 0.32, metal, 0.9),
    cyl(0, 0.3, 0, 0.24, h, shade('#4f6478', 0.08), 0.72),
    leaves(0, h + 0.15, 0, 1.45, 0.78, tone, whole(rnd), 'broad'),
    leaves(0, h + 0.58, 0, 0.95, 0.5, accent, whole(rnd), 'small'),
  ];
}

/** Deterministic era/biome tree species picker (zero unseeded RNG draws). */
export function biomeTreeKind(kit: string, seed: number, slot: 'street' | 'park' | 'wild' | 'river' = 'street'): TreeSpeciesKind {
  const id = kit.toLowerCase();
  const h = Math.abs(Math.imul(seed ^ 0x9e3779b1, 2654435761)) >>> 0;
  const pick = <T extends TreeSpeciesKind>(list: readonly T[]): T => list[h % list.length]!;
  if (id.includes('sunreach') || id.includes('arid') || id.includes('desert') || id.includes('coast') || id.includes('beach')) {
    return slot === 'river' ? pick(['palm', 'willow']) : pick(['palm', 'palm', 'cypress', 'tree']);
  }
  if (id.includes('solarpunk') || id.includes('scifi') || id.includes('orbital') || id.includes('space') || id.includes('arcane')) {
    return slot === 'park' ? pick(['dome-flora', 'birch', 'cypress']) : pick(['dome-flora', 'dome-flora', 'cypress']);
  }
  if (id.includes('ruined')) {
    return slot === 'wild' ? pick(['dead-tree', 'pine', 'oak']) : pick(['dead-tree', 'pine']);
  }
  if (id.includes('medieval') || id.includes('primitive')) {
    if (slot === 'river') return pick(['willow', 'oak', 'birch']);
    if (slot === 'wild') return pick(['oak', 'pine', 'cypress']);
    return pick(['oak', 'cypress', 'willow', 'pine']);
  }
  // Modern / industrial / steampunk default mix
  if (slot === 'river') return pick(['willow', 'birch', 'tree']);
  if (slot === 'park') return pick(['oak', 'birch', 'cypress', 'tree']);
  return pick(['tree', 'birch', 'cypress', 'oak']);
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

/** What somebody has left of a patch: 1 is all of it, 0 only the leaves. */
export type Left = 0 | 0.5 | 1;
const untold = (look: PlantLook) => look.form === 'cap';

/** A few of the same thing, standing in their own leaves. */
export function plantPatch(f: PlantLook, w: number, d: number, seed: number, left: Left = 1): PropPart[] {
  const r = (i: number) => speck(seed, i);
  const c = f.petals[Math.floor(r(1) * f.petals.length)]!;
  // Mushrooms stand in what little grows under trees; what is all leaf brings its own.
  const [low, green, tip] = untold(f) ? [0.13, '#6d7a45', '#93985e'] : [f.h * (left ? 1 : 0.6), '#55813f', '#7fa85a'];
  const out: PropPart[] = [
    blades(-w * 0.18, 0, 0.42, untold(f) ? low : low * 0.55, green, tip, untold(f) ? 5 : 7, seed + 3),
    blades(w * 0.2, 0.06, 0.38, untold(f) ? low * 0.8 : low * 0.48, shade(green, -0.05), shade(tip, -0.05), untold(f) ? 4 : 6, seed + 5),
  ];
  const n = left ? Math.max(1, Math.round(f.n * left)) : 0;
  for (let i = 0; i < n; i++) {
    const [a, q] = [i * 2.4 + r(i + 20), Math.sqrt((i + 0.5) / f.n)];
    out.push(bloom(Math.cos(a) * q * w * 0.44, Math.sin(a) * q * d * 0.4, f.w * (0.85 + r(i + 40) * 0.3), f.h * (0.78 + r(i + 60) * 0.4), shade(c, r(i + 80) * 0.14 - 0.07), f.eye, f.form, seed + i)); // prettier-ignore
  }
  return out;
}

/** Fruit on a bush: hung on the outside of its leaves, more of it where the light is. */
export function fruited(parts: readonly PropPart[], f: PlantLook, seed: number, left: Left = 1): PropPart[] {
  const clumps = parts.filter((p) => p.s === 'leaves');
  if (!clumps.length || !left) return [...parts];
  const berries = Array.from({ length: Math.round(f.n * left) }, (_, i): PropPart => {
    const on = clumps[i % clumps.length]!;
    // Mostly on the side everyone looks at from.
    const [a, up] = [Math.PI / 2 + (speck(seed, i) - 0.5) * 4.4, 0.3 + speck(seed, i + 50) * 0.52];
    const out = (on.w / 2) * Math.sqrt(1 - (up * 2 - 1) ** 2 * 0.8) * 1.02;
    const c = f.petals[Math.floor(speck(seed, i + 90) * f.petals.length)]!;
    return { ...bloom(on.x + Math.cos(a) * out, on.z + Math.sin(a) * out, f.w * (0.9 + speck(seed, i + 70) * 0.3), 0.04, c, f.eye, 'berry', seed + i), y: on.y + on.h * up }; // prettier-ignore
  });
  return [...parts, ...berries];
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
