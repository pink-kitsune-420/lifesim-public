import type { AnimalPose, AnimalShape, Mark, Tube, V3 } from './animal-body';
import { joint, lerp, mix, on, step } from './animal-limbs';
import { shade } from './prop-parts';

/**
 * Animals of other planets, drawn with the same tubes as ours. On Oriel everything has six legs, and most of it carries
 * a light. A lope is as tall as a horse so that people can ride one; a tuft is all wool; a nib comes indoors.
 */
export type AlienBody = 'lope' | 'tuft' | 'nib';
const BODIES: readonly string[] = ['lope', 'tuft', 'nib'];
export const isAlien = (body: string): body is AlienBody => BODIES.includes(body);

export const ALIEN_STRIDE: Record<AlienBody, readonly [walk: number, run: number]> = { lope: [1.8, 3.8], tuft: [0.5, 1.1], nib: [0.4, 1.2] };
export const ALIEN_SIZE: Record<AlienBody, { w: number; h: number; d: number }> = {
  lope: { w: 0.66, h: 2.3, d: 2.4 },
  tuft: { w: 0.74, h: 0.98, d: 1.05 },
  nib: { w: 0.24, h: 0.56, d: 0.62 },
};

interface Frame {
  /** Height of the back over the front, middle and hind legs, and where each pair stands. */
  back: readonly [front: number, middle: number, hind: number];
  z: readonly [front: number, middle: number, hind: number];
  /** Half-widths of the body there. */
  girth: readonly [front: number, middle: number, hind: number];
  stance: number;
  leg: readonly [top: number, knee: number, ankle: number];
  foot: number;
}
const FRAMES: Record<AlienBody, Frame> = {
  lope: { back: [1.53, 1.5, 1.42], z: [0.5, -0.06, -0.62], girth: [0.29, 0.3, 0.23], stance: 0.17, leg: [0.11, 0.05, 0.034], foot: 0.06 },
  tuft: { back: [0.72, 0.8, 0.7], z: [0.24, 0, -0.24], girth: [0.27, 0.31, 0.27], stance: 0.17, leg: [0.055, 0.04, 0.034], foot: 0.045 },
  nib: { back: [0.24, 0.23, 0.24], z: [0.11, 0, -0.12], girth: [0.065, 0.072, 0.075], stance: 0.052, leg: [0.03, 0.017, 0.014], foot: 0.021 },
};

interface Coat {
  body: string;
  /** Underneath, and round the face. */
  pale: string;
  /** Stripes, feet and feelers. */
  dark: string;
  light: string;
}
const COATS: Record<AlienBody, Record<string, Coat>> = {
  lope: {
    teal: { body: '#4f9a98', pale: '#cfe3d2', dark: '#2f5f6b', light: '#ffd58a' },
    plum: { body: '#8a6a9c', pale: '#e2cfe0', dark: '#553f69', light: '#8ff0d8' },
    copper: { body: '#c08055', pale: '#f0d8b8', dark: '#7a4a3c', light: '#8ff0d8' },
  },
  tuft: {
    cream: { body: '#efe3d2', pale: '#d8bfae', dark: '#8a6f7c', light: '#ffd58a' },
    lilac: { body: '#c3aed3', pale: '#e6d6e6', dark: '#6b5480', light: '#8ff0d8' },
    slate: { body: '#8597a6', pale: '#cbd8dc', dark: '#465564', light: '#ffb8d8' },
  },
  nib: {
    sand: { body: '#d9b98c', pale: '#f6ead2', dark: '#8f6b4c', light: '#8ff0d8' },
    dusk: { body: '#6d6a94', pale: '#cfc9e4', dark: '#403d63', light: '#ffd58a' },
    rust: { body: '#b8674a', pale: '#f0d2b4', dark: '#6e3a30', light: '#8ff0d8' },
  },
};

/** Three feet down and three up, one side after the other; at a run they gather from back to front. */
const PHASE = {
  walk: [
    [0, 0.5, 0],
    [0.5, 0, 0.5],
  ],
  run: [
    [0.5, 0.25, 0],
    [0.62, 0.37, 0.12],
  ],
} as const;

