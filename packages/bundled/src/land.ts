// The lie of the land: hills, lakes, rivers and coast as one height for every point, worked out from the same map
// data the town map draws. Nothing here is saved; it follows from the seed and the street plan.

import type { WorldMapChunk } from './world-map-chunks';

/** Map units across one tile of the map. */
export const WORLD_CHUNK_SIZE = 512;

/** Street metres per map unit. */
export const METRES_PER_UNIT = 0.375;
export const CHUNK_METRES = WORLD_CHUNK_SIZE * METRES_PER_UNIT;
/** Spacing of the height grid. Everything on the ground follows its triangles exactly. */
export const LAND_STEP = 6;
/** Kept level round water, so no triangle that touches it is lifted. */
const SHORE = 9;
const STEPS = CHUNK_METRES / LAND_STEP;
/** Half the width of the town river, in metres. */
export const RIVER_HALF_WIDTH = 3.4;
/**
 * No slope is steeper than this. Seen from the side, the 2D views show 0.3 of depth for each unit of height, so any
 * gentler ground can never hide what lies behind it.
 */
export const STEEPEST = 0.29;
/** How fast ground may rise away from water, streets and buildings. */
const RISE = 0.2;
/** Any point of a tile is further than this from the tiles beyond its neighbours. */
const KNOWN = 186;

type Pt = readonly [number, number];

/** Sample the simple curves map landmarks use (M, C, Q, T, L, Z) into points. */
export function samplePath(path: string, steps = 10): [number, number][] {
  const out: [number, number][] = [];
  let cur: [number, number] = [0, 0];
  let ctrl: [number, number] = [0, 0];
  for (const m of path.matchAll(/([MCQTLZ])([^MCQTLZ]*)/g)) {
    const n = (m[2]!.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (m[1] === 'M' || m[1] === 'L') {
      cur = [n[0]!, n[1]!];
      out.push(cur);
    } else if (m[1] === 'C') {
      const [a, b, c, d, e, f] = n as [number, number, number, number, number, number];
      const from = cur;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const u = 1 - t;
        const at = (p0: number, p1: number, p2: number, p3: number) => u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
        out.push([at(from[0], a, c, e), at(from[1], b, d, f)]);
      }
      cur = [e, f];
    } else if (m[1] === 'Q' || m[1] === 'T') {
      const c: [number, number] = m[1] === 'Q' ? [n[0]!, n[1]!] : [2 * cur[0] - ctrl[0], 2 * cur[1] - ctrl[1]];
      const e: [number, number] = m[1] === 'Q' ? [n[2]!, n[3]!] : [n[0]!, n[1]!];
      const from = cur;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const u = 1 - t;
        out.push([u * u * from[0] + 2 * u * t * c[0] + t * t * e[0], u * u * from[1] + 2 * u * t * c[1] + t * t * e[1]]);
      }
      ctrl = c;
      cur = e;
    }
  }
  return out;
}

/** Height of a left-to-right polyline at x. */
export function lineAt(pts: readonly Pt[], x: number): number | null {
  for (let i = 1; i < pts.length; i++) {
    const [x0, z0] = pts[i - 1]!;
    const [x1, z1] = pts[i]!;
    if (x1 > x0 && x >= x0 && x <= x1) return z0 + ((z1 - z0) * (x - x0)) / (x1 - x0);
  }
  return null;
}

/** Distance to a line of points, or into the area it closes (negative inside). */
export function distanceTo(pts: readonly Pt[], x: number, z: number, closed = false): number {
  let best = Infinity;
  let inside = false;
  for (let i = closed ? 0 : 1; i < pts.length; i++) {
    const [ax, az] = pts[(i + pts.length - 1) % pts.length]!;
    const [bx, bz] = pts[i]!;
    const [ux, uz] = [bx - ax, bz - az];
    const t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1)));
    best = Math.min(best, Math.hypot(x - ax - ux * t, z - az - uz * t));
    if (closed && az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside ? -best : best;
}

/** A hill in world metres. */
export interface Hill {
  x: number;
  z: number;
  rx: number;
  rz: number;
  rise: number;
  /** Bare rock toward the top. */
  rocky?: boolean;
}
/** What keeps the ground level. */
interface Level {
  /** The box it lies in. */
  box: readonly [x0: number, z0: number, x1: number, z1: number];
  /** How far a point is from it; without this, it fills its box. */
  far?: (x: number, z: number) => number;
}
const toBox = ([x0, z0, x1, z1]: Level['box'], x: number, z: number) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));

interface Features {
  hills: Hill[];
  level: Level[];
}
// Nine tiles ask about each one.
const known = new WeakMap<WorldMapChunk, Features>();

