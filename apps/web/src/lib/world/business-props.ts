// Procedural 2D/2.5D/3D prop geometry for player-owned business signboards & open/staffed banners
// adapted across all 5 era families (medieval, industrial, modern, arcane, scifi). Pure TS.
import { BUSINESS_THEMES, type BusinessKind, type IndustryEra } from '@lifesim/bundled';
import { box, cyl, type PropPart } from './prop-parts';

export function businessSignboardParts(era: IndustryEra, kind: BusinessKind, open: boolean, staffed: boolean): PropPart[] {
  const pal = BUSINESS_THEMES[era];
  const bannerColor = !open ? pal.bannerClosed : staffed ? pal.bannerOpen : pal.bannerStaffed;
  const accent = kind === 'workshop' ? '#d97706' : kind === 'facility' ? '#0284c7' : kind === 'farmstead' ? '#15803d' : pal.signTrim;

  if (era === 'arcane') {
    return [
      // Carved stone plinth & brass base
      cyl(0, 0, 0, 0.72, 0.24, '#334155', 0.9),
      cyl(0, 0.24, 0, 0.44, 0.16, '#eab308', 0.85),
      // Twisted ward-wood post
      cyl(0, 0.4, 0, 0.16, 2.35, pal.signPrimary, 0.72),
      // Ornate crossbar & floating crystal emblem
      box(0.55, 2.48, 0, 1.35, 0.14, 0.14, pal.signTrim),
      { s: 'ball', x: 1.18, y: 2.66, z: 0, w: 0.34, h: 0.44, d: 0.34, c: open ? pal.glow : '#64748b', glow: open },
      // Suspended rune shingle
      box(0.68, 1.65, 0, 0.98, 0.74, 0.1, pal.signPrimary),
      box(0.68, 1.72, 0.06, 0.8, 0.56, 0.05, bannerColor, open),
      box(0.68, 2.36, 0, 1.06, 0.08, 0.14, accent),
      // Side banner pennant indicating open/staffed state
      cyl(-0.36, 0.4, 0, 0.06, 1.95, '#eab308'),
      box(-0.62, 1.38, 0, 0.52, 0.86, 0.06, bannerColor, open && staffed),
      // Potted glowing moss urn
      cyl(-0.42, 0, 0.32, 0.36, 0.34, '#475569', 0.85),
      { s: 'ball', x: -0.42, y: 0.42, z: 0.32, w: 0.42, h: 0.32, d: 0.42, c: '#38bdf8', glow: open },
    ];
  }

  if (era === 'scifi') {
    return [
      // Composite mounting pad
      box(0, 0, 0, 1.1, 0.16, 0.95, '#1e293b'),
      box(0, 0.16, 0, 0.66, 0.12, 0.66, '#334155'),
      // Twin matte pylon struts
      box(-0.22, 0.28, 0, 0.12, 2.45, 0.14, pal.signPrimary),
      box(0.22, 0.28, 0, 0.12, 2.45, 0.14, pal.signPrimary),
      // Holographic marquee header & trim strip
      box(0.32, 1.95, 0, 1.38, 0.78, 0.14, '#0f172a'),
      box(0.32, 2.02, 0.08, 1.22, 0.62, 0.05, bannerColor, open),
      box(0.32, 2.74, 0, 1.48, 0.1, 0.2, open ? pal.glow : '#475569', open),
      // Status beacon mast
      cyl(0.95, 2.74, 0, 0.08, 0.52, '#64748b'),
      { s: 'ball', x: 0.95, y: 3.3, z: 0, w: 0.24, h: 0.24, d: 0.24, c: open && staffed ? '#22d3ee' : open ? '#facc15' : '#64748b', glow: open },
      // Side vertical pennant strip
      box(-0.56, 1.12, 0, 0.36, 1.15, 0.08, accent, open),
      // Base planter/service bollard
      box(-0.58, 0.16, 0.28, 0.38, 0.42, 0.38, '#334155'),
      box(-0.58, 0.58, 0.28, 0.32, 0.1, 0.32, open ? '#38bdf8' : '#475569', open),
    ];
  }

  // medieval, industrial, modern
  return [
    // Stone/concrete anchor plinth
    box(0, 0, 0, 0.92, 0.2, 0.92, era === 'medieval' ? '#78716c' : '#64748b'),
    // Main signboard upright post
    box(0, 0.2, 0, 0.18, 2.55, 0.18, pal.signPrimary),
    // Ornamental cap finial
    box(0, 2.75, 0, 0.28, 0.14, 0.28, pal.signTrim),
    // Bracket arm extending over apron
    box(0.58, 2.48, 0, 1.18, 0.12, 0.12, pal.signTrim),
    // Diagonal brace strut
    box(0.28, 2.24, 0, 0.44, 0.1, 0.1, pal.signPrimary),
    // Hanging painted shingle board & coloured trim border
    box(0.72, 1.64, 0, 1.05, 0.72, 0.1, pal.signPrimary),
    box(0.72, 1.72, 0.06, 0.88, 0.54, 0.05, bannerColor),
    box(0.72, 2.34, 0, 1.12, 0.08, 0.14, accent),
    // Lantern hung at outer bracket tip
    cyl(1.18, 2.08, 0, 0.24, 0.32, open ? pal.glow : '#64748b', 0.85, open),
    // Secondary open/staffed cloth banner hanging down from left arm
    box(-0.46, 2.28, 0, 0.78, 0.08, 0.08, pal.signTrim),
    box(-0.56, 1.26, 0, 0.54, 1.0, 0.06, bannerColor),
    // Wooden display crate / flower box at base
    box(0.48, 0, 0.24, 0.62, 0.38, 0.42, '#854d0e'),
    box(0.48, 0.38, 0.24, 0.54, 0.16, 0.34, '#15803d'),
  ];
}
