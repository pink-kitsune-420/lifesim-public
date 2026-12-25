import type { Broken } from '@lifesim/bundled';
import { limb } from './plants';
import { box, hashText, mix, seededRandom, shade, type PropPart } from './prop-parts';
import { tipped } from './tipping';

// What a tree leaves of a roof, a car or a lamp post, until somebody has put it right.

const DARK = '#1d1c20';
const SPLINTER = '#c9a878';

/** Bits lying about under where it hit. */
function litter(rnd: () => number, x: number, z: number, wide: number, n: number, colours: readonly string[]): PropPart[] {
  return Array.from({ length: n }, () => {
    const size = 0.08 + rnd() * 0.16;
    return box(
      x + (rnd() - 0.5) * wide,
      0,
      z + (rnd() - 0.5) * wide,
      size,
      0.03 + rnd() * 0.05,
      size * 0.7,
      colours[Math.floor(rnd() * colours.length)]!,
    );
  });
}

/** `parts` and what they belong to in metres from its middle; `old` once somebody has had time to cover the hole. */
export function brokenParts(
  kind: string,
  parts: readonly PropPart[],
  b: Broken,
  at: { x: number; z: number; w?: number; d?: number },
  old: boolean,
  medieval: boolean,
): PropPart[] {
  const rnd = seededRandom(hashText(b.id));
  const way = b.way ?? 0;
  const [ux, uz] = [Math.sin(way), Math.cos(way)];
  if (kind === 'car') {
    // Everything over the belt line is pressed down onto it.
    const belt = 0.8;
    const top = parts.reduce((m, p) => Math.max(m, p.y + p.h), belt);
    const k = 0.34;
    const down = (y: number) => (y <= belt ? y : belt + (y - belt) * k);
    const crushed = parts.map((p) => {
      const y = down(p.y);
      const c = p.y >= belt && p.c.startsWith('#33') ? shade(p.c, -0.2) : p.c;
      return { ...p, y, h: Math.max(0.02, down(p.y + p.h) - y), c, glow: undefined };
    });
    return [...crushed, box(0.1, down(top) - 0.01, 0, 0.5, 0.05, 1.4, '#5b6068'), ...litter(rnd, 0, 0, 3.2, 14, ['#b9d3dd', '#d7e8ee', '#8aa3ad'])];
  }
  if (kind !== 'building') {
    const tall = parts.reduce((m, p) => Math.max(m, p.y + p.h), 0);
    const dead = parts.map((p) => ({ ...p, glow: undefined }));
    if (tall < 1.6) {
      // Flattened where it stood.
      const flat = dead.map((p) => ({
        ...p,
        y: p.y * 0.22,
        h: Math.max(0.03, p.h * 0.24),
        x: p.x + (rnd() - 0.5) * 0.12,
        z: p.z + (rnd() - 0.5) * 0.12,
      }));
      return [...flat, ...litter(rnd, 0, 0, 1.4, 5, [SPLINTER, shade(SPLINTER, -0.2)])];
    }
    return tipped(dead, way, Math.PI / 2 - 0.04, 0.16);
  }
  const hit = b.hit ?? { x: at.x - ux, z: at.z - uz, y: 2.4 };
  const [hx, hz] = [hit.x - at.x, hit.z - at.z];
  const roof = parts.reduce((best, p) => (p.y > best.y && p.w > 1.5 && p.d > 1.5 ? p : best), parts[0]!).c;
  // It came from that side, so that is where the bits lie.
  const bits = litter(rnd, hx - ux * 1.1, hz - uz * 1.1, 2, old ? 5 : 16, [roof, shade(roof, -0.15), SPLINTER, '#8a7f74']);
  // The hole is a little way in from the edge, wherever the trunk came to rest on it.
  const [halfW, halfD] = [(at.w ?? 4) / 2, (at.d ?? 4) / 2];
  const [x, z] = [within(hx, halfW - 1.1), within(hz, halfD - 1.1)];
  const top = roofAt(parts, x, z);
  if (hit.y < top.y - 2.2) return [...parts, ...wallHit(rnd, hx, hz, halfW, halfD, Math.max(1.4, hit.y), old), ...bits];
  const out = [...parts];
  const g = top.of?.s === 'gable' ? top.of : null;
  /** What is on the far side of the ridge is out of sight from this one. */
  const set = (p: PropPart): PropPart => ({
    ...p,
    laid: g ? (g.across ? [g.x - p.x, g.y + g.h - p.y - p.h, 0] : [0, g.y + g.h - p.y - p.h, g.z - p.z]) : [0, 0, 0],
  });
  // Until it is covered: a torn hole, following the slope, with what held the roof up sticking out of it.
  for (let i = 0; i < (old ? 0 : 26); i++) {
    const [px, pz] = [x + (rnd() + rnd() - 1) * 0.95, z + (rnd() + rnd() - 1) * 0.95];
    const s = 0.26 + rnd() * 0.2;
    out.push(set(box(px, roofAt(parts, px, pz).y - 0.3, pz, s, 0.36, s, i % 3 ? DARK : '#2a2622')));
  }
  if (old) {
    // Somebody has been up with a sheet and some battens. On a pitched roof it goes over the ridge and down both sides.
    const sheet = medieval ? '#a98f63' : '#3f78b8';
    if (g) {
      const down = 1 - (top.y - g.y) / g.h;
      const k = Math.min(1, down + 1.2 / ((g.across ? g.w : g.d) / 2));
      const over = { ...g, y: g.y + g.h * (1 - k) + 0.1, h: g.h * k, c: sheet, laid: [0, 0, 0] as [number, number, number] };
      out.push(g.across ? { ...over, z, d: 2.4, w: g.w * k } : { ...over, x, w: 2.4, d: g.d * k });
      for (const o of [-1.05, 1.05])
        out.push({ ...over, y: over.y + 0.05, c: SPLINTER, ...(g.across ? { z: z + o, d: 0.1, w: g.w * k } : { x: x + o, w: 0.1, d: g.d * k }) });
    } else
      out.push(
        set(box(x, top.y + 0.08, z, 2.4, 0.06, 2.4, sheet)),
        set(box(x, top.y + 0.14, z - 0.8, 2.5, 0.05, 0.09, SPLINTER)),
        set(box(x, top.y + 0.14, z + 0.8, 2.5, 0.05, 0.09, SPLINTER)),
      );
  } else
    for (let i = 0; i < 7; i++) {
      const a = rnd() * Math.PI * 2;
      const long = 0.3 + rnd() * 0.5;
      const [px, pz] = [x + Math.cos(a) * 0.6, z + Math.sin(a) * 0.6];
      out.push(
        set(
          limb(
            px,
            roofAt(parts, px, pz).y - 0.1,
            pz,
            Math.cos(a) * long * 0.5,
            long,
            Math.sin(a) * long * 0.5,
            0.09,
            mix(SPLINTER, '#6b4d33', rnd() * 0.6),
            0.6,
          ),
        ),
      );
    }
  return [...out, ...bits];
}

