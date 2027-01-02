// Procedural 2D/2.5D/3D prop geometry for era-themed extraction, refining, sawmill, manufacturing,
// and warehouse facilities plus interior backroom pallet racks. Pure TS, rune-free.
import type { FacilityKind, IndustryEra } from '@lifesim/bundled';
import { bit, box, cyl, type PropPart } from './prop-parts';

export const INDUSTRY_PALETTE: Readonly<Record<IndustryEra, { wall: string; trim: string; roof: string; glow: string; metal: string }>> = {
  medieval: { wall: '#8f7d64', trim: '#6b4226', roof: '#7c4f2b', glow: '#f59e0b', metal: '#57534e' },
  industrial: { wall: '#8c4a3c', trim: '#3f3f46', roof: '#475569', glow: '#fb923c', metal: '#334155' },
  modern: { wall: '#cbd5e1', trim: '#334155', roof: '#64748b', glow: '#f97316', metal: '#475569' },
  arcane: { wall: '#4f46e5', trim: '#eab308', roof: '#312e81', glow: '#67e8f9', metal: '#ca8a04' },
  scifi: { wall: '#e2e8f0', trim: '#0284c7', roof: '#94a3b8', glow: '#38bdf8', metal: '#1e293b' },
};

/** Era-matched outdoor extraction, processing, manufacturing, or warehouse facility assembly. */
export function industryFacilityParts(kind: FacilityKind, era: IndustryEra): PropPart[] {
  const pal = INDUSTRY_PALETTE[era];
  switch (kind) {
    case 'mine':
      return [
        // Concrete/stone pad & shaft collar
        box(0, 0, 0, 5.4, 0.24, 4.6, '#64748b'),
        box(-0.6, 0.24, -0.4, 2.2, 0.3, 2.2, '#1f2937'),
        // Headframe A-frame legs
        box(-1.45, 0.24, -1.25, 0.28, 4.6, 0.28, pal.metal),
        box(0.25, 0.24, -1.25, 0.28, 4.6, 0.28, pal.metal),
        box(-1.45, 0.24, 0.45, 0.28, 4.6, 0.28, pal.metal),
        box(0.25, 0.24, 0.45, 0.28, 4.6, 0.28, pal.metal),
        box(-0.6, 4.84, -0.4, 2.1, 0.28, 2.1, pal.trim),
        // Winding wheel / crystal core beacon
        cyl(-0.6, 5.12, -0.4, 1.35, 0.26, era === 'arcane' ? pal.glow : '#eab308', 0.9, era === 'arcane'),
        // Ore chute & hopper
        box(1.55, 0.24, -0.2, 1.65, 2.2, 1.65, pal.wall),
        box(1.55, 2.44, -0.2, 1.85, 0.22, 1.85, pal.roof),
        // Ore cart on steel rails
        box(-0.6, 0.24, 1.5, 4.2, 0.08, 0.16, '#334155'),
        box(-0.6, 0.24, 2.0, 4.2, 0.08, 0.16, '#334155'),
        box(1.1, 0.32, 1.75, 1.1, 0.68, 0.78, pal.metal),
        box(1.1, 0.96, 1.75, 0.96, 0.22, 0.64, era === 'arcane' ? '#67e8f9' : '#44403c', era === 'arcane'),
        // Raw ore stockpile
        { s: 'ball', x: -1.8, y: 0.24, z: 1.5, w: 1.1, h: 0.68, d: 1.0, c: era === 'arcane' ? '#a5f3fc' : '#57534e', glow: era === 'arcane' },
      ];
    case 'oil-refinery':
      return [
        // Concrete containment apron
        box(0, 0, 0, 5.8, 0.22, 4.8, '#6b7280'),
        // Storage tank silos
        cyl(-1.65, 0.22, -0.95, 1.75, 2.7, pal.wall, 0.98),
        cyl(-1.65, 2.92, -0.95, 1.82, 0.18, pal.roof, 1),
        cyl(-1.65, 0.22, 1.05, 1.45, 2.1, pal.wall, 0.98),
        cyl(-1.65, 2.32, 1.05, 1.52, 0.18, pal.trim, 1),
        // Fractional distillation tower / pitch still / aether condenser
        cyl(0.65, 0.22, -0.85, 1.18, 4.95, era === 'arcane' ? '#67e8f9' : pal.metal, 0.85, era === 'arcane'),
        cyl(0.65, 1.55, -0.85, 1.42, 0.14, pal.trim),
        cyl(0.65, 2.95, -0.85, 1.32, 0.14, pal.trim),
        cyl(0.65, 4.25, -0.85, 1.18, 0.14, pal.trim),
        // Flare stack & glowing tip
        cyl(2.05, 0.22, -1.25, 0.34, 5.4, '#334155', 0.72),
        { s: 'ball', x: 2.05, y: 5.75, z: -1.25, w: 0.56, h: 0.78, d: 0.56, c: pal.glow, glow: true },
        // Connecting pipe manifold
        box(-0.5, 1.05, -0.85, 2.2, 0.22, 0.22, '#94a3b8'),
        box(-0.5, 0.22, 0.35, 0.22, 1.05, 2.0, '#64748b'),
        // Pumpjack frame base
        box(1.15, 0.22, 1.15, 1.85, 0.34, 1.2, pal.trim),
        box(1.15, 0.56, 1.15, 0.32, 1.85, 0.32, pal.metal),
        box(1.15, 2.38, 1.15, 2.1, 0.26, 0.36, era === 'medieval' ? '#7c4f2b' : '#eab308'),
      ];
    case 'sawmill':
      return [
        // Timber mill deck
        box(0, 0, 0, 5.6, 0.22, 4.6, '#78716c'),
        // Open-sided sawshed posts & roof
        box(-2.2, 0.22, -1.6, 0.24, 2.9, 0.24, pal.trim),
        box(0.6, 0.22, -1.6, 0.24, 2.9, 0.24, pal.trim),
        box(-2.2, 0.22, 0.8, 0.24, 2.9, 0.24, pal.trim),
        box(0.6, 0.22, 0.8, 0.24, 2.9, 0.24, pal.trim),
        { s: 'gable', x: -0.8, y: 3.1, z: -0.4, w: 3.6, h: 1.05, d: 3.1, c: pal.roof },
        // Debarker / sawblade carriage
        box(-0.8, 0.22, -0.4, 2.4, 0.72, 0.88, pal.metal),
        cyl(-0.8, 0.94, -0.4, 0.95, 0.14, era === 'arcane' ? '#6ee7b7' : '#cbd5e1', 1, era === 'arcane'),
        // Stacked raw timber logs
        cyl(-1.95, 0.22, 1.65, 0.56, 1.65, '#78350f'),
        cyl(-1.42, 0.22, 1.65, 0.56, 1.65, '#6b3410'),
        cyl(-1.68, 0.72, 1.65, 0.54, 1.65, '#92400e'),
        // Brick lumber-drying kiln
        box(1.85, 0.22, -0.5, 1.6, 2.15, 2.35, era === 'scifi' ? pal.wall : '#9a3412'),
        cyl(2.15, 2.37, -1.1, 0.44, 1.55, '#44403c', 0.85),
        // Fresh yellow kiln-dried lumber plank stack
        box(1.65, 0.22, 1.55, 1.75, 0.62, 1.05, '#eab308'),
        box(1.65, 0.84, 1.55, 1.65, 0.22, 0.96, '#facc15'),
      ];
    case 'factory':
      return [
        box(0, 0, 0, 5.8, 0.22, 4.8, '#64748b'),
        // Main assembly hall & sawtooth skylight roof
        box(-0.4, 0.22, -0.4, 4.2, 2.85, 3.3, pal.wall),
        box(-1.1, 3.07, -0.4, 1.35, 0.62, 3.2, pal.roof),
        box(0.4, 3.07, -0.4, 1.35, 0.62, 3.2, pal.roof),
        // Glowing factory bay windows
        box(-1.4, 1.35, 1.28, 0.88, 0.95, 0.08, pal.glow, true),
        box(0.4, 1.35, 1.28, 0.88, 0.95, 0.08, pal.glow, true),
        // Smokestack
        cyl(2.1, 0.22, -1.25, 0.72, 4.85, pal.trim, 0.78),
        // Exterior loading conveyor & finished crates
        box(1.9, 0.22, 0.65, 1.5, 0.76, 1.15, '#475569'),
        box(1.9, 0.98, 0.65, 0.68, 0.56, 0.68, '#d97706'),
        box(-1.2, 0.22, 1.85, 0.85, 0.74, 0.85, '#b45309'),
        box(-0.2, 0.22, 1.85, 0.85, 0.54, 0.85, '#0284c7'),
      ];
    case 'warehouse':
      return [
        box(0, 0, 0, 6.0, 0.26, 4.8, '#64748b'),
        // Depot shell & raised roll-up loading dock
        box(-0.3, 0.26, -0.5, 4.6, 3.0, 3.2, pal.wall),
        box(-0.3, 3.26, -0.5, 4.8, 0.24, 3.4, pal.roof),
        box(-0.3, 0.26, 1.35, 4.2, 0.52, 1.15, '#94a3b8'),
        box(-1.35, 0.78, 1.12, 1.3, 1.85, 0.1, '#334155'),
        box(0.75, 0.78, 1.12, 1.3, 1.85, 0.1, '#334155'),
        // Stacked shipping pallets & wholesale boxes
        box(-1.5, 0.78, 1.55, 0.95, 0.14, 0.8, '#a16207'),
        box(-1.5, 0.92, 1.55, 0.82, 0.64, 0.68, '#d97706'),
        box(0.95, 0.78, 1.55, 0.95, 0.14, 0.8, '#a16207'),
        box(0.95, 0.92, 1.55, 0.82, 0.72, 0.68, '#0f766e'),
        // Compact orange forklift / pallet jack beside dock
        box(2.25, 0.26, 1.15, 0.88, 0.68, 1.35, era === 'medieval' ? '#7c4f2b' : '#f97316'),
        box(2.25, 0.26, 1.92, 0.68, 1.35, 0.12, '#1f2937'),
      ];
  }
}

