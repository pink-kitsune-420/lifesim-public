import * as THREE from 'three';
import { resolveModularHair, rigFeatureFlags, type RigPalette } from '@lifesim/bundled';
import { Clay, type V3 } from './chibi-clay';

/** Half-sizes of the head, in metres before the figure is scaled. */
const HEAD = { x: 0.232, up: 0.24, down: 0.216, z: 0.222 };
export const HEAD_DOWN = HEAD.down;
const RAD = Math.PI / 180;

export const mix = (a: string, b: string, t: number) => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;

/** A point on the head: `phi` round from the front, `theta` down from the crown (degrees), `k` times as far out. */
function onHead(phi: number, theta: number, k = 1): V3 {
  const [p, t] = [phi * RAD, theta * RAD];
  const [dx, dy, dz] = [Math.sin(t) * Math.sin(p), Math.cos(t), Math.sin(t) * Math.cos(p)];
  const jaw = dy < 0 ? dy * dy : 0;
  // Below the eyes the head stays full and round, then turns in to a small chin.
  const full = dy < 0 ? Math.sqrt((1 - Math.abs(dy) ** 2.45) / Math.max(1e-4, 1 - dy * dy)) : 1;
  const cheek = 1 + 0.05 * Math.exp(-(((dy + 0.24) / 0.24) ** 2));
  return [
    dx * HEAD.x * cheek * (1 - 0.3 * jaw) * full * k,
    dy * (dy > 0 ? HEAD.up : HEAD.down) * k,
    dz * HEAD.z * (1 - 0.08 * jaw) * full * k - Math.max(0, dz - 0.72) * 0.05,
  ];
}

const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
const ease = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How far forward the face is at a spot on it. */
function faceZ(x: number, y: number): number {
  let [phi, theta] = [Math.atan2(x, HEAD.z) / RAD, 90 - (y / HEAD.down) * 57];
  for (let i = 0; i < 6; i++) {
    const p = onHead(phi, theta);
    phi += ((x - p[0]) / HEAD.x) * 50;
    theta -= ((y - p[1]) / HEAD.up) * 50;
  }
  return onHead(phi, theta)[2];
}

/** A chunky lock of hair lying on the head from one spot to another, pointed at the tip. */
function lock(
  clay: Clay,
  from: [phi: number, theta: number],
  to: [phi: number, theta: number],
  width: number,
  color: string,
  o: { lift?: number; bend?: number; thick?: number; blunt?: boolean; flick?: number } = {},
) {
  const rows = 9;
  const path = Array.from({ length: rows + 1 }, (_, i) => {
    const t = i / rows;
    const phi = from[0] + (to[0] - from[0]) * t + (o.bend ?? 0) * Math.sin(t * Math.PI);
    const theta = from[1] + (to[1] - from[1]) * t;
    const out = 1.0 + 0.05 * ease(0, 0.2, t) + (o.lift ?? 0.05) * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.75) + (o.flick ?? 0) * t * t;
    const full = o.blunt
      ? Math.min(1, Math.sin(Math.min(1, t * 3 + 0.35) * Math.PI * 0.5)) * (t > 0.94 ? 0.86 : 1)
      : Math.sin((0.2 + 0.8 * t) * Math.PI) ** 0.62;
    const w = i === rows ? (o.blunt ? width * 0.7 : 0.0015) : width * Math.max(0.12, full);
    return { at: onHead(phi, theta, out), w, d: Math.min(w, (o.thick ?? 0.026) * (i === rows ? 0.4 : 1)) };
  });
  const [a, b] = [onHead(from[0] - 6, from[1]), onHead(from[0] + 6, from[1])];
  clay.tube(path, { color, side: [b[0] - a[0], 0, b[2] - a[2]], round: 12, fine: 2 });
}

