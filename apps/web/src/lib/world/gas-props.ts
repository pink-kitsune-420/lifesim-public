import { limb } from './plants';
import { hall } from './power-props';
import type { PropKind, PropPart } from './prop-parts';

// Piped gas infrastructure: industrial coal-gas gasworks & telescoping gasometers (`gas-holder`), modern natural-gas
// regulator stations, district governor kiosks, kerb shutoff valve boxes, exterior building gas meters, and ornate
// cast-iron gas street lamps.

const KINDS = ['gas-holder', 'retort-house', 'gas-regulator', 'gas-governor', 'gas-valve', 'gas-meter', 'gas-lamp'] as const;
export type GasKind = (typeof KINDS)[number];
const known = new Set<string>(KINDS);
export const isGasProp = (kind: PropKind): kind is GasKind => known.has(kind);

export const GAS_SIZES: Record<GasKind, [number, number]> = {
  'gas-holder': [14, 14],
  'retort-house': [18, 10],
  'gas-regulator': [12, 9],
  'gas-governor': [3.6, 2.6],
  'gas-valve': [0.45, 0.45],
  'gas-meter': [0.45, 0.3],
  'gas-lamp': [0.45, 0.45],
};

const CONCRETE = '#b9b6ae';
const IRON = '#3d4248';
const IRON_DARK = '#2a2e33';
const GAS_YELLOW = '#e2b736';
const GAS_COVER = '#e6be38';
const STEEL = '#8f989f';
const ALUM = '#adb6bc';
const RED_VALVE = '#c94035';
const MANTLE_GLOW = '#ffd98a';

const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: string, glow = false): PropPart => ({
  s: 'box',
  x,
  y,
  z,
  w,
  h,
  d,
  c,
  ...(glow ? { glow: true } : {}),
});
const cyl = (x: number, y: number, z: number, w: number, h: number, c: string, taper = 1): PropPart => ({
  s: 'cyl',
  x,
  y,
  z,
  w,
  h,
  d: w,
  c,
  taper,
});
const bar = (...a: Parameters<typeof limb>): PropPart => ({ ...limb(...a), line: true });

