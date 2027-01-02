import type { WorldKitId } from '@lifesim/bundled';
import { bit, shade, type PropColors, type PropKind, type PropPart } from './prop-parts';

export type PropEra = 'primitive' | 'medieval' | 'industrial' | 'arcane' | 'modern' | 'scifi';

const eraBox = (x: number, y: number, z: number, w: number, h: number, d: number, c: string, glow?: boolean): PropPart => ({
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

const eraCyl = (x: number, y: number, z: number, diam: number, h: number, c: string, taper = 1, glow?: boolean): PropPart => ({
  s: 'cyl',
  x,
  y,
  z,
  w: diam,
  h,
  d: diam,
  c,
  taper,
  ...(glow ? { glow: true } : {}),
});

const eraBall = (x: number, y: number, z: number, diam: number, c: string, squash = 1, glow?: boolean): PropPart => ({
  s: 'ball',
  x,
  y,
  z,
  w: diam,
  h: diam * squash,
  d: diam,
  c,
  ...(glow ? { glow: true } : {}),
});

const eraLegs = (w: number, d: number, h: number, c: string, t = 0.06): PropPart[] =>
  [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ].map(([sx, sz]) => eraBox(sx * (w / 2 - t * 0.9), 0, sz * (d / 2 - t * 0.9), t, h, t, c));

/** Map any WorldKitId (or 'modern' / undefined) to its prop visual era family. */
export function propEraForKit(kit?: WorldKitId | string | null): PropEra {
  if (!kit || kit === 'modern' || kit === 'solarpunk') return 'modern';
  if (kit === 'primitive') return 'primitive';
  if (kit === 'medieval' || kit === 'fey' || kit === 'ruined') return 'medieval';
  if (kit === 'industrial' || kit === 'steampunk') return 'industrial';
  if (kit === 'arcane') return 'arcane';
  if (kit === 'sci-fi' || kit === 'station' || kit === 'alien' || kit === 'otherworld' || kit === 'lunar' || kit === 'martian') return 'scifi';
  return 'modern';
}

/**
 * Era-styled hinged door leaf with its hinge pinned at `x = 0` (`x ∈ [0, w]`, thickness `0.06` centered at `z = 0`).
 * Both 3D `StreetScene` and interior `Room3D` rotate this pivot group smoothly inward/outward.
 */
export function buildDoorLeafParts(w: number, h: number, era: PropEra, accent: string, trim: string): PropPart[] {
  const leafW = Math.max(0.45, w - 0.04);
  const leafH = Math.max(1.4, h - 0.04);
  const cx = leafW / 2;
  const parts: PropPart[] = [];
  if (era === 'primitive') {
    const timber = '#6b472a';
    const hide = '#8b6340';
    parts.push(
      eraBox(cx, 0.02, 0, leafW, leafH, 0.065, timber),
      eraBox(cx, 0.25, 0.036, leafW - 0.14, leafH - 0.5, 0.014, hide),
      eraBox(cx, 0.36, 0.044, leafW - 0.04, 0.08, 0.018, '#4a301c'),
      eraBox(cx, leafH - 0.38, 0.044, leafW - 0.04, 0.08, 0.018, '#4a301c'),
      eraBox(leafW - 0.14, 0.96, 0.055, 0.05, 0.16, 0.04, '#b8a07a'),
    );
    return parts;
  }
  if (era === 'medieval') {
    const oak = '#5c3c24';
    const iron = '#33363b';
    parts.push(
      eraBox(cx, 0.02, 0, leafW, leafH, 0.065, oak),
      eraBox(cx, 0.28, 0.036, leafW - 0.06, 0.06, 0.016, iron),
      eraBox(cx, leafH - 0.34, 0.036, leafW - 0.06, 0.06, 0.016, iron),
      eraBox(cx, 0.28, -0.036, leafW - 0.06, 0.06, 0.016, iron),
      eraBox(cx, leafH - 0.34, -0.036, leafW - 0.06, 0.06, 0.016, iron),
      eraBox(leafW - 0.16, 0.96, 0.055, 0.06, 0.14, 0.04, iron),
      eraBox(leafW - 0.16, 0.96, -0.055, 0.06, 0.14, 0.04, iron),
    );
    return parts;
  }
  if (era === 'industrial') {
    const wood = accent || '#6e4730';
    parts.push(
      eraBox(cx, 0.02, 0, leafW, leafH, 0.06, wood),
      eraBox(cx, 1.1, 0.033, leafW - 0.22, 0.68, 0.012, '#4a3122'),
      eraBox(cx, 0.2, 0.033, leafW - 0.22, 0.68, 0.012, '#4a3122'),
      eraBox(cx, 1.1, -0.033, leafW - 0.22, 0.68, 0.012, '#4a3122'),
      eraBox(cx, 0.2, -0.033, leafW - 0.22, 0.68, 0.012, '#4a3122'),
      eraBall(leafW - 0.12, 0.96, 0.055, 0.08, '#c9973e'),
      eraBall(leafW - 0.12, 0.96, -0.055, 0.08, '#c9973e'),
    );
    return parts;
  }
  if (era === 'arcane') {
    parts.push(
      eraBox(cx, 0.02, 0, leafW, leafH, 0.065, '#3b2f4f'),
      eraBox(cx, 0.22, 0.035, leafW - 0.2, leafH - 0.44, 0.014, '#291f38'),
      eraBox(cx, 0.22, -0.035, leafW - 0.2, leafH - 0.44, 0.014, '#291f38'),
      eraBox(cx, 1.05, 0.044, leafW * 0.45, 0.04, 0.01, '#67e8f9', true),
      eraBall(leafW - 0.14, 0.96, 0.055, 0.08, '#ca8a04'),
      eraBall(leafW - 0.14, 0.96, -0.055, 0.08, '#ca8a04'),
    );
    return parts;
  }
  if (era === 'scifi') {
    parts.push(
      eraBox(cx, 0.02, 0, leafW, leafH, 0.065, '#4b5563'),
      eraBox(cx, 0.14, 0.035, leafW - 0.18, leafH - 0.28, 0.012, '#64748b'),
      eraBox(cx, 0.14, -0.035, leafW - 0.18, leafH - 0.28, 0.012, '#64748b'),
      eraBox(cx, 1.32, 0.044, leafW * 0.56, 0.34, 0.012, '#7dd3fc', true),
      eraBox(leafW - 0.14, 0.98, 0.05, 0.08, 0.18, 0.025, '#38bdf8', true),
    );
    return parts;
  }
  // modern / solarpunk
  return [
    eraBox(cx, 0.02, 0, leafW, leafH, 0.055, accent),
    // Glass in a frame above, a panel of its own wood below.
    ...[0.03, -0.03].flatMap((z) => [
      eraBox(cx, 1.08, z, leafW - 0.2, 0.8, 0.01, trim),
      eraBox(cx, 1.14, z * 1.25, leafW - 0.32, 0.68, 0.01, '#8fb0bd'),
      eraBox(cx, 0.2, z, leafW - 0.24, 0.7, 0.01, shade(accent, -0.16)),
      eraBox(cx, 0.28, z * 1.25, leafW - 0.4, 0.54, 0.01, shade(accent, 0.08)),
    ]),
    eraBall(leafW - 0.12, 0.96, 0.052, 0.075, '#e3bd5b'),
    eraBall(leafW - 0.12, 0.96, -0.052, 0.075, '#e3bd5b'),
  ];
}

/**
 * Era-authentic geometry override for the ~20 props that otherwise default to modern electronics or plumbing.
 * Returns `null` for `modern` / unaffected props so `prop-parts.ts` keeps its standard shapes.
 */
export function eraPropOverride(kind: PropKind, w: number, d: number, colors: PropColors, era: PropEra): PropPart[] | null {
  if (era === 'modern') return null;
  const { wood, woodDark, accent, trim } = colors;
  const iron = '#3b3e42';
  const brass = '#c4943a';
  const copper = '#b86b3e';
  const stone = '#9c968b';
  const clay = '#b06d49';
  const alloy = '#9aa7b4';
  const holo = '#67e8f9';

  switch (kind) {
    case 'desk': {
      if (era === 'primitive') {
        return [
          ...eraLegs(w, d, 0.68, '#5a3d24', 0.09),
          eraBox(0, 0.68, 0, w, 0.07, d, '#7a5433'),
          ...bit('papers.1', eraBox(-w * 0.22, 0.75, -d * 0.1, 0.34, 0.04, 0.24, '#d9cdb8')),
          ...bit('tool.1', eraBox(w * 0.22, 0.75, d * 0.08, 0.18, 0.05, 0.04, '#e5dcc8')),
          ...bit('mug.1', eraCyl(w * 0.26, 0.75, -d * 0.18, 0.12, 0.13, clay)),
        ];
      }
      if (era === 'medieval') {
        return [
          ...eraLegs(w, d, 0.7, woodDark, 0.07),
          eraBox(0, 0.7, 0, w, 0.06, d, wood),
          ...bit('papers.1', eraBox(-0.1, 0.76, 0.04, 0.42, 0.02, 0.28, '#f0e2be')),
          ...bit('jar.1', eraCyl(w * 0.26, 0.76, -d * 0.18, 0.08, 0.08, iron), eraCyl(w * 0.26, 0.84, -d * 0.18, 0.02, 0.18, '#f5efe0')),
          ...bit(
            'candle.1',
            eraCyl(-w * 0.3, 0.76, -d * 0.18, 0.08, 0.16, '#efe6d0'),
            eraBall(-w * 0.3, 0.96, -d * 0.18, 0.065, '#f6b84c', 1.3, true),
          ),
        ];
      }
      if (era === 'industrial') {
        return [
          ...eraLegs(w, d, 0.7, woodDark, 0.07),
          eraBox(0, 0.7, 0, w, 0.055, d, '#6f4b2f'),
          eraBox(w / 2 - 0.24, 0.12, 0, 0.4, 0.58, d - 0.08, '#5a3c25'),
          eraBox(w / 2 - 0.24, 0.42, d / 2 - 0.03, 0.12, 0.03, 0.03, brass),
          // Open ledger book
          ...bit('book.1', eraBox(-0.12, 0.755, 0.06, 0.46, 0.04, 0.3, '#f3ebd6'), eraBox(-0.12, 0.795, 0.06, 0.03, 0.012, 0.3, '#5c3c24')),
          // Brass banker's lamp with emerald green shade
          ...bit(
            'lamp.1',
            eraCyl(w * 0.26, 0.755, -d * 0.18, 0.14, 0.04, brass),
            eraCyl(w * 0.26, 0.795, -d * 0.18, 0.035, 0.28, brass),
            eraBox(w * 0.26, 1.04, -d * 0.15, 0.24, 0.1, 0.14, '#2d6a4f', true),
          ),
          // Brass inkstand
          ...bit('jar.1', eraCyl(-w * 0.32, 0.755, -d * 0.16, 0.09, 0.06, brass)),
        ];
      }
      if (era === 'arcane') {
        return [
          ...eraLegs(w, d, 0.7, '#3f304f', 0.075),
          eraBox(0, 0.7, 0, w, 0.06, d, '#57436b'),
          ...bit('book.1', eraBox(-0.12, 0.76, 0.05, 0.42, 0.07, 0.3, '#6d28d9'), eraBox(-0.12, 0.83, 0.05, 0.36, 0.015, 0.24, '#fef3c7')),
          ...bit('ornament.1', eraCyl(w * 0.26, 0.76, -d * 0.18, 0.1, 0.12, '#ca8a04'), eraBall(w * 0.26, 0.94, -d * 0.18, 0.12, '#38bdf8', 1, true)),
        ];
      }
      // scifi
      return [
        ...eraLegs(w, d, 0.7, '#334155', 0.065),
        eraBox(0, 0.7, 0, w, 0.05, d, alloy),
        eraBox(0, 0.75, -d * 0.16, w * 0.62, 0.04, 0.18, '#475569'),
        eraBox(0, 0.86, -d * 0.16, w * 0.56, 0.3, 0.02, holo, true),
        ...bit('keyboard.1', eraBox(-w * 0.28, 0.75, d * 0.16, 0.28, 0.015, 0.14, '#38bdf8', true)),
      ];
    }

    case 'tv': {
      if (era === 'primitive') {
        return [
          eraBox(0, 0, 0, w * 0.9, 0.42, d, '#6b472a'),
          ...bit('basket.1', eraCyl(-w * 0.2, 0.42, 0, 0.34, 0.44, '#c4a47a'), eraCyl(-w * 0.2, 0.84, 0, 0.36, 0.04, '#5a3d24')),
          eraBox(w * 0.26, 0.42, 0, 0.12, 0.72, 0.12, '#7a5433'),
        ];
      }
      if (era === 'medieval') {
        return [
          eraBox(0, 0, 0, w, 0.52, d, woodDark),
          eraBox(0, 0.52, -d * 0.18, w * 0.86, 0.68, 0.05, '#8c2f35'),
          eraBox(0, 0.58, -d * 0.15, w * 0.72, 0.54, 0.02, '#c89d54'),
          ...bit('candle.1', eraCyl(-w * 0.34, 0.52, 0.06, 0.08, 0.18, '#efe6d0')),
          ...bit('candle.2', eraCyl(w * 0.34, 0.52, 0.06, 0.08, 0.18, '#efe6d0')),
        ];
      }
      if (era === 'industrial') {
        // Mahogany gramophone cabinet with brass horn
        return [
          eraBox(0, 0, 0, w, 0.54, d, '#5c3222'),
          eraBox(-w * 0.2, 0.54, 0, 0.42, 0.14, 0.38, '#3f2216'),
          eraCyl(-w * 0.2, 0.68, 0, 0.3, 0.025, '#262322'),
          eraCyl(w * 0.05, 0.68, -0.04, 0.05, 0.26, brass),
          eraCyl(w * 0.16, 0.9, -0.02, 0.44, 0.34, brass, 0.32),
        ];
      }
      if (era === 'arcane') {
        return [
          eraBox(0, 0, 0, w * 0.85, 0.56, d, '#3b2f4f'),
          ...bit('ornament.1', eraCyl(0, 0.56, 0, 0.28, 0.14, brass, 0.7), eraBall(0, 0.86, 0, 0.38, '#38bdf8', 1, true)),
        ];
      }
      // scifi holo-projector credenza
      return [
        eraBox(0, 0, 0, w, 0.42, d, '#334155'),
        eraCyl(0, 0.42, 0, 0.32, 0.08, alloy),
        eraBox(0, 0.56, 0, Math.min(w * 0.88, 1.18), 0.64, 0.02, holo, true),
      ];
    }

    case 'stove': {
      if (era === 'primitive') {
        return [
          eraCyl(0, 0, 0, Math.min(w, d) * 0.96, 0.18, stone),
          eraCyl(0, 0.16, 0, Math.min(w, d) * 0.58, 0.08, '#ea580c', 0.8, true),
          eraCyl(0, 0.22, 0, Math.min(w, d) * 0.48, 0.28, clay, 0.85),
          eraBox(-w * 0.38, 0, 0, 0.08, 0.68, 0.08, '#5a3d24'),
          eraBox(w * 0.38, 0, 0, 0.08, 0.68, 0.08, '#5a3d24'),
          eraBox(0, 0.6, 0, w * 0.82, 0.06, 0.06, '#5a3d24'),
        ];
      }
      if (era === 'medieval') {
        return [
          eraBox(0, 0, 0, w, 0.92, d, stone),
          eraBox(0, 0.14, d / 2 - 0.02, w * 0.62, 0.42, 0.04, '#2a1f18'),
          eraBall(0, 0.24, d / 2 - 0.04, 0.22, '#ea580c', 0.65, true),
          ...bit('pot.1', eraCyl(0, 0.92, 0, Math.min(w, d) * 0.55, 0.32, iron, 0.9)),
          eraBox(0, 0.92, -d * 0.28, w * 0.42, 1.3, d * 0.36, '#7a746c'),
        ];
      }
      if (era === 'industrial') {
        // Cast-iron coal range with brass kettle and vertical stovepipe
        return [
          eraBox(0, 0, 0, w, 0.88, d, '#252629'),
          eraBox(0, 0.16, d / 2, w - 0.12, 0.42, 0.03, '#3b3d42'),
          eraBox(0, 0.62, d / 2 + 0.02, w - 0.16, 0.04, 0.04, brass),
          ...bit('pot.1', eraCyl(-w * 0.22, 0.88, 0.04, 0.24, 0.2, copper, 0.82)),
          ...bit('pot.2', eraCyl(w * 0.22, 0.88, 0.04, 0.22, 0.16, iron)),
          eraCyl(0, 0.88, -d * 0.32, 0.2, 1.45, '#2f3136'),
        ];
      }
      if (era === 'arcane') {
        return [
          eraBox(0, 0, 0, w, 0.84, d, '#645e75'),
          eraCyl(0, 0.84, 0, Math.min(w, d) * 0.62, 0.26, '#38bdf8', 0.75, true),
          eraCyl(0, 0.96, 0, Math.min(w, d) * 0.48, 0.22, copper, 0.9),
        ];
      }
      // scifi synthesiser
      return [
        eraBox(0, 0, 0, w, 0.9, d, '#334155'),
        eraBox(0, 0.9, 0, w - 0.04, 0.04, d - 0.04, alloy),
        eraCyl(0, 0.94, 0, w * 0.46, 0.02, holo, 1, true),
        eraBox(0, 1.45, -d * 0.26, w * 0.75, 0.1, d * 0.42, '#475569'),
      ];
    }

    case 'fridge': {
      if (era === 'primitive') {
        return [
          eraCyl(-w * 0.22, 0, 0, Math.min(w * 0.48, d * 0.75), 0.72, clay, 0.82),
          eraCyl(w * 0.22, 0, 0.04, Math.min(w * 0.46, d * 0.7), 0.56, '#9c7852', 0.95),
          eraBox(0, 0.72, -d * 0.1, w * 0.36, 0.05, d * 0.36, '#6b472a'),
        ];
      }
      if (era === 'medieval') {
        return [
          eraBox(0, 0, 0, w, 1.56, d, woodDark),
          eraBox(0, 0.1, d / 2, w - 0.08, 1.36, 0.03, wood),
          eraBox(0, 0.42, d / 2 + 0.02, w - 0.04, 0.06, 0.02, iron),
          eraBox(0, 1.12, d / 2 + 0.02, w - 0.04, 0.06, 0.02, iron),
          eraBox(w * 0.3, 0.78, d / 2 + 0.03, 0.06, 0.12, 0.03, iron),
        ];
      }
      if (era === 'industrial') {
        // Timber-and-zinc icebox with brass latches
        return [
          eraBox(0, 0, 0, w, 1.62, d, '#7a5433'),
          eraBox(0, 0.08, d / 2, w - 0.06, 0.92, 0.03, '#8d6440'),
          eraBox(0, 1.06, d / 2, w - 0.06, 0.48, 0.03, '#8d6440'),
          eraBox(-w * 0.32, 0.6, d / 2 + 0.025, 0.06, 0.16, 0.03, brass),
          eraBox(-w * 0.32, 1.24, d / 2 + 0.025, 0.06, 0.16, 0.03, brass),
          eraBox(0, 1.62, 0, w + 0.04, 0.06, d + 0.04, '#5a3d24'),
        ];
      }
      if (era === 'arcane') {
        return [
          eraBox(0, 0, 0, w, 1.65, d, '#4b445f'),
          eraBox(0, 0.12, d / 2, w - 0.1, 1.4, 0.03, '#bae6fd', true),
          eraBox(0, 1.65, 0, w + 0.04, 0.08, d + 0.04, brass),
        ];
      }
      // scifi cryo-locker
      return [
        eraBox(0, 0, 0, w, 1.84, d, '#475569'),
        eraBox(0, 0.08, d / 2, w - 0.06, 1.66, 0.03, alloy),
        eraBox(w * 0.28, 0.9, d / 2 + 0.025, 0.06, 0.52, 0.02, holo, true),
      ];
    }

    case 'sink': {
      if (era === 'primitive') {
        return [
          eraBox(0, 0, 0, w, 0.68, d, stone),
          eraCyl(0, 0.68, 0, Math.min(w, d) * 0.78, 0.18, '#7a746c'),
          eraCyl(0, 0.8, 0, Math.min(w, d) * 0.58, 0.04, '#5a8fa8'),
          ...bit('jar.1', eraCyl(w * 0.28, 0.68, -d * 0.2, 0.18, 0.28, clay, 0.75)),
        ];
      }
      if (era === 'medieval') {
        return [
          ...eraLegs(w, d, 0.74, woodDark, 0.06),
          eraBox(0, 0.74, 0, w, 0.06, d, wood),
          eraCyl(0, 0.8, 0, Math.min(w, d) * 0.72, 0.16, copper, 1.25),
          eraCyl(0, 0.08, 0, Math.min(w, d) * 0.55, 0.34, '#6b472a'),
        ];
      }
      if (era === 'industrial') {
        // Belfast ceramic trough sink + brass hand-pump tap
        return [
          ...eraLegs(w, d, 0.68, iron, 0.06),
          eraBox(0, 0.68, 0, w, 0.22, d, '#ece6dc'),
          eraBox(0, 0.89, 0, w - 0.14, 0.02, d - 0.14, '#8fa5b5'),
          eraCyl(0, 0.9, -d * 0.32, 0.08, 0.34, brass),
          eraBox(0.14, 1.12, -d * 0.32, 0.24, 0.04, 0.04, brass),
        ];
      }
      if (era === 'arcane') {
        return [
          eraBox(0, 0, 0, w, 0.76, d, '#d9d4c7'),
          eraCyl(0, 0.76, 0, Math.min(w, d) * 0.74, 0.14, '#7dd3fc', 1.1, true),
          eraCyl(0, 0.9, -d * 0.3, 0.07, 0.28, brass),
        ];
      }
      // scifi washbay
      return [
        eraBox(0, 0, 0, w, 0.82, d, '#334155'),
        eraBox(0, 0.82, 0, w + 0.02, 0.06, d + 0.02, alloy),
        eraCyl(0, 0.88, -d * 0.28, 0.06, 0.24, holo, 1, true),
      ];
    }

    case 'toilet': {
      if (era === 'primitive' || era === 'medieval') {
        return [eraBox(0, 0, 0, w * 0.9, 0.44, d * 0.86, woodDark), eraCyl(0, 0.44, 0.02, Math.min(w, d) * 0.62, 0.05, '#3b281c')];
      }
      if (era === 'industrial') {
        // Pull-chain high-tank cistern
        return [
          eraCyl(0, 0, 0.08, w * 0.58, 0.38, '#efeae0', 1.3),
          eraBox(0, 0.38, 0.08, w * 0.78, 0.05, d * 0.58, woodDark),
          eraCyl(0, 0.38, -d / 2 + 0.08, 0.06, 1.35, brass),
          eraBox(0, 1.72, -d / 2 + 0.1, w * 0.84, 0.36, 0.2, woodDark),
        ];
      }
      if (era === 'arcane') {
        return [eraCyl(0, 0, 0, w * 0.7, 0.42, '#d9d4c7', 1.2), eraBox(0, 0.42, -d * 0.18, w * 0.65, 0.36, 0.16, '#8e8a7f')];
      }
      return [eraCyl(0, 0, 0, w * 0.74, 0.44, alloy, 1.1), eraBox(0, 0.44, -d * 0.22, w * 0.78, 0.52, 0.18, '#334155')];
    }

    case 'bath':
    case 'shower': {
      const wt = 0.08;
      const innerW = Math.max(0.4, w - wt * 2);
      const innerD = Math.max(0.3, d - wt * 2);
      if (era === 'primitive' || era === 'medieval') {
        return [
          // Hollow wooden soaking tub floor & 4 stave walls (y = 0..0.56)
          eraBox(0, 0, 0, w, 0.08, d, '#7a5433'),
          eraBox(0, 0.08, -d / 2 + wt / 2, w, 0.48, wt, '#7a5433'),
          eraBox(0, 0.08, d / 2 - wt / 2, w, 0.48, wt, '#7a5433'),
          eraBox(-w / 2 + wt / 2, 0.08, 0, wt, 0.48, innerD, '#7a5433'),
          eraBox(w / 2 - wt / 2, 0.08, 0, wt, 0.48, innerD, '#7a5433'),
          // Iron hoop rim bands along all 4 outer walls
          eraBox(0, 0.48, -d / 2 + wt / 2, w + 0.02, 0.04, wt + 0.02, iron),
          eraBox(0, 0.48, d / 2 - wt / 2, w + 0.02, 0.04, wt + 0.02, iron),
          eraBox(-w / 2 + wt / 2, 0.48, 0, wt + 0.02, 0.04, innerD + 0.02, iron),
          eraBox(w / 2 - wt / 2, 0.48, 0, wt + 0.02, 0.04, innerD + 0.02, iron),
          // Recessed translucent soaking water inside the cavity
          { ...eraBox(0, 0.39, 0, innerW, 0.02, innerD, '#8fb8c9'), glass: true as const },
        ];
      }
      if (era === 'industrial') {
        if (kind === 'shower') {
          return [
            eraBox(0, 0, 0, w, 0.08, d, copper),
            eraCyl(-w / 2 + 0.14, 0.08, 0, 0.05, 1.92, brass),
            eraBox(-w / 2 + 0.26, 1.98, 0, 0.22, 0.04, 0.16, brass),
          ];
        }
        return [
          eraBox(0, 0, 0, w, 0.08, d, copper),
          eraBox(0, 0.08, -d / 2 + wt / 2, w, 0.48, wt, copper),
          eraBox(0, 0.08, d / 2 - wt / 2, w, 0.48, wt, copper),
          eraBox(-w / 2 + wt / 2, 0.08, 0, wt, 0.48, innerD, copper),
          eraBox(w / 2 - wt / 2, 0.08, 0, wt, 0.48, innerD, copper),
          { ...eraBox(0, 0.39, 0, innerW, 0.02, innerD, '#a9d6e2'), glass: true as const },
          eraCyl(-w / 2 + 0.14, 0.56, 0, 0.05, 0.22, brass),
        ];
      }
      if (era === 'arcane') {
        return [
          eraBox(0, 0, 0, w, 0.08, d, '#d9d4c7'),
          eraBox(0, 0.08, -d / 2 + wt / 2, w, 0.48, wt, '#d9d4c7'),
          eraBox(0, 0.08, d / 2 - wt / 2, w, 0.48, wt, '#d9d4c7'),
          eraBox(-w / 2 + wt / 2, 0.08, 0, wt, 0.48, innerD, '#d9d4c7'),
          eraBox(w / 2 - wt / 2, 0.08, 0, wt, 0.48, innerD, '#d9d4c7'),
          { ...eraBox(0, 0.39, 0, innerW, 0.02, innerD, '#67e8f9', true), glass: true as const },
          eraCyl(-w / 2 + 0.14, 0.56, 0, 0.06, 0.26, brass),
        ];
      }
      // scifi hygiene pod
      return [
        eraBox(0, 0, 0, w, 0.12, d, '#334155'),
        eraBox(0, 0.12, -d / 2 + 0.04, w, 2.05, 0.05, alloy),
        eraBox(0, 1.88, -d * 0.15, w * 0.65, 0.06, d * 0.45, holo, true),
      ];
    }

    case 'vanity': {
      if (era === 'primitive' || era === 'medieval') {
        return [
          eraBox(0, 0, 0, w, 0.74, d, woodDark),
          ...bit('bowl.1', eraCyl(0, 0.74, 0, Math.min(w, d) * 0.58, 0.12, era === 'primitive' ? clay : copper, 1.25)),
        ];
      }
      if (era === 'industrial') {
        return [
          eraBox(0, 0, 0, w, 0.76, d, '#6f4b2f'),
          eraBox(0, 0.76, 0, w + 0.04, 0.06, d + 0.03, '#ece6dc'),
          eraCyl(0, 0.82, -d * 0.3, 0.05, 0.24, brass),
        ];
      }
      if (era === 'arcane') {
        return [eraBox(0, 0, 0, w, 0.76, d, '#57436b'), eraCyl(0, 0.76, 0, Math.min(w, d) * 0.62, 0.12, '#67e8f9', 1.1, true)];
      }
      return [eraBox(0, 0, 0, w, 0.78, d, '#334155'), eraBox(0, 0.78, 0, w + 0.04, 0.05, d + 0.02, alloy)];
    }

    case 'dryer': {
      if (era === 'primitive' || era === 'medieval') {
        return [
          eraBox(0, 0, 0, w, 0.08, d * 0.85, woodDark),
          eraBox(-w * 0.36, 0.08, 0, 0.07, 1.38, 0.07, '#6b472a'),
          eraBox(w * 0.36, 0.08, 0, 0.07, 1.38, 0.07, '#6b472a'),
          eraBox(0, 1.32, 0, w * 0.8, 0.06, 0.06, '#6b472a'),
          eraBox(-w * 0.14, 0.72, 0, w * 0.24, 0.6, 0.04, '#e5dcc8'),
          eraBox(w * 0.16, 0.66, 0, w * 0.24, 0.66, 0.04, '#b4c5d2'),
        ];
      }
      if (era === 'industrial') {
        return [
          eraBox(0, 0, 0, w, 0.9, d, '#4a3d33'),
          eraCyl(0, 0.44, d * 0.32, Math.min(w, d) * 0.64, 0.08, copper),
          eraBox(0, 0.84, -d * 0.24, w * 0.78, 0.22, 0.14, brass),
        ];
      }
      if (era === 'arcane') {
        return [eraBox(0, 0, 0, w, 0.92, d, '#4b445f'), eraCyl(0, 0.46, d / 2, Math.min(w, d) * 0.56, 0.04, '#fbbf24', 1, true)];
      }
      // scifi thermal-air pod
      return [eraBox(0, 0, 0, w, 0.98, d, '#334155'), eraCyl(0, 0.48, d / 2, 0.34, 0.04, '#fbbf24', 1, true)];
    }

    case 'washer': {
      if (era === 'primitive' || era === 'medieval') {
        return [
          eraCyl(0, 0, 0, Math.min(w, d) * 0.86, 0.58, '#7a5433'),
          eraCyl(0, 0.42, 0, Math.min(w, d) * 0.9, 0.04, iron),
          eraBox(0.08, 0.24, 0.02, 0.26, 0.56, 0.04, '#b8a07a'),
        ];
      }
      if (era === 'industrial') {
        return [
          eraCyl(0, 0, 0, Math.min(w, d) * 0.88, 0.84, copper),
          eraBox(0, 0.84, -d * 0.22, w * 0.72, 0.26, 0.16, iron),
          eraBox(w * 0.4, 0.92, -d * 0.22, 0.14, 0.04, 0.04, brass),
        ];
      }
      if (era === 'arcane') {
        return [eraCyl(0, 0, 0, Math.min(w, d) * 0.86, 0.68, '#57436b'), eraCyl(0, 0.66, 0, Math.min(w, d) * 0.72, 0.04, '#67e8f9', 1, true)];
      }
      // scifi ultrasonic pod
      return [eraBox(0, 0, 0, w, 0.92, d, '#334155'), eraCyl(0, 0.42, d / 2, 0.34, 0.04, holo, 1, true)];
    }

    case 'treadmill': {
      if (era === 'primitive') {
        return [
          eraBox(0, 0, 0, w, 0.22, d * 0.62, stone),
          eraBox(-w * 0.34, 0.22, 0, 0.22, 0.22, 0.22, '#7a746c'),
          eraBox(w * 0.34, 0.22, 0, 0.22, 0.22, 0.22, '#7a746c'),
        ];
      }
      if (era === 'medieval') {
        return [eraBox(0, 0, 0, w * 0.7, 0.16, d * 0.7, stone), eraCyl(0, 0.16, 0, 0.26, 1.38, '#7a5433')];
      }
      if (era === 'industrial') {
        // Wooden rowing bench
        return [
          eraBox(0, 0.1, 0, w * 0.46, 0.14, d, '#7a5433'),
          eraBox(0, 0.24, 0.12, 0.34, 0.1, 0.3, '#5a3d24'),
          eraBox(0, 0.24, -d * 0.38, w * 0.56, 0.36, 0.22, iron),
        ];
      }
      if (era === 'arcane') {
        return [eraBox(0, 0, 0, w, 0.18, d, '#4b445f'), eraCyl(0, 0.18, 0, Math.min(w, d) * 0.7, 0.04, '#67e8f9', 1, true)];
      }
      return [
        eraBox(0, 0, 0, w, 0.16, d, '#334155'),
        eraBox(0, 0.16, 0, w - 0.14, 0.02, d - 0.16, holo, true),
        eraBox(0, 1.1, -d / 2 + 0.14, w, 0.22, 0.06, alloy),
      ];
    }

    case 'weights': {
      if (era === 'primitive') {
        return [eraBall(-w * 0.25, 0, 0, 0.32, stone, 0.8), eraBall(w * 0.25, 0, 0, 0.4, '#7a746c', 0.8)];
      }
      if (era === 'medieval' || era === 'industrial') {
        return [
          eraBox(0, 0, 0, w, 0.6, d, woodDark),
          ...bit('dumbbell.1', eraBall(-w * 0.25, 0.6, 0, 0.22, iron)),
          ...bit('dumbbell.2', eraBall(0, 0.6, 0, 0.26, iron)),
          ...bit('dumbbell.3', eraBall(w * 0.25, 0.6, 0, 0.22, iron)),
        ];
      }
      if (era === 'arcane') {
        return [eraBox(0, 0, 0, w, 0.62, d, '#4b445f'), eraBall(0, 0.66, 0, 0.3, '#67e8f9', 1, true)];
      }
      return null;
    }

    case 'floor-lamp': {
      if (era === 'primitive') {
        return [eraCyl(0, 0, 0, 0.28, 0.08, stone), eraCyl(0, 0.08, 0, 0.08, 1.32, '#5a3d24'), eraBall(0, 1.44, 0, 0.2, '#f97316', 1.25, true)];
      }
      if (era === 'medieval') {
        return [
          eraCyl(0, 0, 0, 0.3, 0.06, iron),
          eraCyl(0, 0.06, 0, 0.05, 1.36, iron),
          eraBox(0, 1.4, 0, 0.38, 0.04, 0.04, iron),
          eraCyl(-0.16, 1.44, 0, 0.05, 0.14, '#efe6d0'),
          eraCyl(0.16, 1.44, 0, 0.05, 0.14, '#efe6d0'),
          eraBall(-0.16, 1.61, 0, 0.06, '#f6b84c', 1.25, true),
          eraBall(0.16, 1.61, 0, 0.06, '#f6b84c', 1.25, true),
        ];
      }
      if (era === 'industrial') {
        return [eraCyl(0, 0, 0, 0.3, 0.05, brass), eraCyl(0, 0.05, 0, 0.045, 1.38, brass), eraCyl(0, 1.38, 0, 0.34, 0.22, '#2d6a4f', 0.55, true)];
      }
      if (era === 'arcane') {
        return [eraCyl(0, 0, 0, 0.26, 0.08, '#4b445f'), eraCyl(0, 0.08, 0, 0.05, 1.32, brass), eraBall(0, 1.48, 0, 0.24, '#67e8f9', 1.2, true)];
      }
      return null;
    }

    case 'pendant': {
      if (era === 'primitive') return [eraCyl(0, 0.2, 0, 0.04, 0.55, '#5a3d24'), eraBall(0, 0.08, 0, 0.24, '#f97316', 1, true)];
      if (era === 'medieval')
        return [eraCyl(0, 0.22, 0, 0.03, 0.58, iron), eraCyl(0, 0.14, 0, 0.52, 0.06, iron), eraBall(0, 0.24, 0, 0.12, '#f6b84c', 1.2, true)];
      if (era === 'industrial')
        return [eraCyl(0, 0.22, 0, 0.025, 0.6, brass), eraCyl(0, 0.06, 0, 0.36, 0.18, brass, 0.4), eraBall(0, 0, 0, 0.14, '#fde68a', 1, true)];
      if (era === 'arcane') return [eraCyl(0, 0.22, 0, 0.03, 0.58, brass), eraBall(0, 0.06, 0, 0.22, '#67e8f9', 1.2, true)];
      return null;
    }

    case 'clock': {
      if (era === 'primitive') return [eraCyl(0, 0, 0, 0.32, 0.06, stone), eraBox(0, 0.16, 0.04, 0.04, 0.12, 0.08, '#5a3d24')];
      if (era === 'medieval')
        return [eraBox(0, 0, 0, 0.3, 0.48, 0.06, woodDark), eraCyl(0, 0.3, 0.035, 0.2, 0.012, '#e8dcc0'), eraCyl(0, 0.1, 0.035, 0.08, 0.14, brass)];
      if (era === 'industrial')
        return [eraCyl(0, 0.16, 0, 0.36, 0.06, brass), eraCyl(0, 0.16, 0.034, 0.28, 0.01, '#f7f1e1'), eraBox(0, 0.16, 0.04, 0.02, 0.1, 0.008, iron)];
      if (era === 'arcane') return [eraCyl(0, 0.16, 0, 0.36, 0.05, brass), eraBall(0, 0.16, 0.04, 0.14, '#38bdf8', 1, true)];
      return [eraBox(0, 0, 0, 0.38, 0.24, 0.04, '#334155'), eraBox(0, 0.05, 0.025, 0.32, 0.14, 0.01, holo, true)];
    }

    case 'nightstand': {
      if (era === 'primitive') {
        return [eraBox(0, 0, 0, w, 0.46, d, '#6b472a'), ...bit('lamp.1', eraBall(0.08, 0.46, -0.04, 0.16, '#f97316', 1.1, true))];
      }
      if (era === 'medieval') {
        return [
          eraBox(0, 0, 0, w, 0.5, d, woodDark),
          ...bit('candle.1', eraCyl(0.1, 0.5, -0.05, 0.08, 0.16, '#efe6d0'), eraBall(0.1, 0.69, -0.05, 0.055, '#f6b84c', 1.2, true)),
        ];
      }
      if (era === 'industrial') {
        return [
          eraBox(0, 0, 0, w, 0.5, d, '#6f4b2f'),
          ...bit('lamp.1', eraCyl(0.1, 0.5, -0.05, 0.16, 0.2, brass), eraBall(0.1, 0.72, -0.05, 0.14, '#fde68a', 1, true)),
        ];
      }
      if (era === 'arcane') {
        return [eraBox(0, 0, 0, w, 0.5, d, '#4b445f'), eraBall(0.1, 0.56, -0.05, 0.14, '#67e8f9', 1.1, true)];
      }
      return null;
    }

    case 'cafe-counter':
    case 'shop-counter':
    case 'bar-counter': {
      const base = era === 'scifi' ? '#334155' : kind === 'bar-counter' ? woodDark : wood;
      const top = era === 'scifi' ? alloy : era === 'primitive' ? stone : '#dfd6c7';
      const parts: PropPart[] = [eraBox(0, 0, 0, w, 0.94, d - 0.04, base), eraBox(0, 0.94, 0.02, w + 0.06, 0.06, d + 0.06, top)];
      if (era === 'primitive') {
        parts.push(...bit('jar.1', eraCyl(-w * 0.26, 1.0, 0, 0.24, 0.28, clay)), ...bit('jar.2', eraCyl(w * 0.24, 1.0, 0, 0.2, 0.22, '#9c7852')));
      } else if (era === 'medieval') {
        parts.push(
          ...bit('jar.1', eraCyl(-w * 0.28, 1.0, 0, 0.28, 0.26, '#6b472a')),
          ...bit('papers.1', eraBox(w * 0.24, 1.0, 0, 0.36, 0.04, 0.26, '#f0e2be')),
          eraCyl(w * 0.02, 1.0, -0.06, 0.06, 0.26, brass),
          eraBox(w * 0.02, 1.24, -0.06, 0.28, 0.03, 0.03, brass),
        );
      } else if (era === 'industrial') {
        // Brass steam urn + mechanical brass cash register
        parts.push(
          eraCyl(-w * 0.28, 1.0, -0.04, 0.28, 0.42, brass, 0.85),
          eraBox(w * 0.22, 1.0, 0, 0.38, 0.28, 0.32, brass),
          eraBox(w * 0.22, 1.28, -0.06, 0.24, 0.12, 0.04, '#ece6dc'),
        );
      } else if (era === 'arcane') {
        parts.push(eraBall(-w * 0.26, 1.08, 0, 0.22, '#38bdf8', 1.1, true), ...bit('book.1', eraBox(w * 0.22, 1.0, 0, 0.36, 0.06, 0.26, '#6d28d9')));
      } else {
        // scifi
        parts.push(eraBox(w * 0.22, 1.0, 0, 0.34, 0.26, 0.04, holo, true), eraCyl(-w * 0.28, 1.0, 0, 0.26, 0.38, alloy));
      }
      return parts;
    }

    case 'bed': {
      if (era !== 'primitive') return null;
      const frame = '#5a3d24';
      const reed = '#c4a878';
      const hide = '#8b5a3c';
      const fur = '#d9c5a0';
      return [
        eraBox(-w * 0.44, 0, 0, 0.1, 0.2, d * 0.94, frame),
        eraBox(w * 0.44, 0, 0, 0.1, 0.2, d * 0.94, frame),
        eraBox(0, 0.06, -d * 0.44, w * 0.96, 0.14, 0.1, frame),
        eraBox(0, 0.06, d * 0.44, w * 0.96, 0.14, 0.1, frame),
        eraBox(0, 0.08, 0, w * 0.86, 0.14, d * 0.86, reed),
        eraBox(0, 0.22, d * 0.12, w * 0.82, 0.1, d * 0.56, hide),
        ...bit('pillow.1', eraBox(0, 0.22, -d * 0.3, w * 0.68, 0.13, d * 0.2, fur)),
      ];
    }

    case 'sofa': {
      if (era !== 'primitive') return null;
      const log = '#5a3d24';
      const timber = '#7a5433';
      const hide = '#9c6b43';
      return [
        eraCyl(-w * 0.36, 0, 0, Math.min(0.28, d * 0.45), 0.32, log),
        eraCyl(w * 0.36, 0, 0, Math.min(0.28, d * 0.45), 0.32, log),
        eraBox(0, 0.3, 0, w * 0.96, 0.1, d * 0.82, timber),
        eraBox(0, 0.38, -d * 0.02, w * 0.82, 0.06, d * 0.68, hide),
        eraCyl(-w * 0.42, 0.36, -d * 0.3, 0.1, 0.48, log),
        eraCyl(w * 0.42, 0.36, -d * 0.3, 0.1, 0.48, log),
        eraBox(0, 0.66, -d * 0.3, w * 0.94, 0.14, 0.1, timber),
      ];
    }

    case 'armchair': {
      if (era !== 'primitive') return null;
      const stump = '#6b472a';
      const hide = '#9c6b43';
      const rail = '#5a3d24';
      return [
        eraCyl(0, 0, 0, Math.min(w, d) * 0.78, 0.38, stump, 0.92),
        eraCyl(0, 0.38, 0, Math.min(w, d) * 0.7, 0.06, hide),
        eraCyl(-w * 0.28, 0.36, -d * 0.24, 0.09, 0.42, rail),
        eraCyl(w * 0.28, 0.36, -d * 0.24, 0.09, 0.42, rail),
        eraBox(0, 0.66, -d * 0.24, w * 0.68, 0.12, 0.08, rail),
      ];
    }

    case 'wardrobe': {
      if (era !== 'primitive') return null;
      const pole = '#5a3d24';
      return [
        eraBox(0, 0, 0, w * 0.94, 0.06, d * 0.84, '#7a5433'),
        eraCyl(-w * 0.4, 0.06, 0, 0.1, 1.56, pole),
        eraCyl(w * 0.4, 0.06, 0, 0.1, 1.56, pole),
        eraBox(0, 1.54, 0, w * 0.92, 0.09, 0.09, pole),
        eraBox(-w * 0.18, 0.62, 0, w * 0.32, 0.9, d * 0.34, '#a67c52'),
        eraBox(w * 0.18, 0.72, 0, w * 0.3, 0.8, d * 0.32, '#8c583a'),
        ...bit('jar.1', eraCyl(-w * 0.22, 0.06, 0.04, 0.28, 0.38, clay, 0.78)),
      ];
    }

    case 'bookcase': {
      if (era !== 'primitive') return null;
      const timber = '#6b472a';
      return [
        eraBox(-w * 0.44, 0, 0, 0.08, 1.38, d * 0.88, timber),
        eraBox(w * 0.44, 0, 0, 0.08, 1.38, d * 0.88, timber),
        eraBox(0, 0.08, 0, w * 0.94, 0.06, d * 0.86, timber),
        eraBox(0, 0.56, 0, w * 0.94, 0.06, d * 0.86, timber),
        eraBox(0, 1.04, 0, w * 0.94, 0.06, d * 0.86, timber),
        ...bit('jar.1', eraCyl(-w * 0.22, 0.14, 0, 0.26, 0.34, clay, 0.8)),
        ...bit('basket.1', eraCyl(w * 0.2, 0.14, 0, 0.28, 0.28, '#c4a878', 1.08)),
        ...bit('jar.2', eraCyl(-w * 0.18, 0.62, 0, 0.22, 0.32, '#9c7852', 0.76)),
        ...bit('box.1', eraBox(w * 0.2, 0.62, 0, 0.32, 0.14, 0.22, '#d9cdb8')),
        ...bit('jar.3', eraCyl(0, 1.1, 0, 0.2, 0.26, clay, 0.82)),
      ];
    }

    case 'coffee-table': {
      if (era !== 'primitive') return null;
      return [
        eraCyl(-w * 0.28, 0, 0, 0.22, 0.28, '#736d64', 0.92),
        eraCyl(w * 0.28, 0, 0, 0.22, 0.28, '#736d64', 0.92),
        eraBox(0, 0.28, 0, w * 0.94, 0.09, d * 0.9, '#8a8378'),
        ...bit('bowl.1', eraCyl(w * 0.16, 0.37, -0.02, 0.2, 0.1, clay, 1.2)),
      ];
    }

    case 'door': {
      const frameC = era === 'primitive' ? '#5a3d24' : era === 'scifi' ? alloy : trim;
      return [
        eraBox(-w / 2 - 0.05, 0, 0, 0.1, 2.12, 0.12, frameC),
        eraBox(w / 2 + 0.05, 0, 0, 0.1, 2.12, 0.12, frameC),
        eraBox(0, 2.06, 0, w + 0.2, 0.1, 0.12, frameC),
        ...buildDoorLeafParts(w, 2.06, era, accent, trim).map((p) => ({ ...p, x: p.x - w / 2 })),
      ];
    }

    default:
      return null;
  }
}