/** Hair falling free from the back or side of the head to `drop` metres below its middle. */
function fall(clay: Clay, phi: number, drop: number, width: number, color: string, o: { wave?: number; curl?: number } = {}) {
  const rows = 12;
  const path = Array.from({ length: rows + 1 }, (_, i) => {
    const t = i / rows;
    const theta = 26 + 72 * Math.min(1, t * 1.9);
    const at = onHead(phi, theta, 0.97 + 0.11 * ease(0, 0.34, t));
    const below = Math.max(0, (t - 0.42) / 0.58);
    const sway = (o.wave ?? 0) * Math.sin(below * Math.PI * 2.6 + phi) * below;
    if (below > 0) {
      at[1] += (-drop - at[1]) * below;
      const inward = 1 - 0.3 * ease(0, 1, below) + (o.curl ?? 0) * below * below;
      at[0] = at[0] * inward + sway;
      at[2] = at[2] * (inward + 0.06) + sway * 0.5;
    }
    const w = i === rows ? 0.002 : width * (t < 0.2 ? 0.6 + t * 2 : 1 - 0.62 * ease(0.62, 1, t));
    return { at, w, d: Math.min(w, 0.036) };
  });
  const [a, b] = [onHead(phi - 6, 90), onHead(phi + 6, 90)];
  clay.tube(path, { color, side: [b[0] - a[0], 0, b[2] - a[2]], round: 12, fine: 2 });
}

interface HairLook {
  bangs: string;
  back: string;
  texture: string;
}

/** Where the hair stops, in degrees down from the crown. */
function hairline(phi: number, { back }: HairLook): number {
  const a = Math.abs(wrap(phi));
  const long = back !== 'buzz' && back !== 'cropped' && back !== 'top-bun' && back !== 'low-ponytail';
  return 58 + 20 * ease(38, 62, a) + (long ? 34 : 14) * ease(74, 100, a) + (long ? 6 : 30) * ease(100, 150, a);
}

