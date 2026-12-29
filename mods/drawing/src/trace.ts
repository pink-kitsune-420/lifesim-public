// A picture turned into something that can be drawn: strokes with the colours and widths of whatever is in the hand, the
// way somebody would go about it. First the big shapes, filled in back and forth, then the outlines. What comes out is
// an ordinary drawing: small, sharp, and nothing of the picture is kept.
import { COLORS, MOST_POINTS, MOST_STROKES, thinOut, WIDTHS, type PenStroke } from './strokes';
import type { DrawingTool } from './tools';

/** RGBA, row by row, as a canvas gives it. */
export interface Pixels {
  data: ArrayLike<number>;
  width: number;
  height: number;
}
type Lab = readonly [l: number, a: number, b: number];

/** Oklab: distances in it are how different two colours look. */
export function labOf(r: number, g: number, b: number): Lab {
  const f = (v: number) => (v <= 10.31 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  const [R, G, B] = [f(r), f(g), f(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
const gap = (p: Lab, q: Lab) => Math.hypot(p[0] - q[0], (p[1] - q[1]) * 1.6, (p[2] - q[2]) * 1.6);
const hex = (c: string): Lab => labOf(parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16));

/** The picture made as small as is needed: each square the average of what was there. `NaN` lightness where it was see-through. */
function shrink(px: Pixels, w: number, h: number): Lab[] {
  const out: Lab[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [x0, x1] = [Math.floor((x * px.width) / w), Math.max(Math.floor((x * px.width) / w) + 1, Math.floor(((x + 1) * px.width) / w))];
      const [y0, y1] = [Math.floor((y * px.height) / h), Math.max(Math.floor((y * px.height) / h) + 1, Math.floor(((y + 1) * px.height) / h))];
      let [r, g, b, a, n] = [0, 0, 0, 0, 0];
      for (let j = y0; j < Math.min(y1, px.height); j++)
        for (let i = x0; i < Math.min(x1, px.width); i++) {
          const k = (j * px.width + i) * 4;
          const alpha = px.data[k + 3]! / 255;
          r += px.data[k]! * alpha;
          g += px.data[k + 1]! * alpha;
          b += px.data[k + 2]! * alpha;
          a += alpha;
          n++;
        }
      out.push(n && a / n > 0.5 ? labOf(r / a, g / a, b / a) : [NaN, 0, 0]);
    }
  return out;
}

/** What is behind it: whatever reaches in from the edges in the colour most of the edge has. That stays bare wall. */
function behind(all: readonly Lab[], w: number, h: number): Uint8Array {
  const edge: number[] = [];
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) edge.push(y * w, y * w + w - 1);
  const bare = new Uint8Array(w * h);
  all.forEach((c, i) => Number.isNaN(c[0]) && (bare[i] = 1));
  const solid = edge.filter((i) => !bare[i]);
  // The edge colour that most of the edge is close to.
  let [ground, most]: [Lab | null, number] = [null, 0];
  for (let k = 0; k < solid.length; k += Math.max(1, Math.floor(solid.length / 40))) {
    const n = solid.reduce((s, i) => s + Number(gap(all[i]!, all[solid[k]!]!) < 0.07), 0);
    if (n > most) [ground, most] = [all[solid[k]!]!, n];
  }
  if (!ground || most < edge.length * 0.4) return bare;
  const todo = solid.filter((i) => gap(all[i]!, ground) < 0.09);
  for (const i of todo) bare[i] = 1;
  while (todo.length) {
    const i = todo.pop()!;
    const x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
      if (j >= 0 && j < w * h && !bare[j] && gap(all[j]!, ground) < 0.09) {
        bare[j] = 1;
        todo.push(j);
      }
  }
  return bare;
}

export interface TraceOptions {
  tool: Pick<DrawingTool, 'colors' | 'widths'>;
  /** Metres of what is drawn on. */
  w: number;
  h: number;
  /** How many colours at most. */
  colors?: number;
}

/** Strokes for a picture, in the middle of the wall and as large as fits. Empty when there is nothing to be seen on it. */
export function traceStrokes(px: Pixels, { tool, w, h, colors = 8 }: TraceOptions): PenStroke[] {
  if (!(px.width > 0 && px.height > 0 && w > 0 && h > 0)) return [];
  // As fine as there is room for: a busy picture has to do with a rougher drawing.
  for (const rough of [1, 1.25, 1.6, 2.1, 2.8, 4]) {
    const strokes = traced(px, tool, w, h, colors, rough);
    const points = strokes.reduce((n, s) => n + s.points.length, 0);
    if (points <= MOST_POINTS - 200 && strokes.length <= MOST_STROKES - 40) return strokes;
  }
  return [];
}

/** The squares of the picture looked at are this much smaller than those that are painted. */
const CLOSER = 3;

function traced(px: Pixels, tool: TraceOptions['tool'], w: number, h: number, most: number, rough: number): PenStroke[] {
  const size = Math.min(w / px.width, h / px.height) * 0.94;
  const [pw, ph] = [px.width * size, px.height * size];
  const near = (metres: number) => [...tool.widths].sort((a, b) => Math.abs(WIDTHS[a]! - metres) - Math.abs(WIDTHS[b]! - metres))[0]!;
  const [small, big] = [near((Math.min(pw, ph) / 75) * rough), near((Math.min(pw, ph) / 20) * rough)];
  const step = Math.max(WIDTHS[small]! * 0.84, Math.min(pw, ph) / 100) * rough;
  const [gw, gh] = [Math.max(6, Math.round(pw / step)), Math.max(6, Math.round(ph / step))];

  const [lw, lh] = [gw * CLOSER, gh * CLOSER];
  const close = shrink(px, lw, lh);
  const bare = behind(close, lw, lh);
  const all = tool.colors.map((c) => ({ c, lab: hex(COLORS[c]!) }));
  const nearest = (lab: Lab, from: typeof all) => from.reduce((m, p) => (gap(p.lab, lab) < gap(m.lab, lab) ? p : m));
  const count = new Map<number, number>();
  close.forEach((lab, i) => {
    if (bare[i]) return;
    const { c } = nearest(lab, all);
    count.set(c, (count.get(c) ?? 0) + 1);
  });
  const total = [...count.values()].reduce((a, b) => a + b, 0);
  if (total < 12) return [];
  // The colours it can't do without: there is much of them, and they are unlike the others.
  const few: typeof all = [];
  while (few.length < most) {
    const worth = (p: (typeof all)[number]) => (count.get(p.c) ?? 0) * Math.min(0.5, ...few.map((q) => gap(p.lab, q.lab))) ** 1.5;
    const best = all.filter((p) => !few.includes(p)).sort((a, b) => worth(b) - worth(a))[0];
    if (!best || worth(best) < total * 0.0006) break;
    few.push(best);
  }
  // Lines: dark ones, unless what it is drawn with has nothing dark or what is drawn is dark itself.
  const byLight = [...all].sort((a, b) => a.lab[0] - b.lab[0]);
  const light = few.reduce((sum, p) => sum + (p.lab[0] * (count.get(p.c) ?? 0)) / total, 0);
  const ink = byLight[0]!.lab[0] < 0.4 && light > 0.42 ? byLight[0]! : byLight.at(-1)!;
  const lined = (c: number) => c >= 0 && gap(all.find((p) => p.c === c)!.lab, ink.lab) < 0.16;

  // Each square gets the colour most of it has. Thin lines count for more, or they would be lost.
  const close1 = close.map((lab, i) => (bare[i] ? -1 : nearest(lab, few).c));
  const ids = new Int16Array(gw * gh);
  for (let y = 0; y < gh; y++)
    for (let x = 0; x < gw; x++) {
      const votes = new Map<number, number>();
      for (let j = 0; j < CLOSER; j++)
        for (let i = 0; i < CLOSER; i++) {
          const c = close1[(y * CLOSER + j) * lw + x * CLOSER + i]!;
          votes.set(c, (votes.get(c) ?? 0) + (lined(c) ? 1.7 : 1));
        }
      // All the dark ones stand together: a line that is a little paler at its edge is still one line.
      const ranked = [...votes].sort((a, b) => b[1] - a[1]);
      const dark = ranked.filter(([c]) => lined(c));
      const sum = dark.reduce((n, [, v]) => n + v, 0);
      ids[y * gw + x] = (sum > (ranked.find(([c]) => !lined(c))?.[1] ?? 0) ? dark : ranked)[0]![0];
    }
  rid(ids, gw, gh, lined);
  // One ink for all thin lines, whatever shade each bit of them had.
  const inks = few.filter((p) => lined(p.c)).sort((p, q) => (count.get(q.c) ?? 0) - (count.get(p.c) ?? 0));
  for (const { c } of inks.slice(1)) {
    const own = Uint8Array.from(ids, (k) => Number(k === c));
    const broad = grown(inner(own, gw, gh, 1), own, gw, gh);
    own.forEach((on, k) => on && !broad[k] && (ids[k] = inks[0]!.c));
  }

  const [ox, oy] = [(w - pw) / 2 / w, (h - ph) / 2 / h];
  const at = ([x, y]: readonly [number, number]): [number, number] => [ox + (x / gw) * (pw / w), oy + (y / gh) * (ph / h)];
  const strokes: PenStroke[] = [];
  const order = [...few].sort((a, b) => Number(lined(a.c)) - Number(lined(b.c)) || (count.get(b.c) ?? 0) - (count.get(a.c) ?? 0));
  const reach = Math.max(1, Math.round(WIDTHS[big]! / step / 2));
  for (const { c } of order) {
    let left: Uint8Array = Uint8Array.from(ids, (k) => Number(k === c));
    // The lines come on top, so the paint goes a little way under them.
    if (!lined(c))
      left = grown(
        left,
        Uint8Array.from(ids, (k) => Number(k === c || lined(k))),
        gw,
        gh,
      );
    if (lined(c)) {
      // What is thin is one line along its middle; what is thick has a clean edge.
      const thick = grown(inner(left, gw, gh, 1), left, gw, gh);
      const whole = left;
      for (const line of middles(whole, thick, gw, gh)) {
        const points = thinOut(smooth(line).map(at), 0.0024);
        strokes.push({ color: c, width: small, points });
      }
      left = thick;
      const edge = Int16Array.from(thick, (k) => (k ? 1 : -1));
      for (const line of outlines(edge, gw, gh, (p, q) => p !== q)) {
        const points = thinOut(smooth(line).map(at), 0.0024);
        if (points.length > 1) strokes.push({ color: c, width: small, points });
      }
    }
    // The inside of what is large with the big brush, and what that leaves with the small one.
    if (big !== small)
      for (const points of fill(inner(left, gw, gh, reach), gw, gh, reach * 2 - 1 || 1)) {
        strokes.push({ color: c, width: big, points: thinOut(points.map(at)) });
        cover(left, gw, gh, points, reach - 0.4);
      }
    for (const points of fill(left, gw, gh, 1)) strokes.push({ color: c, width: small, points: thinOut(points.map(at)) });
  }
  // Then a line round whatever has none of its own in the picture.
  const lab = new Map(all.map((p) => [p.c, p.lab]));
  const apart = (a: number, b: number) => a !== b && !lined(a) && !lined(b) && (a < 0 || b < 0 || gap(lab.get(a)!, lab.get(b)!) > 0.24);
  for (const line of outlines(ids, gw, gh, apart)) {
    const points = thinOut(smooth(line).map(at), 0.0024);
    if (points.length > 1) strokes.push({ color: ink.c, width: small, points });
  }
  return strokes;
}

/** Specks become part of what is round them, so that nobody has to dab at noise. */
function rid(ids: Int16Array, w: number, h: number, lined: (c: number) => boolean): void {
  const seen = new Uint8Array(w * h);
  for (let start = 0; start < ids.length; start++) {
    if (seen[start]) continue;
    const [color, spot, todo, round] = [ids[start]!, [start], [start], new Map<number, number>()];
    seen[start] = 1;
    while (todo.length) {
      const i = todo.pop()!;
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j < 0 || j >= ids.length) continue;
        if (ids[j] !== color) round.set(ids[j]!, (round.get(ids[j]!) ?? 0) + 1);
        else if (!seen[j]) {
          seen[j] = 1;
          spot.push(j);
          todo.push(j);
        }
      }
    }
    // Slivers between two colours are only where one runs into the other.
    const border = [...round.values()].reduce((a, b) => a + b, 0);
    const sliver = !lined(color) && color >= 0 && spot.length < border * 0.62 && round.size > 1;
    if ((spot.length > (lined(color) ? 2 : 3) && !sliver) || !round.size) continue;
    const to = [...round].sort((a, b) => b[1] - a[1])[0]![0];
    for (const i of spot) ids[i] = to;
  }
}

