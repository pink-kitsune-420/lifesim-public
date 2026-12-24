import { shade, type PropPart } from '../../lib/world/prop-parts';
import type { OutdoorChunk, OutdoorObject } from '../../lib/world/open-world';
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
/** Order parts so anything behind or underneath another is painted first. */
export function paintOrder(parts: readonly PropPart[]): PropPart[] {
  const cached = ordered.get(parts);
  if (cached) return cached;
  // Furniture is built with small overlaps. Things that stand on it are small themselves, so every step counts.
  const E = parts.every((p) => Math.abs(p.x) + p.w / 2 < 0.31 && Math.abs(p.z) + p.d / 2 < 0.31) ? 0.0005 : 0.012;
  const left = [...parts].sort((a, b) => a.z + a.d / 2 - (b.z + b.d / 2) || a.y - b.y);
  const before = (a: PropPart, b: PropPart) => {
    const behind = a.z + a.d / 2 <= b.z - b.d / 2 + E;
    const inFront = b.z + b.d / 2 <= a.z - a.d / 2 + E;
    const under = a.y + a.h <= b.y + E;
    const over = b.y + b.h <= a.y + E;
    if (behind || under || inFront || over) return (behind || under) && !(inFront || over);
    // Layers on the same wall: a pane sits on its frame, so whichever sticks out less goes first.
    const flush = Math.abs(a.z - a.d / 2 - (b.z - b.d / 2)) < E;
    return flush && a.d < b.d - 0.001 && b.d < 1;
  };
  const out: PropPart[] = [];
  while (left.length) {
    // The first part with nothing still waiting underneath or behind it; ties keep far-to-near order.
    let pick = left.findIndex((p) => !left.some((q) => q !== p && Math.abs(q.x - p.x) < (q.w + p.w) / 2 && before(q, p)));
    if (pick < 0) pick = 0;
    out.push(...left.splice(pick, 1));
  }
  ordered.set(parts, out);
  return out;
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
    } else if (p.s === 'gable' && p.across) {
      // Seen from the end: a triangle, with the two slopes running away behind it.
      const top = py(proj, base + p.h, zf);
      const back = p.d * s * kz;
      const face = (pts: [number, number][], fill: string) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        pts.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
        ctx.closePath();
        ctx.fill();
        if (look.ink) {
          ctx.strokeStyle = tone(main, -0.5);
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      };
      for (const [side, light] of [
        [-1, 0.14],
        [1, -0.06],
      ] as const)
        face(
          [
            [cx + (side * w) / 2, bottom],
            [cx, top],
            [cx, top - back],
            [cx + (side * w) / 2, bottom - back],
          ],
          tone(main, light),
        );
      face(
        [
          [cx - w / 2, bottom],
          [cx, top],
          [cx + w / 2, bottom],
        ],
        tone(main, 0.3),
      );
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
      if (p.kind === 'window' && p.wall === 'back')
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
      if (p.wall !== (side < 0 ? 'left' : 'right')) continue;
      if (p.kind !== 'door') {
        // Windows and pictures, foreshortened with the wall they hang on; what sticks out further goes on top.
        const out = (q: PropPart) => -side * q.x + q.w / 2;
        for (const q of [...p.parts].sort((a, b) => out(a) - out(b))) {
          const [a, e] = [p.z + q.z - q.d / 2, p.z + q.z + q.d / 2];
          const [lo, hi] = [p.y + q.y, p.y + q.y + q.h];
          quad(
            [
              [wx(a), Y(hi, a)],
              [wx(e), Y(hi, e)],
              [wx(e), Y(lo, e)],
              [wx(a), Y(lo, a)],
            ],
            q.c,
          );
        }
        continue;
      }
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

/** Keeps the painted floor and walls of a room, which only change with the zoom and the light, instead of repainting them every frame. */
export class RoomShellCache {
  private canvas: HTMLCanvasElement | null = null;
  private plan: ScenePlan | null = null;
  private key = '';
  /** The scale it was painted at, and the one asked for last. */
  private painted = 0;
  private asked = 0;

  paint(
    ctx: CanvasRenderingContext2D,
    plan: ScenePlan,
    b: WorldAABB,
    proj: Projection2D,
    look: PaintLook,
    sky: { top: string; horizon: string },
    dpr: number,
  ): void {
    const flare = 0.34 * (b.maxZ - b.minZ) * Math.min(1, proj.ky);
    const pad = 0.02;
    const x = px(proj, b.minX - flare - pad);
    const y = py(proj, WALL_HEIGHT + 0.2, b.minZ);
    const w = px(proj, b.maxX + flare + pad) - x;
    const h = py(proj, 0, b.maxZ + pad) - y;
    const key = [proj.ky, proj.kz, dpr, look.ink, look.daylight.toFixed(2), sky.top, sky.horizon].join();
    const settled = proj.s === this.asked;
    this.asked = proj.s;
    if (plan !== this.plan || key !== this.key || (settled && proj.s !== this.painted)) {
      const W = Math.ceil(w * dpr);
      const H = Math.ceil(h * dpr);
      this.canvas ??= document.createElement('canvas');
      const own = W * H > 9e6 ? null : this.canvas.getContext('2d');
      if (!own) {
        this.key = '';
        paintRoomShell(ctx, plan, b, proj, look, sky);
        return;
      }
      this.canvas.width = W;
      this.canvas.height = H;
      own.setTransform(W / w, 0, 0, H / h, 0, 0);
      paintRoomShell(own, plan, b, { ...proj, ox: proj.ox - x, oy: proj.oy - y }, look, sky);
      Object.assign(this, { plan, key, painted: proj.s });
    }
    // While the zoom is moving the last painting is stretched to fit.
    ctx.drawImage(this.canvas!, x, y, w, h);
  }

  free(): void {
    if (this.canvas) this.canvas.width = this.canvas.height = 0;
    this.canvas = null;
    this.key = '';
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
  const dark = Math.pow(1 - daylight, 1.5) * strength;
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

/** How far up the street the side view looks before the skyline takes over. */
export const SIDE_VIEW_DEPTH_M = 17;

/** Sky, skyline and ground. Buildings and street furniture are returned far-to-near, ready to mix with characters. */
export function paintStreetGround(
  ctx: CanvasRenderingContext2D,
  chunks: readonly OutdoorChunk[],
  focus: { x: number; z: number },
  proj: Projection2D,
  look: PaintLook,
  sky: { top: string; horizon: string },
  width: number,
  height: number,
): OutdoorObject[] {
  const sideOn = proj.kz < 0.5;
  const { x: x0, z: zTop } = unproject(proj, 0, 0);
  const { x: x1, z: zBottom } = unproject(proj, width, height);
  const zFar = sideOn ? focus.z - SIDE_VIEW_DEPTH_M : zTop;
  ctx.save();
  if (sideOn) {
    const horizon = py(proj, 0, zFar);
    const g = ctx.createLinearGradient(0, 0, 0, Math.max(1, horizon));
    g.addColorStop(0, sky.top);
    g.addColorStop(1, sky.horizon);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, horizon + 1);
    // Distant rooftops slide by more slowly than the street
    for (const [rate, tall, alpha] of [
      [0.25, 7, 0.16],
      [0.45, 4.6, 0.26],
    ] as const) {
      ctx.fillStyle = `rgba(58, 72, 104, ${alpha})`;
      const step = 5.2 * proj.s;
      const shift = (focus.x * rate * proj.s) % step;
      const first = Math.floor((focus.x * rate * proj.s) / step);
      for (let i = -1; i * step < width + step; i++) {
        const h = (0.55 + (((((first + i) * 7919) % 11) + 11) % 11) / 20) * tall * proj.s;
        ctx.fillRect(i * step - shift, horizon - h, step * 0.8, h + 1);
      }
    }
    ctx.beginPath();
    ctx.rect(0, horizon, width, Math.max(0, height - horizon));
    ctx.clip();
  }
  for (const layer of [0, 1])
    for (const c of chunks)
      c.ground.forEach((p, i) => {
        if ((i === 0) !== (layer === 0)) return;
        ctx.fillStyle = p.c;
        if (p.s === 'poly' && p.pts) {
          ctx.beginPath();
          p.pts.forEach(([a, b], k) => (k ? ctx.lineTo(px(proj, a), py(proj, 0, b)) : ctx.moveTo(px(proj, a), py(proj, 0, b))));
          ctx.fill();
          return;
        }
        if (p.x + p.w / 2 < x0 || p.x - p.w / 2 > x1 || p.z + p.d / 2 < Math.max(zTop, zFar) || p.z - p.d / 2 > zBottom) return;
        ctx.fillRect(px(proj, p.x - p.w / 2), py(proj, 0, p.z - p.d / 2), p.w * proj.s + 0.6, p.d * proj.s * proj.kz + 0.6);
      });
  ctx.restore();

  return chunks
    .flatMap((c) => c.objects)
    .filter((o) => {
      const zf = o.z + o.d / 2;
      if (o.x + o.w / 2 + 1 < x0 || o.x - o.w / 2 - 1 > x1 || zf < zFar || o.z - o.d / 2 > zBottom + (o.h * proj.ky) / proj.kz) return false;
      // Seen side-on, buildings across the road would stand between us and the player.
      return !(sideOn && o.kind === 'building' && o.z > focus.z);
    })
    .sort((a, b) => a.z + a.d / 2 - (b.z + b.d / 2));
}

/** One building, tree or bench, see-through while it covers `cover`. */
export function paintOutdoorObject(
  ctx: CanvasRenderingContext2D,
  o: OutdoorObject,
  proj: Projection2D,
  look: PaintLook,
  cover: { x: number; z: number } | null,
): void {
  let covers = false;
  if (cover && o.z + o.d / 2 > cover.z) {
    const x = px(proj, cover.x);
    const feet = py(proj, 0, cover.z);
    const head = py(proj, 1.5, cover.z);
    // Trees spread wider than the trunk that blocks the way.
    const box = propScreenBox({ ...o, w: o.kind === 'tree' ? 2.6 : o.w }, proj);
    covers = x > box.x - 6 && x < box.x + box.w + 6 && feet > box.y && head < box.y + box.h;
  }
  ctx.save();
  if (covers && o.kind === 'building') {
    // Cut down to the ground it stands on and a low wall round it, so you and the street stay in view.
    const wall = o.parts.find((q) => q.s === 'box' && q.w > o.w * 0.8 && q.h > 2)?.c ?? '#c9b8a4';
    const [x, top, w, deep] = [px(proj, o.x - o.w / 2), py(proj, 0, o.z - o.d / 2), o.w * proj.s, o.d * proj.s * proj.kz];
    ctx.fillStyle = tone(wall, 0.35);
    ctx.fillRect(x, top, w, deep);
    const t = 0.28;
    const low = (cx: number, cz: number, bw: number, bd: number): PropPart => ({ s: 'box', x: cx, y: 0, z: cz, w: bw, h: 0.35, d: bd, c: wall });
    const parts = [low(0, -(o.d - t) / 2, o.w, t), low(-(o.w - t) / 2, 0, t, o.d), low((o.w - t) / 2, 0, t, o.d), low(0, (o.d - t) / 2, o.w, t)];
    for (const q of parts) paintParts(ctx, [q], o.x, 0, o.z, proj, look);
    ctx.restore();
    return;
  }
  if (covers) ctx.globalAlpha = 0.42;
  if (o.kind === 'building') {
    ctx.fillStyle = 'rgba(32, 24, 30, 0.2)';
    ctx.fillRect(px(proj, o.x - o.w / 2) + proj.s * 0.2, py(proj, 0, o.z - o.d / 2), (o.w + 0.5) * proj.s, (o.d + 0.6) * proj.s * proj.kz);
  } else groundShadow(ctx, o.x, o.z, Math.min(o.w, o.kind === 'tree' ? 1.6 : o.w), o.d, proj);
  paintParts(ctx, o.parts, o.x, 0, o.z, proj, look);
  if (o.label && o.kind === 'building') {
    const sign = o.parts.find((p) => p.y === 2.78);
    if (sign && sign.z > 0) {
      ctx.fillStyle = '#fff3d6';
      ctx.font = `700 ${Math.max(8, 0.36 * proj.s * Math.max(0.75, proj.ky)).toFixed(1)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(o.label, px(proj, o.x), py(proj, sign.y + sign.h / 2, o.z + sign.z + sign.d / 2), (sign.w - 0.2) * proj.s);
    }
  }
  ctx.restore();
}
