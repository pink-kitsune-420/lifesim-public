import type { ScenePlan, StairProp } from '../../lib/world/scene-plan';
import type { Flight } from '../../lib/world/stairs';
import { progress } from '../../lib/world/stairs';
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

/** A whole room with nobody in it, seen past the edge of the one you're in. */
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
): void {
  if (spin) paintRoomSpun(ctx, plan, b, proj, look, sky, spin);
  else shell.paint(ctx, plan, b, proj, look, sky, dpr);
  paintOpenings(ctx, plan, proj, look, spin);
  const things = [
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
  for (const t of things.sort((p, q) => p.z - q.z)) t.draw();
}

const smooth = (k: number) => {
  const t = Math.max(0, Math.min(1, k));
  return t * t * (3 - 2 * t);
};

/**
 * How the storey at the other end of a flight shows from here. `lit`: 0 well away from the stairs, 1 on them. `over`:
 * how far the picture has moved on to it, 0 in this room and 1 in that one.
 */
export function otherStorey(flight: Flight, mouth: { x: number; z: number }, at: { x: number; z: number }): { lit: number; over: number; t: number } {
  const t = progress(flight, at.x, at.z);
  if (t !== null) return { lit: 1, over: smooth(flight.up ? t : 1 - t), t };
  const gap = Math.hypot(at.x - mouth.x, at.z - mouth.z);
  return { lit: smooth(1 - (gap - 0.4) / 1.5), over: 0, t: flight.up ? 0 : 1 };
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
): number {
  const from = py(proj, WALL_HEIGHT + lower.y, lower.z - lower.d / 2);
  const to = py(proj, upper.y, upper.z + upper.d / 2);
  return from + (to - from) * smooth((t - 0.1) / 0.8);
}
