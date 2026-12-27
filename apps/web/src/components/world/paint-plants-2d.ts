import { gustAt, speck } from '../../lib/world/plants';
import type { PropPart } from '../../lib/world/prop-parts';
import { hue } from '../../lib/world/world-style';
import { pen, px, py, SHOWS_PAINT, sideTone, type PaintLook, type Projection2D } from './prop-paint-2d';
import { overDots, overSurface } from './surface-2d';

// Leaves, blades and flowers in the drawn views. A crown is drawn as one thing: a single outline round all of it, then
// each clump dark at its foot and light on top, then a scatter of leaves over the edges between the tones.

/** A soft part and where its own centre and foot are in the world, as this view has it. */
export interface SoftAt {
  p: PropPart;
  x: number;
  y: number;
  z: number;
}

interface Rim {
  /** Where each lobe meets the next, and how far it bulges between, on a circle of 1. */
  x: number[];
  y: number[];
  bx: number[];
  by: number[];
}
const rims = new Map<string, Rim>();
/** One of a few outlines, the same for the same seed. */
function rimOf(small: boolean, seed: number): Rim {
  const kind = seed % 7;
  const key = `${small ? 's' : 'b'}${kind}`;
  let r = rims.get(key);
  if (!r) {
    r = { x: [], y: [], bx: [], by: [] };
    const n = small ? 14 : 11;
    for (let i = 0; i < n; i++) {
      const a = ((i + speck(kind, i) * 0.5) / n) * Math.PI * 2;
      const b = ((i + 0.5 + (speck(kind, i) + speck(kind, (i + 1) % n)) * 0.25) / n) * Math.PI * 2;
      const [q, bulge] = [0.86 + speck(kind, i + 30) * 0.1, 1.12 + speck(kind, i + 60) * 0.16];
      r.x.push(Math.cos(a) * q);
      r.y.push(Math.sin(a) * q);
      r.bx.push(Math.cos(b) * bulge);
      r.by.push(Math.sin(b) * bulge);
    }
    rims.set(key, r);
  }
  return r;
}
function traceRim(ctx: CanvasRenderingContext2D, r: Rim, cx: number, cy: number, rx: number, ry: number): void {
  const n = r.x.length;
  ctx.moveTo(cx + r.x[0]! * rx, cy + r.y[0]! * ry);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    ctx.quadraticCurveTo(cx + r.bx[i]! * rx, cy + r.by[i]! * ry, cx + r.x[j]! * rx, cy + r.y[j]! * ry);
  }
  ctx.closePath();
}

/** The edge of a whole crown, for its shade on the ground. */
export const leafyRing = (ctx: CanvasRenderingContext2D, seed: number, cx: number, cy: number, rx: number, ry: number): void =>
  traceRim(ctx, rimOf(true, Math.round(seed)), cx, cy, rx, ry);

const JAGS = 13;
/** One tier of a spruce: a ragged ring of tips, drawn up to where the next one starts. */
function traceTier(ctx: CanvasRenderingContext2D, seed: number, cx: number, foot: number, rx: number, rz: number, rise: number, grow = 1): void {
  const edge = (i: number): [number, number] => {
    const a = (i / (JAGS * 2)) * Math.PI * 2;
    const tip = i % 2 === 0;
    const q = (tip ? 0.92 + speck(seed, i) * 0.16 : 0.74) * grow;
    // Tips hang; the notches between them lie higher up the slope.
    return [cx + Math.cos(a) * rx * q, foot + Math.sin(a) * rz * q - (tip ? 0 : rise * 0.13)];
  };
  // Round the near side from the left tip to the right one, then up to the point.
  ctx.moveTo(cx, foot - rise * grow);
  ctx.lineTo(...edge(JAGS + 1));
  for (let i = JAGS; i >= 0; i--) ctx.lineTo(...edge(i));
  ctx.lineTo(...edge(JAGS * 2 - 1));
  ctx.closePath();
  if (rz < rise * 0.4) return;
  // Seen from above the far side shows as well.
  for (let i = 0; i < JAGS * 2; i++) (i ? ctx.lineTo : ctx.moveTo).apply(ctx, edge(JAGS * 2 - i));
  ctx.closePath();
}

interface Shape {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rz: number;
  rise: number;
}

