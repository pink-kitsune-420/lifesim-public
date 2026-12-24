import type { Tackle } from '../../lib/world/angling';
import { px, py, type Projection2D } from './prop-paint-2d';

/** Somebody's rod, line and float. `seen` takes a spot in the world to where the picture has it.
 *  Each layer says where in the world it stands, to be put in order with everything else. */
export function tackleLayers(
  ctx: CanvasRenderingContext2D,
  t: Tackle,
  ground: number,
  seen: (x: number, z: number) => { x: number; z: number },
  proj: Projection2D,
): { x: number; z: number; draw: () => void }[] {
  const { s, kz } = proj;
  const to = ([x, y, z]: readonly [number, number, number]) => {
    const p = seen(x, z);
    return [px(proj, p.x), py(proj, y + ground, p.z)] as const;
  };
  const stroke = (pts: readonly (readonly [number, number])[], w: number, c: string) => {
    ctx.lineWidth = w;
    ctx.strokeStyle = c;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
  };
  const butt = { x: t.rod[0]![0], z: t.rod[0]![2] };
  const out: { x: number; z: number; draw: () => void }[] = [
    {
      ...butt,
      draw: () => {
        ctx.save();
        ctx.lineCap = ctx.lineJoin = 'round';
        const rod = t.rod.map(to);
        stroke(t.line.map(to), Math.max(0.8, s * 0.008), 'rgba(248, 248, 244, 0.8)');
        stroke(rod, Math.max(2.4, s * 0.042), '#33261f');
        stroke(rod, Math.max(1.2, s * 0.024), '#a9793f');
        stroke(
          [rod[0]!, [rod[0]![0] + (rod[1]![0] - rod[0]![0]) * 0.3, rod[0]![1] + (rod[1]![1] - rod[0]![1]) * 0.3]],
          Math.max(2.4, s * 0.045),
          '#5d4030',
        );
        ctx.restore();
      },
    },
  ];
  const f = t.float;
  if (f) {
    const at = seen(f.x, f.z);
    out.push({
      x: f.x,
      z: f.z,
      draw: () => {
        const [x, y] = [px(proj, at.x), py(proj, f.up + ground, at.z)];
        const level = py(proj, ground, at.z);
        ctx.save();
        for (const r of t.rings) {
          ctx.strokeStyle = `rgba(255, 255, 255, ${(0.75 * r.a).toFixed(2)})`;
          ctx.lineWidth = Math.max(1, s * 0.016);
          ctx.beginPath();
          ctx.ellipse(x, level, r.r * s, r.r * s * Math.max(0.3, kz), 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        // Under the surface only its shadow shows.
        const r = Math.max(2.5, s * 0.05);
        ctx.globalAlpha = f.up < -0.04 ? 0.45 : 1;
        ctx.fillStyle = '#f4efe4';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#d5402f';
        ctx.beginPath();
        ctx.arc(x, y, r, Math.PI, 0);
        ctx.fill();
        ctx.restore();
      },
    });
  }
  return out;
}
