import type { GarmentSpace, GarmentAnchor } from './garment-space';
import { roomStride, stepCount } from './garment-stride';
type Point = { x: number; z: number };
type Pose = Point & { yaw: number };
type Rect = { left: number; right: number; near: number; far: number };
// Body, hands and folded fabric travel together. Leave clearance on all
// sides, including while the arms sweep through a stationary turn.
export const carryRadius = 0.48;

export function stance(a: GarmentAnchor): Pose {
  return { x: a.x - a.depth * Math.sin(a.yaw), z: a.z - a.depth * Math.cos(a.yaw), yaw: a.yaw };
}
function bounds(p: Point, w: number, d: number, radius: number): Rect {
  return { left: p.x - w / 2 - radius, right: p.x + w / 2 + radius, near: p.z - d / 2 - radius, far: p.z + d / 2 + radius };
}
export function roomObstacles(space: GarmentSpace) {
  const heights = { plant: 0.8, bed: 1.05, sofa: 0.9, cabinet: 0.96 };
  const props = space.furniture.map((f) => ({ x: f.x, z: f.z, w: f.w, d: f.d, height: heights[f.type], label: String(f.type) }));
  for (const a of space.anchors) {
    if (!a.height) continue;
    const side = Math.abs(Math.sin(a.yaw)) > 0.5;
    props.push({
      x: a.x + 0.04 * Math.sin(a.yaw),
      z: a.z + 0.04 * Math.cos(a.yaw),
      w: side ? a.d : a.w,
      d: side ? a.w : a.d,
      height: a.height,
      label: a.label,
    });
  }
  return props;
}
// Clip the segment against open rectangles. Tangency at an expanded corner is safe.
function crosses(a: Point, b: Point, r: Rect) {
  let enter = 0,
    exit = 1;
  function slab(x: number, y: number, l: number, h: number) {
    if (x === y) return x > l && x < h;
    const u = (l - x) / (y - x),
      v = (h - x) / (y - x);
    enter = Math.max(enter, Math.min(u, v));
    exit = Math.min(exit, Math.max(u, v));
    return enter < exit - 1e-9;
  }
  return slab(a.x, b.x, r.left, r.right) && slab(a.z, b.z, r.near, r.far);
}
/** Visibility graph in plan metres. Stable insertion order breaks distance ties.
 * The source and destination are the same stances used for pickup and release. */
export function carryRoute(space: GarmentSpace, from: string, to: string, stepLength = 0.39) {
  const source = space.anchors.find((a) => a.id === from),
    target = space.anchors.find((a) => a.id === to);
  if (!source || !target || source === target || (target.height > 0 && target.copies.length)) return;
  return planCarryPath(space, stance(source), stance(target), stepLength);
}
// Explicit stances keep the geometry planner usable for future door approaches.
export function planCarryPath(space: GarmentSpace, start: Pose, end: Pose, stepLength = 0.39) {
  if (![start.x, start.z, start.yaw, end.x, end.z, end.yaw, stepLength].every(Number.isFinite) || stepLength <= 0) return;
  // A narrow aisle may still fit a held garment. Keep the body minimum
  // and let the live wrist and fabric checks veto unsafe samples.
  for (const radius of [carryRadius, 0.41]) {
    const path = findPath(space, start, end, stepLength, radius);
    if (path) return { ...path, radius };
  }
}
function findPath(space: GarmentSpace, start: Pose, end: Pose, stepLength: number, radius: number) {
  const obstacles = roomObstacles(space).map((f) => bounds(f, f.w, f.d, radius));

  const safe = (p: Point) =>
    Math.abs(p.x) <= space.width / 2 - radius && Math.abs(p.z) <= space.depth / 2 - radius && !obstacles.some((r) => crosses(p, p, r));
  if (!safe(start) || !safe(end)) return;
  const nodes: Point[] = [start, end];
  for (const r of obstacles) for (const x of [r.left, r.right]) for (const z of [r.near, r.far]) if (safe({ x, z })) nodes.push({ x, z });
  const dist = nodes.map(() => Infinity),
    prev: number[] = [],
    seen = new Set<number>();
  dist[0] = 0;
  while (true) {
    let i = -1;
    for (let k = 0; k < nodes.length; k++) if (!seen.has(k) && dist[k]! < (i < 0 ? Infinity : dist[i]!)) i = k;
    if (i < 0) return;
    if (i === 1) break;
    seen.add(i);
    const a = nodes[i]!;
    for (const [j, b] of nodes.entries()) {
      const cost = dist[i]! + Math.hypot(b.x - a.x, b.z - a.z);
      if (seen.has(j) || cost >= dist[j]! || obstacles.some((r) => crosses(a, b, r))) continue;
      dist[j] = cost;
      prev[j] = i;
    }
  }
  const points = [nodes[1]!];
  for (let i = 1; i !== 0;) {
    i = prev[i]!;
    points.unshift(nodes[i]!);
  }
  return itinerary(points, start.yaw, end.yaw, stepLength);
}
export function itinerary(points: Point[], initial: number, final: number, stepLength: number) {
  const legs: { from: Pose; to: Pose; distance: number; angle: number; duration: number; walking: boolean }[] = [];
  let pose = { ...points[0]!, yaw: initial },
    duration = 0;
  function add(to: Pose, time: number, walking: boolean) {
    if (time > 1e-8) {
      const distance = Math.hypot(to.x - pose.x, to.z - pose.z),
        angle = to.yaw - pose.yaw;
      time = Math.max(time, stepCount(distance, angle, stepLength) * (walking ? 0.32 : 0.245));
      legs.push({ from: pose, to, distance, angle, duration: time, walking });
      duration += time;
    }
    pose = to;
  }
  function turn(yaw: number) {
    const delta = yaw - pose.yaw,
      angle = Math.atan2(Math.sin(delta), Math.cos(delta));
    add({ ...pose, yaw: pose.yaw + angle }, Math.abs(angle) / 3.8, false);
  }
  for (const p of points.slice(1)) {
    const x = p.x - pose.x,
      z = p.z - pose.z;
    if (!x && !z) continue;
    turn(Math.atan2(x, z));
    add({ ...p, yaw: pose.yaw }, Math.hypot(x, z) / 0.72, true);
  }
  turn(final);
  return {
    points,
    duration,
    sample(seconds: number) {
      for (const leg of legs) {
        if (seconds < leg.duration) {
          const t = Math.max(0, seconds) / leg.duration;
          const stride = roomStride(leg.distance, leg.angle, t, stepLength);
          const f = stride.progress;
          const mix = (k: keyof Pose) => leg.from[k] + (leg.to[k] - leg.from[k]) * f;
          return { x: mix('x'), z: mix('z'), yaw: mix('yaw'), walking: leg.walking, stride, done: false };
        }
        seconds -= leg.duration;
      }
      return { ...pose, walking: false, stride: roomStride(0, 0, 1), done: true };
    },
  };
}
