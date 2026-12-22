// Object profiles (T-2519): the shape of anything that enters a body port, as one cross-section function along its
// length. The contact solver reads `section()` to know how far tissue must open at every depth, and the visible mesh is
// lofted from the very same function, so what you see always matches the physics. Built-in shapes are neutral
// (finger capsule, cylinder, tapered, oval, bead chain, ribbed, speculum-style dilator); add-ons register more through
// `registerRig3DObjectProfile`, and adult-only profiles are never offered for characters under 18.
import * as THREE from 'three';
import { isAdultHooksAllowed } from '@lifesim/bundled';
import type { Rig3DOrificePropSpec } from './orifice-system';

export interface Rig3DObjectSection {
  /** Half-axis across the port (its u direction), mm. */
  a: number;
  /** Half-axis along the port's v direction, mm. */
  b: number;
}

export type Rig3DObjectTipStyle = 'round' | 'taper' | 'blunt';

export interface Rig3DObjectProfile {
  id: string;
  label: string;
  lengthMm: number;
  /** Half-axes (mm) at `sMm` millimetres from the tip; zero outside 0..lengthMm. Already includes tip and base shaping. */
  section: (sMm: number) => Rig3DObjectSection;
  /** Optional polar cross-section radius (mm) at `sMm` and angle `thetaRad` (in the section plane), for arbitrary non-circular profiles. */
  polarRadiusAt?: (sMm: number, thetaRad: number) => number;
  /** Set for sampled, animated geometry. Limits must follow the current frame. */
  dynamic?: boolean;
  /** Optional sideways bend of the centreline at `sMm` (mm, in the section's a/b axes). */
  centerOffset?: (sMm: number) => { x: number; y: number };
  /** Extra rotation of the section about the axis at `sMm` (rad), for twisted oval shapes. */
  rollAt?: (sMm: number) => number;
  tipStyle?: Rig3DObjectTipStyle;
  flaredBase?: boolean;
  colorHex?: string;
  /** Free-form grouping for pickers: 'finger', 'object', 'medical', 'utensil', 'food', 'toy', ... */
  category?: string;
  tags?: readonly string[];
  /** 1 = rigid (default). Softer objects compress under tissue tone, up to 35 % at rigidity 0. */
  rigidity?: number;
  /** Optional vibration: tissue in contact oscillates radially at this rate and amplitude. */
  vibration?: { hz: number; amplitudeMm: number };
  /** The serialisable shape this profile was built from, when it came from `objectProfileFromShape`. */
  shape?: Rig3DObjectShapeSpec;
  adultOnly?: boolean;
}

/**
 * Any object as plain data (JSON-safe), so scenes, saves and scene scripts can describe shapes without code.
 * Stations give the cross-section along the length (from the tip); between them the outline is a smooth monotone
 * cubic, so bulbs, necks, flanges, beads and tapers all come from the same few numbers.
 */
