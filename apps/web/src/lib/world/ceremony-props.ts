// Procedural 2D/2.5D/3D prop geometry for era-matched ceremony arches & celebratory banquet tables
// (>=10 parts per era: Handfasting, Civic Betrothal, Civil Marriage, Ley-Binding, Star-Vow). Pure TS.
import { CEREMONY_THEMES, type CivicEraStyle } from '@lifesim/bundled';
import { box, cyl, type PropPart } from './prop-parts';

export function ceremonyPropParts(era: CivicEraStyle): PropPart[] {
  const pal = CEREMONY_THEMES[era];
  return [
    // Festive aisle runner & petal trim
    box(0, 0, 0.9, 1.35, 0.05, 3.8, pal.accentColor),
    box(-0.72, 0, 0.9, 0.1, 0.06, 3.8, pal.trimColor),
    box(0.72, 0, 0.9, 0.1, 0.06, 3.8, pal.trimColor),
    // Ceremony arch uprights & crossbar
    cyl(-1.45, 0, -0.8, 0.22, 2.75, pal.archColor, 0.9),
    cyl(1.45, 0, -0.8, 0.22, 2.75, pal.archColor, 0.9),
    box(0, 2.68, -0.8, 3.35, 0.26, 0.34, pal.archColor),
    // Garland / crystal blossoms crowning the arch
    { s: 'ball', x: -1.15, y: 2.9, z: -0.68, w: 0.56, h: 0.44, d: 0.46, c: pal.trimColor, glow: era === 'arcane' || era === 'scifi' },
    { s: 'ball', x: 0, y: 3.0, z: -0.66, w: 0.68, h: 0.5, d: 0.5, c: pal.accentColor, glow: era === 'arcane' || era === 'scifi' },
    { s: 'ball', x: 1.15, y: 2.9, z: -0.68, w: 0.56, h: 0.44, d: 0.46, c: pal.trimColor, glow: era === 'arcane' || era === 'scifi' },
    // Glowing hanging lanterns / star-chimes
    cyl(-0.85, 2.22, -0.8, 0.2, 0.28, pal.glowColor, 0.85, true),
    cyl(0.85, 2.22, -0.8, 0.2, 0.28, pal.glowColor, 0.85, true),
    // Celebratory side banquet table with cake & goblets
    box(2.35, 0, 0.35, 1.5, 0.78, 0.9, '#fef3c7'),
    box(2.35, 0.78, 0.35, 1.62, 0.08, 1.0, pal.accentColor),
    cyl(2.35, 0.86, 0.35, 0.46, 0.32, '#ffffff', 0.98),
    cyl(2.35, 1.18, 0.35, 0.3, 0.22, pal.trimColor, 0.98),
    cyl(1.88, 0.86, 0.55, 0.12, 0.2, pal.glowColor, 0.8, true),
    cyl(2.82, 0.86, 0.55, 0.12, 0.2, pal.glowColor, 0.8, true),
  ];
}