/** Hills and level ground in one map chunk, in world metres. */
function featuresOf(chunk: WorldMapChunk): Features {
  const had = known.get(chunk);
  if (had) return had;
  const [ox, oz] = [chunk.cx * CHUNK_METRES, chunk.cy * CHUNK_METRES];
  const at = (x: number, y: number): [number, number] => [ox + x * METRES_PER_UNIT, oz + y * METRES_PER_UNIT];
  const hills: Hill[] = [];
  const level: Level[] = [];
  /** Level within `m` metres of an outline. */
  const near = (pts: readonly Pt[], m: number, closed: boolean): Level => {
    const [xs, zs] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
    return {
      box: [Math.min(...xs) - m, Math.min(...zs) - m, Math.max(...xs) + m, Math.max(...zs) + m],
      far: (x, z) => Math.max(0, distanceTo(pts, x, z, closed) - m),
    };
  };
  // Town streets and open sea are flat from edge to edge.
  if (chunk.curated || chunk.kind === 'water') level.push({ box: [ox, oz, ox + CHUNK_METRES, oz + CHUNK_METRES] });
  for (const lm of chunk.landmarks) {
    const [x, z] = at(lm.x, lm.y);
    if (lm.kind === 'hill' && lm.rise)
      hills.push({ x, z, rx: ((lm.w ?? 120) / 2) * METRES_PER_UNIT, rz: ((lm.h ?? 120) / 2) * METRES_PER_UNIT, rise: lm.rise, rocky: !!lm.rocky });
    else if (lm.path && (lm.kind === 'water-body' || lm.kind === 'lake')) {
      const pts = samplePath(lm.path).map(([a, b]) => at(a, b));
      if (lm.kind === 'lake') level.push(near(pts, SHORE, true));
      else if (chunk.biome === 'river-city') level.push(near(pts, RIVER_HALF_WIDTH + SHORE, false));
      else level.push({ box: [ox, Math.min(...pts.map((p) => p[1])) - SHORE, ox + CHUNK_METRES, oz + CHUNK_METRES] });
    }
  }
  const found = { hills, level };
  known.set(chunk, found);
  return found;
}

/** Rounded-off maximum and minimum, so hills run into each other without a crease. */
const blend = (a: number, b: number) => (a <= 0 ? b : b <= 0 ? a : (a ** 4 + b ** 4) ** 0.25);

/** Heights of one chunk of ground, `STEPS + 1` each way with one more of the neighbours' all round. */
export class LandPatch {
  constructor(
    readonly ox: number,
    readonly oz: number,
    readonly heights: Float32Array,
    /** Mountains that reach into this tile. */
    readonly peaks: readonly Hill[] = [],
  ) {}

  corner(i: number, j: number): number {
    return this.heights[(j + 1) * (STEPS + 3) + i + 1]!;
  }

  /** Height at a point, on the triangles the ground is drawn with. */
  at(x: number, z: number): number {
    const u = Math.max(0, Math.min(STEPS - 1e-6, (x - this.ox) / LAND_STEP));
    const v = Math.max(0, Math.min(STEPS - 1e-6, (z - this.oz) / LAND_STEP));
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [fx, fz] = [u - i, v - j];
    const h00 = this.corner(i, j);
    const h11 = this.corner(i + 1, j + 1);
    if (fx > fz) {
      const h10 = this.corner(i + 1, j);
      return h00 + fx * (h10 - h00) + fz * (h11 - h10);
    }
    const h01 = this.corner(i, j + 1);
    return h00 + fz * (h01 - h00) + fx * (h11 - h01);
  }
}

export const LAND_CELLS = STEPS;

/** The ground of one chunk. `around` gives the map data of it and its eight neighbours, whose hills reach in. */
export function landPatch(cx: number, cy: number, around: (cx: number, cy: number) => WorldMapChunk): LandPatch | null {
  const near = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => featuresOf(around(cx + dx, cy + dy))));
  const [ox, oz] = [cx * CHUNK_METRES, cy * CHUNK_METRES];
  const hills = near
    .flatMap((f) => f.hills)
    .filter(
      (h) =>
        h.x + h.rx > ox - LAND_STEP &&
        h.x - h.rx < ox + CHUNK_METRES + LAND_STEP &&
        h.z + h.rz > oz - LAND_STEP &&
        h.z - h.rz < oz + CHUNK_METRES + LAND_STEP,
    );
  if (!hills.length) return null;
  const level = near.flatMap((f) => f.level);
  const heights = new Float32Array((STEPS + 3) ** 2);
  let highest = 0;
  for (let j = -1; j <= STEPS + 1; j++)
    for (let i = -1; i <= STEPS + 1; i++) {
      const [x, z] = [ox + i * LAND_STEP, oz + j * LAND_STEP];
      let up = 0;
      for (const h of hills) {
        const q = Math.hypot((x - h.x) / h.rx, (z - h.z) / h.rz);
        if (q < 1) up = blend(up, (h.rise * (1 + Math.cos(Math.PI * q))) / 2);
      }
      if (up > 0.01) {
        let far = Infinity;
        for (const l of level) {
          const least = toBox(l.box, x, z);
          if (least < Math.min(far, KNOWN)) far = Math.min(far, l.far?.(x, z) ?? least);
        }
        // Rise gently from anything level. Beyond the neighbours nothing is known, so by then it must no longer matter.
        if (far < KNOWN) {
          const cap = (RISE * far) / (1 - (far / KNOWN) ** 8);
          up = cap <= 0 ? 0 : (up * cap) / (up ** 4 + cap ** 4) ** 0.25;
        }
      } else up = 0;
      heights[(j + 1) * (STEPS + 3) + i + 1] = up;
      if (up > highest && i >= 0 && j >= 0 && i <= STEPS && j <= STEPS) highest = up;
    }
  return highest > 0.05
    ? new LandPatch(
        ox,
        oz,
        heights,
        hills.filter((h) => h.rocky),
      )
    : null;
}