export interface Rig3DObjectShapeSpec {
  id: string;
  label?: string;
  lengthMm: number;
  /** Cross-section stations from the tip: a round radius, or half-axes a (across) and b (up). */
  stations: Array<{ sMm: number; radiusMm?: number; a?: number; b?: number }>;
  tipStyle?: Rig3DObjectTipStyle;
  flaredBase?: boolean;
  /** Bend over the whole length (deg) and the direction it bends toward (deg around the axis, 0 = +a). */
  curveDeg?: number;
  curvePlaneDeg?: number;
  /** Twist of oval sections from tip to base (deg). */
  twistDeg?: number;
  /** Circumferential ribs between fromMm and toMm. */
  ribs?: { pitchMm: number; depthMm: number; fromMm?: number; toMm?: number };
  rigidity?: number;
  vibration?: { hz: number; amplitudeMm: number };
  colorHex?: string;
  category?: string;
  tags?: string[];
  adultOnly?: boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * Wrap a plain body shape with tip and base shaping. `body(sMm)` gives the half-axes of the shaft; the tip is rounded,
 * tapered or blunt over roughly one radius, and a flared base widens the last 12 mm into a stop.
 */
export function shapeObjectSection(
  body: (sMm: number) => Rig3DObjectSection,
  opts: { lengthMm: number; tipStyle?: Rig3DObjectTipStyle; flaredBase?: boolean },
): (sMm: number) => Rig3DObjectSection {
  const L = Math.max(1, opts.lengthMm);
  const tip = opts.tipStyle ?? 'round';
  const b0 = body(0);
  const tipR = Math.max(0.5, Math.min(b0.a, b0.b));
  const flareLen = Math.min(12, L * 0.15);
  return (sMm: number) => {
    if (!(sMm >= 0) || sMm > L) return { a: 0, b: 0 };
    const s = body(sMm);
    let k = 1;
    if (tip === 'round' && sMm < tipR) {
      const d = (tipR - sMm) / tipR;
      k = Math.sqrt(Math.max(0, 1 - d * d));
    } else if (tip === 'taper' && sMm < tipR * 2) {
      k = 0.3 + 0.7 * smoothstep(0, tipR * 2, sMm);
    } else if (tip === 'blunt' && sMm < 1.5) {
      k = 0.72 + 0.28 * (sMm / 1.5);
    }
    if (opts.flaredBase && sMm > L - flareLen) k *= 1 + 0.6 * smoothstep(L - flareLen, L, sMm);
    return { a: Math.max(0, s.a * k), b: Math.max(0, s.b * k) };
  };
}

function profile(
  id: string,
  label: string,
  lengthMm: number,
  body: (sMm: number) => Rig3DObjectSection,
  opts: Partial<Pick<Rig3DObjectProfile, 'tipStyle' | 'flaredBase' | 'colorHex' | 'category'>> = {},
): Rig3DObjectProfile {
  const tipStyle = opts.tipStyle ?? 'round';
  return Object.freeze({
    id,
    label,
    lengthMm,
    tipStyle,
    flaredBase: opts.flaredBase ?? false,
    colorHex: opts.colorHex,
    category: opts.category ?? 'object',
    section: shapeObjectSection(body, { lengthMm, tipStyle, flaredBase: opts.flaredBase }),
  });
}

const round = (r: number) => () => ({ a: r, b: r });

/** Monotone cubic (Fritsch–Carlson) through (x, y) knots: no overshoot, so necks and flanges keep their size. */
function monotoneCubic(xs: number[], ys: number[]): (x: number) => number {
  const n = xs.length;
  if (n === 0) return () => 0;
  if (n === 1) return () => ys[0]!;
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1]! - ys[i]!) / Math.max(1e-9, xs[i + 1]! - xs[i]!));
  const m: number[] = [d[0]!];
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1]! * d[i]! <= 0 ? 0 : (d[i - 1]! + d[i]!) / 2);
  m.push(d[n - 2]!);
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i]! / d[i]!;
    const b = m[i + 1]! / d[i]!;
    const h = a * a + b * b;
    if (h > 9) {
      const t = 3 / Math.sqrt(h);
      m[i] = t * a * d[i]!;
      m[i + 1] = t * b * d[i]!;
    }
  }
  return (x: number) => {
    if (x <= xs[0]!) return ys[0]!;
    if (x >= xs[n - 1]!) return ys[n - 1]!;
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]!) i++;
    const h = xs[i + 1]! - xs[i]!;
    const t = (x - xs[i]!) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i]! + (t3 - 2 * t2 + t) * h * m[i]! + (-2 * t3 + 3 * t2) * ys[i + 1]! + (t3 - t2) * h * m[i + 1]!;
  };
}