export function alienShape(body: AlienBody, coatId: string, pose: AnimalPose): AnimalShape {
  const f = FRAMES[body];
  const coat = COATS[body][coatId] ?? Object.values(COATS[body])[0]!;
  const tubes: Tube[] = [];
  const marks: Mark[] = [];
  const pace = Math.min(2, Math.max(0, pose.pace));
  const go = Math.min(1, pace);
  const fast = Math.max(0, pace - 1);
  const { lie } = pose;
  const sit = body === 'nib' ? pose.sit * (1 - lie) : 0;
  const tall = f.back[0];
  const beat = pose.stride * Math.PI * 2;

  // The back ripples from tail to chest as the legs pass under it.
  const spine = [0, 1, 2].map((i): V3 => {
    const wave = Math.sin(beat * 2 + i * 0.9) * 0.01 * go * tall + Math.sin(beat - i * 0.9) * 0.05 * fast * tall;
    const down = lerp(f.back[i]! - f.girth[i]!, f.girth[i]! * 1.02, lie);
    // Sitting: the front half stands up over the rest.
    const up = sit * [0.17, 0.05, -0.05][i]! * (tall / 0.24);
    return [0, down + wave + up, f.z[i]! - sit * [0.1, 0.03, -0.02][i]!];
  });
  const [chest, middle, rump] = spine as [V3, V3, V3];

  const long = ALIEN_STRIDE[body][0] + (ALIEN_STRIDE[body][1] - ALIEN_STRIDE[body][0]) * fast;
  const down = lerp(0.56, 0.36, fast);
  for (const [s, side] of [1, -1].entries())
    for (let i = 0; i < 3; i++) {
      const p = step(pose.stride + lerp(PHASE.walk[s]![i]!, PHASE.run[s]![i]!, fast > 0.3 ? 1 : 0), down);
      const lifted = p.y * go * tall * lerp(0.09, 0.2, fast);
      const root = spine[i]!;
      const wide = f.stance * (i === 1 ? 1.22 : 1);
      const hip: V3 = [side * wide * 0.85, root[1] - f.girth[i]! * 0.2, root[2]];
      let foot: V3 = [side * wide, f.foot * 0.6 + lifted, f.z[i]! + p.z * long * 0.5 * down * 1.5 * go];
      if (lie > 0) foot = mix(foot, [side * wide * 1.45, f.foot, f.z[i]! + tall * 0.12], lie);
      if (sit > 0 && i === 0) foot = mix(foot, [side * wide * 0.8, chest[1] - 0.075, chest[2] + 0.075], sit);
      const upright = f.back[i]! - f.girth[i]! - f.foot * 0.6;
      // Lying down, the knees stand up on either side.
      const bent = joint(hip, foot, upright * 0.54, upright * 0.52, i === 0 ? 1 : -1);
      const folded = lie > 0 ? mix(bent, [side * wide * 1.7, f.girth[i]! * 1.25, f.z[i]!], Math.min(1, lie * 1.6)) : bent;
      const knee: V3 = [folded[0], Math.max(folded[1], f.leg[1]), folded[2]];
      const [r0, r1, r2] = f.leg;
      tubes.push(
        { pts: [on(hip, r0 * 1.3), on(mix(hip, knee, 0.55), lerp(r0, r1, 0.5)), on(knee, r1)], c: body === 'tuft' ? coat.dark : coat.body },
        { pts: [on(knee, r1), on(mix(knee, foot, 0.8), r2), on(foot, r2 * 1.05)], c: coat.dark, soft: true },
        { pts: [on([foot[0], foot[1] + f.foot * 0.1, foot[2] - f.foot * 0.2], f.foot * 0.8), on([foot[0], foot[1] - 0.004, foot[2] + f.foot * 0.8], f.foot * 0.7)], c: coat.dark },
      ); // prettier-ignore
    }

  const barrel = tubes.length;
  const breath = 1 + pose.breath * 0.015;
  const [g0, g1, g2] = f.girth;
  tubes.push({
    pts: [
      on([0, rump[1], rump[2] - g2 * 0.5], g2 * 0.8),
      on(rump, g2),
      on(mix(rump, middle, 0.5), lerp(g2, g1, 0.55) * breath),
      on(middle, g1 * breath),
      on(mix(middle, chest, 0.5), lerp(g1, g0, 0.5) * breath),
      on(chest, g0),
      on([0, chest[1] + g0 * 0.05, chest[2] + g0 * 0.42], g0 * 0.78),
    ],
    c: coat.body,
  });

  if (body === 'tuft') wool(tubes, coat, chest, middle, rump, pose);
  else {
    tubes.push({
      pts: [on([0, middle[1] - g1 * 0.3, middle[2]], g1 * 0.78), on([0, chest[1] - g0 * 0.28, chest[2] + g0 * 0.3], g0 * 0.72)],
      c: coat.pale,
      soft: true,
    });
    // Bands across the back.
    for (const t of body === 'lope' ? [0.08, 0.36, 0.66, 0.94, 1.24] : [0.2, 0.9, 1.6]) {
      const [a, b, k, ga, gb] = t < 1 ? [rump, middle, t, g2, g1] : [middle, chest, t - 1, g1, g0];
      const at = mix(a, b, k);
      const g = lerp(ga, gb, k);
      for (const side of [1, -1]) {
        const n: V3 = [side * 0.8, 0.6, 0];
        marks.push({ at: [n[0] * g, at[1] + n[1] * g, at[2]], n, r: g * 0.42, long: 0.36, c: coat.dark, skin: true });
      }
    }
  }
  head(body, coat, chest, pose, fast, sit, tubes, marks);
  tail(body, coat, rump, pose, fast, tubes);
  return { tubes, barrel, marks };
}

