import { MathUtils } from 'three';
import type { DecodedHumanAsset } from './universal-human-data';

const landmarks = new WeakMap<DecodedHumanAsset, { left: number; right: number }>();
/** XYZ offsets in the welded body position array. */
export const compressedChestSites = (asset: DecodedHumanAsset) => landmarks.get(asset);

/** Extrapolating the cup field through its neutral shape can contract several
 * rows into one, especially where the torso frame moves those rows too.
 * Relax just the displacement gradient at the compressed end. Use the
 * original welded coordinates, before height, proportion or style changes.
 * This runs once when the universal human asset is decoded. */
export function buildChestCompression(asset: DecodedHumanAsset) {
  const { allTris, targets, bodyPos: p } = asset;
  const { idx, d } = targets.breast_cup ?? {};
  if (!idx || !d) return;
  const q = asset.meta.posQuant;

  // Area weighting prevents the tiny centre faces from drowning out
  // coarse triangles on the rim. Radii are metres in the reference asset.
  const sigma = 0.022,
    lim = 0.074,
    r0 = 0.028;
  const lookup = new Int32Array(p.length / 3).fill(-1);
  for (let i = 0; i < idx.length; i++) lookup[idx[i]!] = i;
  const weights = new Float32Array(p.length / 3);
  for (let i = 0; i < allTris.length; i += 3) {
    const a = allTris[i]!,
      b = allTris[i + 1]!,
      c = allTris[i + 2]!;
    if (lookup[a]! < 0 && lookup[b]! < 0 && lookup[c]! < 0) continue;
    const ux = p[3 * b]! - p[3 * a]!,
      uy = p[3 * b + 1]! - p[3 * a + 1]!,
      uz = p[3 * b + 2]! - p[3 * a + 2]!;
    const vx = p[3 * c]! - p[3 * a]!,
      vy = p[3 * c + 1]! - p[3 * a + 1]!,
      vz = p[3 * c + 2]! - p[3 * a + 2]!;
    const w = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    weights[a]! += w;
    weights[b]! += w;
    weights[c]! += w;
  }
  const patch = new Map<number, number>(),
    pool: number[] = [];
  for (let v = 0; v < p.length / 3; v++) {
    const r = Math.hypot(Math.abs(p[3 * v]! / q) - 0.09, p[3 * v + 1]! / q - 1.211, p[3 * v + 2]! / q - 0.149);
    if (r < lim + 3 * sigma && weights[v]! > 0) pool.push(v);
    if (r >= lim || lookup[v]! < 0) continue;
    const t = Math.min(1, (lim - r) / (lim - r0));
    patch.set(v, t * t * (3 - 2 * t));
  }
  const current = Float32Array.from(d);
  const sites = { left: -1, right: -1 };
  let left = Infinity,
    right = Infinity;
  const s = 1 / (q * q * sigma * sigma);
  for (const [v, t] of patch) {
    const k = lookup[v]! * 3;
    let x = 0,
      y = 0,
      z = 0,
      total = 0;
    for (const u of pool) {
      const r2 = s * ((p[3 * v]! - p[3 * u]!) ** 2 + (p[3 * v + 1]! - p[3 * u + 1]!) ** 2 + (p[3 * v + 2]! - p[3 * u + 2]!) ** 2);
      if (r2 > 9) continue;
      const w = weights[u]! * Math.exp(-0.5 * r2);
      const i = lookup[u]! * 3;
      total += w;
      if (i < 0) continue;
      x += w * d[i]!;
      y += w * d[i + 1]!;
      z += w * d[i + 2]!;
    }
    if (!total) continue;
    current[k] = d[k]! * (1 - t) + (t * x) / total;
    current[k + 1] = d[k + 1]! * (1 - t) + (t * y) / total;
    // Preserve shallow relief over the support site instead of pressing
    // the central rows below the surrounding surface. Max lift 7.2 mm
    // at the -0.9 endpoint. Use the same vertices for attachment anchors.
    const spread = Math.hypot(Math.abs(p[3 * v]! / q) - 0.088, p[3 * v + 1]! / q - 1.209, p[3 * v + 2]! / q - 0.15);
    if (p[3 * v]! > 0 && spread < left) {
      left = spread;
      sites.left = 3 * v;
    }
    if (p[3 * v]! < 0 && spread < right) {
      right = spread;
      sites.right = 3 * v;
    }
    // Split the lift into a broad support and a small local feature.
    // One broad falloff erased the detail that a surface region can
    // choose to relax. Both terms vanish with the compressed field.
    const relief = 0.004 * q * (Math.exp(-0.5 * (spread / 0.019) ** 2) + Math.exp(-0.5 * (spread / 0.006) ** 2));
    current[k + 2] = d[k + 2]! * (1 - t) + t * (z / total - relief);
  }
  if (left < 0.005 && right < 0.005) landmarks.set(asset, sites);
  // Store only the residual. The authored field is unchanged and still
  // determines the entire positive half of the slider.
  const ids: number[] = [],
    delta: number[] = [];
  for (const v of patch.keys()) {
    const j = lookup[v]! * 3;
    const x = Math.round(d[j]! - current[j]!),
      y = Math.round(d[j + 1]! - current[j + 1]!),
      z = Math.round(d[j + 2]! - current[j + 2]!);
    if (!x && !y && !z) continue;
    ids.push(v);
    delta.push(x, y, z);
  }
  targets.chest_compression = { idx: Uint16Array.from(ids), d: Int16Array.from(delta), eyeScale: 0 };
}

