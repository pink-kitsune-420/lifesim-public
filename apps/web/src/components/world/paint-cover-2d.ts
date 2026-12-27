import { coverIn, type Tuft } from '../../lib/world/ground-cover';
import type { OpenWorld } from '../../lib/world/open-world';
import { gustAt, speck } from '../../lib/world/plants';
import { turnPoint, unturnPoint, type QuarterTurn } from '../../lib/world/view-turn';
import { hue } from '../../lib/world/world-style';
import { inHaze, px, py, sideTone, unproject, type PaintLook, type Projection2D } from './prop-paint-2d';
import { spun, type Spin } from './paint-spin-2d';

export interface CoverView {
  proj: Projection2D;
  width: number;
  height: number;
  turn?: QuarterTurn;
  spin?: Spin | null;
  /** How far off the land goes on, in metres. */
  from: number;
  /** How much of the air is between, by depth. */
  haze?: (z: number) => { air: readonly number[]; k: number };
  /** Ground-cover density setting. */
  density?: 'off' | 'reduced' | 'full';
}

const SPECKS = ['#fbf9f0', '#f3cd36', '#d9a3c4', '#fbf9f0'];

/** The grass between everything, and the leaves lying in it. It is painted on the ground, before what stands there. */
export function paintCover(ctx: CanvasRenderingContext2D, open: OpenWorld, view: CoverView, look: PaintLook): void {
  const { proj, width, height, turn = 0, spin = null, from, haze, density = 'full' } = view;
  const { s, ky, kz } = proj;
  // Too small to be more than noise, or explicitly disabled.
  if (density === 'off' || s < 17) return;
  const back = spin ? { ...spin, sin: -spin.sin } : null;
  const top = Math.max(from, unproject(proj, 0, -20).z);
  // Hills reach up into the picture from further down.
  const corners = [[-10, top], [width + 10, top], [-10, 0], [width + 10, 0]].map(([x, z], i) => {
    const p = { x: unproject(proj, x!, 0).x, z: i < 2 ? z! : unproject(proj, 0, height + 6 * s * ky).z };
    const flat = spun(back, p.x, p.z);
    return unturnPoint(flat.x, flat.z, turn);
  }); // prettier-ignore
  const [xs, zs] = [corners.map((p) => p.x), corners.map((p) => p.z)];
  /** Blades of one colour are one path. */
  const strokes = new Map<string, number[]>();
  const into = (c: string) => {
    let list = strokes.get(c);
    if (!list) strokes.set(c, (list = []));
    return list;
  };
  const every = density === 'reduced' ? (s < 42 ? 3 : 2) : s < 34 ? 2 : 1;
  const tones = new Map<string, readonly [string, string]>();
  const colours = (t: Tuft, z: number) => {
    const tint = haze?.(z);
    const step = tint ? Math.round(tint.k * 10) / 10 : 0;
    const key = `${t.c}${step}`;
    let pair = tones.get(key);
    if (!pair) {
      const c = hue(look.style, step && tint ? inHaze({ c: t.c }, tint.air, step).c : t.c);
      tones.set(key, (pair = t.kind === 'litter' ? [c, sideTone(look, c, 0.14)] : [sideTone(look, c, -0.12), sideTone(look, c, 0.1)]));
    }
    return pair;
  };
  coverIn(open, Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), (t) => {
    if (every > 1 && t.seed % every) return;
    const q = turnPoint(t.x, t.z, turn);
    const at = spun(spin, q.x, q.z);
    if (at.z < from) return;
    const [x, y] = [px(proj, at.x), py(proj, t.y, at.z)];
    if (x < -12 || x > width + 12 || y < -4 || y > height + 30) return;
    const [dark, light] = colours(t, at.z);
    if (t.kind === 'litter') {
      for (let i = 0; i < 4; i++) {
        const [a, r, turned] = [i * 2.4 + speck(t.seed, 10), Math.sqrt((i + 0.4) / 4) * 0.42 * s, speck(t.seed, 11 + i) * 6.3];
        const l = 0.085 * s;
        const [cx, cy] = [x + Math.cos(a) * r, y + Math.sin(a) * r * kz];
        const [dx, dy] = [Math.cos(turned) * l, Math.sin(turned) * l * (0.35 + kz * 0.65)];
        into(i % 2 ? dark : light).push(1, cx - dx, cy - dy, cx - dy * 0.5, cy + dx * 0.4, cx + dx, cy + dy, cx + dy * 0.5, cy - dx * 0.4);
      }
      return;
    }
    const push = gustAt(look.wind, t.x, t.z) * 0.22 * t.h * s;
    // From above, blades are seen splayed out rather than standing.
    const tall = t.h * s * Math.max(0.6, ky);
    const splay = 1 + (1 - ky) * 1.4;
    const wide = Math.max(0.9, 0.02 * s);
    for (let i = 0; i < 4; i++) {
      const [s1, s2] = [speck(t.seed, 20 + i), speck(t.seed, 30 + i)];
      const foot = x + (i - 1.5) * 0.055 * s + (s1 - 0.5) * 0.05 * s;
      const base = y + (s2 - 0.5) * 0.1 * s * kz;
      const lean = ((i - 1.5) * 0.045 + (s2 - 0.5) * 0.08) * s * splay;
      into(i % 2 ? light : dark).push(0, foot - wide, base, foot + lean + push, base - tall * (0.65 + s1 * 0.35), foot + wide, base);
    }
    if (t.kind === 'speckle') {
      const r = Math.max(1, 0.035 * s);
      const c = hue(look.style, SPECKS[t.seed % SPECKS.length]!);
      for (let i = 0; i < 3; i++)
        into(c).push(2, x + (speck(t.seed, 40 + i) - 0.5) * 0.4 * s + push, y - tall * (0.7 + speck(t.seed, 50 + i) * 0.4), r);
    }
  });
  for (const [c, v] of strokes) {
    ctx.fillStyle = c;
    ctx.beginPath();
    for (let i = 0; i < v.length;) {
      const kind = v[i]!;
      if (kind === 0) {
        ctx.moveTo(v[i + 1]!, v[i + 2]!);
        ctx.lineTo(v[i + 3]!, v[i + 4]!);
        ctx.lineTo(v[i + 5]!, v[i + 6]!);
        i += 7;
      } else if (kind === 1) {
        ctx.moveTo(v[i + 1]!, v[i + 2]!);
        for (let k = 3; k < 9; k += 2) ctx.lineTo(v[i + k]!, v[i + k + 1]!);
        i += 9;
      } else {
        ctx.moveTo(v[i + 1]! + v[i + 3]!, v[i + 2]!);
        ctx.arc(v[i + 1]!, v[i + 2]!, v[i + 3]!, 0, 6.3);
        i += 4;
      }
    }
    ctx.fill();
  }
}
