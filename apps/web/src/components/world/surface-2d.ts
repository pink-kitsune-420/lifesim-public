import type { WorldFinish, WorldStyle } from '../../lib/world/world-style';

// The surface a style paints on, for the drawn views: strokes, pigment and grain lie on things and move with them,
// while paper and printed dots belong to the page.

const SIZE = 256;
/** How many metres one tile of each finish covers. */
const METRES: Partial<Record<WorldFinish, number>> = { brush: 4, wash: 7, grain: 2.6 };

/** The same numbers every time, so a wall looks the same on every visit. */
function numbers(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Soft noise from 0 to 1 that joins on to itself, `cells` lumps across. */
export function softNoise(cells: number, seed: number, size = SIZE): Float32Array {
  const next = numbers(seed);
  const grid = Float32Array.from({ length: cells * cells }, next);
  const out = new Float32Array(size * size);
  const ease = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const [u, v] = [(x / size) * cells, (y / size) * cells];
      const [i, j] = [Math.floor(u), Math.floor(v)];
      const [fu, fv] = [ease(u - i), ease(v - j)];
      const at = (a: number, b: number) => grid[(b % cells) * cells + (a % cells)]!;
      const top = at(i, j) + (at(i + 1, j) - at(i, j)) * fu;
      const low = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fu;
      out[y * size + x] = top + (low - top) * fv;
    }
  return out;
}

function canvas(size = SIZE): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  return ctx ? [c, ctx] : null;
}

/** A tile of see-through dark and light, from a number for each pixel: below 0 darkens, above 0 lightens. */
function tileOf(at: (i: number) => number, dark: readonly number[], pale: readonly number[], size = SIZE): HTMLCanvasElement | null {
  const made = canvas(size);
  if (!made) return null;
  const [c, ctx] = made;
  const image = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const v = at(i);
    const [r, g, b] = v < 0 ? dark : pale;
    image.data.set([r!, g!, b!, Math.min(255, Math.abs(v) * 255)], i * 4);
  }
  ctx.putImageData(image, 0, 0);
  return c;
}

/** Colour that ran and dried: deeper pools, pale blooms, and here and there a line where one dried. */
function washTile(): HTMLCanvasElement | null {
  const [broad, mid, fade] = [softNoise(3, 11), softNoise(8, 12), softNoise(5, 13)];
  return tileOf(
    (i) => {
      const n = broad[i]! * 0.72 + mid[i]! * 0.28;
      const line = Math.max(0, 1 - Math.abs(n - 0.5) * 46) * Math.max(0, fade[i]! - 0.45) * 0.55;
      return (n < 0.5 ? (n - 0.5) * 0.48 : (n - 0.5) * 0.62) - line * 0.5;
    },
    [58, 64, 104],
    [255, 255, 255],
  );
}

/** Short strokes laid over each other, turning this way and that, some catching the light. */
function brushTile(): HTMLCanvasElement | null {
  const size = SIZE * 2;
  const made = canvas(size);
  if (!made) return null;
  const [, ctx] = made;
  // Laid down in greys first. Only what comes out lighter or darker than the middle is kept: strokes put straight on
  // top of each other would add up to a brown veil over every colour.
  ctx.fillStyle = 'rgb(128, 128, 128)';
  ctx.fillRect(0, 0, size, size);
  const next = numbers(21);
  const flow = softNoise(4, 22);
  for (let i = 0; i < 1100; i++) {
    const [x, y, long] = [next() * size, next() * size, 34 + next() * 62];
    const a = -0.5 + (flow[(y >> 1) * SIZE + (x >> 1)]! - 0.5) * 2.2 + (next() - 0.5) * 0.35;
    const [dx, dy, bend] = [Math.cos(a) * long, Math.sin(a) * long, (next() - 0.5) * 14];
    ctx.lineWidth = 9 + next() * 19;
    ctx.strokeStyle = next() < 0.5 ? `rgba(0, 0, 0, ${0.04 + next() * 0.14})` : `rgba(255, 255, 255, ${0.04 + next() * 0.14})`;
    // Strokes that go over an edge come in again at the other side.
    for (const ox of x < 120 ? [0, size] : x > size - 120 ? [-size, 0] : [0])
      for (const oy of y < 120 ? [0, size] : y > size - 120 ? [-size, 0] : [0]) {
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.quadraticCurveTo(x + ox + dx / 2 - bend, y + oy + dy / 2 + bend, x + ox + dx, y + oy + dy);
        ctx.stroke();
      }
  }
  const { data } = ctx.getImageData(0, 0, size, size);
  return tileOf((i) => ((data[i * 4]! - 128) / 128) * 0.27, [58, 26, 52], [255, 240, 206], size);
}

function grainTile(): HTMLCanvasElement | null {
  const [broad, mid, fine] = [softNoise(3, 31), softNoise(17, 32), softNoise(128, 33)];
  return tileOf((i) => (broad[i]! - 0.5) * 0.14 + (mid[i]! - 0.5) * 0.1 + (fine[i]! - 0.5) * 0.16, [22, 22, 30], [255, 252, 244]);
}

/** The tooth of rough paper, the same for the whole page. */
function paperTile(): HTMLCanvasElement | null {
  const [mid, fine] = [softNoise(64, 41), softNoise(128, 42)];
  return tileOf((i) => (mid[i]! - 0.5) * 0.05 + (fine[i]! - 0.5) * 0.09, [98, 78, 62], [255, 255, 255]);
}

