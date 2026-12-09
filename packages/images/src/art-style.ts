// Configurable art styles shared by every renderer: the live SVG rig, procedural portraits, painted scene backdrops and
// the AI image / video prompt builders. A preset is pure data, so mods, packs and saves can name one by id.

export type ArtStyleId = 'semi-realistic-anime' | 'semi-realistic-illustrated' | 'soft-anime-cel' | 'painterly-cozy' | 'editorial-realism' | 'custom';

/** Parameters the SVG renderers read. Every number is clamped by `resolveArtStyle`, so a hand-edited save stays drawable. */
export interface ArtStyleRender {
  /** Form-shadow strength on limbs, torso and face (0 flat .. 1 strong). */
  shading: number;
  /** Two-tone hard-edged cel shadows instead of soft gradients. */
  cel: boolean;
  /** Rim light along the lit edge (0 .. 1). */
  rimLight: number;
  rimColor: string;
  /** Outline weight multiplier (0 hides outlines). */
  line: number;
  lineColor: string;
  /** Eye size multiplier: 1 leans realistic, 1.35 reads as large soft-anime eyes. */
  eyeScale: number;
  /** Lash arch weight (0 .. 1). */
  lashes: number;
  /** Dual-tone iris gradient (dark upper iris fading to a lighter lower iris). */
  irisGradient: boolean;
  /** Catchlights per eye (1 or 2). */
  catchlights: 1 | 2;
  /** Hair sheen band strength (0 .. 1). */
  hairSheen: number;
  /** Strand lines drawn through the hair mass (0 .. 6). */
  hairStrands: number;
  /** Ambient cheek warmth (0 .. 1). */
  blush: number;
  /** Colour saturation multiplier (0.7 .. 1.25). */
  saturation: number;
  /** Warm (+) or cool (-) grade applied to backdrops (-0.3 .. 0.3). */
  warmth: number;
  /** Nose rendering. */
  nose: 'dot' | 'shaded' | 'bridge';
  /** Backdrop treatment for portraits and painted scenes. */
  backdrop: 'sunlit' | 'studio' | 'painterly' | 'editorial';
  /** Painterly grain strength (0 .. 1). */
  texture: number;
}

/** Prompt tokens the AI image, cutscene and video builders append. */
export interface ArtStyleAiTokens {
  positive: string;
  negative: string;
  motion: string;
}

export interface ArtStylePreset {
  id: ArtStyleId;
  label: string;
  description: string;
  render: ArtStyleRender;
  ai: ArtStyleAiTokens;
}

/** Saved shape (display preference and `world.flags.artStyle`). */
export interface ArtStyleSetting {
  id: ArtStyleId;
  /** Only read when `id === 'custom'`. */
  custom?: CustomArtStyle;
}

export interface CustomArtStyle {
  /** Preset the custom style starts from. */
  base?: Exclude<ArtStyleId, 'custom'>;
  label?: string;
  render?: Partial<ArtStyleRender>;
  ai?: Partial<ArtStyleAiTokens>;
}

export const DEFAULT_ART_STYLE_ID: Exclude<ArtStyleId, 'custom'> = 'semi-realistic-anime';

const SHARED_NEGATIVE = 'lowres, blurry, jpeg artifacts, watermark, signature, text, extra fingers, malformed hands, deformed anatomy';

