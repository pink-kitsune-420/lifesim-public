import { isSoft } from '../../lib/world/plants';
import { paintCrown, paintLimb, type SoftAt } from './paint-plants-2d';
import { isTree, type OutdoorChunk, type OutdoorObject } from '../../lib/world/open-world';
import { boardOf, type PropPart } from '../../lib/world/prop-parts';
import { isPanelled, wallMarks } from '../../lib/world/room-themes';
import { WALL_HEIGHT, type ScenePlan } from '../../lib/world/scene-plan';
import type { WorldAABB } from '../../lib/world/world-interfaces';
import { dress, hue } from '../../lib/world/world-style';
import {
  paintFloor,
  crownShadow,
  inHaze,
  paintPart,
  paintRock,
  pen,
  px,
  py,
  SHOWS_PAINT,
  sideTone,
  tone,
  unnested,
  type PaintLook,
  type Projection2D,
} from './prop-paint-2d';
import { overDots, overSurface } from './surface-2d';

// Drawing at any angle. Standing still, the 2D views look at everything square on and the simpler painter does that.
// While the camera swings round, and for vehicles, which point anywhere, this one draws the same parts turned.

/** A turn by `a` about (x, z), on top of the quarter turn the view already has. */
export interface Spin {
  a: number;
  cos: number;
  sin: number;
  x: number;
  z: number;
}
export const spinAbout = (a: number, x: number, z: number): Spin => ({ a, cos: Math.cos(a), sin: Math.sin(a), x, z });

/** Where a point is seen while the view swings. */
export function spun(sp: Spin | null, x: number, z: number): { x: number; z: number } {
  if (!sp) return { x, z };
  const [dx, dz] = [x - sp.x, z - sp.z];
  return { x: sp.x + dx * sp.cos + dz * sp.sin, z: sp.z + dz * sp.cos - dx * sp.sin };
}

/** The upright box around a turned one. */
export function spunBox<T extends { x: number; z: number; w: number; d: number }>(sp: Spin | null, b: T): T {
  if (!sp) return b;
  const [c, s] = [Math.abs(sp.cos), Math.abs(sp.sin)];
  return { ...b, ...spun(sp, b.x, b.z), w: b.w * c + b.d * s, d: b.d * c + b.w * s };
}

/** Draw in floor metres from here on. */
export function onFloor(ctx: CanvasRenderingContext2D, p: Projection2D, sp: Spin | null): void {
  const { s, kz } = p;
  if (!sp) return ctx.transform(s, 0, 0, s * kz, p.ox, p.oy);
  const { cos, sin, x, z } = sp;
  ctx.transform(s * cos, -s * kz * sin, s * sin, s * kz * cos, p.ox + s * (x - x * cos - z * sin), p.oy + s * kz * (z - z * cos + x * sin));
}

import { perfProfiler } from '../../lib/perf-profiler';

type Solid = Pick<PropPart, 'x' | 'y' | 'z' | 'w' | 'h' | 'd' | 'yaw'>;

/** Binary min-heap of item indices ordered by ascending `depth[idx]` (tie-break: lower index). */
class ReadyHeap {
  private data: Int32Array;
  size = 0;
  constructor(
    cap: number,
    private readonly depth: Float64Array,
  ) {
    this.data = new Int32Array(cap);
  }
  push(idx: number): void {
    let i = this.size++;
    const d = this.depth;
    const di = d[idx]!;
    while (i > 0) {
      const p = (i - 1) >> 1;
      const pv = this.data[p]!;
      const dp = d[pv]!;
      if (dp < di || (dp === di && pv < idx)) break;
      this.data[i] = pv;
      i = p;
    }
    this.data[i] = idx;
  }
  pop(): number {
    const top = this.data[0]!;
    const last = this.data[--this.size]!;
    if (this.size > 0) {
      let i = 0;
      const d = this.depth;
      const dl = d[last]!;
      const half = this.size >> 1;
      while (i < half) {
        let c = (i << 1) + 1;
        let cv = this.data[c]!;
        let dc = d[cv]!;
        const r = c + 1;
        if (r < this.size) {
          const rv = this.data[r]!;
          const dr = d[rv]!;
          if (dr < dc || (dr === dc && rv < cv)) {
            c = r;
            cv = rv;
            dc = dr;
          }
        }
        if (dl < dc || (dl === dc && last < cv)) break;
        this.data[i] = cv;
        i = c;
      }
      this.data[i] = last;
    }
    return top;
  }
}

/** Which part goes before which, as pairs in the order they were found. Kept between calls: a building has thousands. */
let pairFrom = new Int32Array(8192);
let pairTo = new Int32Array(8192);

/** Those of `i` are `to[start[i]]` up to `to[end[i]]`, still in the order they were found. */
interface Links {
  start: Int32Array;
  end: Int32Array;
  to: Int32Array;
}

/** The pairs by their first. */
function grouped(n: number, count: number, from: Int32Array, to: Int32Array): Links {
  const start = new Int32Array(n + 1);
  for (let k = 0; k < count; k++) start[from[k]! + 1]!++;
  for (let i = 0; i < n; i++) start[i + 1]! += start[i]!;
  const at = start.slice(0, n);
  const out = new Int32Array(count);
  for (let k = 0; k < count; k++) out[at[from[k]!]!++] = to[k]!;
  return { start, end: start.slice(1), to: out };
}