type Patch = [vertex: number, weight: number][];
const chestSpots = new WeakMap<DecodedHumanAsset, { inside: Patch; around: number[]; size: number }[]>();

/** How far apart the middle points of a patch lie. */
function spread(pos: ArrayLike<number>, patch: Patch) {
  const ids = patch.filter(([, w]) => w > 0.5).map(([i]) => i);
  const [x, y, z] = [0, 1, 2].map((k) => ids.reduce((sum, i) => sum + pos[i + k]!, 0) / ids.length) as [number, number, number];
  return Math.sqrt(ids.reduce((sum, i) => sum + (pos[i]! - x) ** 2 + (pos[i + 1]! - y) ** 2 + (pos[i + 2]! - z) ** 2, 0) / ids.length);
}

/** Fabric hangs over the chest from its widest curve. Fitted cloth is kept outside the skin everywhere, so a top would
 * otherwise show every small detail under it. Takes the points cloth rests on and the way it faces there, and lifts them
 * onto the curve of what surrounds that detail. It never lowers one, so the cloth stays clear of the skin. */
export function hangOverChest(asset: DecodedHumanAsset, pos: Float32Array, normals: Float32Array) {
  let sites = chestSpots.get(asset);
  if (!sites) {
    const { bodyPos: p, meta } = asset;
    const inner = 0.012,
      outer = 0.028,
      far = 0.046;
    sites = [-1, 1].map((side) => {
      const site = { inside: [] as Patch, around: [] as number[] };
      for (let i = 0; i < p.length; i += 3) {
        const r = Math.hypot(p[i]! / meta.posQuant - side * 0.1015, p[i + 1]! / meta.posQuant - 1.21, p[i + 2]! / meta.posQuant - 0.148);
        const t = Math.max(0, Math.min(1, (outer - r) / (outer - inner)));
        if (t) site.inside.push([i, t * t * (3 - 2 * t)]);
        if (r > outer * 0.8 && r < far) site.around.push(i);
      }
      return { ...site, size: spread(p, site.inside) / meta.posQuant };
    });
    chestSpots.set(asset, sites);
  }
  for (const { inside, around, size } of sites) {
    if (around.length < 12) continue;
    // Depth over the plane across the surroundings, as a quadratic: d = a + bu + cv + du² + euv + fv².
    const c = [0, 0, 0];
    for (const i of around) for (let k = 0; k < 3; k++) c[k]! += pos[i + k]! / around.length;
    const n = [0, 0, 0];
    for (const [i, w] of inside) for (let k = 0; k < 3; k++) n[k]! += w * (pos[i + k]! - c[k]!);
    const len = Math.hypot(n[0]!, n[1]!, n[2]!);
    if (!(len > 0)) continue;
    for (let k = 0; k < 3; k++) n[k]! /= len;
    // Any two directions across it will do; +y is never along it.
    const flat = Math.hypot(n[0]!, n[2]!) || 1;
    const u = [n[2]! / flat, 0, -n[0]! / flat];
    const v = [n[1]! * u[2]!, n[2]! * u[0]! - n[0]! * u[2]!, -n[1]! * u[0]!];
    const local = (i: number) => {
      const d = [pos[i]! - c[0]!, pos[i + 1]! - c[1]!, pos[i + 2]! - c[2]!];
      const along = (a: number[]) => d[0]! * a[0]! + d[1]! * a[1]! + d[2]! * a[2]!;
      return [along(u) * 20, along(v) * 20, along(n)] as const;
    };
    const terms = (a: number, b: number) => [1, a, b, a * a, a * b, b * b];
    const m = Array.from({ length: 6 }, () => new Float64Array(7));
    for (const i of around) {
      const [a, b, d] = local(i);
      const t = terms(a, b);
      for (let r = 0; r < 6; r++) {
        for (let k = 0; k < 6; k++) m[r]![k]! += t[r]! * t[k]!;
        m[r]![6]! += t[r]! * d;
      }
    }
    for (let r = 0; r < 6; r++) {
      let best = r;
      for (let k = r + 1; k < 6; k++) if (Math.abs(m[k]![r]!) > Math.abs(m[best]![r]!)) best = k;
      [m[r], m[best]] = [m[best]!, m[r]!];
      const pivot = m[r]![r]!;
      if (Math.abs(pivot) < 1e-9) return;
      for (let k = r; k < 7; k++) m[r]![k]! /= pivot;
      for (let q = 0; q < 6; q++) {
        if (q === r) continue;
        const f = m[q]![r]!;
        for (let k = r; k < 7; k++) m[q]![k]! -= f * m[r]![k]!;
      }
    }
    const curve = (a: number, b: number) => terms(a, b).reduce((sum, t, k) => sum + t * m[k]![6]!, 0);
    let lift = 0;
    for (const [i] of inside) {
      const [a, b, d] = local(i);
      lift = Math.max(lift, d - curve(a, b));
    }
    // A flattened chest draws these points together and leaves no such curve to follow, nor anything to cover.
    const miss = Math.sqrt(around.reduce((sum, i) => sum + (([a, b, d]) => (d - curve(a, b)) ** 2)(local(i)), 0) / around.length);
    const squeeze = spread(pos, inside) / size;
    const trust = 1 - MathUtils.smoothstep(miss / squeeze ** 2, 0.0022, 0.0034);
    if (!trust) continue;
    for (const [i, share] of inside) {
      const w = share * trust;
      const [a, b, d] = local(i);
      const want = curve(a, b) + lift;
      for (let k = 0; k < 3; k++) pos[i + k]! += (want - d) * w * n[k]!;
      // Which way that curve faces here.
      const q = (k: number) => m[k]![6]!;
      const du = 20 * (q(1) + 2 * q(3) * a + q(4) * b);
      const dv = 20 * (q(2) + q(4) * a + 2 * q(5) * b);
      const slope = Math.hypot(1, du, dv);
      const face = [0, 1, 2].map((k) => normals[i + k]! * (1 - w) + ((n[k]! - du * u[k]! - dv * v[k]!) / slope) * w);
      const unit = Math.hypot(face[0]!, face[1]!, face[2]!) || 1;
      for (let k = 0; k < 3; k++) normals[i + k] = face[k]! / unit;
    }
  }
}
