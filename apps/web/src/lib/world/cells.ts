// A cell: barred on three sides against a wall, its gate shut, with what is in there and where one stands. The same in a
// walkable building and in a room of its own.
import type { PropKind } from './prop-parts';

interface Box {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}
interface Point {
  x: number;
  z: number;
}
export interface CellPiece extends Point {
  id: string;
  shape: PropKind;
  w: number;
  d: number;
  turns?: 1;
  /** Behind the gate, where nobody has to get to it. */
  inside?: true;
}
/** A cell where it stands, bars and all, and the spots in it. */
export interface Cell extends Box {
  /** Where whoever is in there stands. */
  stand: Point;
  gate: Point;
  /** Which way it looks, one metre. */
  out: Point;
  /** Outside, beside the gate, so that whoever stands there hides nobody. */
  before: Point;
  bunk: Point;
  basin: Point | null;
  /** The bare bit of the wall at its back. */
  wall: Point;
}

export const CELL_D = 2.5;
/** What a cell this wide is made of, the wall behind it at -z: with one of its own where it only backs on to the next room. */
export function cellPieces(w: number, back = false, side: PropKind = 'cell-bars'): CellPiece[] {
  const [half, front] = [w / 2, CELL_D / 2 - 0.05];
  const gate = 0.95;
  const roomy = w >= 2.4;
  return [
    ...(back ? [{ id: 'cell-back', shape: 'cell-back', w, d: 0.06, x: 0, z: -CELL_D / 2 - 0.03, inside: true } as const] : []),
    { id: 'cell-side-w', shape: side, w: CELL_D - 0.1, d: 0.09, x: -half + 0.045, z: -0.05, turns: 1 },
    { id: 'cell-side-e', shape: side, w: CELL_D - 0.1, d: 0.09, x: half - 0.045, z: -0.05, turns: 1 },
    { id: 'cell-front', shape: 'cell-bars', w: w - gate, d: 0.09, x: -gate / 2, z: front },
    { id: 'cell-gate', shape: 'cell-gate', w: gate, d: 0.09, x: half - gate / 2, z: front },
    { id: 'cell-bunk', shape: 'bunk', w: 0.78, d: 1.9, x: -half + 0.52, z: -0.28, inside: true },
    { id: 'cell-toilet', shape: 'toilet', w: 0.46, d: 0.58, x: half - 0.38, z: -CELL_D / 2 + 0.32, inside: true },
    ...(roomy ? [{ id: 'cell-basin', shape: 'cell-basin', w: 0.42, d: 0.34, x: half - 0.98, z: -CELL_D / 2 + 0.2, inside: true } as const] : []),
  ];
}
/** How many cells go side by side in so much wall. */
export const cellsIn = (w: number): number => Math.max(1, Math.floor(w / 2.4));
/** A row of them from one end to the other, with solid walls in between. */
export function cellRow(w: number, n = cellsIn(w), back = false): CellPiece[] {
  return Array.from({ length: n }, (_, i) =>
    cellPieces(w / n, back, 'cell-wall')
      // The wall to the one before is there already.
      .filter((p) => !i || p.id !== 'cell-side-w')
      .map((p) => ({ ...p, id: i ? `${p.id}-${i + 1}` : p.id, x: p.x + ((i + 0.5) / n - 0.5) * w })),
  ).flat();
}

/** Where somebody is heard: the seat of whoever decides, and where one stands in front of them. */
export interface Bench {
  seat: Point;
  dock: Point;
}
/** The one in a room, by the names of what stands in it. */
export function benchAmong(boxes: readonly (Box & { id: string })[]): Bench | null {
  const [chair, bench] = ['judge-chair', 'judge-bench'].map((id) => boxes.find((b) => b.id === id));
  if (!chair || !bench) return null;
  const [seat, desk] = [mid(chair), mid(bench)];
  const d = Math.hypot(desk.x - seat.x, desk.z - seat.z) || 1;
  const [ux, uz] = [(desk.x - seat.x) / d, (desk.z - seat.z) / d];
  // Between the bench and the tables, and to one side: whoever looks on sees them both.
  return { seat, dock: { x: desk.x + ux * 1.15 - Math.abs(uz) * 0.95, z: desk.z + uz * 1.15 - Math.abs(ux) * 0.95 } };
}

const mid = (b: Box): Point => ({ x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 });
/** The cells among the things in a room, by the names of their pieces. */
export function cellsAmong(boxes: readonly (Box & { id: string })[]): Cell[] {
  const cells = new Map<string, Map<string, Box>>();
  for (const b of boxes) {
    const [, what, n = ''] = /^cell-(back|side-w|side-e|front|gate|bunk|toilet|basin)(-\d+)?$/.exec(b.id) ?? [];
    if (what) cells.set(n, (cells.get(n) ?? new Map<string, Box>()).set(what, b));
  }
  return [...cells.values()].flatMap((parts) => {
    const [gate, bunk, toilet] = [parts.get('gate'), parts.get('bunk'), parts.get('toilet')];
    if (!gate || !bunk || !toilet) return [];
    const all = [...parts.values()];
    const box = {
      minX: Math.min(...all.map((b) => b.minX)),
      maxX: Math.max(...all.map((b) => b.maxX)),
      minZ: Math.min(...all.map((b) => b.minZ)),
      maxZ: Math.max(...all.map((b) => b.maxZ)),
    };
    const [g, c, t] = [mid(gate), mid(box), mid(toilet)];
    // Which way it looks: from the back wall to the gate.
    const across = gate.maxX - gate.minX > gate.maxZ - gate.minZ;
    const out = across ? { x: 0, z: Math.sign(g.z - c.z) } : { x: Math.sign(g.x - c.x), z: 0 };
    const side = across ? { x: Math.sign(c.x - g.x) * 0.95, z: 0 } : { x: 0, z: Math.sign(c.z - g.z) * 0.95 };
    const basin = parts.get('basin');
    return [
      {
        ...box,
        gate: g,
        out,
        stand: { x: g.x - out.x * 0.85, z: g.z - out.z * 0.85 },
        before: { x: g.x + out.x * 0.8 + side.x, z: g.z + out.z * 0.8 + side.z },
        bunk: mid(bunk),
        basin: basin ? mid(basin) : null,
        wall: across ? { x: c.x, z: t.z } : { x: t.x, z: c.z },
      },
    ];
  });
}
export const within = (b: Box, p: Point, by = 0): boolean => p.x > b.minX + by && p.x < b.maxX - by && p.z > b.minZ + by && p.z < b.maxZ - by;
