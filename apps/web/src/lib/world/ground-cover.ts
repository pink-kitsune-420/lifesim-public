import { outlineOf } from './ground-outline';
import { CHUNK_METRES, isTree, type OpenWorld, type OutdoorChunk } from './open-world';
import { speck } from './plants';

// The small stuff underfoot: grass wherever the ground is turf, a few flowers in it, and leaves lying where trees have
// dropped them. Nothing here is a thing of its own; it is worked out from the ground and the spot, so every view and
// every player sees the same blades in the same places.

/** One tuft to every square this wide, in metres. */
export const COVER_STEP = 0.8;
/** The ground is looked at in squares of a metre. */
const N = CHUNK_METRES;

interface Grid {
  /** 0 where nothing grows, or one more than the number of its colour. */
  turf: Uint8Array;
  colours: string[];
  /** The same for fallen leaves. */
  litter: Uint8Array;
  fallen: string[];
}

export interface Tuft {
  x: number;
  y: number;
  z: number;
  /** Blades: how tall. Leaves: how wide they lie. */
  h: number;
  /** The colour of the ground it stands in, or of the leaves. */
  c: string;
  seed: number;
  kind: 'grass' | 'speckle' | 'litter';
}

function gridOf(c: OutdoorChunk): Grid {
  const grid: Grid = { turf: new Uint8Array(N * N), colours: [], litter: new Uint8Array(N * N), fallen: [] };
  const [ox, oz] = [c.cx * CHUNK_METRES, c.cy * CHUNK_METRES];
  const top = new Float32Array(N * N).fill(-Infinity);
  const number = (list: string[], hex: string) => {
    const i = list.indexOf(hex);
    return i >= 0 ? i + 1 : Math.min(255, list.push(hex));
  };
  for (const p of c.ground) {
    const value = p.turf ? number(grid.colours, p.c) : 0;
    const y = p.y + p.h;
    const pts = outlineOf(p);
    let [lo, hi] = [Infinity, -Infinity];
    for (const q of pts) [lo, hi] = [Math.min(lo, q[1]), Math.max(hi, q[1])];
    // Every row of squares the piece covers, through their middles.
    for (let k = Math.max(0, Math.floor(lo - oz)); k < Math.min(N, Math.ceil(hi - oz)); k++) {
      const z = oz + k + 0.5;
      const cuts: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [a, b] = [pts[i]!, pts[(i + 1) % pts.length]!];
        if (a[1] > z !== b[1] > z) cuts.push(a[0] + ((z - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
      cuts.sort((a, b) => a - b);
      for (let j = 0; j + 1 < cuts.length; j += 2)
        for (let i = Math.max(0, Math.ceil(cuts[j]! - ox - 0.5)); i < Math.min(N, cuts[j + 1]! - ox - 0.5); i++) {
          const at = k * N + i;
          // Pieces at one height were laid in order.
          if (y < top[at]! - 1e-6) continue;
          top[at] = y;
          grid.turf[at] = value;
        }
    }
  }
  const mark = (x0: number, x1: number, z0: number, z1: number) => {
    for (let k = Math.max(0, Math.floor(z0 - oz)); k < Math.min(N, Math.ceil(z1 - oz)); k++)
      grid.turf.fill(0, k * N + Math.max(0, Math.min(N, Math.floor(x0 - ox))), k * N + Math.max(0, Math.min(N, Math.ceil(x1 - ox))));
  };
  for (const o of c.objects)
    if ((o.solid || o.kind === 'building') && !isTree(o) && Math.min(o.w, o.d) > 1) mark(o.x - o.w / 2, o.x + o.w / 2, o.z - o.d / 2, o.z + o.d / 2);
  for (const f of c.fields) mark(f.x - f.w / 2, f.x + f.w / 2, f.z - f.d / 2, f.z + f.d / 2);
  for (const o of c.objects) {
    if (!o.sheds) continue;
    const value = number(grid.fallen, o.sheds);
    for (let k = -3; k <= 3; k++)
      for (let i = -3; i <= 3; i++) {
        const [gx, gz] = [Math.floor(o.x - ox) + i, Math.floor(o.z - oz) + k];
        if (gx < 0 || gz < 0 || gx >= N || gz >= N || Math.hypot(i, k) > 2.4 + speck(gx * 7 + gz, 5)) continue;
        grid.litter[gz * N + gx] = value;
      }
  }
  return grid;
}

/** Soft patches between 0 and 1, about `size` metres across. */
function patchy(x: number, z: number, size: number, salt: number): number {
  const [i, k] = [Math.floor(x / size), Math.floor(z / size)];
  const [u, v] = [x / size - i, z / size - k];
  const at = (a: number, b: number) => speck((i + a) * 92821 + (k + b) * 68917, salt);
  const ease = (t: number) => t * t * (3 - 2 * t);
  const [p, q] = [ease(u), ease(v)];
  return (at(0, 0) * (1 - p) + at(1, 0) * p) * (1 - q) + (at(0, 1) * (1 - p) + at(1, 1) * p) * q;
}

const BLOCK = 20;
const kept = new WeakMap<OutdoorChunk, { grid: Grid; blocks: Map<number, Tuft[]> }>();
const known = (c: OutdoorChunk) => {
  let had = kept.get(c);
  if (!had) kept.set(c, (had = { grid: gridOf(c), blocks: new Map() }));
  return had;
};
/** Whether the ground at a point is bare earth or grass, and not paved over or under snow. */
export function turfAt(open: OpenWorld, x: number, z: number): boolean {
  const c = open.chunkAt(x, z);
  return !c.deck && !c.water.all && !!known(c).grid.turf[Math.floor(z - c.cy * CHUNK_METRES) * N + Math.floor(x - c.cx * CHUNK_METRES)];
}
/** Everything growing in one block of a chunk, `BLOCK` squares each way. */
function blockOf(c: OutdoorChunk, bi: number, bk: number): Tuft[] {
  const had = known(c);
  const key = bk * 64 + bi;
  let out = had.blocks.get(key);
  if (out) return out;
  had.blocks.set(key, (out = []));
  const { grid } = had;
  const [ox, oz] = [c.cx * CHUNK_METRES, c.cy * CHUNK_METRES];
  const mown = c.town && !c.old;
  const flowering = c.season !== 'autumn' && c.season !== 'winter';
  for (let k = 0; k < BLOCK; k++)
    for (let i = 0; i < BLOCK; i++) {
      const [gx, gz] = [bi * BLOCK + i, bk * BLOCK + k];
      const seed = (Math.imul(c.cx * 240 + gx, 73856093) ^ Math.imul(c.cy * 240 + gz, 19349663)) >>> 0;
      const [lx, lz] = [(gx + speck(seed, 1)) * COVER_STEP, (gz + speck(seed, 2)) * COVER_STEP];
      if (lx >= N || lz >= N) continue;
      const cell = Math.floor(lz) * N + Math.floor(lx);
      const [x, z] = [ox + lx, oz + lz];
      const fallen = grid.litter[cell]!;
      if (fallen && speck(seed, 4) < 0.72)
        out.push({ x, y: c.land?.patch.at(x, z) ?? 0, z, h: 0.4, c: grid.fallen[fallen - 1]!, seed, kind: 'litter' });
      const turf = grid.turf[cell]!;
      if (!turf) continue;
      const lush = patchy(x, z, 7, 11) * 0.7 + patchy(x, z, 2.3, 12) * 0.3;
      if (speck(seed, 3) > 0.35 + lush * 0.8) continue;
      const h = (mown ? 0.07 : 0.1) + (mown ? 0.06 : 0.2) * lush * (0.7 + speck(seed, 5) * 0.6);
      const speckle = flowering && !mown && speck(seed, 6) < 0.035;
      out.push({ x, y: c.land?.patch.at(x, z) ?? 0, z, h, c: grid.colours[turf - 1]!, seed, kind: speckle ? 'speckle' : 'grass' });
    }
  return out;
}

/** What covers the ground inside a box, block by block. */
export function coverIn(open: OpenWorld, x0: number, x1: number, z0: number, z1: number, each: (t: Tuft) => void): void {
  const wide = BLOCK * COVER_STEP;
  for (let cz = Math.floor(z0 / CHUNK_METRES); cz <= Math.floor(z1 / CHUNK_METRES); cz++)
    for (let cx = Math.floor(x0 / CHUNK_METRES); cx <= Math.floor(x1 / CHUNK_METRES); cx++) {
      const c = open.chunk(cx, cz);
      if (c.deck || c.water.all) continue;
      const [ox, oz] = [cx * CHUNK_METRES, cz * CHUNK_METRES];
      const last = Math.ceil(CHUNK_METRES / wide) - 1;
      const at = (v: number, o: number) => Math.max(0, Math.min(last, Math.floor((v - o) / wide)));
      for (let k = at(z0, oz); k <= at(z1, oz); k++) for (let i = at(x0, ox); i <= at(x1, ox); i++) for (const t of blockOf(c, i, k)) each(t);
    }
}