/** Everything soft of one thing, already over whatever carries it. */
export function paintSoft(ctx: CanvasRenderingContext2D, list: readonly SoftAt[], proj: Projection2D, look: PaintLook): void {
  const { s, ky, kz } = proj;
  const crown = list.filter((it) => it.p.s === 'leaves');
  if (crown.length) {
    // The nearer and the higher, the later.
    if (crown.length > 1) crown.sort((a, b) => a.z * ky + (a.y + a.p.h / 2) * kz - (b.z * ky + (b.y + b.p.h / 2) * kz));
    const push = gustAt(look.wind, crown[0]!.x, crown[0]!.z);
    const at = crown.map((it): Shape => {
      const { p } = it;
      const [rise, deep] = [p.h * s * ky, p.d * s * kz];
      const sway = (push * 0.014 * Math.max(0, it.y + p.h / 2) + gustAt(look.wind, it.x * 5, it.z * 5) * 0.012) * s;
      return {
        cx: px(proj, it.x) + sway,
        cy: p.cut === 'needle' ? py(proj, it.y, it.z) : py(proj, it.y + p.h / 2, it.z),
        rx: (p.w * s) / 2,
        ry: (rise + deep) / 2 / Math.max(1, Math.hypot(ky, kz)),
        rz: deep / 2,
        rise,
      };
    });
    const trace = (i: number, grow = 1, dx = 0, dy = 0) => {
      const { p } = crown[i]!;
      const g = at[i]!;
      if (p.cut === 'needle') traceTier(ctx, p.seed ?? 0, g.cx + dx * g.rx, g.cy + dy * g.rise, g.rx, g.rz, g.rise, grow);
      else traceRim(ctx, rimOf(p.cut === 'small', p.seed ?? 0), g.cx + dx * g.rx, g.cy + dy * g.ry, g.rx * grow, g.ry * grow);
    };
    const all = () => {
      ctx.beginPath();
      for (let i = 0; i < crown.length; i++) trace(i);
    };
    ctx.lineJoin = 'round';
    if (look.ink && at[0]!.rx > 3) {
      all();
      pen(ctx, look, hue(look.style, crown[0]!.p.c), s);
      ctx.lineWidth *= 2;
      ctx.stroke();
    }
    for (let i = 0; i < crown.length; i++) {
      const { p } = crown[i]!;
      const g = at[i]!;
      const main = hue(look.style, p.c);
      const needle = p.cut === 'needle';
      ctx.beginPath();
      trace(i);
      ctx.fillStyle = sideTone(look, main, -0.24);
      ctx.fill();
      if (g.rx > SHOWS_PAINT / 2) overDots(ctx, look.style, () => ctx.fill(), 0.34);
      ctx.beginPath();
      if (needle) trace(i, 0.86, -0.07, -0.1);
      else trace(i, 0.84, -0.07, -0.16);
      ctx.fillStyle = main;
      ctx.fill();
      if (g.rx < 7) continue;
      ctx.beginPath();
      if (needle) trace(i, 0.56, -0.2, -0.36);
      else trace(i, 0.5, -0.2, -0.4);
      ctx.fillStyle = sideTone(look, main, 0.16);
      ctx.fill();
      if (g.rx < 11 || needle) continue;
      dabs(ctx, p, g, main, look);
    }
    if (at.some((g) => g.rx * 2 > SHOWS_PAINT)) {
      const mid = at[at.length >> 1]!;
      all();
      overSurface(ctx, look.style, mid.cx, mid.cy, s, () => ctx.fill(), undefined, look.surfaceQuality);
    }
  }
  for (const it of list)
    if (it.p.s === 'blades') paintBlades(ctx, it, proj, look);
    else if (it.p.s === 'bloom') paintBloom(ctx, it, proj, look);
}

interface Kept {
  /** What it was last drawn for. A picture is only made once the same is asked for twice, not while the view swings. */
  sig: string;
  image: HTMLCanvasElement | null;
  /** From where the thing stands to the corner of its picture, and pixels in it for one on the canvas. */
  dx: number;
  dy: number;
  k: number;
}
const crowns = new Map<readonly PropPart[], Kept>();
/** How many pixels of crowns are kept at most: 48 MB. */
const ROOM = 12e6;
let used = 0;
const letGo = (k: Kept) => {
  if (k.image) used -= k.image.width * k.image.height;
  k.image = null;
};

/**
 * The leaves of something standing at (x, y, z). A wood is thousands of leaves, so a crown is drawn once and kept, and
 * leans in the wind as one. `yaw` is how far it is turned.
 */