/** Validate and clamp a shape spec; null when unusable. Accepts untrusted JSON. */
export function normalizeObjectShapeSpec(raw: unknown): Rig3DObjectShapeSpec | null {
  const x = raw as Rig3DObjectShapeSpec;
  if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !x.id.trim() || !Array.isArray(x.stations)) return null;
  const lengthMm = clamp(Number(x.lengthMm), 5, 400);
  const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : undefined);
  const stations = x.stations
    .map((st) => {
      const r = num(st?.radiusMm, 0, 60);
      const a = num(st?.a, 0, 60) ?? r;
      const b = num(st?.b, 0, 60) ?? r ?? a;
      const sMm = num(st?.sMm, 0, lengthMm);
      return sMm === undefined || a === undefined || b === undefined ? null : { sMm, a, b };
    })
    .filter((st): st is { sMm: number; a: number; b: number } => st !== null)
    .sort((p, q) => p.sMm - q.sMm)
    .filter((st, i, arr) => i === 0 || st.sMm > arr[i - 1]!.sMm);
  if (!stations.length) return null;
  const tip = x.tipStyle === 'taper' || x.tipStyle === 'blunt' || x.tipStyle === 'round' ? x.tipStyle : undefined;
  const ribs =
    x.ribs && num(x.ribs.pitchMm, 2, 60) !== undefined
      ? {
          pitchMm: num(x.ribs.pitchMm, 2, 60)!,
          depthMm: num(x.ribs.depthMm, 0, 6) ?? 1,
          fromMm: num(x.ribs.fromMm, 0, lengthMm),
          toMm: num(x.ribs.toMm, 0, lengthMm),
        }
      : undefined;
  const vib =
    x.vibration && num(x.vibration.hz, 0, 250)
      ? { hz: num(x.vibration.hz, 0, 250)!, amplitudeMm: num(x.vibration.amplitudeMm, 0, 2) ?? 0.3 }
      : undefined;
  return {
    id: x.id.trim().slice(0, 80),
    label: typeof x.label === 'string' ? x.label.slice(0, 80) : undefined,
    lengthMm,
    stations: stations.map((st) => (st.a === st.b ? { sMm: st.sMm, radiusMm: st.a } : st)),
    tipStyle: tip,
    flaredBase: x.flaredBase === true,
    curveDeg: num(x.curveDeg, -120, 120),
    curvePlaneDeg: num(x.curvePlaneDeg, -360, 360),
    twistDeg: num(x.twistDeg, -720, 720),
    ribs,
    rigidity: num(x.rigidity, 0, 1),
    vibration: vib,
    colorHex: typeof x.colorHex === 'string' && /^#[0-9a-f]{6}$/i.test(x.colorHex) ? x.colorHex : undefined,
    category: typeof x.category === 'string' ? x.category.slice(0, 32) : undefined,
    tags: Array.isArray(x.tags) ? x.tags.filter((t) => typeof t === 'string').slice(0, 12) : undefined,
    adultOnly: x.adultOnly === true,
  };
}

