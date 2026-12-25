import * as THREE from 'three';

export function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

/** `restSmile` lifts the corners of a face with nothing on its mind. Real lips hang a little there, and look sad without it. */
export function resolveExpressionWeights(
  expr: string,
  blinkL: number,
  blinkR: number,
  baselineFatigue = 0,
  restSmile = 0.08,
): Record<string, number> {
  const w: Record<string, number> = {
    expr_blink_l: clamp(blinkL + baselineFatigue, 0, 1),
    expr_blink_r: clamp(blinkR + baselineFatigue, 0, 1),
    expr_wide_eyes: 0,
    expr_eye_squint: 0,
    expr_smile: 0,
    expr_mouth_open: 0,
    expr_mouth_wide: 0,
    expr_mouth_stretch: 0,
    expr_frown: 0,
    expr_pout: 0,
    expr_brows_up: 0,
    expr_brows_furrow: 0,
    expr_nostril_flare: 0,
    expr_neck_strain: 0,
  };
  switch (expr) {
    case 'happy':
    case 'excited':
      w.expr_smile = 0.68;
      w.expr_eye_squint = expr === 'excited' ? 0.42 : 0.3;
      w.expr_mouth_open = expr === 'excited' ? 0.34 : 0.18;
      w.expr_mouth_stretch = expr === 'excited' ? 0.24 : 0.1;
      w.expr_brows_up = 0.26;
      break;
    case 'warm':
      w.expr_smile = 0.22;
      w.expr_eye_squint = 0.18;
      w.expr_mouth_open = 0.0;
      w.expr_brows_up = 0.1;
      break;
    case 'smirk':
      w.expr_smile = 0.44;
      w.expr_mouth_open = 0.0;
      w.expr_brows_up = 0.12;
      break;
    case 'surprised':
      w.expr_wide_eyes = 0.72;
      w.expr_brows_up = 0.78;
      w.expr_mouth_open = 0.48;
      w.expr_mouth_wide = 0.46;
      w.expr_nostril_flare = 0.32;
      break;
    case 'angry':
    case 'strained':
      w.expr_brows_furrow = expr === 'angry' ? 0.8 : 0.5;
      w.expr_frown = expr === 'angry' ? 0.38 : 0.24;
      w.expr_eye_squint = 0.25;
      w.expr_nostril_flare = 0.25;
      break;
    case 'sad':
    case 'tired':
      w.expr_frown = 0.52;
      w.expr_brows_up = 0.18;
      w.expr_blink_l = Math.max(w.expr_blink_l!, expr === 'tired' ? 0.34 : 0.14);
      w.expr_blink_r = Math.max(w.expr_blink_r!, expr === 'tired' ? 0.34 : 0.14);
      break;
    case 'wink':
      w.expr_blink_r = Math.max(w.expr_blink_r!, 0.92);
      w.expr_smile = 0.52;
      w.expr_eye_squint = 0.22;
      break;
    case 'blush':
    case 'shy':
      w.expr_smile = 0.32;
      w.expr_mouth_open = 0.0;
      break;
    case 'pout':
      w.expr_pout = 0.72;
      break;
    case 'focused':
      w.expr_brows_furrow = 0.26;
      w.expr_eye_squint = 0.14;
      break;
    case 'flushed':
      w.expr_smile = 0.18;
      w.expr_eye_squint = 0.28;
      w.expr_mouth_open = 0.22;
      w.expr_brows_up = 0.22;
      w.expr_nostril_flare = 0.16;
      break;
    case 'breathless':
      w.expr_eye_squint = 0.36;
      w.expr_mouth_open = 0.56;
      w.expr_mouth_stretch = 0.24;
      w.expr_brows_up = 0.32;
      w.expr_nostril_flare = 0.34;
      w.expr_neck_strain = 0.35;
      break;
    case 'bliss':
      w.expr_smile = 0.42;
      w.expr_eye_squint = 0.58;
      w.expr_blink_l = Math.max(w.expr_blink_l!, 0.42);
      w.expr_blink_r = Math.max(w.expr_blink_r!, 0.42);
      w.expr_mouth_open = 0.38;
      w.expr_brows_up = 0.28;
      w.expr_neck_strain = 0.25;
      break;
    case 'gaze-up':
      w.expr_wide_eyes = 0.38;
      w.expr_brows_up = 0.44;
      w.expr_mouth_open = 0.16;
      w.expr_smile = 0.16;
      break;
    case 'lip-bite':
      w.expr_pout = 0.48;
      w.expr_eye_squint = 0.32;
      w.expr_brows_furrow = 0.22;
      w.expr_nostril_flare = 0.18;
      break;
    case 'relaxed-glow':
      w.expr_smile = 0.46;
      w.expr_eye_squint = 0.36;
      w.expr_blink_l = Math.max(w.expr_blink_l!, 0.22);
      w.expr_blink_r = Math.max(w.expr_blink_r!, 0.22);
      w.expr_mouth_open = 0.08;
      break;
    default:
      w.expr_smile = restSmile;
      w.expr_mouth_open = 0.0;
      break;
  }
  return w;
}

