import { LAND_CELLS, LAND_STEP, type LandPatch } from '@lifesim/bundled';
import type { OutdoorChunk } from '../../lib/world/open-world';
import { outlineOf } from '../../lib/world/ground-outline';
import { turnPoint, type QuarterTurn } from '../../lib/world/view-turn';
import { spun, type Spin } from './paint-spin-2d';
import type { Projection2D } from './prop-paint-2d';

// Hills in the drawn views. Slopes are gentle enough that ground never hides ground, so it can all go down first, and
// light on one side and shade on the other is what makes it read as a hill.

/** A view of the world: world metres to canvas, with height. */
export interface LandView {
  x(x: number, z: number): number;
  y(x: number, z: number, h: number): number;
}
export function landView(proj: Projection2D, turn: QuarterTurn, spin: Spin | null): LandView {
  const seen = (x: number, z: number) => {
    const t = turnPoint(x, z, turn);
    return spun(spin, t.x, t.z);
  };
  // Both steps are turns and shifts, so three points say it all.
  const [o, i, j] = [seen(0, 0), seen(1, 0), seen(0, 1)];
  const { s, kz, ky, ox, oy } = proj;
  const [ax, bx, cx] = [(i.x - o.x) * s, (j.x - o.x) * s, ox + o.x * s];
  const [az, bz, cz] = [(i.z - o.z) * s * kz, (j.z - o.z) * s * kz, oy + o.z * s * kz];
  return { x: (x, z) => x * ax + z * bx + cx, y: (x, z, h) => x * az + z * bz + cz - h * s * ky };
}

interface Outline {
  c: string;
  /** x, z and height, over and over. */
  pts: Float32Array;
  x: number;
  z: number;
  r: number;
}
const outlines = new WeakMap<LandPatch, Outline[]>();

/** Ground pieces with a point wherever their edge crosses a fold in the ground. */
function outlinesOf({ patch, ground }: NonNullable<OutdoorChunk['land']>): Outline[] {
  const known = outlines.get(patch);
  if (known) return known;
  const list = ground.map((part): Outline => {
    const corners = outlineOf(part);
    const pts: number[] = [];
    corners.forEach(([ax, az], k) => {
      const [bx, bz] = corners[(k + 1) % corners.length]!;
      const cuts = [0];
      const grid = (from: number, to: number) => {
        const [lo, hi] = [Math.min(from, to), Math.max(from, to)];
        for (let g = Math.ceil(lo + 1e-6); g < hi - 1e-6; g++) cuts.push((g - from) / (to - from));
      };
      const [ua, va] = [(ax - patch.ox) / LAND_STEP, (az - patch.oz) / LAND_STEP];
      const [ub, vb] = [(bx - patch.ox) / LAND_STEP, (bz - patch.oz) / LAND_STEP];
      grid(ua, ub);
      grid(va, vb);
      grid(ua - va, ub - vb);
      for (const t of cuts.sort((a, b) => a - b)) {
        const [x, z] = [ax + (bx - ax) * t, az + (bz - az) * t];
        pts.push(x, z, patch.at(x, z));
      }
    });
    const [xs, zs] = [corners.map((p) => p[0]), corners.map((p) => p[1])];
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    return { c: part.c, pts: Float32Array.from(pts), x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2 };
  });
  outlines.set(patch, list);
  return list;
}

/** Slope toward or away from the sun at which each further band of light or shade begins. */
const BANDS = [0.03, 0.075, 0.12, 0.165, 0.21, 0.255];
interface Band {
  sunny: boolean;
  /** Corners as x, z, height; each shape's end in `ends`. */
  pts: Float32Array;
  ends: Uint32Array;
}
const bands = new WeakMap<LandPatch, Band[]>();

/**
 * Light and shade as nested shapes with smooth edges. The sun stands in the south-west, as in the 3D views, so hills
 * catch it on the side that faces the viewer.
 */