/** A fleece in curls, with a few of the lights that live in it. */
function wool(tubes: Tube[], coat: Coat, chest: V3, middle: V3, rump: V3, pose: AnimalPose): void {
  for (let i = 0; i < 7; i++)
    for (let k = 0; k < 9; k++) {
      const a = -0.6 + (k / 8) * (Math.PI + 1.2);
      const t = -0.55 + (i + (k % 2) * 0.5) * 0.46;
      const c = t < 1 ? mix(rump, middle, t) : mix(middle, chest, t - 1);
      const end = Math.max(0, -t, t - 2);
      const r = 0.27 * Math.sqrt(Math.max(0.12, 1 - (end / 0.75) ** 2));
      const top = (i * 5 + k * 3) % 11 === 0 && Math.sin(a) > 0.35;
      const at: V3 = [Math.cos(a) * r, c[1] + Math.sin(a) * r, c[2]];
      tubes.push({ pts: [on(at, 0.088 + ((i * 3 + k) % 4) * 0.007)], c: (i * 2 + k) % 4 ? coat.body : shade(coat.body, -0.05), soft: true });
      if (!top) continue;
      // A stalk with a bead on it, nodding a moment after the rest.
      const nod = Math.sin(pose.stride * Math.PI * 4 + i) * 0.02 * Math.min(1, pose.pace) + pose.breath * 0.006;
      const tip: V3 = [at[0] * 1.35 + nod, at[1] + 0.21, at[2] + nod];
      tubes.push(
        { pts: [on([at[0], at[1] + 0.05, at[2]], 0.012), on(tip, 0.009)], c: coat.dark },
        { pts: [on(tip, 0.032)], c: coat.light, glow: true },
      );
    }
}