type Bounds = readonly [x: Float64Array, y: Float64Array, z: Float64Array];
/** Finds which part goes before which, into `pairFrom` and `pairTo`, and how many each `waits` for. Small on its own, so that it is soon compiled. */
function pairUp(n: number, gap: number, from: Bounds, to: Bounds, waits: Int32Array): number {
  const [fx, fy, fz] = from;
  const [nx, ny, nz] = to;
  let pairs = 0;
  for (let i = 0; i < n; i++) {
    if (pairs + n > pairFrom.length) {
      const size = Math.max(pairFrom.length * 2, pairs + n);
      const [a, b] = [new Int32Array(size), new Int32Array(size)];
      a.set(pairFrom);
      b.set(pairTo);
      [pairFrom, pairTo] = [a, b];
    }
    const fxi = fx[i]!;
    const fyi = fy[i]!;
    const fzi = fz[i]!;
    const nxi = nx[i]!;
    const nyi = ny[i]!;
    const nzi = nz[i]!;
    for (let j = i + 1; j < n; j++) {
      // Read no more than it takes: this runs for every two parts of a building.
      const first = nxi <= fx[j]! + gap || nzi <= fz[j]! + gap || nyi <= fy[j]! + gap;
      const last = nx[j]! <= fxi + gap || nz[j]! <= fzi + gap || ny[j]! <= fyi + gap;
      let way = 0;
      if (first !== last) way = first ? 1 : -1;
      else if (!first) {
        // One is set into the other, like glass in a frame: across the thin of the two together, whichever sticks out further is on top.
        const nxj = nx[j]!;
        const nyj = ny[j]!;
        const nzj = nz[j]!;
        const tx = Math.max(nxi, nxj) - Math.min(fxi, fx[j]!);
        const ty = Math.max(nyi, nyj) - Math.min(fyi, fy[j]!);
        const tz = Math.max(nzi, nzj) - Math.min(fzi, fz[j]!);
        const by = tx <= ty && tx <= tz ? nxj - nxi : ty <= tz ? nyj - nyi : nzj - nzi;
        way = by > 1e-4 ? 1 : by < -1e-4 ? -1 : 0;
      }
      if (way > 0) {
        pairFrom[pairs] = i;
        pairTo[pairs++] = j;
        waits[j]!++;
      } else if (way < 0) {
        pairFrom[pairs] = j;
        pairTo[pairs++] = i;
        waits[i]!++;
      }
    }
  }
  return pairs;
}

/**
 * Compute topological painter's order indices for `items` from viewer side `(sx, sz)`.
 * Uses flat Float64Arrays + binary min-heap for zero tuple garbage and O(N log N) selection.
 */
