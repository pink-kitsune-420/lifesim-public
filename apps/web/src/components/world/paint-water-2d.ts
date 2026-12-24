import { outlineOf } from '../../lib/world/ground-outline';
import { offShore } from '../../lib/world/in-water';
import { groundPartOf, type OpenWorld, type OutdoorChunk, type OutdoorObject } from '../../lib/world/open-world';
import { bedColour, SWAYS, waterTint } from '../../lib/world/sea-floor';
import { turnChunk, unturnPoint, type QuarterTurn } from '../../lib/world/view-turn';
import { spinAbout, spun, spunBox, type Spin } from './paint-spin-2d';
import { hue, type WorldStyle } from '../../lib/world/world-style';
import { inHaze, px, py, unproject, type Projection2D } from './prop-paint-2d';

// Looking into the water. From above, the bottom shows wherever the water is, inside its own shoreline. From the side
// the water is cut open in front of the diver, like the glass of an aquarium.

export interface WaterView {
  open: OpenWorld;
  proj: Projection2D;
  spin: Spin | null;
  turn: QuarterTurn;
  width: number;
  height: number;
  /** Where the diver is, as the view has it, and how high the surface is there. */
  me: { x: number; y: number; z: number };
  surface: number;
  daylight: number;
  seconds: number;
  style?: WorldStyle;
}

/** From this flat on, the water is cut open. */
const SIDE_ON = 0.45;
/** Metres in front of the diver where it is cut. */
const GLASS = 0.7;
/** How much nearer than that anything on the bottom still shows. */
const FRONT = 1.8;
const STEP = 1;

export const isCutOpen = (proj: Projection2D) => proj.kz < SIDE_ON;
/** How far down the picture the surface is, where the water is cut open. */
export const waterlineOf = (v: WaterView) => py(v.proj, v.surface, spun(v.spin, v.me.x, v.me.z).z + GLASS);

const world = (v: WaterView, x: number, z: number) => {
  const flat = v.spin ? spun(spinAbout(-v.spin.a, v.spin.x, v.spin.z), x, z) : { x, z };
  return unturnPoint(flat.x, flat.z, v.turn);
};

/** Limit drawing to where the water is seen into. */
export function clipToWater(ctx: CanvasRenderingContext2D, v: WaterView, chunks: readonly OutdoorChunk[]): void {
  ctx.beginPath();
  if (isCutOpen(v.proj)) {
    const y = waterlineOf(v);
    ctx.rect(0, y, v.width, Math.max(0, v.height - y));
  } else
    for (const c of chunks)
      for (const p of c.ground) {
        if (groundPartOf(p) !== 'water') continue;
        outlineOf(p).forEach(([x, z], i) => {
          const at = spun(v.spin, x, z);
          const [sx, sy] = [px(v.proj, at.x), py(v.proj, v.surface, at.z)];
          if (i) ctx.lineTo(sx, sy);
          else ctx.moveTo(sx, sy);
        });
        ctx.closePath();
      }
  ctx.clip();
}

/** How much of a thing's own colour the water has taken, `deep` metres down and `off` metres behind the diver. */
const murk = (deep: number, off: number, cut: boolean) =>
  1 - Math.exp(-Math.max(0, deep) * (cut ? 0.03 : 0.1) - (cut ? Math.max(0, off) * 0.075 : 0));

let net: HTMLCanvasElement | null = null;
/** The moving net of light on the bottom. */
function lightNet(): HTMLCanvasElement | null {
  if (net || typeof document === 'undefined') return net;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const data = ctx.createImageData(128, 128);
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 128; x++) {
      const [u, w] = [(x / 128) * Math.PI * 2, (y / 128) * Math.PI * 2];
      const a = Math.sin(u * 2 + Math.sin(w * 3) * 1.3) + Math.sin(w * 2 + Math.sin(u * 3 + 1) * 1.4);
      data.data.set([235, 255, 250, Math.pow(1 - Math.min(1, Math.abs(a) * 0.8), 3) * 255], (y * 128 + x) * 4);
    }
  ctx.putImageData(data, 0, 0);
  return (net = canvas);
}

const rgb = (c: readonly number[], a = 1) => `rgba(${c.map(Math.round).join(', ')}, ${a})`;
const mixed = (a: readonly number[], b: readonly number[], k: number) => a.map((n, i) => n + (b[i]! - n) * k);

