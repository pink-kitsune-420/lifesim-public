import { HOUSE_CELL as CELL, STOREY, type BuildingPart, type HousePlan, type HouseSide, type Piece } from '@lifesim/bundled';
import { limb } from './plants';
import { box, cyl, hashText, seededRandom, shade, type PropPart } from './prop-parts';

// A house as it stands so far, out of its pieces: every wall, floor and roof square that is up, in what it is made of.

/** How thick an outer wall is, and an inner one. */
const THICK = 0.24;
const THIN = 0.14;
/** The least a house stands clear of the ground. */
const CLEAR = 0.3;
const PEG = '#c9a878';
const STRING = '#f3efe2';
const GLASS = '#8fb6cc';
export const LIT = '#ffd98f';
const CANDLE = '#d99a4e';

export interface HouseLook {
  /** Every piece there is to be, and the ones that are up. */
  pieces: readonly Piece[];
  up: ReadonlySet<string>;
  part: (p: Pick<Piece, 'kind'>) => BuildingPart | undefined;
  /** How far the ground falls under it, so that its floor is level. */
  fall: number;
  /** What its windows are: panes, shutters, or boards. */
  windows: 'glass' | 'shutters' | 'boards';
  /** Somebody lives there: a light in the windows, or a candle where there are no wires. */
  light: 'lamp' | 'candle' | null;
  seed: number;
}

export const houseSize = (p: Pick<HousePlan, 'w' | 'd'>) => ({ w: p.w * CELL, d: p.d * CELL });
/** How high the ground floor lies over the lowest ground under it. */
export const plinthOf = (fall: number): number => Math.round((fall + CLEAR) * 100) / 100;
/** How much the roof rises from the eaves to its ridge. */
export const riseOf = (d: number, style: string): number => Math.min(3.4, d * CELL * (style === 'thatch' ? 0.5 : style === 'panel' ? 0.14 : style === 'sheet' ? 0.26 : 0.38)); // prettier-ignore
const EAVES = 0.45;

/** A flat thing on the outside of a wall: `u` along it, `v` up from the floor, both from the middle of the piece. */
function on(p: Piece, y0: number) {
  const side = p.side as HouseSide;
  const [out, flat] = [side === 'n' || side === 'w' ? -1 : 1, side === 'n' || side === 's'];
  return (u: number, v: number, w: number, h: number, thick: number, c: string, glow = false): PropPart => {
    const [x, z] = flat ? [p.x + u, p.z + (out * thick) / 2] : [p.x + (out * thick) / 2, p.z + u];
    return box(x, y0 + v, z, flat ? w : thick, h, flat ? thick : w, c, glow || undefined);
  };
}