/** Multi-tier pallet rack geometry whose visible crate load scales cleanly with `stockRatio` (0..1). */
export function palletRackParts(w: number, d: number, stockRatio: number): PropPart[] {
  const ratio = Math.max(0, Math.min(1, stockRatio));
  const rw = Math.max(1.2, w);
  const rd = Math.max(0.55, d);
  const parts: PropPart[] = [
    // Four upright steel beams
    box(-rw / 2 + 0.05, 0, -rd / 2 + 0.05, 0.08, 2.15, 0.08, '#1e3a8a'),
    box(rw / 2 - 0.05, 0, -rd / 2 + 0.05, 0.08, 2.15, 0.08, '#1e3a8a'),
    box(-rw / 2 + 0.05, 0, rd / 2 - 0.05, 0.08, 2.15, 0.08, '#1e3a8a'),
    box(rw / 2 - 0.05, 0, rd / 2 - 0.05, 0.08, 2.15, 0.08, '#1e3a8a'),
    // Three orange rack decks
    box(0, 0.12, 0, rw, 0.06, rd, '#ea580c'),
    box(0, 0.84, 0, rw, 0.06, rd, '#ea580c'),
    box(0, 1.56, 0, rw, 0.06, rd, '#ea580c'),
  ];

  const slots: [number, number, string][] = [
    [-rw * 0.24, 0.18, '#c29b61'],
    [rw * 0.22, 0.18, '#a16207'],
    [-rw * 0.24, 0.9, '#0f766e'],
    [rw * 0.22, 0.9, '#d97706'],
    [-rw * 0.24, 1.62, '#64748b'],
    [rw * 0.22, 1.62, '#b45309'],
  ];
  const showCount = Math.round(slots.length * ratio);
  for (let i = 0; i < showCount; i++) {
    const [sx, sy, col] = slots[i]!;
    parts.push(...bit(`box.${i + 1}`, box(sx, sy, 0, rw * 0.36, 0.48, rd * 0.78, col)));
  }
  return parts;
}
