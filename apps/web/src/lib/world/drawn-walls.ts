// Walls to draw on, and how what is drawn on them looks. Nothing here knows about 3D or a page.
import { COLORS, unpackStrokes, WIDTHS, type Drawing, type DrawingTool, type Face, type PenStroke, type Work } from '@lifesim/bundled';
import type { OutdoorObject } from './open-world';
import { seededRandom, type PropPart } from './prop-parts';

type Look = DrawingTool['look'];
/** A drawing with how to lay it down. `n` is 0 for the one still being made. */
export type ShownDrawing = Omit<Drawing, 'by' | 'at'> & { look: Look };
/** How somebody moves who draws with it. */
export const DRAWS: Record<Look, string> = {
  spray: 'spraying',
  brush: 'brushing',
  chalk: 'chalking',
  charcoal: 'chalking',
  light: 'chalking',
};
/** A patch of wall within arm's reach. */
export interface WallSpot extends Pick<Work, 'place' | 'x' | 'y' | 'z' | 'face' | 'w' | 'h'> {
  o: OutdoorObject;
}

/** As far as two arms go, and from the knee to as high as anybody reaches. */
export const PATCH = { w: 2.6, y: 0.42, h: 1.96 };
const ARM_M = 1.9;
/** How far in front of or behind the wall itself something still is part of it: a sill, a timber, a corner stone. */
const DEEP = [-0.14, 0.22] as const;

interface Side {
  face: Face;
  /** Along the wall, to the right for whoever looks at it, and out of it. */
  right: readonly [x: number, z: number];
  out: readonly [x: number, z: number];
}
export const SIDES: Record<Face, Side> = {
  z: { face: 'z', right: [1, 0], out: [0, 1] },
  '-z': { face: '-z', right: [-1, 0], out: [0, -1] },
  x: { face: 'x', right: [0, -1], out: [1, 0] },
  '-x': { face: '-x', right: [0, 1], out: [-1, 0] },
};
/** The one of its four sides that a box shows to `side`: how far out it is, and what it covers, from the middle of its house. */
interface Plate {
  p: PropPart;
  out: number;
  u0: number;
  u1: number;
  y0: number;
  y1: number;
}
function platesOf(parts: readonly PropPart[], { right, out }: Side): Plate[] {
  const list: Plate[] = [];
  for (const p of parts) {
    if (p.s !== 'box' || p.yaw || p.lean || p.top || p.hangs || p.board) continue;
    const [half, deep] = out[0] ? [p.d / 2, p.w / 2] : [p.w / 2, p.d / 2];
    const u = p.x * right[0] + p.z * right[1];
    list.push({ p, out: p.x * out[0] + p.z * out[1] + deep, u0: u - half, u1: u + half, y0: p.y, y1: p.y + p.h });
  }
  return list;
}
const isGlass = (p: PropPart) => !!p.glass || p.pane !== undefined || !!p.glow;
const over = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

/** The patch of wall somebody at `me` would draw on, or null when there is none within reach. */
export function wallBeside(houses: readonly OutdoorObject[], me: { x: number; y: number; z: number }): WallSpot | null {
  let best: { spot: WallSpot; far: number } | null = null;
  for (const o of houses) {
    if (o.kind !== 'building' || o.afloat) continue;
    const [dx, dz] = [me.x - o.x, me.z - o.z];
    if (Math.abs(dx) > o.w / 2 + ARM_M + 1 || Math.abs(dz) > o.d / 2 + ARM_M + 1 || Math.abs(me.y - o.y) > 1.2) continue;
    for (const side of Object.values(SIDES)) {
      const [away, along] = [dx * side.out[0] + dz * side.out[1], dx * side.right[0] + dz * side.right[1]];
      if (away <= 0) continue;
      const plates = platesOf(o.parts, side).filter((q) => q.out < away + 0.05 && q.out > away - ARM_M && q.y0 < 2.2 && q.y1 > 0.4);
      // The wall is the largest thing there: a chimney breast or a buttress only if somebody stands right before it.
      const walls = plates.filter(
        (q) => !isGlass(q.p) && (!!q.p.finish || q.u1 - q.u0 > 1.8) && q.y1 - q.y0 > 1.2 && over(q.u0, q.u1, along - 1, along + 1) > 0.5,
      );
      const wall = walls.sort((a, b) => b.out - a.out)[0];
      if (!wall) continue;
      const far = away - wall.out;
      if (best && best.far <= far) continue;
      const flat = walls.filter((q) => Math.abs(q.out - wall.out) < 0.03);
      const inWay = plates.filter(
        (q) => q.out > wall.out + 0.005 && q.out < wall.out + 0.5 && (isGlass(q.p) || (q.y1 - q.y0 > 1.7 && q.u1 - q.u0 > 0.7 && !q.p.finish)),
      );
      const score = (u: number) => {
        const [a, b] = [u - PATCH.w / 2, u + PATCH.w / 2];
        const [lo, hi] = [PATCH.y, PATCH.y + PATCH.h];
        const area = (q: Plate) => over(q.u0, q.u1, a, b) * over(q.y0, q.y1, lo, hi);
        return flat.reduce((s, q) => s + area(q), 0) - inWay.reduce((s, q) => s + area(q), 0) - Math.abs(u - along) * 0.5;
      };
      let [at, most] = [along, -Infinity];
      for (let i = -5; i <= 5; i++) {
        const s = score(along + i * 0.25);
        if (s > most + 1e-6) [at, most] = [along + i * 0.25, s];
      }
      if (most < PATCH.w * PATCH.h * 0.3) continue;
      const [x, z] = [0, 1].map((k) => o[k ? 'z' : 'x'] + side.right[k]! * at + side.out[k]! * wall.out) as [number, number];
      best = { far, spot: { o, ...(o.placeId ? { place: o.placeId } : {}), x, y: PATCH.y, z, face: side.face, w: PATCH.w, h: PATCH.h } };
    }
  }
  return best?.spot ?? null;
}