/** Squares with nothing else within `r` of them. */
function inner(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const out = new Uint8Array(mask.length);
  for (let y = r; y < h - r; y++)
    for (let x = r; x < w - r; x++) {
      let all = 1;
      for (let j = -r; all && j <= r; j++) for (let i = -r; all && i <= r; i++) if (i * i + j * j <= r * r + 1) all &= mask[(y + j) * w + x + i]!;
      out[y * w + x] = all;
    }
  return out;
}
/** One square more on every side, but not past `most`. */
function grown(mask: Uint8Array, most: Uint8Array, w: number, h: number): Uint8Array {
  const out = mask.slice();
  mask.forEach((on, i) => {
    if (!on) return;
    const x = i % w;
    for (let j = -w; j <= w; j += w)
      for (let k = -1; k <= 1; k++) if (x + k >= 0 && x + k < w && i + j >= 0 && i + j < w * h && most[i + j + k]) out[i + j + k] = 1;
  });
  return out;
}

/** The lines along the middle of whatever is thin, from where they begin to where they end or meet. */
function middles(mask: Uint8Array, thick: Uint8Array, w: number, h: number): [number, number][][] {
  const m = mask.slice();
  const on = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : m[y * w + x]!);
  const round = (x: number, y: number) => [on(x, y - 1), on(x + 1, y - 1), on(x + 1, y), on(x + 1, y + 1), on(x, y + 1), on(x - 1, y + 1), on(x - 1, y), on(x - 1, y - 1)]; // prettier-ignore
  // Peeled from each side in turn, one square at a time, and never one that holds two others together.
  let changed = true;
  while (changed) {
    changed = false;
    for (const side of [0, 4, 2, 6]) {
      const rim: number[] = [];
      m.forEach((v, i) => v && !round(i % w, Math.floor(i / w))[side] && rim.push(i));
      for (const i of rim) {
        const p = round(i % w, Math.floor(i / w));
        const parts = [0, 2, 4, 6].reduce((n, k) => n + Number(!p[k] && !!(p[k + 1] || p[(k + 2) % 8])), 0);
        if (parts !== 1 || p.reduce((a, b) => a + b, 0) < 2) continue;
        m[i] = 0;
        changed = true;
      }
    }
  }
  const left = new Set<number>();
  m.forEach((v, i) => v && !thick[i] && left.add(i));
  const beside = (i: number): number[] => {
    const x = i % w;
    // Straight ones before slanting ones.
    return [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]].filter(([dx]) => x + dx! >= 0 && x + dx! < w).map(([dx, dy]) => i + dx! + dy! * w); // prettier-ignore
  };
  const lines: [number, number][][] = [];
  const mid = (i: number): [number, number] => [(i % w) + 0.5, Math.floor(i / w) + 0.5];
  const free = (i: number) => beside(i).filter((j) => left.has(j));
  // Loose ends first, so that a line is not begun in its middle.
  for (const start of [...left].sort((a, b) => free(a).length - free(b).length)) {
    if (!left.has(start)) continue;
    const line = [start];
    left.delete(start);
    for (let ways = free(start); ways.length; ways = free(line.at(-1)!)) {
      const [last, was] = [line.at(-1)!, line.at(-2)];
      const next = was === undefined ? ways[0]! : (ways.find((j) => j - last === last - was) ?? ways[0]!);
      line.push(next);
      left.delete(next);
    }
    // Up to what it runs into, or round to where it began.
    for (const end of [0, 1]) {
      const [tip, inner] = end ? [line.at(-1)!, line.at(-2)] : [line[0]!, line[1]];
      const to = beside(tip).find((j) => j !== inner && m[j] && !left.has(j) && (line.length > 3 || !line.includes(j)));
      if (to !== undefined) end ? line.push(to) : line.unshift(to);
    }
    lines.push(line.map(mid));
  }
  return lines;
}

