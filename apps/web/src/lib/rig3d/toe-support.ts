import { MathUtils } from 'three';
import type { DecodedHumanAsset } from './universal-human-data';

const { smoothstep, lerp } = MathUtils;

// Both the skin and a fitted sole flex over the ball of the foot.
// Distances are in the ankle frame, before the foot rotates.
export function toeBend(forward: number, reach: number) {
  return smoothstep(forward, 0.72 * reach, 1.2 * reach);
}

// The source is quantized in 255ths. A few single units of the
// opposite shin can pull out a spike when the knees move apart.
function removeStrays({ bodySkinIdx: ids, bodySkinW: weights, meta }: DecodedHumanAsset) {
  for (const joint of ['Toe', 'Shin']) {
    const l = meta.boneNames.indexOf('l' + joint),
      r = meta.boneNames.indexOf('r' + joint);
    if (l < 0 || r < 0) continue;
    for (let i = 0; i < ids.length; i += 4) {
      if (ids[i] !== l && ids[i] !== r) continue;
      const other = ids[i] === l ? r : l;
      for (let j = i + 1; j < i + 4; j++) {
        if (weights[j] !== 1 || ids[j] !== other) continue;
        weights[i]!++;
        weights[j] = 0;
        ids[j] = 0;
      }
    }
  }
}

// Smooth only the displacement of the existing frame morph. Averaging
// positions would erase the spaces between the toes. A sorted window
// bounds the search to neighbours within 16 mm on the same foot.
function blendToeDeltas(asset: DecodedHumanAsset, vertices: number[], pivot: number, map: Int32Array) {
  const { bodyPos: p, meta } = asset;
  const field = asset.targets.gender_female?.d;
  if (!field) return;
  const quant = meta.posQuant;
  const radius = 0.016 * quant;
  const offsets = vertices.filter((i) => map[i]! >= 0).sort((a, b) => p[a * 3]! - p[b * 3]!);
  const source = new Int16Array(offsets.length * 3);
  for (let i = 0; i < offsets.length; i++) {
    const at = map[offsets[i]!]!;
    for (let k = 0; k < 3; k++) source[3 * i + k] = field[at + k]!;
  }
  let first = 0;
  for (const i of offsets) {
    const x = p[3 * i]!,
      y = p[3 * i + 1]!,
      z = p[3 * i + 2]!;
    const mix = smoothstep(z / quant, pivot - 0.035, pivot - 0.01);
    if (!mix) continue;
    while (p[3 * offsets[first]!]! < x - radius) first++;
    let mass = 0,
      dx = 0,
      dy = 0,
      dz = 0;
    for (let j = first; j < offsets.length; j++) {
      const v = 3 * offsets[j]!;
      const u = p[v]! - x;
      if (u > radius) break;
      const h = p[v + 1]! - y,
        d = p[v + 2]! - z;
      const g = 1 - (u * u + h * h + d * d) / (radius * radius);
      if (g <= 0) continue;
      const weight = g * g;
      mass += weight;
      dx += weight * source[j * 3]!;
      dy += weight * source[j * 3 + 1]!;
      dz += weight * source[j * 3 + 2]!;
    }
    const at = map[i]!;
    field[at] = Math.round(lerp(field[at]!, dx / mass, mix));
    field[at + 1] = Math.round(lerp(field[at + 1]!, dy / mass, mix));
    field[at + 2] = Math.round(lerp(field[at + 2]!, dz / mass, mix));
  }
}

// In front of the webbing, the smallest toe is a separate connected
// component. Move its tip out by 2 mm and fade to zero at the web.
// Skip this correction when the mesh does not have a separate tip.
function separateOuterToe(asset: DecodedHumanAsset, side: number, vertices: number[], pivot: number) {
  const { bodyPos: p, meta, allTris: tris } = asset;
  const quant = meta.posQuant,
    cut = (pivot - 0.006) * quant;
  const parent = new Int32Array(p.length / 3).fill(-1);
  let tip = -1,
    inside = -1;
  for (const i of vertices) {
    if (p[3 * i + 2]! < cut) continue;
    parent[i] = i;
    const x = side * p[i * 3]!;
    if (tip === -1 || x > side * p[3 * tip]!) tip = i;
    if (inside === -1 || x < side * p[3 * inside]!) inside = i;
  }
  if (tip < 0) return;
  const root = (i: number) => {
    while (i !== parent[i]!) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t]!,
      b = tris[t + 1]!,
      c = tris[t + 2]!;
    if (parent[a]! >= 0) {
      if (parent[b]! >= 0) parent[root(b)] = root(a);
      if (parent[c]! >= 0) parent[root(c)] = root(a);
    } else if (parent[b]! >= 0 && parent[c]! >= 0) parent[root(c)] = root(b);
  }
  const outer = root(tip);
  if (outer === root(inside)) return;
  for (const i of vertices) {
    if (parent[i]! < 0 || root(i) !== outer) continue;
    const t = smoothstep(p[3 * i + 2]! / quant, pivot - 0.006, pivot + 0.003);
    p[3 * i]! += side * Math.round(0.002 * quant * t);
  }
}

