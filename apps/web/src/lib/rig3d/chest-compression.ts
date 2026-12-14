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
