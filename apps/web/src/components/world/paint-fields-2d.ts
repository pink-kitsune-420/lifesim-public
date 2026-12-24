import type { Game } from '@lifesim/engine';
import { fieldLook, tuftAt, tuftFrom, TUFT, type FieldLook } from '../../lib/world/growing';
import type { OutdoorField } from '../../lib/world/open-world';
import { turnBox, type QuarterTurn } from '../../lib/world/view-turn';
import { dress, type WorldStyle } from '../../lib/world/world-style';
import { inHaze, px, py, type Projection2D } from './prop-paint-2d';
import { spun, type Spin } from './paint-spin-2d';

/** One row of a field, as it lies in the picture: always across it, whichever way the view is turned. */
export interface FieldRow {
  /** Its near edge, in the turned picture. */
  z: number;
  x: number;
  w: number;
  look: FieldLook;
  draw: () => void;
}

/** Where a level line at `z` crosses a turned rectangle. */
function across(corners: readonly { x: number; z: number }[], z: number): [number, number] | null {
  let [lo, hi] = [Infinity, -Infinity];
  corners.forEach((p, i) => {
    const q = corners[(i + 1) % corners.length]!;
    if (p.z > z === q.z > z) return;
    const x = p.x + ((z - p.z) / (q.z - p.z)) * (q.x - p.x);
    [lo, hi] = [Math.min(lo, x), Math.max(hi, x)];
  });
  return hi - lo > 0.2 ? [lo, hi] : null;
}

/** The rows of the fields in the picture, to be drawn among whatever stands there. */
export function fieldRows(
  ctx: CanvasRenderingContext2D,
  game: Game,
  fields: readonly OutdoorField[],
  view: {
    proj: Projection2D;
    width: number;
    height: number;
    turn?: QuarterTurn;
    spin?: Spin | null;
    /** How high the ground is, by where that is in the turned world. */
    lift: (x: number, z: number) => number;
    /** Nothing further off than this shows. */
    from: number;
    haze?: (z: number) => { air: readonly number[]; k: number };
    style?: WorldStyle;
  },
): FieldRow[] {
  const { proj, width, height, turn = 0, spin = null, lift, from, haze, style } = view;
  const { s, ky, kz } = proj;
  const out: FieldRow[] = [];
  for (const field of fields) {
    const look = fieldLook(game, field);
    if (!look) continue;
    const f = turnBox(field, turn);
    const mid = spun(spin, f.x, f.z);
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([i, j]) => spun(spin, f.x + (i! * f.w) / 2, f.z + (j! * f.d) / 2));
    const [near, far] = [Math.max(...corners.map((c) => c.z)), Math.max(from, Math.min(...corners.map((c) => c.z)))];
    // Small in the picture, several rows are drawn as one.
    const lump = Math.max(1, Math.ceil(3 / (look.step * s * Math.max(kz, 0.3))));
    const step = look.step * lump;
    const wide = Math.min(step, look.wide + look.step * (lump - 1));
    const tuft = TUFT * Math.max(1, Math.ceil(4 / (TUFT * s)));
    for (let r = Math.ceil((far - mid.z) / step); mid.z + r * step < near; r++) {
      const z = mid.z + r * step;
      const span = across(corners, z);
      if (!span) continue;
      const lo = Math.max(span[0], (-20 - proj.ox) / s);
      const hi = Math.min(span[1], (width + 20 - proj.ox) / s);
      if (hi <= lo) continue;
      const ground = (x: number) => {
        if (!spin) return lift(x, z);
        const [dx, dz] = [x - spin.x, z - spin.z];
        return lift(spin.x + dx * spin.cos - dz * spin.sin, spin.z + dz * spin.cos + dx * spin.sin);
      };
      const level = py(proj, ground((lo + hi) / 2), z);
      if (level - look.tall * s * ky > height + 60 || level < -60) continue;
      // The mass of the row in front hides the foot of this one, all along unless the field ends there.
      const next = across(corners, z + step);
      const hidden = !look.bare && next && next[0] <= lo + 0.01 && next[1] >= hi - 0.01;
      const seen = hidden ? step * kz - 0.3 * look.tall * ky : Infinity;
      const draw = () => {
        const tint = haze?.(z);
        const c = dress(tint ? inHaze(look, tint.air, tint.k) : look, style);
        const strip = stripOf(ctx, c, { s, ky, kz, tuft, wide, lump, kind: ((r % KINDS) + KINDS) % KINDS });
        const long = BLADES * tuft;
        const deep = Math.min(strip.image.height, Math.max(1, Math.ceil((strip.up + seen) * strip.k)));
        // Where the land slopes, in shorter lengths that each lie at their own height.
        const flat = Math.abs(ground(lo) - ground(hi)) < 0.02 && Math.abs(ground((lo + hi) / 2) - ground(lo)) < 0.02;
        const parts = flat ? 1 : 6;
        const piece = long / parts;
        const from = mid.x + tuftFrom(r) * long;
        for (let n = Math.floor((lo - from) / piece); from + n * piece < hi; n++) {
          const start = from + n * piece;
          const [x0, x1] = [Math.max(lo, start), Math.min(hi, start + piece)];
          if (x1 - x0 < 0.01) continue;
          const at = (((n % parts) + parts) % parts) * piece + (x0 - start);
          const y = py(proj, ground((x0 + x1) / 2), z) - strip.up * s;
          // A hair too wide, so that no seam shows between two of them.
          const over = Math.min(0.5 / s, long - at - (x1 - x0));
          const w = x1 - x0 + Math.max(0, over);
          ctx.drawImage(strip.image, at * strip.k, 0, w * strip.k, deep, px(proj, x0), y, w * s, (deep / strip.k) * s);
        }
      };
      out.push({ z: z + wide / 2, x: (lo + hi) / 2, w: hi - lo, look, draw });
    }
  }
  return out;
}