/** What the outside of a square's length of wall looks like. */
function skin(p: Piece, y0: number, look: BuildingPart['look'], rnd: () => number): PropPart[] {
  const at = on(p, y0);
  const { style, c, trim = shade(c, -0.25) } = look;
  const many = (n: number, f: (i: number) => PropPart) => Array.from({ length: n }, (_, i) => f(i));
  if (style === 'boards') return many(5, (i) => at(0, 0.46 + i * 0.48, CELL, 0.035, 0.025, shade(c, -0.16)));
  if (style === 'logs') return many(7, (i) => at(0, 0.02 + i * 0.41, CELL, 0.32, 0.09, shade(c, ((i * 7) % 3) * 0.05 - 0.05)));
  if (style === 'brick')
    return [at(0, 0, CELL, 0.32, 0.05, shade(c, -0.22)), ...many(9, () => at((rnd() - 0.5) * 2.5, 0.42 + Math.floor(rnd() * 15) * 0.15, 0.34, 0.1, 0.02, shade(c, rnd() < 0.5 ? -0.12 : 0.12)))]; // prettier-ignore
  if (style === 'stone')
    return many(8, (i) =>
      at((rnd() - 0.5) * 2.3, 0.05 + ((i % 7) + rnd() * 0.4) * 0.38, 0.42 + rnd() * 0.3, 0.26, 0.035, shade(c, (rnd() - 0.6) * 0.26)),
    );
  if (style === 'timbered') {
    const flat = p.side === 'n' || p.side === 's';
    const out = p.side === 'n' || p.side === 'w' ? -0.05 : 0.05;
    const way = rnd() < 0.5 ? 1 : -1;
    const brace = flat
      ? limb(p.x - way * 1.2, y0 + 0.15, p.z + out, way * 0.85, 1.2, 0, 0.13, trim, 1)
      : limb(p.x + out, y0 + 0.15, p.z - way * 1.2, 0, 1.2, way * 0.85, 0.13, trim, 1);
    return [at(0, 0, CELL, 0.15, 0.07, trim), at(0, 1.36, CELL, 0.12, 0.06, trim), at(0, STOREY - 0.17, CELL, 0.17, 0.07, trim), at(-1.44, 0, 0.12, STOREY, 0.08, trim), ...(p.opening ? [] : [brace])]; // prettier-ignore
  }
  if (style === 'sheet')
    return [
      ...many(8, (i) => at(-1.31 + i * 0.375, 0, 0.09, STOREY, 0.03, shade(c, -0.14))),
      at((rnd() - 0.5) * 1.6, rnd() * 1.1, 0.9 + rnd() * 0.5, 1 + rnd() * 0.5, 0.045, rnd() < 0.5 ? trim : shade(c, 0.14)),
    ];
  if (style === 'panel') return [at(0, 0.86, CELL, 0.12, 0.03, trim), at(-1.47, 0, 0.05, STOREY, 0.03, shade(c, -0.24)), at(0, 1.9, CELL, 0.04, 0.025, shade(c, -0.18))]; // prettier-ignore
  return [];
}

function opening(p: Piece, y0: number, l: HouseLook, wall: BuildingPart['look']): PropPart[] {
  const at = on(p, y0);
  const trim = wall.trim ?? shade(wall.c, 0.3);
  const lit = l.light === 'lamp' ? LIT : l.light === 'candle' ? CANDLE : null;
  if (p.opening === 'door') {
    const leaf = ['#7a4632', '#4d6b57', '#5a6f8a', '#8d6844'][Math.floor(l.seed % 4)]!;
    return [at(0, 0, 1.3, 2.32, 0.12, trim), at(0, 0.03, 1.04, 2.14, 0.15, leaf), at(0, 0.22, 0.72, 0.7, 0.17, shade(leaf, -0.14)), at(0, 1.1, 0.72, 0.8, 0.17, shade(leaf, -0.14)), at(0.4, 1.02, 0.07, 0.07, 0.21, '#d6b25a')]; // prettier-ignore
  }
  const w = p.opening === 'wide' ? 2.3 : 1.2;
  if (l.windows === 'boards') {
    const plank = '#9c7a52';
    return [at(0, 0.92, w, 1.3, 0.11, '#2c2a2a'), ...[0, 1, 2].map((i) => at(0, 1 + i * 0.42, w + 0.3, 0.26, 0.14, shade(plank, i * 0.07 - 0.07)))];
  }
  const frame = [at(0, 0.86, w + 0.22, 1.42, 0.1, trim), at(0, 0.95, w, 1.24, 0.12, lit ?? (l.windows === 'glass' ? GLASS : '#3b3129'), !!lit)];
  if (l.windows === 'shutters')
    return [...frame, at(0, 0.95, 0.06, 1.24, 0.14, trim), ...[-1, 1].map((s) => at(s * (w / 2 + 0.36), 0.86, 0.56, 1.42, 0.14, '#6d5138'))];
  const bars = p.opening === 'wide' ? [-0.38, 0.38] : [0];
  return [...frame, ...bars.map((u) => at(u, 0.95, 0.06, 1.24, 0.14, trim)), at(0, 1.72, w, 0.05, 0.14, trim), at(0, 0.78, w + 0.4, 0.09, 0.22, shade(trim, -0.08))]; // prettier-ignore
}

