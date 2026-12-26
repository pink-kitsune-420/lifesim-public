// Procedural 2D/2.5D/3D prop geometry for era-matched fire brigade rigs and building hazard overlays
// (flames, charred scorch damage, damp stains, and clogged-gutter water streaks). Pure TS, rune-free.
import type { BrigadeStyle } from '@lifesim/bundled';
import { box, cyl, type PropPart } from './prop-parts';

export const BRIGADE_SPRAY_COLOR: Readonly<Record<BrigadeStyle, string>> = {
  'fire-engine': '#bae6fd',
  'steam-pumper': '#cbd5e1',
  'bucket-cart': '#7dd3fc',
  'arcane-ward': '#67e8f9',
  'foam-rover': '#f1f5f9',
};

/** Era-matched emergency fire suppression rig parked outside burning buildings. */
export function brigadeRigParts(style: BrigadeStyle): PropPart[] {
  const wheel = (x: number, z: number, r = 0.42, c = '#1e293b'): PropPart => cyl(x, 0, z, r * 2, 0.24, c);
  switch (style) {
    case 'fire-engine':
      return [
        // Chassis & wheels
        box(0, 0.42, 0, 2.0, 0.34, 4.4, '#334155'),
        wheel(-0.98, 1.35, 0.44),
        wheel(0.98, 1.35, 0.44),
        wheel(-0.98, -1.25, 0.44),
        wheel(0.98, -1.25, 0.44),
        // Red body, cab & chrome grille
        box(0, 0.76, 1.25, 1.92, 1.38, 1.65, '#dc2626'),
        box(0, 0.76, -0.78, 1.94, 1.22, 2.52, '#b91c1c'),
        box(0, 1.48, 1.56, 1.68, 0.56, 0.08, '#bae6fd'),
        box(0, 0.86, 2.08, 1.56, 0.48, 0.06, '#e2e8f0'),
        // Reflective stripe
        box(0, 1.18, -0.2, 2.0, 0.14, 3.85, '#f8fafc'),
        // Lightbar
        box(-0.46, 2.16, 1.28, 0.5, 0.16, 0.28, '#ef4444', true),
        box(0.46, 2.16, 1.28, 0.5, 0.16, 0.28, '#fbbf24', true),
        // Roof extension ladder rack
        box(-0.42, 2.02, -0.72, 0.12, 0.14, 2.75, '#cbd5e1'),
        box(0.42, 2.02, -0.72, 0.12, 0.14, 2.75, '#cbd5e1'),
        box(0, 2.04, -1.4, 0.84, 0.08, 0.1, '#cbd5e1'),
        box(0, 2.04, -0.7, 0.84, 0.08, 0.1, '#cbd5e1'),
        box(0, 2.04, 0.0, 0.84, 0.08, 0.1, '#cbd5e1'),
        // Deck hose nozzle / water cannon
        cyl(0, 2.02, 0.35, 0.32, 0.32, '#94a3b8'),
        box(0, 2.24, 0.62, 0.16, 0.16, 0.68, '#475569'),
      ];
    case 'steam-pumper':
      return [
        // Dark timber carriage & iron-rimmed wheels
        box(0, 0.46, 0, 1.75, 0.24, 3.2, '#4b3621'),
        wheel(-0.92, 0.95, 0.46, '#3b2f2f'),
        wheel(0.92, 0.95, 0.46, '#3b2f2f'),
        wheel(-0.92, -0.95, 0.56, '#3b2f2f'),
        wheel(0.92, -0.95, 0.56, '#3b2f2f'),
        // Brass vertical boiler & copper smoke stack
        cyl(0, 0.7, -0.58, 1.08, 1.38, '#ca8a04', 0.92),
        cyl(0, 2.08, -0.58, 0.46, 0.82, '#9a3412', 0.82),
        cyl(0, 2.88, -0.58, 0.56, 0.18, '#7c2d12', 1.15),
        // Glowing firebox ring
        box(0, 0.82, -0.02, 0.42, 0.26, 0.12, '#fb923c', true),
        // Pump manifold & brass nozzle
        box(0, 0.72, 0.72, 1.02, 0.54, 0.88, '#991b1b'),
        cyl(0, 1.26, 0.76, 0.28, 0.56, '#eab308', 0.7),
        box(0, 1.48, 1.15, 0.14, 0.14, 0.55, '#d97706'),
        // Hose coil
        cyl(-0.62, 0.74, 0.82, 0.42, 0.28, '#d6d3d1'),
      ];
    case 'bucket-cart':
      return [
        // Wooden handcart frame & spoked wheels
        box(0, 0.44, 0, 1.56, 0.18, 2.25, '#7c4f2b'),
        wheel(-0.84, 0.0, 0.48, '#5a3a22'),
        wheel(0.84, 0.0, 0.48, '#5a3a22'),
        box(-0.56, 0.52, 1.38, 0.1, 0.1, 0.9, '#6b4226'),
        box(0.56, 0.52, 1.38, 0.1, 0.1, 0.9, '#6b4226'),
        // Stacked oak water barrels
        cyl(-0.36, 0.62, -0.38, 0.68, 0.92, '#8b5e34', 0.92),
        cyl(0.36, 0.62, -0.38, 0.68, 0.92, '#8b5e34', 0.92),
        cyl(-0.36, 0.98, -0.38, 0.7, 0.08, '#475569'),
        cyl(0.36, 0.98, -0.38, 0.7, 0.08, '#475569'),
        // Water surface shimmer & buckets
        cyl(-0.36, 1.54, -0.38, 0.54, 0.05, '#38bdf8'),
        cyl(0.36, 1.54, -0.38, 0.54, 0.05, '#38bdf8'),
        cyl(-0.28, 0.62, 0.58, 0.34, 0.38, '#a16207', 1.15),
        cyl(0.28, 0.62, 0.58, 0.34, 0.38, '#a16207', 1.15),
        // Bronze watch alarm bell on timber post
        cyl(0, 0.62, 0.88, 0.1, 1.35, '#5c3a21'),
        cyl(0, 1.9, 0.88, 0.36, 0.28, '#d97706', 0.55),
      ];
    case 'arcane-ward':
      return [
        // Indigo-and-brass guild ward cart
        box(0, 0.44, 0, 1.72, 0.28, 2.75, '#312e81'),
        box(0, 0.72, 0, 1.76, 0.1, 2.78, '#eab308'),
        wheel(-0.92, 0.8, 0.44, '#1e1b4b'),
        wheel(0.92, 0.8, 0.44, '#1e1b4b'),
        wheel(-0.92, -0.8, 0.44, '#1e1b4b'),
        wheel(0.92, -0.8, 0.44, '#1e1b4b'),
        // Brass cradle & luminous frost-crystal spire
        cyl(0, 0.82, -0.25, 0.96, 0.24, '#ca8a04', 0.75),
        cyl(0, 1.06, -0.25, 0.62, 1.68, '#67e8f9', 0.12, true),
        // Levitating arcane containment rings
        cyl(0, 1.56, -0.25, 1.18, 0.08, '#a5f3fc', 1, true),
        cyl(0, 2.08, -0.25, 0.88, 0.08, '#c4b5fd', 1, true),
        // Twin brass focus emitters
        box(-0.56, 0.92, 0.92, 0.24, 0.46, 0.48, '#ca8a04'),
        box(0.56, 0.92, 0.92, 0.24, 0.46, 0.48, '#ca8a04'),
        { s: 'ball', x: -0.56, y: 1.24, z: 1.18, w: 0.22, h: 0.22, d: 0.22, c: '#67e8f9', glow: true },
        { s: 'ball', x: 0.56, y: 1.24, z: 1.18, w: 0.22, h: 0.22, d: 0.22, c: '#67e8f9', glow: true },
      ];
    case 'foam-rover':
      return [
        // White/amber pressurized 6-wheel suppression rover
        box(0, 0.36, 0, 1.9, 0.32, 3.6, '#1f2937'),
        wheel(-0.98, 1.15, 0.38, '#0f172a'),
        wheel(0.98, 1.15, 0.38, '#0f172a'),
        wheel(-0.98, 0, 0.38, '#0f172a'),
        wheel(0.98, 0, 0.38, '#0f172a'),
        wheel(-0.98, -1.15, 0.38, '#0f172a'),
        wheel(0.98, -1.15, 0.38, '#0f172a'),
        // Hull & pressurized foam tanks
        box(0, 0.68, 0.85, 1.78, 0.98, 1.35, '#f1f5f9'),
        box(0, 0.72, -0.78, 1.72, 0.92, 1.56, '#f59e0b'),
        box(0, 1.18, 1.38, 1.48, 0.42, 0.1, '#38bdf8', true),
        cyl(-0.46, 0.82, -0.78, 0.66, 1.35, '#e2e8f0', 0.95),
        cyl(0.46, 0.82, -0.78, 0.66, 1.35, '#e2e8f0', 0.95),
        // Beacon strobe & twin foam cannons
        box(0, 1.72, 0.85, 0.56, 0.16, 0.24, '#f59e0b', true),
        box(-0.34, 1.66, 0.22, 0.16, 0.16, 0.85, '#64748b'),
        box(0.34, 1.66, 0.22, 0.16, 0.16, 0.85, '#64748b'),
      ];
  }
}

