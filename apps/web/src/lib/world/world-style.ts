import type { BuiltinRenderStyleId, RenderStyle } from '../rig3d/render-styles';

// What an art style makes of the world: the colours, the pen, the light and the surface everything is painted on.
// Scenery keeps one set of colours, which each style reads in its own way, so a new thing suits every style at once.

/** What a surface looks like up close: flat colour, brush strokes, pigment in water, printed dots or real grain. */
export type WorldFinish = 'flat' | 'brush' | 'wash' | 'dots' | 'grain';

export interface WorldGrade {
  /** 1 leaves colours as strong as they are; 0 is grey. */
  saturation?: number;
  /** 1 leaves light and dark as far apart as they are. */
  contrast?: number;
  /** Added to every colour, from -1 to 1. */
  light?: number;
  /** Above 0 leans toward amber, below 0 toward blue. */
  warmth?: number;
  /** A colour laid over everything, more in the shadows, and how much of it. */
  tint?: readonly [hex: string, amount: number];
}

export interface WorldPen {
  /** One colour for every line, or none for a darker shade of whatever it goes round. */
  color?: string;
  /** How much darker that shade is, 0 to 1. */
  dark: number;
  /** Pixels at the usual zoom. */
  width: number;
}

export interface WorldStyle {
  /** Says which look this is: two styles that look the same share it. */
  key: string;
  finish: WorldFinish;
  /** How strongly the finish shows, 0 to 1. */
  strength: number;
  grade: WorldGrade | null;
  pen: WorldPen | null;
  /** How far apart the sides in light and in shade are, 1 being the usual. */
  shade: number;
  /** Steps of light in 3D, dark to full (0 to 255). None is smooth light. */
  ramp: readonly number[];
}

const LOOKS: Record<BuiltinRenderStyleId, Omit<WorldStyle, 'key'>> = {
  // The world's own colours were chosen for this one.
  'modern-anime-cel': { finish: 'flat', strength: 0, grade: null, pen: { dark: 0.5, width: 1 }, shade: 1, ramp: [118, 190, 255] },
  'hard-cel': {
    finish: 'flat',
    strength: 0,
    grade: { saturation: 1.16, contrast: 1.14 },
    pen: { color: '#171120', dark: 0.8, width: 1.7 },
    shade: 1.6,
    ramp: [122, 255],
  },
  'soft-anime-cel': {
    finish: 'flat',
    strength: 0,
    grade: { saturation: 0.88, contrast: 0.86, light: 0.06, tint: ['#e9cdf0', 0.12] },
    pen: { dark: 0.34, width: 1 },
    shade: 0.75,
    ramp: [176, 255],
  },
  'semi-realistic-illustrated': {
    finish: 'brush',
    strength: 0.45,
    grade: { saturation: 0.86, contrast: 1.08, warmth: -0.02, tint: ['#6f78b8', 0.07] },
    pen: { dark: 0.42, width: 0.8 },
    shade: 1.25,
    ramp: [92, 146, 202, 255],
  },
  'painterly-cozy': {
    finish: 'brush',
    strength: 1,
    grade: { saturation: 1.02, contrast: 0.98, warmth: 0.05, tint: ['#a4543a', 0.05] },
    pen: null,
    shade: 1.3,
    ramp: [128, 172, 216, 255],
  },
  'editorial-realism': {
    finish: 'grain',
    strength: 0.8,
    grade: { saturation: 0.66, contrast: 1.02, light: -0.045 },
    pen: null,
    shade: 1.35,
    ramp: [],
  },
  watercolor: {
    finish: 'wash',
    strength: 1,
    grade: { saturation: 1.02, contrast: 0.76, light: 0.11, warmth: 0.01 },
    pen: { dark: 0.36, width: 1.2 },
    shade: 0.85,
    ramp: [172, 216, 255],
  },
  'comic-halftone': {
    finish: 'dots',
    strength: 1,
    grade: { saturation: 1.34, contrast: 1.18, light: 0.02 },
    pen: { color: '#15131f', dark: 0.85, width: 2.1 },
    shade: 1.3,
    ramp: [140, 255],
  },
  'pixel-art': {
    finish: 'flat',
    strength: 0,
    grade: { saturation: 1.18, contrast: 1.14 },
    // Wide enough to be left standing when the picture is brought down to its pixels.
    pen: { color: '#191422', dark: 0.8, width: 2.4 },
    shade: 1.6,
    ramp: [118, 190, 255],
  },
  'pixel-modern': {
    finish: 'flat',
    strength: 0,
    grade: { saturation: 1.08, contrast: 1.06 },
    pen: { dark: 0.6, width: 1.8 },
    shade: 1.3,
    ramp: [118, 190, 255],
  },
  chibi: {
    finish: 'flat',
    strength: 0,
    grade: { saturation: 1.12, contrast: 0.94, light: 0.045 },
    pen: { dark: 0.46, width: 1.3 },
    shade: 0.9,
    ramp: [156, 255],
  },
};

type StyleSource = Pick<RenderStyle, 'id' | 'shading' | 'lineArt' | 'surface'>;