/** All of it, from the middle of the house, `y` from the lowest ground under it. */
export function houseParts(plan: HousePlan, l: HouseLook): PropPart[] {
  const { w: W, d: D } = houseSize(plan);
  const rnd = seededRandom(l.seed);
  const base = plinthOf(l.fall);
  const out: PropPart[] = [];
  const up = (id: string) => l.up.has(id);
  const every = (kind: Piece['kind'], level?: number) => l.pieces.filter((p) => p.kind === kind && (level === undefined || p.level === level));
  const all = (list: readonly Piece[]) => list.length > 0 && list.every((p) => up(p.id));
  const roof = every('roof');
  const closed = all(roof) && all(every('wall')) && all(every('footing'));
  const floors = plan.floors.length;
  const top = base + floors * STOREY;

  // What it stands on.
  const foot = l.part({ kind: 'footing' })!.look;
  const footings = every('footing').filter((p) => up(p.id));
  if (foot.style === 'posts') {
    for (const p of footings)
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) out.push(cyl(p.x + a * 1.3, 0, p.z + b * 1.3, 0.24, base - 0.12, foot.c)); // prettier-ignore
  } else if (closed) out.push(box(0, 0, 0, W + 0.16, base, D + 0.16, foot.c));
  else for (const p of footings) out.push(box(p.x, 0, p.z, CELL, base, CELL, foot.c));
  if (footings.length < every('footing').length) {
    // Pegs and string, where the walls will be.
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) out.push({ ...cyl((a * W) / 2, 0, (b * D) / 2, 0.09, l.fall + 0.75, PEG), line: true }); // prettier-ignore
    const line = (x: number, z: number, w: number, d: number): PropPart => ({ ...box(x, l.fall + 0.6, z, w, 0.03, d, STRING), line: true });
    out.push(line(0, -D / 2, W, 0.03), line(0, D / 2, W, 0.03), line(-W / 2, 0, 0.03, D), line(W / 2, 0, 0.03, D));
  }
  if (closed) {
    const wall = l.part({ kind: 'wall' })!.look;
    out.push(box(0, base, 0, W, floors * STOREY, D, wall.c));
  }
  for (const [level] of plan.floors.entries()) {
    const y0 = base + level * STOREY;
    if (!closed) {
      const floor = l.part({ kind: 'floor' })!.look;
      for (const p of every('floor', level))
        if (up(p.id)) out.push(box(p.x, y0 - (level ? 0.16 : 0.1), p.z, CELL, level ? 0.16 : 0.1, CELL, floor.c));
      const inner = l.part({ kind: 'inner' })?.look;
      for (const p of every('inner', level))
        if (inner && up(p.id)) out.push(box(p.x, y0, p.z, p.axis === 'x' ? CELL : THIN, STOREY - 0.2, p.axis === 'x' ? THIN : CELL, inner.c));
    }
    const { look } = l.part({ kind: 'wall' })!;
    for (const p of every('wall', level)) {
      if (!up(p.id)) continue;
      const flat = p.side === 'n' || p.side === 's';
      const inward = ((p.side === 'n' || p.side === 'w' ? 1 : -1) * THICK) / 2;
      if (!closed) {
        // The front and the back run right through; the sides stand between them.
        const cut = flat || Math.abs(p.z) < D / 2 - CELL * 0.75 ? 0 : THICK * (plan.d === 1 ? 2 : 1);
        const z = p.z + (flat ? inward : (-Math.sign(p.z) * cut) / 2);
        out.push(box(p.x + (flat ? 0 : inward), y0, z, flat ? CELL : THICK, STOREY - 0.16, flat ? THICK : CELL - cut, look.c));
      }
      out.push(...skin(p, y0, look, rnd));
      if (p.opening) out.push(...opening(p, y0, l, look));
    }
    if (closed || all(every('wall', level))) out.push(...corners(W, D, y0, look));
  }
  // A step or two up to every door.
  for (const p of every('wall', 0)) {
    if (p.opening !== 'door' || !up(p.id)) continue;
    const at = on(p, 0);
    const steps = Math.max(1, Math.ceil(base / 0.22) - 1);
    for (let i = 0; i < steps; i++) out.push(at(0, 0, 1.6, (base * (steps - i)) / (steps + 1), 0.4 + i * 0.32, '#b9b2a6'));
  }

  const over = l.part({ kind: 'roof' })!.look;
  const rise = riseOf(plan.d, over.style);
  if (closed) {
    const { look: wall } = l.part({ kind: 'wall' })!;
    const thick = over.style === 'thatch' ? 0.5 : 0.2;
    out.push({ s: 'gable', x: 0, y: top - 0.05, z: 0, w: W + 0.2, h: rise + thick, d: D + EAVES * 2, c: over.c });
    // The ends of it: wall up to the ridge, with the edge of the roof showing round it.
    for (const s of [-1, 1]) {
      const c = wall.style === 'stone' || wall.style === 'brick' || wall.style === 'panel' ? wall.c : shade(wall.c, -0.05);
      out.push({ s: 'gable', x: s * (W / 2 + 0.13), y: top - 0.05, z: 0, w: 0.08, h: rise - 0.15, d: D - 0.1, c });
      if (rise > 1.6) out.push(box(s * (W / 2 + 0.19), top + rise * 0.24, 0, 0.06, rise * 0.3, 0.7, wall.trim ?? shade(c, -0.2)));
    }
    out.push(box(0, top + rise + thick - 0.16, 0, W + 0.3, 0.2, over.style === 'thatch' ? 0.6 : 0.34, shade(over.c, -0.2)));
  } else if (roof.some((p) => up(p.id))) {
    // The rafters go up all at once; then it is covered row by row, from the eaves to the ridge.
    const wood = '#b98d5e';
    const n = Math.round(W / 1.5);
    for (let i = 0; i <= n; i++) {
      const x = -W / 2 + (i * W) / n;
      for (const s of [-1, 1]) out.push(limb(x, top - 0.1, (s * D) / 2, 0, rise, (-s * D) / 2, 0.13, wood, 1));
    }
    out.push(box(0, top + rise - 0.16, 0, W, 0.16, 0.16, wood));
    const rows = 4;
    for (const p of roof) {
      if (!up(p.id)) continue;
      for (let i = 0; i < rows; i++) {
        const z = p.z + ((i + 0.5) / rows - 0.5) * CELL;
        out.push(box(p.x, top - 0.05 + rise * (1 - Math.abs(z) / (D / 2)), z, CELL, 0.16, CELL / rows + 0.04, shade(over.c, i % 2 ? 0 : -0.07)));
      }
    }
  }
  const gutter = l.part({ kind: 'gutter' })?.look;
  for (const p of every('gutter')) {
    if (!gutter || !up(p.id)) continue;
    const s = p.side === 'n' ? -1 : 1;
    out.push(box(0, top - 0.14, s * (D / 2 + EAVES + 0.05), W + 0.3, 0.13, 0.14, gutter.c));
    for (const x of [W / 2 - 0.12]) {
      out.push(box(x, top - 0.3, s * (D / 2 + EAVES / 2 + 0.06), 0.11, 0.11, EAVES + 0.1, gutter.c));
      out.push({ ...box(x, 0.12, s * (D / 2 + 0.13), 0.11, top - 0.4, 0.11, gutter.c), line: true });
    }
  }
  for (const p of every('chimney')) {
    if (!up(p.id)) continue;
    const { c, trim } = l.part({ kind: 'chimney' })!.look;
    const high = top + rise + 0.8;
    out.push(box(p.x - 0.5, 0, p.z, 0.8, base + 1.5, 1.5, c), box(p.x - 0.46, base + 1.5, p.z, 0.66, high - base - 1.5, 0.8, shade(c, 0.04)), box(p.x - 0.46, high, p.z, 0.84, 0.16, 0.98, trim ?? shade(c, -0.2))); // prettier-ignore
  }
  return out;
}

