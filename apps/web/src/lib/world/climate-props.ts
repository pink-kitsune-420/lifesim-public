import type { PropKind, PropPart } from './prop-parts';

// Chimneys, fireplaces, woodstoves, braziers, radiators, thermostats, space heaters, window AC units,
// exterior HVAC condensers, air ducts, and sci-fi environmental climate panels.

const KINDS = [
  'fireplace',
  'fireplace-lit',
  'woodstove',
  'woodstove-lit',
  'brazier',
  'brazier-lit',
  'radiator',
  'thermostat',
  'space-heater',
  'space-heater-on',
  'window-ac',
  'ac-condenser',
  'air-duct',
  'env-climate',
] as const;

export type ClimateKind = (typeof KINDS)[number];
const known = new Set<string>(KINDS);
export const isClimateProp = (kind: PropKind): kind is ClimateKind => known.has(kind);

export const CLIMATE_SIZES: Record<ClimateKind, [number, number]> = {
  fireplace: [1.35, 0.56],
  'fireplace-lit': [1.35, 0.56],
  woodstove: [0.68, 0.62],
  'woodstove-lit': [0.68, 0.62],
  brazier: [0.58, 0.58],
  'brazier-lit': [0.58, 0.58],
  radiator: [1.1, 0.16],
  thermostat: [0.18, 0.06],
  'space-heater': [0.42, 0.24],
  'space-heater-on': [0.42, 0.24],
  'window-ac': [0.68, 0.42],
  'ac-condenser': [0.76, 0.42],
  'air-duct': [0.52, 0.06],
  'env-climate': [0.46, 0.1],
};

const BRICK = '#9e5844';
const BRICK_DARK = '#7c4333';
const STONE = '#9e978b';
const IRON = '#32363b';
const IRON_DARK = '#1f2226';
const ENAMEL = '#e8edf0';
const ALUM = '#9aa3aa';
const COPPER = '#b87a4b';
const FLAME_CORE = '#ffd86b';
const FLAME_OUT = '#f26a2e';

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

function fireplaceParts(w: number, d: number, lit: boolean): PropPart[] {
  const out: PropPart[] = [
    // Raised stone hearth slab.
    box(0, 0, 0.06, w + 0.14, 0.08, d + 0.24, STONE),
    // Brick surround pillars & lintel + mantel shelf.
    box(-w * 0.36, 0.08, -0.02, w * 0.28, 1.05, d, BRICK),
    box(w * 0.36, 0.08, -0.02, w * 0.28, 1.05, d, BRICK),
    box(0, 0.86, -0.02, w * 0.44, 0.27, d, BRICK),
    box(0, 1.13, 0.03, w + 0.18, 0.1, d + 0.16, '#6e4e35'),
    // Dark firebox back & iron grate.
    box(0, 0.08, -d * 0.16, w * 0.48, 0.78, d * 0.56, IRON_DARK),
    box(0, 0.13, 0.04, w * 0.38, 0.06, 0.22, IRON),
    // Stacked firewood logs.
    box(-0.08, 0.19, 0.02, 0.28, 0.09, 0.1, '#6b472d'),
    box(0.08, 0.19, 0.05, 0.28, 0.09, 0.1, '#7a5235'),
    // Brick chimney breast rising to ceiling.
    box(0, 1.23, -d * 0.08, w * 0.72, 1.52, d * 0.78, BRICK_DARK),
  ];
  if (lit) {
    out.push(
      box(0, 0.21, 0.05, 0.34, 0.08, 0.16, '#e04f26', true),
      box(-0.07, 0.29, 0.04, 0.16, 0.22, 0.12, FLAME_OUT, true),
      box(0.05, 0.31, 0.06, 0.14, 0.26, 0.1, FLAME_CORE, true),
    );
  }
  return out;
}