function orderIndices(items: readonly Solid[], sx: number, sz: number, gap = 0.012): Int32Array {
  const n = items.length;
  const result = new Int32Array(n);
  if (n <= 1) {
    if (n === 1) result[0] = 0;
    return result;
  }
  const fx = new Float64Array(n);
  const fy = new Float64Array(n);
  const fz = new Float64Array(n);
  const nx = new Float64Array(n);
  const ny = new Float64Array(n);
  const nz = new Float64Array(n);
  const depth = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = items[i]!;
    const pyaw = p.yaw ?? 0;
    const hw = pyaw ? (p.w * Math.abs(Math.cos(pyaw)) + p.d * Math.abs(Math.sin(pyaw))) * 0.5 : p.w * 0.5;
    const hd = pyaw ? (p.d * Math.abs(Math.cos(pyaw)) + p.w * Math.abs(Math.sin(pyaw))) * 0.5 : p.d * 0.5;
    const cx = sx * p.x;
    const cz = sz * p.z;
    fx[i] = cx - hw;
    nx[i] = cx + hw;
    fy[i] = p.y;
    ny[i] = p.y + p.h;
    fz[i] = cz - hd;
    nz[i] = cz + hd;
    depth[i] = cx + cz + p.y * 0.01;
  }

  const waits = new Int32Array(n);
  const pairs = pairUp(n, gap, [fx, fy, fz], [nx, ny, nz], waits);
  const after = grouped(n, pairs, pairFrom, pairTo);

  const done = new Uint8Array(n);
  const heap = new ReadyHeap(n, depth);
  for (let i = 0; i < n; i++) if (waits[i] === 0) heap.push(i);

  /** Three things can each be in front of the next. Such a knot is undone by itself, before anything that waits for it. */
  let ahead: Links | null = null;
  let visit: Uint32Array | null = null;
  /** Which are in the knot last collected, by its mark. */
  let member: Uint32Array | null = null;
  let knotMark = 0;
  let stack: Int32Array | null = null;
  let knotBuf: Int32Array | null = null;
  let stamp = 0;

  const ensureAhead = (): Links => {
    if (!ahead) {
      const first = new Int32Array(pairs);
      for (let a = 0; a < n; a++) first.fill(a, after.start[a]!, after.end[a]!);
      ahead = grouped(n, pairs, after.to, first);
      visit = new Uint32Array(n);
      member = new Uint32Array(n);
      stack = new Int32Array(n);
      knotBuf = new Int32Array(n);
    }
    return ahead;
  };

  const nextStamp = (): number => {
    if (++stamp >= 0xffffff00) {
      visit!.fill(0);
      member!.fill(0);
      stamp = 1;
    }
    return stamp;
  };

  /** Fill `knotBuf[0..len)` with un-done nodes reachable backwards from `start`. */
  const collectBefore = (start: number): number => {
    const rev = ensureAhead();
    const mark = nextStamp();
    knotMark = mark;
    const vis = member!;
    const stk = stack!;
    const out = knotBuf!;
    let sp = 0;
    let len = 0;
    stk[sp++] = start;
    while (sp > 0) {
      const cur = stk[--sp]!;
      // What is done stays done: it is dropped from the list on the way, so that it is never looked at again.
      let keep = rev.start[cur]!;
      for (let k = keep, end = rev.end[cur]!; k < end; k++) {
        const j = rev.to[k]!;
        if (done[j]) continue;
        rev.to[keep++] = j;
        if (vis[j] === mark) continue;
        vis[j] = mark;
        out[len++] = j;
        stk[sp++] = j;
      }
      rev.end[cur] = keep;
    }
    return len;
  };

  /** Marks all that has to wait for `src`, and gives the mark, or 0 as soon as all `size` of the knot turn out to. */
  const markAfter = (src: number, size: number): number => {
    const mark = nextStamp();
    const vis = visit!;
    const knot = member!;
    let left = size;
    const stk = stack!;
    let sp = 0;
    stk[sp++] = src;
    while (sp > 0) {
      const cur = stk[--sp]!;
      let keep = after.start[cur]!;
      for (let k = keep, end = after.end[cur]!; k < end; k++) {
        const j = after.to[k]!;
        if (done[j]) continue;
        after.to[keep++] = j;
        if (vis[j] === mark) continue;
        vis[j] = mark;
        if (knot[j] === knotMark) left--;
        stk[sp++] = j;
      }
      after.end[cur] = keep;
      if (left === 0) return 0;
    }
    return mark;
  };

  const untie = (from: number): number => {
    let knotLen = collectBefore(from);
    const out = knotBuf!;
    for (let tries = 0; tries < 8; tries++) {
      // Snapshot current knot slice? Only if we find an outer candidate, we stop scanning immediately.
      const mark = markAfter(from, knotLen);
      if (!mark) break;
      const vis = visit!;
      let outer = -1;
      for (let i = 0; i < knotLen; i++) {
        const j = out[i]!;
        if (vis[j] !== mark) {
          outer = j;
          break;
        }
      }
      if (outer < 0) break;
      from = outer;
      knotLen = collectBefore(outer);
    }
    let best = from;
    let bestDepth = depth[from]!;
    for (let i = 0; i < knotLen; i++) {
      const j = out[i]!;
      const dj = depth[j]!;
      if (dj < bestDepth) {
        best = j;
        bestDepth = dj;
      }
    }
    return best;
  };

  let outCount = 0;
  while (outCount < n) {
    let pick = -1;
    if (heap.size > 0) {
      pick = heap.pop();
    } else {
      for (let i = 0; i < n; i++) {
        if (done[i]) continue;
        if (pick < 0 || depth[i]! < depth[pick]!) pick = i;
      }
      pick = untie(pick);
    }
    if (done[pick]) continue;
    done[pick] = 1;
    result[outCount++] = pick;
    for (let k = after.start[pick]!, end = after.end[pick]!; k < end; k++) {
      const j = after.to[k]!;
      if (--waits[j] === 0 && !done[j]) heap.push(j);
    }
  }
  return result;
}

/**
 * Far to near for a viewer on the `sx`, `sz` side and above: what lies wholly behind or under something else comes
 * first. Only the side matters, not the exact angle, so an order holds for a whole quarter turn.
 */
export function orderFrom<T extends Solid>(items: readonly T[], sx: number, sz: number, gap = 0.012): T[] {
  const perm = orderIndices(items, sx, sz, gap);
  const out = new Array<T>(items.length);
  for (let i = 0; i < perm.length; i++) out[i] = items[perm[i]!]!;
  return out;
}

interface HazeOriginInfo {
  root: object;
  haze?: { air: readonly number[]; step: number };
}
const orders = new WeakMap<readonly PropPart[], Map<string, PropPart[]>>();
const orderPerms = new WeakMap<readonly PropPart[], Map<string, Int32Array>>();
const hazeOrigins = new WeakMap<object, HazeOriginInfo>();
const orderedQuad = new WeakMap<readonly PropPart[], string>();

/** Link a haze-recoloured array back to its canonical pre-haze geometry so sorting never thrashes WeakMaps. */
export function registerHazeClone(origin: object, clone: object, haze?: { air: readonly number[]; step: number }): void {
  const prev = hazeOrigins.get(origin);
  const root = prev?.root ?? origin;
  hazeOrigins.set(clone, { root, haze: haze ?? prev?.haze });
  if (Array.isArray(origin) && Array.isArray(clone)) {
    const q = orderedQuad.get(origin);
    if (q) orderedQuad.set(clone, q);
  }
}

/** Retrieve the canonical pre-haze origin and haze parameters for a cloned array. */
export function getHazeOrigin(obj: object): HazeOriginInfo | undefined {
  return hazeOrigins.get(obj);
}