function buildHair(clay: Clay, look: HairLook, base: string, light: string, covered: boolean, furry: boolean) {
  if (look.back === 'buzz' && furry) return;
  const dark = mix(base, '#1a1020', 0.18);
  const puff = look.back === 'buzz' ? 1.022 : look.texture === 'coily' || look.texture === 'curly' ? 1.1 : 1.075;
  // The cap: down over the skull to the hairline, then tucked in under its own edge.
  const rows = 12;
  const round = 60;
  const rings = Array.from({ length: rows + 3 }, (_, r) =>
    Array.from({ length: round }, (_, i): V3 => {
      const phi = -(i / round) * 360;
      const edge = hairline(phi, look);
      if (r > rows) return onHead(phi, edge - (r - rows) * 4, r === rows + 1 ? 0.985 : 0.9);
      const t = r / rows;
      return onHead(phi, edge * t, puff - 0.03 * ease(0.86, 1, t));
    }),
  );
  clay.skin(rings, () => base);
  if (look.back === 'buzz') return;

  const curly = look.texture === 'curly' || look.texture === 'coily';
  const wave = look.texture === 'wavy' ? 0.018 : 0;
  if (!covered) {
    const B = (f: [number, number], t: [number, number], w: number, o?: Parameters<typeof lock>[5]) => lock(clay, f, t, w, base, o);
    // Locks in front of the ears frame the face; a darker layer beneath gives the fringe depth.
    if (look.bangs !== 'pushed-back' && look.bangs !== 'none') {
      const long = look.back === 'cropped' ? 112 : 134;
      for (const s of [-1, 1]) {
        lock(clay, [s * 58, 46], [s * 66, long], 0.034, base, { lift: 0.03, bend: s * 3, flick: 0.02 });
        lock(clay, [s * 72, 48], [s * 80, long - 14], 0.034, dark, { lift: 0.02 });
      }
      for (const x of [-40, -20, 0, 20, 40]) lock(clay, [x * 0.7, 40], [x * 1.05 + 5, 70], 0.036, dark, { lift: 0.005 });
    }
    switch (look.bangs) {
      case 'blunt':
        for (const x of [-46, -28, -9.5, 9.5, 28, 46]) B([x * 0.55, 26], [x, 77], 0.05, { blunt: true });
        break;
      case 'side-swept':
        B([24, 22], [-52, 86], 0.062, { bend: -4 });
        B([26, 24], [-30, 80], 0.062, { bend: -6 });
        B([28, 26], [-6, 75], 0.052, { bend: -4 });
        B([30, 24], [52, 84], 0.05, { bend: 5 });
        break;
      case 'curtain':
        for (const s of [-1, 1]) {
          B([s * 3, 24], [s * 58, 98], 0.05, { bend: s * -6 });
          B([s * 3, 26], [s * 40, 84], 0.056, { bend: s * -8 });
          B([s * 2, 30], [s * 21, 72], 0.04, { bend: s * -5 });
        }
        break;
      case 'parted':
        B([-2, 26], [-13, 77], 0.026, { bend: -5, flick: 0.02 });
        for (const s of [-1, 1]) {
          B([s * 3, 22], [s * 60, 92], 0.054, { bend: s * -8 });
          B([s * 3, 24], [s * 44, 80], 0.05, { bend: s * -8 });
        }
        break;
      case 'wispy':
        for (const [x, y, w] of [
          [-52, 88, 0.036],
          [-34, 78, 0.042],
          [-13, 80, 0.044],
          [8, 75, 0.04],
          [27, 81, 0.042],
          [50, 88, 0.036],
        ] as const)
          B([x * 0.5, 26], [x + 5, y], w, { bend: 3, flick: 0.02 });
        break;
      case 'pushed-back':
        for (const x of [-48, -24, 0, 24, 48]) B([x * 1.05, 60], [x * 0.7, 6], 0.05, { lift: 0.13, thick: 0.034 });
        break;
      default:
    }
  }
  if (curly) {
    // Rounded curls all over, down as far as the style is long.
    const reach = look.back === 'cropped' || look.back === 'top-bun' ? 104 : 128;
    let n = 0;
    for (let theta = 22; theta <= reach; theta += 21)
      for (let phi = 0; phi < 360; phi += 26 / Math.max(0.42, Math.sin(theta * RAD))) {
        const p = phi + (n % 2) * 12;
        if (theta > hairline(p, look) + 6 || (covered && theta < 70)) continue;
        const s = 0.05 + (((n++ * 7) % 5) / 5) * 0.014;
        clay.ball(onHead(p, theta, 1.1), [s, s, s], n % 3 ? base : dark, undefined, undefined, 10);
      }
  }
  const S = (phi: number, drop: number, w: number) => fall(clay, phi, drop, w, base, { wave });
  switch (look.back) {
    case 'cropped':
      if (!curly)
        for (const p of [112, 132, 152, 172, 190, 208, 228, 248])
          lock(clay, [p, 82], [p + 4, 126 - 16 * Math.abs(Math.cos(p * RAD + Math.PI / 2))], 0.05, base, { flick: -0.03, lift: 0.025, thick: 0.02 });
      break;
    case 'chin-bob':
      for (const p of [82, 104, 128, 152, 180, 208, 232, 256, 278]) S(p, 0.2, 0.062);
      break;
    case 'shoulder':
      for (const p of [84, 106, 130, 154, 180, 206, 230, 254, 276]) S(p, 0.27 + (p % 4) * 0.008, 0.062);
      break;
    case 'mid-back':
    case 'waist-long': {
      const drop = look.back === 'mid-back' ? 0.4 : 0.54;
      for (const p of [86, 274]) S(p, 0.3, 0.046);
      for (const p of [108, 130, 155, 180, 205, 230, 252]) S(p, drop - 0.05 * Math.abs(Math.sin(p * RAD)) - (p % 3) * 0.012, 0.066);
      break;
    }
    case 'top-bun':
      clay.ball([0, 0.262, -0.075], [0.095, 0.082, 0.095], base);
      clay.tube(
        [-1, -0.5, 0, 0.5, 1].map((x) => ({ at: [x * 0.052, 0.226 + 0.012 * (1 - x * x), -0.062 + 0.05 * (1 - x * x)] as V3, w: 0.012 })),
        { color: light, side: [0, 1, 0], round: 8 },
      );
      break;
    case 'low-ponytail': {
      const tail = Array.from({ length: 11 }, (_, i) => {
        const t = i / 10;
        return {
          at: [Math.sin(t * 5) * wave, -0.03 - 0.42 * t, -0.232 - 0.07 * Math.sin(t * Math.PI * 0.8)] as V3,
          w: i === 10 ? 0.002 : 0.03 + 0.042 * Math.sin(Math.PI * (0.12 + t * 0.82)),
        };
      });
      clay.tube(tail, { color: base });
      clay.ball([0, -0.045, -0.24], [0.04, 0.02, 0.04], light);
      break;
    }
    case 'twin-braids':
      for (const s of [-1, 1]) {
        for (let i = 0; i < 6; i++) {
          const r = 0.047 - i * 0.0035;
          clay.ball([s * (0.222 - i * 0.006), -0.1 - i * 0.062, 0.02 + i * 0.012], [r, 0.04, r], i % 2 ? dark : base, undefined, undefined, 12);
        }
        clay.ball([s * 0.188, -0.452, 0.084], [0.024, 0.014, 0.024], light, undefined, undefined, 10);
        clay.tube(
          [0, 0.5, 1].map((t) => ({ at: [s * 0.186, -0.46 - 0.05 * t, 0.085] as V3, w: t === 1 ? 0.003 : 0.026 })),
          { color: base, round: 8 },
        );
      }
      break;
    default:
  }
}