/** The water itself and the bottom of it. */
export function paintSeaBed(ctx: CanvasRenderingContext2D, v: WaterView, chunks: readonly OutdoorChunk[]): void {
  const { proj, width, height } = v;
  const cut = isCutOpen(proj);
  const me = spun(v.spin, v.me.x, v.me.z);
  const tint = waterTint(0.3 + v.daylight * 0.7);
  const dim = 0.35 + 0.65 * v.daylight;
  ctx.save();
  clipToWater(ctx, v, chunks);
  const top = cut ? waterlineOf(v) : 0;
  if (cut) {
    const g = ctx.createLinearGradient(0, top, 0, top + 16 * proj.s * proj.ky);
    g.addColorStop(0, rgb(mixed(tint, [168, 226, 238], 0.45 * v.daylight)));
    g.addColorStop(0.35, rgb(tint));
    g.addColorStop(1, rgb(mixed(tint, [4, 16, 34], 0.62)));
    ctx.fillStyle = g;
    ctx.fillRect(0, top, width, height - top);
  }
  const x0 = Math.floor(unproject(proj, 0, 0).x / STEP) * STEP;
  const nx = Math.ceil(width / proj.s / STEP) + 2;
  // The bottom lies lower than the surface it is under, so start as much further back.
  const deepest = 26;
  const zOf = (sy: number, y: number) => (sy - proj.oy + y * proj.s * proj.ky) / (proj.s * proj.kz);
  const from = Math.floor(Math.max(zOf(top, -deepest), me.z - (cut ? 46 : 80)) / STEP) * STEP;
  const until = cut ? me.z + FRONT : zOf(height, 0) + STEP;
  const row = (z: number) =>
    Array.from({ length: nx + 1 }, (_, i) => {
      const x = x0 + i * STEP;
      const p = world(v, x, z);
      const deep = v.open.depthAt(p.x, p.z);
      return { x: px(proj, x), y: py(proj, v.surface - deep, z), deep, p };
    });
  let back = row(from);
  for (let z = from; z < until; z += STEP) {
    const front = row(z + STEP);
    for (let i = 0; i < nx; i++) {
      const [a, b, c, d] = [back[i]!, back[i + 1]!, front[i + 1]!, front[i]!];
      const low = Math.max(a.y, b.y, c.y, d.y);
      if (low < top - 1 || Math.min(a.y, b.y) > height || (!a.deep && !b.deep && !c.deep && !d.deep)) continue;
      const deep = (a.deep + c.deep) / 2;
      const chunk = v.open.chunkAt(a.p.x, a.p.z);
      const fresh = offShore(chunk.water, a.p.x, a.p.z).of !== 'sea';
      // Lit from the upper left, so the ripples and slopes of the bottom show.
      const slope = (a.deep - c.deep) * 0.5;
      const sand = hue(v.style, bedColour(fresh, deep, Math.sin(a.p.x * 0.23 + a.p.z * 0.31) * 0.7 + slope * 2.4));
      const own = [1, 3, 5].map((k) => parseInt(sand.slice(k, k + 2), 16) * dim);
      const k = murk(deep, me.z - z, cut);
      ctx.fillStyle = rgb(mixed(own, tint, Math.min(0.94, k)));
      ctx.beginPath();
      ctx.moveTo(a.x, a.y - 0.5);
      ctx.lineTo(b.x + 0.7, b.y - 0.5);
      ctx.lineTo(c.x + 0.7, c.y + 0.8);
      ctx.lineTo(d.x, d.y + 0.8);
      ctx.fill();
    }
    back = front;
  }
  if (cut) {
    // The bottom, cut through as well.
    const edge = [...back, { x: width + 4, y: back[back.length - 1]!.y }];
    const g = ctx.createLinearGradient(0, Math.min(...edge.map((e) => e.y)), 0, height);
    g.addColorStop(0, rgb(mixed([112, 98, 74].map((n) => n * dim), tint, 0.35))); // prettier-ignore
    g.addColorStop(1, rgb(mixed([52, 46, 42].map((n) => n * dim), tint, 0.3))); // prettier-ignore
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-4, height + 4);
    for (const e of edge) ctx.lineTo(e.x, e.y);
    ctx.lineTo(width + 4, height + 4);
    ctx.fill();
  }
  const tile = lightNet();
  const pattern = tile && v.daylight > 0.25 ? ctx.createPattern(tile, 'repeat') : null;
  if (pattern) {
    const k = (proj.s * 6) / 128;
    const drift = v.seconds * 0.12;
    const at = v.me.y - v.surface;
    pattern.setTransform(new DOMMatrix([k, 0, 0, k * Math.max(0.3, proj.kz), px(proj, drift), py(proj, at, drift * 0.6)]));
    ctx.globalAlpha = (cut ? 0.16 : 0.3) * v.daylight * Math.exp(at * 0.05);
    ctx.fillStyle = pattern;
    const lower = cut ? py(proj, v.surface - v.open.depthAt(...pointOf(v)), me.z - 14) : 0;
    ctx.fillRect(0, Math.max(top, lower), width, height);
    ctx.globalAlpha = 1;
  }
  if (cut && v.daylight > 0.3) {
    // Shafts of light from the surface.
    for (let i = 0; i < 6; i++) {
      const gap = 5.3;
      const base = Math.floor(me.x / gap) + i - 3;
      const wide = (0.5 + (((base * 7) % 5) + 5) % 5 * 0.22) * proj.s; // prettier-ignore
      const x = px(proj, base * gap + Math.sin(v.seconds * 0.25 + base) * 0.6);
      const long = (7 + ((((base * 3) % 4) + 4) % 4)) * proj.s;
      const g = ctx.createLinearGradient(0, top, 0, top + long);
      g.addColorStop(0, `rgba(214, 246, 250, ${0.2 * v.daylight})`);
      g.addColorStop(1, 'rgba(214, 246, 250, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x + wide, top);
      ctx.lineTo(x + wide * 2.1 - long * 0.28, top + long);
      ctx.lineTo(x - long * 0.28, top + long);
      ctx.fill();
    }
  }
  ctx.restore();
}
const pointOf = (v: WaterView): [number, number] => {
  const p = unturnPoint(v.me.x, v.me.z, v.turn);
  return [p.x, p.z];
};

