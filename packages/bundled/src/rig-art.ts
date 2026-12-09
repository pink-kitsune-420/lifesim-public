// Semi-realistic rig sculpting (T-ART): pure geometry for the live SVG actor (limbs, hands, feet, head, layered eyes
// and all nine hair styles). Kept framework-free so it is unit-tested here and rendered by PoseRigCanvas.svelte inside
// the fixed 420×220 logical stage.
import type { ArtStyleRender } from '@lifesim/images';

/** Tapered anatomical limb polygon path from joint A (radius r1) to joint B (radius r2). */
export function limbPath(a: { x: number; y: number }, b: { x: number; y: number }, r1: number, r2: number): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) {
    return `M ${a.x - r1} ${a.y} A ${r1} ${r1} 0 1 0 ${a.x + r1} ${a.y} A ${r1} ${r1} 0 1 0 ${a.x - r1} ${a.y} Z`;
  }
  const nx = -dy / len;
  const ny = dx / len;
  const a1x = (a.x + nx * r1).toFixed(2);
  const a1y = (a.y + ny * r1).toFixed(2);
  const b1x = (b.x + nx * r2).toFixed(2);
  const b1y = (b.y + ny * r2).toFixed(2);
  const b2x = (b.x - nx * r2).toFixed(2);
  const b2y = (b.y - ny * r2).toFixed(2);
  const a2x = (a.x - nx * r1).toFixed(2);
  const a2y = (a.y - ny * r1).toFixed(2);
  return `M ${a1x} ${a1y} L ${b1x} ${b1y} A ${r2} ${r2} 0 0 0 ${b2x} ${b2y} L ${a2x} ${a2y} A ${r1} ${r1} 0 0 0 ${a1x} ${a1y} Z`;
}

// ---- Semi-realistic sculpting helpers (art-style aware; all in the 420×220 logical space) ----
export type Pt = { x: number; y: number };
/** One drawable SVG path; rendered by the `shapes` snippet. */
export type Shape = {
  d: string;
  fill?: string;
  stroke?: string;
  sw?: number;
  op?: number;
  cap?: 'round' | 'butt' | 'square';
  join?: 'round' | 'miter' | 'bevel';
  tf?: string;
};
export const f1 = (n: number) => n.toFixed(1);
export const P = (p: Pt) => `${f1(p.x)} ${f1(p.y)}`;