export function orderParts(parts: readonly PropPart[], cos: number, sin: number): PropPart[] {
  const [sx, sz] = [sin > 0 ? -1 : 1, cos < 0 ? -1 : 1];
  const key = `${sx}${sz}`;
  if (orderedQuad.get(parts) === key) {
    perfProfiler.count('orderCacheHits', 1);
    return parts as PropPart[];
  }
  const info = hazeOrigins.get(parts);
  const canonical = (info?.root as readonly PropPart[] | undefined) ?? parts;
  if (canonical === parts) {
    let byside = orders.get(parts);
    if (!byside) orders.set(parts, (byside = new Map()));
    let list = byside.get(key);
    if (list) {
      perfProfiler.count('orderCacheHits', 1);
      return list;
    }
    perfProfiler.count('orderCacheMisses', 1);
    const small = parts.every((p) => Math.abs(p.x) + p.w / 2 < 0.31 && Math.abs(p.z) + p.d / 2 < 0.31);
    const flat = unnested(parts);
    const perm = orderIndices(flat, sx, sz, small ? 0.0005 : 0.012);
    list = new Array<PropPart>(perm.length);
    for (let i = 0; i < perm.length; i++) list[i] = flat[perm[i]!]!;
    orderedQuad.set(list, key);
    byside.set(key, list);
    if (flat.length === parts.length) {
      let pMap = orderPerms.get(parts);
      if (!pMap) orderPerms.set(parts, (pMap = new Map()));
      pMap.set(key, perm);
    }
    return list;
  }
  // Haze-tinted clone: reuse canonical permutation or hazed ordered list instead of re-sorting O(P^2)!
  const canonList = orders.get(canonical)?.get(key);
  if (canonList && info?.haze && canonList.length !== parts.length) {
    perfProfiler.count('orderCacheHits', 1);
    const hazedList = inHaze(canonList, info.haze.air, info.haze.step);
    orderedQuad.set(hazedList, key);
    return hazedList;
  }
  let pMap = orderPerms.get(canonical);
  let perm = pMap?.get(key);
  if (!perm) {
    if (canonList && info?.haze) {
      perfProfiler.count('orderCacheHits', 1);
      const hazedList = inHaze(canonList, info.haze.air, info.haze.step);
      orderedQuad.set(hazedList, key);
      return hazedList;
    }
    const small = canonical.every((p) => Math.abs(p.x) + p.w / 2 < 0.31 && Math.abs(p.z) + p.d / 2 < 0.31);
    const flat = unnested(canonical);
    perm = orderIndices(flat, sx, sz, small ? 0.0005 : 0.012);
    if (flat.length === canonical.length) {
      if (!pMap) orderPerms.set(canonical, (pMap = new Map()));
      pMap.set(key, perm);
    }
    perfProfiler.count('orderCacheMisses', 1);
  } else {
    perfProfiler.count('orderCacheHits', 1);
  }
  if (perm.length === parts.length) {
    let byside = orders.get(parts);
    if (!byside) orders.set(parts, (byside = new Map()));
    let list = byside.get(key);
    if (!list) {
      list = new Array<PropPart>(perm.length);
      for (let i = 0; i < perm.length; i++) list[i] = parts[perm[i]!]!;
      orderedQuad.set(list, key);
      byside.set(key, list);
    }
    return list;
  }
  let byside = orders.get(parts);
  if (!byside) orders.set(parts, (byside = new Map()));
  let list = byside.get(key);
  if (!list) {
    const small = parts.every((p) => Math.abs(p.x) + p.w / 2 < 0.31 && Math.abs(p.z) + p.d / 2 < 0.31);
    list = orderFrom(unnested(parts), sx, sz, small ? 0.0005 : 0.012);
    orderedQuad.set(list, key);
    byside.set(key, list);
  }
  return list;
}

/** Shades are kept per colour, so use few of them. */
const step = (v: number) => Math.round(v * 50) / 50;

/** Whether a part gets lines round it at this size. */
const inked = (look: PaintLook, p: PropPart, s: number, rise: number, kz: number): boolean =>
  !!look.ink && !p.glow && p.w * s > 5 && rise + p.d * s * kz > 5;

/** A box whose top is smaller than its foot, or set over from it: a windscreen, a bonnet, a pillar. */
function paintSlanted(
  ctx: CanvasRenderingContext2D,
  p: PropPart,
  X: (x: number, z: number) => number,
  Z: (x: number, z: number) => number,
  up: number,
  rise: number,
  yaw: number,
  look: PaintLook,
  s: number,
  lines: boolean,
): void {
  const main = hue(look.style, p.c);
  const [c, n] = [Math.cos(p.yaw ?? 0), Math.sin(p.yaw ?? 0)];
  const ring = (w: number, d: number, [ox, oz]: readonly [number, number], y: number) =>
    (
      [
        [-w, -d],
        [w, -d],
        [w, d],
        [-w, d],
      ] as const
    ).map(([a, b]): [number, number] => {
      const [lx, lz] = [a / 2 + ox, b / 2 + oz];
      const [x, z] = [p.x + lx * c + lz * n, p.z + lz * c - lx * n];
      return [X(x, z), Z(x, z) - y];
    });
  const foot = ring(p.w, p.d, [0, 0], up);
  const top = ring(...(p.top ?? ([p.w, p.d] as const)), p.lean ?? [0, 0], up + rise);
  const [cos, sin] = [Math.cos(yaw + (p.yaw ?? 0)), Math.sin(yaw + (p.yaw ?? 0))];
  const lit = p.glow && look.daylight < 0.5;
  const face = (pts: [number, number][], light: number) => {
    // What is turned away goes round the other way on the picture.
    const area = pts.reduce((sum, [a, b], i) => sum + a * pts[(i + 1) % 4]![1] - pts[(i + 1) % 4]![0] * b, 0);
    if (area < 0.2) return;
    ctx.fillStyle = lit ? main : sideTone(look, main, light);
    ctx.beginPath();
    pts.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
    ctx.closePath();
    ctx.fill();
    if (!lines || p.glass) return;
    pen(ctx, look, main, s);
    ctx.stroke();
  };
  ctx.save();
  if (p.glass) ctx.globalAlpha *= p.glass === true ? 0.28 : p.glass;
  for (const [i, j, facing] of [
    [0, 1, -cos],
    [1, 2, -sin],
    [2, 3, cos],
    [3, 0, sin],
  ] as const)
    face([foot[i]!, foot[j]!, top[j]!, top[i]!], step(-0.05 - 0.13 * (1 - Math.max(0, facing))));
  face(top, 0.14);
  ctx.restore();
}

