import type { AnimalShape, Mark, Tube } from '../../lib/world/animal-body';
import { dress } from '../../lib/world/world-style';
import { tone, type PaintLook, type Projection2D } from './prop-paint-2d';

type Dot = readonly [x: number, y: number, r: number];

/** The outline round a chain of circles of different sizes, as one path. */
function trace(ctx: CanvasRenderingContext2D, dots: readonly Dot[], grow: number): void {
  for (let i = 0; i < dots.length; i++) {
    const [x, y, r0] = dots[i]!;
    const r = r0 + grow;
    ctx.moveTo(x + r, y);
    ctx.arc(x, y, r, 0, Math.PI * 2);
    const next = dots[i + 1];
    if (!next) continue;
    const [nx, ny, nr0] = next;
    const nr = nr0 + grow;
    const d = Math.hypot(nx - x, ny - y);
    if (d <= Math.abs(r - nr) + 1e-3) continue;
    // Where a line touches both circles.
    const a = Math.atan2(ny - y, nx - x);
    const off = Math.acos((r - nr) / d);
    const edge = (cx: number, cy: number, rr: number, t: number) => [cx + Math.cos(t) * rr, cy + Math.sin(t) * rr] as const;
    // Always the same way round as the circles, so the shapes add up instead of cutting holes.
    const [p, q, s, t] = [edge(x, y, r, a - off), edge(nx, ny, nr, a - off), edge(nx, ny, nr, a + off), edge(x, y, r, a + off)];
    ctx.moveTo(...p);
    ctx.lineTo(...q);
    ctx.lineTo(...s);
    ctx.lineTo(...t);
    ctx.closePath();
  }
}

const curves = new WeakMap<Tube, Tube['pts']>();
/** The tube with points added between, so it bends instead of folding. */
function smooth(t: Tube): Tube['pts'] {
  let list = curves.get(t);
  if (list) return list;
  const p = t.pts;
  if (p.length < 3) list = p;
  else {
    const out: [number, number, number, number][] = [];
    for (let i = 0; i + 1 < p.length; i++) {
      const [a, b, c, d] = [p[Math.max(0, i - 1)]!, p[i]!, p[i + 1]!, p[Math.min(p.length - 1, i + 2)]!];
      for (let s = 0; s < 3; s++) {
        const u = s / 3;
        const at = (k: 0 | 1 | 2 | 3) =>
          0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u);
        out.push([at(0), at(1), at(2), Math.max(Math.min(b[3], c[3]) * 0.8, at(3))]);
      }
    }
    out.push([...p[p.length - 1]!]);
    list = out;
  }
  curves.set(t, list);
  return list;
}

/** Paint an animal standing at (x, z) and facing `yaw`, from whichever side the view looks. */
export function paintAnimal(
  ctx: CanvasRenderingContext2D,
  shape: AnimalShape,
  at: { x: number; y: number; z: number; yaw: number },
  proj: Projection2D,
  look: PaintLook,
): void {
  shape = dress(shape, look.style);
  const [cos, sin] = [Math.cos(at.yaw), Math.sin(at.yaw)];
  const { s, ky, kz } = proj;
  const X = (x: number, z: number) => proj.ox + (at.x + x * cos + z * sin) * s;
  const deep = (x: number, z: number) => z * cos - x * sin;
  const Y = (x: number, y: number, z: number) => proj.oy + (at.z + deep(x, z)) * s * kz - (at.y + y) * s * ky;
  const line = Math.max(0.8, Math.min(1.8, s * 0.014)) * Math.min(1.5, look.style?.pen?.width ?? 1);

  interface Piece {
    /** Nearer the eye is larger. */
    near: number;
    dots: Dot[];
    tube?: Tube;
    mark?: Mark;
  }
  const pieces: Piece[] = shape.tubes.map((tube) => {
    const pts = smooth(tube);
    const dots = pts.map(([x, y, z, r]): Dot => [X(x, z), Y(x, y, z), r * s]);
    // How far toward the eye its nearest part comes: over the ground, and from above.
    const near = pts.reduce((n, [x, y, z, r]) => n + deep(x, z) * ky + y * kz + r * 0.35, 0) / pts.length;
    return { tube, dots, near };
  });
  const body = pieces[shape.barrel]!;
  const skin: Piece[] = [];
  for (const mark of shape.marks) {
    const facing = deep(mark.n[0], mark.n[2]) * ky + mark.n[1] * kz;
    if (facing <= (mark.eye ? 0.12 : 0.05)) continue;
    const [x, y, z] = mark.at;
    (mark.skin ? skin : pieces).push({
      mark,
      dots: [[X(x, z), Y(x, y, z), mark.r * s]],
      near: deep(x, z) * ky + y * kz + mark.r + (mark.eye ? 0.2 : 0.02),
    });
  }
  pieces.sort((a, b) => a.near - b.near);

  ctx.save();
  if (look.ink) {
    // One line round the whole animal, then a finer one round each part that stands clear of the rest.
    ctx.fillStyle = tone(shape.tubes[0]!.c, -0.72);
    for (const p of pieces) {
      if (!p.tube) continue;
      ctx.beginPath();
      trace(ctx, p.dots, line);
      ctx.fill();
    }
  }
  const paintMark = ({ mark, dots }: Piece) => {
    const m = mark!;
    const [mx, my, r] = dots[0]!;
    if (r < 0.5) return;
    ctx.fillStyle = m.c;
    ctx.beginPath();
    if (!m.long) ctx.arc(mx, my, Math.max(0.7, r), 0, Math.PI * 2);
    else {
      // Lying on a curved side, so narrower the more it turns away.
      const flat = Math.max(0.3, Math.min(1, Math.abs(deep(m.n[0], m.n[2])) * ky + Math.abs(m.n[1]) * kz));
      ctx.ellipse(mx, my, r * m.long * Math.max(0.35, Math.abs(sin)), r * flat, 0, 0, Math.PI * 2);
    }
    ctx.fill();
  };
  for (const piece of pieces) {
    const { tube, dots } = piece;
    if (piece.mark) {
      paintMark(piece);
      continue;
    }
    const t = tube!;
    if (look.ink && !t.soft) {
      ctx.fillStyle = tone(t.c, -0.6);
      ctx.beginPath();
      trace(ctx, dots, line * 0.6);
      ctx.fill();
    }
    // Shaded underneath, lit from above.
    ctx.fillStyle = tone(t.c, -0.2);
    ctx.beginPath();
    trace(ctx, dots, 0);
    ctx.fill();
    ctx.fillStyle = t.c;
    ctx.beginPath();
    trace(
      ctx,
      dots.map(([x, y, r]): Dot => [x - r * 0.06, y - r * 0.17, r * 0.84]),
      0,
    );
    ctx.fill();
    if (piece !== body || !skin.length) continue;
    ctx.save();
    ctx.beginPath();
    trace(ctx, dots, 0);
    ctx.clip();
    for (const m of skin) paintMark(m);
    ctx.restore();
  }
  ctx.restore();
}