const PRESETS: Record<Exclude<ArtStyleId, 'custom'>, ArtStylePreset> = {
  'semi-realistic-anime': {
    id: 'semi-realistic-anime',
    label: 'Semi-realistic anime',
    description: 'Grounded proportions with soft anime eyes, gentle form shading and warm rim light.',
    render: {
      shading: 0.62,
      cel: false,
      rimLight: 0.55,
      rimColor: '#ffe6c4',
      line: 0.85,
      lineColor: '#2a2230',
      eyeScale: 1.22,
      lashes: 0.8,
      irisGradient: true,
      catchlights: 2,
      hairSheen: 0.7,
      hairStrands: 4,
      blush: 0.32,
      saturation: 1.05,
      warmth: 0.12,
      nose: 'shaded',
      backdrop: 'sunlit',
      texture: 0.08,
    },
    ai: {
      positive:
        'semi-realistic anime illustration, soft cel-blended shading, expressive detailed eyes with catchlights, natural proportions, warm rim light, clean line art, cinematic soft lighting',
      negative: `${SHARED_NEGATIVE}, chibi, super-deformed, photorealistic skin pores, 3d render, flat colors`,
      motion: 'gentle natural motion, subtle hair sway, soft blinking, steady camera',
    },
  },
  'semi-realistic-illustrated': {
    id: 'semi-realistic-illustrated',
    label: 'Semi-realistic illustrated',
    description: 'Storybook-grade illustration: realistic faces, smaller eyes, rich soft shading.',
    render: {
      shading: 0.7,
      cel: false,
      rimLight: 0.4,
      rimColor: '#fff1dc',
      line: 0.7,
      lineColor: '#2b2526',
      eyeScale: 1.06,
      lashes: 0.55,
      irisGradient: true,
      catchlights: 1,
      hairSheen: 0.55,
      hairStrands: 5,
      blush: 0.24,
      saturation: 1,
      warmth: 0.08,
      nose: 'bridge',
      backdrop: 'sunlit',
      texture: 0.14,
    },
    ai: {
      positive:
        'semi-realistic digital illustration, detailed painterly rendering, realistic facial proportions, soft volumetric lighting, refined line work',
      negative: `${SHARED_NEGATIVE}, anime, chibi, cartoon, oversaturated, 3d render`,
      motion: 'natural motion, subtle breathing, slow cinematic camera drift',
    },
  },
  'soft-anime-cel': {
    id: 'soft-anime-cel',
    label: 'Soft anime cel',
    description: 'Clean two-tone cel shading, larger eyes and crisp outlines.',
    render: {
      shading: 0.55,
      cel: true,
      rimLight: 0.3,
      rimColor: '#ffffff',
      line: 1.1,
      lineColor: '#1f1a2a',
      eyeScale: 1.36,
      lashes: 1,
      irisGradient: true,
      catchlights: 2,
      hairSheen: 0.85,
      hairStrands: 3,
      blush: 0.42,
      saturation: 1.12,
      warmth: 0.05,
      nose: 'dot',
      backdrop: 'studio',
      texture: 0,
    },
    ai: {
      positive: 'anime style, clean cel shading, crisp line art, large expressive eyes, vibrant soft palette, key visual quality',
      negative: `${SHARED_NEGATIVE}, photorealistic, 3d render, painterly texture, muddy colors`,
      motion: 'anime-style limited animation, hair and cloth sway, smooth loop',
    },
  },
  'painterly-cozy': {
    id: 'painterly-cozy',
    label: 'Painterly cozy',
    description: 'Warm gouache textures, low outlines and soft storybook light.',
    render: {
      shading: 0.5,
      cel: false,
      rimLight: 0.45,
      rimColor: '#ffd9a6',
      line: 0.4,
      lineColor: '#3a2c26',
      eyeScale: 1.1,
      lashes: 0.5,
      irisGradient: false,
      catchlights: 1,
      hairSheen: 0.4,
      hairStrands: 6,
      blush: 0.38,
      saturation: 0.94,
      warmth: 0.26,
      nose: 'shaded',
      backdrop: 'painterly',
      texture: 0.42,
    },
    ai: {
      positive: 'cozy painterly illustration, gouache texture, warm golden-hour light, soft brush strokes, storybook atmosphere',
      negative: `${SHARED_NEGATIVE}, harsh shadows, neon, photorealistic, hard cel shading`,
      motion: 'slow gentle motion, drifting dust motes, warm flickering light',
    },
  },
  'editorial-realism': {
    id: 'editorial-realism',
    label: 'Editorial realism',
    description: 'Magazine-photo realism: natural eyes, neutral grade and studio light.',
    render: {
      shading: 0.78,
      cel: false,
      rimLight: 0.35,
      rimColor: '#f4f6ff',
      line: 0.25,
      lineColor: '#25262b',
      eyeScale: 0.94,
      lashes: 0.35,
      irisGradient: true,
      catchlights: 1,
      hairSheen: 0.5,
      hairStrands: 5,
      blush: 0.14,
      saturation: 0.9,
      warmth: -0.04,
      nose: 'bridge',
      backdrop: 'editorial',
      texture: 0.06,
    },
    ai: {
      positive: 'editorial photograph, natural skin texture, 85mm lens, soft studio key light, shallow depth of field, true-to-life colour',
      negative: `${SHARED_NEGATIVE}, anime, cartoon, illustration, painting, oversaturated, plastic skin`,
      motion: 'handheld documentary motion, natural micro-expressions, shallow focus pull',
    },
  },
};

