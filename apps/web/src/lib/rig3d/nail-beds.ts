import { BufferAttribute, MathUtils, Vector3 } from 'three';
import type { DecodedHumanAsset } from './universal-human-data';

// Starts of the sculpted nail beds on the bundled welded source, before
// any UV split, fitting or refinement. Each row runs from index to little
// finger then thumb, or from the big toe to the little toe.
const hands = [
  [8736, 8928, 9120, 9312, 9434],
  [2068, 2260, 2452, 2644, 2766],
];
const feet = [
  [11565, 11631, 12495, 12625, 13185],
  [4947, 5013, 5898, 6028, 6589],
];

// Normalize coordinates at the welded source and reuse the result across
// poses. Each rig owns a copy so refinement and disposal never alias data.
const cache = new WeakMap<DecodedHumanAsset, Uint8Array>();
function bake(asset: DecodedHumanAsset) {
  const { bodyPos: p, bodySkinIdx: ids, torsoSrc: src, allTris: tri, meta } = asset;
  const color = new Uint8Array(src.length * 4);
  const seed = new Uint16Array(p.length / 3);
  const roots = [...hands.flat(), ...feet.flat()];
  const groups = roots.map((base, id) => {
    const finger = id < 10;
    if (!meta.boneNames[ids[base * 4]!]?.match(finger ? /^[lr](Thumb|Index|Middle|Ring|Pinky)2$/ : /^[lr]Toe$/)) return [];
    return Array.from({ length: finger ? 12 : 6 }, (_, j) => {
      seed[base + j] = id + 1;
      return base + j;
    });
  });
  // The remaining bed vertices subdivide these original facets. Count
  // each directed edge only once on the closed source.
  const near = new Map<number, number>();
  for (let t = 0; t < tri.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = tri[t + k]!,
        b = tri[t + ((k + 1) % 3)]!;
      const group = seed[a]!;
      if (!group || seed[b]) continue;
      const key = b * 32 + group;
      near.set(key, (near.get(key) ?? 0) + 1);
    }
  }
  for (const [key, count] of near) {
    const id = (key % 32) - 1;
    if (count >= (id < 10 ? 3 : 2)) groups[id]!.push(Math.floor(key / 32));
  }
  // Local lateral coordinate, distance to cuticle, coverage, toe flag.
  // Coverage and coordinates interpolate together at the outside edge.
  const mask = new Uint8Array(seed.length * 4);
  const point = (i: number) => new Vector3().fromArray(p, i * 3);
  groups.forEach((verts, id) => {
    const finger = id < 10;
    if (verts.length !== (finger ? (id % 5 === 4 ? 12 : 18) : 15)) return;
    const base = roots[id]!;
    const start = finger ? point(base) : point(base + 2).lerp(point(base + 3), 0.5);
    const axis = (finger ? point(base + 1) : point(base + 4).lerp(point(base + 5), 0.5)).sub(start);
    const length = axis.lengthSq();
    if (!length) return;
    const lateral = point(base + (finger ? 6 : 1)).sub(point(base + (finger ? 5 : 0)));
    lateral.addScaledVector(axis, -lateral.dot(axis) / length).normalize();
    const width = verts.map((i) => point(i).sub(start).dot(lateral));
    const lo = Math.min(...width),
      hi = Math.max(...width);
    if (hi - lo < 1) return;
    for (const i of verts) {
      const along = MathUtils.clamp(point(i).sub(start).dot(axis) / length, 0, 1);
      mask[4 * i] = Math.round((255 * (point(i).sub(start).dot(lateral) - lo)) / (hi - lo));
      mask[4 * i + 1] = Math.round(255 * along);
      mask[4 * i + 2] = 255;
      mask[4 * i + 3] = finger ? 0 : 255;
    }
  });
  for (let i = 0; i < src.length; i++) {
    for (let k = 0; k < 4; k++) color[4 * i + k] = mask[4 * src[i]! + k]!;
  }
  return color;
}
export function nailBedAttribute(asset: DecodedHumanAsset) {
  let values = cache.get(asset);
  if (!values) {
    values = bake(asset);
    cache.set(asset, values);
  }
  return new BufferAttribute(values.slice(), 4, true);
}