/** One-time repair on the decoded, welded universal source. */
export function supportToes(asset: DecodedHumanAsset) {
  const { bodyPos: p, bodySkinIdx: ids, bodySkinW: w, meta, joints } = asset;
  const quant = meta.posQuant;
  const map = new Int32Array(p.length / 3).fill(-1);
  asset.targets.gender_female?.idx?.forEach((v, i) => (map[v] = 3 * i));
  removeStrays(asset);
  for (const side of [-1, 1]) {
    const prefix = side > 0 ? 'l' : 'r';
    const toe = meta.boneNames.indexOf(prefix + 'Toe');
    const foot = meta.boneNames.indexOf(prefix + 'Foot');
    if (toe < 0 || foot < 0) continue;
    const pivot = joints[3 * toe + 2]!,
      ankle = joints[3 * foot + 2]!;
    const reach = pivot - ankle;
    if (!(reach > 0)) continue;
    const vertices: number[] = [];
    for (let i = 0; i < w.length; i += 4) {
      const j = (3 * i) / 4;
      if (side * p[j]! <= 0) continue;
      if (p[j + 1]! < quant * 0.08 && p[j + 2]! > (pivot - 0.06) * quant) vertices.push(i / 4);
      const forward = p[j + 2]! / quant - ankle;
      if (forward < 0.6 * reach) continue;
      let total = 0;
      for (let k = i; k < i + 4; k++) if (ids[k] === foot || ids[k] === toe) total += w[k]!;
      if (total < 245) continue;
      const weight = Math.round(255 * toeBend(forward, reach));
      // Keep the strongest influence first for region classification.
      ids[i] = weight >= 128 ? toe : foot;
      ids[i + 1] = weight >= 128 ? foot : toe;
      w[i] = Math.max(weight, 255 - weight);
      w[i + 1] = 255 - w[i]!;
      w[i + 2] = w[i + 3] = 0;
    }
    blendToeDeltas(asset, vertices, pivot, map);
    separateOuterToe(asset, side, vertices, pivot);
  }

  spaceCreases(asset);
}
// Spread load across the two sides of a cuticle or web crease. On the
// quantized source some neighbouring rows are less than half a millimetre
// apart even where nearby edges span several millimetres. Adjacent edges
// can share a vertex, so relax the short ones together before rounding.
function spaceCreases({ bodyPos: p, allTris: tri, meta }: DecodedHumanAsset) {
  const q = meta.posQuant;
  const target = 0.00085 * q;
  const edges: number[] = [];
  for (let t = 0; t < tri.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = tri[t + k]! * 3,
        b = tri[t + ((k + 1) % 3)]! * 3;
      if (a >= b || p[a + 1]! > 0.045 * q || p[a + 2]! < 0.12 * q) continue;
      const dx = p[b]! - p[a]!,
        dy = p[b + 1]! - p[a + 1]!,
        dz = p[b + 2]! - p[a + 2]!;
      if (dx * dx + dy * dy + dz * dz < target * target) edges.push(a, b);
    }
  }
  const offsets = new Map<number, number>();
  const at = (i: number) => p[i]! + (offsets.get(i) ?? 0);
  for (let pass = 0; pass < 3; pass++) {
    const next = new Map(offsets);
    for (let i = 0; i < edges.length; i += 2) {
      const a = edges[i]!,
        b = edges[i + 1]!;
      const length = Math.hypot(at(b) - at(a), at(b + 1) - at(a + 1), at(b + 2) - at(a + 2));
      if (!length || length >= target) continue;
      for (let j = 0; j < 3; j++) {
        const move = 0.5 * (target / length - 1) * (at(b + j) - at(a + j));
        next.set(a + j, (next.get(a + j) ?? 0) - move);
        next.set(b + j, (next.get(b + j) ?? 0) + move);
      }
    }
    for (const [i, d] of next) offsets.set(i, MathUtils.clamp(d, -0.0002 * q, 0.0002 * q));
  }
  for (const [i, d] of offsets) p[i]! += Math.sign(d) * Math.round(Math.abs(d));
}