/** Build a smooth high-resolution eyeball sphere with centered front-polar iris UVs. */
export function buildSmoothEyeballGeometry(radius: number): THREE.BufferGeometry {
  const r = Math.max(0.011, radius * 1.02);
  const geo = new THREE.SphereGeometry(r, 28, 22);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv.setXY(i, 0.5 + x / (2 * r), 0.5 + y / (2 * r));
  }
  uv.needsUpdate = true;
  return geo;
}

/** Body morph target the chest-size slider drives, and the torso attribute that carries it for live previews. */
export const torsoAxes = [
  ['chest_compression', 0],
  ['chest_compression', 1],
  ['chest_compression', 2],
  ['pectoral', 2],
  ['rib_width', 0],
  ['rib_depth', 2],
  ['abdominal', 2],
  ['belly_softness', 2],
] as const;
export const CHEST_SIZE_MORPH = 'breast_cup';
export const chestFields = [CHEST_SIZE_MORPH, 'chest_compression'];
export const torsoFields = [...new Set([CHEST_SIZE_MORPH, ...torsoAxes.map(([name]) => name)])];
export const CHEST_SIZE_PREVIEW_ATTR = 'previewChestSize';
/** Palette fields previewPalette() can show live: changing only these (and live customAnatomy) skips the rebuild. */
export const PREVIEW_PALETTE_KEYS = new Set([
  'chestScale',
  'chestContourPct',
  'pectoralPct',
  'ribWidthPct',
  'ribDepthPct',
  'abdominalPct',
  'bellySoftnessPct',
  'customAnatomy',
  'customBodyLayers',
  'bodyHair',
]);
export const CHEST_SIZE_PREVIEW_DEFORMER = 'core.chestSizePreview';

/** customAnatomy keys Base itself builds from; a change to one always rebuilds the rig (T-2554). */
export const BASE_BUILT_CUSTOM_KEYS: ReadonlySet<string> = new Set(['gluteFullness']);
/** Distance LOD (T-2531): appendages and refined regions step down a level beyond 2.5 m and come back under 2 m. */
export const LOD_FAR_ENTER_M = 2.5;
export const LOD_FAR_LEAVE_M = 2.0;
/** Soft detail changes (focus boost, distance LOD) rebuild the torso at most this often. */
export const MIN_DETAIL_REBUILD_MS = 400;

/**
 * How far candidate `i` stands above the least-squares plane z = a + b·dx + c·dy through the candidates `rMin`–`rMax`
 * away from it, or null when that ring has too few points or does not surround it (all four quadrants).
 */