/** Animal ears, horns and muzzles, by the kind of head the character has. */
function buildSpecies(clay: Clay, pal: RigPalette): { ears: boolean } {
  const kind = `${pal.headMorph ?? ''} ${pal.speciesModel ?? ''}`.toLowerCase();
  const coat = pal.skin;
  const inner = mix(coat, '#ff9fa8', 0.45);
  const pointed = (s: number, w: number, h: number, lean: number, color: string) => {
    for (const [k, c, z] of [
      [1, color, 0],
      [0.6, inner, 0.016],
    ] as const)
      clay.tube(
        [0, 0.25, 0.55, 0.8, 1].map((t) => ({
          at: [s * (0.135 + lean * t), 0.165 + h * (0.12 + t * k * 0.9), -0.01 + z] as V3,
          w: t === 1 ? 0.004 : w * k * (1 - t * 0.78),
          d: (t === 1 ? 0.004 : 0.026) * k,
        })),
        { color: c, round: 12 },
      );
  };
  const tint = /kemonomimi/.test(kind) ? pal.hair : coat;
  let ears = true;
  for (const s of [-1, 1]) {
    if (/feline|cat|kemonomimi/.test(kind)) pointed(s, 0.075, 0.16, 0.035, tint);
    else if (/canine|wolf|fox|dog|raccoon/.test(kind)) pointed(s, 0.068, 0.17, 0.055, tint);
    else if (/lagomorph|rabbit|bunny/.test(kind)) {
      clay.ball([s * 0.095, 0.36, -0.02], [0.044, 0.17, 0.026], tint, undefined, new THREE.Euler(0, 0, -s * 0.16));
      clay.ball([s * 0.096, 0.36, 0], [0.024, 0.13, 0.014], inner, undefined, new THREE.Euler(0, 0, -s * 0.16));
    } else if (/equine|deer|bovine/.test(kind))
      clay.ball([s * 0.25, 0.1, -0.01], [0.075, 0.036, 0.026], tint, undefined, new THREE.Euler(0, 0, s * 0.35));
    else if (/mouse|rat/.test(kind)) clay.ball([s * 0.19, 0.2, -0.01], [0.085, 0.085, 0.02], tint);
    else if (/elf|goblin|fae/.test(kind)) {
      clay.tube(
        [0, 0.4, 0.75, 1].map((t) => ({
          at: [s * (0.24 + 0.13 * t), -0.03 + 0.06 * t, -0.02 * t] as V3,
          w: t === 1 ? 0.003 : 0.036 * (1 - 0.7 * t),
          d: t === 1 ? 0.003 : 0.016,
        })),
        { color: coat, side: [0, 1, 0], round: 10 },
      );
    } else ears = false;
    const horns = `${pal.geneticMods?.hornsStyle ?? ''} ${/draconic|dragon|demon/.test(kind) ? 'swept' : ''}`;
    if (/swept|curved|ram|spire/.test(horns))
      clay.tube(
        [0, 0.3, 0.6, 0.85, 1].map((t) => ({
          at: [s * (0.12 + 0.05 * Math.sin(t * 2.4)), 0.18 + 0.15 * t, 0.03 - 0.11 * t * t] as V3,
          w: t === 1 ? 0.003 : 0.03 * (1 - 0.72 * t),
        })),
        { color: mix(coat, '#f3e6c8', 0.7), round: 10 },
      );
  }
  if (/muzzle|snout|canine|feline|equine|draconic|reptil|lagomorph|bovine/.test(kind) && !/kemonomimi/.test(kind)) {
    clay.ball([0, -0.1, 0.2], [0.066, 0.045, 0.05], mix(coat, '#ffffff', 0.35));
    clay.ball([0, -0.079, 0.247], [0.017, 0.012, 0.01], mix(coat, '#2a1a20', 0.8), undefined, undefined, 10);
  }
  return { ears };
}

