import { paintClouds, paintHeavens, paintWindowSky, type HeavenlySky } from '../../lib/world/heavens';
import { SNOW_FROM } from '../../lib/world/skyline';
import { boardOf, rockFaces, shade, type PropPart } from '../../lib/world/prop-parts';
import { CHUNK_METRES, isTree, type OutdoorChunk, type OutdoorObject } from '../../lib/world/open-world';
import { flagstones, floorKind, isPanelled, wallMarks } from '../../lib/world/room-themes';
import { wallHeightOf, type PlacedProp, type ScenePlan } from '../../lib/world/scene-plan';
import { getHazeOrigin, onFloor, paintGroundSpun, paintObjectSpun, paintPartsAt, registerHazeClone, spun, spunBox, type Spin } from './paint-spin-2d';
import { perfProfiler } from '../../lib/perf-profiler';
import { leafyRing, paintCrown, paintLimb, paintSoft, type SoftAt } from './paint-plants-2d';
import { isSoft, type Wind } from '../../lib/world/plants';
import { hazeAt, sunkAt } from './view-2d';
import { landView, paintLand } from './paint-land-2d';
import { quarter, turnBounds, turnPoint, type QuarterTurn } from '../../lib/world/view-turn';
import type { WorldAABB } from '../../lib/world/world-interfaces';
import { dress, hue, recolour, type WorldStyle } from '../../lib/world/world-style';
import { overDots, overSurface, skyDots } from './surface-2d';

/**
 * Draws the shared world parts on a 2D canvas. Floors recede straight up the screen: `kz` is how much depth shows
 * and `ky` how much height, so one painter covers the side view (mostly height) and the top-down view (mostly floor).
 */
export interface Projection2D {
  /** Pixels per metre. */
  s: number;
  ox: number;
  oy: number;
  kz: number;
  ky: number;
}

export const px = (p: Projection2D, x: number) => p.ox + x * p.s;
export const py = (p: Projection2D, y: number, z: number) => p.oy + z * p.s * p.kz - y * p.s * p.ky;
/** Canvas pixel back to a floor position. */
export const unproject = (p: Projection2D, sx: number, sy: number) => ({ x: (sx - p.ox) / p.s, z: (sy - p.oy) / (p.s * p.kz) });

/** The same view for things standing `h` metres up. */
export const raised = (p: Projection2D, h: number): Projection2D => (h ? { ...p, oy: p.oy - h * p.s * p.ky } : p);

export interface PaintLook {
  ink: string | null;
  /** 0 = night, 1 = midday. */
  daylight: number;
  /** What the art style makes of the world. Without one, things keep their own colours. */
  style?: WorldStyle;
  /** What the air is doing to leaves and grass. Without it nothing stirs. */
  wind?: Wind;
  /** Surface texture rendering quality override. */
  surfaceQuality?: 'off' | 'near' | 'full';
}

/** Take up the style's pen for a line round something of this colour. `s` is pixels per metre. */
export function pen(ctx: CanvasRenderingContext2D, look: PaintLook, c: string, s: number): void {
  const p = look.style?.pen;
  ctx.strokeStyle = p?.color ?? tone(c, -(p?.dark ?? 0.5));
  ctx.lineWidth = p && p.width !== 1 ? Math.max(0.8, p.width * Math.min(1.5, Math.max(0.55, s / 90))) : 1;
}
/** A side of something: lighter or darker, by as much as the style has between light and shade. */
export const sideTone = (look: PaintLook, c: string, amount: number): string =>
  tone(c, look.style && look.style.shade !== 1 ? Math.round(Math.max(-0.7, Math.min(0.7, amount * look.style.shade)) * 50) / 50 : amount);
/** A face this big, in pixels, shows how it was painted. */
export const SHOWS_PAINT = 26;

const tones = new Map<string, string>();
export function tone(hex: string, amount: number): string {
  const key = `${hex}${amount}`;
  let v = tones.get(key);
  if (!v) {
    if (tones.size > 4000) tones.clear();
    tones.set(key, (v = shade(hex, amount)));
  }
  return v;
}

/**
 * Blocks that go right round another, like the footing of a wall or a band about a chimney. Drawn whole, the one inside
 * could only be in front of all of it or behind all of it, so it is cut where the other goes round it.
 */
export function unnested(parts: readonly PropPart[]): readonly PropPart[] {
  const E = 0.012;
  const boxes = parts.filter((p) => p.s === 'box' && !p.glow && !p.yaw);
  const round = (a: PropPart, b: PropPart) =>
    a !== b &&
    a.h > E &&
    Math.abs(a.x - b.x) <= (a.w - b.w) / 2 + 0.001 &&
    Math.abs(a.z - b.z) <= (a.d - b.d) / 2 + 0.001 &&
    (a.w > b.w + 0.001 || a.d > b.d + 0.001) &&
    a.y + a.h > b.y + E &&
    a.y < b.y + b.h - E;
  let cut = false;
  const out = parts.flatMap((p) => {
    const bands = p.s === 'box' && !p.glow && !p.yaw && p.h > 0.3 ? boxes.filter((a) => round(a, p)) : [];
    if (!bands.length) return p;
    cut = true;
    let left = [[p.y, p.y + p.h] as const];
    for (const a of bands)
      left = left.flatMap(([y0, y1]) => [[y0, Math.min(y1, a.y)] as const, [Math.max(y0, a.y + a.h), y1] as const].filter(([u, v]) => v - u > E));
    return left.map(([y0, y1]) => ({ ...p, y: y0, h: y1 - y0 }));
  });
  return cut ? out : parts;
}

class MinIdxHeap {
  private readonly data: Int32Array;
  size = 0;
  constructor(cap: number) {
    this.data = new Int32Array(cap);
  }
  push(idx: number): void {
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      const pv = this.data[p]!;
      if (pv <= idx) break;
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
      const half = this.size >> 1;
      while (i < half) {
        let c = (i << 1) + 1;
        let cv = this.data[c]!;
        const r = c + 1;
        if (r < this.size && this.data[r]! < cv) {
          c = r;
          cv = this.data[r]!;
        }
        if (last <= cv) break;
        this.data[i] = cv;
        i = c;
      }
      this.data[i] = last;
    }
    return top;
  }
}

function paintOrderIndices(flat: readonly PropPart[], E: number): Int32Array {
  const n = flat.length;
  const result = new Int32Array(n);
  if (n <= 1) {
    if (n === 1) result[0] = 0;
    return result;
  }
  const minX = new Float64Array(n);
  const maxX = new Float64Array(n);
  const minY = new Float64Array(n);
  const maxY = new Float64Array(n);
  const minZ = new Float64Array(n);
  const maxZ = new Float64Array(n);
  const depths = new Float64Array(n);
  const baseOrder = new Int32Array(n);
  for (let i = 0; i < n; i++) baseOrder[i] = i;
  baseOrder.sort((ia, ib) => {
    const a = flat[ia]!;
    const b = flat[ib]!;
    return a.z + a.d / 2 - (b.z + b.d / 2) || a.y - b.y || ia - ib;
  });
  for (let k = 0; k < n; k++) {
    const p = flat[baseOrder[k]!]!;
    const pyaw = p.yaw ?? 0;
    const hw = pyaw ? (p.w * Math.abs(Math.cos(pyaw)) + p.d * Math.abs(Math.sin(pyaw))) * 0.5 : p.w * 0.5;
    const hd = pyaw ? (p.d * Math.abs(Math.cos(pyaw)) + p.w * Math.abs(Math.sin(pyaw))) * 0.5 : p.d * 0.5;
    minX[k] = p.x - hw;
    maxX[k] = p.x + hw;
    minY[k] = p.y;
    maxY[k] = p.y + p.h;
    minZ[k] = p.z - hd;
    maxZ[k] = p.z + hd;
    depths[k] = hd * 2;
  }
  const waits = new Int32Array(n);
  const after: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    const mxi = minX[i]!;
    const xxi = maxX[i]!;
    const myi = minY[i]!;
    const xyi = maxY[i]!;
    const mzi = minZ[i]!;
    const xzi = maxZ[i]!;
    const di = depths[i]!;
    for (let j = i + 1; j < n; j++) {
      // Only X-overlapping pairs can constrain each other.
      if (mxi >= maxX[j]! || minX[j]! >= xxi) continue;
      const mxj = minY[j]!;
      const xyj = maxY[j]!;
      const mzj = minZ[j]!;
      const xzj = maxZ[j]!;
      const dj = depths[j]!;
      const iBehind = xzi <= mzj + E;
      const jBehind = xzj <= mzi + E;
      const iUnder = xyi <= mxj + E;
      const jUnder = xyj <= myi + E;
      let iBeforeJ = false;
      let jBeforeI = false;
      if (iBehind || iUnder || jBehind || jUnder) {
        iBeforeJ = (iBehind || iUnder) && !(jBehind || jUnder);
        jBeforeI = (jBehind || jUnder) && !(iBehind || iUnder);
      } else if (Math.abs(mzi - mzj) < E) {
        if (di < dj - 0.001 && dj < 1) iBeforeJ = true;
        else if (dj < di - 0.001 && di < 1) jBeforeI = true;
      }
      if (iBeforeJ) {
        after[i]!.push(j);
        waits[j]!++;
      } else if (jBeforeI) {
        after[j]!.push(i);
        waits[i]!++;
      }
    }
  }
  const done = new Uint8Array(n);
  const heap = new MinIdxHeap(n);
  for (let i = 0; i < n; i++) if (waits[i] === 0) heap.push(i);
  let outIdx = 0;
  let scan = 0;
  while (outIdx < n) {
    let pick: number;
    if (heap.size > 0) {
      pick = heap.pop();
    } else {
      // Cycle fallback: pick earliest unemitted item in far-to-near order.
      while (scan < n && done[scan]) scan++;
      pick = scan;
    }
    if (done[pick]) continue;
    done[pick] = 1;
    result[outIdx++] = baseOrder[pick]!;
    const adj = after[pick]!;
    for (let k = 0; k < adj.length; k++) {
      const j = adj[k]!;
      if (--waits[j] === 0 && !done[j]) heap.push(j);
    }
  }
  return result;
}