export function ringProminence(cand: ArrayLike<number>, i: number, rMin: number, rMax: number): number | null {
  const n = cand.length / 3;
  const x = cand[i * 3]!;
  const y = cand[i * 3 + 1]!;
  const z = cand[i * 3 + 2]!;
  let s0 = 0,
    sx = 0,
    sy = 0,
    sxx = 0,
    sxy = 0,
    syy = 0,
    sz = 0,
    sxz = 0,
    syz = 0;
  let quadrants = 0;
  for (let j = 0; j < n; j++) {
    const dx = cand[j * 3]! - x;
    const dy = cand[j * 3 + 1]! - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < rMin * rMin || d2 > rMax * rMax) continue;
    const dz = cand[j * 3 + 2]! - z;
    s0++;
    sx += dx;
    sy += dy;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
    sz += dz;
    sxz += dx * dz;
    syz += dy * dz;
    quadrants |= 1 << ((dx >= 0 ? 1 : 0) + (dy >= 0 ? 2 : 0));
  }
  if (s0 < 8 || quadrants !== 15) return null;
  const m = new THREE.Matrix3().set(s0, sx, sy, sx, sxx, sxy, sy, sxy, syy);
  if (Math.abs(m.determinant()) < 1e-18) return null;
  // The plane's height at the point, relative to it.
  return -new THREE.Vector3(sz, sxz, syz).applyMatrix3(m.invert()).x;
}

/**
 * Height of candidate `i` above a quadratic fitted through its rMin–rMax ring (x, y, z triples; z is height). Unlike
 * the plane of `ringProminence`, the quadratic takes up the curvature of the mound the point sits on, so a small modelled
 * knob on a rounded mound still stands out, and the summit of a smooth dome scores about zero. A breast folds back
 * over the skin under it in x/y, so ring points far in front of or behind the point (more than 0.6 × rMax + 4 mm in z)
 * are left out: that is other skin, not the ring.
 */
export function ringBump(cand: ArrayLike<number>, i: number, rMin: number, rMax: number): number | null {
  const n = cand.length / 3;
  const x = cand[i * 3]!;
  const y = cand[i * 3 + 1]!;
  const z = cand[i * 3 + 2]!;
  const A = new Float64Array(36);
  const b = new Float64Array(6);
  const q = new Float64Array(6);
  let count = 0;
  let quadrants = 0;
  for (let j = 0; j < n; j++) {
    const dx = cand[j * 3]! - x;
    const dy = cand[j * 3 + 1]! - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < rMin * rMin || d2 > rMax * rMax) continue;
    if (Math.abs(cand[j * 3 + 2]! - z) > 0.6 * rMax + 0.004) continue;
    // Scaled to the ring so the normal equations stay well conditioned.
    const u = dx / rMax;
    const v = dy / rMax;
    q[0] = 1;
    q[1] = u;
    q[2] = v;
    q[3] = u * u;
    q[4] = u * v;
    q[5] = v * v;
    const dz = cand[j * 3 + 2]! - z;
    for (let r = 0; r < 6; r++) {
      b[r] += q[r]! * dz;
      for (let c = 0; c < 6; c++) A[r * 6 + c] += q[r]! * q[c]!;
    }
    count++;
    quadrants |= 1 << ((dx >= 0 ? 1 : 0) + (dy >= 0 ? 2 : 0));
  }
  if (count < 12 || quadrants !== 15) return null;
  // Gaussian elimination with partial pivoting.
  for (let c = 0; c < 6; c++) {
    let piv = c;
    for (let r = c + 1; r < 6; r++) if (Math.abs(A[r * 6 + c]!) > Math.abs(A[piv * 6 + c]!)) piv = r;
    if (Math.abs(A[piv * 6 + c]!) < 1e-12) return null;
    if (piv !== c) {
      for (let k = 0; k < 6; k++) [A[c * 6 + k], A[piv * 6 + k]] = [A[piv * 6 + k]!, A[c * 6 + k]!];
      [b[c], b[piv]] = [b[piv]!, b[c]!];
    }
    for (let r = c + 1; r < 6; r++) {
      const f = A[r * 6 + c]! / A[c * 6 + c]!;
      if (!f) continue;
      for (let k = c; k < 6; k++) A[r * 6 + k] -= f * A[c * 6 + k]!;
      b[r] -= f * b[c]!;
    }
  }
  const sol = new Float64Array(6);
  for (let r = 5; r >= 0; r--) {
    let acc = b[r]!;
    for (let k = r + 1; k < 6; k++) acc -= A[r * 6 + k]! * sol[k]!;
    sol[r] = acc / A[r * 6 + r]!;
  }
  // The fitted surface's height at the point, relative to it.
  return -sol[0]!;
}