function corners(W: number, D: number, y0: number, look: BuildingPart['look']): PropPart[] {
  const { style, c, trim = shade(c, -0.25) } = look;
  const out: PropPart[] = [];
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      const [x, z] = [(a * W) / 2, (b * D) / 2];
      if (style === 'logs')
        for (let i = 0; i < 7; i++) out.push(i % 2 ? box(x + a * 0.2, y0 + 0.04 + i * 0.41, z - b * 0.14, 0.4, 0.28, 0.28, trim) : box(x - a * 0.14, y0 + 0.04 + i * 0.41, z + b * 0.2, 0.28, 0.28, 0.4, trim)); // prettier-ignore
      else if (style === 'brick' || style === 'stone')
        for (let i = 0; i < 5; i++) out.push(box(x - a * (i % 2 ? 0.1 : 0.16), y0 + 0.1 + i * 0.56, z - b * (i % 2 ? 0.16 : 0.1), i % 2 ? 0.3 : 0.42, 0.34, i % 2 ? 0.42 : 0.3, trim)); // prettier-ignore
      else out.push(box(x - a * 0.04, y0, z - b * 0.04, 0.2, STOREY, 0.2, trim));
    }
  return out;
}

/** Building material as it lies there: how much of a heap one of each is, and what it looks like. */
type Heap = (n: number, rnd: () => number) => PropPart[];
const HEAPS: readonly [tag: string, heap: Heap][] = [
  ['material:brick', (n) => stack(n / 3, 4, (i, y) => box(((i % 2) - 0.5) * 0.62, y, (Math.floor(i / 2) - 0.5) * 0.62, 0.56, 0.4, 0.56, i % 3 ? '#b8684f' : '#ad5f48'))],
  ['material:mortar', (n) => stack(n / 2, 3, (i, y) => box(((i % 3) - 1) * 0.5, y, i % 2 ? 0.06 : -0.06, 0.46, 0.17, 0.72, i % 2 ? '#cfc9ba' : '#c2bbaa'))],
  ['material:stone', (n, r) => stack(n, 6, (i, y) => box((r() - 0.5) * (1.4 - y), y * 0.8, (r() - 0.5) * (1.2 - y), 0.5, 0.34, 0.42, shade('#a09a8e', (r() - 0.5) * 0.2)))],
  ['material:beam', (n) => stack(n / 3, 4, (i, y) => box(0, y, ((i % 4) - 1.5) * 0.26, 2.6, 0.2, 0.2, i % 2 ? '#c59d6c' : '#b98d5e'))],
  ['material:wood', (n) => stack(n / 8, 1, (i, y) => box(0, y, 0, 2.5, 0.16, 0.8, i % 2 ? '#d3b07f' : '#c6a06c'))],
  ['material:log', (n) => stack(n / 4, 3, (i, y) => box(0, y, ((i % 3) - 1) * 0.34, 2.2, 0.3, 0.3, i % 2 ? '#7d5c3d' : '#8d6844'))],
  ['material:tile', (n) => stack(n / 2, 4, (i, y) => box(((i % 2) - 0.5) * 0.56, y, (Math.floor(i / 2) - 0.5) * 0.44, 0.5, 0.36, 0.36, i % 2 ? '#a9553f' : '#b26049'))],
  ['material:sheet', (n) => stack(n / 6, 1, (i, y) => box(0, y, 0, 2, 0.08, 0.95, i % 2 ? '#9aa1a7' : '#8c9298'))],
  ['material:hull', (n) => stack(n / 4, 1, (i, y) => box(0, y, 0, 1.6, 0.14, 1.1, i % 2 ? '#cfd5d8' : '#bcc4c9'))],
  ['material:straw', (n) => stack(n / 3, 3, (i, y) => box(((i % 3) - 1) * 0.72, y, 0, 0.66, 0.42, 0.9, i % 2 ? '#dcc06d' : '#d0b25c'))],
  ['material:stick', (n) => stack(n / 6, 3, (i, y) => box(0, y, ((i % 3) - 1) * 0.36, 1.7, 0.24, 0.3, i % 2 ? '#7a6148' : '#8b7156'))],
  ['material:daub', (n) => [cyl(0, 0, 0, Math.min(1.9, 0.7 + n * 0.07), Math.min(0.9, 0.3 + n * 0.03), '#9b7c57', 0.3)]],
  ['material:glass', () => [box(0, 0, 0, 1.3, 0.1, 0.5, '#8d6844'), box(0, 0.1, 0.05, 1.2, 1.1, 0.12, '#a9c8d6')]],
  ['material:metal', (n) => stack(n / 4, 4, (i, y) => box(0, y, ((i % 4) - 1.5) * 0.18, 2.2, 0.12, 0.12, i % 2 ? '#7d868d' : '#b87a4b'))],
]; // prettier-ignore
function stack(n: number, row: number, one: (i: number, y: number) => PropPart): PropPart[] {
  const out: PropPart[] = [];
  let [y, high] = [0, 0];
  for (let i = 0; i < Math.min(24, Math.max(1, Math.ceil(n))); i++) {
    if (i && i % row === 0) y += high;
    const p = one(i, y);
    high = p.h;
    out.push(p);
  }
  return out;
}
/** The heaps beside a house, one for each kind of thing lying there. */
export function heapsOf(stock: Readonly<Record<string, number>>, tagsOf: (item: string) => readonly string[], seed: number): PropPart[][] {
  const rnd = seededRandom(seed);
  return HEAPS.flatMap(([tag, heap]) => {
    const n = Object.entries(stock).reduce((sum, [id, k]) => sum + (tagsOf(id).includes(tag) ? k : 0), 0);
    return n > 0 ? [heap(n, rnd)] : [];
  });
}