export function paintCrown(
  ctx: CanvasRenderingContext2D,
  parts: readonly PropPart[],
  over: readonly SoftAt[],
  x: number,
  y: number,
  z: number,
  yaw: number,
  proj: Projection2D,
  look: PaintLook,
): void {
  // prettier-ignore
  const { s, ky, kz } = proj;
  if (over.length < 4 || typeof document === 'undefined' || !over.some((it) => it.p.s === 'leaves')) return paintSoft(ctx, over, proj, look);
  const scale = Math.min(2, ctx.getTransform().a || 1);
  const sig = `${s.toFixed(3)}|${ky.toFixed(3)}|${kz.toFixed(3)}|${yaw.toFixed(3)}|${scale}|${look.ink}|${look.style?.key}`;
  let kept = crowns.get(parts);
  if (kept?.sig !== sig) {
    if (kept) letGo(kept);
    crowns.delete(parts);
    crowns.set(parts, { sig, image: null, dx: 0, dy: 0, k: scale });
    if (crowns.size > 600) for (const [key, k] of crowns) if (crowns.size > 400) (letGo(k), crowns.delete(key));
    return paintSoft(ctx, over, proj, look);
  }
  const [px0, py0] = [px(proj, x), py(proj, y, z)];
  let tall = 0;
  for (const it of over) tall = Math.max(tall, it.y - y + it.p.h);
  if (!kept.image) {
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const it of over) {
      const { p } = it;
      const [cx, r] = [px(proj, it.x), (p.w * s) / 2];
      [x0, x1] = [Math.min(x0, cx - r * 1.2), Math.max(x1, cx + r * 1.2)];
      y0 = Math.min(y0, py(proj, it.y + p.h * 1.12, it.z - p.d * 0.6));
      y1 = Math.max(y1, py(proj, it.y - p.h * 0.12, it.z + p.d * 0.6));
    }
    const [w, h] = [Math.ceil((x1 - x0 + 6) * scale), Math.ceil((y1 - y0 + 6) * scale)];
    if (w * h > 3e6 || w < 2 || h < 2) return paintSoft(ctx, over, proj, look);
    const image = document.createElement('canvas');
    [image.width, image.height] = [w, h];
    const on = image.getContext('2d');
    if (!on) return paintSoft(ctx, over, proj, look);
    on.setTransform(scale, 0, 0, scale, -(x0 - 3) * scale, -(y0 - 3) * scale);
    paintSoft(on, over, proj, { ...look, wind: undefined });
    used += w * h;
    Object.assign(kept, { image, dx: x0 - 3 - px0, dy: y0 - 3 - py0, k: scale });
    // Whatever has gone longest without being drawn makes room.
    for (const k of crowns.values()) {
      if (used <= ROOM) break;
      if (k !== kept) letGo(k);
    }
  }
  crowns.delete(parts);
  crowns.set(parts, kept);
  const image = kept.image!;
  // Moved by whole pixels it is copied as it is, which costs a fraction of drawing it at a slant.
  const push = gustAt(look.wind, x, z) * 0.011 * tall * s;
  const whole = (v: number) => Math.round(v * kept.k) / kept.k;
  ctx.drawImage(image, whole(px0 + kept.dx + push), whole(py0 + kept.dy), image.width / kept.k, image.height / kept.k);
}

/** Single leaves over the edges between light and shade, so that a crown is leaves and not a cloud. */
function dabs(ctx: CanvasRenderingContext2D, p: PropPart, g: Shape, main: string, look: PaintLook): void {
  const seed = p.seed ?? 0;
  const small = p.cut === 'small';
  const long = Math.max(1.6, g.rx * (small ? 0.12 : 0.15));
  const n = g.rx > 26 ? 9 : 6;
  for (const [k, tone, from, to, r] of [
    [0, main, 0.15, 0.85, 0.88],
    [1, sideTone(look, main, 0.16), -0.95, 0.12, 0.62],
    [2, sideTone(look, main, -0.24), -0.4, 0.5, 0.6],
  ] as const) {
    ctx.fillStyle = tone;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = (from + ((i + speck(seed, i + k * 20)) / n) * (to - from)) * Math.PI;
      const q = r * (0.82 + speck(seed, i + k * 20 + 9) * 0.3);
      const [x, y] = [g.cx + Math.cos(a) * g.rx * q, g.cy + Math.sin(a) * g.ry * q];
      const turn = a + (speck(seed, i + k * 20 + 5) - 0.5) * 2.4;
      const [dx, dy] = [Math.cos(turn) * long, Math.sin(turn) * long];
      const [wx, wy] = [-dy * 0.42, dx * 0.42];
      ctx.moveTo(x - dx * 0.6, y - dy * 0.6);
      ctx.quadraticCurveTo(x + wx, y + wy, x + dx, y + dy);
      ctx.quadraticCurveTo(x - wx, y - wy, x - dx * 0.6, y - dy * 0.6);
    }
    ctx.fill();
  }
}

