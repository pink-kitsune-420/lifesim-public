import { shade, type PropPart } from '../../lib/world/prop-parts';
import { WALL_HEIGHT, type PlacedProp, type ScenePlan } from '../../lib/world/scene-plan';
import type { WorldAABB } from '../../lib/world/world-interfaces';

/**
 * Draws the shared world parts on a 2D canvas. Floors recede straight up the screen: `kz` is how much depth shows
 * and `ky` how much height, so one painter covers the side view (mostly height) and the top-down view (mostly floor).
 */
export interface Projection2D {
  /** Pixels per metre. */
  s: number;
  ox: number;
  oy: number;
  kz: number;
  ky: number;
}

export const px = (p: Projection2D, x: number) => p.ox + x * p.s;
export const py = (p: Projection2D, y: number, z: number) => p.oy + z * p.s * p.kz - y * p.s * p.ky;
/** Canvas pixel back to a floor position. */
export const unproject = (p: Projection2D, sx: number, sy: number) => ({ x: (sx - p.ox) / p.s, z: (sy - p.oy) / (p.s * p.kz) });

export interface PaintLook {
  ink: string | null;
  /** 0 = night, 1 = midday. */
  daylight: number;
}

const tones = new Map<string, string>();
function tone(hex: string, amount: number): string {
  const key = `${hex}${amount}`;
  let v = tones.get(key);
  if (!v) {
    if (tones.size > 4000) tones.clear();
    tones.set(key, (v = shade(hex, amount)));
  }
  return v;
}

const ordered = new WeakMap<readonly PropPart[], PropPart[]>();
/** Far-to-near, then bottom-to-top. */
function paintOrder(parts: readonly PropPart[]): PropPart[] {
  let v = ordered.get(parts);
  if (!v) ordered.set(parts, (v = [...parts].sort((a, b) => a.z + a.d / 2 - (b.z + b.d / 2) || a.y - b.y)));
  return v;
}