function head(body: AlienBody, coat: Coat, chest: V3, pose: AnimalPose, fast: number, sit: number, tubes: Tube[], marks: Mark[]): void {
  const nod = Math.sin(pose.stride * Math.PI * 4 + 0.6) * Math.min(1, pose.pace);
  const graze = pose.graze * (1 - pose.lie);
  const [girth] = FRAMES[body].girth;
  const n = { lope: { up: 0.78, out: 0.4, r0: 0.17, r1: 0.085 }, tuft: { up: -0.03, out: 0.17, r0: 0.16, r1: 0.12 }, nib: { up: 0.09, out: 0.06, r0: 0.05, r1: 0.042 } }[body]; // prettier-ignore
  const h = { lope: { long: 0.46, brow: 0.095, nose: 0.05, dip: 0.55 }, tuft: { long: 0.13, brow: 0.115, nose: 0.075, dip: 0.35 }, nib: { long: 0.075, brow: 0.058, nose: 0.026, dip: 0.12 } }[body]; // prettier-ignore
  const root: V3 = [0, chest[1] + girth * 0.3, chest[2] + girth * 0.45];
  const low = -Math.max(0.04, root[1] - h.long * 0.8 - h.nose);
  const up = lerp(n.up * (1 - fast * 0.3), low, graze) + nod * 0.018 * (body === 'lope' ? 1 : 0.3) + sit * 0.01;
  const out = lerp(n.out * (1 + fast * 0.35), Math.min(0.62, n.out * 1.5), graze);
  const poll: V3 = [Math.sin(pose.look * 0.5) * out, root[1] + up, root[2] + Math.cos(pose.look * 0.5) * out];
  const dip = lerp(h.dip - fast * 0.2, 1.05, graze);
  const face: V3 = [Math.sin(pose.look) * Math.cos(dip), -Math.sin(dip), Math.cos(pose.look) * Math.cos(dip)];
  const left: V3 = [Math.cos(pose.look), 0, -Math.sin(pose.look)];
  const brow: V3 = [Math.sin(pose.look) * Math.sin(dip), Math.cos(dip), Math.cos(pose.look) * Math.sin(dip)];
  const at = (z: number, x = 0, y = 0): V3 => [0, 1, 2].map((i) => poll[i]! + face[i]! * z + left[i]! * x + brow[i]! * y) as unknown as V3;

  const bend = mix(root, poll, 0.5);
  const curve = body === 'lope' ? 0.12 * (1 - graze) : 0;
  tubes.push({
    pts: [on(root, n.r0), on([bend[0], bend[1] - curve * 0.2, bend[2] + curve], lerp(n.r0, n.r1, 0.55)), on(poll, n.r1)],
    c: coat.body,
    soft: true,
  });
  const skull = body === 'tuft' ? coat.dark : coat.body;
  tubes.push({
    pts: [
      on(at(-h.brow * 0.2), h.brow),
      on(at(h.long * 0.35, 0, -h.brow * 0.1), h.brow * 0.88),
      on(at(h.long * 0.75, 0, -h.brow * 0.18), lerp(h.brow, h.nose, 0.7)),
      on(at(h.long, 0, -h.brow * 0.2), h.nose),
    ],
    c: skull,
  });
  tubes.push({
    pts: [on(at(h.long * 0.72, 0, -h.brow * 0.42), h.nose), on(at(h.long * 1.02, 0, -h.brow * 0.3), h.nose * 0.9)],
    c: coat.pale,
    soft: true,
  });

  // Two eyes, or two large and two small.
  const eyes = body === 'nib' ? [[0.2, 0.42, 0.013]] : [[0.24, 0.34, body === 'lope' ? 0.024 : 0.019], [0.5, 0.3, body === 'lope' ? 0.014 : 0.012]]; // prettier-ignore
  for (const side of [1, -1])
    for (const [z, y, r] of eyes as [number, number, number][]) {
      const v = [0.84 * side, y, body === 'lope' ? 0.2 : 0.5] as const;
      const len = Math.hypot(...v);
      const dir = [0, 1, 2].map((i) => (left[i]! * v[0] + brow[i]! * v[1] + face[i]! * v[2]) / len) as unknown as V3;
      const c = at(h.long * z);
      const reach = h.brow * lerp(0.97, 0.74, z > 0.4 ? 1 : 0);
      const e = [0, 1, 2].map((i) => c[i]! + dir[i]! * reach) as unknown as V3;
      marks.push({ at: e, n: dir, r, c: '#17141f', eye: true });
      marks.push({
        at: [e[0] + dir[0] * 0.004, e[1] + dir[1] * 0.004 + r * 0.4, e[2] + dir[2] * 0.004],
        n: dir,
        r: r * 0.36,
        c: '#ffffff',
        eye: true,
      });
    }

  const flick = pose.tail * 0.1;
  if (body === 'lope') {
    // A sail down the back of the neck, and two feelers that end in lights.
    for (let i = 0; i < 5; i++) {
      const p = mix(poll, bend, i / 4);
      const size = [0.09, 0.14, 0.15, 0.12, 0.07][i]!;
      const back: V3 = [p[0], p[1] + 0.05 + size * 0.5, p[2] - n.r1 - size * (0.7 - graze * 0.3)];
      tubes.push({ pts: [on([p[0], p[1] + 0.01, p[2] - n.r1 * 0.6], 0.034), on(back, 0.013)], c: i % 2 ? coat.dark : coat.light, soft: i > 0 });
    }
    for (const side of [1, -1]) {
      const tip = at(-0.1 - fast * 0.16, side * (0.15 + flick * side), 0.36 - fast * 0.1);
      tubes.push({ pts: [on(at(0, side * 0.045, h.brow * 0.7), 0.017), on(at(0.02, side * 0.1, 0.24), 0.012), on(tip, 0.008)], c: coat.dark });
      tubes.push({ pts: [on(tip, 0.028)], c: coat.light, glow: true });
    }
  } else if (body === 'tuft') {
    tubes.push({ pts: [on(at(-0.03, 0, 0.09), 0.09), on(at(-0.09, 0, 0.05), 0.12)], c: shade(coat.body, 0.05) });
    // Feelers curled like the end of a fern.
    for (const side of [1, -1]) {
      const tip = at(0.06, side * 0.2, 0.11 + flick * 0.2);
      tubes.push({ pts: [on(at(-0.02, side * 0.07, 0.1), 0.016), on(at(-0.03, side * 0.16, 0.2), 0.014), on(at(0.05, side * 0.23, 0.2), 0.012), on(tip, 0.01)], c: coat.dark }); // prettier-ignore
      tubes.push({ pts: [on(tip, 0.024)], c: coat.light, glow: true });
    }
  } else
    for (const side of [1, -1]) {
      // Ears like two open fans.
      const [a, b] = [at(-0.012, side * 0.034, 0.034), at(-0.035, side * (0.105 + flick * 0.2), 0.12 + flick * 0.1 * side)];
      tubes.push({ pts: [on(a, 0.02), on(mix(a, b, 0.6), 0.036), on(b, 0.022)], c: coat.body });
      const [ia, ib] = [at(0.006, side * 0.044, 0.05), at(-0.012, side * 0.092, 0.105)];
      tubes.push({ pts: [on(ia, 0.01), on(mix(ia, ib, 0.6), 0.022), on(ib, 0.012)], c: coat.pale, soft: true });
    }
}

