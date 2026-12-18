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
  /** An inspection envelope holds the wall open without pushing the end or dragging the rim. */
  radialOnly?: boolean;
  /** Finger capsule radius (mm); default 8. */
  radiusMm?: number;
  /** Objects: the cross-section along the object. */
  profile?: Rig3DObjectProfile;
  /** Resist sliding at the current tone, or hold the last solved depth until released. */
  grip?: 'free' | 'friction' | 'locked';
  grip01?: number;
  /** Objects: rotation of the section about the canal axis (deg). */
  rollDeg?: number;
  /** Optional explicit 2D lane offset (mm) for simultaneous multi-object packing. */
  laneOffsetMm?: { x: number; y: number };
  axisOffset?: { pitchDeg: number; yawDeg: number };
  /** Who emits it (e.g. 'self-left', 'examiner-1', 'prop'); informational. */
  source?: string;
  adultOnly?: boolean;
}

export interface Rig3DPortViscoelastic {
  /** Rate sustained stretch builds slow lingering gape (0..1+). */
  creepRate: number;
  /** Maximum fraction of peak excess radius retained as lingering gape (0..0.85). */
  maxCreep01: number;
  /** Time constant (seconds) for slow lingering gape closure (e.g. 8..45s). */
  slowRecoverySec: number;
  /** Optional rate sustained wide stretch fatigues resting tone (0..1). */
  fatigueRate?: number;
  /** Optional recovery time constant (seconds) for fatigued resting tone. */
  fatigueRecoverySec?: number;
  /** Optional subtle closure flutter frequency (Hz) while lingering gape relaxes. */
  flutterHz?: number;
  /** Optional subtle closure flutter amplitude (mm). */
  flutterAmpMm?: number;
}

export interface Rig3DPortAsymmetricDrag {
  /** Multiplier for inward axial drag during insertion stroke (+velocity). */
  inward: number;
  /** Multiplier for outward axial eversion drag during withdrawal stroke (-velocity). */
  outward: number;
  /** Max radial toroidal rim roll/flare amplitude (mm) on outward withdrawal eversion. */
  rimRollMm: number;
  /** Minimum drag retained even at 100% wetness (0..0.5). Default 0.22. */
  wetDragFloor?: number;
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
  /** Optional viscoelastic lingering gape & fatigue parameters. */
  viscoelastic?: Rig3DPortViscoelastic;
  /** Optional directional push-in tuck vs pull-out eversion parameters. */
  asymmetricDrag?: Rig3DPortAsymmetricDrag;
  /** Optional opt-in smooth peristaltic traveling wave (amplitude 0 = off). */
  peristalsis?: {
    amplitude01: number;
    speedHz: number;
    wavelengths?: number;
    direction?: 1 | -1;
    bandS?: [number, number];
  };
}

export interface Rig3DPortRimSpec {
  restWidthMm: number;
  restHeightMm: number;
  shape: 'ellipse' | 'slit' | 'puckered' | 'lobed' | 'polygon' | 'star' | 'custom';
  pleats?: number;
  pleatDepthMm?: number;
  /** Number of lobes / polygon sides / star points for 'lobed' | 'polygon' | 'star'. */
  lobes?: number;
  /** Relative contour depth for 'lobed' | 'polygon' | 'star' (0..0.75). */
  contourDepth?: number;
  /** Angular phase offset in radians for rim contours. */
  contourPhaseRad?: number;
  /** Optional custom polar scale multiplier around theta in [0, 2pi). */
  polarScale?: (theta: number, open01: number) => number;
}

