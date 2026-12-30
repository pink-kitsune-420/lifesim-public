import type { ScenePlan, StairProp } from '../../lib/world/scene-plan';
import { smooth } from '../../lib/world/stairs';
import type { WorldAABB } from '../../lib/world/world-interfaces';
import { WALL_HEIGHT } from '../../lib/world/scene-plan';
import { paintParts, paintProp, px, py, type PaintLook, type Projection2D, type RoomShellCache } from './prop-paint-2d';
import { paintPartsAt, paintRoomSpun, shadowAt, spun, spunBox, type Spin } from './paint-spin-2d';

// Stairs, and the storey at the other end of them. Everything here is in the turned view's own metres.

export function paintStair(ctx: CanvasRenderingContext2D, p: StairProp, proj: Projection2D, look: PaintLook, spin: Spin | null): void {
  if (!spin) return paintParts(ctx, p.parts, p.x, p.y, p.z, proj, look);
  const at = spun(spin, p.x, p.z);
  paintPartsAt(ctx, p.parts, at.x, p.y, at.z, spin.a, proj, look);
}

/** The holes in the floor, with the steps going down in them. */
export function paintOpenings(ctx: CanvasRenderingContext2D, plan: ScenePlan, proj: Projection2D, look: PaintLook, spin: Spin | null): void {
  for (const { hole, pieces } of plan.stairs) {
    if (!hole) continue;
    const [x0, x1, z0, z1] = [hole.x - hole.w / 2, hole.x + hole.w / 2, hole.z - hole.d / 2, hole.z + hole.d / 2];
    ctx.save();
    ctx.beginPath();
    for (const [x, z] of [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
    ] as const) {
      const p = spun(spin, x, z);
      ctx.lineTo(px(proj, p.x), py(proj, 0, p.z));
    }
    ctx.closePath();
    ctx.fillStyle = '#17141b';
    ctx.fill();
    ctx.clip();
    const depth = (p: StairProp) => spun(spin, p.x, p.z).z;
    for (const p of pieces.filter((q) => q.sunk).sort((a, b) => depth(a) - depth(b))) paintStair(ctx, p, proj, look, spin);
    ctx.restore();
  }
}

/** Where an opening ends on the near side: whatever is below the floor there is hidden behind this. */
export function nearEdge(plan: ScenePlan, x: number, z: number, proj: Projection2D, spin: Spin | null): number | null {
  for (const { hole } of plan.stairs) {
    if (!hole || Math.abs(x - hole.x) > hole.w / 2 + 0.1 || Math.abs(z - hole.z) > hole.d / 2 + 0.1) continue;
    const b = spunBox(spin, hole);
    return py(proj, 0, b.z + b.d / 2);
  }
  return null;
}

/** The floor and walls of a room seen past the edge of the one you're in. Gives back what stands in it, to draw with its people. */
export function paintStorey(
  ctx: CanvasRenderingContext2D,
  plan: ScenePlan,
  b: WorldAABB,
  proj: Projection2D,
  look: PaintLook,
  sky: { top: string; horizon: string },
  spin: Spin | null,
  shell: RoomShellCache,
  dpr: number,
): { z: number; draw: () => void }[] {
  if (spin) paintRoomSpun(ctx, plan, b, proj, look, sky, spin);
  else shell.paint(ctx, plan, b, proj, look, sky, dpr);
  paintOpenings(ctx, plan, proj, look, spin);
  return [
    ...plan.props
      .filter((p) => !p.wall)
      .map((p) => ({
        z: p.h < 0.1 ? -1e6 : p.y > 0 ? 1e6 : spunBox(spin, p).z + (p.solid ? p.d / 2 : -0.01),
        draw: () => {
          if (!spin) return paintProp(ctx, p, proj, look);
          const at = spun(spin, p.x, p.z);
          if (p.y === 0) shadowAt(ctx, p, proj, spin);
          paintPartsAt(ctx, p.parts, at.x, p.y, at.z, spin.a, proj, look);
        },
      })),
    ...plan.stairs.flatMap((f) =>
      f.pieces
        .filter((p) => !p.sunk)
        .map((p) => {
          const at = spunBox(spin, p);
          return { z: at.z + at.d / 2, draw: () => paintStair(ctx, p, proj, look, spin) };
        }),
    ),
  ];
}

/**
 * The line across the picture above which the upper storey shows, and below which the lower. At the foot of the stairs
 * it is the top of the lower room's walls; at the top of them, the near edge of the upper room's floor.
 */
export function cutBetween(
  lower: { z: number; d: number; y: number },
  upper: { z: number; d: number; y: number },
  t: number,
  proj: Projection2D,
  wallH = WALL_HEIGHT,
): number {
  const from = py(proj, wallH + lower.y, lower.z - lower.d / 2);
  const to = py(proj, upper.y, upper.z + upper.d / 2);
  return from + (to - from) * smooth((t - 0.1) / 0.8);
}
