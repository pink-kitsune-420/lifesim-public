import type { PropPart } from '../../lib/world/prop-parts';
import { axesOf, both, partFaces, turnedBy, yawed, type Lie } from '../../lib/world/tilted';
import { hue } from '../../lib/world/world-style';
import { pen, px, py, sideTone, type PaintLook, type Projection2D } from './prop-paint-2d';

// Drawing what has fallen over, in any of the 2D views: the faces that look this way, those furthest off first.

export function paintTilted(
  ctx: CanvasRenderingContext2D,
  parts: readonly PropPart[],
  at: { x: number; y: number; z: number },
  lie: Lie,
  yaw: number,
  proj: Projection2D,
  look: PaintLook,
): void {
  const q = both(yawed(yaw), lie.q);
  const [ox, oy, oz] = turnedBy(yawed(yaw), lie.x, lie.y, lie.z);
  const { kz, ky, s } = proj;
  /** How near to whoever looks: these views look from the front, and from as high up as they show the floor. */
  const near = (p: readonly number[]) => p[1]! * kz + p[2]! * ky;
  const X = (p: readonly number[]) => px(proj, at.x + ox + p[0]!);
  const Y = (p: readonly number[]) => py(proj, at.y + oy + p[1]!, at.z + oz + p[2]!);
  ctx.lineJoin = 'round';
  const list = partFaces(parts)
    .map((f) => ({ f, far: near(turnedBy(q, ...f.mid)) }))
    .sort((a, b) => a.far - b.far);
  for (const { f } of list) {
    const c = hue(look.style, f.c);
    if (f.ball) {
      const mid = turnedBy(q, ...f.ball.at);
      // What is squashed or stretched looks like an ellipse from anywhere.
      let [xx, xy, yy] = [0, 0, 0];
      for (const a of axesOf(q, f.ball.r)) {
        const [u, v] = [a[0], a[2] * kz - a[1] * ky];
        xx += u * u;
        xy += u * v;
        yy += v * v;
      }
      const [half, off] = [(xx + yy) / 2, Math.hypot((xx - yy) / 2, xy)];
      const [long, short] = [Math.sqrt(half + off) * s, Math.sqrt(Math.max(0, half - off)) * s];
      ctx.beginPath();
      ctx.ellipse(X(mid), Y(mid), Math.max(0.5, long), Math.max(0.5, short), Math.atan2(2 * xy, xx - yy) / 2, 0, Math.PI * 2);
      ctx.fillStyle = c;
      ctx.fill();
      if (look.ink) {
        pen(ctx, look, c, s);
        ctx.stroke();
      }
      continue;
    }
    for (const face of f.faces) {
      const n = turnedBy(q, ...face.n);
      if (near(n) <= 0.001) continue;
      ctx.beginPath();
      face.at.forEach((p, i) => {
        const t = turnedBy(q, ...p);
        if (i) ctx.lineTo(X(t), Y(t));
        else ctx.moveTo(X(t), Y(t));
      });
      ctx.closePath();
      // Lit from above and a little from the left, like everything else.
      ctx.fillStyle = f.glow ? c : sideTone(look, c, Math.round((n[1] * 0.14 - 0.08 - n[0] * 0.07) * 25) / 25);
      ctx.fill();
      if (look.ink && f.faces.length < 8) {
        pen(ctx, look, c, s);
        ctx.stroke();
      } else {
        // No gaps between the many sides of something round.
        ctx.strokeStyle = ctx.fillStyle;
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
    }
  }
}