const ordered = new WeakMap<readonly PropPart[], PropPart[]>();
const orderedPerms = new WeakMap<readonly PropPart[], Int32Array>();
const orderedSquareDone = new WeakSet<readonly PropPart[]>();
/** Order parts so anything behind or underneath another is painted first. */
export function paintOrder(parts: readonly PropPart[]): PropPart[] {
  if (orderedSquareDone.has(parts)) {
    perfProfiler.count('orderCacheHits', 1);
    return parts as PropPart[];
  }
  const info = getHazeOrigin(parts);
  const canonical = (info?.root as readonly PropPart[] | undefined) ?? parts;
  if (canonical === parts) {
    const cached = ordered.get(parts);
    if (cached) {
      perfProfiler.count('orderCacheHits', 1);
      return cached;
    }
    perfProfiler.count('orderCacheMisses', 1);
    const E = parts.every((p) => Math.abs(p.x) + p.w / 2 < 0.31 && Math.abs(p.z) + p.d / 2 < 0.31) ? 0.0005 : 0.012;
    const flat = unnested(parts);
    const perm = paintOrderIndices(flat, E);
    const out = new Array<PropPart>(perm.length);
    for (let i = 0; i < perm.length; i++) out[i] = flat[perm[i]!]!;
    ordered.set(parts, out);
    orderedSquareDone.add(out);
    if (flat.length === parts.length) orderedPerms.set(parts, perm);
    return out;
  }
  // Haze-tinted clone: reuse canonical ordered list / permutation instead of re-sorting!
  const canonList = ordered.get(canonical);
  if (canonList && info?.haze && canonList.length !== parts.length) {
    perfProfiler.count('orderCacheHits', 1);
    const hazedList = inHaze(canonList, info.haze.air, info.haze.step);
    orderedSquareDone.add(hazedList);
    return hazedList;
  }
  let perm = orderedPerms.get(canonical);
  if (!perm) {
    if (canonList && info?.haze) {
      perfProfiler.count('orderCacheHits', 1);
      const hazedList = inHaze(canonList, info.haze.air, info.haze.step);
      orderedSquareDone.add(hazedList);
      return hazedList;
    }
    const E = canonical.every((p) => Math.abs(p.x) + p.w / 2 < 0.31 && Math.abs(p.z) + p.d / 2 < 0.31) ? 0.0005 : 0.012;
    const flat = unnested(canonical);
    perm = paintOrderIndices(flat, E);
    if (flat.length === canonical.length) orderedPerms.set(canonical, perm);
    perfProfiler.count('orderCacheMisses', 1);
  } else {
    perfProfiler.count('orderCacheHits', 1);
  }
  if (perm.length === parts.length) {
    let out = ordered.get(parts);
    if (!out) {
      out = new Array<PropPart>(perm.length);
      for (let i = 0; i < perm.length; i++) out[i] = parts[perm[i]!]!;
      ordered.set(parts, out);
      orderedSquareDone.add(out);
    }
    return out;
  }
  let out = ordered.get(parts);
  if (!out) {
    const E = parts.every((p) => Math.abs(p.x) + p.w / 2 < 0.31 && Math.abs(p.z) + p.d / 2 < 0.31) ? 0.0005 : 0.012;
    const flat = unnested(parts);
    const p2 = paintOrderIndices(flat, E);
    out = new Array<PropPart>(p2.length);
    for (let i = 0; i < p2.length; i++) out[i] = flat[p2[i]!]!;
    ordered.set(parts, out);
    orderedSquareDone.add(out);
  }
  return out;
}

export function paintParts(
  ctx: CanvasRenderingContext2D,
  parts: readonly PropPart[],
  x: number,
  y: number,
  z: number,
  proj: Projection2D,
  look: PaintLook,
): void {
  ctx.lineJoin = 'round';
  const over: SoftAt[] = [];
  for (const p of paintOrder(parts))
    if (p.over) over.push({ p, x: x + p.x, y: y + p.y, z: z + p.z });
    else paintPart(ctx, p, x + p.x, y + p.y, z + p.z, proj, look, x, z);
  if (over.length) paintCrown(ctx, parts, over, x, y, z, 0, proj, look);
}