const DOT = 7;
function dotTile(): HTMLCanvasElement | null {
  // Drawn large, so the dots stay round on sharp screens.
  const made = canvas(DOT * 4);
  if (!made) return null;
  const [c, ctx] = made;
  ctx.scale(4, 4);
  ctx.fillStyle = '#15131f';
  for (const [x, y] of [
    [0, 0],
    [DOT, 0],
    [0, DOT],
    [DOT, DOT],
    [DOT / 2, DOT / 2],
  ] as const) {
    ctx.beginPath();
    ctx.arc(x, y, 1.25, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

const PAINT = { brush: brushTile, wash: washTile, grain: grainTile, paper: paperTile, dots: dotTile };
type Tile = keyof typeof PAINT;
const patterns = new Map<Tile, CanvasPattern | null>();
function patternOf(ctx: CanvasRenderingContext2D, tile: Tile): CanvasPattern | null {
  let p = patterns.get(tile);
  if (p === undefined) {
    const c = PAINT[tile]();
    patterns.set(tile, (p = c && ctx.createPattern(c, 'repeat')));
  }
  return p;
}

const isPainted = (style: WorldStyle | undefined): style is WorldStyle & { finish: 'brush' | 'wash' | 'grain' } => !!style && style.finish in METRES;

/**
 * Build the affine pattern transform locking strokes, pigment, or grain to a face in world metres.
 * `basis` is `[ux, uy, vx, vy]` in canvas px per world metre for the face's local `(u, v)` axes.
 * Returns `null` when the face is nearly edge-on (determinant near zero).
 */
export function surfaceMatrix(
  style: WorldStyle & { finish: 'brush' | 'wash' | 'grain' },
  x: number,
  y: number,
  s: number,
  basis?: readonly [number, number, number, number],
): DOMMatrix | null {
  const tileUnit = METRES[style.finish]! / (style.finish === 'brush' ? SIZE * 2 : SIZE);
  if (basis) {
    const [ux, uy, vx, vy] = basis;
    if (Math.abs(ux * vy - uy * vx) < 1e-2) return null;
    if (typeof DOMMatrix === 'undefined') return null;
    return new DOMMatrix([ux * tileUnit, uy * tileUnit, vx * tileUnit, vy * tileUnit, x, y]);
  }
  if (typeof DOMMatrix === 'undefined') return null;
  return new DOMMatrix([1, 0, 0, 1, x, y]).scale(s * tileUnit);
}

/**
 * Go over the shape just filled with the style's strokes, pigment or grain. `x`, `y` is a spot that belongs to the
 * thing, so that the surface moves along with it, and `s` is how many units of the canvas make a metre.
 * Pass `basis` (`[ux, uy, vx, vy]` in px/m) to lock the pattern rigidly onto a rotated wall, roof, or floor face.
 */
export function overSurface(
  ctx: CanvasRenderingContext2D,
  style: WorldStyle | undefined,
  x: number,
  y: number,
  s: number,
  draw: () => void,
  basis?: readonly [number, number, number, number],
  quality: 'off' | 'near' | 'full' = 'full',
): void {
  if (quality === 'off' || (quality === 'near' && s < 18)) return;
  if (!isPainted(style)) return;
  const p = patternOf(ctx, style.finish);
  if (!p) return;
  const m = surfaceMatrix(style, x, y, s, basis);
  if (!m) return;
  p.setTransform(m);
  const was = ctx.globalAlpha;
  ctx.globalAlpha = was * style.strength;
  ctx.fillStyle = p;
  draw();
  ctx.globalAlpha = was;
}

/** Printed dots over the shape just filled, where a comic shows shade. `s` is how many units of the canvas make a pixel. */
export function overDots(ctx: CanvasRenderingContext2D, style: WorldStyle | undefined, draw: () => void, alpha = 0.5, s = 1): void {
  if (style?.finish !== 'dots') return;
  const p = patternOf(ctx, 'dots');
  if (!p) return;
  p.setTransform(new DOMMatrix().scale(s / 4));
  const was = ctx.globalAlpha;
  ctx.globalAlpha = was * alpha;
  ctx.fillStyle = p;
  draw();
  ctx.globalAlpha = was;
}

/** Dots that shrink down a comic's sky. */
export function skyDots(ctx: CanvasRenderingContext2D, style: WorldStyle | undefined, width: number, bottom: number): void {
  if (style?.finish !== 'dots' || bottom < 8) return;
  const gap = 11;
  ctx.fillStyle = 'rgba(28, 58, 128, 0.2)';
  ctx.beginPath();
  for (let row = 0; row * gap < bottom; row++) {
    const r = 4.2 * (1 - (row * gap) / bottom);
    if (r < 0.5) break;
    for (let x = row % 2 ? gap / 2 : 0; x < width + gap; x += gap) {
      ctx.moveTo(x + r, row * gap);
      ctx.arc(x, row * gap, r, 0, Math.PI * 2);
    }
  }
  ctx.fill();
}

/** The page itself, over the finished picture. */
export function overPaper(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const p = patternOf(ctx, 'paper');
  if (!p) return;
  p.setTransform(new DOMMatrix());
  ctx.fillStyle = p;
  ctx.fillRect(0, 0, width, height);
}