/** The built-in look nearest to a style someone made themselves. */
function nearestLook({ shading, surface }: StyleSource): BuiltinRenderStyleId {
  if (surface.overlayPass === 'watercolor-paper') return 'watercolor';
  if (surface.overlayPass === 'comic-frame') return 'comic-halftone';
  if (surface.overlayPass === 'pixel-retro') return 'pixel-art';
  if (surface.overlayPass === 'pixel-modern') return 'pixel-modern';
  if (surface.painterlyStrength >= 0.6) return 'painterly-cozy';
  if (surface.painterlyStrength >= 0.2) return 'semi-realistic-illustrated';
  return shading.toneBands === 0 ? 'editorial-realism' : 'modern-anime-cel';
}

const made = new WeakMap<object, WorldStyle>();
export function worldStyleOf(style: StyleSource): WorldStyle {
  let it = made.get(style);
  if (!it) {
    const known = Object.hasOwn(LOOKS, style.id) ? (style.id as BuiltinRenderStyleId) : nearestLook(style);
    const look = LOOKS[known];
    // A style without lines has none in the world either.
    const lines = style.lineArt.lineArtAmount > 0.1 && look.pen;
    it = { ...look, pen: lines || null, key: `${known}${lines ? '' : ':plain'}` };
    made.set(style, it);
  }
  return it;
}
export const PLAIN_STYLE: WorldStyle = { ...LOOKS['modern-anime-cel'], key: 'modern-anime-cel' };

type Rgb = [number, number, number];
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const channels = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;

/** A colour (0 to 1 each) as a style has it. */
export function gradeRgb([r, g, b]: readonly [number, number, number], grade: WorldGrade | null): Rgb {
  if (!grade) return [r, g, b];
  const { saturation = 1, contrast = 1, light = 0, warmth = 0, tint } = grade;
  const grey = 0.299 * r + 0.587 * g + 0.114 * b;
  // White stays white and black stays black, so that snow and night keep their place.
  const room = 4 * grey * (1 - grey);
  const shift = [warmth, warmth * 0.15, -warmth].map((w) => (w + light) * (0.35 + 0.65 * room));
  let out = [r, g, b].map((v, i) => 0.55 + (grey + (v - grey) * saturation - 0.55) * contrast + shift[i]!);
  if (tint) {
    const over = channels(tint[0]);
    const k = tint[1] * (1.4 - 0.8 * grey);
    out = out.map((v, i) => v + (over[i]! - v) * k);
  }
  // Too strong for the screen: darker or weaker, but still the same colour. Cut off at the top, yellow would turn green.
  const top = Math.max(1, ...out);
  const [low, lum] = [Math.min(...out), 0.299 * out[0]! + 0.587 * out[1]! + 0.114 * out[2]!];
  const pull = low < 0 && lum > 0 ? low / (low - lum) : 0;
  out = out.map((v) => (v + (lum - v) * pull) / top);
  return out.map(clamp01) as Rgb;
}

const shades = new Map<string, Map<string, string>>();
/** A colour as a style has it: `#rrggbb` or `rgb(r g b)`, given back in the same form. Anything else is left alone. */
export function hue(style: WorldStyle | undefined, c: string): string {
  if (!style?.grade) return c;
  let known = shades.get(style.key);
  if (!known) shades.set(style.key, (known = new Map()));
  let out = known.get(c);
  if (out !== undefined) return out;
  const hex = /^#[0-9a-f]{6}$/i.test(c);
  const parts = hex ? null : c.match(/^rgb\((\d+)[, ]+(\d+)[, ]+(\d+)\)$/);
  if (!hex && !parts) out = c;
  else {
    const rgb = gradeRgb(hex ? channels(c) : (parts!.slice(1).map((v) => +v / 255) as Rgb), style.grade).map((v) => Math.round(v * 255));
    out = hex ? `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}` : `rgb(${rgb.join(' ')})`;
  }
  // The sky goes through a great many colours in a day.
  if (known.size > 6000) known.clear();
  known.set(c, out);
  return out;
}

/** Plain data with every colour in it changed. Shapes and places are left as they are, and so is anything with a life of its own. */
export function recolour(thing: unknown, change: (c: string) => string): unknown {
  if (typeof thing === 'string') return change(thing);
  if (Array.isArray(thing)) return typeof thing[0] === 'object' ? thing.map((v) => recolour(v, change)) : thing;
  if (!thing || typeof thing !== 'object') return thing;
  return Object.fromEntries(
    Object.entries(thing).map(([name, v]) => [name, name === 'pts' || name === 'at' || name === 'n' ? v : recolour(v, change)]),
  );
}

const dressed = new WeakMap<object, Map<string, object>>();
/** A set of colours (a room's theme, an animal's coat, a crop) as a style has them. The same thing gives the same answer. */
export function dress<T extends object>(thing: T, style: WorldStyle | undefined): T {
  if (!style?.grade) return thing;
  let kept = dressed.get(thing);
  if (!kept) dressed.set(thing, (kept = new Map()));
  let it = kept.get(style.key);
  if (!it) kept.set(style.key, (it = recolour(thing, (c) => hue(style, c)) as object));
  return it as T;
}