/** Static visual overlays attached to burning, charred, damp, or gutter-clogged buildings. */
export function buildingHazardOverlays(
  w: number,
  d: number,
  h: number,
  opts: { fire?: number; charred?: number; damp?: number; gutterBlocked?: boolean },
): PropPart[] {
  const out: PropPart[] = [];
  const rw = Math.max(2.6, w);
  const rd = Math.max(2.6, d);
  const topY = Math.max(2.8, h);

  if (opts.fire && opts.fire > 0) {
    const k = 0.65 + (opts.fire / 100) * 0.7;
    out.push(
      { s: 'ball', x: -rw * 0.14, y: topY - 0.55, z: rd * 0.18, w: 1.05 * k, h: 1.45 * k, d: 1.05 * k, c: '#f97316', glow: true },
      { s: 'ball', x: -rw * 0.1, y: topY + 0.1, z: rd * 0.2, w: 0.6 * k, h: 0.95 * k, d: 0.6 * k, c: '#fde047', glow: true },
      { s: 'ball', x: rw * 0.18, y: topY - 0.85, z: rd * 0.22, w: 0.85 * k, h: 1.15 * k, d: 0.85 * k, c: '#ea580c', glow: true },
    );
  }

  if (opts.charred && opts.charred > 15) {
    out.push(
      box(-rw * 0.2, topY * 0.35, rd / 2 + 0.06, Math.min(2.2, rw * 0.38), Math.min(1.6, topY * 0.36), 0.08, '#1f1d1b'),
      box(rw * 0.18, topY * 0.58, rd / 2 + 0.06, Math.min(1.8, rw * 0.28), Math.min(1.1, topY * 0.26), 0.08, '#292524'),
      box(-rw * 0.12, topY - 0.25, rd * 0.12, Math.min(2.4, rw * 0.42), 0.14, Math.min(1.8, rd * 0.36), '#272321'),
    );
  }

  if (opts.gutterBlocked || (opts.damp ?? 0) >= 25) {
    const eaveY = Math.max(2.4, topY * 0.68);
    // Overflowing gutter water streaks down the front wall
    for (const xf of [-0.32, -0.06, 0.24]) {
      out.push(box(rw * xf, eaveY - 1.65, rd / 2 + 0.07, 0.16, 1.6, 0.05, '#60a5fa'));
      out.push(box(rw * xf, eaveY - 0.2, rd / 2 + 0.12, 0.34, 0.16, 0.16, '#93c5fd'));
    }
    // Dark damp base stain along wall footing
    out.push(box(0, 0.08, rd / 2 + 0.05, rw * 0.72, 0.72, 0.06, '#475569'));
  }

  return out;
}
