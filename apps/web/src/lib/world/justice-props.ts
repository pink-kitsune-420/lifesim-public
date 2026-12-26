// Procedural 2D/2.5D/3D prop geometry for era-matched courts, magistrate pillars, constable desks,
// arcane ward obelisks, and sci-fi station tribunal kiosks (>=10 parts per era). Pure TS.
import { JUSTICE_THEMES, type CivicEraStyle } from '@lifesim/bundled';
import { box, cyl, type PropPart } from './prop-parts';

export function justicePropParts(era: CivicEraStyle): PropPart[] {
  const pal = JUSTICE_THEMES[era];
  switch (era) {
    case 'medieval':
      return [
        // Cobble plinth
        box(0, 0, 0, 3.8, 0.18, 2.8, '#78716c'),
        // Carved notice pillar
        box(-0.9, 0.18, -0.35, 0.72, 2.45, 0.72, pal.primary),
        box(-0.9, 2.63, -0.35, 0.92, 0.22, 0.92, '#44403c'),
        // Parchment edict sheets pinned to pillar
        box(-0.9, 1.55, 0.04, 0.44, 0.58, 0.05, '#fef3c7'),
        box(-0.9, 1.0, 0.04, 0.36, 0.32, 0.05, '#fde68a'),
        // Hanging iron lantern
        box(-0.35, 2.35, -0.35, 0.56, 0.08, 0.08, '#3f3f46'),
        cyl(-0.1, 2.02, -0.35, 0.22, 0.32, pal.glow, 0.85, true),
        // Timber pillory/stocks frame (historical prop)
        box(0.85, 0.18, 0.1, 0.16, 1.45, 0.16, pal.primary),
        box(1.55, 0.18, 0.1, 0.16, 1.45, 0.16, pal.primary),
        box(1.2, 1.05, 0.1, 0.95, 0.48, 0.12, '#78350f'),
        box(1.2, 0.45, 0.1, 0.85, 0.14, 0.12, '#57534e'),
      ];
    case 'industrial':
      return [
        // Flagstone apron
        box(0, 0, 0, 3.8, 0.18, 2.8, '#64748b'),
        // Brick & cast-iron constable desk
        box(-0.55, 0.18, -0.25, 1.65, 1.05, 0.82, '#7f1d1d'),
        box(-0.55, 1.23, -0.25, 1.82, 0.1, 0.96, pal.primary),
        // Ledger book & brass bell
        box(-0.85, 1.33, -0.2, 0.44, 0.08, 0.32, '#fef3c7'),
        cyl(-0.15, 1.33, -0.22, 0.18, 0.16, pal.trim, 0.7),
        // Assize docket bulletin board
        box(0.95, 0.18, -0.55, 0.14, 2.25, 0.14, '#334155'),
        box(1.65, 0.18, -0.55, 0.14, 2.25, 0.14, '#334155'),
        box(1.3, 1.35, -0.55, 1.05, 0.92, 0.1, '#1e293b'),
        box(1.3, 1.45, -0.49, 0.86, 0.68, 0.05, '#fef9c3'),
        // Gas lamp standard
        cyl(-1.45, 0.18, 0.45, 0.14, 2.55, '#1f2937', 0.8),
        { s: 'ball', x: -1.45, y: 2.85, z: 0.45, w: 0.36, h: 0.42, d: 0.36, c: pal.glow, glow: true },
      ];
    case 'arcane':
      return [
        // Inscribed marble dais
        cyl(0, 0, 0, 3.6, 0.18, '#334155', 0.98),
        cyl(0, 0.18, 0, 2.7, 0.16, '#475569', 0.98),
        // Central ward obelisk
        box(-0.55, 0.34, -0.35, 0.68, 2.95, 0.68, pal.primary),
        box(-0.55, 3.29, -0.35, 0.46, 0.45, 0.46, pal.trim),
        { s: 'ball', x: -0.55, y: 3.92, z: -0.35, w: 0.44, h: 0.64, d: 0.44, c: pal.glow, glow: true },
        // Glowing rune strips
        box(-0.55, 1.15, 0.01, 0.18, 1.45, 0.05, pal.glow, true),
        box(-0.55, 1.15, -0.71, 0.18, 1.45, 0.05, pal.glow, true),
        // Rune lectern for docket petitions
        box(0.85, 0.34, 0.15, 0.72, 1.15, 0.56, pal.primary),
        box(0.85, 1.49, 0.15, 0.88, 0.1, 0.68, pal.trim),
        box(0.85, 1.59, 0.15, 0.54, 0.08, 0.38, '#a5f3fc', true),
        // Twin floating ward braziers
        cyl(1.45, 0.34, -0.75, 0.24, 1.1, '#475569'),
        { s: 'ball', x: 1.45, y: 1.56, z: -0.75, w: 0.3, h: 0.34, d: 0.3, c: pal.glow, glow: true },
      ];
    case 'scifi':
      return [
        // Deck plating
        box(0, 0, 0, 3.8, 0.16, 2.8, '#0f172a'),
        box(0, 0.16, 0, 3.4, 0.08, 2.4, '#334155'),
        // Titanium security tribunal kiosk
        box(-0.4, 0.24, -0.25, 1.5, 1.55, 0.88, pal.primary),
        box(-0.4, 1.79, -0.25, 1.66, 0.14, 1.0, pal.trim),
        // Holographic docket screen
        box(-0.4, 1.15, 0.2, 1.24, 0.58, 0.06, pal.glow, true),
        // Hologram projector strip
        box(-0.4, 0.82, 0.24, 0.9, 0.08, 0.12, '#38bdf8', true),
        // Side citizen check-in terminal
        box(1.05, 0.24, 0.15, 0.68, 1.12, 0.56, '#1f2937'),
        box(1.05, 1.36, 0.15, 0.58, 0.34, 0.08, pal.glow, true),
        // Beacon mast
        cyl(-1.35, 0.24, -0.55, 0.12, 2.8, '#475569', 0.78),
        { s: 'ball', x: -1.35, y: 3.16, z: -0.55, w: 0.32, h: 0.32, d: 0.32, c: pal.glow, glow: true },
        // Security bollard
        cyl(1.45, 0.24, 0.85, 0.2, 0.78, '#38bdf8', 0.9, true),
      ];
    default: // modern
      return [
        // Stepped stone courthouse apron
        box(0, 0, 0, 4.0, 0.18, 3.0, '#94a3b8'),
        box(0, 0.18, -0.25, 3.1, 0.18, 2.2, '#cbd5e1'),
        // Classical Justice Scales pedestal
        box(-0.7, 0.36, -0.25, 0.78, 1.35, 0.78, pal.primary),
        box(-0.7, 1.71, -0.25, 0.94, 0.14, 0.94, '#e2e8f0'),
        cyl(-0.7, 1.85, -0.25, 0.12, 0.88, pal.trim, 0.8),
        box(-0.7, 2.68, -0.25, 1.15, 0.08, 0.08, pal.trim),
        cyl(-1.22, 2.38, -0.25, 0.28, 0.08, '#fde047', 1, true),
        cyl(-0.18, 2.38, -0.25, 0.28, 0.08, '#fde047', 1, true),
        // Glass municipal docket notice case
        box(0.95, 0.36, -0.35, 0.14, 2.05, 0.14, '#334155'),
        box(1.55, 0.36, -0.35, 0.14, 2.05, 0.14, '#334155'),
        box(1.25, 1.25, -0.35, 0.92, 0.88, 0.12, '#1e293b'),
        box(1.25, 1.33, -0.28, 0.76, 0.68, 0.05, '#fef9c3'),
        // Warm bollard lamp
        cyl(1.4, 0.36, 0.68, 0.22, 0.92, '#334155'),
        cyl(1.4, 1.28, 0.68, 0.24, 0.24, pal.glow, 0.85, true),
      ];
  }
}