export const ART_STYLE_IDS: readonly ArtStyleId[] = [...(Object.keys(PRESETS) as ArtStyleId[]), 'custom'];

/** Every built-in preset (custom is a resolved overlay, see `resolveArtStyle`). */
export function artStylePresets(): ArtStylePreset[] {
  return Object.values(PRESETS).map((p) => ({ ...p, render: { ...p.render }, ai: { ...p.ai } }));
}

export function isArtStyleId(v: unknown): v is ArtStyleId {
  return typeof v === 'string' && (ART_STYLE_IDS as readonly string[]).includes(v);
}

const clamp = (n: unknown, lo: number, hi: number, fallback: number) => {
  const v = typeof n === 'number' && Number.isFinite(n) ? n : fallback;
  return Math.max(lo, Math.min(hi, v));
};
const colour = (v: unknown, fallback: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback);
const tokens = (v: unknown, fallback: string) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 400) : fallback);

/** Sanitise a saved / imported setting (unknown values fall back to the default preset). */
export function normalizeArtStyleSetting(raw: unknown): ArtStyleSetting {
  if (typeof raw === 'string') return { id: isArtStyleId(raw) ? raw : DEFAULT_ART_STYLE_ID };
  if (!raw || typeof raw !== 'object') return { id: DEFAULT_ART_STYLE_ID };
  const r = raw as { id?: unknown; custom?: unknown };
  const id = isArtStyleId(r.id) ? r.id : DEFAULT_ART_STYLE_ID;
  if (id !== 'custom') return { id };
  const c = (r.custom && typeof r.custom === 'object' ? r.custom : {}) as { base?: unknown; label?: unknown; render?: unknown; ai?: unknown };
  const base = isArtStyleId(c.base) && c.base !== 'custom' ? c.base : DEFAULT_ART_STYLE_ID;
  const custom: CustomArtStyle = { base };
  if (typeof c.label === 'string' && c.label.trim()) custom.label = c.label.trim().slice(0, 60);
  if (c.render && typeof c.render === 'object') custom.render = { ...(c.render as Partial<ArtStyleRender>) };
  if (c.ai && typeof c.ai === 'object') custom.ai = { ...(c.ai as Partial<ArtStyleAiTokens>) };
  return { id, custom };
}