/** Lighten (>1) or darken (<1) a #rrggbb colour; anything else is returned unchanged. */
export function tone(hex: string, factor: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) =>
    Math.max(0, Math.min(255, Math.round(factor < 1 ? v * factor : v + (255 - v) * (factor - 1)))),
  );
  return `#${ch.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** Point on a limb's outline: `t` along the bone, `side` ±1, radius scaled by (1 + swell). */
export function limbAt(a: Pt, b: Pt, r1: number, r2: number, t: number, side: number, swell = 0): Pt {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const r = (r1 + (r2 - r1) * t) * (1 + swell);
  return { x: a.x + dx * t + nx * r * side, y: a.y + dy * t + ny * r * side };
}

/** Anatomically contoured limb: cubic-Bézier sides with an asymmetric muscle belly and rounded joint caps. */
export function contourLimb(a: Pt, b: Pt, r1: number, r2: number, belly = 0.14): string {
  if (Math.hypot(b.x - a.x, b.y - a.y) < 1) return limbPath(a, b, r1, r2);
  const p0 = limbAt(a, b, r1, r2, 0, 1);
  const c1 = limbAt(a, b, r1, r2, 0.3, 1, belly * 1.7);
  const c2 = limbAt(a, b, r1, r2, 0.72, 1, belly * 0.35);
  const p1 = limbAt(a, b, r1, r2, 1, 1);
  const q0 = limbAt(a, b, r1, r2, 1, -1);
  const d1 = limbAt(a, b, r1, r2, 0.66, -1, belly * 0.9);
  const d2 = limbAt(a, b, r1, r2, 0.26, -1, belly * 1.2);
  const q1 = limbAt(a, b, r1, r2, 0, -1);
  return `M ${P(p0)} C ${P(c1)} ${P(c2)} ${P(p1)} A ${f1(r2)} ${f1(r2)} 0 0 0 ${P(q0)} C ${P(d1)} ${P(d2)} ${P(q1)} A ${f1(r1)} ${f1(r1)} 0 0 0 ${P(p0)} Z`;
}

/** Side of a limb facing away from the key light (upper-left), so form shadow and rim light land consistently. */
export function shadowSide(a: Pt, b: Pt): number {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const nx = -(b.y - a.y) / len;
  const ny = (b.x - a.x) / len;
  return nx * 0.8 + ny * 0.6 >= 0 ? 1 : -1;
}

/** Form shadow + rim light strips running inside a limb's shadow side. */
export function limbLight(a: Pt, b: Pt, r1: number, r2: number, R: ArtStyleRender, shadeCol: string): Shape[] {
  if (Math.hypot(b.x - a.x, b.y - a.y) < 2) return [];
  const s = shadowSide(a, b);
  const rAvg = (r1 + r2) / 2;
  const out: Shape[] = [];
  if (R.shading > 0) {
    const inset = R.cel ? 0.5 : 0.56;
    const m0 = limbAt(a, b, r1 * inset, r2 * inset, 0.1, s);
    const m1 = limbAt(a, b, r1 * inset, r2 * inset, 0.5, s, 0.1);
    const m2 = limbAt(a, b, r1 * inset, r2 * inset, 0.9, s);
    out.push({
      d: `M ${P(m0)} Q ${P(m1)} ${P(m2)}`,
      stroke: shadeCol,
      sw: rAvg * (R.cel ? 0.78 : 0.62),
      op: R.shading * (R.cel ? 0.5 : 0.34),
      cap: 'round',
    });
  }
  if (R.rimLight > 0) {
    const e0 = limbAt(a, b, r1 * 0.86, r2 * 0.86, 0.16, s);
    const e1 = limbAt(a, b, r1 * 0.86, r2 * 0.86, 0.5, s, 0.12);
    const e2 = limbAt(a, b, r1 * 0.86, r2 * 0.86, 0.84, s);
    out.push({ d: `M ${P(e0)} Q ${P(e1)} ${P(e2)}`, stroke: R.rimColor, sw: 0.75, op: R.rimLight * 0.55, cap: 'round' });
  }
  return out;
}

/** Sculpted hand (palm, finger mass, thumb, knuckle crease) aligned with the forearm. */
export function handShape(wr: Pt, el: Pt, size: number, dir: number, fill: string, line: string): Shape[] {
  const ang = (Math.atan2(wr.y - el.y, wr.x - el.x) * 180) / Math.PI;
  const s = size;
  const tf = `translate(${f1(wr.x)} ${f1(wr.y)}) rotate(${f1(ang)}) scale(1 ${dir})`;
  return [
    {
      d: `M ${f1(-0.2 * s)} ${f1(-0.78 * s)} C ${f1(0.8 * s)} ${f1(-1.02 * s)} ${f1(1.85 * s)} ${f1(-0.95 * s)} ${f1(2.25 * s)} ${f1(-0.36 * s)} C ${f1(2.48 * s)} ${f1(0.08 * s)} ${f1(2.2 * s)} ${f1(0.62 * s)} ${f1(1.58 * s)} ${f1(0.68 * s)} L ${f1(1.05 * s)} ${f1(0.72 * s)} C ${f1(1.25 * s)} ${f1(1.2 * s)} ${f1(0.85 * s)} ${f1(1.55 * s)} ${f1(0.38 * s)} ${f1(1.16 * s)} C ${f1(0.14 * s)} ${f1(0.96 * s)} ${f1(-0.2 * s)} ${f1(0.82 * s)} ${f1(-0.2 * s)} ${f1(0.78 * s)} Z`,
      fill,
      stroke: line,
      sw: 0.6,
      tf,
    },
    {
      d: `M ${f1(1.45 * s)} ${f1(-0.62 * s)} Q ${f1(1.7 * s)} ${f1(-0.05 * s)} ${f1(1.5 * s)} ${f1(0.5 * s)}`,
      stroke: line,
      sw: 0.45,
      op: 0.55,
      cap: 'round',
      tf,
    },
  ];
}

/** Shoe / foot silhouette (toes point along `dir`). */
export function footShapes(an: Pt, style: string, dir: number, shoe: string, skin: string, barefoot: boolean, line: string): Shape[] {
  const tf = `translate(${f1(an.x)} ${f1(an.y)}) scale(${dir} 1)`;
  if (barefoot) {
    return [
      {
        d: 'M -3.6 -2.2 C -2 -3.4 2.5 -2.2 5.8 0.4 C 8.6 1.4 10.2 2.2 9.8 3.6 C 9.4 4.6 7.4 4.6 5.6 4.4 L -2.8 4.4 C -4.6 4.4 -5 2.6 -4.6 0.4 Z',
        fill: skin,
        stroke: line,
        sw: 0.55,
        tf,
      },
      { d: 'M 7.4 2.2 L 7.6 4 M 8.8 2.6 L 8.9 4', stroke: line, sw: 0.4, op: 0.5, tf },
    ];
  }
  if (style === 'boots') {
    return [
      {
        d: 'M -5 -7 L 3.6 -7 C 4.2 -3 6 -1.6 9.8 -0.4 C 12.2 0.4 12.6 2.6 12 4 L 11.4 5.4 L -5.2 5.4 C -6 3 -5.8 -2 -5 -7 Z',
        fill: shoe,
        stroke: line,
        sw: 0.8,
        tf,
      },
      { d: 'M -5.2 4.2 L 11.8 4.2', stroke: tone(shoe, 0.6), sw: 2, op: 0.9, tf },
      { d: 'M -4.4 -5.6 L 3 -5.6', stroke: tone(shoe, 1.25), sw: 0.6, op: 0.6, tf },
    ];
  }
  if (style === 'sandals') {
    return [
      { d: 'M -4.4 4.2 L 10.6 4.2 C 11.6 4.2 11.6 5.6 10.6 5.6 L -4.4 5.6 C -5.4 5.6 -5.4 4.2 -4.4 4.2 Z', fill: shoe, stroke: line, sw: 0.5, tf },
      {
        d: 'M -3.4 -1.8 C -1.6 -3 2.6 -1.8 5.6 0.6 C 8.4 1.6 9.8 2.4 9.6 3.6 L -3.2 4 C -4.6 3.6 -4.6 1 -3.4 -1.8 Z',
        fill: skin,
        stroke: line,
        sw: 0.5,
        tf,
      },
      { d: 'M 2 -0.8 L 4.6 3.8 M -2.8 0.6 L 1.4 1', stroke: shoe, sw: 1.4, cap: 'round', tf },
    ];
  }
  if (style === 'loafers' || style === 'flats') {
    return [
      {
        d: 'M -4.6 -1.6 C -2.6 -3 2.4 -2.4 6 -0.6 C 9.6 0.4 11.6 1.8 11.2 3.4 C 10.8 4.6 9.4 4.8 8 4.8 L -3.8 4.8 C -5.4 4.8 -5.8 1.2 -4.6 -1.6 Z',
        fill: shoe,
        stroke: line,
        sw: 0.7,
        tf,
      },
      { d: 'M 2.6 -1.4 C 4 -0.2 5.6 0.4 7 0.4', stroke: tone(shoe, 1.3), sw: 0.7, op: 0.7, cap: 'round', tf },
    ];
  }
  // sneakers (default)
  return [
    {
      d: 'M -4.8 -2.6 C -4.6 -5.2 0.4 -5.4 2.8 -3.4 C 5.8 -2.2 10.4 -1.4 11.6 1.4 C 12.2 3.4 11 5 9.2 5 L -3.8 5 C -5.6 5 -5.8 3 -5.4 0.6 Z',
      fill: shoe,
      stroke: line,
      sw: 0.75,
      tf,
    },
    { d: 'M -5.4 3.5 L 11.8 3.5', stroke: '#f4f1ea', sw: 1.5, op: 0.85, tf },
    { d: 'M 1.6 -3 L 3.4 -1.4 M 3.6 -2.4 L 5.2 -0.9', stroke: tone(shoe, 0.55), sw: 0.55, op: 0.8, cap: 'round', tf },
  ];
}

export function rgba(hex: string, a: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Contoured head: cranium arc, cheekbones, tapering jaw and a soft chin. */
export function headPath(cx: number, cy: number, hr: number, jaw = 1): string {
  const rx = hr * 0.93;
  const jw = 0.74 * jaw;
  return `M ${f1(cx - rx)} ${f1(cy - 0.06 * hr)} A ${f1(rx)} ${f1(hr * 1.06)} 0 0 1 ${f1(cx + rx)} ${f1(cy - 0.06 * hr)} C ${f1(cx + rx)} ${f1(cy + 0.36 * hr)} ${f1(cx + jw * rx)} ${f1(cy + 0.66 * hr)} ${f1(cx + 0.42 * rx)} ${f1(cy + 0.9 * hr)} Q ${f1(cx + 0.16 * rx)} ${f1(cy + 1.06 * hr)} ${f1(cx)} ${f1(cy + 1.06 * hr)} Q ${f1(cx - 0.16 * rx)} ${f1(cy + 1.06 * hr)} ${f1(cx - 0.42 * rx)} ${f1(cy + 0.9 * hr)} C ${f1(cx - jw * rx)} ${f1(cy + 0.66 * hr)} ${f1(cx - rx)} ${f1(cy + 0.36 * hr)} ${f1(cx - rx)} ${f1(cy - 0.06 * hr)} Z`;
}

/** Tapered hair lock from a root (width w) to a pointed tip, bent sideways by `bend`. */
export function lock(root: Pt, tip: Pt, w: number, bend: number): string {
  const mx = (root.x + tip.x) / 2 + bend;
  const my = (root.y + tip.y) / 2;
  return `M ${f1(root.x - w / 2)} ${f1(root.y)} Q ${f1(mx - w * 0.3)} ${f1(my)} ${P(tip)} Q ${f1(mx + w * 0.35)} ${f1(my)} ${f1(root.x + w / 2)} ${f1(root.y)} Z`;
}

/** Scalloped cloud outline around an ellipse (curls), lobes bulging outward. */
export function scallopRing(cx: number, cy: number, rx: number, ry: number, lobes: number, from = 0, to = Math.PI * 2): string {
  const pts: Pt[] = [];
  for (let i = 0; i <= lobes; i++) {
    const t = from + ((to - from) * i) / lobes;
    pts.push({ x: cx + Math.cos(t) * rx, y: cy + Math.sin(t) * ry });
  }
  let d = `M ${P(pts[0]!)}`;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const r = Math.hypot(b.x - a.x, b.y - a.y) * 0.56;
    d += ` A ${f1(r)} ${f1(r)} 0 0 1 ${P(b)}`;
  }
  return `${d} Z`;
}

export function ellipsePath(c: Pt, rx: number, ry: number, rotDeg: number): string {
  const t = (rotDeg * Math.PI) / 180;
  const ax = Math.cos(t) * rx;
  const ay = Math.sin(t) * rx;
  return `M ${f1(c.x - ax)} ${f1(c.y - ay)} A ${f1(rx)} ${f1(ry)} ${f1(rotDeg)} 1 0 ${f1(c.x + ax)} ${f1(c.y + ay)} A ${f1(rx)} ${f1(ry)} ${f1(rotDeg)} 1 0 ${f1(c.x - ax)} ${f1(c.y - ay)} Z`;
}

/** Back hair mass (behind head and shoulders) for all 9 styles. */
export function hairBackShapes(
  style: string,
  cx: number,
  cy: number,
  hr: number,
  neckY: number,
  faceDx: number,
  col: string,
  R: ArtStyleRender,
): Shape[] {
  const dark = tone(col, 0.72);
  const L = cx - hr;
  const Rt = cx + hr;
  if (style === 'long') {
    const body = `M ${f1(cx - hr * 1.04)} ${f1(cy - 3)} C ${f1(cx - hr * 1.32)} ${f1(neckY + 8)} ${f1(cx - hr * 1.2)} ${f1(neckY + 26)} ${f1(cx - hr * 0.92)} ${f1(neckY + 36)} L ${f1(cx - hr * 0.62)} ${f1(neckY + 30)} L ${f1(cx - hr * 0.32)} ${f1(neckY + 37)} L ${f1(cx)} ${f1(neckY + 31)} L ${f1(cx + hr * 0.32)} ${f1(neckY + 37)} L ${f1(cx + hr * 0.62)} ${f1(neckY + 30)} L ${f1(cx + hr * 0.92)} ${f1(neckY + 36)} C ${f1(cx + hr * 1.2)} ${f1(neckY + 26)} ${f1(cx + hr * 1.32)} ${f1(neckY + 8)} ${f1(cx + hr * 1.04)} ${f1(cy - 3)} Z`;
    return [
      { d: body, fill: col },
      {
        d: `M ${f1(cx - hr * 0.7)} ${f1(neckY)} Q ${f1(cx)} ${f1(neckY + 6)} ${f1(cx + hr * 0.7)} ${f1(neckY)} L ${f1(cx + hr * 0.6)} ${f1(neckY + 28)} L ${f1(cx - hr * 0.6)} ${f1(neckY + 28)} Z`,
        fill: dark,
        op: 0.55,
      },
    ];
  }
  if (style === 'wavy') {
    const yb = neckY + 24;
    return [
      {
        d: `M ${f1(cx - hr * 1.06)} ${f1(cy - 2)} C ${f1(cx - hr * 1.34)} ${f1(neckY + 4)} ${f1(cx - hr * 0.98)} ${f1(neckY + 12)} ${f1(cx - hr * 1.22)} ${f1(neckY + 20)} Q ${f1(cx - hr * 1.0)} ${f1(yb + 2)} ${f1(cx - hr * 0.66)} ${f1(yb)} Q ${f1(cx - hr * 0.33)} ${f1(yb - 4)} ${f1(cx)} ${f1(yb + 1)} Q ${f1(cx + hr * 0.33)} ${f1(yb - 4)} ${f1(cx + hr * 0.66)} ${f1(yb)} Q ${f1(cx + hr * 1.0)} ${f1(yb + 2)} ${f1(cx + hr * 1.22)} ${f1(neckY + 20)} C ${f1(cx + hr * 0.98)} ${f1(neckY + 12)} ${f1(cx + hr * 1.34)} ${f1(neckY + 4)} ${f1(cx + hr * 1.06)} ${f1(cy - 2)} Z`,
        fill: col,
      },
      {
        d: `M ${f1(cx - hr * 0.6)} ${f1(neckY + 2)} Q ${f1(cx)} ${f1(neckY + 7)} ${f1(cx + hr * 0.6)} ${f1(neckY + 2)} L ${f1(cx + hr * 0.5)} ${f1(yb - 3)} L ${f1(cx - hr * 0.5)} ${f1(yb - 3)} Z`,
        fill: dark,
        op: 0.5,
      },
    ];
  }
  if (style === 'bob') {
    const yb = neckY + 12;
    return [
      {
        d: `M ${f1(cx - hr * 1.06)} ${f1(cy - 2)} C ${f1(cx - hr * 1.2)} ${f1(neckY)} ${f1(cx - hr * 1.12)} ${f1(yb)} ${f1(cx - hr * 0.86)} ${f1(yb + 1)} Q ${f1(cx - hr * 0.7)} ${f1(yb - 2)} ${f1(cx - hr * 0.5)} ${f1(yb - 1)} L ${f1(cx + hr * 0.5)} ${f1(yb - 1)} Q ${f1(cx + hr * 0.7)} ${f1(yb - 2)} ${f1(cx + hr * 0.86)} ${f1(yb + 1)} C ${f1(cx + hr * 1.12)} ${f1(yb)} ${f1(cx + hr * 1.2)} ${f1(neckY)} ${f1(cx + hr * 1.06)} ${f1(cy - 2)} Z`,
        fill: col,
      },
    ];
  }
  if (style === 'curly') {
    return [
      { d: scallopRing(cx, cy - 1, hr * 1.36, hr * 1.3, 14), fill: col },
      { d: scallopRing(cx, cy + hr * 0.2, hr * 1.12, hr * 1.08, 10, Math.PI * 0.05, Math.PI * 0.95), fill: dark, op: 0.45 },
    ];
  }
  if (style === 'bun') {
    const bc = { x: cx - faceDx * 0.45, y: cy - hr * 1.2 };
    return [
      { d: ellipsePath(bc, 7.6, 6.8, 0), fill: col },
      {
        d: `M ${f1(bc.x - 5.6)} ${f1(bc.y - 1)} Q ${f1(bc.x)} ${f1(bc.y - 6.4)} ${f1(bc.x + 5.4)} ${f1(bc.y + 0.4)}`,
        stroke: dark,
        sw: 0.9,
        op: 0.7,
        cap: 'round',
      },
      {
        d: `M ${f1(bc.x - 4.6)} ${f1(bc.y + 2.6)} Q ${f1(bc.x + 0.4)} ${f1(bc.y - 1.2)} ${f1(bc.x + 5.6)} ${f1(bc.y + 3.6)}`,
        stroke: dark,
        sw: 0.8,
        op: 0.6,
        cap: 'round',
      },
      { d: ellipsePath({ x: bc.x - 2, y: bc.y - 2.6 }, 2.8, 1.5, -20), fill: tone(col, 1.35), op: 0.4 * R.hairSheen + 0.12 },
    ];
  }
  if (style === 'braids') {
    const out: Shape[] = [];
    for (const side of [-1, 1]) {
      const x0 = cx + side * hr * 0.98;
      for (let i = 0; i < 7; i++) {
        const k = 1 - i * 0.07;
        const c = { x: x0 + side * i * 0.35 + (i % 2 ? 0.9 : -0.9) * side, y: neckY - 4 + i * 4.3 };
        out.push({ d: ellipsePath(c, 2.9 * k, 2.1 * k, (i % 2 ? 28 : -28) * side), fill: col, stroke: dark, sw: 0.55 });
      }
      const end = x0 + side * 2.4;
      out.push({ d: ellipsePath({ x: end, y: neckY + 26.5 }, 2.1, 1.1, 0), fill: tone(col, 1.5), stroke: dark, sw: 0.4 });
      out.push({ d: lock({ x: end, y: neckY + 27.5 }, { x: end + side * 0.6, y: neckY + 32 }, 2.8, side * 0.4), fill: col });
    }
    return out;
  }
  void L;
  void Rt;
  return [];
}

/** Crown, layered tapered bangs, side locks, sheen and strand lines for all 9 styles. */
export function hairFrontShapes(
  style: string,
  cx: number,
  cy: number,
  hr: number,
  faceDx: number,
  col: string,
  hi: string,
  R: ArtStyleRender,
): Shape[] {
  const dark = tone(col, 0.7);
  const fx = cx + faceDx * 0.4;
  const hairline = cy - hr * 0.42;
  // Arc radius equals the half-chord so the crown's top clears the skull (cy - 1.12·hr) by a hair's thickness.
  const crown = (dip: number) =>
    `M ${f1(cx - hr * 1.0)} ${f1(cy - 0.5)} A ${f1(hr * 1.0)} ${f1(hr * 1.17)} 0 0 1 ${f1(cx + hr * 1.0)} ${f1(cy - 0.5)} C ${f1(cx + hr * 0.82)} ${f1(hairline + dip)} ${f1(cx - hr * 0.82)} ${f1(hairline + dip)} ${f1(cx - hr * 1.0)} ${f1(cy - 0.5)} Z`;
  const sheen: Shape[] = [];
  if (R.hairSheen > 0) {
    sheen.push({
      d: `M ${f1(cx - hr * 0.58)} ${f1(cy - hr * 0.7)} Q ${f1(cx - hr * 0.05)} ${f1(cy - hr * 0.98)} ${f1(cx + hr * 0.5)} ${f1(cy - hr * 0.74)}`,
      stroke: hi,
      sw: 1.7,
      op: 0.22 + R.hairSheen * 0.4,
      cap: 'round',
    });
    sheen.push({
      d: `M ${f1(cx - hr * 0.3)} ${f1(cy - hr * 0.82)} Q ${f1(cx + hr * 0.05)} ${f1(cy - hr * 0.92)} ${f1(cx + hr * 0.28)} ${f1(cy - hr * 0.84)}`,
      stroke: '#ffffff',
      sw: 0.7,
      op: R.hairSheen * 0.35,
      cap: 'round',
    });
  }
  const strands: Shape[] = [];
  for (let i = 0; i < R.hairStrands; i++) {
    const t = (i + 0.5) / Math.max(1, R.hairStrands) - 0.5;
    strands.push({
      d: `M ${f1(cx + t * hr * 0.5)} ${f1(cy - hr * 1.0)} Q ${f1(cx + t * hr * 1.5)} ${f1(cy - hr * 0.78)} ${f1(cx + t * hr * 1.9)} ${f1(hairline + 1)}`,
      stroke: dark,
      sw: 0.45,
      op: 0.4,
      cap: 'round',
    });
  }
  if (style === 'buzz') {
    return [
      { d: crown(-1.5), fill: col, op: 0.72 },
      {
        d: `M ${f1(cx - hr * 0.8)} ${f1(hairline + 1.2)} Q ${f1(cx)} ${f1(hairline - 1.6)} ${f1(cx + hr * 0.8)} ${f1(hairline + 1.2)}`,
        stroke: dark,
        sw: 0.6,
        op: 0.45,
      },
      {
        d: `M ${f1(cx - hr * 0.5)} ${f1(cy - hr * 0.86)} Q ${f1(cx)} ${f1(cy - hr * 0.98)} ${f1(cx + hr * 0.4)} ${f1(cy - hr * 0.88)}`,
        stroke: hi,
        sw: 1.2,
        op: 0.2 + R.hairSheen * 0.2,
        cap: 'round',
      },
    ];
  }
  if (style === 'curly') {
    return [
      { d: crown(2), fill: col },
      { d: scallopRing(cx, cy - hr * 0.58, hr * 0.9, hr * 0.36, 7, Math.PI * 0.02, Math.PI * 0.98), fill: col },
      { d: scallopRing(cx - hr * 0.1, cy - hr * 0.78, hr * 0.55, hr * 0.22, 5), fill: tone(col, 1.18), op: 0.35 + R.hairSheen * 0.25 },
      ...strands.slice(0, 2),
    ];
  }
  if (style === 'bun' || style === 'braids') {
    const part: Shape[] =
      style === 'braids'
        ? [{ d: `M ${f1(cx)} ${f1(cy - hr * 1.06)} L ${f1(cx + faceDx * 0.2)} ${f1(hairline - 0.5)}`, stroke: dark, sw: 0.8, op: 0.75 }]
        : [];
    return [
      { d: crown(-0.8), fill: col },
      ...part,
      ...strands,
      ...sheen,
      { d: lock({ x: cx - hr * 0.86, y: cy - hr * 0.3 }, { x: cx - hr * 0.92, y: cy + hr * 0.36 }, 2.2, -0.6), fill: col },
      { d: lock({ x: cx + hr * 0.86, y: cy - hr * 0.3 }, { x: cx + hr * 0.92, y: cy + hr * 0.36 }, 2.2, 0.6), fill: col },
    ];
  }
  if (style === 'side-part') {
    return [
      { d: crown(2.4), fill: col },
      {
        d: `M ${f1(cx - hr * 0.42)} ${f1(cy - hr * 0.98)} C ${f1(cx + hr * 0.4)} ${f1(cy - hr * 1.02)} ${f1(cx + hr * 1.04)} ${f1(cy - hr * 0.6)} ${f1(cx + hr * 0.98)} ${f1(cy - hr * 0.02)} C ${f1(cx + hr * 0.62)} ${f1(cy - hr * 0.5)} ${f1(cx + hr * 0.1)} ${f1(cy - hr * 0.42)} ${f1(cx - hr * 0.38)} ${f1(cy - hr * 0.3)} Z`,
        fill: col,
      },
      { d: lock({ x: cx + hr * 0.5, y: cy - hr * 0.52 }, { x: cx + hr * 0.84, y: cy + hr * 0.16 }, 4.2, 1.2), fill: col },
      { d: `M ${f1(cx - hr * 0.42)} ${f1(cy - hr * 0.98)} L ${f1(cx - hr * 0.5)} ${f1(hairline - 1)}`, stroke: dark, sw: 0.7, op: 0.7 },
      ...strands,
      ...sheen,
    ];
  }
  // short / long / wavy / bob: crown + layered tapered bangs + side locks
  const bangTip = cy - hr * (style === 'short' ? 0.3 : 0.16);
  const bangs: Shape[] = [
    { d: lock({ x: fx - hr * 0.5, y: hairline - 2 }, { x: fx - hr * 0.6, y: bangTip }, 5.2, -1.1), fill: col },
    { d: lock({ x: fx - hr * 0.12, y: hairline - 2.6 }, { x: fx - hr * 0.18, y: bangTip + 1.2 }, 5.6, -0.4), fill: col },
    { d: lock({ x: fx + hr * 0.26, y: hairline - 2.4 }, { x: fx + hr * 0.3, y: bangTip + 0.6 }, 5.4, 0.6), fill: col },
    { d: lock({ x: fx + hr * 0.6, y: hairline - 1.6 }, { x: fx + hr * 0.72, y: bangTip - 0.8 }, 4.8, 1.2), fill: col },
    { d: `M ${f1(fx - hr * 0.16)} ${f1(hairline - 1)} L ${f1(fx - hr * 0.17)} ${f1(bangTip - 0.5)}`, stroke: dark, sw: 0.5, op: 0.45, cap: 'round' },
    { d: `M ${f1(fx + hr * 0.42)} ${f1(hairline - 1)} L ${f1(fx + hr * 0.5)} ${f1(bangTip - 1)}`, stroke: dark, sw: 0.5, op: 0.45, cap: 'round' },
  ];
  const sideLen = style === 'long' ? 1.02 : style === 'wavy' ? 0.86 : style === 'bob' ? 0.78 : 0.34;
  const sideW = style === 'short' ? 1.8 : 3.2;
  const sides: Shape[] = [
    {
      d: lock(
        { x: cx - hr * 0.92, y: cy - hr * 0.3 },
        { x: cx - hr * (style === 'bob' ? 0.74 : 0.8), y: cy + hr * sideLen },
        sideW,
        style === 'wavy' ? -1.6 : 0.5,
      ),
      fill: col,
    },
    {
      d: lock(
        { x: cx + hr * 0.92, y: cy - hr * 0.3 },
        { x: cx + hr * (style === 'bob' ? 0.74 : 0.8), y: cy + hr * sideLen },
        sideW,
        style === 'wavy' ? 1.6 : -0.5,
      ),
      fill: col,
    },
  ];
  return [{ d: crown(1.2), fill: col }, ...strands, ...sides, ...bangs, ...sheen];
}

/** Layered almond eye: sclera, dual-tone iris, pupil, catchlights, lash arch, lower lash and lid crease. */
export function eyeGeometry(ex: number, ey: number, side: number, R: ArtStyleRender) {
  const w = 2.45 * R.eyeScale;
  const h = 1.72 * R.eyeScale;
  const o = side; // +1 outer corner to the right (right eye), -1 to the left
  const outer = { x: ex + o * w, y: ey - 0.25 * R.eyeScale };
  const inner = { x: ex - o * w, y: ey + 0.2 };
  const sclera = `M ${P(inner)} C ${f1(ex - o * w * 0.45)} ${f1(ey - h * 1.25)} ${f1(ex + o * w * 0.55)} ${f1(ey - h * 1.22)} ${P(outer)} C ${f1(ex + o * w * 0.5)} ${f1(ey + h * 0.95)} ${f1(ex - o * w * 0.5)} ${f1(ey + h * 0.98)} ${P(inner)} Z`;
  const lash = `M ${f1(ex - o * w * 0.78)} ${f1(ey - h * 0.62)} C ${f1(ex - o * w * 0.3)} ${f1(ey - h * 1.3)} ${f1(ex + o * w * 0.6)} ${f1(ey - h * 1.3)} ${f1(outer.x + o * 0.5)} ${f1(outer.y - 0.1)} L ${f1(outer.x + o * (0.9 + R.lashes * 0.8))} ${f1(outer.y - 0.7 - R.lashes * 0.6)}`;
  const lower = `M ${f1(ex - o * w * 0.4)} ${f1(ey + h * 0.86)} Q ${f1(ex + o * w * 0.3)} ${f1(ey + h * 0.98)} ${f1(outer.x - o * 0.2)} ${f1(outer.y + 0.6)}`;
  const crease = `M ${f1(ex - o * w * 0.6)} ${f1(ey - h * 1.5)} Q ${f1(ex + o * w * 0.2)} ${f1(ey - h * 1.85)} ${f1(ex + o * w * 0.95)} ${f1(ey - h * 1.12)}`;
  const irisR = h * 0.98;
  return { sclera, lash, lower, crease, irisR, iris: { x: ex + o * 0.15, y: ey + 0.1 }, w, h };
}