function woodstoveParts(w: number, d: number, lit: boolean): PropPart[] {
  const out: PropPart[] = [
    // Concrete hearth pad + 4 cast-iron legs.
    box(0, 0, 0, w + 0.22, 0.05, d + 0.24, '#8d8880'),
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => box(sx * (w * 0.36), 0.05, sz * (d * 0.32), 0.07, 0.2, 0.07, IRON_DARK))),
    // Cast-iron firebox body & stepped top plate.
    box(0, 0.25, 0, w, 0.56, d, IRON),
    box(0, 0.81, 0, w + 0.06, 0.05, d + 0.06, IRON_DARK),
    // Door frame + brass latch.
    box(0, 0.33, d / 2 + 0.012, w * 0.68, 0.4, 0.03, IRON_DARK),
    box(w * 0.26, 0.52, d / 2 + 0.035, 0.04, 0.08, 0.03, '#c9a64c'),
    // Tall black insulated stovepipe flue rising straight up to ceiling.
    cyl(0, 0.86, -d * 0.14, 0.15, 1.89, IRON_DARK),
    cyl(0, 1.65, -d * 0.14, 0.19, 0.05, IRON),
  ];
  if (lit) {
    out.push(box(0, 0.4, d / 2 + 0.03, w * 0.46, 0.24, 0.014, FLAME_OUT, true), box(0, 0.43, d / 2 + 0.034, w * 0.26, 0.14, 0.012, FLAME_CORE, true));
  } else {
    out.push(box(0, 0.4, d / 2 + 0.03, w * 0.46, 0.24, 0.014, '#3e3d39'));
  }
  return out;
}

function brazierParts(lit: boolean): PropPart[] {
  const out: PropPart[] = [cyl(0, 0, 0, 0.34, 0.06, IRON_DARK), cyl(0, 0.06, 0, 0.08, 0.46, IRON), cyl(0, 0.52, 0, 0.52, 0.18, IRON_DARK, 1.2)];
  if (lit) {
    out.push(cyl(0, 0.68, 0, 0.42, 0.05, '#c93c1e'), { s: 'ball', x: 0, y: 0.72, z: 0, w: 0.28, h: 0.26, d: 0.28, c: FLAME_OUT, glow: true });
    out.push({ s: 'ball', x: 0, y: 0.78, z: 0, w: 0.16, h: 0.18, d: 0.16, c: FLAME_CORE, glow: true });
  }
  return out;
}

export function buildClimateProp(kind: ClimateKind, w: number, d: number): PropPart[] {
  switch (kind) {
    case 'fireplace':
      return fireplaceParts(w, d, false);
    case 'fireplace-lit':
      return fireplaceParts(w, d, true);
    case 'woodstove':
      return woodstoveParts(w, d, false);
    case 'woodstove-lit':
      return woodstoveParts(w, d, true);
    case 'brazier':
      return brazierParts(false);
    case 'brazier-lit':
      return brazierParts(true);
    case 'radiator': {
      const fins = Math.max(5, Math.round(w / 0.12));
      const out: PropPart[] = [
        box(0, 0.08, 0, w, 0.52, d * 0.68, ENAMEL),
        // Bottom/top manifold bars & brass TRV valve + copper tail pipe.
        box(0, 0.08, 0, w + 0.04, 0.07, d * 0.85, '#cfd7dc'),
        box(0, 0.55, 0, w + 0.04, 0.07, d * 0.85, '#cfd7dc'),
        cyl(w / 2 + 0.05, 0.52, 0, 0.06, 0.12, '#c9a64c'),
        cyl(w / 2 + 0.05, -0.14, 0, 0.036, 0.68, COPPER),
        cyl(-w / 2 - 0.04, -0.14, 0, 0.036, 0.24, COPPER),
      ];
      for (let i = 0; i < fins; i++) {
        const fx = ((i + 0.5) / fins - 0.5) * (w - 0.06);
        out.push(box(fx, 0.1, 0.02, 0.055, 0.48, d, '#f2f5f7'));
      }
      return out;
    }
    case 'thermostat':
      return [
        box(0, 0, 0, w, 0.14, d, '#f0f3f5'),
        box(0, 0.03, d / 2 + 0.008, w * 0.64, 0.07, 0.012, '#82d4c8', true),
        box(w * 0.34, 0.03, d / 2 + 0.01, 0.025, 0.025, 0.012, '#4a555e'),
      ];
    case 'space-heater':
    case 'space-heater-on': {
      const on = kind === 'space-heater-on';
      return [
        box(0, 0, 0, w, 0.04, d, IRON_DARK),
        box(0, 0.04, 0, w * 0.92, 0.46, d * 0.82, '#e2e6e9'),
        box(0, 0.12, d * 0.41, w * 0.72, 0.26, 0.02, IRON_DARK),
        ...[-0.08, 0, 0.08].map((off) => box(off * w * 2.5, 0.15, d * 0.425, w * 0.12, 0.2, 0.012, on ? '#ff8438' : '#555b61', on)),
        box(0, 0.42, d * 0.42, 0.06, 0.03, 0.015, on ? '#5ad47b' : '#6c7278', on),
      ];
    }
    case 'window-ac':
      return [
        box(0, 0, 0, w, 0.38, d, '#e4e8ec'),
        box(-w * 0.14, 0.08, d / 2 + 0.01, w * 0.56, 0.22, 0.02, '#929ca3'),
        ...[-0.05, 0, 0.05].map((dy) => box(-w * 0.14, 0.19 + dy, d / 2 + 0.022, w * 0.52, 0.018, 0.01, '#515a61')),
        box(w * 0.3, 0.09, d / 2 + 0.012, w * 0.22, 0.2, 0.02, '#cfd6db'),
        box(w * 0.3, 0.21, d / 2 + 0.024, 0.08, 0.05, 0.01, '#5ad4c8', true),
      ];
    case 'ac-condenser':
      return [
        box(0, 0, 0, w + 0.12, 0.06, d + 0.12, '#9c9b94'),
        box(0, 0.06, 0, w, 0.66, d, '#c8ced2'),
        box(0, 0.72, 0, w + 0.03, 0.04, d + 0.03, '#aeb6bc'),
        // Front circular fan grille + inner blades.
        cyl(0, 0.22, d / 2 + 0.01, 0.44, 0.03, IRON_DARK),
        box(0, 0.37, d / 2 + 0.025, 0.34, 0.04, 0.016, '#50565c'),
        box(0, 0.37, d / 2 + 0.025, 0.04, 0.34, 0.016, '#50565c'),
        // Insulated copper refrigerant lines entering wall.
        cyl(w * 0.32, 0.18, -d / 2 - 0.06, 0.045, 0.38, COPPER),
        cyl(w * 0.4, 0.18, -d / 2 - 0.06, 0.055, 0.38, '#4a4f54'),
      ];
    case 'air-duct':
      return [box(0, 0, 0, w, 0.22, d, ALUM), ...[-0.05, 0, 0.05].map((dy) => box(0, 0.11 + dy, d / 2 + 0.008, w - 0.06, 0.018, 0.012, '#4d545a'))];
    case 'env-climate':
      return [
        box(0, 0, 0, w, 0.66, d, '#cbd5dd'),
        box(0, 0.04, d / 2 + 0.008, w - 0.08, 0.58, 0.016, '#394654'),
        box(0, 0.16, d / 2 + 0.02, w - 0.16, 0.28, 0.012, '#5ad6f0', true),
        box(0, 0.5, d / 2 + 0.02, w * 0.5, 0.04, 0.012, '#91f0d8', true),
      ];
  }
}