/** `old`: from the days of coal gas, when a meter hung in an iron case. */
export function buildGasProp(kind: GasKind, w: number, d: number, old = false): PropPart[] {
  switch (kind) {
    case 'gas-holder': {
      // Towering telescoping iron gasometer bell inside a multi-tier cast-iron guide frame.
      const out: PropPart[] = [
        cyl(0, 0, 0, w * 0.96, 0.4, CONCRETE),
        // Two telescoping riveted bell tiers + domed crown.
        cyl(0, 0.4, 0, w * 0.84, 5.2, '#697278'),
        cyl(0, 5.6, 0, w * 0.78, 4.4, '#768087'),
        cyl(0, 10.0, 0, w * 0.78, 1.3, '#5d666c', 0.45),
        // Horizontal seam rings.
        ...[2.8, 5.5, 8.0, 9.95].map((y) => cyl(0, y, 0, (y > 5.5 ? w * 0.8 : w * 0.86) + 0.14, 0.18, IRON_DARK)),
      ];
      const cols = 10;
      const r = w * 0.46;
      const tiers = [0.4, 4.6, 8.8, 13.0];
      for (let i = 0; i < cols; i++) {
        const a = (i / cols) * Math.PI * 2;
        const b = ((i + 1) / cols) * Math.PI * 2;
        const [x0, z0] = [Math.cos(a) * r, Math.sin(a) * r];
        const [x1, z1] = [Math.cos(b) * r, Math.sin(b) * r];
        out.push(bar(x0, 0.4, z0, 0, 12.6, 0, 0.24, IRON, 0.92));
        for (let t = 0; t < tiers.length - 1; t++) {
          const [y0, y1] = [tiers[t]!, tiers[t + 1]!];
          out.push(
            bar(x0, y1, z0, x1 - x0, 0.01, z1 - z0, 0.14, IRON, 1),
            bar(x0, y0, z0, x1 - x0, y1 - y0, z1 - z0, 0.07, IRON_DARK, 1),
            bar(x1, y0, z1, x0 - x1, y1 - y0, z0 - z1, 0.07, IRON_DARK, 1),
          );
        }
      }
      return out;
    }
    case 'retort-house':
      return [
        ...hall(w, d, 7.6, '#965d4b', '#4d5258'),
        // Tall brick flue stack behind the retort ovens.
        cyl(-w * 0.34, 0, -d * 0.32, 2.2, 18.5, '#8a5545', 0.65),
        cyl(-w * 0.34, 18.2, -d * 0.32, 1.65, 0.6, '#4d5258'),
        box(w * 0.22, 0, d * 0.48, 2.2, 1.4, 1.2, IRON),
      ];
    case 'gas-regulator': {
      // Concrete pad, twin horizontal steel pressure tanks, bright yellow manifold piping, handwheels, bollards & kiosk.
      const out: PropPart[] = [
        box(0, 0, 0, w, 0.18, d, CONCRETE),
        // Twin horizontal pressure vessels.
        ...[-2.1, 1.2].flatMap((zOff) => [
          box(-2.2, 0.18, zOff, 4.6, 0.65, 1.2, '#7d858c'),
          bar(-4.5, 1.35, zOff, 4.6, 0.01, 0, 1.35, '#dce1e4', 1),
          cyl(-4.5, 0.72, zOff, 0.25, 0.52, '#7d858c'),
          cyl(0.1, 0.72, zOff, 0.25, 0.52, '#7d858c'),
        ]),
        // Bright yellow high-pressure manifold header & vertical risers.
        box(2.4, 1.2, -0.45, 0.32, 0.32, 5.4, GAS_YELLOW),
        ...[-2.6, -0.45, 1.7].flatMap((z) => [cyl(2.4, 0.18, z, 0.28, 1.15, GAS_YELLOW), cyl(2.4, 1.52, z, 0.42, 0.09, RED_VALVE)]),
        // Telemetry kiosk.
        box(4.4, 0.18, -2.1, 2.0, 2.1, 2.2, '#c8c3b8'),
        box(4.4, 2.28, -2.1, 2.2, 0.14, 2.4, '#606870'),
        box(4.4, 1.3, -0.98, 0.45, 0.45, 0.04, GAS_YELLOW),
      ];
      // Yellow safety bollards around perimeter.
      for (const bx of [-w / 2 + 0.5, 0, w / 2 - 0.5]) {
        for (const bz of [-d / 2 + 0.45, d / 2 - 0.45]) {
          out.push(cyl(bx, 0.18, bz, 0.18, 0.95, GAS_YELLOW));
        }
      }
      return out;
    }
    case 'gas-governor':
      return [
        box(0, 0, 0, w, 0.12, d, CONCRETE),
        box(0, 0.12, 0, w - 0.8, 1.75, d - 0.8, '#8a948e'),
        box(0, 1.87, 0, w - 0.6, 0.12, d - 0.6, '#5f6863'),
        // Yellow hazard stripe and warning diamond.
        box(0, 0.92, (d - 0.8) / 2 + 0.02, w - 0.82, 0.18, 0.03, GAS_YELLOW),
        box(0, 1.25, (d - 0.8) / 2 + 0.03, 0.36, 0.36, 0.02, GAS_COVER),
        // Vent pipe rising off the corner.
        cyl(-w * 0.34, 0.12, -d * 0.25, 0.14, 2.6, GAS_YELLOW),
      ];
    case 'gas-valve':
      return [box(0, 0, 0, w, 0.05, d, '#5b5e63'), box(0, 0.04, 0, w * 0.72, 0.04, d * 0.72, GAS_COVER), cyl(0, 0.08, 0, 0.08, 0.03, IRON_DARK)];
    case 'gas-meter':
      if (old)
        return [
          cyl(-0.14, 0, 0, 0.055, 0.6, IRON_DARK),
          box(0, 0.55, 0, 0.38, 0.5, 0.2, IRON),
          box(0, 1.05, 0.01, 0.44, 0.05, 0.25, IRON_DARK),
          box(0, 0.86, 0.105, 0.2, 0.1, 0.02, '#d8cfb4'),
          cyl(0.12, 1.08, 0, 0.055, 0.3, IRON_DARK),
        ];
      return [
        // Vertical riser pipe from earth, brass/red quarter-turn shutoff cock, regulator dome, cast-aluminum dual-dial meter.
        cyl(-0.14, 0, 0, 0.055, 0.92, STEEL),
        box(-0.14, 0.68, 0.04, 0.14, 0.05, 0.04, RED_VALVE),
        cyl(-0.04, 0.86, 0, 0.16, 0.09, ALUM),
        box(0.06, 0.56, 0, 0.28, 0.32, 0.22, ALUM),
        box(0.06, 0.74, 0.115, 0.16, 0.07, 0.02, '#dce6ea'),
        cyl(0.14, 0.88, 0, 0.055, 0.45, STEEL),
      ];
    case 'gas-lamp':
      return [
        // Ornate Victorian cast-iron post with hexagonal lantern cage & warm glowing gas mantle.
        cyl(0, 0, 0, 0.36, 0.55, IRON_DARK, 0.7),
        cyl(0, 0.55, 0, 0.16, 2.75, IRON, 0.72),
        box(0, 3.12, 0, 0.52, 0.06, 0.06, IRON_DARK),
        box(0, 3.3, 0, 0.28, 0.08, 0.28, IRON_DARK),
        box(0, 3.38, 0, 0.26, 0.42, 0.26, MANTLE_GLOW, true),
        cyl(0, 3.8, 0, 0.4, 0.22, IRON_DARK, 0.2),
        cyl(0, 4.02, 0, 0.06, 0.18, IRON_DARK, 0.3),
      ];
  }
}

/** Hazard barriers & shimmering amber vapor plume placed over an active street gas leak. */
export function gasLeakMarkerParts(shutOff: boolean): PropPart[] {
  const out: PropPart[] = [
    box(-0.9, 0, -0.5, 0.9, 0.85, 0.12, GAS_YELLOW),
    box(0.9, 0, 0.5, 0.9, 0.85, 0.12, GAS_YELLOW),
    box(-0.9, 0.45, -0.43, 0.82, 0.16, 0.03, RED_VALVE),
    box(0.9, 0.45, 0.43, 0.82, 0.16, 0.03, RED_VALVE),
  ];
  if (!shutOff) {
    out.push(
      { s: 'ball', x: 0, y: 0.45, z: 0, w: 0.65, h: 0.55, d: 0.65, c: '#f7dfa0', glow: true },
      { s: 'ball', x: 0.18, y: 1.05, z: -0.1, w: 0.9, h: 0.65, d: 0.9, c: '#ebd6a0', glow: true },
    );
  }
  return out;
}