/** Room for something of `w` by `h` metres on a side of a house: bare wall, clear of windows, doors and pipes. */
export interface Room {
  x: number;
  z: number;
  y: number;
  face: Face;
}
export function roomsOnWall(o: OutdoorObject, face: Face, w: number, h: number): Room[] {
  const side = SIDES[face];
  const plates = platesOf(o.parts, side).filter((q) => q.y0 < 2.6 && q.y1 > 0.3);
  const area = (q: Plate) => (q.u1 - q.u0) * (Math.min(q.y1, 2.6) - Math.max(0.3, q.y0));
  const walls = plates.filter((q) => !isGlass(q.p) && q.y1 - q.y0 > 1.2 && q.u1 - q.u0 > 0.4);
  const wall = [...walls].sort((a, b) => area(b) - area(a) || b.out - a.out)[0];
  if (!wall) return [];
  const flat = walls.filter((q) => Math.abs(q.out - wall.out) < 0.03);
  const inWay = plates.filter((q) => q.out > wall.out + 0.006 && q.out < wall.out + 1.2);
  const out: Room[] = [];
  const [from, to] = [Math.min(...flat.map((q) => q.u0)) + w / 2 + 0.08, Math.max(...flat.map((q) => q.u1)) - w / 2 - 0.08];
  for (let u = from; u <= to; u += 0.2)
    for (const y of [0.95, 0.6, 1.25]) {
      if (y + h > 2.4) continue;
      const [a, b, lo, hi] = [u - w / 2, u + w / 2, y, y + h];
      const on = (q: Plate) => over(q.u0, q.u1, a, b) * over(q.y0, q.y1, lo, hi);
      if (flat.reduce((n, q) => n + on(q), 0) < w * h * 0.98 || inWay.some((q) => on(q) > 0.012)) continue;
      out.push({ x: o.x + side.right[0] * u + side.out[0] * wall.out, z: o.z + side.right[1] * u + side.out[1] * wall.out, y, face });
      break;
    }
  return out;
}

/** The house a drawing is on. */
export function houseOf(houses: Iterable<OutdoorObject>, d: Pick<ShownDrawing, 'x' | 'z' | 'place'>): OutdoorObject | null {
  let best: { o: OutdoorObject; past: number } | null = null;
  for (const o of houses) {
    if (o.kind !== 'building' || (d.place && o.placeId !== d.place)) continue;
    // Houses in a row touch: the one it is on, not the one it is next to.
    const past = Math.max(0, Math.abs(d.x - o.x) - o.w / 2) + Math.max(0, Math.abs(d.z - o.z) - o.d / 2);
    if (Math.abs(d.x - o.x) < o.w / 2 + 0.6 && Math.abs(d.z - o.z) < o.d / 2 + 0.6 && (!best || past < best.past)) best = { o, past };
  }
  return best?.o ?? null;
}

