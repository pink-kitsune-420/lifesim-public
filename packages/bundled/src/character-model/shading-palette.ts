// Artist-grade semi-realistic 2D anime color ramps & colored linework solver.
// Computes undertone-aware skin ramps (highlight -> base -> warm subsurface terminator -> cool ambient core -> AO),
// harmonized hair, iris, and garment ramps, and hue-shifted lineart modulated by ArtStyleRender.

import type { ArtStyleRender } from '@lifesim/images';
import type { SkinUndertoneId } from '../procedural-art';

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface Hsl {
  h: number; // 0..360
  s: number; // 0..1
  l: number; // 0..1
}

export interface SkinRamp {
  highlight: string;
  base: string;
  midShade: string;
  subsurface: string;
  shadowCore: string;
  ao: string;
  blush: string;
  lipTop: string;
  lipBottom: string;
  lipLine: string;
  line: string;
  rim: string;
  sclera: string;
  scleraShadow: string;
}

export interface HairRamp {
  specular: string;
  sheen: string;
  base: string;
  midShade: string;
  deepShade: string;
  line: string;
}

export interface GarmentRamp {
  highlight: string;
  base: string;
  shade: string;
  deepShade: string;
  seam: string;
  line: string;
}

export interface IrisRamp {
  limbal: string;
  darkTop: string;
  mid: string;
  bounceBottom: string;
  pupil: string;
}

export interface CharacterRamps {
  skin: SkinRamp;
  hair: HairRamp;
  iris: IrisRamp;
  top: GarmentRamp;
  topAccent: GarmentRamp;
  bottom: GarmentRamp;
  shoes: GarmentRamp;
}

const clamp255 = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