/** What the solver needs from a port. `Rig3DPortSpec` (body-ports.ts) satisfies it. */
export interface Rig3DPortSolverSpec {
  rim: Rig3DPortRimSpec;
  canal: {
    lengthMm: number;
    maxLengthMm?: number;
    restRadiusMm: (s: number) => { a: number; b: number };
    maxRadiusMm: (s: number) => number;
    /** Optional passive target in mm after rounding, before contact constraints.
     * Return the default radius for sections outside the authored profile. */
    openingRadiusMm?: (s: number, theta: number, fraction: number, limitMm: number, defaultMm: number, tone: number) => number;
    /** Optional polar cross-section modulation along normalized depth s and angle theta. */
    sectionPolarScale?: (s: number, theta: number, tension01: number) => number;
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
  /** 0..1 resting lengthening/tenting (e.g. arousal elevation) even when no contacts push past baseLen. */
  tenting01?: number;
  /** 0..1 transient contraction spike (e.g. rhythmic pulse). */
  contractionPulse01?: number;
  /** Elastic stretch ceiling mode: 'realistic' (default physiological limit) or 'extended' (high-stretch / extreme size-diff). */
  elasticStretchMode?: 'realistic' | 'extended';
  /** Optional runtime peristalsis override (amplitude 0 = off). */
  peristalsis?: {
    amplitude01?: number;
    speedHz?: number;
    wavelengths?: number;
    direction?: 1 | -1;
    bandS?: [number, number];
  };
}

export interface Rig3DPortRingState {
  /** Normalised depth 0 (rim) .. 1 (canal end). */
  s: number;
  /** Current depth of the ring (mm), after tenting. */
  depthMm: number;
  /** Axial shift (mm, + = deeper) from rim drag. */
  axialMm: number;
  /** Radial rim roll/eversion offset (mm, + = outward flare on pull, - = slight inward tuck). */
  radialRollMm: number;
  /** Current radius per angle sample (mm). */
  radius: Float32Array;
  /** Rest radius per sample at the current tone (mm). */
  rest: Float32Array;
  /** Rest radius per sample with no tone or opening applied (mm). */
  base: Float32Array;
  /** Remaining gape (mm) per sample (max of fast & slow viscoelastic gape); relaxes to 0. */
  gape: Float32Array;
  /** Immediate elastic rebound gape (mm). */
  fastGape: Float32Array;
  /** Long-lived viscoelastic lingering gape (mm) built over sustained dilation. */
  slowGape: Float32Array;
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
  /** Requested travel exceeded available space. A locked grip alone is not a capacity stop. */
  stopped?: boolean;
  stopReason?: 'entrance' | 'narrowing' | 'length' | 'shared';
  offsetYMm?: number;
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
  /** Residual lingering gape above rest at the rim (mm). */
  gapeResidualMm: number;
  /** Estimated seconds until slow lingering gape drops below 0.5 mm. */
  gapeRecoverySecRemaining: number;
  /** 0..1 accumulated muscle tone fatigue from wide/sustained stretch. */
  fatigue01: number;
  /** Outward/inward radial rim eversion flare (mm). */
  radialEversionMm: number;
  /** Approximate open cross-sectional area at the rim (mm^2). */
  openAreaMm2: number;
}

export interface Rig3DPortSolverState {
  rings: Rig3DPortRingState[];
  radial: number;
  lengthMm: number;
  rimDragMm: number;
  radialEversionMm: number;
  fatigue01: number;
  /** Simulated time (s), for vibration & flutter. */
  time: number;
  lastMaxTipMm: number;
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
const PLEAT_VALLEY_MIN_MM = 0.14;

/** Rest radius (mm) of an ellipse with half-axes a, b along direction theta. */
export function ellipseRadius(a: number, b: number, theta: number): number {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const d = Math.sqrt((b * c) ** 2 + (a * s) ** 2);
  return d > 1e-9 ? (a * b) / d : 0;
}

/** Evaluate non-circular rim/canal contour modulation factor (centered around 1.0). */
function rimContourScale(rim: Rig3DPortRimSpec, theta: number, open01: number): number {
  const phase = rim.contourPhaseRad ?? 0;
  const ang = theta - phase;
  if (rim.shape === 'lobed') {
    const n = Math.max(2, Math.min(24, Math.round(rim.lobes ?? 5)));
    const depth = clamp(rim.contourDepth ?? 0.22, 0, 0.72);
    return 1 + depth * Math.cos(n * ang);
  }
  if (rim.shape === 'polygon') {
    const sides = Math.max(3, Math.min(16, Math.round(rim.lobes ?? 4)));
    const depth = clamp(rim.contourDepth ?? 0.65, 0, 1);
    const step = (Math.PI * 2) / sides;
    const half = step * 0.5;
    const local = (((ang % step) + step) % step) - half;
    const poly = Math.cos(half) / Math.max(0.35, Math.cos(local));
    return 1 + depth * (poly - 1) * 0.65;
  }
  if (rim.shape === 'star') {
    const pts = Math.max(3, Math.min(24, Math.round(rim.lobes ?? 5)));
    const depth = clamp(rim.contourDepth ?? 0.34, 0, 0.72);
    const wave = 0.72 * Math.cos(pts * ang) + 0.28 * Math.cos(2 * pts * ang);
    return 1 + depth * wave;
  }
  if (rim.shape === 'custom' && typeof rim.polarScale === 'function') {
    try {
      const m = rim.polarScale(theta, open01);
      return Number.isFinite(m) && m > 0 ? clamp(m, 0.12, 3.0) : 1;
    } catch {
      return 1;
    }
  }
  return 1;
}

/** Rest radius of the port at normalised depth s and angle theta: the rim shape blending into the canal section. */
export function portRestRadius(spec: Rig3DPortSolverSpec, s: number, theta: number): number {
  const rimA = Math.max(0.3, spec.rim.restWidthMm / 2);
  const rimB = Math.max(0.3, spec.rim.restHeightMm / 2);
  let rim = ellipseRadius(rimA, rimB, theta);
  const isPuckered = spec.rim.shape === 'puckered' && (spec.rim.pleats ?? 0) > 0;
  if (isPuckered) {
    // Symmetric cushion modulation around the resting radius so radial pleats sculpt both valleys and plush ridges
    // instead of clamping flat against MIN_RADIUS_MM at rest.
    const depth = Math.min(spec.rim.pleatDepthMm ?? 0.45, Math.max(0.28, rim * 0.72));
    const wave = Math.cos((spec.rim.pleats ?? 0) * theta + 0.18 * Math.sin(3 * theta));
    rim = Math.max(PLEAT_VALLEY_MIN_MM, rim + depth * (0.42 * wave - 0.24));
  } else {
    const contour = rimContourScale(spec.rim, theta, 0);
    if (contour !== 1) rim = Math.max(PLEAT_VALLEY_MIN_MM, rim * contour);
  }
  const hasCustomContour =
    isPuckered || spec.rim.shape === 'lobed' || spec.rim.shape === 'polygon' || spec.rim.shape === 'star' || spec.rim.shape === 'custom';
  const floorMm = hasCustomContour ? PLEAT_VALLEY_MIN_MM : MIN_RADIUS_MM;
  const sBlend = Math.min(0.25, 8 / Math.max(8, spec.canal.lengthMm));
  const t = smoothstep(0, sBlend, s);
  if (t <= 0) return Math.max(floorMm, rim);
  let canal = rim;
  try {
    const r = spec.canal.restRadiusMm(s);
    canal = ellipseRadius(Math.max(0.3, r.a), Math.max(0.3, r.b), theta);
    if (typeof spec.canal.sectionPolarScale === 'function') {
      const sc = spec.canal.sectionPolarScale(s, theta, 0);
      if (Number.isFinite(sc) && sc > 0) canal *= clamp(sc, 0.12, 3.0);
    }
  } catch {
    canal = rim;
  }
  return Math.max(floorMm, rim + (canal - rim) * t);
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
      radialRollMm: 0,
      radius: Float32Array.from(rest),
      rest,
      base: Float32Array.from(rest),
      gape: new Float32Array(N),
      fastGape: new Float32Array(N),
      slowGape: new Float32Array(N),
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
    radialEversionMm: 0,
    fatigue01: 0,
    time: 0,
    lastMaxTipMm: 0,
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
      gapeResidualMm: 0,
      gapeRecoverySecRemaining: 0,
      fatigue01: 0,
      radialEversionMm: 0,
      openAreaMm2: Math.PI * 0.25 * w * h,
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

// The leading envelope measures the largest cross-section which has had to pass
// each point. Sample once per profile, then binary search it at each narrowing.
// Identity matters here: two edited profiles may share a saved id.
const envelopes = new WeakMap<Rig3DObjectProfile, Float64Array>();
function leadingEnvelope(profile: Rig3DObjectProfile, lane?: Rig3DPortContact['laneOffsetMm']) {
  const length = profile.lengthMm;
  if (!Number.isFinite(length) || length <= 0 || length > 1000) return new Float64Array([Infinity]);
  const reusable = !profile.dynamic && !lane;
  const known = reusable && envelopes.get(profile);
  if (known) return known;
  const peaks = new Float64Array(Math.ceil(length * 2) + 1);
  let peak = 0;
  for (let i = 0; i < peaks.length; i++) {
    const d = Math.min(length, i * 0.5);
    try {
      const section = profile.section(d);
      const center = profile.centerOffset?.(d);
      const shift = Math.hypot((center?.x ?? 0) + (lane?.x ?? 0), (center?.y ?? 0) + (lane?.y ?? 0));
      const extent = Math.max(section.a, section.b) + shift;
      if (section.a < 0 || section.b < 0 || !Number.isFinite(extent)) throw new Error('Invalid section');
      peaks[i] = peak = Math.max(peak, extent);
    } catch {
      peaks.fill(Infinity, i);
      break;
    }
  }
  if (reusable) envelopes.set(profile, peaks);
  return peaks;
}
function passableDepth(peaks: Float64Array, length: number, radius: number) {
  let lo = 0,
    hi = peaks.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (peaks[mid]! <= radius) lo = mid + 1;
    else hi = mid;
  }
  return lo === peaks.length ? length : (lo - 1) * 0.5;
}

// Use the same leading envelope for the articulated approach and the tissue solve.
export function limitProfileDepth(
  profile: Rig3DObjectProfile,
  rings: readonly Rig3DPortRingState[],
  baseLen: number,
  depth: number,
  extMul = 1,
  peaks = leadingEnvelope(profile),
) {
  let stop: 'entrance' | 'narrowing' | undefined;
  let tightest = Infinity;
  for (const ring of rings) {
    const distance = ring.s * baseLen;
    if (distance > depth) break;
    const capacity = ring.maxMm * extMul;
    if (capacity >= tightest) continue;
    tightest = capacity;
    const allowed = passableDepth(peaks, profile.lengthMm, capacity);
    const limit = distance + (allowed < 0 ? -0.001 : allowed);
    if (limit < depth) {
      depth = limit;
      stop = distance === 0 ? 'entrance' : 'narrowing';
    }
  }
  return { depth, stop };
}

export function objectInsertionLimitMm(profile: Rig3DObjectProfile, rimMaxMm: number, _cache?: Map<string, number>): number {
  return Math.max(0, passableDepth(leadingEnvelope(profile), profile.lengthMm, rimMaxMm));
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
  const extendedStretch = input.elasticStretchMode === 'extended';
  const extMul = extendedStretch ? 2.8 : 1.0;
  // Objects stop where their section at the rim would exceed the rim's max radius (flanges, oversize bulbs).
  const rimMax = rings[0]!.maxMm * extMul;
  const plans = new Map<Rig3DPortContact, { depth: number; radius: number; offsetX: number; offsetY: number; blocked: boolean }>();
  const objectContacts = contacts.filter((c) => c?.kind === 'object' && c.profile && Number.isFinite(c.depthMm));
  const multiple = objectContacts.length > 1;
  const stops = new Map<Rig3DPortContact, NonNullable<Rig3DPortContactMetric['stopReason']>>();
  let outsideEdge = 0;
  const fingerDepths = new Map<Rig3DPortContact, number>();
  let extent = 0;
  let available = rimMax;
  for (const c of contacts) {
    if (c?.kind === 'finger' && !c.radialOnly && Number.isFinite(c.depthMm) && c.depthMm >= 0) {
      const radius = Math.max(2, c.radiusMm ?? FINGER_CAPSULE_RADIUS_MM);
      let reach = Math.min(maxLen, c.depthMm);
      if (reach < c.depthMm) stops.set(c, 'length');
      for (const ring of rings) {
        const distance = ring.s * baseLen;
        if (distance > reach) break;
        if (!Number.isFinite(radius) || radius > ring.maxMm * extMul) {
          stops.set(c, distance === 0 ? 'entrance' : 'narrowing');
          reach = distance === 0 ? -1 : distance;
          break;
        }
      }
      fingerDepths.set(c, reach);
    }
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
    const maxLenEff = extendedStretch ? Math.max(maxLen, profile.lengthMm) : maxLen;
    const peaks = leadingEnvelope(profile, c.laneOffsetMm);
    if (depth >= 0 && !c.radialOnly) {
      if (depth > maxLenEff || depth > profile.lengthMm) {
        depth = Math.min(depth, maxLenEff, profile.lengthMm);
        stops.set(c, 'length');
      }
      const fit = limitProfileDepth(profile, rings, baseLen, depth, extMul, peaks);
      depth = fit.depth;
      if (fit.stop) stops.set(c, fit.stop);
    } else depth = Math.min(depth, maxLenEff);
    let radius = 0;
    let limit = available;
    if (multiple && depth >= 0) {
      for (const r of rings) if (r.s * baseLen <= depth) limit = Math.min(limit, r.maxMm * extMul);
      radius = peaks[Math.min(peaks.length - 1, Math.ceil(depth * 2))]!;
    }
    const rejected = depth < 0 && stops.get(c) === 'entrance';
    const blocked = rejected || !Number.isFinite(radius) || extent + radius > limit;
    if (blocked && !rejected) stops.set(c, 'shared');
    // Queue excess objects just below the occupied lanes. Keep a single
    // rejected tip at the surface and leave its other contact axes intact.
    let outsideY: number | undefined;
    if (blocked && multiple) {
      const radius = peaks[peaks.length - 1]!;
      if (Number.isFinite(radius)) {
        outsideY = Math.min(-rimMax, outsideEdge) - radius - 1;
        outsideEdge = outsideY - radius;
      }
    }
    if (blocked) {
      depth = -1;
      radius = 0;
    } else if (radius > 0) available = limit;
    plans.set(c, {
      depth,
      radius,
      offsetX: c.laneOffsetMm?.x ?? extent * 2 + radius,
      offsetY: outsideY ?? c.laneOffsetMm?.y ?? 0,
      blocked,
    });
    extent += radius;
  }
  const fittedPlans = [...plans.entries()].filter(([, p]) => !p.blocked && p.radius > 0);
  if (fittedPlans.length <= 2) {
    for (const [c, p] of plans) {
      if (c.laneOffsetMm) continue;
      p.offsetX = p.radius > 0 ? p.offsetX - extent : 0;
    }
  } else {
    // 2D radial sector packing when 3+ objects fit simultaneously inside the shared orifice.
    for (let idx = 0; idx < fittedPlans.length; idx++) {
      const [c, p] = fittedPlans[idx]!;
      if (c.laneOffsetMm) continue;
      const sectorAngle = (idx / fittedPlans.length) * Math.PI * 2;
      const laneR = Math.min(available * 0.45, p.radius * 0.85);
      p.offsetX = Math.cos(sectorAngle) * laneR;
      p.offsetY = Math.sin(sectorAngle) * laneR;
    }
  }

  const effDepth = (c: Rig3DPortContact) =>
    fingerDepths.get(c) ?? plans.get(c)?.depth ?? Math.min(c.depthMm, extendedStretch ? Math.max(maxLen, c.profile?.lengthMm ?? maxLen) : maxLen);
  // Tip depths, tenting and stroke velocity.
  let maxTip = -Infinity;
  let fastestV = 0;
  const metricsContacts: Rig3DPortContactMetric[] = [];
  const seen = new Set<string>();
  for (const c of contacts) {
    if (!c || !Number.isFinite(c.depthMm)) continue;
    const d = effDepth(c);
    if (!c.radialOnly && d > maxTip) maxTip = d;
    seen.add(c.id);
    const prev = state.prevDepth.get(c.id);
    const blocked = plans.get(c)?.blocked ?? (stops.get(c) === 'entrance' && d < 0);
    if (!blocked && !c.radialOnly && prev !== undefined && step > 0) {
      const v = (d - prev) / step;
      if (Math.abs(v) > Math.abs(fastestV)) fastestV = v;
    }
    if (blocked) state.prevDepth.delete(c.id);
    else state.prevDepth.set(c.id, d);
    metricsContacts.push({
      id: c.id,
      kind: c.kind,
      depthMm: d,
      angle: c.angle,
      source: c.source,
      ...(plans.has(c) ? { grip: c.grip ?? 'free', offsetMm: plans.get(c)!.offsetX, offsetYMm: plans.get(c)!.offsetY } : {}),
      blocked,
      stopped: stops.has(c) || undefined,
      stopReason: stops.get(c),
    });
  }
  for (const id of [...state.prevDepth.keys()]) if (!seen.has(id)) state.prevDepth.delete(id);
  for (const id of state.profiles.keys()) if (!seen.has(id)) state.profiles.delete(id);
  const tent = clamp(input.tenting01 ?? 0, 0, 1);
  const restLen = baseLen + tent * Math.max(0, maxLen - baseLen) * 0.65;
  const lengthCapMm = extendedStretch ? Math.max(maxLen, maxTip) : maxLen;
  const lengthMm = clamp(maxTip, restLen, lengthCapMm);
  state.lengthMm = lengthMm;

  // Rim drag, inferred slider velocity, static collar-seat hug, and asymmetric push/pull eversion.
  const rimRestScale = Math.max(1, (spec.rim.restWidthMm + spec.rim.restHeightMm) * 0.25);
  const dragDecayMm = Math.max(5, rimRestScale * 0.65);
  const rollDecayMm = Math.max(4, rimRestScale * 0.55);
  const curTip = maxTip > 0 && Number.isFinite(maxTip) ? maxTip : 0;
  const inferredV = state.lastMaxTipMm > 0 && curTip > 0 && step > 1e-4 ? clamp((curTip - state.lastMaxTipMm) / step, -250, 250) : 0;
  state.lastMaxTipMm = curTip;
  const rawStrokeV = input.strokeVelocityMmS ?? fastestV;
  const strokeV = Math.abs(rawStrokeV) > 0.5 ? rawStrokeV : inferredV;
  const asym = tissue.asymmetricDrag;
  const wetDragScale = asym ? Math.max(asym.wetDragFloor ?? 0.22, 1 - wet01 * (1 - (asym.wetDragFloor ?? 0.22))) : 1 - wet01;
  const dirScale = asym ? (strokeV >= 0 ? (asym.inward ?? 1) : (asym.outward ?? 1)) : 1;
  const dynamicDrag = maxTip > 0 ? strokeV * clamp(tissue.friction, 0, 1) * wetDragScale * dirScale * 0.045 : 0;
  const baseTone = clamp(tone, 0, 1);
  const withdrawFade = strokeV < -0.5 ? Math.max(0, 1 + strokeV / 2) : 1;
  const staticSeat =
    maxTip > 2
      ? clamp(maxTip * 0.018, 0, 0.45) * clamp(tissue.friction * 0.65 + 0.35, 0.25, 1) * (0.45 + 0.55 * baseTone) * wetDragScale * withdrawFade
      : 0;
  const dragTarget = maxTip > 0 ? clamp(dynamicDrag, -5.5, 4.5) : 0;
  state.rimDragMm += (dragTarget - state.rimDragMm) * (1 - Math.exp(-step * 12));
  const rimRollAmp = asym?.rimRollMm ?? 2.2;
  const eversionTarget =
    asym && maxTip > 0 && strokeV < -1
      ? clamp((-strokeV / 60) * rimRollAmp * clamp(tissue.friction * 0.65 + 0.35, 0, 1), 0, rimRollAmp)
      : asym && strokeV > 2 && state.rimDragMm > 0.35
        ? -clamp(state.rimDragMm * 0.28, 0, rimRollAmp * 0.45)
        : 0;
  state.radialEversionMm += (eversionTarget - state.radialEversionMm) * (1 - Math.exp(-step * 10));

  // Viscoelastic two-timescale gape, fatigue, and contraction pulse.
  const visco = tissue.viscoelastic;
  const effTone = clamp(tone * (1 - state.fatigue01 * 0.55), 0, 1);
  const springK = Math.max(((4 + 18 * elasticity) * (0.6 + effTone * 0.6 + clench01 * 0.5)) / (1 + clamp(tissue.damping, 0, 1)), 9 / recovery);
  const springA = 1 - Math.exp(-springK * step);
  const smoothA = 1 - Math.exp(-14 * step);
  const gapeDecay = Math.exp(-(step * 6) / recovery);
  const gapeGain = 0.12 + 0.35 * (1 - elasticity);
  const slowRecovery = Math.max(1, visco?.slowRecoverySec ?? 20);
  const slowDecay = visco ? Math.exp(-(step * 3) / slowRecovery) : 0;
  const contractionPulse = clamp(input.contractionPulse01 ?? 0, 0, 1);
  const effClench = clamp(clench01 + contractionPulse * 0.65, 0, 1);
  const toneShrink = 1 - 0.35 * effClench * (0.4 + 0.6 * effTone);
  // Soft objects give under tissue tone: up to 35 % at rigidity 0 with full tone and clench.
  const squeeze = Math.min(1, 0.45 * effTone + 0.55 * effClench);
  const perSpec = input.peristalsis ?? tissue.peristalsis;
  const perAmp = clamp(input.peristalsis?.amplitude01 ?? tissue.peristalsis?.amplitude01 ?? 0, 0, 0.85);
  const perHz = perSpec?.speedHz ?? tissue.peristalsis?.speedHz ?? 0.7;
  const perWaves = Math.max(0.25, perSpec?.wavelengths ?? tissue.peristalsis?.wavelengths ?? 1.5);
  const perDir = perSpec?.direction ?? tissue.peristalsis?.direction ?? 1;
  const perBand = perSpec?.bandS ?? tissue.peristalsis?.bandS ?? [0.06, 0.96];
  const rimFloor =
    spec.rim.shape === 'puckered' ||
    spec.rim.shape === 'lobed' ||
    spec.rim.shape === 'polygon' ||
    spec.rim.shape === 'star' ||
    spec.rim.shape === 'custom'
      ? PLEAT_VALLEY_MIN_MM
      : MIN_RADIUS_MM;

  let worstStretch = 0;
  const theta = state.scratch.theta;
  for (let k = 0; k < R; k++) {
    const ring = rings[k]!;
    ring.depthMm = ring.s * lengthMm;
    ring.axialMm = state.rimDragMm * Math.exp(-ring.depthMm / dragDecayMm);
    ring.radialRollMm = state.radialEversionMm * Math.exp(-ring.depthMm / rollDecayMm);
    const maxMm = ring.maxMm * extMul;
    const d = ring.depthMm;
    let pScale = 1;
    if (perAmp > 1e-4 && ring.s >= perBand[0] && ring.s <= perBand[1]) {
      const bandT = clamp((ring.s - perBand[0]) / Math.max(0.05, perBand[1] - perBand[0]), 0, 1);
      const env = Math.sin(bandT * Math.PI);
      const wave = Math.sin(ring.s * perWaves * Math.PI * 2 - perDir * state.time * perHz * Math.PI * 2);
      pScale = clamp(1 - perAmp * env * (0.45 + 0.55 * wave), 0.25, 1.45);
    }
    const useCustomRimPolar = spec.rim.shape === 'custom' && typeof spec.rim.polarScale === 'function' && k <= 2;
    const hasCanalPolar = typeof spec.canal.sectionPolarScale === 'function' && ring.s > 0.02;
    const prevStretch = clamp(state.metrics.stretch01, 0, 1);
    // Rest at the current tone and voluntary opening.
    for (let j = 0; j < N; j++) {
      let base = ring.base[j]! * pScale;
      if (useCustomRimPolar) {
        const sc0 = rimContourScale(spec.rim, theta[j]!, 0);
        const sc1 = rimContourScale(spec.rim, theta[j]!, open01);
        const blend = 1 - k / 3;
        base *= 1 + (sc1 / Math.max(0.12, sc0) - 1) * blend;
      } else if (hasCanalPolar) {
        try {
          const s0 = spec.canal.sectionPolarScale!(ring.s, theta[j]!, 0);
          const s1 = spec.canal.sectionPolarScale!(ring.s, theta[j]!, prevStretch);
          if (Number.isFinite(s0) && Number.isFinite(s1) && s0 > 0.05) {
            base *= clamp(s1 / s0, 0.2, 3.0);
          }
        } catch {
          /* ignore broken custom callback */
        }
      }
      ring.rest[j] = Math.max(k === 0 ? rimFloor : MIN_RADIUS_MM, Math.min(maxMm, base * toneShrink + open01 * openGain * Math.max(0, maxMm - base)));
    }
    // Smoothly round slit and contoured rims under voluntary dilation so poles/cusps soften organically as the opening stretches.
    if (
      (spec.rim.shape === 'slit' || spec.rim.shape === 'lobed' || spec.rim.shape === 'polygon' || spec.rim.shape === 'star') &&
      open01 > 0.02 &&
      k <= 2
    ) {
      let meanR = 0;
      for (let j = 0; j < N; j++) meanR += ring.rest[j]!;
      meanR /= Math.max(1, N);
      const maxRound = spec.rim.shape === 'slit' ? 0.78 : 0.62;
      const roundBlend = open01 * (1 - k / 3) * maxRound;
      for (let j = 0; j < N; j++) {
        ring.rest[j] = ring.rest[j]! * (1 - roundBlend) + meanR * roundBlend;
      }
    }

    const openingRadius = spec.canal.openingRadiusMm;
    if (openingRadius && open01 * openGain > 0) {
      for (let j = 0; j < N; j++) {
        try {
          const r = openingRadius(ring.s, theta[j]!, open01 * openGain, maxMm, ring.rest[j]!, toneShrink);
          if (Number.isFinite(r)) ring.rest[j] = clamp(r, k === 0 ? rimFloor : MIN_RADIUS_MM, maxMm);
        } catch {
          // Keep the default for this ray if an extension cannot supply a target.
        }
      }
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
        const softScale = rigidity < 1 ? 1 - (1 - rigidity) * 0.35 * squeeze : 1;
        if (rigidity < 1) sec = { a: sec.a * softScale, b: sec.b * softScale };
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
        const plan = plans.get(c);
        let ox = (plan?.offsetX ?? 0) + (off?.x ?? 0) + Math.tan(((c.axisOffset?.yawDeg ?? 0) * Math.PI) / 180) * d * 0.25 * tilt;
        let oy = (plan?.offsetY ?? 0) + (off?.y ?? 0) + Math.tan(((c.axisOffset?.pitchDeg ?? 0) * Math.PI) / 180) * d * 0.25 * tilt;
        const lim = Math.max(0, maxMm - Math.max(sec.a, sec.b));
        ox = clamp(ox, -lim, lim);
        oy = clamp(oy, -lim, lim);
        const hasPolar = typeof c.profile.polarRadiusAt === 'function';
        for (let j = 0; j < N; j++) {
          const theta = (j / N) * Math.PI * 2;
          let t = sectionRayRadius(sec, theta, ox, oy, roll);
          if (hasPolar) {
            try {
              const pRad = c.profile.polarRadiusAt!(sMm, theta - roll) * softScale;
              if (Number.isFinite(pRad) && pRad > 0) {
                const shift = rayCircle(cos[j]!, sin[j]!, ox, oy, pRad);
                t = Math.max(t * 0.25, shift);
              }
            } catch {
              /* fallback to section ellipse */
            }
          }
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
        const excess = Math.max(0, r - ring.rest[j]!);
        ring.fastGape[j] = Math.max(ring.fastGape[j]! * gapeDecay, excess * gapeGain);
        if (visco) {
          const cap = excess * clamp(visco.maxCreep01 ?? 0.45, 0, 0.85);
          const strainRatio = excess / Math.max(1, maxMm - ring.rest[j]!);
          const creepAdd = excess * (visco.creepRate ?? 0.35) * (0.35 + 0.65 * strainRatio) * (1 - effTone * 0.45) * step;
          ring.slowGape[j] = Math.min(
            Math.max(ring.slowGape[j]! * slowDecay, cap),
            Math.max(ring.slowGape[j]!, ring.slowGape[j]! * slowDecay + creepAdd),
          );
        }
        ring.gape[j] = Math.max(ring.fastGape[j]!, ring.slowGape[j]!);
      }
    }
    ring.contact = touched;
  }

  // Elastic necking shoulder behind large distal bulges (knots/flares > 2.5 mm excess) without blurring fine beads.
  for (let k = R - 2; k >= 0; k--) {
    const ring = rings[k]!;
    const distal = rings[k + 1]!;
    if (!ring.contact || !distal.contact) continue;
    const maxMm = ring.maxMm * extMul;
    for (let j = 0; j < N; j++) {
      const rLocal = ring.radius[j]!;
      const rDistal = distal.radius[j]!;
      if (rDistal > rLocal + 3.0) {
        const shoulder = Math.min(maxMm, rLocal + (rDistal - rLocal) * 0.14);
        ring.radius[j] = Math.max(rLocal, shoulder);
      }
    }
  }

  // Free rings: spring toward rest + gape, smoothed axially against both neighbours (held rings included).
  const flutterWave =
    visco && (visco.flutterAmpMm ?? 0) > 0 && (visco.flutterHz ?? 0) > 0
      ? 0.5 + 0.5 * Math.sin(state.time * (visco.flutterHz ?? 1.8) * Math.PI * 2)
      : 0;
  for (let k = 0; k < R; k++) {
    const ring = rings[k]!;
    if (ring.contact) continue;
    const prev = rings[k - 1];
    const next = rings[k + 1];
    const maxMm = ring.maxMm * extMul;
    for (let j = 0; j < N; j++) {
      ring.fastGape[j] = ring.fastGape[j]! * gapeDecay;
      if (visco) ring.slowGape[j] = ring.slowGape[j]! * slowDecay;
      ring.gape[j] = Math.max(ring.fastGape[j]!, ring.slowGape[j]!);
      const flutter = visco && ring.slowGape[j]! > 0.4 ? -flutterWave * (visco.flutterAmpMm ?? 0) * Math.min(1, ring.slowGape[j]! / 4) : 0;
      const target = Math.min(maxMm, Math.max(MIN_RADIUS_MM, ring.rest[j]! + ring.gape[j]! + flutter));
      let r = ring.radius[j]!;
      r += (target - r) * springA;
      if (prev || next) {
        const n = (prev ? prev.radius[j]! : r) + (next ? next.radius[j]! : r);
        tmp[j] = r + (n * 0.5 - r) * smoothA * 0.35;
      } else tmp[j] = r;
    }
    for (let j = 0; j < N; j++) ring.radius[j] = clamp(tmp[j]!, MIN_RADIUS_MM, maxMm);
  }

  // Stretch, fatigue, and tension.
  for (let k = 0; k < R; k++) {
    const ring = rings[k]!;
    const maxMm = ring.maxMm * extMul;
    for (let j = 0; j < N; j++) {
      const span = Math.max(0.5, maxMm - ring.rest[j]!);
      const e = clamp((ring.radius[j]! - ring.rest[j]!) / span, 0, 1);
      ring.stretch[j] = e;
      if (e > worstStretch) worstStretch = e;
    }
  }
  if (visco && (visco.fatigueRate ?? 0) > 0) {
    if (worstStretch > 0.35 && contacts.length > 0) {
      state.fatigue01 = clamp(state.fatigue01 + visco.fatigueRate! * (worstStretch - 0.35) * step, 0, 1);
    } else {
      const fRec = Math.max(2, visco.fatigueRecoverySec ?? 18);
      state.fatigue01 *= Math.exp(-step / fRec);
    }
  }

  const r0 = rings[0]!;
  const w = r0.radius[0]! + r0.radius[N >> 1]!;
  const h = r0.radius[N >> 2]! + r0.radius[(3 * N) >> 2]!;
  let rimGapeSum = 0;
  let maxSlowGape = 0;
  for (let j = 0; j < N; j++) {
    rimGapeSum += r0.gape[j]!;
    if (r0.slowGape[j]! > maxSlowGape) maxSlowGape = r0.slowGape[j]!;
  }
  const gapeResidualMm = rimGapeSum / N;
  const gapeRecoverySecRemaining = visco && maxSlowGape > 0.25 ? (slowRecovery / 3) * Math.log(maxSlowGape / 0.25) : 0;
  const m = state.metrics;
  m.apertureMm = { w, h };
  m.diameterMm = Math.sqrt(w * h);
  m.depthMm = maxTip > 0 ? Math.min(maxTip, lengthMm) : 0;
  m.lengthMm = lengthMm;
  m.stretch01 = worstStretch;
  m.tensionPct = 100 * Math.max(tensionCurve(worstStretch), 0.5 * Math.max(effTone, effClench));
  m.rimDragMm = maxTip > 0 ? clamp(state.rimDragMm + staticSeat, -5.5, 4.5) : state.rimDragMm;
  m.contacts = metricsContacts;
  m.endContact = maxTip >= baseLen - 0.25;
  m.endForce01 = maxTip > baseLen ? clamp((maxTip - baseLen) / Math.max(1, maxLen - baseLen), 0, 1) : m.endContact ? 0.05 : 0;
  m.gapeResidualMm = gapeResidualMm;
  m.gapeRecoverySecRemaining = gapeRecoverySecRemaining;
  m.fatigue01 = state.fatigue01;
  m.radialEversionMm = state.radialEversionMm;
  m.openAreaMm2 = Math.PI * 0.25 * w * h;
  return rings;
}