/** Takes away what a brush has been over. */
function cover(mask: Uint8Array, w: number, h: number, points: readonly (readonly [number, number])[], r: number): void {
  points.forEach(([bx, by], k) => {
    const [ax, ay] = points[Math.max(0, k - 1)]!;
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
    for (let t = 0; t <= n; t++) {
      const [cx, cy] = [ax + ((bx - ax) * t) / n - 0.5, ay + ((by - ay) * t) / n - 0.5];
      for (let y = Math.max(0, Math.ceil(cy - r)); y <= Math.min(h - 1, cy + r); y++)
        for (let x = Math.max(0, Math.ceil(cx - r)); x <= Math.min(w - 1, cx + r); x++)
          if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) mask[y * w + x] = 0;
    }
  });
}

/** Filled in back and forth, every `step` rows, as with a real brush: whatever hangs together is one pull where it can be. */
function fill(mask: Uint8Array, w: number, h: number, step: number): [number, number][][] {
  interface Pull { points: [number, number][]; x0: number; x1: number; right: boolean } // prettier-ignore
  const done: Pull[] = [];
  let open: Pull[] = [];
  for (let y = 0; y < h; y += step) {
    const next: Pull[] = [];
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      const x0 = x;
      while (x < w - 1 && mask[y * w + x + 1]) x++;
      const x1 = x;
      const from = open.find((p) => p.x0 <= x1 && p.x1 >= x0 && !next.includes(p));
      const pull: Pull = from ?? { points: [], x0, x1, right: false };
      if (!from) done.push(pull);
      pull.right = !pull.right;
      const ends: [number, number][] = x1 > x0 ? [[x0 + 0.5, y + 0.5], [x1 + 0.5, y + 0.5]] : [[x0 + 0.5, y + 0.5]]; // prettier-ignore
      pull.points.push(...(pull.right ? ends : ends.reverse()));
      [pull.x0, pull.x1] = [x0, x1];
      next.push(pull);
    }
    open = next;
  }
  return done.map((p) => p.points);
}

