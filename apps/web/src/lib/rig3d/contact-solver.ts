// Contact solver (T-2519): how a port's opening and canal respond to fingers and objects. Each canal ring stores a
// radius per angle sample (a polar field) and is driven by
//   - a rest-tone spring toward the rest cross-section, scaled by resting tone and clench;
//   - exclusion: every contact (finger capsule or object cross-section) is a lower bound on the radius, and tissue
//     spans tautly between contacts (convex fill), which is how two or more spread fingers stretch a polygon;
//   - finger pullMm/hook: pulls the tissue toward that finger's angle, hooks most strongly at the rim;
//   - axial smoothing between rings, so the canal has no kinks;
//   - viscoelastic recovery: stretched tissue keeps a brief gape that relaxes fully within `recoverySec`;
//   - rim drag along the stroke direction from friction × (1 − wetness);
//   - the `maxRadiusMm` cap, with tension rising steeply past 85 % of the available stretch.
// Everything is anatomy-neutral: a port is any opening a mod registers.
import { FINGER_CAPSULE_RADIUS_MM, sectionRayRadius, type Rig3DObjectProfile } from './object-profiles';

export interface Rig3DPortContact {
  id: string;
  kind: 'finger' | 'object';
  /** Depth along the canal (mm) of the contact tip; < 0 = outside, resting on the rim. */
  depthMm: number;
  /** Angle around the rim (rad, 0 = the port's +u, π/2 = +v) and radial pull (mm) for fingers. */
  angle?: number;
  pullMm?: number;
  hook?: boolean;
  /** Finger capsule radius (mm); default 8. */
  radiusMm?: number;
  /** Objects: the cross-section along the object. */
  profile?: Rig3DObjectProfile;
  /** Resist sliding at the current tone, or hold the last solved depth until released. */
  grip?: 'free' | 'friction' | 'locked';
  grip01?: number;
  /** Objects: rotation of the section about the canal axis (deg). */
  rollDeg?: number;
  axisOffset?: { pitchDeg: number; yawDeg: number };
  /** Who emits it (e.g. 'self-left', 'examiner-1', 'prop'); informational. */
  source?: string;
  adultOnly?: boolean;
}

export interface Rig3DPortTissue {
  /** 0..1: how readily tissue stretches and springs back. */
  elasticity: number;
  /** 0..1: resting muscle tone (closes the opening, speeds recovery). */
  restingTone: number;
  /** 0..1: slows the spring. */
  damping: number;
  /** Seconds for the opening to return fully to rest once contacts leave. */
  recoverySec: number;
  /** 0..1: rim drag along the stroke, reduced by wetness. */
  friction: number;
}

export interface Rig3DPortRimSpec {
  restWidthMm: number;
  restHeightMm: number;
  shape: 'ellipse' | 'slit' | 'puckered';
  pleats?: number;
  pleatDepthMm?: number;
}

/** What the solver needs from a port. `Rig3DPortSpec` (body-ports.ts) satisfies it. */
export interface Rig3DPortSolverSpec {
  rim: Rig3DPortRimSpec;
  canal: {
    lengthMm: number;
    maxLengthMm?: number;
    restRadiusMm: (s: number) => { a: number; b: number };
    maxRadiusMm: (s: number) => number;
  };
  tissue: Rig3DPortTissue;
}

export interface Rig3DPortSolverInput {
  /** 0..1 voluntary opening. */
  open01?: number;
  /** 0..1 clench (adds to resting tone). */
  clench01?: number;
  /** 0..1 wetness. */
  wetness01?: number;
  /** Stroke velocity (mm/s, + = deeper) when the caller knows it; otherwise derived from contact depths. */
  strokeVelocityMmS?: number;
  /** Fraction of the rest→max range that `open01 = 1` reaches without contacts. Default 0.55. */
  openGain?: number;
}

export interface Rig3DPortRingState {
  /** Normalised depth 0 (rim) .. 1 (canal end). */
  s: number;
  /** Current depth of the ring (mm), after tenting. */
  depthMm: number;
  /** Axial shift (mm, + = deeper) from rim drag. */
  axialMm: number;
  /** Current radius per angle sample (mm). */
  radius: Float32Array;
  /** Rest radius per sample at the current tone (mm). */
  rest: Float32Array;
  /** Rest radius per sample with no tone or opening applied (mm). */
  base: Float32Array;
  /** Remaining gape (mm) per sample; relaxes to 0. */
  gape: Float32Array;
  /** Stretch per sample: 0 at rest, 1 at the max radius. */
  stretch: Float32Array;
  maxMm: number;
  /** True when a contact held this ring on the last step. */
  contact: boolean;
}