/** One flat piece of what a drawing lies on: across and up the drawing from 0 to 1, and metres out from the wall. */
export interface Patch {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
  out: number;
}
/** What of a house a drawing lies on, so that paint goes over sill, timber and corner stone as over the wall, but not over the glass. */
export function patchesUnder(
  o: Pick<OutdoorObject, 'x' | 'z'>,
  parts: readonly PropPart[],
  d: Pick<ShownDrawing, 'x' | 'y' | 'z' | 'face' | 'w' | 'h'>,
): Patch[] {
  const side = SIDES[d.face];
  const [dx, dz] = [d.x - o.x, d.z - o.z];
  const [at, plane] = [dx * side.right[0] + dz * side.right[1], dx * side.out[0] + dz * side.out[1]];
  const [a, b] = [at - d.w / 2, at + d.w / 2];
  const list: Patch[] = [];
  for (const q of platesOf(parts, side)) {
    const out = q.out - plane;
    if (isGlass(q.p) || out < DEEP[0] || out > DEEP[1]) continue;
    const [u0, u1, v0, v1] = [Math.max(a, q.u0), Math.min(b, q.u1), Math.max(d.y, q.y0), Math.min(d.y + d.h, q.y1)];
    if (u1 - u0 < 0.004 || v1 - v0 < 0.004) continue;
    list.push({ u0: (u0 - a) / d.w, u1: (u1 - a) / d.w, v0: (v0 - d.y) / d.h, v1: (v1 - d.y) / d.h, out });
  }
  return list;
}

/** The first `share` of what was drawn, in the order it was drawn. */
export function partOf(strokes: readonly PenStroke[], share: number): PenStroke[] {
  let left = Math.round(strokes.reduce((n, s) => n + s.points.length, 0) * Math.min(1, Math.max(0, share)));
  const part: PenStroke[] = [];
  for (const s of strokes) {
    if (left <= 0) break;
    part.push({ ...s, points: s.points.slice(0, left) });
    left -= s.points.length;
  }
  return part;
}

type Pen = CanvasRenderingContext2D;
/** A line through all of its points, without corners. */
/** Along the points of a stroke: gentle bends run on in a curve, and a sharp corner stays a corner. */
function trace(c: Pen, s: PenStroke, w: number, h: number): void {
  const at = (i: number) => [s.points[i]![0] * w, s.points[i]![1] * h] as const;
  const last = s.points.length - 1;
  const [x0, y0] = at(0);
  c.beginPath();
  c.moveTo(x0, y0);
  if (!last) c.lineTo(x0 + 0.01, y0);
  for (let i = 1; i < last; i++) {
    const [[ox, oy], [x, y], [nx, ny]] = [at(i - 1), at(i), at(i + 1)];
    const [ax, ay, bx, by] = [x - ox, y - oy, nx - x, ny - y];
    if (ax * bx + ay * by < 0.5 * Math.hypot(ax, ay) * Math.hypot(bx, by)) {
      c.lineTo(x, y);
      c.lineTo((x + nx) / 2, (y + ny) / 2);
    } else c.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
  }
  if (last) c.lineTo(...at(last));
  c.stroke();
}

/** Lays strokes down on a picture of `w` by `h` pixels, `px` to a metre. The same strokes always look the same; `first` is how many went before. */
export function paintStrokes(c: Pen, w: number, h: number, px: number, strokes: readonly PenStroke[], look: Look, first = 0): void {
  c.save();
  c.lineCap = c.lineJoin = 'round';
  strokes.forEach((s, i) => {
    const n = first + i;
    if (!s.points.length) return;
    const rnd = seededRandom(n * 7919 + s.points.length * 31 + Math.round(s.points[0]![0] * 4095));
    const wide = Math.max(1, WIDTHS[s.width]! * px);
    c.strokeStyle = c.fillStyle = COLORS[s.color]!;
    const pass = (k: number, a: number) => ((c.lineWidth = wide * k), (c.globalAlpha = a), trace(c, s, w, h));
    if (look === 'spray') {
      for (const [k, a] of [[1.7, 0.1], [1.35, 0.2], [1.05, 0.45], [0.75, 0.92]] as const) pass(k, a); // prettier-ignore
      // Mist beside the line, and a run where the can stood still or began.
      c.globalAlpha = 0.5;
      const step = Math.max(1, Math.floor(s.points.length / 40));
      for (let i = 0; i < s.points.length; i += step)
        for (let k = 0; k < 3; k++) {
          const [turn, far] = [rnd() * Math.PI * 2, wide * (0.6 + rnd() * 0.55)];
          const r = Math.max(0.5, wide * 0.025 * (0.5 + rnd()));
          c.fillRect(s.points[i]![0] * w + Math.cos(turn) * far, s.points[i]![1] * h + Math.sin(turn) * far, r, r);
        }
      if (s.width >= 2 && rnd() < 0.4) {
        const [x, y] = s.points[Math.floor(rnd() * s.points.length)]!;
        c.globalAlpha = 0.9;
        c.lineWidth = Math.max(1, wide * 0.12);
        c.beginPath();
        c.moveTo(x * w, y * h);
        c.lineTo(x * w, y * h + wide * (1 + rnd() * 2.2));
        c.stroke();
      }
    } else if (look === 'light') {
      for (const [k, a] of [[4.2, 0.09], [2.6, 0.18], [1.3, 0.75]] as const) pass(k, a); // prettier-ignore
      c.strokeStyle = '#ffffff';
      pass(0.45, 0.85);
    } else if (look === 'brush') pass(1, 0.97);
    else pass(1, look === 'chalk' ? 0.82 : 0.88);
  });
  if (look === 'chalk' || look === 'charcoal') {
    // It only catches on what stands out of the wall.
    const rnd = seededRandom(17);
    const grain = Math.max(1, px * 0.006);
    c.globalCompositeOperation = 'destination-out';
    c.globalAlpha = 0.75;
    c.fillStyle = '#000000';
    for (let i = (w * h) / (grain * grain * 9); i > 0; i--) c.fillRect(rnd() * w, rnd() * h, grain * (0.6 + rnd() * 1.6), grain);
  }
  c.restore();
}
export const paintDrawing = (c: Pen, w: number, h: number, d: Pick<ShownDrawing, 'strokes' | 'look' | 'w'>): void =>
  paintStrokes(c, w, h, w / d.w, unpackStrokes(d.strokes), d.look);