/** Build a profile from a JSON shape spec. Returns null when the spec is unusable. */
export function objectProfileFromShape(raw: unknown): Rig3DObjectProfile | null {
  const spec = normalizeObjectShapeSpec(raw);
  if (!spec) return null;
  const st = spec.stations.map((x) => ({ sMm: x.sMm, a: x.a ?? x.radiusMm ?? 0, b: x.b ?? x.radiusMm ?? x.a ?? 0 }));
  const xs = st.map((x) => x.sMm);
  const fa = monotoneCubic(
    xs,
    st.map((x) => x.a),
  );
  const fb = monotoneCubic(
    xs,
    st.map((x) => x.b),
  );
  const L = spec.lengthMm;
  const ribs = spec.ribs;
  const body = (s: number): Rig3DObjectSection => {
    let a = Math.max(0, fa(s));
    let b = Math.max(0, fb(s));
    if (ribs && s >= (ribs.fromMm ?? 0) && s <= (ribs.toMm ?? L)) {
      const bump = ribs.depthMm * Math.max(0, Math.cos(((s - (ribs.fromMm ?? 0)) / ribs.pitchMm) * Math.PI * 2)) ** 3;
      a += bump;
      b += bump;
    }
    return { a, b };
  };
  const curve = ((spec.curveDeg ?? 0) * Math.PI) / 180;
  const plane = ((spec.curvePlaneDeg ?? 0) * Math.PI) / 180;
  const twist = ((spec.twistDeg ?? 0) * Math.PI) / 180;
  return {
    id: spec.id,
    label: spec.label ?? spec.id,
    lengthMm: L,
    tipStyle: spec.tipStyle ?? 'round',
    flaredBase: spec.flaredBase,
    colorHex: spec.colorHex,
    category: spec.category ?? 'object',
    tags: spec.tags,
    rigidity: spec.rigidity,
    vibration: spec.vibration,
    adultOnly: spec.adultOnly,
    shape: spec,
    section: shapeObjectSection(body, { lengthMm: L, tipStyle: spec.tipStyle ?? 'round', flaredBase: spec.flaredBase }),
    // A circular arc: sideways offset grows with the square of the distance from the tip's tangent point.
    centerOffset: curve
      ? (s) => {
          const off = (curve / (2 * L)) * (L - s) ** 2 - (curve / (2 * L)) * L * L;
          return { x: -off * Math.cos(plane), y: -off * Math.sin(plane) };
        }
      : undefined,
    rollAt: twist ? (s) => twist * (s / L) : undefined,
  };
}

/** Default finger capsule radius (mm): an average adult finger. */
export const FINGER_CAPSULE_RADIUS_MM = 8;

function beadChainBody(sMm: number): Rig3DObjectSection {
  // Beads grow from 7 to 12 mm radius along the chain, joined by a 3 mm cord.
  const radii = [7, 8, 9, 10, 11, 12];
  let start = 0;
  for (const r of radii) {
    const c = start + r;
    if (sMm <= start + 2 * r) {
      const d = (sMm - c) / r;
      const rr = Math.max(3, r * Math.sqrt(Math.max(0, 1 - d * d)));
      return { a: rr, b: rr };
    }
    start += 2 * r + 4;
    if (sMm < start) return { a: 3, b: 3 };
  }
  return { a: 3, b: 3 };
}

export const BUILTIN_OBJECT_PROFILES: readonly Rig3DObjectProfile[] = [
  profile('finger-capsule', 'Finger (capsule)', 80, round(FINGER_CAPSULE_RADIUS_MM), { category: 'finger', colorHex: '#e9b9a0' }),
  profile('cylinder', 'Cylinder', 140, round(10), { colorHex: '#b8c4d4' }),
  profile(
    'tapered',
    'Tapered cylinder',
    150,
    (s) => {
      const r = 5 + 8 * smoothstep(0, 110, s);
      return { a: r, b: r };
    },
    { tipStyle: 'taper', colorHex: '#b6cbbf' },
  ),
  profile('oval', 'Oval', 140, () => ({ a: 12, b: 8 }), { colorHex: '#c9bfd8' }),
  profile('bead-chain', 'Segmented rod', 150, beadChainBody, { colorHex: '#d6c2a8' }),
  profile(
    'ribbed',
    'Ribbed',
    140,
    (s) => {
      const r = 10 + 1.4 * Math.max(0, Math.cos((s / 14) * Math.PI * 2)) ** 3;
      return { a: r, b: r };
    },
    { colorHex: '#a9c6d8' },
  ),
  profile('speculum-dilator', 'Inspection retractor', 110, () => ({ a: 13, b: 9 }), {
    tipStyle: 'blunt',
    flaredBase: true,
    category: 'medical',
    colorHex: '#d9dde2',
  }),
  // Neutral shape families built from the JSON shape spec, so every feature has a built-in example.
  objectProfileFromShape({
    id: 'bulb-stop',
    label: 'Flanged stop',
    lengthMm: 95,
    stations: [
      { sMm: 0, radiusMm: 6 },
      { sMm: 30, radiusMm: 16 },
      { sMm: 55, radiusMm: 7 },
      { sMm: 75, radiusMm: 7 },
      { sMm: 80, radiusMm: 30 },
      { sMm: 95, radiusMm: 30 },
    ],
    tipStyle: 'taper',
    colorHex: '#bfc9d9',
  })!,
  objectProfileFromShape({
    id: 'curved',
    label: 'Curved rod',
    lengthMm: 160,
    stations: [
      { sMm: 0, radiusMm: 13 },
      { sMm: 40, radiusMm: 11 },
      { sMm: 160, radiusMm: 12 },
    ],
    curveDeg: 35,
    curvePlaneDeg: 90,
    colorHex: '#c8bcd6',
  })!,
  objectProfileFromShape({
    id: 'flat-blade',
    label: 'Flat blade (tongue depressor)',
    lengthMm: 150,
    stations: [{ sMm: 0, a: 9, b: 1 }],
    tipStyle: 'blunt',
    category: 'medical',
    colorHex: '#e8d6b0',
  })!,
];