/** Resolve a setting (or id) into a fully-populated, clamped preset. */
export function resolveArtStyle(setting?: ArtStyleSetting | ArtStyleId | null): ArtStylePreset {
  const s = normalizeArtStyleSetting(setting ?? undefined);
  if (s.id !== 'custom') {
    const p = PRESETS[s.id];
    return { ...p, render: { ...p.render }, ai: { ...p.ai } };
  }
  const baseId = s.custom?.base ?? DEFAULT_ART_STYLE_ID;
  const base = PRESETS[baseId];
  const r = { ...base.render, ...(s.custom?.render ?? {}) } as ArtStyleRender;
  const backdrops: ArtStyleRender['backdrop'][] = ['sunlit', 'studio', 'painterly', 'editorial'];
  const noses: ArtStyleRender['nose'][] = ['dot', 'shaded', 'bridge'];
  return {
    id: 'custom',
    label: s.custom?.label ?? `Custom (${base.label})`,
    description: `Custom style built on ${base.label}.`,
    render: {
      shading: clamp(r.shading, 0, 1, base.render.shading),
      cel: typeof r.cel === 'boolean' ? r.cel : base.render.cel,
      rimLight: clamp(r.rimLight, 0, 1, base.render.rimLight),
      rimColor: colour(r.rimColor, base.render.rimColor),
      line: clamp(r.line, 0, 2, base.render.line),
      lineColor: colour(r.lineColor, base.render.lineColor),
      eyeScale: clamp(r.eyeScale, 0.8, 1.5, base.render.eyeScale),
      lashes: clamp(r.lashes, 0, 1, base.render.lashes),
      irisGradient: typeof r.irisGradient === 'boolean' ? r.irisGradient : base.render.irisGradient,
      catchlights: r.catchlights === 1 || r.catchlights === 2 ? r.catchlights : base.render.catchlights,
      hairSheen: clamp(r.hairSheen, 0, 1, base.render.hairSheen),
      hairStrands: Math.round(clamp(r.hairStrands, 0, 6, base.render.hairStrands)),
      blush: clamp(r.blush, 0, 1, base.render.blush),
      saturation: clamp(r.saturation, 0.7, 1.25, base.render.saturation),
      warmth: clamp(r.warmth, -0.3, 0.3, base.render.warmth),
      nose: noses.includes(r.nose) ? r.nose : base.render.nose,
      backdrop: backdrops.includes(r.backdrop) ? r.backdrop : base.render.backdrop,
      texture: clamp(r.texture, 0, 1, base.render.texture),
    },
    ai: {
      positive: tokens(s.custom?.ai?.positive, base.ai.positive),
      negative: tokens(s.custom?.ai?.negative, base.ai.negative),
      motion: tokens(s.custom?.ai?.motion, base.ai.motion),
    },
  };
}

// The browser-wide preference. Saves can override it through `world.flags.artStyle` (see @lifesim/bundled).
let activeSetting: ArtStyleSetting = { id: DEFAULT_ART_STYLE_ID };
const listeners = new Set<(s: ArtStyleSetting) => void>();

export function setActiveArtStyle(setting: ArtStyleSetting | ArtStyleId | null | undefined): void {
  activeSetting = normalizeArtStyleSetting(setting ?? undefined);
  for (const fn of listeners) fn(activeSetting);
}

export function activeArtStyleSetting(): ArtStyleSetting {
  return activeSetting;
}

export function activeArtStyle(): ArtStylePreset {
  return resolveArtStyle(activeSetting);
}

export function onArtStyleChange(fn: (s: ArtStyleSetting) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Shift a #rrggbb colour's saturation and warmth by a style grade. */
export function gradeHex(hex: string, render: Pick<ArtStyleRender, 'saturation' | 'warmth'>): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  const grey = 0.299 * r + 0.587 * g + 0.114 * b;
  const s = render.saturation;
  r = grey + (r - grey) * s;
  g = grey + (g - grey) * s;
  b = grey + (b - grey) * s;
  const w = render.warmth;
  r += w * 40;
  g += w * 12;
  b -= w * 34;
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${[byte(r), byte(g), byte(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** Resolve a life's stored `world.flags.artStyle` value, falling back to the browser-wide preference. */
export function artStyleFromWorldFlag(raw: unknown): ArtStylePreset {
  return resolveArtStyle(raw === undefined || raw === null ? activeSetting : normalizeArtStyleSetting(raw));
}