const shade = (hex: string, k: number) => `#${[1, 3, 5].map((i) => Math.round(Math.min(255, Math.max(0, parseInt(hex.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join('')}`; // prettier-ignore
/** A close look at the wall itself, to draw on. */
export function paintWall(c: Pen, w: number, h: number, spot: WallSpot): void {
  const side = SIDES[spot.face];
  const [dx, dz] = [spot.x - spot.o.x, spot.z - spot.o.z];
  const [at, plane] = [dx * side.right[0] + dz * side.right[1], dx * side.out[0] + dz * side.out[1]];
  const px = w / spot.w;
  const plates = platesOf(spot.o.parts, side).filter((q) => q.out - plane > -0.3 && q.out - plane < 0.6 && !q.p.fine).sort((a, b) => a.out - b.out); // prettier-ignore
  c.fillStyle = '#4a4650';
  c.fillRect(0, 0, w, h);
  for (const q of plates) {
    const [x, y] = [(q.u0 - at + spot.w / 2) * px, h - (q.y1 - spot.y) * px];
    const [pw, ph] = [(q.u1 - q.u0) * px, (q.y1 - q.y0) * px];
    if (x > w || y > h || x + pw < 0 || y + ph < 0) continue;
    c.save();
    c.beginPath();
    c.rect(x, y, pw, ph);
    c.clip();
    c.fillStyle = q.p.c;
    c.fillRect(x, y, pw, ph);
    const f = q.p.finish;
    const course = f === 'brick' ? 0.075 : f === 'ashlar' ? 0.32 : f === 'rubble' ? 0.22 : f === 'boards' ? 0.16 : 0;
    if (course) {
      // Measured from the house, so that courses run on from one piece of wall to the next.
      const long = f === 'brick' ? 0.225 : f === 'ashlar' ? 0.7 : f === 'rubble' ? 0.38 : 2.4;
      const rnd = seededRandom(5);
      c.strokeStyle = shade(q.p.c, 0.84);
      c.lineWidth = Math.max(1, px * 0.007);
      c.beginPath();
      for (let row = Math.floor(spot.y / course); row * course < spot.y + spot.h; row++) {
        const yy = h - (row * course - spot.y) * px;
        c.moveTo(0, yy);
        c.lineTo(w, yy);
        const from = Math.floor((at - spot.w / 2) / long) - 1;
        for (let k = from; k * long < at + spot.w / 2 + long; k++) {
          const xx = (k * long + (row % 2 ? long / 2 : 0) - at + spot.w / 2) * px;
          c.moveTo(xx, yy);
          c.lineTo(xx, yy - course * px);
          if (rnd() < 0.16) {
            c.fillStyle = shade(q.p.c, 0.9 + rnd() * 0.2);
            c.fillRect(xx, yy - course * px, long * px, course * px);
          }
        }
      }
      c.stroke();
    }
    if (q.out - plane < DEEP[0]) {
      // Round the corner or far behind: nothing sticks there.
      c.fillStyle = 'rgba(16, 12, 22, 0.6)';
      c.fillRect(x, y, pw, ph);
    }
    c.restore();
    c.strokeStyle = 'rgba(20, 16, 24, 0.4)';
    c.lineWidth = Math.max(1, px * 0.006);
    if (!f || isGlass(q.p)) c.strokeRect(x, y, pw, ph);
  }
}