export interface Rig3DPortContactMetric {
  id: string;
  kind: 'finger' | 'object';
  /** Depth actually reached (mm): less than requested when a stop (flange, oversize bulb) holds the object back. */
  depthMm: number;
  /** True when an object can't go deeper because its section at the rim would exceed the port's max radius. */
  stopped?: boolean;
  grip?: Rig3DPortContact['grip'];
  offsetMm?: number;
  blocked?: boolean;
  angle?: number;
  source?: string;
}

export interface Rig3DPortMetrics {
  id: string;
  /** Opening at the rim: width along u, height along v (mm). */
  apertureMm: { w: number; h: number };
  /** Equivalent round diameter of the opening, √(w·h) (mm). */
  diameterMm: number;
  /** Deepest contact tip (mm), clamped at the canal end. */
  depthMm: number;
  /** Current canal length (mm), longer than rest while tenting. */
  lengthMm: number;
  /** 0..100, rising steeply past 85 % stretch. */
  tensionPct: number;
  /** 0..1 worst-case stretch over the canal. */
  stretch01: number;
  rimDragMm: number;
  contacts: Rig3DPortContactMetric[];
  /** A contact reached the canal end (e.g. a closed vault or an add-on end structure). */
  endContact: boolean;
  /** 0..1 how hard the end is pressed (tenting range used). */
  endForce01: number;
}