/** Poles and planks along the west side while the walls and the roof go up, and a ladder at the front. */
export function scaffold(plan: HousePlan, fall: number): PropPart[] {
  const { d: D } = houseSize(plan);
  const [pole, plank] = ['#9aa1a7', '#c9a56f'];
  const high = plinthOf(fall) + plan.floors.length * STOREY;
  const out: PropPart[] = [];
  const n = plan.d;
  for (let i = 0; i <= n; i++) for (const x of [-0.5, 0.5]) out.push({ ...cyl(x, 0, -D / 2 + (i * D) / n, 0.08, high + 0.9, pole), line: true });
  for (let y = 1.7; y < high; y += 2.1) out.push(box(0, y, 0, 0.95, 0.07, D + 0.2, plank), { ...box(-0.5, y + 0.95, 0, 0.05, 0.05, D, pole), line: true }); // prettier-ignore
  return out;
}
/** A plank across two trestles, with a saw left lying on it. */
export const trestles = (): PropPart[] => {
  const wood = '#b98d5e';
  return [
    ...[-0.7, 0.7].flatMap((x) => [box(x, 0.72, 0, 0.1, 0.1, 0.8, wood), ...[-0.32, 0.32].map((z) => limb(x, 0, z * 1.25, 0, 0.74, -z * 0.6, 0.07, wood, 1))]),
    box(0, 0.82, 0, 2.3, 0.06, 0.34, '#d3b07f'),
    box(0.35, 0.88, 0.02, 0.5, 0.03, 0.12, '#aeb8c2'),
    box(0.05, 0.88, 0.02, 0.14, 0.05, 0.13, '#b4473d'),
  ];
}; // prettier-ignore
export const houseSeed = (id: string): number => hashText(`house|${id}`);