/** Parts standing at (x, z), turned by `yaw`. */
export function paintPartsAt(
  ctx: CanvasRenderingContext2D,
  parts: readonly PropPart[],
  x: number,
  y: number,
  z: number,
  yaw: number,
  proj: Projection2D,
  look: PaintLook,
): void {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const { s, ky, kz } = proj;
  const X = (lx: number, lz: number) => px(proj, x + lx * cos + lz * sin);
  const Z = (lx: number, lz: number) => proj.oy + (z + lz * cos - lx * sin) * s * kz;
  ctx.lineJoin = 'round';
  const over: SoftAt[] = [];
  for (const p of orderParts(parts, cos, sin)) {
    if (p.over) {
      over.push({ p, x: x + p.x * cos + p.z * sin, y: y + p.y, z: z + p.z * cos - p.x * sin });
      continue;
    }
    const up = (y + p.y) * s * ky;
    const rise = p.h * s * ky;
    if (p.s === 'limb') {
      const [lx, lz] = p.lean ?? [0, 0];
      paintLimb(ctx, [X(p.x, p.z), Z(p.x, p.z) - up], [X(p.x + lx, p.z + lz), Z(p.x + lx, p.z + lz) - up - rise], p, s, look);
      continue;
    }
    if (p.s === 'cyl' || p.s === 'ball' || isSoft(p)) {
      // A wheel is a wide circle from its side and a sliver from the front.
      const round = p.s === 'ball' && p.w !== p.d ? { ...p, w: Math.hypot(p.w * cos, p.d * sin), d: Math.hypot(p.d * cos, p.w * sin) } : p;
      paintPart(ctx, round, x + p.x * cos + p.z * sin, y + p.y, z + p.z * cos - p.x * sin, proj, look);
      continue;
    }
    const main = hue(look.style, p.c);
    if (p.s === 'poly') {
      ctx.fillStyle = main;
      ctx.beginPath();
      p.pts?.forEach(([a, b], i) => (i ? ctx.lineTo(X(a, b), Z(a, b) - up) : ctx.moveTo(X(a, b), Z(a, b) - up)));
      ctx.fill();
      continue;
    }
    if (p.s === 'rock') {
      paintRock(ctx, p, (a, b, h) => [X(p.x + a, p.z + b), Z(p.x + a, p.z + b) - up - h * s * ky], look, yaw);
      continue;
    }
    const [hw, hd] = [p.w / 2, p.d / 2];
    const pyaw = p.s === 'box' ? (p.yaw ?? 0) : 0;
    const pcos = pyaw ? Math.cos(pyaw) : 1;
    const psin = pyaw ? Math.sin(pyaw) : 0;
    const totCos = pyaw ? Math.cos(yaw + pyaw) : cos;
    const totSin = pyaw ? Math.sin(yaw + pyaw) : sin;
    const corner = [
      [-hw, -hd],
      [hw, -hd],
      [hw, hd],
      [-hw, hd],
    ].map(([dx, dz]) => {
      const lx = p.x + dx! * pcos + dz! * psin;
      const lz = p.z + dz! * pcos - dx! * psin;
      return [X(lx, lz), Z(lx, lz) - up] as const;
    });
    const big = !p.glow && Math.max(p.w, p.d) * s > SHOWS_PAINT && Math.max(rise, Math.min(p.w, p.d) * s * kz) > SHOWS_PAINT;
    const fill = (pts: readonly (readonly [number, number])[], c: string, shaded = false, uLenM?: number, vLenM?: number) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      pts.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
      ctx.closePath();
      ctx.fill();
      if (!big) return;
      if (uLenM && vLenM && uLenM > 1e-3 && vLenM > 1e-3 && pts.length >= 4) {
        const p0 = pts[0]!;
        const p1 = pts[1]!;
        const p3 = pts[pts.length - 1]!;
        const basis = [(p1[0] - p0[0]) / uLenM, (p1[1] - p0[1]) / uLenM, (p3[0] - p0[0]) / vLenM, (p3[1] - p0[1]) / vLenM] as const;
        overSurface(ctx, look.style, p0[0], p0[1], s, () => ctx.fill(), basis, look.surfaceQuality);
      } else {
        overSurface(ctx, look.style, pts[0]![0], pts[0]![1], s, () => ctx.fill(), undefined, look.surfaceQuality);
      }
      if (shaded) overDots(ctx, look.style, () => ctx.fill(), 0.34);
    };
    const lift = ([a, b]: readonly [number, number]) => [a, b - rise] as const;
    if (p.s === 'box' && (p.top || p.lean)) {
      paintSlanted(ctx, p, X, Z, up, rise, yaw, look, s, inked(look, p, s, rise, kz));
      continue;
    }
    const drawn = inked(look, p, s, rise, kz);
    if (p.s === 'gable') {
      const mid = (a: readonly [number, number], b: readonly [number, number]) => lift([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
      const [c0, c1, c2, c3] = corner as [(typeof corner)[0], (typeof corner)[0], (typeof corner)[0], (typeof corner)[0]];
      // The ridge runs along x, or along z when `across`.
      const [r0, r1] = p.across ? [mid(c0, c1), mid(c3, c2)] : [mid(c0, c3), mid(c1, c2)];
      const slope = (nx: number, nz: number) => step(nz * nz * (0.08 - 0.08 * nz) + nx * nx * (0.04 - 0.1 * nx));
      const faces: { n: number; pts: (readonly [number, number])[]; t: number; u?: number; v?: number }[] = p.across
        ? [
            { n: sin, pts: [c0, c3, r1, r0], t: slope(-cos, sin), u: p.d, v: Math.hypot(p.w / 2, p.h) },
            { n: -sin, pts: [c1, c2, r1, r0], t: slope(cos, -sin), u: p.d, v: Math.hypot(p.w / 2, p.h) },
            { n: -cos, pts: [c0, c1, r0], t: 0.3 },
            { n: cos, pts: [c3, c2, r1], t: 0.3 },
          ]
        : [
            { n: -cos, pts: [c0, c1, r1, r0], t: slope(-sin, -cos), u: p.w, v: Math.hypot(p.d / 2, p.h) },
            { n: cos, pts: [c3, c2, r1, r0], t: slope(sin, cos), u: p.w, v: Math.hypot(p.d / 2, p.h) },
            { n: sin, pts: [c0, c3, r0], t: 0.3 },
            { n: -sin, pts: [c1, c2, r1], t: 0.3 },
          ];
      for (const f of faces.sort((a, b) => a.n - b.n)) {
        fill(f.pts, sideTone(look, main, f.t), f.t < 0, f.u, f.v);
        if (!look.ink) continue;
        pen(ctx, look, main, s);
        ctx.stroke();
      }
      continue;
    }
    const glow = p.glow && look.daylight < 0.5;
    if (p.glass) ctx.save();
    if (p.glass) ctx.globalAlpha *= p.glass === true ? 0.28 : p.glass;
    if (rise > 0.4) {
      // Up to two sides face the viewer.
      for (const [i, j, n, uLen] of [
        [0, 1, -totCos, p.w],
        [1, 2, -totSin, p.d],
        [2, 3, totCos, p.w],
        [3, 0, totSin, p.d],
      ] as const)
        if (n > 0.001)
          fill(
            [corner[i]!, corner[j]!, lift(corner[j]!), lift(corner[i]!)],
            glow ? main : sideTone(look, main, step(-0.05 - 0.13 * (1 - n))),
            !p.glass && n < 0.6,
            uLen,
            p.h,
          );
    }
    const top = corner.map(lift);
    if (p.d * s * kz > 0.4) fill(top, glow || p.h < 0.02 ? main : sideTone(look, main, 0.14), false, p.w, p.d);
    if (p.glass) ctx.restore();
    if (drawn && !p.glass) {
      const by = (k: 0 | 1, sign: number) => corner.reduce((m, c) => ((c[k] - m[k]) * sign > 0 ? c : m));
      const [l, r, f, n] = [by(0, -1), by(0, 1), by(1, -1), by(1, 1)];
      pen(ctx, look, main, s);
      ctx.beginPath();
      // Square on, whole edges are furthest left, right, up and down, so it is simply a box.
      const square = Math.min(Math.abs(totCos), Math.abs(totSin)) < 0.004;
      const [x0, x1, y0, y1] = [l[0], r[0], f[1] - rise, n[1]];
      const around = square
        ? ([
            [x0, y0],
            [x1, y0],
            [x1, y1],
            [x0, y1],
          ] as const)
        : [lift(f), lift(r), r, n, l, lift(l)];
      around.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
      ctx.closePath();
      ctx.stroke();
    }
  }
  if (over.length) paintCrown(ctx, parts, over, x, y, z, yaw, proj, look);
}

/** A soft shadow under something turned. */
export function shadowAt(ctx: CanvasRenderingContext2D, b: { x: number; z: number; w: number; d: number }, proj: Projection2D, sp: Spin): void {
  ctx.save();
  onFloor(ctx, proj, sp);
  ctx.fillStyle = 'rgba(32, 24, 30, 0.2)';
  ctx.beginPath();
  ctx.ellipse(b.x + 0.05, b.z + b.d * 0.08, b.w / 2 + 0.08, b.d / 2 + 0.05, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** One building, tree or bench while the view swings. */
export function paintObjectSpun(ctx: CanvasRenderingContext2D, o: OutdoorObject, proj: Projection2D, look: PaintLook, sp: Spin): void {
  const at = spun(sp, o.x, o.z);
  if (o.afloat) {
    // Nothing under it for a shadow to fall on.
  } else if (o.kind === 'building') {
    ctx.save();
    onFloor(ctx, proj, sp);
    ctx.fillStyle = 'rgba(32, 24, 30, 0.2)';
    ctx.fillRect(o.x - o.w / 2 + 0.2, o.z - o.d / 2, o.w + 0.5, o.d + 0.6);
    ctx.restore();
  } else if (isTree(o)) crownShadow(ctx, o, at, proj);
  else if (o.kind !== 'grass' && o.kind !== 'flowers') shadowAt(ctx, o, proj, sp);
  paintPartsAt(ctx, o.parts, at.x, 0, at.z, sp.a, proj, look);
  const sign = o.label && o.kind === 'building' ? boardOf(o.parts) : undefined;
  if (!sign) return;
  // The wall it hangs on, and how squarely that faces the viewer.
  const flat = Math.abs(sign.x) / o.w > Math.abs(sign.z) / o.d;
  const [nx, nz] = flat ? [Math.sign(sign.x), 0] : [0, Math.sign(sign.z) || 1];
  const facing = nz * sp.cos - nx * sp.sin;
  if (facing < 0.08) return;
  const c = spun(sp, o.x + sign.x + (nx * sign.w) / 2, o.z + sign.z + (nz * sign.d) / 2);
  const long = flat ? sign.d : sign.w;
  ctx.save();
  // Along the sign as you read it, left to right.
  const [rx, rz] = [nz * sp.cos - nx * sp.sin, -(nx * sp.cos + nz * sp.sin)];
  ctx.transform(rx, rz * proj.kz, 0, 1, px(proj, c.x), py(proj, sign.y + sign.h / 2, c.z));
  ctx.globalAlpha *= Math.min(1, facing * 3);
  ctx.fillStyle = '#fff3d6';
  ctx.font = `700 ${Math.max(8, 0.36 * proj.s * Math.max(0.75, proj.ky)).toFixed(1)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(o.label!, 0, 0, (long - 0.2) * proj.s);
  ctx.restore();
}

/** The ground of the street, in floor metres (overlay slabs sorted by ascending elevation `y`). */
export function paintGroundSpun(ctx: CanvasRenderingContext2D, chunks: readonly OutdoorChunk[], proj: Projection2D, sp: Spin, look: PaintLook): void {
  ctx.save();
  onFloor(ctx, proj, sp);
  const seam = 0.6 / proj.s;
  const paintSlab = (p: PropPart) => {
    ctx.fillStyle = hue(look.style, p.c);
    if (p.s === 'poly' && p.pts) {
      ctx.beginPath();
      p.pts.forEach(([a, b], k) => (k ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
      ctx.fill();
    } else ctx.fillRect(p.x - p.w / 2, p.z - p.d / 2, p.w + seam, p.d + seam);
  };
  for (const c of chunks) {
    if (!c.land && c.ground[0]) paintSlab(c.ground[0]);
  }
  const overlays: PropPart[] = [];
  for (const c of chunks) {
    for (let i = 1; i < c.ground.length; i++) overlays.push(c.ground[i]!);
  }
  overlays.sort((a, b) => a.y - b.y);
  for (const p of overlays) paintSlab(p);
  ctx.restore();
}

const WALLS = [
  { wall: 'back', nx: 0, nz: 1 },
  { wall: 'left', nx: 1, nz: 0 },
  { wall: 'right', nx: -1, nz: 0 },
  { wall: 'front', nx: 0, nz: -1 },
] as const;

/** Floor and walls of a room while the view swings: a wall comes in as it turns to face you and goes as it turns away. */
export function paintRoomSpun(
  ctx: CanvasRenderingContext2D,
  plan: ScenePlan,
  b: WorldAABB,
  proj: Projection2D,
  look: PaintLook,
  sky: { top: string; horizon: string },
  sp: Spin,
): void {
  const { templateKind: k } = plan;
  const theme = dress(plan.theme, look.style);
  const [cx, cz] = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
  const mid = spun(sp, cx, cz);
  const [hw, hd] = [(b.maxX - b.minX) / 2, (b.maxZ - b.minZ) / 2];
  const [ac, as] = [Math.abs(sp.cos), Math.abs(sp.sin)];
  const [ex, ez] = [hw * ac + hd * as, hd * ac + hw * as];
  // The sides open outward toward the viewer, as they do when standing still.
  const flare = 0.68 * ez * Math.min(1, proj.ky);
  const at = (x: number, z: number, y: number): [number, number] => {
    const p = spun(sp, x, z);
    const open = ((p.x - mid.x) / ex) * flare * ((p.z - mid.z + ez) / (2 * ez));
    return [px(proj, p.x + open), py(proj, y, p.z)];
  };
  const path = (pts: readonly [number, number][]) => {
    ctx.beginPath();
    pts.forEach(([a, c], i) => (i ? ctx.lineTo(a, c) : ctx.moveTo(a, c)));
    ctx.closePath();
  };

  ctx.save();
  path([at(b.minX, b.minZ, 0), at(b.maxX, b.minZ, 0), at(b.maxX, b.maxZ, 0), at(b.minX, b.maxZ, 0)]);
  ctx.fillStyle = theme.floorHex;
  ctx.fill();
  ctx.clip();
  onFloor(ctx, proj, sp);
  paintFloor(ctx, plan, b, flare * 1.5, proj, look);
  ctx.restore();

  const dado = isPanelled(theme);
  const seen = WALLS.map((w) => ({ ...w, face: w.nz * sp.cos - w.nx * sp.sin, side: w.nx * sp.cos + w.nz * sp.sin })).filter((w) => w.face > -0.25);
  for (const { wall, face, side } of seen.sort((p, q) => q.face - p.face)) {
    const along = wall === 'back' || wall === 'front';
    const [lo, hi] = along ? [b.minX, b.maxX] : [b.minZ, b.maxZ];
    const fixed = wall === 'back' ? b.minZ : wall === 'front' ? b.maxZ : wall === 'left' ? b.minX : b.maxX;
    const on = (a: number, y: number) => (along ? at(a, fixed, y) : at(fixed, a, y));
    const panel = (a0: number, a1: number, y0: number, y1: number, c: string) => {
      ctx.fillStyle = c;
      path([on(a0, y1), on(a1, y1), on(a1, y0), on(a0, y0)]);
      ctx.fill();
    };
    const full = Math.max(0, face);
    const dim = (front: number, edge: number) => step(front + (edge - front) * (1 - full));
    ctx.save();
    ctx.globalAlpha = Math.min(1, 1 + face * 4);
    panel(lo, hi, 0, WALL_HEIGHT, tone(theme.wallHex, dim(0, side > 0 ? -0.13 : -0.09)));
    {
      const p0 = on(lo, 0);
      const pu = on(lo + 1, 0);
      const pv = on(lo, 1);
      overSurface(
        ctx,
        look.style,
        p0[0],
        p0[1],
        proj.s,
        () => ctx.fill(),
        [pu[0] - p0[0], pu[1] - p0[1], pv[0] - p0[0], pv[1] - p0[1]],
        look.surfaceQuality,
      );
    }
    for (const m of wallMarks(theme, lo, hi, WALL_HEIGHT)) panel(m.a0, m.a1, m.y0, m.y1, tone(m.c, dim(0, side > 0 ? -0.13 : -0.09)));
    if (dado) panel(lo, hi, 0, 0.95, tone(theme.wallHex, k === 'bar' ? dim(-0.22, -0.32) : dim(-0.07, -0.18)));
    if (!theme.bare) panel(lo, hi, 0, 0.13, theme.trimHex);
    const solid = ctx.globalAlpha;
    if (full > 0.02) {
      ctx.globalAlpha = solid * full;
      if (!theme.bare) panel(lo, hi, WALL_HEIGHT - 0.09, WALL_HEIGHT, theme.trimHex);
      if (dado) panel(lo, hi, 0.94, 0.99, theme.trimHex);
      if (dado && k !== 'bathroom' && k !== 'kitchen') {
        ctx.strokeStyle = tone(theme.wallHex, k === 'bar' ? -0.4 : -0.16);
        ctx.lineWidth = 1.2;
        for (let a = lo + 0.08; a + 0.6 < hi; a += 0.68) {
          path([on(a, 0.84), on(a + 0.6, 0.84), on(a + 0.6, 0.24), on(a, 0.24)]);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = solid;
    }
    for (const p of plan.props) {
      if (p.wall !== wall) continue;
      const centre = along ? p.x : p.z;
      const wide = along ? p.w : p.d;
      if (p.kind === 'door') {
        const c = hue(look.style, p.parts.find((q) => q.h > 2 && q.h < 2.1)?.c ?? '#8a5a3c');
        const [a0, a1] = [centre - wide / 2, centre + wide / 2];
        panel(a0 - 0.1, a1 + 0.1, 0, 2.18, theme.trimHex);
        panel(a0, a1, 0, 2.06, tone(c, step(-0.05 * full)));
        const boards = [
          [1.14, 1.88],
          [0.2, 0.92],
        ] as const;
        for (const [lower, upper] of boards) panel(a0 + 0.14, a1 - 0.14, lower, upper, tone(c, step(0.16 - 0.07 * full)));
        if (full < 0.02) continue;
        // Outlines and the knob come in as it turns to face you.
        ctx.globalAlpha = solid * full * full;
        ctx.lineWidth = 1;
        if (look.ink) {
          ctx.strokeStyle = tone(c, -0.5);
          for (const [lower, upper] of [[0, 2.06] as const, ...boards]) {
            const side = lower ? 0.14 : 0;
            path([on(a0 + side, upper), on(a1 - side, upper), on(a1 - side, lower), on(a0 + side, lower)]);
            ctx.stroke();
          }
        }
        ctx.fillStyle = '#e3bd5b';
        ctx.beginPath();
        ctx.arc(...on(wall === 'back' || wall === 'right' ? a1 - 0.1 : a0 + 0.1, 0.98 + 0.04), 0.04 * proj.s, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = solid;
        continue;
      }
      const inward = wall === 'back' || wall === 'left' ? 1 : -1;
      const out = (q: PropPart) => (along ? q.z * inward + q.d / 2 : q.x * inward + q.w / 2);
      for (const q of [...p.parts].sort((m, n) => out(m) - out(n))) {
        const [a, w] = along ? [p.x + q.x, q.w] : [p.z + q.z, q.d];
        panel(a - w / 2, a + w / 2, p.y + q.y, p.y + q.y + q.h, hue(look.style, q.c));
      }
      if (p.kind === 'window' && full > 0.02) {
        ctx.globalAlpha = solid * full;
        const glass = [centre - wide / 2 + 0.07, centre + wide / 2 - 0.07] as const;
        panel(...glass, p.y + 0.07, p.y + 0.6, sky.horizon);
        panel(...glass, p.y + 0.6, p.y + 1.13, sky.top);
        panel(centre - 0.02, centre + 0.02, p.y + 0.07, p.y + 1.13, theme.trimHex);
        ctx.globalAlpha = solid;
      }
    }
    ctx.restore();
  }
}