function paintBlades(ctx: CanvasRenderingContext2D, { p, x, y, z }: SoftAt, proj: Projection2D, look: PaintLook): void {
  const { s, ky, kz } = proj;
  const [n, seed] = [p.n ?? 7, p.seed ?? 1];
  if (p.h * s * ky + p.d * s * kz < 2.5) return;
  const push = gustAt(look.wind, x, z) * 0.3 * p.h;
  const foot = hue(look.style, p.c);
  const wide = Math.max(1, (p.frond ? 0.05 + p.h * 0.05 : 0.014 + p.h * 0.022) * s);
  // Far to near: those that lean away first.
  for (const half of [0, 1]) {
    ctx.beginPath();
    for (let i = half; i < n; i += 2) {
      const [s1, s2] = [speck(seed, i), speck(seed, i + 40)];
      const a = ((i + s1 * 0.7) / n) * Math.PI * 2;
      const h = p.h * (0.66 + s2 * 0.34);
      const lean = (p.w / 2) * (p.frond ? 0.8 + s1 * 0.2 : 0.35 + s1 * 0.65);
      const [dx, dz] = [Math.cos(a), Math.sin(a)];
      const [bx, by] = [px(proj, x + dx * p.w * 0.1), py(proj, y, z + dz * p.w * 0.1)];
      const tip = p.frond ? 0.7 : 1;
      const [tx, ty] = [px(proj, x + dx * (p.w * 0.1 + lean) + push), py(proj, y + h * tip, z + dz * (p.w * 0.1 + lean))];
      const [mx, my] = [px(proj, x + dx * (p.w * 0.1 + lean * 0.35) + push * 0.3), py(proj, y + h * (p.frond ? 1.15 : 0.7), z + dz * lean * 0.35)];
      if (p.frond) {
        // Widest in the middle, like a leaf that arches over.
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(mx - wide * 0.4, my - wide, tx, ty);
        ctx.quadraticCurveTo(mx + wide * 0.4, my + wide, bx, by);
      } else {
        ctx.moveTo(bx - wide / 2, by);
        ctx.quadraticCurveTo(mx - wide / 2, my, tx, ty);
        ctx.quadraticCurveTo(mx + wide / 2, my, bx + wide / 2, by);
      }
    }
    ctx.fillStyle = half ? hue(look.style, p.cap ?? p.c) : foot;
    ctx.fill();
    if (look.ink && p.frond && wide > 5) {
      pen(ctx, look, foot, s);
      ctx.stroke();
    }
  }
}

/** A mushroom: its stem, the dark under its cap, and the cap, which is all there is of it from above. */
function paintCap(
  ctx: CanvasRenderingContext2D,
  x: number,
  foot: number,
  tall: number,
  r: number,
  c: string,
  stem: string,
  look: PaintLook,
  kz: number,
): void {
  // prettier-ignore
  const flat = 0.3 + 0.7 * Math.min(1, kz);
  const under = foot - Math.max(0, tall - r * 0.7);
  const oval = (cy: number, rx: number, ry: number, fill: string, from = 0, to = Math.PI * 2) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(x, cy, rx, ry, 0, from, to);
    ctx.fill();
  };
  if (foot - under > 1) {
    ctx.fillStyle = stem;
    ctx.fillRect(x - r * 0.27, under, r * 0.54, foot - under);
    oval(foot, r * 0.32, r * 0.14, sideTone(look, stem, -0.08));
  }
  oval(under, r, r * 0.3 * (1.2 - flat * 0.4), sideTone(look, stem, -0.3));
  oval(under, r, r * (0.72 + flat * 0.2), c, Math.PI, Math.PI * 2);
  if (flat > 0.5) oval(under, r, r * flat * 0.8, c);
  if (r > 2) oval(under - r * 0.4, r * 0.42, r * 0.17, sideTone(look, c, 0.22));
}