const within = (v: number, most: number): number => Math.max(-Math.max(0, most), Math.min(Math.max(0, most), v));

/** How high a house is at a point, counted from its middle, and which of its big parts that is. */
export function roofAt(parts: readonly PropPart[], x: number, z: number): { y: number; of: PropPart | null } {
  let best: { y: number; of: PropPart | null } = { y: 0, of: null };
  for (const p of parts) {
    if (p.w < 1.5 || p.d < 1.5 || p.glow) continue;
    const [ox, oz] = [Math.abs(x - p.x) / (p.w / 2), Math.abs(z - p.z) / (p.d / 2)];
    let y = -1;
    if (p.s === 'box' && ox <= 1 && oz <= 1) y = p.y + p.h;
    else if (p.s === 'gable' && ox <= 1 && oz <= 1) y = p.y + p.h * (1 - (p.across ? ox : oz));
    else if (p.s === 'cyl') {
      const [r, end] = [Math.hypot(ox, oz), p.taper ?? 1];
      if (r <= 1) y = p.y + p.h * (r <= end ? 1 : (1 - r) / (1 - end));
    }
    if (y > best.y) best = { y, of: p };
  }
  return best;
}

/** Too tall a house for the tree to reach over: it has gone into the wall. */
function wallHit(rnd: () => number, hx: number, hz: number, halfW: number, halfD: number, y: number, old: boolean): PropPart[] {
  const side = Math.abs(hx) / halfW > Math.abs(hz) / halfD;
  const face = side ? Math.sign(hx) * halfW : Math.sign(hz) * halfD;
  const along = side ? within(hz, halfD - 0.9) : within(hx, halfW - 0.9);
  /** Flat against the wall, `o` along it and that far out. */
  const flat = (o: number, up: number, w: number, h: number, out: number, c: string) =>
    side ? box(face, up, along + o, out * 2, h, w, c) : box(along + o, up, face, w, h, out * 2, c);
  const hole = Array.from({ length: 12 }, (_, i) =>
    flat(
      (rnd() + rnd() - 1) * 0.6,
      y - 0.3 + (rnd() + rnd() - 1) * 0.6,
      0.2 + rnd() * 0.3,
      0.2 + rnd() * 0.3,
      0.1 + i * 0.002,
      i % 3 ? DARK : '#2a2622',
    ),
  );
  return old
    ? [...hole, ...[-0.75, -0.35, 0.05, 0.45].map((o, i) => flat((i % 2) * 0.08, y + o, 1.8, 0.3, 0.16, shade(SPLINTER, i % 2 ? -0.1 : 0)))]
    : hole;
}
