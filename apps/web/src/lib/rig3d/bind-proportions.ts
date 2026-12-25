import { Vector3 } from 'three';
import type { RigPalette } from '@lifesim/bundled';
import type { DecodedHumanAsset } from './universal-human-data';

/**
 * Maps a body morph delta at vertex v (in the unfitted asset space) through the same warp the fit applied to the
 * vertex, writing the fitted delta to out. Live previews add morph deltas to the fitted body; without this they add
 * the raw delta and drift from a fresh build whenever proportions differ from the default.
 */
export type FitDelta = (v: number, dx: number, dy: number, dz: number, out: Vector3) => Vector3;

// Apply a rest-pose transform once, before splitting skin, fitting clothes,
// finding contact sites or binding the skeleton. Distal bones inherit the end
// translation of their parent segment, never its radial scale.
// Returns the body's delta map, or null when the proportions are the default (no warp).
export function fitProportions(
  p: RigPalette,
  asset: DecodedHumanAsset,
  joints: Float32Array,
  body: Float32Array,
  skirt: Float32Array,
  facial: Float32Array[],
  eyes: Vector3[],
): FitDelta | null {
  const ratio = (v?: number) => (v ?? 100) / 100;
  const torso = p.torsoLenScale ?? 1,
    leg = p.legLenScale ?? 1,
    head = p.headScale ?? 1;
  const neck = ratio(p.neckLenPct),
    shoulderDrop = (p.shoulderSlopePct ?? 0) * 0.00025;
  const leftArm = p.armBalancePct ?? 0,
    leftLeg = p.thighBalancePct ?? 0;
  const { boneNames: names, parentIndices: parents } = asset.meta;
  const from = names.map((_, i) => new Vector3().fromArray(joints, 3 * i));
  const to = from.map((v) => v.clone());
  const gain = (i: number) => {
    if (i === 1 || i === 2 || i === 3 || i === 5 || i === 9) return torso;
    if (i === 4) return neck;
    if (i === 7 || i === 11) return ratio(p.upperArmLenPct);
    if (i === 8 || i === 12) return ratio(p.forearmLenPct);
    if (i === 14 || i === 17) return leg * ratio(p.upperLegLenPct);
    if (i === 15 || i === 18) return leg * ratio(p.lowerLegLenPct);
    if (i >= 39) return ratio(p.footPct);
    if (i >= 19) return ratio(p.handPct);
    return 1;
  };
  const arms = p.armScale ?? 1,
    thighs = p.thighScale ?? 1;
  const hipDepth = (p.hipDepthPct ?? 0) * 0.0013;
  const definition = (0.5 + 0.005 * (p.muscleTonePct ?? 42)) * (1 - 0.007 * (p.bodyFatPct ?? 24));
  const deltoid = (p.deltoidPct ?? 0) * 0.002 * definition,
    back = (p.backTonePct ?? 0) * 0.00012 * definition;
  const change =
    names.some((_, i) => gain(i) !== 1) ||
    [arms, thighs, head, ratio(p.neckPct), ratio(p.calfPct)].some((v) => v !== 1) ||
    !!(shoulderDrop || leftArm || leftLeg || hipDepth || deltoid || back);
  if (!change) return null;
  for (let i = 1; i < names.length; i++) {
    const parent = parents[i]!;
    const d = to[i]!.sub(from[parent]!);
    if (i === 6 || i === 10) d.y -= shoulderDrop;
    // A big head reaches further down, and on a short neck the chin would fold over the throat. The head sits as much higher
    // as keeps it clear.
    const clear = i === 4 && head > 1 ? Math.max(0, 0.0725 * (head - 1) - 0.0075 + d.y * Math.max(0, 1 - neck)) : 0;
    if (i <= 3 || i === 5 || i === 9) d.y *= gain(i);
    else d.multiplyScalar(gain(i));
    d.y += clear;
    d.add(to[parent]!);
    d.toArray(joints, 3 * i);
  }
  const segments = [1, 2, 3, 4, 4, 6, 7, 8, 8, 10, 11, 12, 12, 14, 15, 39, 17, 18, 40];
  const axis = from.map((v, i) => from[segments[i] ?? i]!.clone().sub(v).normalize());
  const d = new Vector3(),
    radial = new Vector3(),
    out = new Vector3(),
    point = new Vector3();
  function warp(i: number) {
    const a = axis[i]!;
    d.copy(point).sub(from[i]!);
    const h = d.dot(a);
    radial.copy(d).addScaledVector(a, -h);
    const sign = i === 6 || i === 7 || i === 13 ? -1 : 1;
    if (i === 4) d.multiplyScalar(head);
    else if (i >= 19 || i === 8 || i === 12 || i === 15 || i === 18)
      d.multiplyScalar(i >= 39 || i === 15 || i === 18 ? ratio(p.footPct) : ratio(p.handPct));
    else if (i === 0 || i === 1 || i === 2) {
      d.y *= torso;
      if (hipDepth) d.z += hipDepth * (point.z - from[0]!.z) * Math.exp(-(((point.y - from[0]!.y) / 0.135) ** 2));
      if (back && point.z < from[2]!.z) {
        const x = Math.abs(point.x);
        const scapula = Math.exp(-(((x - 0.085) / 0.065) ** 2 + ((point.y - from[2]!.y - 0.035) / 0.11) ** 2));
        const spine = Math.exp(-((x / 0.021) ** 2) - ((point.y - from[2]!.y) / 0.22) ** 2);
        d.z -= back * (scapula - 0.3 * spine) * Math.min(1, (from[2]!.z - point.z) / 0.06);
      }
    } else if (i === 5 || i === 9) d.y -= shoulderDrop * Math.min(1, Math.max(0, h / from[i]!.distanceTo(from[i + 1]!)));
    else {
      let width = 1;
      if (i === 3) width = ratio(p.neckPct);
      if (i === 6 || i === 10) width = arms + sign * leftArm * 0.001 + deltoid * Math.exp(-(((h - 0.045) / 0.062) ** 2));
      if (i === 7 || i === 11) width = 1 + (arms - 1 + sign * leftArm * 0.001) * 0.7;
      // Both segments add radial fullness at a flexed elbow. Taper the
      // added circumference on the inside of the joint while preserving
      // the outside silhouette and the fitted shoulder and wrist lengths.
      if (width > 1 && (i === 6 || i === 7 || i === 10 || i === 11)) {
        const elbow = from[i < 10 ? 7 : 11]!;
        const t = Math.min(1, Math.max(0, (point.z - elbow.z) / 0.032));
        const inner = t * t * (3 - 2 * t);
        width -= (width - 1) * inner * Math.exp(-point.distanceToSquared(elbow) / 0.09 ** 2);
      }
      if (i === 13 || i === 16) {
        // Near the pelvic seam, neighbouring vertices can carry opposite
        // legs. Fade radial expansion there to avoid pinching the midline.
        const t = Math.min(1, Math.abs(point.x) / 0.055);
        width = 1 + (thighs - 1 + sign * leftLeg * 0.001) * t * t * (3 - 2 * t);
      }
      if (i === 14 || i === 17) width = 1 + (ratio(p.calfPct) - 1) * Math.exp(-(((h - 0.14) / 0.16) ** 2));
      d.addScaledVector(a, h * (gain(segments[i]!) - 1)).addScaledVector(radial, width - 1);
    }
    return d.add(to[i]!);
  }
  function skin(arr: Float32Array, ids: Uint8Array, weights: Uint8Array) {
    for (let v = 0; v < arr.length / 3; v++) {
      point.fromArray(arr, 3 * v);
      out.set(0, 0, 0);
      let sum = 0;
      for (let j = 4 * v; j < 4 * v + 4; j++) {
        const w = weights[j]!;
        if (!w) continue;
        out.addScaledVector(warp(ids[j]!), w);
        sum += w;
      }
      if (sum) out.multiplyScalar(1 / sum).toArray(arr, 3 * v);
    }
  }
  const unfitted = body.slice();
  skin(body, asset.bodySkinIdx, asset.bodySkinW);
  skin(skirt, asset.skirt.skinIdx, asset.skirt.skinW);
  for (const arr of facial)
    for (let i = 0; i < arr.length; i += 3) {
      point.fromArray(arr, i);
      warp(4).toArray(arr, i);
    }
  for (const eye of eyes) {
    point.copy(eye);
    eye.copy(warp(4));
  }
  const skinAt = (v: number, x: number, y: number, z: number, target: Vector3) => {
    target.set(0, 0, 0);
    let sum = 0;
    for (let j = 4 * v; j < 4 * v + 4; j++) {
      const w = asset.bodySkinW[j]!;
      if (!w) continue;
      point.set(x, y, z);
      target.addScaledVector(warp(asset.bodySkinIdx[j]!), w);
      sum += w;
    }
    return sum ? target.multiplyScalar(1 / sum) : target.set(x, y, z);
  };
  const base = new Vector3();
  return (v, dx, dy, dz, target) => {
    const x = unfitted[3 * v]!,
      y = unfitted[3 * v + 1]!,
      z = unfitted[3 * v + 2]!;
    skinAt(v, x, y, z, base);
    return skinAt(v, x + dx, y + dy, z + dz, target).sub(base);
  };
}