/** What a piece of furniture is made of, in a few strokes: streaks of wood, a gleam on metal or china, a vein in stone. */
function paintFinish(ctx: CanvasRenderingContext2D, p: PropPart, x: number, y: number, w: number, h: number, main: string, up: boolean): void {
  const long = Math.max(w, h);
  const thin = Math.min(w, h);
  if (long < 16 || thin < 4) return;
  const streak = (at: number, from: number, to: number) => {
    ctx.moveTo(up ? x + w * at : x + w * from, up ? y + h * from : y + h * at);
    ctx.lineTo(up ? x + w * at : x + w * to, up ? y + h * to : y + h * at);
  };
  ctx.save();
  ctx.lineWidth = 1;
  ctx.beginPath();
  if (p.finish === 'grain') {
    ctx.globalAlpha *= 0.4;
    ctx.strokeStyle = tone(main, -0.2);
    const n = Math.min(4, Math.max(1, Math.floor(thin / 7)));
    for (let i = 0; i < n; i++) streak((i + 0.5) / n, 0.06 + ((i * 0.37) % 0.3), 0.96 - ((i * 0.23) % 0.28));
    ctx.stroke();
  } else if (p.finish === 'marble') {
    ctx.globalAlpha *= 0.4;
    ctx.strokeStyle = tone(main, -0.24);
    ctx.moveTo(x + w * 0.12, y + h * 0.9);
    ctx.lineTo(x + w * 0.38, y + h * 0.42);
    ctx.lineTo(x + w * 0.62, y + h * 0.56);
    ctx.lineTo(x + w * 0.84, y + h * 0.1);
    ctx.stroke();
  } else if (p.finish === 'metal' || p.finish === 'glaze' || p.finish === 'leather') {
    ctx.globalAlpha *= p.finish === 'metal' ? 0.5 : 0.35;
    ctx.fillStyle = tone(main, 0.4);
    const band = Math.max(1, thin * (p.finish === 'leather' ? 0.1 : 0.16));
    if (up) ctx.fillRect(x + w * 0.22, y + h * 0.05, band, h * 0.9);
    else ctx.fillRect(x + w * 0.05, y + h * 0.2, w * 0.9, band);
  } else if (p.finish === 'weave' && thin > 14) {
    ctx.globalAlpha *= 0.16;
    ctx.strokeStyle = tone(main, -0.3);
    const n = Math.min(14, Math.floor(h / 5));
    for (let i = 1; i < n; i++) {
      ctx.moveTo(x + 1, y + (h * i) / n);
      ctx.lineTo(x + w - 1, y + (h * i) / n);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** One part, square on, with its own centre at (x, base, z). Outlines in `pts` count from (ox, oz). */
export function paintPart(
  ctx: CanvasRenderingContext2D,
  p: PropPart,
  x: number,
  base: number,
  z: number,
  proj: Projection2D,
  look: PaintLook,
  ox = x,
  oz = z,
): void {
  const { s, ky, kz } = proj;
  if (isSoft(p)) return paintSoft(ctx, [{ p, x, y: base, z }], proj, look);
  if (p.s === 'limb') {
    const [dx, dz] = p.lean ?? [0, 0];
    return paintLimb(ctx, [px(proj, x), py(proj, base, z)], [px(proj, x + dx), py(proj, base + p.h, z + dz)], p, s, look);
  }
  if (p.yaw && (p.s === 'ball' || p.s === 'cyl')) return paintPartsAt(ctx, [{ ...p, x: 0, y: 0, z: 0 }], x, base, z, 0, proj, look);
  {
    const cx = px(proj, x);
    const zf = z + p.d / 2;
    const w = p.w * s;
    const rise = p.h * s * ky;
    const deep = p.d * s * kz;
    const bottom = py(proj, base, zf);
    const glow = p.glow && look.daylight < 0.5;
    const main = hue(look.style, p.c);
    const outline = look.ink && !p.glow && w > 5 && rise + deep > 5;
    ctx.fillStyle = glow ? main : sideTone(look, main, -0.05);
    if (p.s === 'poly' && p.pts) {
      ctx.fillStyle = main;
      ctx.beginPath();
      p.pts.forEach(([a, b], i) => (i ? ctx.lineTo(px(proj, ox + a), py(proj, base, oz + b)) : ctx.moveTo(px(proj, ox + a), py(proj, base, oz + b))));
      ctx.fill();
      return;
    }
    if (p.s === 'rock') {
      paintRock(ctx, p, (a, b, up) => [px(proj, x + a), py(proj, base + up, z + b)], look);
      return;
    }
    if (p.s === 'box') {
      if (p.yaw || p.top || p.lean) {
        paintPartsAt(ctx, [{ ...p, x: 0, y: 0, z: 0 }], x, base, z, 0, proj, look);
        return;
      }
      const face = (y: number, h: number, originY: number, basis: readonly [number, number, number, number]) => {
        const draw = () => ctx.fillRect(cx - w / 2, y, w, h + 0.3);
        draw();
        if (!glow && !p.glass && w > SHOWS_PAINT && h > SHOWS_PAINT)
          overSurface(ctx, look.style, cx - w / 2, originY, s, draw, basis, look.surfaceQuality);
      };
      if (p.glass) ctx.save();
      if (p.glass) ctx.globalAlpha *= 0.28;
      if (rise > 0.4) face(bottom - rise, rise, bottom, [s, 0, 0, -s * ky]);
      if (deep > 0.4) {
        ctx.fillStyle = glow ? main : p.h < 0.02 ? main : sideTone(look, main, 0.14);
        face(bottom - rise - deep, deep, bottom - rise - deep, [s, 0, 0, s * kz]);
      }
      if (p.glass) ctx.restore();
      if (p.finish && !glow && !p.glass) {
        const up = p.h > p.w;
        if (rise > 4) paintFinish(ctx, p, cx - w / 2, bottom - rise, w, rise, main, up);
        if (deep > 4) paintFinish(ctx, p, cx - w / 2, bottom - rise - deep, w, deep, main, p.d > p.w);
      }
      if (outline && !p.glass) {
        pen(ctx, look, main, s);
        ctx.strokeRect(cx - w / 2, bottom - rise - deep, w, rise + deep);
      }
    } else if (p.s === 'gable' && p.across) {
      // Seen from the end: a triangle, with the two slopes running away behind it.
      const top = py(proj, base + p.h, zf);
      const back = p.d * s * kz;
      const face = (pts: [number, number][], fill: string) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        pts.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
        ctx.closePath();
        ctx.fill();
        overSurface(ctx, look.style, cx, bottom, s, () => ctx.fill(), undefined, look.surfaceQuality);
        if (look.ink) {
          pen(ctx, look, main, s);
          ctx.stroke();
        }
      };
      for (const [side, light] of [
        [-1, 0.14],
        [1, -0.06],
      ] as const)
        face(
          [
            [cx + (side * w) / 2, bottom],
            [cx, top],
            [cx, top - back],
            [cx + (side * w) / 2, bottom - back],
          ],
          sideTone(look, main, light),
        );
      face(
        [
          [cx - w / 2, bottom],
          [cx, top],
          [cx + w / 2, bottom],
        ],
        tone(main, 0.3),
      );
    } else if (p.s === 'gable') {
      // The near slope runs from the eave up to the ridge
      ctx.fillStyle = main;
      const ridge = py(proj, base + p.h, z);
      const back = py(proj, base, z - p.d / 2);
      if (back < ridge) {
        ctx.fillStyle = sideTone(look, main, 0.16);
        ctx.fillRect(cx - w / 2, back, w, ridge - back);
        ctx.fillStyle = main;
      }
      const slope = () => ctx.fillRect(cx - w / 2, ridge, w, bottom - ridge);
      slope();
      overSurface(ctx, look.style, cx, bottom, s, slope, undefined, look.surfaceQuality);
      ctx.strokeStyle = tone(main, -0.22);
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 1; i < 5; i++) {
        const yy = ridge + ((bottom - ridge) * i) / 5;
        ctx.moveTo(cx - w / 2, yy);
        ctx.lineTo(cx + w / 2, yy);
      }
      ctx.stroke();
      if (look.ink) {
        pen(ctx, look, main, s);
        ctx.strokeRect(cx - w / 2, ridge, w, bottom - ridge);
      }
    } else if (p.s === 'cyl') {
      const t = p.taper ?? 1;
      const mid = py(proj, base, z);
      const ry = Math.max(0.6, deep / 2);
      ctx.beginPath();
      ctx.moveTo(cx - w / 2, mid);
      ctx.ellipse(cx, mid, w / 2, ry, 0, Math.PI, 0, true);
      ctx.lineTo(cx + (w * t) / 2, mid - rise);
      ctx.lineTo(cx - (w * t) / 2, mid - rise);
      ctx.closePath();
      ctx.fill();
      if (outline) {
        pen(ctx, look, main, s);
        ctx.stroke();
      }
      ctx.fillStyle = glow ? main : sideTone(look, main, 0.16);
      ctx.beginPath();
      ctx.ellipse(cx, mid - rise, (w * t) / 2, ry * t, 0, 0, Math.PI * 2);
      ctx.fill();
      if (outline) ctx.stroke();
    } else {
      const ry = (rise + deep) / 2 / Math.max(1, Math.hypot(ky, kz));
      const mid = py(proj, base + p.h / 2, z);
      ctx.fillStyle = sideTone(look, main, -0.1);
      ctx.beginPath();
      ctx.ellipse(cx, mid, w / 2, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      if (look.ink) {
        pen(ctx, look, main, s);
        ctx.stroke();
      }
      if (w > SHOWS_PAINT) overDots(ctx, look.style, () => ctx.fill(), 0.34);
      ctx.fillStyle = sideTone(look, main, 0.1);
      ctx.beginPath();
      ctx.ellipse(cx - w * 0.07, mid - ry * 0.14, w * 0.4, ry * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
      if (w > SHOWS_PAINT) {
        ctx.beginPath();
        ctx.ellipse(cx, mid, w / 2, ry, 0, 0, Math.PI * 2);
        overSurface(ctx, look.style, cx, mid, s, () => ctx.fill(), undefined, look.surfaceQuality);
      }
    }
  }
}

/** A rock from any side: `at` puts a point, counted from its own centre and foot, on the canvas. */
export function paintRock(
  ctx: CanvasRenderingContext2D,
  p: PropPart,
  at: (x: number, z: number, up: number) => readonly [number, number],
  look: PaintLook,
  yaw = 0,
): void {
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  const [stone, snow] = [hue(look.style, p.c), p.cap && hue(look.style, p.cap)];
  const seen: { pts: (readonly [number, number])[]; c: string; far: number }[] = [];
  for (const f of rockFaces(p)) {
    const [a, b, c] = f.pts.map((q) => at(q[0], q[2], q[1])) as [readonly [number, number], readonly [number, number], readonly [number, number]];
    // Toward the viewer and up is visible; the light comes from the left.
    const [right, near] = [f.nx * cos + f.nz * sin, f.nz * cos - f.nx * sin];
    if (!f.up && near < -0.05) continue;
    const lit = f.up ? 0.16 : -0.05 - 0.17 * right;
    const mid = f.pts.reduce((m, q) => m + q[2] * cos - q[0] * sin + q[1] * 0.02, 0);
    seen.push({
      pts: [a, b, c],
      c: f.up && snow ? tone(snow, right > 0.2 ? -0.06 : 0) : sideTone(look, stone, Math.round((lit + f.tone) * 25) / 25),
      far: mid,
    });
  }
  ctx.lineWidth = 1;
  const trace = (pts: readonly (readonly [number, number])[]) => {
    ctx.beginPath();
    pts.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
    ctx.closePath();
  };
  if (look.ink) {
    // Drawn wider and first, so only the outside of it is left showing.
    pen(ctx, look, stone, 90);
    ctx.lineWidth = ctx.lineWidth * 2 + 1;
    for (const f of seen) {
      trace(f.pts);
      ctx.stroke();
    }
    ctx.lineWidth = 1;
  }
  for (const f of seen.sort((a, b) => a.far - b.far)) {
    trace(f.pts);
    ctx.fillStyle = ctx.strokeStyle = f.c;
    ctx.fill();
    // Its own colour round the edge hides the hairline between faces.
    ctx.stroke();
  }
}

function groundShadow(ctx: CanvasRenderingContext2D, x: number, z: number, w: number, d: number, proj: Projection2D, look: PaintLook) {
  ctx.fillStyle = 'rgba(32, 24, 30, 0.2)';
  ctx.beginPath();
  ctx.ellipse(
    px(proj, x + 0.05),
    py(proj, 0, z + d * 0.08),
    (w * proj.s) / 2 + proj.s * 0.08,
    Math.max(2, (d * proj.s * proj.kz) / 2 + proj.s * 0.05),
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  overDots(ctx, look.style, () => ctx.fill(), 0.6);
}

export function paintProp(
  ctx: CanvasRenderingContext2D,
  p: Pick<PlacedProp, 'parts' | 'x' | 'y' | 'z' | 'w' | 'd'> & { wall?: string },
  proj: Projection2D,
  look: PaintLook,
): void {
  if (!p.wall && p.y === 0) groundShadow(ctx, p.x, p.z, p.w, p.d, proj, look);
  paintParts(ctx, p.parts, p.x, p.y, p.z, proj, look);
}

/** Screen box around a prop, for pointing at it. */
export function propScreenBox(
  p: Pick<PlacedProp, 'x' | 'y' | 'z' | 'w' | 'd' | 'h'>,
  proj: Projection2D,
): { x: number; y: number; w: number; h: number } {
  const top = py(proj, p.y + p.h, p.z - p.d / 2);
  const bottom = py(proj, p.y, p.z + p.d / 2);
  return { x: px(proj, p.x - p.w / 2), y: top, w: p.w * proj.s, h: bottom - top };
}

/** Boards or tiles and the rug, drawn in floor metres. The boards turn with the room. */
export function paintFloor(ctx: CanvasRenderingContext2D, plan: ScenePlan, b: WorldAABB, beyond: number, proj: Projection2D, look: PaintLook): void {
  const { templateKind: k } = plan;
  const theme = dress(plan.theme, look.style);
  const turned = plan.turned ?? 0;
  const { minX, maxX, minZ, maxZ } = turnBounds(b, quarter(4 - turned));
  // One pixel, along and across.
  const [ix, iz] = turned % 2 ? [1 / (proj.s * proj.kz), 1 / proj.s] : [1 / proj.s, 1 / (proj.s * proj.kz)];
  const [ax, az] = [turnPoint(1, 0, turned), turnPoint(0, 1, turned)];
  ctx.save();
  ctx.transform(ax.x, ax.z, az.x, az.z, 0, 0);
  const from = (lo: number, size: number) => lo - Math.ceil(beyond / size) * size;
  const row = (z: number, size: number) => Math.round((z - minZ) / size);
  const under = floorKind(theme);
  if (under === 'flags') {
    const t = 0.7;
    ctx.fillStyle = tone(theme.floorAccentHex, -0.18);
    ctx.fillRect(minX - beyond, minZ - beyond, maxX - minX + beyond * 2, maxZ - minZ + beyond * 2);
    const over = Math.ceil(beyond / t);
    const wide = [-over, Math.ceil((maxX - minX) / t) + over, -over, Math.ceil((maxZ - minZ) / t) + over] as const;
    for (const f of flagstones(...wide)) {
      ctx.fillStyle = tone(theme.floorHex, f.tone);
      ctx.fillRect(minX + f.x * t + ix, minZ + f.z * t + iz, f.w * t - ix * 2, t - iz * 2);
    }
  } else if (under === 'tiles') {
    const t = k === 'store' ? 0.75 : 0.42;
    for (let z = from(minZ, t); z < maxZ + beyond; z += t)
      for (let x = from(minX, t); x < maxX + beyond; x += t) {
        const odd = (row(z, t) + Math.round((x - minX) / t)) & 1;
        ctx.fillStyle = tone(odd ? theme.floorHex : theme.floorAccentHex, odd ? 0.14 : 0.4);
        ctx.fillRect(x, z, t + ix * 0.5, t + iz * 0.5);
      }
  } else if (under === 'mats') {
    ctx.fillStyle = hue(look.style, '#4b5b42');
    ctx.fillRect(minX - beyond, minZ - beyond, maxX - minX + beyond * 2, maxZ - minZ + beyond * 2);
    for (let z = from(minZ, 0.9); z < maxZ + beyond; z += 0.9) {
      const odd = row(z, 0.9) & 1;
      ctx.fillStyle = tone(theme.floorHex, odd ? 0.1 : 0);
      for (let x = from(minX, 1.8) - odd * 0.9; x < maxX + beyond; x += 1.8) ctx.fillRect(x + ix, z + iz, 1.8 - ix * 2, 0.9 - iz * 2);
    }
  } else if (under === 'earth') {
    // Trodden earth and stone, in flat patches.
    ctx.fillStyle = theme.floorHex;
    ctx.fillRect(minX - beyond, minZ - beyond, maxX - minX + beyond * 2, maxZ - minZ + beyond * 2);
    for (let i = 0; i < 26; i++) {
      const [a, e, r] = [((i * 7919) % 97) / 97, ((i * 104729) % 89) / 89, 0.25 + ((i * 31) % 7) * 0.09];
      ctx.fillStyle = i % 3 ? tone(theme.floorHex, i % 2 ? 0.07 : -0.07) : theme.floorAccentHex;
      ctx.beginPath();
      ctx.ellipse(minX - beyond + a * (maxX - minX + beyond * 2), minZ + e * (maxZ - minZ + beyond), r * 1.5, r * 0.8, (i % 5) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    const board = under === 'rubber' ? 0.8 : 0.2;
    const [x0, long] = [minX - beyond, maxX - minX + beyond * 2];
    for (let z = from(minZ, board); z < maxZ + beyond; z += board) {
      const seed = (Math.abs(row(z, board)) * 7919) % 13;
      ctx.fillStyle = tone(theme.floorHex, (seed % 5) * 0.03 - 0.06);
      ctx.fillRect(x0, z, long, board + iz * 0.5);
      ctx.fillStyle = tone(theme.floorHex, -0.2);
      ctx.fillRect(x0, z, long, iz);
      if (board > iz * 3) for (let x = from(minX, 1.6) + ((seed * 0.37) % 1.6); x < maxX + beyond; x += 1.6) ctx.fillRect(x, z, ix, board);
    }
  }
  overSurface(
    ctx,
    look.style,
    0,
    0,
    1,
    () => ctx.fillRect(minX - beyond, minZ - beyond, maxX - minX + beyond * 2, maxZ - minZ + beyond * 2),
    undefined,
    look.surfaceQuality,
  );
  ctx.restore();
  if (!plan.rug) return;
  const { x, z, w, d } = plan.rug;
  const color = hue(look.style, plan.rug.color);
  for (const [inset, c] of [
    [0, tone(color, 0.45)],
    [0.08, color],
    [0.26, tone(color, 0.18)],
  ] as const) {
    ctx.fillStyle = c;
    ctx.fillRect(x - w / 2 + inset, z - d / 2 + inset, w - inset * 2, d - inset * 2);
  }
}

/** Floor, walls, rug and everything hung on the walls. */
export function paintRoomShell(
  ctx: CanvasRenderingContext2D,
  plan: ScenePlan,
  b: WorldAABB,
  proj: Projection2D,
  look: PaintLook,
  sky: HeavenlySky,
): void {
  const { templateKind: k } = plan;
  const theme = dress(plan.theme, look.style);
  const X = (x: number) => px(proj, x);
  const Y = (y: number, z: number) => py(proj, y, z);
  const { minX, maxX, minZ, maxZ } = b;
  const W = maxX - minX;
  // Side walls open outward like a stage set, so doors on them can be seen from the front.
  const flare = 0.34 * (maxZ - minZ) * Math.min(1, proj.ky);
  const flareAt = (z: number) => (flare * (z - minZ)) / (maxZ - minZ);
  const quad = (pts: [number, number][], fill: string, painted = false) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    pts.forEach(([a, c], i) => (i ? ctx.lineTo(a, c) : ctx.moveTo(a, c)));
    ctx.closePath();
    ctx.fill();
    if (painted) overSurface(ctx, look.style, pts[0]![0], pts[0]![1], proj.s, () => ctx.fill(), undefined, look.surfaceQuality);
  };

  // Floor
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(X(minX), Y(0, minZ));
  ctx.lineTo(X(maxX), Y(0, minZ));
  ctx.lineTo(X(maxX + flare), Y(0, maxZ));
  ctx.lineTo(X(minX - flare), Y(0, maxZ));
  ctx.closePath();
  ctx.fillStyle = theme.floorHex;
  ctx.fill();
  ctx.clip();
  const left = X(minX - flare);
  const width = (W + flare * 2) * proj.s;
  ctx.save();
  ctx.transform(proj.s, 0, 0, proj.s * proj.kz, proj.ox, proj.oy);
  paintFloor(ctx, plan, b, flare, proj, look);
  ctx.restore();
  // Shade where the floor meets the back wall
  const ao = ctx.createLinearGradient(0, Y(0, minZ), 0, Y(0, minZ + 0.9));
  ao.addColorStop(0, 'rgba(38, 26, 32, 0.3)');
  ao.addColorStop(1, 'rgba(38, 26, 32, 0)');
  ctx.fillStyle = ao;
  ctx.fillRect(left, Y(0, minZ), width, 0.9 * proj.s * proj.kz);
  // Daylight falls through the windows
  if (look.daylight > 0.25 && plan.kit !== 'station')
    for (const p of plan.props)
      if (p.kind === 'window' && p.wall === 'back')
        quad(
          [
            [X(p.x - p.w / 2 + 0.1), Y(0, minZ + 0.5)],
            [X(p.x + p.w / 2 - 0.1), Y(0, minZ + 0.5)],
            [X(p.x + p.w / 2 + 0.5), Y(0, minZ + 2.5)],
            [X(p.x - p.w / 2 + 0.3), Y(0, minZ + 2.5)],
          ],
          `rgba(255, 243, 200, ${(0.24 * look.daylight).toFixed(3)})`,
        );
  ctx.restore();

  // Walls
  const H = wallHeightOf(plan);
  const dado = isPanelled(theme);
  ctx.fillStyle = theme.wallHex;
  ctx.fillRect(X(minX), Y(H, minZ), W * proj.s, H * proj.s * proj.ky + 0.5);
  for (const m of wallMarks(theme, minX, maxX, H)) {
    ctx.fillStyle = m.c;
    ctx.fillRect(X(m.a0), Y(m.y1, minZ), (m.a1 - m.a0) * proj.s, (m.y1 - m.y0) * proj.s * proj.ky);
  }
  overSurface(
    ctx,
    look.style,
    X(minX),
    Y(0, minZ),
    proj.s,
    () => ctx.fillRect(X(minX), Y(H, minZ), W * proj.s, H * proj.s * proj.ky),
    undefined,
    look.surfaceQuality,
  );
  if (dado) {
    ctx.fillStyle = tone(theme.wallHex, k === 'bar' ? -0.22 : -0.07);
    ctx.fillRect(X(minX), Y(0.95, minZ), W * proj.s, 0.95 * proj.s * proj.ky);
    ctx.strokeStyle = tone(theme.wallHex, k === 'bar' ? -0.4 : -0.16);
    ctx.lineWidth = 1.2;
    if (k === 'bathroom' || k === 'kitchen') {
      ctx.beginPath();
      for (let y = 0; y < 1.5; y += 0.19) {
        ctx.moveTo(X(minX), Y(y, minZ));
        ctx.lineTo(X(maxX), Y(y, minZ));
      }
      ctx.stroke();
    } else for (let x = minX + 0.08; x + 0.6 < maxX; x += 0.68) ctx.strokeRect(X(x), Y(0.84, minZ), 0.6 * proj.s, 0.6 * proj.s * proj.ky);
  }
  for (const side of [-1, 1]) {
    const edge = side < 0 ? minX : maxX;
    const wx = (z: number) => X(edge + side * flareAt(z));
    quad(
      [
        [wx(minZ), Y(H, minZ)],
        [wx(maxZ), Y(H, maxZ)],
        [wx(maxZ), Y(0, maxZ)],
        [wx(minZ), Y(0, minZ)],
      ],
      tone(theme.wallHex, side < 0 ? -0.13 : -0.09),
      true,
    );
    for (const m of wallMarks(theme, minZ, maxZ, H))
      quad(
        [
          [wx(m.a0), Y(m.y1, m.a0)],
          [wx(m.a1), Y(m.y1, m.a1)],
          [wx(m.a1), Y(m.y0, m.a1)],
          [wx(m.a0), Y(m.y0, m.a0)],
        ],
        tone(m.c, side < 0 ? -0.13 : -0.09),
      );
    if (dado)
      quad(
        [
          [wx(minZ), Y(0.95, minZ)],
          [wx(maxZ), Y(0.95, maxZ)],
          [wx(maxZ), Y(0, maxZ)],
          [wx(minZ), Y(0, minZ)],
        ],
        tone(theme.wallHex, k === 'bar' ? -0.32 : -0.18),
      );
    if (!theme.bare)
      quad(
        [
          [wx(minZ), Y(0.13, minZ)],
          [wx(maxZ), Y(0.13, maxZ)],
          [wx(maxZ), Y(0, maxZ)],
          [wx(minZ), Y(0, minZ)],
        ],
        theme.trimHex,
      );
    for (const p of plan.props) {
      if (p.wall !== (side < 0 ? 'left' : 'right')) continue;
      if (p.kind !== 'door') {
        // Windows and pictures, foreshortened with the wall they hang on; what sticks out further goes on top.
        const out = (q: PropPart) => -side * q.x + q.w / 2;
        for (const q of [...p.parts].sort((a, b) => out(a) - out(b))) {
          const [a, e] = [p.z + q.z - q.d / 2, p.z + q.z + q.d / 2];
          const [lo, hi] = [p.y + q.y, p.y + q.y + q.h];
          // Rocks narrow toward the top.
          const [ta, te] = q.s === 'rock' ? [a + (e - a) * 0.2, e - (e - a) * 0.28] : [a, e];
          quad(
            [
              [wx(ta), Y(hi, ta)],
              [wx(te), Y(hi, te)],
              [wx(e), Y(lo, e)],
              [wx(a), Y(lo, a)],
            ],
            hue(look.style, q.c),
          );
        }
        continue;
      }
      const z0 = p.z - p.d / 2;
      const z1 = p.z + p.d / 2;
      const c = hue(look.style, p.parts.find((q) => q.h > 2 && q.h < 2.1)?.c ?? '#8a5a3c');
      const panel = (a: number, e: number, y0: number, y1: number, fill: string) =>
        quad(
          [
            [wx(a), Y(y1, a)],
            [wx(e), Y(y1, e)],
            [wx(e), Y(y0, e)],
            [wx(a), Y(y0, a)],
          ],
          fill,
        );
      panel(z0 - 0.1, z1 + 0.1, 0, 2.18, theme.trimHex);
      panel(z0, z1, 0, 2.06, c);
      panel(z0 + 0.14, z1 - 0.14, 1.14, 1.88, tone(c, 0.16));
      panel(z0 + 0.14, z1 - 0.14, 0.2, 0.92, tone(c, 0.16));
    }
  }
  if (!theme.bare) {
    ctx.fillStyle = theme.trimHex;
    ctx.fillRect(X(minX), Y(0.13, minZ), W * proj.s, 0.13 * proj.s * proj.ky);
    ctx.fillRect(X(minX), Y(H, minZ), W * proj.s, 0.09 * proj.s * proj.ky);
  }
  if (dado) ctx.fillRect(X(minX), Y(0.99, minZ), W * proj.s, 0.05 * proj.s * proj.ky);

  for (const p of plan.props) {
    if (p.wall !== 'back') continue;
    paintProp(ctx, p, proj, look);
    if (p.kind === 'window') {
      // Sky through the glass, with a hint of rooftops, or of hills
      const gx = X(p.x - p.w / 2 + 0.07);
      const gy = Y(p.y + 1.13, p.z);
      const gw = (p.w - 0.14) * proj.s;
      const gh = 1.06 * proj.s * proj.ky;
      const g = ctx.createLinearGradient(0, gy, 0, gy + gh);
      g.addColorStop(0, sky.top);
      g.addColorStop(1, sky.horizon);
      ctx.fillStyle = g;
      ctx.fillRect(gx, gy, gw, gh);
      if (plan.kit === 'medieval') {
        ctx.fillStyle = 'rgba(96, 124, 104, 0.55)';
        ctx.beginPath();
        ctx.moveTo(gx, gy + gh);
        for (let i = 0; i <= 12; i++) ctx.lineTo(gx + (gw * i) / 12, gy + gh * (0.74 - 0.1 * Math.sin(i * 0.55 + p.x) - 0.04 * Math.sin(i * 1.7)));
        ctx.lineTo(gx + gw, gy + gh);
        ctx.fill();
        // Leaded panes
        ctx.fillStyle = '#3d4046';
        for (const k of [0.27, 0.73]) ctx.fillRect(gx + gw * k - 1, gy, 2, gh);
        for (const k of [0.25, 0.73]) ctx.fillRect(gx, gy + gh * k - 1, gw, 2);
      } else if (plan.kit === 'station' || plan.kit === 'otherworld' || plan.kit === 'lunar' || plan.kit === 'martian' || plan.kit === 'fey') {
        paintWindowSky(ctx, sky, { x: gx, y: gy, w: gw, h: gh, aside: p.x });
      } else ctx.fillStyle = plan.kit === 'ruined' ? 'rgba(84, 88, 78, 0.45)' : 'rgba(70, 82, 110, 0.35)';
      for (const [f, w, h] of plan.kit && plan.kit !== 'sci-fi' && plan.kit !== 'ruined'
        ? []
        : ([
            [0.02, 0.2, 0.3],
            [0.24, 0.16, 0.44],
            [0.42, 0.24, 0.26],
            [0.7, 0.18, 0.5],
            [0.9, 0.1, 0.32],
          ] as const))
        ctx.fillRect(gx + gw * f, gy + gh * (1 - h), gw * w, gh * h);
      if (plan.kit === 'station') {
        // The corners the frame comes across.
        const c = 0.16 * proj.s;
        ctx.fillStyle = '#8793a1';
        for (const [cx, cy, sx, sy] of [
          [gx, gy, 1, 1],
          [gx + gw, gy, -1, 1],
          [gx, gy + gh, 1, -1],
          [gx + gw, gy + gh, -1, -1],
        ] as const) {
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + sx * c, cy);
          ctx.lineTo(cx, cy + sy * c * proj.ky);
          ctx.fill();
        }
        continue;
      }
      ctx.fillStyle = theme.trimHex;
      ctx.fillRect(gx + gw / 2 - 2, gy, 4, gh);
      ctx.fillRect(gx, gy + gh * 0.48, gw, 3);
    }
  }
}

/** How far out the side walls of a room have splayed by `z`, which is what lets them be seen at all. */
export const splayAt = (p: Projection2D, back: number, z: number): number => 0.34 * (z - back) * Math.min(1, p.ky);

/** Keeps the painted floor and walls of a room, which only change with the zoom and the light, instead of repainting them every frame. */
export class RoomShellCache {
  private canvas: HTMLCanvasElement | null = null;
  private plan: ScenePlan | null = null;
  private key = '';
  /** The scale it was painted at, and the one asked for last. */
  private painted = 0;
  private asked = 0;

  paint(ctx: CanvasRenderingContext2D, plan: ScenePlan, b: WorldAABB, proj: Projection2D, look: PaintLook, sky: HeavenlySky, dpr: number): void {
    const flare = 0.34 * (b.maxZ - b.minZ) * Math.min(1, proj.ky);
    const pad = 0.02;
    const x = px(proj, b.minX - flare - pad);
    const y = py(proj, wallHeightOf(plan) + 0.2, b.minZ);
    const w = px(proj, b.maxX + flare + pad) - x;
    const h = py(proj, 0, b.maxZ + pad) - y;
    const key = [proj.ky, proj.kz, dpr, look.ink, look.style?.key, look.daylight.toFixed(2), sky.top, sky.horizon].join();
    const settled = proj.s === this.asked;
    this.asked = proj.s;
    if (plan !== this.plan || key !== this.key || (settled && proj.s !== this.painted)) {
      const W = Math.ceil(w * dpr);
      const H = Math.ceil(h * dpr);
      this.canvas ??= document.createElement('canvas');
      const own = W * H > 9e6 ? null : this.canvas.getContext('2d');
      if (!own) {
        this.key = '';
        paintRoomShell(ctx, plan, b, proj, look, sky);
        return;
      }
      this.canvas.width = W;
      this.canvas.height = H;
      own.setTransform(W / w, 0, 0, H / h, 0, 0);
      paintRoomShell(own, plan, b, { ...proj, ox: proj.ox - x, oy: proj.oy - y }, look, sky);
      Object.assign(this, { plan, key, painted: proj.s });
    }
    // While the zoom is moving the last painting is stretched to fit.
    ctx.drawImage(this.canvas!, x, y, w, h);
  }

  free(): void {
    if (this.canvas) this.canvas.width = this.canvas.height = 0;
    this.canvas = null;
    this.key = '';
  }
}

let shade2d: HTMLCanvasElement | null = null;

/**
 * Somewhere with no light but what is in it. The dark is lifted round each light, so things there show in their own
 * colours. Worked out at a fraction of the size: it has no hard edges.
 */
export function paintDark(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  lamps: readonly { x: number; y: number; r: number; c?: string }[],
  /** Less than 1 on the way out of the dark. */
  amount = 1,
): void {
  const K = 8;
  shade2d ??= document.createElement('canvas');
  const [W, H] = [Math.ceil(w / K), Math.ceil(h / K)];
  if (shade2d.width !== W || shade2d.height !== H) Object.assign(shade2d, { width: W, height: H });
  const d = shade2d.getContext('2d');
  if (!d) return;
  d.globalCompositeOperation = 'copy';
  d.fillStyle = 'rgba(12, 11, 26, 0.86)';
  d.fillRect(0, 0, W, H);
  const pool = (on: CanvasRenderingContext2D, x: number, y: number, r: number, stops: readonly (readonly [number, string])[]) => {
    const g = on.createRadialGradient(x, y, 0, x, y, r);
    for (const [at, c] of stops) g.addColorStop(at, c);
    on.fillStyle = g;
    on.fillRect(x - r, y - r, r * 2, r * 2);
  };
  d.globalCompositeOperation = 'destination-out';
  for (const l of lamps)
    pool(d, l.x / K, l.y / K, l.r / K, [
      [0, 'rgba(0, 0, 0, 0.95)'],
      [0.45, 'rgba(0, 0, 0, 0.66)'],
      [1, 'rgba(0, 0, 0, 0)'],
    ]);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.globalAlpha = amount;
  ctx.drawImage(shade2d, 0, 0, w, h);
  // A breath of the light's own colour.
  ctx.globalCompositeOperation = 'lighter';
  for (const l of lamps) {
    const c = l.c ?? '255, 196, 110';
    pool(ctx, l.x, l.y, l.r, [
      [0, `rgba(${c}, ${l.c ? 0.17 : 0.07})`],
      [1, `rgba(${c}, 0)`],
    ]);
  }
  ctx.restore();
}

/** 0 by day, 1 in the dead of night: lamps and windows only come into it at dusk. */
/** How dark the night lies over a picture: below 0.03 it can't be seen. */
export const nightOver = (daylight: number, strength: number): number => 0.74 * Math.pow(nightfall(daylight), 1.5) * strength;
export const nightfall = (daylight: number): number => Math.max(0, Math.min(1, (0.55 - daylight) / 0.37));

/** Fade the scene toward night, leaving lamplight pools. */
export function paintNight(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  daylight: number,
  strength: number,
  /** `lies`: the light falls on the ground, this much flatter than it is wide. */
  lamps: readonly { x: number; y: number; r: number; c?: string; lies?: number }[],
): void {
  const dark = nightOver(daylight, strength);
  if (dark < 0.03) return;
  ctx.fillStyle = `rgba(22, 24, 58, ${dark.toFixed(3)})`;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const l of lamps) {
    const g = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
    g.addColorStop(0, `rgba(${l.c ?? '255, 196, 110'}, ${(dark * 0.55).toFixed(3)})`);
    g.addColorStop(1, `rgba(${l.c ?? '255, 196, 110'}, 0)`);
    ctx.save();
    if (l.lies !== undefined) {
      ctx.translate(0, l.y * (1 - l.lies));
      ctx.scale(1, l.lies);
    }
    ctx.fillStyle = g;
    ctx.fillRect(l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
    ctx.restore();
  }
  ctx.restore();
}

/** Sky, skyline and ground. Buildings and street furniture are returned far-to-near, ready to mix with characters. */
/** Mountains on the horizon, in the colour of the sky behind them. `ahead` is a step away from the viewer from `here`. */
function paintFarMountains(
  ctx: CanvasRenderingContext2D,
  far: (way: number) => number,
  horizon: number,
  s: number,
  width: number,
  here: { x: number; z: number },
  ahead: { x: number; z: number },
  skyColour: string,
): void {
  const middle = Math.atan2(ahead.x - here.x, ahead.z - here.z);
  // How many metres of picture stand for the distance: enough for a wide view of them.
  const reach = 26 * s;
  const tops: [number, number, number][] = [];
  let any = false;
  for (let x = -6; x <= width + 6; x += 5) {
    // Going right in the picture is turning clockwise, seen from above.
    const way = middle - Math.atan((x - width / 2) / reach);
    const up = far(way);
    any ||= up > 0;
    tops.push([x, up, way]);
  }
  if (!any) return;
  const [r, g, b] = (skyColour.match(/\d+/g) ?? ['190', '210', '220']).map(Number) as [number, number, number];
  const light = Math.max(r, g, b) / 255;
  const mix = (q: [number, number, number], k: number) =>
    `rgb(${[r, g, b].map((v, i) => Math.round(v + (q[i]! * (0.3 + 0.7 * light) - v) * k)).join(', ')})`;
  const shape = (c: string, low: (t: [number, number, number]) => number) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    tops.forEach((t, i) => (i ? ctx.lineTo(t[0], horizon - t[1] * reach) : ctx.moveTo(t[0], horizon - t[1] * reach)));
    for (const t of [...tops].reverse()) ctx.lineTo(t[0], horizon - low(t) * reach);
    ctx.fill();
  };
  shape(mix([96, 120, 142], 0.52), () => -0.05);
  shape(mix([255, 255, 255], 0.5 * light), (t) => Math.min(t[1], SNOW_FROM + 0.018 * Math.sin(t[2] * 163) + 0.012 * Math.sin(t[2] * 370)));
}

/** One canvas to draw something whole on before letting it fade: parts that overlap would show through each other. */
let sheet: HTMLCanvasElement | null = null;
function fadedWhole(ctx: CanvasRenderingContext2D, draw: (on: CanvasRenderingContext2D) => void): void {
  const { width, height } = ctx.canvas;
  sheet ??= document.createElement('canvas');
  if (sheet.width !== width || sheet.height !== height) [sheet.width, sheet.height] = [width, height];
  const on = sheet.getContext('2d');
  if (!on) return;
  on.setTransform(1, 0, 0, 1, 0, 0);
  on.clearRect(0, 0, width, height);
  on.setTransform(ctx.getTransform());
  draw(on);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(sheet, 0, 0);
  ctx.restore();
}
const BIG_STONE = new Set<string>(['crag', 'cave', 'old-stone', 'rock']);

const GROUND_CACHE_PAD = 192;
const chunkGroundIds = new WeakMap<readonly PropPart[], number>();
let nextGroundId = 1;
function groundIdOf(ground: readonly PropPart[]): number {
  let id = chunkGroundIds.get(ground);
  if (!id) chunkGroundIds.set(ground, (id = nextGroundId++));
  return id;
}

const styleIds = new WeakMap<object, number>();
let nextStyleId = 1;
function styleIdOf(style: WorldStyle | undefined): number {
  if (!style) return 0;
  let id = styleIds.get(style);
  if (!id) styleIds.set(style, (id = nextStyleId++));
  return id;
}

/**
 * Oversized offscreen cache for flat, square-on 2D outdoor ground layers (roads, curbs, sidewalks,
 * plaza geometry, and world-locked surface grain). Sky, clouds, mountains, skyline, and horizon
 * haze remain live so parallax and time-of-day updates stay immediate.
 */
export class GroundLayerCache2D {
  private canvas: HTMLCanvasElement | null = null;
  private key = '';
  private baseOx = 0;
  private baseOy = 0;

  draw(
    ctx: CanvasRenderingContext2D,
    chunks: readonly OutdoorChunk[],
    proj: Projection2D,
    look: PaintLook,
    width: number,
    height: number,
    turn: QuarterTurn,
    depth: number,
    focus: { x: number; z: number },
    under: (x: number, z: number) => { x: number; z: number; chunk?: OutdoorChunk },
    view: ReturnType<typeof landView>,
    hasDeckGround: boolean,
  ): boolean {
    if (typeof document === 'undefined' || width <= 0 || height <= 0) return false;
    const dpr = Math.max(1, ctx.getTransform().a || 1);
    const pad = GROUND_CACHE_PAD;
    const cw = Math.ceil((width + pad * 2) * dpr);
    const ch = Math.ceil((height + pad * 2) * dpr);
    if (cw <= 0 || ch <= 0 || cw > 4096 || ch > 4096) return false;

    const cKey = chunks.map((c) => `${c.cx},${c.cy}:${groundIdOf(c.ground)}`).join(';');
    const key = `${cKey}|${turn}|${proj.s.toFixed(3)}|${proj.kz.toFixed(3)}|${styleIdOf(look.style)}|${look.surfaceQuality ?? ''}|${width}|${height}|${dpr.toFixed(2)}|${hasDeckGround ? 1 : 0}`;
    const dx = proj.ox - this.baseOx;
    const dy = proj.oy - this.baseOy;

    if (this.canvas && this.key === key && Math.abs(dx) <= pad - 4 && Math.abs(dy) <= pad - 4) {
      ctx.drawImage(this.canvas, dx - pad, dy - pad, width + pad * 2, height + pad * 2);
      return true;
    }

    if (!this.canvas) this.canvas = document.createElement('canvas');
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
    }
    const off = this.canvas.getContext('2d');
    if (!off) return false;
    off.setTransform(dpr, 0, 0, dpr, 0, 0);
    off.clearRect(0, 0, width + pad * 2, height + pad * 2);

    const pOff: Projection2D = { ...proj, ox: proj.ox + pad, oy: proj.oy + pad };
    const { x: x0, z: zTop } = unproject(pOff, 0, 0);
    const { x: x1, z: zBottom } = unproject(pOff, width + pad * 2, height + pad * 2);
    const whole = (v: number) => Math.round(v * dpr) / dpr;

    for (const c of chunks) {
      const p = c.ground[0];
      if (!p) continue;
      off.fillStyle = hue(look.style, p.c);
      if (p.s === 'poly' && p.pts) {
        off.beginPath();
        p.pts.forEach(([a, b], k) => (k ? off.lineTo(px(pOff, a), py(pOff, 0, b)) : off.moveTo(px(pOff, a), py(pOff, 0, b))));
        off.fill();
        continue;
      }
      if (p.x + p.w / 2 < x0 || p.x - p.w / 2 > x1 || p.z + p.d / 2 < zTop || p.z - p.d / 2 > zBottom) continue;
      const left = px(pOff, p.x - p.w / 2);
      const top = py(pOff, 0, p.z - p.d / 2);
      const wide = p.w * pOff.s;
      const deep = p.d * pOff.s * pOff.kz;
      if (p.w > 1.5 && p.d > 1.5) off.fillRect(whole(left), whole(top), whole(left + wide) - whole(left), whole(top + deep) - whole(top));
      else off.fillRect(left, top, wide + 0.6, deep + 0.6);
    }
    const overlays: PropPart[] = [];
    for (const c of chunks) {
      for (let i = 1; i < c.ground.length; i++) overlays.push(c.ground[i]!);
    }
    overlays.sort((a, b) => a.y - b.y);
    for (const p of overlays) {
      off.fillStyle = hue(look.style, p.c);
      if (p.s === 'poly' && p.pts) {
        off.beginPath();
        p.pts.forEach(([a, b], k) => (k ? off.lineTo(px(pOff, a), py(pOff, 0, b)) : off.moveTo(px(pOff, a), py(pOff, 0, b))));
        off.fill();
        continue;
      }
      if (p.x + p.w / 2 < x0 || p.x - p.w / 2 > x1 || p.z + p.d / 2 < zTop || p.z - p.d / 2 > zBottom) continue;
      const left = px(pOff, p.x - p.w / 2);
      const top = py(pOff, 0, p.z - p.d / 2);
      const wide = p.w * pOff.s;
      const deep = p.d * pOff.s * pOff.kz;
      if (p.w > 1.5 && p.d > 1.5) off.fillRect(whole(left), whole(top), whole(left + wide) - whole(left), whole(top + deep) - whole(top));
      else off.fillRect(left, top, wide + 0.6, deep + 0.6);
    }
    if (hasDeckGround) {
      off.save();
      const [o, i, j] = [view.y(0, 0, 0), view.y(1, 0, 0), view.y(0, 1, 0)];
      off.transform(view.x(1, 0) - view.x(0, 0), i - o, view.x(0, 1) - view.x(0, 0), j - o, view.x(0, 0) + pad, o + pad);
      const all = depth + (width + pad * 2) / proj.s + 60;
      const mid = under(focus.x, focus.z);
      overSurface(off, look.style, 0, 0, 1, () => off.fillRect(mid.x - all, mid.z - all, all * 2, all * 2), undefined, look.surfaceQuality);
      off.restore();
    }

    this.key = key;
    this.baseOx = proj.ox;
    this.baseOy = proj.oy;
    ctx.drawImage(this.canvas, -pad, -pad, width + pad * 2, height + pad * 2);
    return true;
  }

  dispose(): void {
    if (this.canvas) {
      this.canvas.width = 0;
      this.canvas.height = 0;
      this.canvas = null;
    }
    this.key = '';
  }
}

export function paintStreetGround(
  ctx: CanvasRenderingContext2D,
  chunks: readonly OutdoorChunk[],
  focus: { x: number; z: number },
  proj: Projection2D,
  look: PaintLook,
  sky: HeavenlySky,
  width: number,
  height: number,
  spin: Spin | null = null,
  /** How far the skyline has slid by, in metres. */
  scroll = focus.x,
  turn: QuarterTurn = 0,
  /** How far off the land goes on, in metres. */
  depth = 40,
  /** How high mountains stand in a direction, from `skylineAt`. */
  far?: (way: number) => number,
  /** Also list what lies just past the edge of the land and still shows above it. */
  past = false,
  /** Nothing but water that way: no hills or rooftops stand behind it. */
  sea = false,
  /** For what moves in the sky; `aloft` when somebody is up among the clouds. */
  air: { seconds: number; aloft: boolean; falling: boolean } = { seconds: 0, aloft: false, falling: false },
  /** Optional offscreen cache for flat, square-on outdoor ground layers. */
  groundCache?: GroundLayerCache2D,
): OutdoorObject[] {
  const { x: x0, z: zTop } = unproject(proj, 0, 0);
  const { x: x1, z: zBottom } = unproject(proj, width, height);
  const zFar = focus.z - depth;
  const view = landView(proj, turn, spin);
  const hilly = chunks.filter((c) => c.land);
  /** The part of the map at a spot in the picture's own metres, and where that is in the world. */
  const under = (x: number, z: number) => {
    const flat = spin ? spun({ ...spin, sin: -spin.sin }, x, z) : { x, z };
    const p = turnPoint(flat.x, flat.z, quarter(4 - turn));
    return { ...p, chunk: chunks.find((c) => c.cx === Math.floor(p.x / CHUNK_METRES) && c.cy === Math.floor(p.z / CHUNK_METRES)) };
  };
  const groundAt = (x: number, z: number) => {
    if (!hilly.length) return 0;
    const at = under(x, z);
    return at.chunk?.land?.patch.at(at.x, at.z) ?? 0;
  };
  ctx.save();
  // Tilting down slides the skyline up and out of the picture.
  const horizon = py(proj, 0, zFar);
  const here = under(focus.x, focus.z).chunk;
  /** Past the edge of a deck there is no ground to paint, only what lies beyond it. */
  const adrift = !!here?.deck;
  const [near, ahead] = [under(focus.x, focus.z), under(focus.x, focus.z - 1)];
  const way = Math.atan2(ahead.x - near.x, ahead.z - near.z);
  if (adrift) {
    ctx.fillStyle = sky.top;
    ctx.fillRect(0, 0, width, height);
    paintHeavens(ctx, sky, width, height, horizon > height * 0.12 ? { way, horizon } : { drift: { x: focus.x, y: focus.z } });
  } else if (horizon > -1) {
    const g = ctx.createLinearGradient(0, 0, 0, Math.max(1, horizon));
    g.addColorStop(0, sky.top);
    g.addColorStop(1, sky.horizon);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, horizon + 1);
    skyDots(ctx, look.style, width, horizon);
    paintHeavens(ctx, sky, width, height, { way, horizon, ...(air.falling ? { seconds: air.seconds } : {}) });
    const near = air.aloft ? { s: proj.s, along: scroll, at: (up: number) => py(proj, up, focus.z) } : undefined;
    paintClouds(ctx, sky, width, height, { way, horizon, seconds: air.seconds, near });
    // What lies beyond the land is as big however close you look at what is near.
    const afar = Math.min(proj.s, 26);
    if (far && !sea) paintFarMountains(ctx, far, horizon, afar, width, under(focus.x, focus.z), under(focus.x, focus.z - 1), sky.horizon);
    if (here?.town && !here.old && !sea) {
      // Distant rooftops slide by more slowly than the street
      for (const [rate, tall, alpha] of [
        [0.25, 7, 0.22],
        [0.45, 4.6, 0.38],
      ] as const) {
        // Solid, or the hills behind would show through them.
        ctx.fillStyle = `rgb(${airOf(sky)
          .map((v, i) => Math.round(v + ([58, 72, 104][i]! - v) * alpha))
          .join(', ')})`;
        const step = 5.2 * afar;
        const shift = (scroll * rate * afar) % step;
        const first = Math.floor((scroll * rate * afar) / step);
        for (let i = -1; i * step < width + step; i++) {
          const h = (0.55 + (((((first + i) * 7919) % 11) + 11) % 11) / 20) * tall * afar;
          ctx.fillRect(i * step - shift, horizon - h, step * 0.8, h + 1);
        }
      }
    } else if (!sea) {
      // Out in the country: far hills, the nearer ones wooded. After dark they are the colour of the night air.
      const air = airOf(sky);
      const dusk = 0.85 * Math.max(0, Math.min(1, 1.25 - (air[0]! + air[1]! + air[2]!) / 440));
      for (const [rate, tall, long, c] of [
        [0.12, 2.9, 34, '#93a9b4'],
        [0.3, 1.5, 21, '#7d9a86'],
      ] as const) {
        ctx.fillStyle = hue(look.style, c);
        ctx.beginPath();
        ctx.moveTo(0, horizon + 60);
        for (let x = 0; x <= width + 12; x += 12) {
          const at = (x / afar + scroll * rate) / long;
          ctx.lineTo(
            x,
            horizon - (0.62 + 0.3 * Math.sin(at * 6.1) + 0.22 * Math.sin(at * 14.7 + 2) + (rate > 0.2 ? 0.05 * Math.sin(at * 95) : 0)) * tall * afar,
          );
        }
        ctx.lineTo(width + 12, horizon + 60);
        ctx.fill();
        if (dusk > 0.02) {
          ctx.fillStyle = `rgba(${air.join(', ')}, ${dusk.toFixed(2)})`;
          ctx.fill();
        }
      }
      if (here?.old === 'walls') {
        // Gables and chimneys of the streets behind, with a spire among them.
        const step = 6.4 * afar;
        const slide = scroll * 0.42 * afar;
        const first = Math.floor(slide / step);
        ctx.fillStyle = `rgb(${airOf(sky)
          .map((v, i) => Math.round(v + ([92, 88, 108][i]! - v) * 0.5))
          .join(', ')})`;
        ctx.beginPath();
        for (let i = -1; i * step < width + step; i++) {
          const n = ((((first + i) * 7919) % 11) + 11) % 11;
          const [x, eave] = [i * step - (slide % step), horizon - (1.5 + (n % 4) * 0.35) * afar];
          const peak = eave - (n === 5 ? 6 : 1.6 + (n % 3) * 0.3) * afar;
          const [w, mid] = [step * (n === 5 ? 0.5 : 1.02), x + step * 0.49];
          for (const [k, [a, b]] of (
            [
              [mid - w / 2, horizon + 2],
              [mid - w / 2, eave],
              [mid, peak],
              [mid + w / 2, eave],
              [mid + w / 2, horizon + 2],
            ] as const
          ).entries())
            if (k) ctx.lineTo(a, b);
            else ctx.moveTo(a, b);
        }
        ctx.fill();
      }
    }
    // The ground ends along the far edge, however high it lies there.
    ctx.beginPath();
    ctx.moveTo(-2, height + 2);
    for (let x = -2; x <= width + 26; x += 24) ctx.lineTo(x, py(proj, groundAt(unproject(proj, x, 0).x, zFar), zFar));
    ctx.lineTo(width + 26, height + 2);
    ctx.clip();
  }
  const flat = hilly.length ? chunks.filter((c) => !c.land) : chunks;
  for (const c of hilly) paintLand(ctx, c.land!, 0, view, proj.s, width, height, look.style);
  const dots = ctx.getTransform().a || 1;
  const whole = (v: number) => Math.round(v * dots) / dots;
  const usedGroundCache =
    !spin &&
    !hilly.length &&
    !adrift &&
    !!groundCache?.draw(ctx, flat, proj, look, width, height, turn, depth, focus, under, view, here?.deck?.length !== 0);
  const drawOverlaySlabs = (list: readonly OutdoorChunk[]) => {
    const slabs: PropPart[] = [];
    for (const c of list) {
      for (let i = 1; i < c.ground.length; i++) slabs.push(c.ground[i]!);
    }
    slabs.sort((a, b) => a.y - b.y);
    for (const p of slabs) {
      ctx.fillStyle = hue(look.style, p.c);
      if (p.s === 'poly' && p.pts) {
        ctx.beginPath();
        p.pts.forEach(([a, b], k) => (k ? ctx.lineTo(px(proj, a), py(proj, 0, b)) : ctx.moveTo(px(proj, a), py(proj, 0, b))));
        ctx.fill();
        continue;
      }
      if (p.x + p.w / 2 < x0 || p.x - p.w / 2 > x1 || p.z + p.d / 2 < Math.max(zTop, zFar) || p.z - p.d / 2 > zBottom) continue;
      const [left, top] = [px(proj, p.x - p.w / 2), py(proj, 0, p.z - p.d / 2)];
      const [wide, deep] = [p.w * proj.s, p.d * proj.s * proj.kz];
      if (p.w > 1.5 && p.d > 1.5) ctx.fillRect(whole(left), whole(top), whole(left + wide) - whole(left), whole(top + deep) - whole(top));
      else ctx.fillRect(left, top, wide + 0.6, deep + 0.6);
    }
  };
  if (!usedGroundCache) {
    if (spin) paintGroundSpun(ctx, chunks, proj, spin, look);
    else {
      for (const c of flat) {
        const p = c.ground[0];
        if (!p) continue;
        ctx.fillStyle = hue(look.style, p.c);
        if (p.s === 'poly' && p.pts) {
          ctx.beginPath();
          p.pts.forEach(([a, b], k) => (k ? ctx.lineTo(px(proj, a), py(proj, 0, b)) : ctx.moveTo(px(proj, a), py(proj, 0, b))));
          ctx.fill();
          continue;
        }
        if (p.x + p.w / 2 < x0 || p.x - p.w / 2 > x1 || p.z + p.d / 2 < Math.max(zTop, zFar) || p.z - p.d / 2 > zBottom) continue;
        const [left, top] = [px(proj, p.x - p.w / 2), py(proj, 0, p.z - p.d / 2)];
        const [wide, deep] = [p.w * proj.s, p.d * proj.s * proj.kz];
        if (p.w > 1.5 && p.d > 1.5) ctx.fillRect(whole(left), whole(top), whole(left + wide) - whole(left), whole(top + deep) - whole(top));
        else ctx.fillRect(left, top, wide + 0.6, deep + 0.6);
      }
      drawOverlaySlabs(chunks);
    }
    for (const layer of [1, 2] as const) for (const c of hilly) paintLand(ctx, c.land!, layer, view, proj.s, width, height, look.style);
    // The strokes or the pigment of the ground itself, in the world's own metres so that it stays put.
    ctx.save();
    const [o, i, j] = [view.y(0, 0, 0), view.y(1, 0, 0), view.y(0, 1, 0)];
    ctx.transform(view.x(1, 0) - view.x(0, 0), i - o, view.x(0, 1) - view.x(0, 0), j - o, view.x(0, 0), o);
    const all = depth + width / proj.s + 60;
    const mid = under(focus.x, focus.z);
    if (here?.deck?.length !== 0)
      overSurface(ctx, look.style, 0, 0, 1, () => ctx.fillRect(mid.x - all, mid.z - all, all * 2, all * 2), undefined, look.surfaceQuality);
    ctx.restore();
  }
  if (!adrift && horizon > -height * 0.2) {
    // Distance takes the colour of the sky, so the land has no hard end.
    const [r, g, b] = sky.horizon.match(/\d+/g) ?? [190, 210, 220];
    const low = horizon + (py(proj, 0, focus.z) - horizon) * 0.5;
    const haze = ctx.createLinearGradient(0, horizon, 0, low);
    haze.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${hazeAt(depth, depth)})`);
    haze.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = haze;
    ctx.fillRect(0, horizon - 40 * proj.s * proj.ky, width, low - horizon + 40 * proj.s * proj.ky);
  }
  ctx.restore();

  return chunks
    .flatMap((c) => c.objects)
    .filter((real) => {
      // Too small to make out.
      if (real.h * proj.s < 5) return false;
      const o = spunBox(spin, real);
      const zf = o.z + o.d / 2;
      return !(
        o.x + o.w / 2 + 1 < x0 ||
        o.x - o.w / 2 - 1 > x1 ||
        zf < zFar - (past ? sunkAt(real.h) : 0) ||
        o.z - o.d / 2 > zBottom + ((o.y + o.h) * proj.ky) / proj.kz
      );
    })
    .sort((a, b) => a.z + a.d / 2 - (b.z + b.d / 2));
}

const shades = new WeakMap<readonly PropPart[], number>();
/** The shade under a tree, as wide as what it carries. `at` is where this view has it. */
export function crownShadow(ctx: CanvasRenderingContext2D, o: OutdoorObject, at: { x: number; z: number }, proj: Projection2D): void {
  let wide = shades.get(o.parts);
  if (wide === undefined) shades.set(o.parts, (wide = o.parts.reduce((m, p) => (p.s === 'leaves' ? Math.max(m, Math.abs(p.x) + p.w / 2) : m), 0.5)));
  paintShade(ctx, wide, at, proj);
}
/** A round patch of leafy shade on ground at that height. */
export function paintShade(ctx: CanvasRenderingContext2D, wide: number, at: { x: number; y?: number; z: number }, proj: Projection2D): void {
  const [cx, cy, rx] = [px(proj, at.x), py(proj, at.y ?? 0, at.z), wide * proj.s];
  ctx.fillStyle = 'rgba(32, 24, 44, 0.17)';
  ctx.beginPath();
  leafyRing(ctx, wide * 1000, cx + rx * 0.12, cy + rx * 0.04 * proj.kz, rx * 0.94, rx * 0.86 * proj.kz);
  ctx.fill();
}

/** Whether something stands between the viewer and someone at `who`, both as the view has them before the spin. */
/** Something that only hides your feet can stay as it is. */
const KNEE = 0.5;
/** A house only makes way once it hides you to the waist. */
const WAIST = 0.95;
export function coversSomeone(o: OutdoorObject, who: { x: number; y?: number; z: number }, proj: Projection2D, spin: Spin | null): boolean {
  // From their feet straight toward the viewer: does that line meet the ground this stands on, and how soon?
  // Trees are round, and spread wider than the trunk that blocks the way.
  const round = isTree(o);
  const [me, it] = round ? [spun(spin, who.x, who.z), spun(spin, o.x, o.z)] : [who, o];
  const [dx, dz] = spin && !round ? [-spin.sin, spin.cos] : [0, 1];
  const w = (round ? o.parts.reduce((m, p) => Math.max(m, Math.abs(p.x) * 2 + p.w), 2.6) : o.w) / 2 + 0.15;
  let [from, to] = [0.05, Infinity];
  for (const [at, along, half] of [
    [me.x - it.x, dx, w],
    [me.z - it.z, dz, o.d / 2],
  ] as const) {
    if (Math.abs(along) < 1e-6) {
      if (Math.abs(at) >= half) return false;
      continue;
    }
    const [a, b] = [(-half - at) / along, (half - at) / along];
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  // What is in front stands lower on screen, so it has to be tall enough to reach back up over them.
  if (!(from < to && from * proj.kz < (o.y + o.h - (who.y ?? 0) - KNEE) * proj.ky)) return false;
  if (o.kind !== 'building' || !o.parts.length) return true;
  // A house is not as tall at the eaves as at the ridge: ask whether what stands on that line reaches you.
  const [px0, pz0] = [who.x - o.x, who.z - o.z];
  return o.parts.some((p) => {
    let [a, b] = [0, Infinity];
    for (const [at, along, half] of [
      [px0 - p.x, dx, p.w / 2],
      [pz0 - p.z, dz, p.d / 2],
    ] as const) {
      if (Math.abs(along) < 1e-6) {
        if (Math.abs(at) >= half) return false;
        continue;
      }
      a = Math.max(a, Math.min((-half - at) / along, (half - at) / along));
      b = Math.min(b, Math.max((-half - at) / along, (half - at) / along));
    }
    if (a >= b) return false;
    const reaches = (t: number, h: number) => t * proj.kz < (o.y + p.y + h - (who.y ?? 0) - WAIST) * proj.ky;
    if (p.s !== 'gable') return reaches(a, p.h);
    const ridge = p.across ? [px0 - p.x, dx, p.w / 2] : [pz0 - p.z, dz, p.d / 2];
    const high = (t: number) => p.h * Math.max(0, 1 - Math.abs(ridge[0]! + ridge[1]! * t) / ridge[2]!);
    // Highest where the line crosses the ridge, or at one of its ends.
    const top = Math.abs(ridge[1]!) < 1e-6 ? a : Math.max(a, Math.min(b, -ridge[0]! / ridge[1]!));
    return [a, top, b].some((t) => reaches(t, high(t)));
  });
}

/** Seen side-on, the steps to either side of you that a house may not wall in. */
const ELBOW_ROOM = 2.5;
/** Whether something has to make way: it hides you or, for a house seen square from the side, the next few steps. */
export function inTheWay(o: OutdoorObject, who: { x: number; y?: number; z: number }, proj: Projection2D, spin: Spin | null): boolean {
  if (coversSomeone(o, who, proj, spin)) return true;
  if (spin || o.kind !== 'building' || proj.kz >= 0.5) return false;
  return [-ELBOW_ROOM, ELBOW_ROOM].some((dx) => coversSomeone(o, { ...who, x: who.x + dx }, proj, null));
}

/** One building, tree or bench. `gone` from 0 to 1 makes way for whoever it covers: buildings are lowered to an outline, the rest turns see-through. */
export function paintOutdoorObject(
  ctx: CanvasRenderingContext2D,
  o: OutdoorObject,
  proj: Projection2D,
  look: PaintLook,
  gone = 0,
  spin: Spin | null = null,
  /** How much of a tree is left when it makes way. */
  left = 0.42,
): void {
  if (o.y) proj = raised(proj, o.y);
  ctx.save();
  if (gone > 0 && o.kind === 'building' && !o.afloat) {
    // Cut down to the ground it stands on and a low wall round it, so you and the street stay in view.
    const wall = o.parts.find((q) => q.s === 'box' && Math.max(q.w / o.w, q.d / o.d) > 0.8 && q.h > 2)?.c ?? '#c9b8a4';
    ctx.save();
    onFloor(ctx, proj, spin);
    // Boards, so that it reads as a house with its top off.
    ctx.fillStyle = hue(look.style, '#a5845f');
    ctx.fillRect(o.x - o.w / 2, o.z - o.d / 2, o.w, o.d);
    ctx.fillStyle = 'rgba(70, 46, 28, 0.32)';
    for (let z = o.z - o.d / 2 + 0.55; z < o.z + o.d / 2; z += 0.55) ctx.fillRect(o.x - o.w / 2, z, o.w, 0.035);
    ctx.restore();
    paintPartsAt(ctx, lowWalls(o, wall), spun(spin, o.x, o.z).x, 0, spun(spin, o.x, o.z).z, spin?.a ?? 0, proj, look);
  }
  // A building goes down, solid all the way; a tree or a car stays up and lets you show through.
  const sinks = o.kind === 'building' && !o.afloat;
  if (sinks) proj = { ...proj, ky: proj.ky * (1 - gone) };
  else ctx.globalAlpha *= 1 - (1 - (o.afloat ? 0.2 : left)) * gone;
  if (!sinks || gone < 1) {
    const { laid, rest } = laidOn(o.parts);
    if (laid.length) o = { ...o, parts: rest };
    const draw = (on: CanvasRenderingContext2D) => (spin ? paintObjectSpun(on, o, proj, look, spin) : paintSquareOn(on, o, proj, look));
    if ((BIG_STONE.has(o.kind) || o.afloat) && ctx.globalAlpha < 0.99) fadedWhole(ctx, draw);
    else draw(ctx);
    for (const p of laid) {
      const [rx, up, rz] = p.laid!;
      const near = spun(spin, rx, rz).z;
      // Beyond the ridge, and lower on the canvas than the ridge is: it is on the side nobody sees from here.
      if (near > 0.01 && near * proj.kz < up * proj.ky) continue;
      const at = spun(spin, o.x + p.x, o.z + p.z);
      paintPartsAt(ctx, alone(p), at.x, p.y, at.z, spin?.a ?? 0, proj, look);
    }
  }
  ctx.restore();
}

const laidParts = new WeakMap<readonly PropPart[], { laid: PropPart[]; rest: PropPart[] }>();
/** The parts set into a roof, and all the others. */
function laidOn(parts: PropPart[]): { laid: PropPart[]; rest: PropPart[] } {
  let two = laidParts.get(parts);
  if (!two) {
    const laid = parts.filter((p) => p.laid);
    laidParts.set(parts, (two = { laid, rest: laid.length ? parts.filter((p) => !p.laid) : parts }));
  }
  return two;
}
const singles = new WeakMap<PropPart, PropPart[]>();
/** One part as a thing of its own, about its own middle. */
function alone(p: PropPart): PropPart[] {
  let one = singles.get(p);
  if (!one) singles.set(p, (one = [{ ...p, x: 0, y: 0, z: 0 }]));
  return one;
}

/** How strong the air's tint is, in steps, so that a whole street shares a few colours. */
const HAZE_STEPS = 16;
const fronts = new WeakMap<readonly PropPart[], PropPart[][]>();
/**
 * A house without what is on the back of it: its own walls and roof would be painted over that. `square` also leaves
 * out what lies flat on its side walls, which only shows from an angle.
 */
export function withoutBack(parts: PropPart[], square: boolean): PropPart[] {
  let kept = fronts.get(parts);
  if (!kept) {
    const body = parts.reduce<PropPart | null>((m, p) => (p.s === 'box' && (!m || p.w * p.h * p.d > m.w * m.h * m.d) ? p : m), null);
    const some = body
      ? parts.filter(
          (p) =>
            p === body || p.z + p.d / 2 > body.z - body.d / 2 + 0.12 || p.y + p.h > body.y + body.h || Math.abs(p.x - body.x) + p.w / 2 > body.w / 2,
        )
      : parts;
    const flat = body
      ? some.filter((p) => p === body || p.w > 0.12 || Math.abs(p.x - body.x) < body.w / 2 || Math.abs(p.z - body.z) + p.d / 2 > body.d / 2 + 0.05)
      : some;
    fronts.set(parts, (kept = [some, flat]));
  }
  return kept[square ? 1 : 0]!;
}
const plain = new WeakMap<readonly PropPart[], Map<number, PropPart[]>>();
/** What there is to make out of something from far off: without the bars and trims thinner than a pixel or so. */
export function fromAfar(parts: PropPart[], s: number): PropPart[] {
  const least = s < 8 ? 0.26 : s < 12 ? 0.18 : s < 24 ? 0.13 : 0;
  if (!least || parts.length < 12) return parts;
  let kept = plain.get(parts);
  if (!kept) plain.set(parts, (kept = new Map()));
  let some = kept.get(least);
  // Thin two ways round is a line; thin one way is still a pane or a board.
  if (!some) kept.set(least, (some = parts.filter((p) => p.glow || p.line || [p.w, p.h, p.d].sort((a, b) => b - a)[1]! >= least)));
  return some;
}
/** Kept per strength, since lamps and cars at different distances share one set of parts. */
const hazy = new WeakMap<object, Map<string, unknown>>();
const mixed = new Map<string, string>();
function mixIn(hex: string, sky: readonly number[], k: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const key = `${hex}|${sky.join()}|${k}`;
  let c = mixed.get(key);
  if (!c) {
    if (mixed.size > 6000) mixed.clear();
    const part = (i: number) => {
      const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
      return Math.round(v + (sky[i]! - v) * k)
        .toString(16)
        .padStart(2, '0');
    };
    mixed.set(key, (c = `#${part(0)}${part(1)}${part(2)}`));
  }
  return c;
}
/** The colour of the air at the far edge of the land. */
export const airOf = (sky: { horizon: string }): readonly number[] =>
  (sky.horizon.match(/\d+/g) ?? [190, 210, 220]).slice(0, 3).map((n) => Math.round(+n / 6) * 6);

