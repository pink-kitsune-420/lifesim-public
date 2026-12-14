import { roomStride } from './garment-stride';
import { garmentColor, type garmentTargets } from './garment-room';
import { handlingProfile, samplePlacement } from '@lifesim/bundled';

interface Point {
  x: number;
  z: number;
}
interface Footprint extends Point {
  w: number;
  d: number;
}
export interface GarmentAnchor extends Footprint {
  id: string;
  slot?: string;
  label: string;
  height: number;
  yaw: number;
  walk: number;
  depth: number;
  copies: { serial: number; color: string; bag?: boolean; band?: string }[];
}
export interface GarmentSpace {
  name: string;
  kind: string;
  width: number;
  depth: number;
  anchors: GarmentAnchor[];
  furniture: (Footprint & { type: 'sofa' | 'bed' | 'plant' | 'cabinet' })[];
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const overlaps = (a: Footprint, b: Footprint, pad: number) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 + pad && Math.abs(a.z - b.z) < (a.d + b.d) / 2 + pad;
const unit = (v: number) => (Number.isFinite(v) ? clamp(v, 0, 1) : 0.5);

export function roomDimensions(aspect: number) {
  const ratio = Number.isFinite(aspect) ? clamp(aspect, 0.85, 1.65) : 1.25;
  return { width: 5.35 * Math.sqrt(ratio), depth: 5.35 / Math.sqrt(ratio) };
}

/** Project plan points into a bounded room in metres. Deterministic offsets
 * separate coincident mod spots. Very dense layouts keep the 2D picker. */
export function garmentSpace(
  name: string,
  kind: string,
  aspect: number,
  targets: ReturnType<typeof garmentTargets>,
  color?: string,
  minimum?: { width?: number; depth?: number },
): GarmentSpace | undefined {
  const size = roomDimensions(aspect);
  const width = Math.max(minimum?.width ?? 0, size.width),
    depth = Math.max(minimum?.depth ?? 0, size.depth);
  const room: GarmentSpace = { name, kind, width, depth, anchors: [], furniture: [] };
  if (targets.length > 20) return;
  const obstacles: Footprint[] = [];
  for (const target of targets) {
    const x = clamp((unit(target.x) - 0.5) * width, -width / 2 + 0.56, width / 2 - 0.56);
    const z = clamp((unit(target.y) - 0.5) * depth, -depth / 2 + 0.56, depth / 2 - 0.56);
    let location: Point | undefined,
      best = Infinity;
    // Reserve the long side in both axes until a facing is known.
    for (let v = -Math.ceil(depth); v <= depth; v += 0.25)
      for (let u = -Math.ceil(width); u <= width; u += 0.25) {
        const dist = u * u + v * v;
        if (dist >= best || Math.abs(x + u) > width / 2 - 0.54 || Math.abs(z + v) > depth / 2 - 0.54) continue;
        const point = { x: x + u, z: z + v, w: 1, d: 1 };
        if (!obstacles.some((o) => overlaps(point, o, 0.05))) {
          location = point;
          best = dist;
        }
      }
    if (!location) return;
    obstacles.push({ ...location, w: 1, d: 1 });
    room.anchors.push({
      ...location,
      w: 0.94,
      d: 0.46,
      id: target.id,
      slot: target.slot,
      label: target.label,
      height: target.height,
      depth: samplePlacement(1, target.height).depth,
      yaw: 0,
      walk: 0,
      copies: target.copies.map((p) => ({
        serial: p.serial,
        bag: handlingProfile(p.item)?.family === 'shoulder-bag',
        band: handlingProfile(p.item)?.trim,
        color: garmentColor(p, color),
      })),
    });
  }
  function furnish(type: GarmentSpace['furniture'][number]['type'], x: number, z: number, w: number, d: number) {
    const item = { type, x, z, w, d };
    if (!obstacles.some((o) => overlaps(o, item, 0.12))) {
      room.furniture.push(item);
      obstacles.push(item);
    }
  }
  const back = -depth / 2;
  if (kind === 'living' || kind === 'cottage') furnish('sofa', -width * 0.12, back + 0.62, 2.05, 0.92);
  if (kind === 'bedroom') furnish('bed', width / 2 - 0.98, back + 1.2, 1.62, 2.14);
  if (kind === 'kitchen') furnish('cabinet', width / 2 - 1.03, back + 0.42, 1.84, 0.64);
  furnish('plant', -width / 2 + 0.44, back + 0.47, 0.52, 0.52);
  furnish('plant', width / 2 - 0.44, back + 0.47, 0.52, 0.52);
  for (const [i, a] of room.anchors.entries()) {
    // Sweep the approach corridor, including room for the shoulders.
    let score = -Infinity;
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const sx = Math.round(Math.sin(yaw)),
        sz = Math.round(Math.cos(yaw));
      for (const walk of [1.18, 0.94, 0.68, 0.4, 0]) {
        const p = a.depth + walk / 2;
        const route = { x: a.x - p * sx, z: a.z - p * sz, w: 0.82 + walk * Math.abs(sx), d: 0.82 + walk * Math.abs(sz) };
        if (
          Math.abs(route.x) + route.w / 2 > width / 2 ||
          Math.abs(route.z) + route.d / 2 > depth / 2 ||
          obstacles.some((o, j) => j !== i && overlaps(route, o, 0.04))
        )
          continue;
        const rank = walk * 10 + (a.x * sx + a.z * sz);
        if (rank > score) {
          score = rank;
          a.yaw = yaw;
          a.walk = walk;
        }
        break;
      }
    }
    if (!Number.isFinite(score)) return;
  }
  return room;
}

// Preserve the original approach timing, with the number of steps matched
// to the available space and the fitted leg length.
export function approachStride(distance: number, seconds: number, length?: number) {
  return roomStride(distance, 0, (seconds * 3.4) / (2 * Math.PI), length);
}
export function approachGap(distance: number, seconds: number) {
  return distance * (1 - approachStride(distance, seconds).progress);
}