/**
 * Exterior chimney stack (with crown cap & twin terracotta pots) and optional side-mounted HVAC AC condenser unit,
 * merged straight into building geometry so quadrant batching keeps zero extra draw calls.
 */
export function buildingClimateParts(
  w: number,
  d: number,
  roofH: number,
  hasChimney: boolean,
  hasAc: boolean,
): { parts: PropPart[]; chimneyTop?: { x: number; y: number; z: number } } {
  const parts: PropPart[] = [];
  let chimneyTop: { x: number; y: number; z: number } | undefined;
  if (hasChimney && roofH >= 2.8 && w >= 2.8 && d >= 2.8) {
    const cx = -w * 0.28;
    const cz = -d * 0.16;
    const base = Math.max(0, roofH - 0.25);
    const top = roofH + 1.45;
    parts.push(
      box(cx, base, cz, 0.92, top - base, 0.72, BRICK),
      box(cx, top, cz, 1.06, 0.12, 0.86, '#cfc7b8'),
      cyl(cx - 0.2, top + 0.12, cz, 0.22, 0.34, '#b8684f', 0.82),
      cyl(cx + 0.2, top + 0.12, cz, 0.22, 0.34, '#b8684f', 0.82),
    );
    chimneyTop = { x: cx, y: top + 0.46, z: cz };
  }
  if (hasAc && roofH >= 2.6 && w >= 2.8 && d >= 2.8) {
    const ax = -w / 2 - 0.34;
    const az = d * 0.12;
    parts.push(
      box(ax, 0, az, 0.56, 0.06, 0.82, '#9c9b94'),
      box(ax, 0.06, az, 0.46, 0.64, 0.72, '#c8ced2'),
      box(ax, 0.7, az, 0.5, 0.04, 0.76, '#aeb6bc'),
      box(ax - 0.23, 0.2, az, 0.03, 0.38, 0.38, IRON_DARK),
      box(ax + 0.26, 0.24, az + 0.2, 0.12, 0.32, 0.08, COPPER),
    );
  }
  return chimneyTop ? { parts, chimneyTop } : { parts };
}
