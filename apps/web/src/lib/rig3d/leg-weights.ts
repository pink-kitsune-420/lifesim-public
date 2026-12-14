import { MathUtils } from 'three';
import type { EvaluatedUniversalHuman } from './universal-human-data';

const smooth = MathUtils.smoothstep;
const unit = (x: number) => MathUtils.clamp(x, 0, 1);

/** Redistribute a fitted joint's existing weight. Work at construction on
 * copies, in the body frame (before garment offset), including all UV twins. */
export function fitLegBends(ev: EvaluatedUniversalHuman, src: ArrayLike<number>, ids: Uint8Array, weights: Float32Array, cloth = false) {
  const { joints, asset, bodyPos, scaleXZ } = ev;
  const names = asset.meta.boneNames;
  const hips = names.indexOf('hips'),
    left = names.indexOf('lThigh'),
    right = names.indexOf('rThigh');
  const lShin = names.indexOf('lShin'),
    rShin = names.indexOf('rShin');
  const lFoot = names.indexOf('lFoot'),
    rFoot = names.indexOf('rFoot');
  if (Math.min(hips, left, right, lShin, rShin, lFoot, rFoot) < 0) return;
  const x0 = (joints[left * 3]! + joints[right * 3]!) / 2;
  const y0 = (joints[left * 3 + 1]! + joints[right * 3 + 1]!) / 2;
  const z0 = (joints[left * 3 + 2]! + joints[right * 3 + 2]!) / 2;
  const halfWidth = joints[left * 3]! - x0,
    length = y0 - joints[lShin * 3 + 1]!;
  const radius = 0.12 * scaleXZ;
  if (!(halfWidth > 0 && length > 0 && radius > 0)) return;

  // Slot ownership is independent of proportions. A padded slot can
  // become active on a later fit. Never evict a spring or a painted joint.
  const empty = new Int32Array(4);
  let remaining = 0;
  function reserve(bone: number) {
    if (!remaining) return -1;
    const slot = empty[--remaining]!;
    ids[slot] = bone;
    return slot;
  }

  for (let v = 0; v < src.length; v++) {
    const point = src[v]! * 3;
    let h = -1,
      l = -1,
      r = -1,
      ls = -1,
      rs = -1;
    remaining = 0;
    for (let i = v * 4; i < v * 4 + 4; i++) {
      if (!weights[i]) empty[remaining++] = i;
      else if (ids[i] === hips) h = i;
      else if (ids[i] === left) l = i;
      else if (ids[i] === right) r = i;
      else if (ids[i] === lShin) ls = i;
      else if (ids[i] === rShin) rs = i;
    }
    if (l < 0 && r < 0 && h < 0 && ls < 0 && rs < 0) continue;
    const upper = l >= 0 || r >= 0 || h >= 0;
    // Reserve each shin's own thigh before allocating the central blend.
    if (ls >= 0 && l < 0) l = reserve(left);
    if (rs >= 0 && r < 0) r = reserve(right);
    if (upper) {
      const singleLeft = h < 0 && l >= 0 && r < 0 && ls < 0;
      const singleRight = h < 0 && r >= 0 && l < 0 && rs < 0;
      if (h < 0) h = reserve(hips);
      if (l < 0) l = reserve(left);
      if (r < 0) r = reserve(right);
      if (singleLeft) ls = reserve(lShin);
      if (singleRight) rs = reserve(rShin);
    }

    const dy = bodyPos[point + 1]! - y0;
    const dx = (bodyPos[point]! - x0) / halfWidth;
    const x = Math.abs(dx);
    if (upper && h >= 0 && dy >= -0.55 * length && dy <= radius) {
      // The front crease needs a wider roll. Keep the midline closer
      // to the pelvis and share the remaining movement between legs.
      const y = dy / radius,
        z = (bodyPos[point + 2]! - z0) / radius;
      // Share the front fold more evenly across the centre of the
      // crease. Fade down the thigh and around the hip so the outer
      // surface keeps its original travel when the legs pass each other.
      const band = (1 - smooth(x, 0.76, 1.4)) * smooth(y, -1.08, -0.72);
      const forward = band * smooth(z, 0.44, 0.82);
      const side = smooth(x, 0.04, 0.67);
      const curve = (0.55 - 0.06 * band * smooth(z, 0.36, 0.74)) * (1 - side);
      const roll = 0.9 + (0.42 + 0.22 * band) * smooth(z, 0.11, 0.66);
      const target = unit(0.5 - ((1 - 0.08 * forward) * y + curve) / (2 * roll));
      const blend = smooth(dy / length, -0.55, -0.35) * (1 - smooth(y, 0.5, 1)) * (0.7 + 0.3 * smooth(z, -0.5, 0.6));
      const original = (l < 0 ? 0 : weights[l]!) + (r < 0 ? 0 : weights[r]!);
      const total = original + weights[h]!;
      let flex = MathUtils.clamp(original + blend * (target - original), 0, total);
      // Keep the central bridge anchored while each thigh swings.
      // Taper in all three axes instead of hard-pinning a vertex row.
      const central = (1 - smooth(x, 0, 0.55)) * (1 - smooth(Math.abs(z), 0.12, 0.62));
      flex *= 1 - 0.55 * central * smooth(dy / length, -0.5, -0.22) * (1 - smooth(y, 0, 0.55));
      if (cloth) {
        // A little ease keeps the front waist from rotating into the abdomen.
        const ease = 0.038 * smooth(z, 0.44, 0.88) * smooth(y, -0.7, 0.06) * (1 - smooth(y, 0.78, 1.04)) * (1.26 - 0.26 * side);
        flex *= Math.exp(-ease / Math.max(0.024, flex));
      }
      const other = 0.5 * (1 - smooth(x, 0, 0.66 + 0.18 * forward)) * smooth(dy / length, -0.47, -0.26) * (1 - smooth(y, 0.45, 0.8));
      const a = flex * (dx < 0 ? other : 1 - other),
        b = flex - a;
      if ((l >= 0 || !a) && (r >= 0 || !b)) {
        if (l >= 0) weights[l] = a;
        if (r >= 0) weights[r] = b;
        weights[h] = total - flex;
      }
    }
    if (l >= 0 && ls >= 0) knee(point, l, ls, left, lShin, lFoot);
    if (r >= 0 && rs >= 0) knee(point, r, rs, right, rShin, rFoot);
  }

  function knee(point: number, a: number, b: number, thigh: number, shin: number, foot: number) {
    const y = joints[shin * 3 + 1]!,
      dy = bodyPos[point + 1]! - y;
    const segment = dy > 0 ? joints[thigh * 3 + 1]! - y : y - joints[foot * 3 + 1]!;
    if (!(segment > 0) || Math.abs(dy) >= 0.47 * segment) return;
    // Taper back into the authored thigh and calf. Smooth the rear
    // gradient over a longer arc to avoid reversing short edges.
    const z = (bodyPos[point + 2]! - joints[shin * 3 + 2]!) / scaleXZ;
    const span = (0.14 - 0.01 * smooth(z, -0.04, 0.025)) * scaleXZ;
    const target = unit(0.5 - dy / (2 * span));
    const mix = 1 - smooth(Math.abs(dy) / segment, 0.28, 0.47);
    const sum = weights[a]! + weights[b]!;
    weights[b] = weights[b]! + mix * (sum * target - weights[b]!);
    weights[a] = sum - weights[b]!;
  }
}