export function hexToRgb(hex: string): Rgb {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return { r: 210, g: 165, b: 140 };
  const n = parseInt(m[1]!, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  return `#${[clamp255(r), clamp255(g), clamp255(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export function mixHex(a: string, b: string, t: number): string {
  const k = clamp01(t);
  const ra = hexToRgb(a);
  const rb = hexToRgb(b);
  return rgbToHex({
    r: ra.r + (rb.r - ra.r) * k,
    g: ra.g + (rb.g - ra.g) * k,
    b: ra.b + (rb.b - ra.b) * k,
  });
}

export function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: (h / 6) * 360, s, l };
}

export function hslToRgb({ h, s, l }: Hsl): Rgb {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = clamp01(s);
  const ln = clamp01(l);
  if (sn === 0) {
    const v = clamp255(ln * 255);
    return { r: v, g: v, b: v };
  }
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  const hue2rgb = (t: number) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };
  return {
    r: clamp255(hue2rgb(hn + 1 / 3) * 255),
    g: clamp255(hue2rgb(hn) * 255),
    b: clamp255(hue2rgb(hn - 1 / 3) * 255),
  };
}

export function shiftHsl(hex: string, dh: number, ds: number, dl: number): string {
  const hsl = rgbToHsl(hexToRgb(hex));
  return rgbToHex(
    hslToRgb({
      h: hsl.h + dh,
      s: clamp01(hsl.s + ds),
      l: clamp01(hsl.l + dl),
    }),
  );
}

/** Undertone-aware skin shading ramp with warm subsurface terminator and cool ambient shadow core. */
export function buildSkinRamp(baseHex: string, undertone: SkinUndertoneId | string = 'neutral', R: ArtStyleRender, pumpFlush = 0): SkinRamp {
  let base = baseHex;
  if (undertone === 'warm') base = mixHex(baseHex, '#f2b885', 0.14);
  else if (undertone === 'cool') base = mixHex(baseHex, '#ebb0bc', 0.14);
  else if (undertone === 'olive') base = mixHex(baseHex, '#c5b878', 0.15);

  if (pumpFlush > 0.05) {
    base = mixHex(base, '#e8786e', clamp01(pumpFlush * 0.12));
  }

  const baseHsl = rgbToHsl(hexToRgb(base));
  const darkSkinBoost = baseHsl.l < 0.42 ? 0.06 : 0;

  // Highlight shifts slightly warmer/golden and brighter
  const highlight = mixHex(shiftHsl(base, 4, -0.05, 0.09 + darkSkinBoost * 0.5), '#fff6ea', 0.22);
  const midShade = shiftHsl(base, -5, 0.06, -0.085);
  // Warm saturated subsurface scattering band right along the shadow terminator
  const subsurface = mixHex(shiftHsl(base, -9, 0.14, -0.14), '#b8493b', 0.18);
  // Cool ambient bounce shadow core (gives semi-realistic anime volumetric depth)
  const shadowCore = mixHex(shiftHsl(base, -14, -0.04, -0.21), '#4b3b5a', 0.22);
  // Deep occlusion (chin, clavicles, hairline, armpit, knee crease)
  const ao = mixHex(shiftHsl(base, -16, 0.02, -0.32), '#332135', 0.34);

  // Harmonized cheek warmth & lips so both pale and deep skin tones look natural
  const blushTarget = baseHsl.l < 0.45 ? '#b95248' : '#e67570';
  const blush = mixHex(base, blushTarget, 0.42);
  const lipBase = mixHex(base, baseHsl.l < 0.42 ? '#8f4441' : '#c96f6b', 0.52);
  const lipTop = shiftHsl(lipBase, -3, 0.04, -0.08);
  const lipBottom = shiftHsl(lipBase, 2, 0.06, 0.05);
  const lipLine = mixHex(shiftHsl(lipBase, -6, 0.04, -0.22), R.lineColor, 0.35);

  // Hue-shifted colored lineart (warm umber/mahogany tinted by skin, blended with ArtStyle lineColor)
  const skinInk = mixHex(shiftHsl(base, -12, 0.06, -0.38), '#3d2124', 0.38);
  const line = mixHex(skinInk, R.lineColor, R.cel ? 0.55 : 0.34);

  return {
    highlight,
    base,
    midShade,
    subsurface,
    shadowCore,
    ao,
    blush,
    lipTop,
    lipBottom,
    lipLine,
    line,
    rim: R.rimColor,
    sclera: '#fbf8f3',
    scleraShadow: mixHex('#d5cbe0', shadowCore, 0.24),
  };
}

export function buildHairRamp(baseHex: string, R: ArtStyleRender): HairRamp {
  const hsl = rgbToHsl(hexToRgb(baseHex));
  const isVeryDark = hsl.l < 0.16;
  const sheen = isVeryDark ? mixHex(baseHex, '#7e89a8', 0.34) : mixHex(shiftHsl(baseHex, 6, 0.04, 0.18), '#fff5e4', 0.2);
  const specular = mixHex(sheen, '#ffffff', 0.45);
  const midShade = shiftHsl(baseHex, -7, 0.05, isVeryDark ? -0.04 : -0.12);
  const deepShade = mixHex(shiftHsl(baseHex, -12, 0.04, isVeryDark ? -0.08 : -0.24), '#1a1526', 0.28);
  const line = mixHex(deepShade, R.lineColor, 0.45);
  return { specular, sheen, base: baseHex, midShade, deepShade, line };
}

export function buildGarmentRamp(baseHex: string, R: ArtStyleRender): GarmentRamp {
  const highlight = mixHex(shiftHsl(baseHex, 5, -0.04, 0.12), '#fff8ee', 0.14);
  const shade = mixHex(shiftHsl(baseHex, -8, 0.06, -0.13), '#231f33', 0.18);
  const deepShade = mixHex(shiftHsl(baseHex, -12, 0.04, -0.25), '#171422', 0.3);
  const seam = shiftHsl(baseHex, -4, 0.02, -0.18);
  const line = mixHex(deepShade, R.lineColor, 0.48);
  return { highlight, base: baseHex, shade, deepShade, seam, line };
}

export function buildIrisRamp(baseHex: string, R: ArtStyleRender): IrisRamp {
  const darkTop = mixHex(shiftHsl(baseHex, -10, 0.08, -0.22), '#171426', 0.32);
  const limbal = mixHex(darkTop, R.lineColor, 0.45);
  const bounceBottom = mixHex(shiftHsl(baseHex, 10, 0.16, 0.2), '#fff5dc', 0.18);
  const pupil = mixHex(darkTop, '#0d0b14', 0.72);
  return { limbal, darkTop, mid: baseHex, bounceBottom, pupil };
}

export function buildCharacterRamps(
  colors: {
    skin: string;
    hair: string;
    eyeColor: string;
    top: string;
    topAccent: string;
    bottom: string;
    shoes: string;
  },
  undertone: SkinUndertoneId | string | undefined,
  R: ArtStyleRender,
  pumpFlush = 0,
): CharacterRamps {
  return {
    skin: buildSkinRamp(colors.skin, undertone, R, pumpFlush),
    hair: buildHairRamp(colors.hair, R),
    iris: buildIrisRamp(colors.eyeColor, R),
    top: buildGarmentRamp(colors.top, R),
    topAccent: buildGarmentRamp(colors.topAccent, R),
    bottom: buildGarmentRamp(colors.bottom, R),
    shoes: buildGarmentRamp(colors.shoes, R),
  };
}