/** Ray-cast an elliptical section: distance from the port axis to the section edge along direction `theta` (rad). */
export function sectionRayRadius(sec: Rig3DObjectSection, theta: number, ox = 0, oy = 0, roll = 0): number {
  if (!(sec.a > 0) || !(sec.b > 0)) return 0;
  const c = Math.cos(theta - roll);
  const s = Math.sin(theta - roll);
  // Offset in the rotated frame.
  const cr = Math.cos(-roll);
  const sr = Math.sin(-roll);
  const px = ox * cr - oy * sr;
  const py = ox * sr + oy * cr;
  const ia = 1 / (sec.a * sec.a);
  const ib = 1 / (sec.b * sec.b);
  const A = c * c * ia + s * s * ib;
  const B = -2 * (c * px * ia + s * py * ib);
  const C = px * px * ia + py * py * ib - 1;
  const disc = B * B - 4 * A * C;
  if (disc < 0) return 0;
  const t = (-B + Math.sqrt(disc)) / (2 * A);
  return t > 0 ? t : 0;
}

/** Equivalent round diameter (mm) of a section: 2·√(ab). */
export function sectionDiameterMm(sec: Rig3DObjectSection): number {
  return 2 * Math.sqrt(Math.max(0, sec.a) * Math.max(0, sec.b));
}

// ---------------------------------------------------------------------------------------------------------------
// The legacy parametric prop expressed as a profile.

/** Radius scale of the pre-T-2519 parametric prop at normalised position t (0 = base outside, 1 = tip inside). */
export function legacyPropRadiusScale(t: number, spec: Pick<Rig3DOrificePropSpec, 'kind' | 'taperTip' | 'flareBase'>): number {
  if (t <= 0.002 || t >= 0.998) return 0;
  let radiusScale = 1;
  if (t < 0.03) radiusScale *= Math.sin((t / 0.03) * Math.PI * 0.5);
  if (spec.flareBase || spec.kind === 'dilator') {
    const baseT = clamp((0.18 - t) / 0.16, 0, 1);
    radiusScale *= 1 + baseT * baseT * 0.65;
  }
  if (spec.kind === 'dilator' || spec.taperTip) {
    const taperT = clamp((t - 0.56) / 0.3, 0, 1);
    radiusScale *= 1 - 0.42 * taperT * taperT;
  }
  if (spec.kind === 'anatomical-probe') {
    const swell = Math.sin(t * Math.PI) * 0.08;
    const ridge = Math.exp(-Math.pow((t - 0.78) * 14, 2)) * 0.14;
    radiusScale *= 0.92 + swell + ridge;
  }
  if (t > 0.84) {
    const capT = (t - 0.84) / 0.16;
    radiusScale *= Math.sqrt(Math.max(0, 1 - capT * capT));
  }
  return radiusScale;
}