function bandsOf(patch: LandPatch): Band[] {
  const had = bands.get(patch);
  if (had) return had;
  const n = LAND_CELLS + 1;
  const sun = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      // At the border only one side is known; doubling it keeps neighbours in step.
      const [w, e] = [Math.max(0, i - 1), Math.min(LAND_CELLS, i + 1)];
      const [u, d] = [Math.max(0, j - 1), Math.min(LAND_CELLS, j + 1)];
      const gx = (patch.corner(e, j) - patch.corner(w, j)) / ((e - w) * LAND_STEP);
      const gz = (patch.corner(i, d) - patch.corner(i, u)) / ((d - u) * LAND_STEP);
      sun[j * n + i] = gx * 0.7 - gz * 0.7;
    }
  type Corner = [x: number, z: number, h: number, light: number];
  const corner = (i: number, j: number): Corner => [patch.ox + i * LAND_STEP, patch.oz + j * LAND_STEP, patch.corner(i, j), sun[j * n + i]!];
  const list: Band[] = [];
  for (const sign of [1, -1])
    for (const from of BANDS) {
      const pts: number[] = [];
      const ends: number[] = [];
      const add = (shape: Corner[]) => {
        const kept: number[] = [];
        shape.forEach((a, k) => {
          const b = shape[(k + 1) % shape.length]!;
          const [la, lb] = [a[3] * sign - from, b[3] * sign - from];
          if (la >= 0) kept.push(a[0], a[1], a[2]);
          if (la >= 0 !== lb >= 0) {
            const t = la / (la - lb);
            kept.push(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
          }
        });
        if (kept.length < 9) return;
        pts.push(...kept);
        ends.push(pts.length);
      };
      for (let j = 0; j < LAND_CELLS; j++)
        for (let i = 0; i < LAND_CELLS; i++) {
          const [a, b, c, d] = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)];
          if ([a, b, c, d].every((p) => p[3] * sign >= from)) add([a, b, c, d]);
          else {
            add([a, b, c]);
            add([a, c, d]);
          }
        }
      if (ends.length) list.push({ sunny: sign > 0, pts: Float32Array.from(pts), ends: Uint32Array.from(ends) });
    }
  bands.set(patch, list);
  return list;
}

/** One layer of a hilly chunk: 0 its grass, 1 everything lying on it, 2 light and shade. */
export function paintLand(
  ctx: CanvasRenderingContext2D,
  land: NonNullable<OutdoorChunk['land']>,
  layer: 0 | 1 | 2,
  view: LandView,
  s: number,
  width: number,
  height: number,
): void {
  const { patch } = land;
  if (layer < 2) {
    const list = outlinesOf(land);
    for (const o of layer === 0 ? list.slice(0, 1) : list.slice(1)) {
      const cx = view.x(o.x, o.z);
      if (cx + o.r * s < 0 || cx - o.r * s > width) continue;
      ctx.fillStyle = ctx.strokeStyle = o.c;
      ctx.beginPath();
      let [top, bottom] = [Infinity, -Infinity];
      for (let k = 0; k < o.pts.length; k += 3) {
        const [x, z] = [o.pts[k]!, o.pts[k + 1]!];
        const y = view.y(x, z, o.pts[k + 2]!);
        if (y < top) top = y;
        if (y > bottom) bottom = y;
        if (k) ctx.lineTo(view.x(x, z), y);
        else ctx.moveTo(view.x(x, z), y);
      }
      if (bottom < 0 || top > height) continue;
      ctx.closePath();
      ctx.fill();
      // Hides the hairline between neighbours.
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    return;
  }
  const slack = LAND_STEP * s * 1.5;
  for (const { sunny, pts, ends } of bandsOf(patch)) {
    ctx.fillStyle = sunny ? 'rgba(255, 244, 176, 0.075)' : 'rgba(18, 52, 62, 0.07)';
    ctx.beginPath();
    let k = 0;
    for (const end of ends) {
      const [x, y] = [view.x(pts[k]!, pts[k + 1]!), view.y(pts[k]!, pts[k + 1]!, pts[k + 2]!)];
      if (x < -slack || x > width + slack || y < -slack || y > height + slack) {
        k = end;
        continue;
      }
      ctx.moveTo(x, y);
      for (k += 3; k < end; k += 3) ctx.lineTo(view.x(pts[k]!, pts[k + 1]!), view.y(pts[k]!, pts[k + 1]!, pts[k + 2]!));
      ctx.closePath();
    }
    // One fill for the whole band, so no seams show between its pieces.
    ctx.fill();
  }
}