function paintBloom(ctx: CanvasRenderingContext2D, { p, x, y, z }: SoftAt, proj: Projection2D, look: PaintLook): void {
  const { s, ky, kz } = proj;
  const seed = p.seed ?? 1;
  const a0 = speck(seed, 1) * Math.PI * 2;
  const push = gustAt(look.wind, x, z) * 0.26 * p.h;
  const [bx, by] = [px(proj, x), py(proj, y, z)];
  const [tx, ty] = [px(proj, x + Math.cos(a0) * p.h * 0.1 + push), py(proj, y + p.h, z)];
  const r = Math.max(1.1, (p.w * s) / 2);
  const [petal, eye] = [hue(look.style, p.c), hue(look.style, p.cap ?? p.c)];
  if (p.form === 'cap') return paintCap(ctx, bx, by, p.h * s * ky, Math.max(1.3, (p.w * s) / 2), petal, eye, look, kz);
  if (p.form !== 'berry' && by - ty > 2) {
    ctx.strokeStyle = hue(look.style, '#5f8f4c');
    ctx.lineWidth = Math.max(0.8, 0.014 * s);
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(bx, (by + ty) / 2, tx, ty);
    ctx.stroke();
  }
  const dot = (cx: number, cy: number, rx: number, ry: number, c: string) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  const form = p.form ?? 'daisy';
  if (form === 'berry') {
    dot(bx, by, r, r, sideTone(look, petal, -0.1));
    if (r > 1.6) dot(bx - r * 0.25, by - r * 0.3, r * 0.42, r * 0.38, sideTone(look, petal, 0.35));
    return;
  }
  if (form === 'leaf') {
    const pairs = Math.max(3, Math.min(8, Math.round((by - ty) / Math.max(2.4, r * 0.62))));
    for (let i = 0; i < pairs; i++) {
      const t = (i + 0.7) / pairs;
      const [cx, cy] = [bx + (tx - bx) * t * t, by + (ty - by) * t];
      // Every other pair points at you, and is seen short.
      const size = r * (1.12 - t * 0.7) * (i % 2 ? 1 : 0.55);
      for (const side of [-1, 1]) {
        ctx.fillStyle = sideTone(look, petal, (side > 0 ? -0.12 : 0.02) + t * 0.12);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.quadraticCurveTo(cx + side * size * 0.45, cy - size * 0.5, cx + side * size, cy + size * 0.22);
        ctx.quadraticCurveTo(cx + side * size * 0.4, cy + size * 0.34, cx, cy);
        ctx.fill();
      }
    }
    return;
  }
  if (form === 'head') {
    const low = 0.42 + 0.5 * Math.min(1, kz);
    for (let i = 0; i < 11; i++) {
      const [b, q] = [i * 2.4 + a0, Math.sqrt(i / 11) * r];
      const k = Math.max(0.7, r * 0.3);
      dot(tx + Math.cos(b) * q, ty + Math.sin(b) * q * low + (q * q) / r / 3.2, k, k * 0.8, i % 3 ? petal : sideTone(look, petal, -0.12));
    }
    return;
  }
  if (form === 'spike' || form === 'bell') {
    const from = form === 'spike' ? 0.42 : 0.6;
    const rows = Math.max(3, Math.min(9, Math.round(((1 - from) * (by - ty)) / Math.max(1.4, r * 0.8))));
    // From above there is no stalk to climb, only the top of it.
    if (by - ty < r * 2) return dot(tx, ty, r, r * 0.8, petal);
    for (const [side, tone] of [
      [1, sideTone(look, petal, -0.16)],
      [-1, petal],
    ] as const) {
      // prettier-ignore
      ctx.fillStyle = tone;
      ctx.beginPath();
      for (let i = 0; i < rows; i++) {
        const t = from + ((i + (side > 0 ? 0.4 : 0)) / rows) * (1 - from);
        const size = r * (1.05 - ((t - from) / (1 - from)) * 0.65) * 0.72;
        const [cx, cy] = [bx + (tx - bx) * t * t + side * size * 0.62, by + (ty - by) * t];
        ctx.moveTo(cx + size, cy);
        ctx.ellipse(cx, cy, size * 0.8, size, side * 0.5, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    return;
  }
  // Heads look up and a little toward you.
  const flat = 0.62 + 0.38 * Math.min(1, kz);
  if (form === 'puff') {
    dot(tx, ty, r, r * 0.92, sideTone(look, petal, -0.12));
    dot(tx - r * 0.15, ty - r * 0.2, r * 0.72, r * 0.62, sideTone(look, petal, 0.08));
    return;
  }
  if (form === 'cup') {
    if (r < 2.6 || ky < 0.5) {
      dot(tx, ty, r, r * 0.9, petal);
      return dot(tx, ty, r * 0.36, r * 0.34, eye);
    }
    // A cup from the side: the far petals dark inside it, the near ones over them.
    dot(tx, ty - r * 0.42, r * 0.92, r * 0.5, sideTone(look, petal, -0.22));
    dot(tx, ty - r * 0.36, r * 0.34, r * 0.22, eye);
    ctx.fillStyle = petal;
    ctx.beginPath();
    ctx.moveTo(tx - r, ty - r * 0.5);
    ctx.quadraticCurveTo(tx - r * 0.95, ty + r * 0.85, tx, ty + r * 0.85);
    ctx.quadraticCurveTo(tx + r * 0.95, ty + r * 0.85, tx + r, ty - r * 0.5);
    ctx.quadraticCurveTo(tx + r * 0.5, ty + r * 0.15, tx, ty - r * 0.28);
    ctx.quadraticCurveTo(tx - r * 0.5, ty + r * 0.15, tx - r, ty - r * 0.5);
    ctx.fill();
    return;
  }
  if (r < 2.2) dot(tx, ty, r, r * flat, petal);
  else {
    const n = form === 'star' ? 7 : 9;
    const across = form === 'star' ? 0.3 : 0.24;
    ctx.fillStyle = petal;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + a0;
      const [dx, dy, wx, wy] = [Math.cos(a) * r, Math.sin(a) * r * flat, -Math.sin(a) * r * across, Math.cos(a) * r * across * flat];
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx + dx * 0.6 + wx, ty + dy * 0.6 + wy);
      if (form === 'star') ctx.lineTo(tx + dx, ty + dy);
      else ctx.quadraticCurveTo(tx + dx * 1.12, ty + dy * 1.12, tx + dx * 0.6 - wx, ty + dy * 0.6 - wy);
      ctx.lineTo(tx + dx * 0.6 - wx, ty + dy * 0.6 - wy);
      ctx.closePath();
    }
    ctx.fill();
  }
  if (r > 1.4) dot(tx, ty - r * 0.06, r * 0.34, r * 0.3 * (0.5 + flat / 2), eye);
}

/** A bough, light on the side toward the sun. */
export function paintLimb(
  ctx: CanvasRenderingContext2D,
  foot: readonly [number, number],
  tip: readonly [number, number],
  p: PropPart,
  s: number,
  look: PaintLook,
): void {
  // prettier-ignore
  const main = hue(look.style, p.c);
  const [w0, w1] = [Math.max(0.7, p.w * s), Math.max(0.5, p.w * (p.taper ?? 1) * s)];
  const [dx, dy] = [tip[0] - foot[0], tip[1] - foot[1]];
  const len = Math.hypot(dx, dy) || 1;
  const [nx, ny] = [-dy / len / 2, dx / len / 2];
  ctx.beginPath();
  ctx.moveTo(foot[0] + nx * w0, foot[1] + ny * w0);
  ctx.lineTo(tip[0] + nx * w1, tip[1] + ny * w1);
  ctx.lineTo(tip[0] - nx * w1, tip[1] - ny * w1);
  ctx.lineTo(foot[0] - nx * w0, foot[1] - ny * w0);
  ctx.closePath();
  if (look.ink && w0 > 3) {
    pen(ctx, look, main, s);
    ctx.stroke();
  }
  ctx.fillStyle = sideTone(look, main, -0.1);
  ctx.fill();
  if (w0 < 4) return;
  // Which side is the left one depends on the way it leans.
  const side = nx < 0 ? 1 : -1;
  ctx.fillStyle = sideTone(look, main, 0.12);
  ctx.beginPath();
  ctx.moveTo(foot[0] + nx * w0 * side * 0.86, foot[1] + ny * w0 * side * 0.86);
  ctx.lineTo(tip[0] + nx * w1 * side * 0.86, tip[1] + ny * w1 * side * 0.86);
  ctx.lineTo(tip[0] + nx * w1 * side * 0.2, tip[1] + ny * w1 * side * 0.2);
  ctx.lineTo(foot[0] + nx * w0 * side * 0.1, foot[1] + ny * w0 * side * 0.1);
  ctx.fill();
}
