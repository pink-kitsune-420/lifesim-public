// A drawing is strokes, not a picture: small in a save and between players, sharp in every view, and every world can lay
// them down its own way. They are kept as one short text: strokes parted by dots, each a colour, a width, and its points.

/** One pull of the brush. Points go from 0 to 1 across the drawing and from 0 at the top to 1 at the bottom. */
export interface PenStroke {
  /** Which of `COLORS`. */
  color: number;
  /** Which of `WIDTHS`. */
  width: number;
  points: readonly (readonly [number, number])[];
}

export const COLORS: readonly string[] = [
  '#1d1b1f', '#5b5a60', '#a8a6a4', '#f7f4ec', '#8f1f28', '#d63a34', '#f06f5a', '#f59a3c',
  '#f7cf45', '#fff0a3', '#5c7a2e', '#4caf50', '#9ddc7a', '#1f7f78', '#46c5c0', '#a9e6ee',
  '#1f3f8f', '#3b82e0', '#8fb8f5', '#5a2d8c', '#9a5be0', '#d3a8f2', '#d63384', '#f7a6c8',
  '#4a2c1a', '#8a5a34', '#c89a63', '#a8481f', '#c9822b', '#e9d9b8', '#39ffb0', '#ff4fd8',
]; // prettier-ignore
/** Metres. */
export const WIDTHS: readonly number[] = [0.012, 0.025, 0.05, 0.1, 0.18];

/** The most points in one drawing, and strokes. */
export const MOST_POINTS = 3000;
export const MOST_STROKES = 500;
const FINE = 4095;
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const AT = new Map([...ABC].map((c, i) => [c, i]));
const SHAPE = /^[\w-]{2}(?:[\w-]{4})+$/;

const put = (v: number): string => {
  const n = Math.round(Math.min(1, Math.max(0, v)) * FINE);
  return ABC[n >> 6]! + ABC[n & 63]!;
};
const take = (s: string, i: number): number => ((AT.get(s[i]!)! << 6) | AT.get(s[i + 1]!)!) / FINE;

export function packStrokes(strokes: readonly PenStroke[]): string {
  return strokes
    .filter((s) => s.points.length)
    .map((s) => ABC[s.color]! + ABC[s.width]! + s.points.map(([x, y]) => put(x) + put(y)).join(''))
    .join('.');
}

export function unpackStrokes(text: string): PenStroke[] {
  if (!strokesFit(text)) return [];
  return text.split('.').map((s) => {
    const points: [number, number][] = [];
    for (let i = 2; i < s.length; i += 4) points.push([take(s, i), take(s, i + 2)]);
    return { color: AT.get(s[0]!)!, width: AT.get(s[1]!)!, points };
  });
}

/** Whether a text is a drawing of a size that may be kept. What comes from another player's computer can be anything. */
export function strokesFit(text: unknown): text is string {
  if (typeof text !== 'string' || !text || text.length > MOST_POINTS * 4 + MOST_STROKES * 3) return false;
  const all = text.split('.');
  return (
    all.length <= MOST_STROKES &&
    pointsIn(text) <= MOST_POINTS &&
    all.every((s) => SHAPE.test(s) && AT.get(s[0]!)! < COLORS.length && AT.get(s[1]!)! < WIDTHS.length)
  );
}
export const pointsIn = (text: string): number => {
  const strokes = text.split('.').length;
  return (text.length - (strokes - 1) - strokes * 2) / 4;
};

/** How many metres of line there are in a drawing of `w` by `h` metres. */
export function metresOf(text: string, w: number, h: number): number {
  let sum = 0;
  for (const { points } of unpackStrokes(text)) {
    // A dab is a little too.
    sum += 0.05;
    for (let i = 1; i < points.length; i++) sum += Math.hypot((points[i]![0] - points[i - 1]![0]) * w, (points[i]![1] - points[i - 1]![1]) * h);
  }
  return sum;
}

/** Leaves out the points that a line passes through anyway. `near` is how far off is not seen. */
export function thinOut(points: readonly (readonly [number, number])[], near = 0.0016): (readonly [number, number])[] {
  if (points.length < 3) return [...points];
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const todo: [number, number][] = [[0, points.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop()!;
    const [ax, ay] = points[a]!;
    const [dx, dy] = [points[b]![0] - ax, points[b]![1] - ay];
    const len = Math.hypot(dx, dy);
    let [far, at] = [near, -1];
    for (let i = a + 1; i < b; i++) {
      const [x, y] = [points[i]![0] - ax, points[i]![1] - ay];
      const off = len < 1e-9 ? Math.hypot(x, y) : Math.abs(x * dy - y * dx) / len;
      if (off > far) [far, at] = [off, i];
    }
    if (at < 0) continue;
    keep[at] = 1;
    todo.push([a, at], [at, b]);
  }
  return points.filter((_, i) => keep[i]);
}