function tail(body: AlienBody, coat: Coat, rump: V3, pose: AnimalPose, fast: number, tubes: Tube[]): void {
  const g = FRAMES[body].girth[2];
  const from: V3 = [0, rump[1] + g * 0.25, rump[2] - g * 1.05];
  const wag = pose.tail;
  if (body === 'tuft') return;
  if (body === 'lope') {
    // Held out behind to balance the neck, and flat at the end like a paddle.
    const lift = lerp(0.1 + fast * 0.2, Math.min(0.1, (0.09 - from[1]) / 1.4), pose.lie);
    const mid: V3 = [wag * 0.1, from[1] + lift * 0.5, from[2] - 0.34];
    const end: V3 = [wag * 0.26, from[1] + lift * 1.4, from[2] - 0.66];
    tubes.push({ pts: [on(from, 0.13), on(mid, 0.065), on(end, 0.036)], c: coat.body, soft: true });
    tubes.push({ pts: [on(end, 0.045), on([end[0] * 1.15, end[1] + 0.05, end[2] - 0.13], 0.085), on([end[0] * 1.3, end[1] + 0.09, end[2] - 0.26], 0.03)], c: coat.dark }); // prettier-ignore
    return;
  }
  // Up and over, with a lamp on the end.
  const y = Math.max(from[1], 0.06);
  const tip: V3 = [wag * 0.09, y + 0.21 - pose.lie * 0.1, from[2] - 0.02];
  tubes.push({ pts: [on(from, 0.034), on([wag * 0.03, y + 0.03, from[2] - 0.09], 0.028), on([wag * 0.07, y + 0.13 - pose.lie * 0.05, from[2] - 0.1], 0.023), on(tip, 0.014)], c: coat.body }); // prettier-ignore
  for (const k of [0.35, 0.7]) {
    const p: V3 = [wag * 0.07 * k, y + 0.16 * k, from[2] - 0.098];
    tubes.push({ pts: [on(p, 0.0285 - k * 0.003), on([p[0], p[1] + 0.012, p[2]], 0.028 - k * 0.003)], c: coat.dark, soft: true });
  }
  tubes.push({ pts: [on(tip, 0.026)], c: coat.light, glow: true });
}