/**
 * Move `out` to the summit of the chest mound among candidate points (x, y, z triples, bind space): the point that
 * stands furthest in front of the skin 8–20 mm around it, preferring points near the front. Keeps `out` (the most
 * forward point) when nothing stands out by 0.5 mm.
 */
export function chestApex(cand: ArrayLike<number>, bestZ: number, out: THREE.Vector3): void {
  const n = cand.length / 3;
  if (n < 8 || !Number.isFinite(bestZ)) return;
  let bestScore = -Infinity;
  let at = -1;
  for (let i = 0; i < n; i++) {
    const z = cand[i * 3 + 2]!;
    if (z < bestZ - 0.03) continue;
    // Least-squares plane through the 8–20 mm ring; prominence is how far the point stands above it,
    // so a sloping plateau scores zero.
    const prominence = ringProminence(cand, i, 0.008, 0.02);
    if (prominence === null) continue;
    if (prominence < 0.0005) continue;
    // Depth costs 0.3 mm of prominence per mm behind the most forward point: on a small flat chest a ridge at the
    // side (the armpit fold, 25–30 mm back) otherwise outscores the mound itself.
    const score = prominence - (bestZ - z) * 0.3;
    if (score > bestScore) {
      bestScore = score;
      at = i;
    }
  }
  if (at < 0) return;
  // Then climb to the nearest local peak (steps to vertices within 12 mm, at most 35 mm): the plane-fit summit can sit on the slope of a
  // large mound, while the body's own small mound (where it was modelled to carry detail) is the peak above it. Height
  // is taken along a chest normal tilted slightly outward, so a flat chest does not slide medially toward the sternum.
  const side = Math.sign(cand[at * 3]!) || 1;
  const tilt = 0.2 / Math.hypot(0.2, 1);
  const up = 1 / Math.hypot(0.2, 1);
  const height = (i: number) => cand[i * 3]! * side * tilt + cand[i * 3 + 2]! * up;
  const sx = cand[at * 3]!;
  const sy = cand[at * 3 + 1]!;
  for (let step = 0; step < 40; step++) {
    let next = at;
    for (let i = 0; i < n; i++) {
      const dx = cand[i * 3]! - cand[at * 3]!;
      const dy = cand[i * 3 + 1]! - cand[at * 3 + 1]!;
      if (dx * dx + dy * dy > 0.012 * 0.012) continue;
      if (Math.hypot(cand[i * 3]! - sx, cand[i * 3 + 1]! - sy) > 0.035) continue;
      if (height(i) > height(next) + 1e-7) next = i;
    }
    if (next === at) break;
    at = next;
  }
  // Last, the body's own modelled detail: a small knob within 26 mm of the summit. A flat chest's broad summit can sit
  // 10 mm medial of it, and on a rounded mound the climb ends 12–15 mm from it, leaving the knob and its fold beside
  // whatever an add-on centres on the anchor (and set the two sides 3–4 cm too far apart). Measured against a quadratic through the 5–13 mm ring (`ringBump`), the
  // knob stands 1 mm or more proud however curved the mound under it is (T-2546).
  let lumpAt = -1;
  let lumpProm = 0.001;
  const ax = cand[at * 3]!;
  const ay = cand[at * 3 + 1]!;
  for (let i = 0; i < n; i++) {
    if (Math.hypot(cand[i * 3]! - ax, cand[i * 3 + 1]! - ay) > 0.026) continue;
    const prom = ringBump(cand, i, 0.005, 0.013);
    if (prom !== null && prom > lumpProm) {
      lumpProm = prom;
      lumpAt = i;
    }
  }
  if (lumpAt >= 0) at = lumpAt;
  out.set(cand[at * 3]!, cand[at * 3 + 1]!, cand[at * 3 + 2]!);
}