/** Map an old `Rig3DOrificePropSpec` onto a profile with the same outline, so existing props keep their shape. */
export function objectProfileFromPropSpec(
  spec: Pick<Rig3DOrificePropSpec, 'kind' | 'diameterMm' | 'aspectRatio' | 'lengthMm' | 'taperTip' | 'flareBase' | 'colorHex'>,
): Rig3DObjectProfile {
  const L = Math.max(1, spec.lengthMm);
  const ra = spec.diameterMm / 2;
  const rb = (spec.diameterMm * spec.aspectRatio) / 2;
  const probe = spec.kind === 'anatomical-probe';
  return {
    id: `prop:${spec.kind}:${spec.diameterMm}:${spec.aspectRatio}:${L}:${spec.taperTip ? 1 : 0}${spec.flareBase ? 1 : 0}`,
    label: `Prop (${spec.kind})`,
    lengthMm: L,
    tipStyle: spec.taperTip || spec.kind === 'dilator' ? 'taper' : 'round',
    flaredBase: spec.flareBase || spec.kind === 'dilator',
    colorHex: spec.colorHex,
    section: (sMm) => {
      if (!(sMm >= 0) || sMm > L) return { a: 0, b: 0 };
      const k = legacyPropRadiusScale(1 - sMm / L, spec);
      return { a: ra * k, b: rb * k };
    },
    centerOffset: probe ? (sMm) => ({ x: Math.sin((1 - sMm / L) * Math.PI) * 0.065 * spec.diameterMm, y: 0 }) : undefined,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Geometry: lofted from section().

/**
 * Loft a profile into a closed mesh in metres. The tip sits at the origin and the body runs along +Z (tip → base);
 * the section's `a` lies along X and `b` along Y. `userData.sectionSamplesMm` lists the sampled distances from the tip.
 */
export function buildObjectProfileGeometry(p: Rig3DObjectProfile, opts: { radial?: number; stepMm?: number } = {}): THREE.BufferGeometry {
  const radial = Math.max(8, Math.floor(opts.radial ?? 32));
  const L = Math.max(1, p.lengthMm);
  const step = opts.stepMm ?? Math.min(1.5, L / 48);
  const samples: number[] = [];
  for (let s = 0; s < L; s += step) samples.push(s);
  samples.push(L);
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let k = 0; k < samples.length; k++) {
    const s = samples[k]!;
    // Sample the base ring just inside the end so the flare shows; section(L) is the last valid sample.
    const sec = p.section(Math.min(s, L));
    const off = p.centerOffset?.(s) ?? { x: 0, y: 0 };
    const roll = p.rollAt?.(s) ?? 0;
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    for (let j = 0; j < radial; j++) {
      const th = (j / radial) * Math.PI * 2;
      const ex = sec.a * Math.cos(th);
      const ey = sec.b * Math.sin(th);
      pos.push((off.x + ex * cr - ey * sr) / 1000, (off.y + ex * sr + ey * cr) / 1000, s / 1000);
      uv.push(j / radial, s / L);
    }
  }
  for (let k = 0; k < samples.length - 1; k++) {
    for (let j = 0; j < radial; j++) {
      const a = k * radial + j;
      const b = k * radial + ((j + 1) % radial);
      const c = (k + 1) * radial + j;
      const d = (k + 1) * radial + ((j + 1) % radial);
      idx.push(a, c, b, b, c, d);
    }
  }
  // Tip and base caps.
  const tipC = pos.length / 3;
  const off0 = p.centerOffset?.(0) ?? { x: 0, y: 0 };
  pos.push(off0.x / 1000, off0.y / 1000, 0);
  uv.push(0.5, 0);
  const baseC = pos.length / 3;
  const offL = p.centerOffset?.(L) ?? { x: 0, y: 0 };
  pos.push(offL.x / 1000, offL.y / 1000, L / 1000);
  uv.push(0.5, 1);
  const last = (samples.length - 1) * radial;
  for (let j = 0; j < radial; j++) {
    const j1 = (j + 1) % radial;
    idx.push(tipC, j1, j);
    idx.push(baseC, last + j, last + j1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.userData.sectionSamplesMm = samples;
  geo.userData.radial = radial;
  return geo;
}

// ---------------------------------------------------------------------------------------------------------------
// Registry.

const BUILTIN_IDS = new Set(BUILTIN_OBJECT_PROFILES.map((p) => p.id));
const REGISTERED = new Map<string, Rig3DObjectProfile>();
const LISTENERS = new Set<() => void>();

function notify(): void {
  for (const fn of LISTENERS) {
    try {
      fn();
    } catch {
      // Subscribers never break registration.
    }
  }
}

/** Basic sanity: an id, a positive length and finite, non-negative sections along the body. */
export function isValidObjectProfile(p: unknown): p is Rig3DObjectProfile {
  const x = p as Rig3DObjectProfile;
  if (!x || typeof x.id !== 'string' || !x.id || typeof x.section !== 'function') return false;
  if (!(x.lengthMm > 0) || x.lengthMm > 1000) return false;
  try {
    for (let i = 0; i <= 8; i++) {
      const s = x.section((x.lengthMm * i) / 8);
      if (!s || !Number.isFinite(s.a) || !Number.isFinite(s.b) || s.a < 0 || s.b < 0) return false;
    }
  } catch {
    return false;
  }
  return true;
}

/**
 * Register an add-on object profile, either as code (a `section` function) or as a JSON shape spec. Built-in ids
 * can't be replaced. Returns false when refused.
 */
export function registerRig3DObjectProfile(input: Rig3DObjectProfile | Rig3DObjectShapeSpec): boolean {
  const p = typeof (input as Rig3DObjectProfile)?.section === 'function' ? (input as Rig3DObjectProfile) : objectProfileFromShape(input);
  if (!p || !isValidObjectProfile(p) || BUILTIN_IDS.has(p.id)) return false;
  REGISTERED.set(p.id, { ...p, label: p.label || p.id });
  notify();
  return true;
}

export function unregisterRig3DObjectProfile(id: string): boolean {
  const removed = REGISTERED.delete(id);
  if (removed) notify();
  return removed;
}

export function subscribeRig3DObjectProfiles(fn: () => void): () => void {
  LISTENERS.add(fn);
  return () => {
    LISTENERS.delete(fn);
  };
}

/** Built-ins plus registered profiles, without adult-only ones unless the actor is an adult with an enabled 18+ edition. */
/** An actor's age always wins: `includeAdult` can only narrow, never admit adult-only profiles for a minor. */
function adultProfilesAllowed(opts?: { includeAdult?: boolean; actorAge?: number }): boolean {
  if (opts?.actorAge !== undefined) return opts.includeAdult !== false && isAdultHooksAllowed(opts.actorAge);
  return opts?.includeAdult ?? isAdultHooksAllowed(undefined);
}

export function rig3DObjectProfilesOf(opts?: { includeAdult?: boolean; actorAge?: number }): Rig3DObjectProfile[] {
  const allowAdult = adultProfilesAllowed(opts);
  return [...BUILTIN_OBJECT_PROFILES, ...REGISTERED.values()].filter((p) => allowAdult || !p.adultOnly);
}

export function getRig3DObjectProfile(id: string | undefined, opts?: { includeAdult?: boolean; actorAge?: number }): Rig3DObjectProfile | undefined {
  if (!id) return undefined;
  const p = BUILTIN_OBJECT_PROFILES.find((x) => x.id === id) ?? REGISTERED.get(id);
  if (!p) return undefined;
  return p.adultOnly && !adultProfilesAllowed(opts) ? undefined : p;
}