/** The borders between what looks different, as long lines through the corners of the squares. */
function outlines(ids: Int16Array, w: number, h: number, apart: (a: number, b: number) => boolean): [number, number][][] {
  const id = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : ids[y * w + x]!);
  const next = new Map<number, number[]>();
  const key = (x: number, y: number) => y * (w + 1) + x;
  const join = (a: number, b: number) => {
    for (const [p, q] of [[a, b], [b, a]] as const) next.set(p, [...(next.get(p) ?? []), q]); // prettier-ignore
  };
  for (let y = 0; y <= h; y++)
    for (let x = 0; x <= w; x++) {
      if (x < w && apart(id(x, y - 1), id(x, y))) join(key(x, y), key(x + 1, y));
      if (y < h && apart(id(x - 1, y), id(x, y))) join(key(x, y), key(x, y + 1));
    }
  const lines: [number, number][][] = [];
  const spot = (k: number): [number, number] => [k % (w + 1), Math.floor(k / (w + 1))];
  const drop = (a: number, b: number) => {
    for (const [p, q] of [[a, b], [b, a]] as const) next.set(p, next.get(p)!.filter((k) => k !== q)); // prettier-ignore
  };
  // From where three meet first, then the closed ones.
  const starts = [...next.keys()].sort((a, b) => Number(next.get(b)!.length % 2) - Number(next.get(a)!.length % 2));
  for (const start of starts)
    while (next.get(start)!.length) {
      const line = [spot(start)];
      let [at, was] = [start, -1];
      while (next.get(at)!.length) {
        const ways = next.get(at)!;
        // Straight on where it can.
        const on = was < 0 ? ways[0]! : (ways.find((k) => k - at === at - was) ?? ways[0]!);
        drop(at, on);
        [was, at] = [at, on];
        line.push(spot(at));
      }
      // A short one closes a gap in a line that is in the picture.
      if (line.length > 2) lines.push(line);
    }
  return lines.sort((a, b) => b.length - a.length);
}
/** Steps along squares become the line a hand would draw. */
function smooth(line: readonly [number, number][]): [number, number][] {
  const n = line.length;
  const round = n > 3 && line[0]![0] === line[n - 1]![0] && line[0]![1] === line[n - 1]![1];
  let out = line.map(([x, y]) => [x, y] as [number, number]);
  for (let k = 0; k < 2; k++)
    out = out.map(([x, y], i) => {
      if (!round && (i === 0 || i === n - 1)) return [x, y];
      const [a, b] = [out[i === 0 ? n - 2 : i - 1]!, out[i === n - 1 ? 1 : i + 1]!];
      return [(a[0] + x * 2 + b[0]) / 4, (a[1] + y * 2 + b[1]) / 4];
    });
  return out;
}