/** Everything above the neck in one mesh, round the middle of the head. */
export function buildChibiHead(pal: RigPalette): THREE.BufferGeometry {
  const clay = new Clay();
  const skin = pal.skin;
  const round = 48;
  clay.skin(
    Array.from({ length: 33 }, (_, r) => Array.from({ length: round }, (_, i) => onHead(-(i / round) * 360, (r / 32) * 180))),
    () => skin,
  );
  const { ears } = buildSpecies(clay, pal);
  if (!ears)
    for (const s of [-1, 1])
      clay.ball([s * 0.25, -0.05, -0.012], [0.02, 0.042, 0.032], mix(skin, pal.skinShade || skin, 0.25), undefined, undefined, 12);

  const look = resolveModularHair({
    hairStyle: pal.hairStyle,
    hairBangs: pal.hairBangs,
    hairBack: pal.hairBack,
    hairTexture: pal.hairTexture,
  } as Parameters<typeof resolveModularHair>[0]);
  const garbed = pal.garb?.head && pal.garb.head.kind !== 'hood' && pal.garb.head.kind !== 'bubble' ? pal.garb.head : undefined;
  const hat = pal.wornHeadwear ?? (garbed && { color: garbed.color, trim: garbed.trim ?? garbed.color });
  clay.hair = true;
  buildHair(
    clay,
    { bangs: look.hairBangs, back: hat && look.hairBack === 'top-bun' ? 'cropped' : look.hairBack, texture: look.hairTexture },
    pal.hair,
    mix(pal.hair, pal.hairHighlight ?? '#ffffff', 0.3),
    !!hat && garbed?.kind !== 'iron-cap' && garbed?.kind !== 'straw-hat',
    /muzzle|snout|beak/.test(pal.headMorph ?? ''),
  );
  clay.hair = false;
  if (garbed?.kind === 'straw-hat') {
    const n = 36;
    const ring = (theta: number, k: number, up = 0) =>
      Array.from({ length: n }, (_, i): V3 => {
        const [x, y, z] = onHead(-(i / n) * 360, theta, k);
        return [x, y + up, z];
      });
    clay.skin(
      [ring(0, 1.18), ring(22, 1.2), ring(40, 1.17), ring(40, 1.18), ring(52, 1.16), ring(61, 1.64, -0.035), ring(62, 1.62, -0.05), ring(56, 1.05)],
      (r) => (r === 3 ? (garbed.trim ?? garbed.color) : garbed.color),
    );
  } else if (hat) {
    const n = 36;
    // An iron cap sits over the hair, whose fringe shows below the rim. A soft hat presses it flat.
    const big = garbed?.kind === 'iron-cap' ? 1.075 : 1;
    clay.skin(
      Array.from({ length: 13 }, (_, r) =>
        Array.from({ length: n }, (_, i): V3 => {
          const phi = -(i / n) * 360;
          const edge = 60 + 22 * ease(40, 110, Math.abs(wrap(phi)));
          return r > 10
            ? onHead(phi, edge - 2, r === 11 ? 1.02 : 0.95)
            : onHead(phi, (edge * r) / 10, (r >= 8 ? 1.17 : 1.15 + 0.02 * (1 - r / 8)) * big);
        }),
      ),
      (r) => (r >= 8 ? hat.trim : hat.color),
    );
  }

  const { glasses, earrings } = rigFeatureFlags(pal);
  if (glasses !== 'none') {
    const frame = glasses === 'sunglasses' ? '#15151c' : '#3a2a30';
    const square = glasses === 'square' || glasses === 'sunglasses' ? 0.45 : 1;
    for (const s of [-1, 1]) {
      const loop = Array.from({ length: 25 }, (_, i): V3 => {
        const a = (i / 24) * Math.PI * 2;
        const f = (v: number) => Math.sign(v) * Math.abs(v) ** square;
        const x = s * 0.099 + f(Math.cos(a)) * 0.069;
        const tip = glasses === 'cat-eye' && Math.sin(a) > 0 && Math.cos(a) * s > 0 ? 0.02 * Math.sin(a) : 0;
        return [x, -0.05 + f(Math.sin(a)) * 0.062 + tip, faceZ(x, -0.05 + f(Math.sin(a)) * 0.05) + 0.011];
      });
      clay.tube(
        loop.map((at) => ({ at, w: 0.0046 })),
        { color: frame, side: [0, 0, 1], round: 6 },
      );
      if (glasses === 'sunglasses')
        clay.ball([s * 0.099, -0.05, faceZ(0.099, -0.05) + 0.004], [0.066, 0.058, 0.012], '#20202c', undefined, new THREE.Euler(0, s * 0.36, 0));
      clay.tube(
        [47, 60, 75, 90, 100].map((phi) => ({ at: onHead(s * phi, 97, phi === 100 ? 1 : 1.055), w: 0.006 })),
        { color: frame, side: [0, 1, 0], round: 6 },
      );
    }
    clay.tube(
      [-1, 0, 1].map((x) => ({ at: [x * 0.032, -0.036 + 0.008 * (1 - x * x), faceZ(0.03, -0.04) + 0.013] as V3, w: 0.006 })),
      { color: frame, side: [0, 1, 0], round: 6 },
    );
  }
  if (earrings !== 'none') for (const s of [-1, 1]) clay.ball([s * 0.258, -0.1, 0], [0.013, 0.013, 0.013], '#f2c84b', undefined, undefined, 8);
  if (pal.headphones) {
    const cup = pal.topAccent;
    clay.tube(
      Array.from({ length: 13 }, (_, i) => {
        const a = (i / 12) * Math.PI;
        return { at: [Math.cos(a) * 0.295, -0.03 + Math.sin(a) * 0.315, -0.01] as V3, w: 0.022, d: 0.013 };
      }),
      { color: '#2a2c36', side: [0, 0, 1], round: 8 },
    );
    for (const s of [-1, 1]) clay.ball([s * 0.29, -0.04, -0.01], [0.036, 0.072, 0.066], cup);
  }
  return clay.geometry(false);
}