/**
 * A thing as it looks through `k` (0 to 1) of haze: still solid, but nearer the colour of the sky. Things in the
 * distance are never drawn see-through, or the horizon would show in the middle of a house.
 */
export function inHaze<T extends object>(thing: T, air: readonly number[], k: number): T {
  const step = Math.round(k * HAZE_STEPS) / HAZE_STEPS;
  if (step <= 0) return thing;
  const key = `${air.join()}|${step}`;
  let kept = hazy.get(thing);
  if (!kept) hazy.set(thing, (kept = new Map()));
  const was = kept.get(key);
  if (was) return was as T;
  const it = recolour(thing, (c) => mixIn(c, air, step)) as T;
  registerHazeClone(thing, it, { air, step });
  if (kept.size >= HAZE_STEPS * 2) kept.clear();
  kept.set(key, it);
  return it;
}

const cutDown = new WeakMap<readonly PropPart[], PropPart[]>();
function lowWalls(o: OutdoorObject, c: string): PropPart[] {
  let parts = cutDown.get(o.parts);
  if (!parts) {
    const t = 0.28;
    const low = (x: number, z: number, w: number, d: number): PropPart => ({ s: 'box', x, y: 0, z, w, h: 0.35, d, c });
    parts = [
      low(0, -(o.d - t) / 2, o.w, t),
      low(-(o.w - t) / 2, 0, t, o.d - t * 2),
      low((o.w - t) / 2, 0, t, o.d - t * 2),
      low(0, (o.d - t) / 2, o.w, t),
    ];
    cutDown.set(o.parts, parts);
  }
  return parts;
}