const beds = new WeakMap<OutdoorChunk, OutdoorChunk>();
/** What stands on the bottom and shows in the picture, in the colours it has down there, far to near. */
export function seaThings(v: WaterView, chunks: readonly OutdoorChunk[]): { o: OutdoorObject; sway: number }[] {
  const cut = isCutOpen(v.proj);
  const me = spun(v.spin, v.me.x, v.me.z);
  const tint = waterTint(0.3 + v.daylight * 0.7).map((n) => Math.round(n / 6) * 6);
  const top = cut ? waterlineOf(v) : 0;
  const out: { o: OutdoorObject; sway: number }[] = [];
  for (const c of chunks) {
    let bed = beds.get(c);
    if (!bed) beds.set(c, (bed = { ...c, ground: [], objects: v.open.under(c).objects }));
    for (const o of turnChunk(bed, v.turn).objects) {
      const at = spunBox(v.spin, o);
      const x = px(v.proj, at.x);
      const wide = (at.w / 2 + 1) * v.proj.s;
      if (x < -wide || x > v.width + wide) continue;
      const foot = py(v.proj, v.surface + o.y, at.z + at.d / 2);
      if (foot < top || foot - (o.h + 0.5) * v.proj.s * v.proj.ky > v.height || (cut && at.z > me.z + FRONT - 0.4)) continue;
      const k = murk(-o.y - o.h / 2, me.z - at.z, cut) * (cut ? 1 : 0.85);
      if (cut && k > 0.93) continue;
      const seen = { ...o, y: v.surface + o.y, parts: inHaze(o.parts, tint, k) };
      out.push({ o: seen, sway: SWAYS.has(o.kind) ? Math.sin(v.seconds * 0.9 + o.x * 0.4 + o.z * 0.3) * 0.06 : 0 });
    }
  }
  return out;
}

/** The surface where the water is cut open: a bright, moving line, with the light just under it. */
export function paintWaterline(ctx: CanvasRenderingContext2D, v: WaterView): void {
  const y = waterlineOf(v);
  if (y < -20) return;
  const { s } = v.proj;
  const wave = (x: number) => Math.sin(x / (s * 0.55) + v.seconds * 1.6) * s * 0.028 + Math.sin(x / (s * 1.4) - v.seconds) * s * 0.03;
  ctx.save();
  const line = () => {
    ctx.beginPath();
    for (let x = -8; x <= v.width + 8; x += 8) (x < 0 ? ctx.moveTo : ctx.lineTo).call(ctx, x, y + wave(x));
  };
  line();
  ctx.lineTo(v.width + 8, y + s * 0.5);
  ctx.lineTo(-8, y + s * 0.5);
  const g = ctx.createLinearGradient(0, y, 0, y + s * 0.5);
  g.addColorStop(0, `rgba(226, 248, 252, ${0.25 + 0.3 * v.daylight})`);
  g.addColorStop(1, 'rgba(226, 248, 252, 0)');
  ctx.fillStyle = g;
  ctx.fill();
  line();
  ctx.strokeStyle = `rgba(240, 252, 255, ${0.5 + 0.4 * v.daylight})`;
  ctx.lineWidth = Math.max(1.5, s * 0.035);
  ctx.stroke();
  ctx.restore();
}