/** The front of the head again, a hair's breadth out, for the painted face. */
export function buildFacePatch(): THREE.BufferGeometry {
  const [cols, rows] = [28, 20];
  const [pos, uv, idx]: number[][] = [[], [], []];
  for (let r = 0; r <= rows; r++)
    for (let c = 0; c <= cols; c++) {
      const p = onHead(-66 + (132 * c) / cols, 62 + (92 * r) / rows, 1.004);
      pos!.push(...p);
      uv!.push(p[0] / FACE.w + 0.5, (p[1] - FACE.low) / FACE.h);
    }
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      idx!.push(a, a + cols + 1, a + 1, a + 1, a + cols + 1, a + cols + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos!, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv!, 2));
  g.setIndex(idx!);
  g.computeVertexNormals();
  return g;
}

/** The painted area in metres, round the middle of the head. */
const FACE = { w: 0.5, low: -0.212, h: 0.35 };
const FACE_PX = 768;

export type ChibiMood = 'happy' | 'calm' | 'focused' | 'tired' | 'strained' | 'blush';

/** Paint the face. `shut` is a blink. */
function paintChibiFace(ctx: CanvasRenderingContext2D, pal: RigPalette, mood: ChibiMood, shut: boolean) {
  const [kx, ky] = [FACE_PX / FACE.w, FACE_PX / FACE.h];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, FACE_PX, FACE_PX);
  // From here on everything is in metres, with up as up.
  ctx.setTransform(kx, 0, 0, -ky, FACE_PX / 2, FACE_PX + FACE.low * ky);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const eye = pal.eyeColor || '#5b7fb0';
  const ink = mix(pal.hair, '#1c1018', 0.72);
  const flags = rigFeatureFlags(pal);
  const lashes = /she/.test(pal.pronouns?.toLowerCase() ?? '') || (pal.frameBlendPct ?? 0) > 30 || pal.chestStyle === 'developed';
  const narrow = pal.eyeShape === 'narrow' || pal.eyeShape === 'hooded' ? 0.82 : pal.eyeShape === 'wide' ? 1.08 : 1;
  const low = mood === 'tired' ? 0.62 : mood === 'focused' ? 0.86 : 1;
  const tilt = pal.eyeShape === 'upturned' ? 0.007 : pal.eyeShape === 'downturned' ? -0.007 : 0.002;

  for (const s of [-1, 1]) {
    const blush = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    const rose = new THREE.Color(mix(pal.skin, '#ff5a6e', 0.55)).getStyle().replace('rgb', 'rgba');
    blush.addColorStop(0, rose.replace(')', `,${mood === 'blush' ? 0.85 : 0.5})`));
    blush.addColorStop(1, rose.replace(')', ',0)'));
    ctx.save();
    ctx.translate(s * 0.14, -0.112);
    ctx.scale(0.036, 0.021);
    ctx.fillStyle = blush;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();

    ctx.save();
    ctx.translate(s * 0.099, -0.05);
    ctx.scale(s, 1); // The outer corner is always on +x.
    const [w, h] = [0.045, 0.061 * narrow];
    const top = h * low;
    if (shut) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 0.0095;
      ctx.beginPath();
      ctx.moveTo(-w * 0.92, -0.012);
      ctx.quadraticCurveTo(0, -0.036, w, -0.012 + tilt);
      ctx.stroke();
    } else {
      const white = new Path2D();
      white.moveTo(-w * 0.94, h * 0.1);
      white.bezierCurveTo(-w * 0.8, top * 1.28, w * 0.75, top * 1.3, w, h * 0.16 + tilt);
      white.bezierCurveTo(w * 0.98, -h * 0.72, w * 0.55, -h, 0, -h);
      white.bezierCurveTo(-w * 0.62, -h, -w * 0.96, -h * 0.6, -w * 0.94, h * 0.1);
      ctx.fillStyle = '#fffdfb';
      ctx.fill(white);
      ctx.save();
      ctx.clip(white);
      const iris = ctx.createLinearGradient(0, h, 0, -h);
      iris.addColorStop(0.08, mix(eye, '#120a18', 0.74));
      iris.addColorStop(0.5, eye);
      iris.addColorStop(0.95, mix(eye, '#ffffff', 0.55));
      const oval = (x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      };
      oval(-0.003, -0.003, 0.037, h * 0.95, mix(eye, '#120a18', 0.72));
      oval(-0.003, -0.004, 0.0335, h * 0.89, iris);
      oval(-0.003, 0.002, 0.0125, h * 0.4, mix(eye, '#0c0610', 0.88));
      // The lid's shadow over the top of the eye.
      ctx.globalAlpha = 0.24;
      oval(0, h * 1.16, w * 1.3, h * 0.62, '#2a1838');
      ctx.globalAlpha = 1;
      // Light comes from the same side in both eyes.
      oval(-s * 0.012 - 0.003, h * 0.4, 0.0105, h * 0.25, '#ffffff');
      oval(s * 0.013 - 0.003, -h * 0.46, 0.0055, h * 0.12, '#ffffff');
      ctx.restore();
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(-w * 1.02, h * 0.06);
      ctx.bezierCurveTo(-w * 0.86, top * 1.42, w * 0.76, top * 1.5, w * 1.12, h * 0.1 + tilt);
      if (lashes) {
        ctx.lineTo(w * 1.42, h * 0.34 + tilt);
        ctx.lineTo(w * 1.12, h * 0.32 + tilt);
        ctx.lineTo(w * 1.3, h * 0.62 + tilt);
        ctx.lineTo(w * 0.86, h * 0.56 + tilt);
      }
      ctx.bezierCurveTo(w * 0.62, top * 1.12, -w * 0.62, top * 1.12, -w * 1.02, h * 0.06);
      ctx.fill();
      ctx.strokeStyle = mix(pal.skin, ink, 0.6);
      ctx.lineWidth = 0.003;
      ctx.beginPath();
      ctx.moveTo(-w * 0.42, -h * 1.03);
      ctx.quadraticCurveTo(w * 0.2, -h * 1.12, w * 0.66, -h * 0.86);
      ctx.stroke();
    }
    ctx.strokeStyle = mix(pal.hair, '#1c1018', 0.35);
    ctx.lineWidth = lashes ? 0.0065 : 0.009;
    const brow = mood === 'focused' ? [0.074, 0.087] : mood === 'tired' || mood === 'strained' ? [0.094, 0.08] : [0.086, 0.088];
    ctx.beginPath();
    ctx.moveTo(-w * 0.62, brow[0]!);
    ctx.quadraticCurveTo(w * 0.25, 0.105, w * 1.02, brow[1]! - 0.004);
    ctx.stroke();
    ctx.restore();
  }

  ctx.fillStyle = mix(pal.skin, pal.skinShade || '#b06a5a', 0.75);
  ctx.beginPath();
  ctx.ellipse(0, -0.094, 0.0045, 0.0032, 0, 0, Math.PI * 2);
  ctx.fill();
  if (flags.facialHair === 'full-beard' || flags.facialHair === 'stubble') {
    ctx.globalAlpha = flags.facialHair === 'full-beard' ? 1 : 0.22;
    ctx.fillStyle = pal.hair;
    ctx.beginPath();
    ctx.moveTo(-0.215, -0.07);
    ctx.quadraticCurveTo(-0.15, -0.115, -0.06, -0.107);
    ctx.quadraticCurveTo(0, -0.098, 0.06, -0.107);
    ctx.quadraticCurveTo(0.15, -0.115, 0.215, -0.07);
    ctx.lineTo(0.25, -0.212);
    ctx.lineTo(-0.25, -0.212);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (flags.facialHair !== 'none' && flags.facialHair !== 'stubble') {
    ctx.fillStyle = mix(pal.hair, '#1c1018', 0.15);
    ctx.beginPath();
    ctx.moveTo(0, -0.1);
    ctx.quadraticCurveTo(0.03, -0.1, 0.05, -0.122);
    ctx.quadraticCurveTo(0.02, -0.12, 0, -0.114);
    ctx.quadraticCurveTo(-0.02, -0.12, -0.05, -0.122);
    ctx.quadraticCurveTo(-0.03, -0.1, 0, -0.1);
    ctx.fill();
  }
  const lip = mix(pal.skin, '#8a2f38', 0.72);
  ctx.strokeStyle = lip;
  ctx.lineWidth = 0.0055;
  ctx.beginPath();
  if (mood === 'happy' || mood === 'blush') {
    ctx.moveTo(-0.021, -0.125);
    ctx.quadraticCurveTo(0, -0.158, 0.021, -0.125);
    ctx.closePath();
    ctx.fillStyle = '#b8434f';
    ctx.fill();
  } else {
    const bow = mood === 'strained' ? 0.005 : mood === 'tired' ? 0.001 : -0.009;
    ctx.moveTo(-0.016, -0.13);
    ctx.quadraticCurveTo(0, -0.13 + bow, 0.016, -0.13);
  }
  ctx.stroke();
  if (pal.freckles) {
    ctx.fillStyle = mix(pal.skin, '#8a4a2a', 0.5);
    for (const s of [-1, 1])
      for (const [x, y] of [
        [0.05, -0.105],
        [0.068, -0.113],
        [0.034, -0.112],
      ] as const) {
        ctx.beginPath();
        ctx.arc(s * x, y, 0.0026, 0, Math.PI * 2);
        ctx.fill();
      }
  }
}

/** The painted face as a picture, or a blank where there is nothing to draw with (tests, servers). */
export function chibiFaceTexture(pal: RigPalette, mood: ChibiMood, shut: boolean): THREE.Texture {
  if (typeof document === 'undefined') return new THREE.Texture();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = FACE_PX;
  const ctx = canvas.getContext('2d');
  if (ctx) paintChibiFace(ctx, pal, mood, shut);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}