/** Blades in a strip, which joins on to itself, and how many different strips there are of each look. */
const BLADES = 48;
const KINDS = 4;
interface Strip {
  image: HTMLCanvasElement;
  /** Pixels in it for a metre, and how many metres of it are above the middle of the row. */
  k: number;
  up: number;
}
interface StripShape {
  s: number;
  ky: number;
  kz: number;
  tuft: number;
  wide: number;
  lump: number;
  kind: number;
}
const strips = new Map<string, Strip>();

/** A length of one row, painted once and used wherever such a row stands. */
function stripOf(ctx: CanvasRenderingContext2D, look: FieldLook, shape: StripShape): Strip {
  // Zooming goes through a handful of sizes and stretches between them.
  const size = 1.12 ** Math.ceil(Math.log(shape.s * Math.abs(ctx.getTransform().a || 1)) / Math.log(1.12));
  const { ky, kz, tuft, wide, lump, kind } = shape;
  const key = [look.key, look.top, look.side, size.toFixed(1), ky.toFixed(2), kz.toFixed(2), tuft.toFixed(2), wide.toFixed(2), lump, kind].join();
  let strip = strips.get(key);
  if (strip) return strip;
  if (strips.size > 240) strips.clear();
  const long = BLADES * tuft;
  const up = look.tall * 1.2 * ky + (wide / 2) * kz + 0.03;
  const image = document.createElement('canvas');
  // Whole pixels, so the end meets the beginning.
  image.width = Math.max(1, Math.round(long * size));
  const k = image.width / long;
  image.height = Math.ceil((up + (wide / 2) * kz + 0.02) * k);
  const c = image.getContext('2d')!;
  c.scale(k, k);
  c.translate(0, up);
  paintStrip(c, look, shape);
  strips.set(key, (strip = { image, k, up }));
  return strip;
}

/** One length of a row in metres, its middle on the line y = 0. */
function paintStrip(ctx: CanvasRenderingContext2D, look: FieldLook, { ky, kz, tuft, wide, lump, kind }: StripShape): void {
  const long = BLADES * tuft;
  const at = (h: number, dz: number) => dz * kz - h * ky;
  const k = (i: number) => tuftAt(kind + 3, ((i % BLADES) + BLADES) % BLADES);
  const [front, back] = [wide / 2, -wide / 2];
  // The mass of the row first, in the shade its own blades throw.
  const low = look.tall * (look.bare ? 1 : 0.55);
  ctx.fillStyle = look.bare ? look.top : look.side;
  ctx.beginPath();
  for (let i = 0; i <= BLADES; i += 4) ctx.lineTo(i * tuft, at(low * k(i), look.bare ? back : 0));
  ctx.lineTo(long, at(0, front));
  ctx.lineTo(0, at(0, front));
  ctx.fill();
  if (look.bare) {
    ctx.fillStyle = look.side;
    ctx.fillRect(0, at(low * 0.8, front), long, at(0, front) - at(low * 0.8, front));
    return;
  }
  /** Every blade, and those over the edge again at the other end. */
  const each = (near: number, one: (x: number, k: number) => void) => {
    ctx.beginPath();
    for (let i = near - 4; i < BLADES + 4; i += 2) one((i + 0.5 + (k(i) - 0.85) * 3) * tuft, k(i));
    ctx.fill();
  };
  const w = tuft * (look.tall < 0.2 ? 0.22 : 0.4);
  const lean = (q: number) => (q - 0.85) * look.tall * 0.9;
  // Then the blades, every other one further back and a shade darker.
  for (const near of [0, 1]) {
    ctx.fillStyle = near ? look.top : look.back;
    each(near, (x, q) => {
      const foot = at(look.tall * 0.12, near ? front : 0);
      ctx.moveTo(x - w, foot);
      ctx.lineTo(x + lean(q), at(look.tall * q, near ? wide * 0.2 : back));
      ctx.lineTo(x + w, foot);
    });
  }
  // And the ears.
  if (!look.ears) return;
  const [ew, eh] = [0.035 * lump, 0.2 * ky];
  ctx.fillStyle = look.ears;
  for (const near of [0, 1])
    each(near, (x, q) => {
      const [ex, y] = [x + lean(q), at(look.tall * q, near ? wide * 0.2 : back) - eh * 0.25];
      ctx.moveTo(ex, y);
      ctx.lineTo(ex + ew, y + eh * 0.45);
      ctx.lineTo(ex, y + eh);
      ctx.lineTo(ex - ew, y + eh * 0.45);
    });
}