export interface Rig3DPortSolverState {
  rings: Rig3DPortRingState[];
  radial: number;
  lengthMm: number;
  rimDragMm: number;
  /** Simulated time (s), for vibration. */
  time: number;
  prevDepth: Map<string, number>;
  /** Cached insertion limits per object profile (max reachable tip depth before the rim's max radius). */
  stops: Map<string, number>;
  profiles: Map<string, Rig3DObjectProfile>;
  metrics: Rig3DPortMetrics;
  /** Scratch buffers. */
  scratch: { lower: Float32Array; hull: Int32Array; tmp: Float32Array; theta: Float32Array; cos: Float32Array; sin: Float32Array };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

const MIN_RADIUS_MM = 0.4;

/** Rest radius (mm) of an ellipse with half-axes a, b along direction theta. */
export function ellipseRadius(a: number, b: number, theta: number): number {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const d = Math.sqrt((b * c) ** 2 + (a * s) ** 2);
  return d > 1e-9 ? (a * b) / d : 0;
}

/** Rest radius of the port at normalised depth s and angle theta: the rim shape blending into the canal section. */
export function portRestRadius(spec: Rig3DPortSolverSpec, s: number, theta: number): number {
  const rimA = Math.max(0.3, spec.rim.restWidthMm / 2);
  const rimB = Math.max(0.3, spec.rim.restHeightMm / 2);
  let rim = ellipseRadius(rimA, rimB, theta);
  if (spec.rim.shape === 'puckered' && (spec.rim.pleats ?? 0) > 0) {
    const depth = Math.min(spec.rim.pleatDepthMm ?? 1, rim * 0.6);
    rim -= depth * 0.5 * (1 + Math.cos((spec.rim.pleats ?? 0) * theta));
  }
  const sBlend = Math.min(0.25, 8 / Math.max(8, spec.canal.lengthMm));
  const t = smoothstep(0, sBlend, s);
  if (t <= 0) return Math.max(MIN_RADIUS_MM, rim);
  let canal = rim;
  try {
    const r = spec.canal.restRadiusMm(s);
    canal = ellipseRadius(Math.max(0.3, r.a), Math.max(0.3, r.b), theta);
  } catch {
    canal = rim;
  }
  return Math.max(MIN_RADIUS_MM, rim + (canal - rim) * t);
}

function maxRadiusAt(spec: Rig3DPortSolverSpec, s: number): number {
  try {
    const m = spec.canal.maxRadiusMm(s);
    return Number.isFinite(m) && m > 0 ? m : 30;
  } catch {
    return 30;
  }
}

function sampleRestSection(spec: Rig3DPortSolverSpec, s: number, theta: Float32Array, base: Float32Array) {
  let peak = 0;
  for (let j = 0; j < theta.length; j++) {
    const radius = portRestRadius(spec, s, theta[j]!);
    base[j] = Number.isFinite(radius) ? radius : MIN_RADIUS_MM;
    peak = Math.max(peak, base[j]!);
  }
  return Math.max(maxRadiusAt(spec, s), peak + 0.5);
}

/** Resample a changed section in place. Keep the current pose, contact constraints and recovery history. */
export function refreshPortSections(spec: Rig3DPortSolverSpec, state: Rig3DPortSolverState) {
  for (const ring of state.rings) ring.maxMm = sampleRestSection(spec, ring.s, state.scratch.theta, ring.base);
}

export function createPortSolverState(spec: Rig3DPortSolverSpec, rings: number, radial: number, id = 'port'): Rig3DPortSolverState {
  const R = Math.max(2, Math.floor(rings));
  const N = Math.max(8, Math.floor(radial));
  const theta = new Float32Array(N);
  const cos = new Float32Array(N);
  const sin = new Float32Array(N);
  for (let j = 0; j < N; j++) {
    theta[j] = (j / N) * Math.PI * 2;
    cos[j] = Math.cos(theta[j]!);
    sin[j] = Math.sin(theta[j]!);
  }
  const length = Math.max(1, spec.canal.lengthMm);
  const ringStates: Rig3DPortRingState[] = [];
  for (let k = 0; k < R; k++) {
    const s = k / (R - 1);
    const rest = new Float32Array(N);
    const maxMm = sampleRestSection(spec, s, theta, rest);
    ringStates.push({
      s,
      depthMm: s * length,
      axialMm: 0,
      radius: Float32Array.from(rest),
      rest,
      base: Float32Array.from(rest),
      gape: new Float32Array(N),
      stretch: new Float32Array(N),
      maxMm,
      contact: false,
    });
  }
  const r0 = ringStates[0]!;
  const w = r0.radius[0]! + r0.radius[N >> 1]!;
  const h = r0.radius[N >> 2]! + r0.radius[(3 * N) >> 2]!;
  return {
    rings: ringStates,
    radial: N,
    lengthMm: length,
    rimDragMm: 0,
    time: 0,
    prevDepth: new Map(),
    stops: new Map(),
    profiles: new Map(),
    metrics: {
      id,
      apertureMm: { w, h },
      diameterMm: Math.sqrt(w * h),
      depthMm: 0,
      lengthMm: length,
      tensionPct: spec.tissue.restingTone * 50,
      stretch01: 0,
      rimDragMm: 0,
      contacts: [],
      endContact: false,
      endForce01: 0,
    },
    scratch: { lower: new Float32Array(N), hull: new Int32Array(2 * N + 2), tmp: new Float32Array(N), theta, cos, sin },
  };
}

/**
 * Raise a star-shaped radial polygon (radii r[j] at angles 2πj/N, all > 0) to its convex hull, in place. Tissue
 * stretched over several contacts spans in straight lines between them.
 */
export function convexFillRadial(r: Float32Array, cos: Float32Array, sin: Float32Array, hull: Int32Array): void {
  const N = r.length;
  let start = 0;
  for (let j = 1; j < N; j++) if (r[j]! > r[start]!) start = j;
  let top = 0;
  const px = (j: number) => r[j]! * cos[j]!;
  const py = (j: number) => r[j]! * sin[j]!;
  for (let step = 0; step <= N; step++) {
    const j = (start + step) % N;
    while (top >= 2) {
      const a = hull[top - 2]!;
      const b = hull[top - 1]!;
      const cross = (px(b) - px(a)) * (py(j) - py(a)) - (py(b) - py(a)) * (px(j) - px(a));
      if (cross > 1e-9) break;
      top--;
    }
    hull[top++] = j;
  }
  // Points between consecutive hull vertices move out to the chord.
  for (let h = 0; h < top - 1; h++) {
    const a = hull[h]!;
    const b = hull[h + 1]!;
    const ax = px(a);
    const ay = py(a);
    const ex = px(b) - ax;
    const ey = py(b) - ay;
    for (let j = (a + 1) % N; j !== b; j = (j + 1) % N) {
      const dx = cos[j]!;
      const dy = sin[j]!;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = (ax * ey - ay * ex) / den;
      if (t > r[j]!) r[j] = t;
    }
  }
}

/** Distance from the axis to the far side of a circle (centre cx, cy, radius rr) along a unit ray; 0 when it misses. */
function rayCircle(dx: number, dy: number, cx: number, cy: number, rr: number): number {
  const b = dx * cx + dy * cy;
  const disc = b * b - (cx * cx + cy * cy) + rr * rr;
  if (disc < 0) return 0;
  const t = b + Math.sqrt(disc);
  return t > 0 ? t : 0;
}

/**
 * How deep an object's tip can go before the section passing the rim exceeds the rim's max radius: a flared base
 * or an oversize bulb stops it there. Scans in 0.5 mm steps; cached per profile and limit.
 */
export function objectInsertionLimitMm(profile: Rig3DObjectProfile, rimMaxMm: number, cache?: Map<string, number>): number {
  if (profile.dynamic) cache = undefined;
  if (!Number.isFinite(profile.lengthMm) || profile.lengthMm <= 0 || profile.lengthMm > 1000) return 0;
  const key = `${profile.id}@${rimMaxMm.toFixed(2)}`;
  const hit = cache?.get(key);
  if (hit !== undefined) return hit;
  let limit = profile.lengthMm;
  for (let d = 0; d <= profile.lengthMm; d += 0.5) {
    let sec;
    try {
      sec = profile.section(d);
      if (!Number.isFinite(sec.a) || !Number.isFinite(sec.b) || sec.a < 0 || sec.b < 0) return Math.max(0, d - 0.5);
    } catch {
      return Math.max(0, d - 0.5);
    }
    if (Math.max(sec.a, sec.b) > rimMaxMm * 1.02) {
      limit = Math.max(0, d - 0.5);
      break;
    }
  }
  cache?.set(key, limit);
  return limit;
}

/** Tension (0..1) for a stretch ratio: gentle up to 85 %, then steep. */
export function tensionCurve(stretch: number): number {
  const e = clamp(stretch, 0, 1);
  if (e <= 0.85) return (0.6 * e) / 0.85;
  return 0.6 + 0.4 * Math.pow((e - 0.85) / 0.15, 0.7);
}

/**
 * Advance the port by `dt` seconds with the given contacts and return the rings (also kept in `state`). Contacts on
 * a ring hold it to the convex fill of their exclusion shapes; free rings relax toward rest plus a decaying gape.
 */
export function solvePortRings(
  spec: Rig3DPortSolverSpec,
  contacts: readonly Rig3DPortContact[],
  state: Rig3DPortSolverState,
  dt: number,
  input: Rig3DPortSolverInput = {},
): Rig3DPortRingState[] {
  const step = clamp(dt, 0, 0.25);
  const rings = state.rings;
  const R = rings.length;
  const N = state.radial;
  const { cos, sin, lower, hull, tmp } = state.scratch;
  const tissue = spec.tissue;
  const elasticity = clamp(tissue.elasticity, 0.05, 1);
  const tone = clamp(tissue.restingTone, 0, 1);
  const open01 = clamp(input.open01 ?? 0, 0, 1);
  const clench01 = clamp(input.clench01 ?? 0, 0, 1);
  const wet01 = clamp(input.wetness01 ?? 0.4, 0, 1);
  const openGain = clamp(input.openGain ?? 0.55, 0, 1);
  const recovery = Math.max(0.05, tissue.recoverySec);
  const baseLen = Math.max(1, spec.canal.lengthMm);
  const maxLen = Math.max(baseLen, spec.canal.maxLengthMm ?? baseLen);

  state.time += step;
  // Objects stop where their section at the rim would exceed the rim's max radius (flanges, oversize bulbs).
  const rimMax = rings[0]!.maxMm;
  // Plan each object once. References can change even when a mod keeps its
  // profile ID. Never carry a previous grip or insertion limit across shapes.
  const plans = new Map<Rig3DPortContact, { depth: number; radius: number; offset: number; blocked: boolean }>();
  let extent = 0;
  let available = rimMax;
  const multiple = contacts.length > 1 && contacts.filter((c) => c?.kind === 'object' && c.profile && Number.isFinite(c.depthMm)).length > 1;
  for (const c of contacts) {
    if (c?.kind !== 'object' || !c.profile || !Number.isFinite(c.depthMm)) continue;
    const profile = c.profile;
    if (state.profiles.get(c.id) !== profile) {
      state.profiles.set(c.id, profile);
      state.prevDepth.delete(c.id);
      state.stops.clear();
    }
    const last = state.prevDepth.get(c.id);
    let depth = c.depthMm;
    if (last !== undefined) {
      if (c.grip === 'locked') depth = last;
      if (c.grip === 'friction') {
        const drag = clamp(c.grip01 ?? 1, 0, 1) * clamp(tissue.friction, 0, 1) * (1 - wet01) * (0.35 + 0.65 * clench01);
        if (drag > 0) depth = last + (depth - last) * (1 - Math.exp((-step * 6) / drag));
      }
    }
    depth = Math.min(depth, maxLen, objectInsertionLimitMm(profile, rimMax, state.stops));
    // Side-by-side lanes bound every sampled section. A later object that
    // cannot fit stays outside, without pushing the first through the wall.
    let radius = 0,
      limit = available;
    if (multiple && depth >= 0) {
      for (const r of rings) if (r.s * baseLen <= depth) limit = Math.min(limit, r.maxMm);
      try {
        for (let k = 0; k <= Math.ceil(depth); k++) {
          const z = Math.min(k, depth),
            sec = profile.section(z),
            off = profile.centerOffset?.(z);
          radius = Math.max(radius, Math.max(sec.a, sec.b) + Math.hypot(off?.x ?? 0, off?.y ?? 0));
        }
      } catch {
        radius = Infinity;
      }
    }
    const blocked = !Number.isFinite(radius) || extent + radius > limit;
    if (blocked) {
      depth = -1;
      radius = 0;
    } else if (radius > 0) available = limit;
    plans.set(c, { depth, radius, offset: extent * 2 + radius, blocked });
    extent += radius;
  }
  for (const p of plans.values()) p.offset = p.radius > 0 ? p.offset - extent : 0;
  const effDepth = (c: Rig3DPortContact) => plans.get(c)?.depth ?? Math.min(c.depthMm, maxLen);
  // Tip depths, tenting and stroke velocity.
  let maxTip = -Infinity;
  let fastestV = 0;
  const metricsContacts: Rig3DPortContactMetric[] = [];
  const seen = new Set<string>();
  for (const c of contacts) {
    if (!c || !Number.isFinite(c.depthMm)) continue;
    const d = effDepth(c);
    if (d > maxTip) maxTip = d;
    seen.add(c.id);
    const prev = state.prevDepth.get(c.id);
    if (prev !== undefined && step > 0) {
      const v = (d - prev) / step;
      if (Math.abs(v) > Math.abs(fastestV)) fastestV = v;
    }
    if (plans.get(c)?.blocked) state.prevDepth.delete(c.id);
    else state.prevDepth.set(c.id, d);
    metricsContacts.push({
      id: c.id,
      kind: c.kind,
      depthMm: d,
      angle: c.angle,
      source: c.source,
      ...(plans.has(c) ? { grip: c.grip ?? 'free', offsetMm: plans.get(c)!.offset, blocked: plans.get(c)!.blocked } : {}),
      stopped: d < Math.min(c.depthMm, maxLen) - 0.01 || undefined,
    });
  }
  for (const id of [...state.prevDepth.keys()]) if (!seen.has(id)) state.prevDepth.delete(id);
  for (const id of state.profiles.keys()) if (!seen.has(id)) state.profiles.delete(id);
  const lengthMm = clamp(maxTip, baseLen, maxLen);
  state.lengthMm = lengthMm;

  // Rim drag along the stroke: friction × (1 − wetness).
  const strokeV = input.strokeVelocityMmS ?? fastestV;
  const dragTarget = maxTip > 0 ? clamp(strokeV * clamp(tissue.friction, 0, 1) * (1 - wet01) * 0.045, -4, 4) : 0;
  state.rimDragMm += (dragTarget - state.rimDragMm) * (1 - Math.exp(-step * 12));

  // Spring rate: elasticity and tone make tissue snap back; damping slows it; never slower than recoverySec allows.
  const springK = Math.max(((4 + 18 * elasticity) * (0.6 + tone * 0.6 + clench01 * 0.5)) / (1 + clamp(tissue.damping, 0, 1)), 9 / recovery);
  const springA = 1 - Math.exp(-springK * step);
  const smoothA = 1 - Math.exp(-14 * step);
  const gapeDecay = Math.exp(-(step * 6) / recovery);
  const gapeGain = 0.12 + 0.35 * (1 - elasticity);
  const toneShrink = 1 - 0.35 * clench01 * (0.4 + 0.6 * tone);
  // Soft objects give under tissue tone: up to 35 % at rigidity 0 with full tone and clench.
  const squeeze = Math.min(1, 0.45 * tone + 0.55 * clench01);

  let worstStretch = 0;
  for (let k = 0; k < R; k++) {
    const ring = rings[k]!;
    ring.depthMm = ring.s * lengthMm;
    ring.axialMm = state.rimDragMm * Math.exp(-ring.depthMm / 6);
    const maxMm = ring.maxMm;
    const d = ring.depthMm;
    // Rest at the current tone and voluntary opening.
    for (let j = 0; j < N; j++) {
      const base = ring.base[j]!;
      ring.rest[j] = Math.max(MIN_RADIUS_MM, Math.min(maxMm, base * toneShrink + open01 * openGain * Math.max(0, maxMm - base)));
    }

    // Exclusion lower bound from contacts.
    let touched = false;
    let wrapped = false;
    let vib = 0;
    lower.fill(0);
    for (const c of contacts) {
      if (!c || !Number.isFinite(c.depthMm)) continue;
      const tip = effDepth(c);
      if (c.kind === 'object' && c.profile) {
        const sMm = tip - d;
        if (sMm < 0 || sMm > c.profile.lengthMm) continue;
        let sec;
        try {
          sec = c.profile.section(sMm);
        } catch {
          continue;
        }
        if (!(sec.a > 0 && sec.b > 0)) continue;
        const rigidity = clamp(c.profile.rigidity ?? 1, 0, 1);
        if (rigidity < 1) {
          const k = 1 - (1 - rigidity) * 0.35 * squeeze;
          sec = { a: sec.a * k, b: sec.b * k };
        }
        const v = c.profile.vibration;
        if (v && v.hz > 0 && v.amplitudeMm > 0) vib = Math.max(vib, v.amplitudeMm * Math.sin(state.time * v.hz * Math.PI * 2));
        let roll = ((c.rollDeg ?? 0) * Math.PI) / 180;
        try {
          roll += c.profile.rollAt?.(sMm) ?? 0;
        } catch {
          /* keep the base roll */
        }
        let off;
        try {
          off = c.profile.centerOffset?.(sMm);
        } catch {
          continue;
        }
        if (off && (!Number.isFinite(off.x) || !Number.isFinite(off.y))) continue;
        const tilt = multiple ? 0 : Math.min(1, d / Math.max(1, lengthMm));
        let ox = (plans.get(c)?.offset ?? 0) + (off?.x ?? 0) + Math.tan(((c.axisOffset?.yawDeg ?? 0) * Math.PI) / 180) * d * 0.25 * tilt;
        let oy = (off?.y ?? 0) + Math.tan(((c.axisOffset?.pitchDeg ?? 0) * Math.PI) / 180) * d * 0.25 * tilt;
        const lim = Math.max(0, maxMm - Math.max(sec.a, sec.b));
        ox = clamp(ox, -lim, lim);
        oy = clamp(oy, -lim, lim);
        for (let j = 0; j < N; j++) {
          const t = sectionRayRadius(sec, (j / N) * Math.PI * 2, ox, oy, roll);
          if (t > lower[j]!) lower[j] = t;
        }
        touched = true;
        wrapped = true;
      } else if (c.kind === 'finger') {
        const rf = Math.max(2, c.radiusMm ?? FINGER_CAPSULE_RADIUS_MM);
        const phi = c.angle ?? 0;
        const pull = Math.max(0, c.pullMm ?? 0);
        if (tip < 0) {
          // A finger pad on the skin beside the opening: traction on the rim only, fading over the first ~6 mm.
          if (pull <= 0) continue;
          const fall = Math.exp(-d / 4);
          if (fall < 0.05) continue;
          for (let j = 0; j < N; j++) {
            let dth = (j / N) * Math.PI * 2 - phi;
            dth = Math.atan2(Math.sin(dth), Math.cos(dth));
            const width = rf / Math.max(rf, ring.rest[j]! + pull);
            const t = ring.rest[j]! + pull * fall * Math.exp(-((dth / width) ** 2));
            if (t > lower[j]!) lower[j] = t;
          }
          touched = true;
          continue;
        }
        if (d > tip) continue;
        // Capsule: full radius along the shaft, a hemispherical tip.
        const rr = d <= tip - rf ? rf : Math.sqrt(Math.max(0, rf * rf - (d - (tip - rf)) ** 2));
        if (rr <= 0.05) continue;
        const along = tip > 0 ? clamp(d / tip, 0, 1) : 0;
        const rho = c.hook ? pull * (1.35 - 0.7 * along) : pull;
        const cx = rho * Math.cos(phi);
        const cy = rho * Math.sin(phi);
        for (let j = 0; j < N; j++) {
          const t = rayCircle(cos[j]!, sin[j]!, cx, cy, rr);
          if (t > lower[j]!) lower[j] = t;
        }
        touched = true;
      }
    }

    if (touched) {
      // Tissue rests on the contacts: an object is wrapped tightly; fingers alone never close tissue below rest.
      for (let j = 0; j < N; j++) lower[j] = Math.max(lower[j]!, wrapped ? MIN_RADIUS_MM : ring.rest[j]!);
      convexFillRadial(lower, cos, sin, hull);
      for (let j = 0; j < N; j++) {
        // Vibration rides on top of the contact shape, never past the cap.
        const r = Math.min(lower[j]! + vib, maxMm);
        ring.radius[j] = r;
        ring.gape[j] = Math.max(ring.gape[j]! * gapeDecay, (r - ring.rest[j]!) * gapeGain);
      }
    }
    ring.contact = touched;
  }

  // Free rings: spring toward rest + gape, smoothed axially against both neighbours (held rings included).
  for (let k = 0; k < R; k++) {
    const ring = rings[k]!;
    if (ring.contact) continue;
    const prev = rings[k - 1];
    const next = rings[k + 1];
    for (let j = 0; j < N; j++) {
      ring.gape[j] = ring.gape[j]! * gapeDecay;
      const target = Math.min(ring.maxMm, ring.rest[j]! + ring.gape[j]!);
      let r = ring.radius[j]!;
      r += (target - r) * springA;
      if (prev || next) {
        const n = (prev ? prev.radius[j]! : r) + (next ? next.radius[j]! : r);
        tmp[j] = r + (n * 0.5 - r) * smoothA * 0.35;
      } else tmp[j] = r;
    }
    for (let j = 0; j < N; j++) ring.radius[j] = clamp(tmp[j]!, MIN_RADIUS_MM, ring.maxMm);
  }

  // Stretch and tension.
  for (let k = 0; k < R; k++) {
    const ring = rings[k]!;
    for (let j = 0; j < N; j++) {
      const span = Math.max(0.5, ring.maxMm - ring.rest[j]!);
      const e = clamp((ring.radius[j]! - ring.rest[j]!) / span, 0, 1);
      ring.stretch[j] = e;
      if (e > worstStretch) worstStretch = e;
    }
  }

  const r0 = rings[0]!;
  const w = r0.radius[0]! + r0.radius[N >> 1]!;
  const h = r0.radius[N >> 2]! + r0.radius[(3 * N) >> 2]!;
  const m = state.metrics;
  m.apertureMm = { w, h };
  m.diameterMm = Math.sqrt(w * h);
  m.depthMm = maxTip > 0 ? Math.min(maxTip, lengthMm) : 0;
  m.lengthMm = lengthMm;
  m.stretch01 = worstStretch;
  m.tensionPct = 100 * Math.max(tensionCurve(worstStretch), 0.5 * Math.max(tone, clench01));
  m.rimDragMm = state.rimDragMm;
  m.contacts = metricsContacts;
  m.endContact = maxTip >= baseLen - 0.25;
  m.endForce01 = maxTip > baseLen ? clamp((maxTip - baseLen) / Math.max(1, maxLen - baseLen), 0, 1) : m.endContact ? 0.05 : 0;
  return rings;
}