function paintSquareOn(ctx: CanvasRenderingContext2D, o: OutdoorObject, proj: Projection2D, look: PaintLook): void {
  if (o.afloat) {
    // Nothing under it for a shadow to fall on.
  } else if (o.kind === 'building') {
    ctx.fillStyle = 'rgba(32, 24, 30, 0.2)';
    ctx.fillRect(px(proj, o.x - o.w / 2) + proj.s * 0.2, py(proj, 0, o.z - o.d / 2), (o.w + 0.5) * proj.s, (o.d + 0.6) * proj.s * proj.kz);
    overDots(
      ctx,
      look.style,
      () => ctx.fillRect(px(proj, o.x - o.w / 2) + proj.s * 0.2, py(proj, 0, o.z - o.d / 2), (o.w + 0.5) * proj.s, (o.d + 0.6) * proj.s * proj.kz),
      0.6,
    );
  } else if (o.kind !== 'grass' && o.kind !== 'flowers') isTree(o) ? crownShadow(ctx, o, o, proj) : groundShadow(ctx, o.x, o.z, o.w, o.d, proj, look);
  paintParts(ctx, o.parts, o.x, 0, o.z, proj, look);
  if (o.label && o.kind === 'building') {
    const sign = boardOf(o.parts);
    if (sign && sign.z > 0) {
      ctx.fillStyle = '#fff3d6';
      ctx.font = `700 ${Math.max(8, 0.36 * proj.s * Math.max(0.75, proj.ky)).toFixed(1)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(o.label, px(proj, o.x), py(proj, sign.y + sign.h / 2, o.z + sign.z + sign.d / 2), (sign.w - 0.2) * proj.s);
    }
  }
}