export function paintParts(
  ctx: CanvasRenderingContext2D,
  parts: readonly PropPart[],
  x: number,
  y: number,
  z: number,
  proj: Projection2D,
  look: PaintLook,
): void {
  const { s, ky, kz } = proj;
  ctx.lineJoin = 'round';
  for (const p of paintOrder(parts)) {
    const cx = px(proj, x + p.x);
    const base = y + p.y;
    const zf = z + p.z + p.d / 2;
    const w = p.w * s;
    const rise = p.h * s * ky;
    const deep = p.d * s * kz;
    const bottom = py(proj, base, zf);
    const glow = p.glow && look.daylight < 0.75;
    const main = p.c;
    const outline = look.ink && !p.glow && w > 5 && rise + deep > 5;
    ctx.fillStyle = glow ? main : tone(main, -0.05);
    if (p.s === 'poly' && p.pts) {
      ctx.fillStyle = main;
      ctx.beginPath();
      p.pts.forEach(([a, b], i) => (i ? ctx.lineTo(px(proj, x + a), py(proj, base, z + b)) : ctx.moveTo(px(proj, x + a), py(proj, base, z + b))));
      ctx.fill();
      continue;
    }
    if (p.s === 'box') {
      if (rise > 0.4) ctx.fillRect(cx - w / 2, bottom - rise, w, rise + 0.3);
      if (deep > 0.4) {
        ctx.fillStyle = glow ? main : p.h < 0.02 ? main : tone(main, 0.14);
        ctx.fillRect(cx - w / 2, bottom - rise - deep, w, deep + 0.3);
      }
      if (outline) {
        ctx.strokeStyle = tone(main, -0.5);
        ctx.lineWidth = 1;
        ctx.strokeRect(cx - w / 2, bottom - rise - deep, w, rise + deep);
      }
    } else if (p.s === 'gable') {
      // The near slope runs from the eave up to the ridge
      ctx.fillStyle = main;
      const ridge = py(proj, base + p.h, z + p.z);
      const back = py(proj, base, z + p.z - p.d / 2);
      if (back < ridge) {
        ctx.fillStyle = tone(main, 0.16);
        ctx.fillRect(cx - w / 2, back, w, ridge - back);
        ctx.fillStyle = main;
      }
      ctx.fillRect(cx - w / 2, ridge, w, bottom - ridge);
      ctx.strokeStyle = tone(main, -0.22);
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 1; i < 5; i++) {
        const yy = ridge + ((bottom - ridge) * i) / 5;
        ctx.moveTo(cx - w / 2, yy);
        ctx.lineTo(cx + w / 2, yy);
      }
      ctx.stroke();
      if (look.ink) {
        ctx.strokeStyle = tone(main, -0.5);
        ctx.strokeRect(cx - w / 2, ridge, w, bottom - ridge);
      }
    } else if (p.s === 'cyl') {
      const t = p.taper ?? 1;
      const mid = py(proj, base, z + p.z);
      const ry = Math.max(0.6, deep / 2);
      ctx.beginPath();
      ctx.moveTo(cx - w / 2, mid);
      ctx.ellipse(cx, mid, w / 2, ry, 0, Math.PI, 0, true);
      ctx.lineTo(cx + (w * t) / 2, mid - rise);
      ctx.lineTo(cx - (w * t) / 2, mid - rise);
      ctx.closePath();
      ctx.fill();
      if (outline) {
        ctx.strokeStyle = tone(main, -0.5);
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.fillStyle = glow ? main : tone(main, 0.16);
      ctx.beginPath();
      ctx.ellipse(cx, mid - rise, (w * t) / 2, ry * t, 0, 0, Math.PI * 2);
      ctx.fill();
      if (outline) ctx.stroke();
    } else {
      const ry = (rise + deep) / 2 / Math.max(1, Math.hypot(ky, kz));
      const mid = py(proj, base + p.h / 2, z + p.z);
      ctx.fillStyle = tone(main, -0.1);
      ctx.beginPath();
      ctx.ellipse(cx, mid, w / 2, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      if (look.ink) {
        ctx.strokeStyle = tone(main, -0.42);
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.fillStyle = tone(main, 0.1);
      ctx.beginPath();
      ctx.ellipse(cx - w * 0.07, mid - ry * 0.14, w * 0.4, ry * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function groundShadow(ctx: CanvasRenderingContext2D, x: number, z: number, w: number, d: number, proj: Projection2D) {
  ctx.fillStyle = 'rgba(32, 24, 30, 0.2)';
  ctx.beginPath();
  ctx.ellipse(
    px(proj, x + 0.05),
    py(proj, 0, z + d * 0.08),
    (w * proj.s) / 2 + proj.s * 0.08,
    Math.max(2, (d * proj.s * proj.kz) / 2 + proj.s * 0.05),
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
}

export function paintProp(
  ctx: CanvasRenderingContext2D,
  p: Pick<PlacedProp, 'parts' | 'x' | 'y' | 'z' | 'w' | 'd'> & { wall?: string },
  proj: Projection2D,
  look: PaintLook,
): void {
  if (!p.wall && p.y === 0) groundShadow(ctx, p.x, p.z, p.w, p.d, proj);
  paintParts(ctx, p.parts, p.x, p.y, p.z, proj, look);
}

/** Screen box around a prop, for pointing at it. */
export function propScreenBox(
  p: Pick<PlacedProp, 'x' | 'y' | 'z' | 'w' | 'd' | 'h'>,
  proj: Projection2D,
): { x: number; y: number; w: number; h: number } {
  const top = py(proj, p.y + p.h, p.z - p.d / 2);
  const bottom = py(proj, p.y, p.z + p.d / 2);
  return { x: px(proj, p.x - p.w / 2), y: top, w: p.w * proj.s, h: bottom - top };
}

/** Floor, walls, rug and everything hung on the walls. */
export function paintRoomShell(
  ctx: CanvasRenderingContext2D,
  plan: ScenePlan,
  b: WorldAABB,
  proj: Projection2D,
  look: PaintLook,
  sky: { top: string; horizon: string },
): void {
  const { theme, templateKind: k } = plan;
  const X = (x: number) => px(proj, x);
  const Y = (y: number, z: number) => py(proj, y, z);
  const { minX, maxX, minZ, maxZ } = b;
  const W = maxX - minX;
  // Side walls open outward like a stage set, so doors on them can be seen from the front.
  const flare = 0.34 * (maxZ - minZ) * Math.min(1, proj.ky);
  const flareAt = (z: number) => (flare * (z - minZ)) / (maxZ - minZ);
  const quad = (pts: [number, number][], fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    pts.forEach(([a, c], i) => (i ? ctx.lineTo(a, c) : ctx.moveTo(a, c)));
    ctx.closePath();
    ctx.fill();
  };

  // Floor
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(X(minX), Y(0, minZ));
  ctx.lineTo(X(maxX), Y(0, minZ));
  ctx.lineTo(X(maxX + flare), Y(0, maxZ));
  ctx.lineTo(X(minX - flare), Y(0, maxZ));
  ctx.closePath();
  ctx.fillStyle = theme.floorHex;
  ctx.fill();
  ctx.clip();
  const left = X(minX - flare);
  const width = (W + flare * 2) * proj.s;
  if (k === 'kitchen' || k === 'bathroom' || k === 'clinic' || k === 'store') {
    const t = k === 'store' ? 0.75 : 0.42;
    let r = 0;
    for (let z = minZ; z < maxZ; z += t, r++) {
      let c = 0;
      for (let x = minX - Math.ceil(flare / t) * t; x < maxX + flare; x += t, c++) {
        ctx.fillStyle = tone((r + c) % 2 ? theme.floorHex : theme.floorAccentHex, (r + c) % 2 ? 0.14 : 0.4);
        ctx.fillRect(X(x), Y(0, z), t * proj.s + 0.5, t * proj.s * proj.kz + 0.5);
      }
    }
  } else if (k === 'dojo') {
    for (let z = minZ, r = 0; z < maxZ; z += 0.9, r++)
      for (let x = minX - 1.8 + (r % 2) * 0.9; x < maxX + flare; x += 1.8) {
        ctx.fillStyle = tone(theme.floorHex, r % 2 ? 0.1 : 0);
        ctx.fillRect(X(x), Y(0, z), 1.8 * proj.s, 0.9 * proj.s * proj.kz);
        ctx.strokeStyle = '#4b5b42';
        ctx.lineWidth = 2;
        ctx.strokeRect(X(x), Y(0, z), 1.8 * proj.s, 0.9 * proj.s * proj.kz);
      }
  } else {
    const board = k === 'gym' ? 0.8 : 0.2;
    for (let z = minZ, r = 0; z < maxZ; z += board, r++) {
      const h = board * proj.s * proj.kz;
      const seed = (r * 7919) % 13;
      ctx.fillStyle = tone(theme.floorHex, (seed % 5) * 0.03 - 0.06);
      ctx.fillRect(left, Y(0, z), width, h + 0.5);
      ctx.fillStyle = tone(theme.floorHex, -0.2);
      ctx.fillRect(left, Y(0, z), width, 1);
      if (h > 3) for (let x = minX - flare + ((seed * 0.37) % 1.6); x < maxX + flare; x += 1.6) ctx.fillRect(X(x), Y(0, z), 1, h);
    }
  }
  if (plan.rug) {
    const { x, z, w, d, color } = plan.rug;
    for (const [inset, c] of [
      [0, tone(color, 0.45)],
      [0.08, color],
      [0.26, tone(color, 0.18)],
    ] as const) {
      ctx.fillStyle = c;
      ctx.fillRect(X(x - w / 2 + inset), Y(0, z - d / 2 + inset), (w - inset * 2) * proj.s, (d - inset * 2) * proj.s * proj.kz);
    }
  }
  // Shade where the floor meets the back wall
  const ao = ctx.createLinearGradient(0, Y(0, minZ), 0, Y(0, minZ + 0.9));
  ao.addColorStop(0, 'rgba(38, 26, 32, 0.3)');
  ao.addColorStop(1, 'rgba(38, 26, 32, 0)');
  ctx.fillStyle = ao;
  ctx.fillRect(left, Y(0, minZ), width, 0.9 * proj.s * proj.kz);
  // Daylight falls through the windows
  if (look.daylight > 0.25)
    for (const p of plan.props)
      if (p.kind === 'window')
        quad(
          [
            [X(p.x - p.w / 2 + 0.1), Y(0, minZ + 0.5)],
            [X(p.x + p.w / 2 - 0.1), Y(0, minZ + 0.5)],
            [X(p.x + p.w / 2 + 0.5), Y(0, minZ + 2.5)],
            [X(p.x - p.w / 2 + 0.3), Y(0, minZ + 2.5)],
          ],
          `rgba(255, 243, 200, ${(0.24 * look.daylight).toFixed(3)})`,
        );
  ctx.restore();

  // Walls
  const H = WALL_HEIGHT;
  const dado = k !== 'gym' && k !== 'store' && k !== 'office';
  ctx.fillStyle = theme.wallHex;
  ctx.fillRect(X(minX), Y(H, minZ), W * proj.s, H * proj.s * proj.ky + 0.5);
  if (dado) {
    ctx.fillStyle = tone(theme.wallHex, k === 'bar' ? -0.22 : -0.07);
    ctx.fillRect(X(minX), Y(0.95, minZ), W * proj.s, 0.95 * proj.s * proj.ky);
    ctx.strokeStyle = tone(theme.wallHex, k === 'bar' ? -0.4 : -0.16);
    ctx.lineWidth = 1.2;
    if (k === 'bathroom' || k === 'kitchen') {
      ctx.beginPath();
      for (let y = 0; y < 1.5; y += 0.19) {
        ctx.moveTo(X(minX), Y(y, minZ));
        ctx.lineTo(X(maxX), Y(y, minZ));
      }
      ctx.stroke();
    } else for (let x = minX + 0.08; x + 0.6 < maxX; x += 0.68) ctx.strokeRect(X(x), Y(0.84, minZ), 0.6 * proj.s, 0.6 * proj.s * proj.ky);
  }
  for (const side of [-1, 1]) {
    const edge = side < 0 ? minX : maxX;
    const wx = (z: number) => X(edge + side * flareAt(z));
    quad(
      [
        [wx(minZ), Y(H, minZ)],
        [wx(maxZ), Y(H, maxZ)],
        [wx(maxZ), Y(0, maxZ)],
        [wx(minZ), Y(0, minZ)],
      ],
      tone(theme.wallHex, side < 0 ? -0.13 : -0.09),
    );
    if (dado)
      quad(
        [
          [wx(minZ), Y(0.95, minZ)],
          [wx(maxZ), Y(0.95, maxZ)],
          [wx(maxZ), Y(0, maxZ)],
          [wx(minZ), Y(0, minZ)],
        ],
        tone(theme.wallHex, k === 'bar' ? -0.32 : -0.18),
      );
    quad(
      [
        [wx(minZ), Y(0.13, minZ)],
        [wx(maxZ), Y(0.13, maxZ)],
        [wx(maxZ), Y(0, maxZ)],
        [wx(minZ), Y(0, minZ)],
      ],
      theme.trimHex,
    );
    for (const p of plan.props) {
      if (p.kind !== 'door' || p.wall !== (side < 0 ? 'left' : 'right')) continue;
      const z0 = p.z - p.d / 2;
      const z1 = p.z + p.d / 2;
      const c = p.parts.find((q) => q.h > 2 && q.h < 2.1)?.c ?? '#8a5a3c';
      const panel = (a: number, e: number, y0: number, y1: number, fill: string) =>
        quad(
          [
            [wx(a), Y(y1, a)],
            [wx(e), Y(y1, e)],
            [wx(e), Y(y0, e)],
            [wx(a), Y(y0, a)],
          ],
          fill,
        );
      panel(z0 - 0.1, z1 + 0.1, 0, 2.18, theme.trimHex);
      panel(z0, z1, 0, 2.06, c);
      panel(z0 + 0.14, z1 - 0.14, 1.14, 1.88, tone(c, 0.16));
      panel(z0 + 0.14, z1 - 0.14, 0.2, 0.92, tone(c, 0.16));
    }
  }
  ctx.fillStyle = theme.trimHex;
  ctx.fillRect(X(minX), Y(0.13, minZ), W * proj.s, 0.13 * proj.s * proj.ky);
  ctx.fillRect(X(minX), Y(H, minZ), W * proj.s, 0.09 * proj.s * proj.ky);
  if (dado) ctx.fillRect(X(minX), Y(0.99, minZ), W * proj.s, 0.05 * proj.s * proj.ky);

  for (const p of plan.props) {
    if (p.wall !== 'back') continue;
    paintProp(ctx, p, proj, look);
    if (p.kind === 'window') {
      // Sky through the glass, with a hint of rooftops
      const gx = X(p.x - p.w / 2 + 0.07);
      const gy = Y(p.y + 1.13, p.z);
      const gw = (p.w - 0.14) * proj.s;
      const gh = 1.06 * proj.s * proj.ky;
      const g = ctx.createLinearGradient(0, gy, 0, gy + gh);
      g.addColorStop(0, sky.top);
      g.addColorStop(1, sky.horizon);
      ctx.fillStyle = g;
      ctx.fillRect(gx, gy, gw, gh);
      ctx.fillStyle = 'rgba(70, 82, 110, 0.35)';
      for (const [f, w, h] of [
        [0.02, 0.2, 0.3],
        [0.24, 0.16, 0.44],
        [0.42, 0.24, 0.26],
        [0.7, 0.18, 0.5],
        [0.9, 0.1, 0.32],
      ] as const)
        ctx.fillRect(gx + gw * f, gy + gh * (1 - h), gw * w, gh * h);
      ctx.fillStyle = theme.trimHex;
      ctx.fillRect(gx + gw / 2 - 2, gy, 4, gh);
      ctx.fillRect(gx, gy + gh * 0.48, gw, 3);
    }
  }
}

/** Fade the scene toward night, leaving lamplight pools. */
export function paintNight(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  daylight: number,
  strength: number,
  lamps: readonly { x: number; y: number; r: number }[],
): void {
  const dark = (1 - daylight) * strength;
  if (dark < 0.03) return;
  ctx.fillStyle = `rgba(22, 24, 58, ${dark.toFixed(3)})`;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const l of lamps) {
    const g = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
    g.addColorStop(0, `rgba(255, 196, 110, ${(dark * 0.55).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255, 196, 110, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
  }
  ctx.restore();
}
