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
  /** Optional canonical unified RenderStyle profile ID (only present when overriding the base preset). */
  renderStyleId?: string;
  /** A body type and a face type that somebody chose, in place of the ones that come with the style. */
  body?: FigurePart;
  face?: FigurePart & { like?: string };
}

/** A body or face type as the renderers get it: plain numbers, already looked up. */
export interface FigurePart {
  id: string;
  shape: Readonly<Record<string, number>>;
}

/** What tells one combination of body and face type from another. Part of every key under which a figure is kept. */
export const figureKeyOf = (render: Pick<ArtStyleRender, 'body' | 'face'>): string => `${render.body?.id ?? ''}/${render.face?.id ?? ''}`;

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
  /** Optional canonical unified RenderStyle profile ID (omitted on default legacy presets). */
  renderStyleId?: string;
}

/** Saved shape (display preference and `world.flags.artStyle`). */
export interface ArtStyleSetting {
  id: ArtStyleId;
  /** Only read when `id === 'custom'`. */
  custom?: CustomArtStyle;
  /** Optional canonical unified RenderStyle profile ID for saves using expanded profiles. */
  renderStyleId?: string;
  /** Ids of a body type and a face type. Left out, the game pack decides, and after it the art style. */
  bodyType?: string;
  faceType?: string;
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
    label: 'Modern Anime',
    description: 'Flagship realistic-anime look: grounded adult proportions, colored lineart, soft cel-blended shading and luminous layered eyes.',
    render: {
      shading: 0.64,
      cel: false,
      rimLight: 0.58,
      rimColor: '#ffe7c7',
      line: 0.88,
      lineColor: '#3a222b',
      eyeScale: 1.24,
      lashes: 0.86,
      irisGradient: true,
      catchlights: 2,
      hairSheen: 0.78,
      hairStrands: 5,
      blush: 0.36,
      saturation: 1.06,
      warmth: 0.1,
      nose: 'shaded',
      backdrop: 'sunlit',
      texture: 0.04,
    },
    ai: {
      positive:
        'modern realistic anime illustration, grounded adult proportions, clean colored line art, soft cel-blended shading, expressive layered anime eyes with dual catchlights, warm rim light, key visual quality',
      negative: `${SHARED_NEGATIVE}, chibi, super-deformed, harsh plastic 3d render, muddy colors`,
      motion: 'gentle natural motion, subtle hair sway, soft blinking, steady camera',
    },
  },
  'semi-realistic-illustrated': {
    id: 'semi-realistic-illustrated',
    label: 'Graphic Comic',
    description: 'Bold manhwa & graphic-novel illustration: variable ink lines, cool-violet shadow planes and sculpted cheekbones.',
    render: {
      shading: 0.74,
      cel: false,
      rimLight: 0.46,
      rimColor: '#cce2ff',
      line: 0.96,
      lineColor: '#1c1a29',
      eyeScale: 1.04,
      lashes: 0.62,
      irisGradient: true,
      catchlights: 1,
      hairSheen: 0.56,
      hairStrands: 5,
      blush: 0.22,
      saturation: 1.02,
      warmth: -0.04,
      nose: 'bridge',
      backdrop: 'studio',
      texture: 0.16,
    },
    ai: {
      positive:
        'graphic novel manhwa illustration, expressive ink line work, dramatic cool-violet shadow contrast, structured facial planes, crisp comic lighting',
      negative: `${SHARED_NEGATIVE}, chibi, cartoon, muddy colors, plastic 3d render`,
      motion: 'confident cinematic motion, subtle breathing, steady framing',
    },
  },
  'soft-anime-cel': {
    id: 'soft-anime-cel',
    label: 'Anime Cel',
    description: 'Vibrant TV/OVA cel animation: bold crisp ink lines, hard two-tone shadow cuts, glossy hair halo and large anime eyes.',
    render: {
      shading: 0.58,
      cel: true,
      rimLight: 0.36,
      rimColor: '#ffffff',
      line: 1.18,
      lineColor: '#1f1828',
      eyeScale: 1.38,
      lashes: 1,
      irisGradient: true,
      catchlights: 2,
      hairSheen: 0.9,
      hairStrands: 3,
      blush: 0.44,
      saturation: 1.15,
      warmth: 0.04,
      nose: 'dot',
      backdrop: 'studio',
      texture: 0,
    },
    ai: {
      positive: 'anime cel animation, crisp ink line art, hard two-tone cel shading, large expressive anime eyes, glossy hair halo, vibrant palette',
      negative: `${SHARED_NEGATIVE}, photorealistic, 3d render, painterly brushwork, muddy colors`,
      motion: 'anime-style limited animation, hair and cloth sway, smooth loop',
    },
  },
  'painterly-cozy': {
    id: 'painterly-cozy',
    label: 'Watercolor',
    description: 'Warm storybook gouache & watercolor: whisper-thin sepia outlines, golden-hour light, soft blush washes and paper grain.',
    render: {
      shading: 0.52,
      cel: false,
      rimLight: 0.48,
      rimColor: '#ffd9a6',
      line: 0.34,
      lineColor: '#4a332b',
      eyeScale: 1.12,
      lashes: 0.52,
      irisGradient: false,
      catchlights: 1,
      hairSheen: 0.38,
      hairStrands: 6,
      blush: 0.42,
      saturation: 0.94,
      warmth: 0.26,
      nose: 'shaded',
      backdrop: 'painterly',
      texture: 0.46,
    },
    ai: {
      positive:
        'cozy watercolor and gouache illustration, warm golden-hour light, soft wet-edge brushwork, delicate sepia lines, storybook paper texture',
      negative: `${SHARED_NEGATIVE}, harsh shadows, neon, photorealistic, hard cel shading`,
      motion: 'slow gentle motion, drifting dust motes, warm flickering light',
    },
  },
  'editorial-realism': {
    id: 'editorial-realism',
    label: 'Studio Photo',
    description: 'Photographic studio realism: virtually lineless volumetric shading, natural eye proportions and neutral studio light.',
    render: {
      shading: 0.82,
      cel: false,
      rimLight: 0.38,
      rimColor: '#e8f0ff',
      line: 0.16,
      lineColor: '#25262b',
      eyeScale: 0.92,
      lashes: 0.36,
      irisGradient: true,
      catchlights: 1,
      hairSheen: 0.48,
      hairStrands: 6,
      blush: 0.14,
      saturation: 0.88,
      warmth: -0.05,
      nose: 'bridge',
      backdrop: 'editorial',
      texture: 0.08,
    },
    ai: {
      positive: 'editorial studio photograph, natural skin texture, 85mm lens, soft studio key light, shallow depth of field, true-to-life colour',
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

const RENDER_STYLE_LEGACY_BASE: Readonly<Record<string, { id: Exclude<ArtStyleId, 'custom'>; renderStyleId?: string }>> = {
  'modern-anime-cel': { id: 'semi-realistic-anime' },
  'modern-anime': { id: 'semi-realistic-anime' },
  'drawn-anime': { id: 'semi-realistic-anime' },
  'hard-cel': { id: 'soft-anime-cel', renderStyleId: 'hard-cel' },
  'hard-anime-cel': { id: 'soft-anime-cel', renderStyleId: 'hard-cel' },
  cel: { id: 'soft-anime-cel', renderStyleId: 'hard-cel' },
  'anime-cel': { id: 'soft-anime-cel' },
  'graphic-comic': { id: 'semi-realistic-illustrated' },
  'studio-photo': { id: 'editorial-realism' },
  chibi: { id: 'soft-anime-cel', renderStyleId: 'chibi' },
  watercolor: { id: 'painterly-cozy', renderStyleId: 'watercolor' },
  'watercolor-wash': { id: 'painterly-cozy', renderStyleId: 'watercolor' },
  'comic-halftone': { id: 'semi-realistic-illustrated', renderStyleId: 'comic-halftone' },
  'pixel-art': { id: 'soft-anime-cel', renderStyleId: 'pixel-art' },
  'retro-pixel': { id: 'soft-anime-cel', renderStyleId: 'pixel-art' },
  'pixel-modern': { id: 'semi-realistic-anime', renderStyleId: 'pixel-modern' },
  'modern-pixel': { id: 'semi-realistic-anime', renderStyleId: 'pixel-modern' },
};

function sanitizeRenderStyleId(raw: unknown, baseId: ArtStyleId): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!/^[a-z0-9._-]{1,64}$/i.test(trimmed)) return undefined;
  if (trimmed === baseId) return undefined;
  if (baseId === 'semi-realistic-anime' && trimmed === 'modern-anime-cel') return undefined;
  return trimmed;
}

const typeId = (v: unknown): string | undefined => (typeof v === 'string' && /^[a-z0-9._-]{1,64}$/i.test(v) ? v : undefined);

/** Sanitise a saved / imported setting (unknown values fall back to the default preset). */
export function normalizeArtStyleSetting(raw: unknown): ArtStyleSetting {
  const style = normalizeStyle(raw);
  const { bodyType, faceType } = (raw && typeof raw === 'object' ? raw : {}) as { bodyType?: unknown; faceType?: unknown };
  const [body, face] = [typeId(bodyType), typeId(faceType)];
  return { ...style, ...(body ? { bodyType: body } : {}), ...(face ? { faceType: face } : {}) };
}

function normalizeStyle(raw: unknown): ArtStyleSetting {
  if (typeof raw === 'string') {
    const alias = RENDER_STYLE_LEGACY_BASE[raw];
    if (alias) return alias.renderStyleId ? { id: alias.id, renderStyleId: alias.renderStyleId } : { id: alias.id };
    return { id: isArtStyleId(raw) ? raw : DEFAULT_ART_STYLE_ID };
  }
  if (!raw || typeof raw !== 'object') return { id: DEFAULT_ART_STYLE_ID };
  const r = raw as { id?: unknown; custom?: unknown; renderStyleId?: unknown };
  if (typeof r.id === 'string' && r.id in RENDER_STYLE_LEGACY_BASE) {
    const alias = RENDER_STYLE_LEGACY_BASE[r.id]!;
    const explicit = sanitizeRenderStyleId(r.renderStyleId, alias.id) ?? alias.renderStyleId;
    return explicit ? { id: alias.id, renderStyleId: explicit } : { id: alias.id };
  }
  const id = isArtStyleId(r.id) ? r.id : DEFAULT_ART_STYLE_ID;
  const renderStyleId = isArtStyleId(r.id) ? sanitizeRenderStyleId(r.renderStyleId, id) : undefined;
  if (id !== 'custom') return renderStyleId ? { id, renderStyleId } : { id };
  const c = (r.custom && typeof r.custom === 'object' ? r.custom : {}) as { base?: unknown; label?: unknown; render?: unknown; ai?: unknown };
  const base = isArtStyleId(c.base) && c.base !== 'custom' ? c.base : DEFAULT_ART_STYLE_ID;
  const custom: CustomArtStyle = { base };
  if (typeof c.label === 'string' && c.label.trim()) custom.label = c.label.trim().slice(0, 60);
  if (c.render && typeof c.render === 'object') custom.render = { ...(c.render as Partial<ArtStyleRender>) };
  if (c.ai && typeof c.ai === 'object') custom.ai = { ...(c.ai as Partial<ArtStyleAiTokens>) };
  return renderStyleId ? { id, custom, renderStyleId } : { id, custom };
}

/** Resolve a setting (or id) into a fully-populated, clamped preset. */
export function resolveArtStyle(setting?: ArtStyleSetting | ArtStyleId | string | null): ArtStylePreset {
  const s = normalizeArtStyleSetting(setting ?? undefined);
  if (s.id !== 'custom') {
    const p = PRESETS[s.id];
    const render: ArtStyleRender = s.renderStyleId ? { ...p.render, renderStyleId: s.renderStyleId } : { ...p.render };
    return s.renderStyleId ? { ...p, render, ai: { ...p.ai }, renderStyleId: s.renderStyleId } : { ...p, render, ai: { ...p.ai } };
  }
  const baseId = s.custom?.base ?? DEFAULT_ART_STYLE_ID;
  const base = PRESETS[baseId];
  const r = { ...base.render, ...(s.custom?.render ?? {}) } as ArtStyleRender;
  const customRenderStyleId = sanitizeRenderStyleId(s.renderStyleId ?? s.custom?.render?.renderStyleId, baseId);
  const backdrops: ArtStyleRender['backdrop'][] = ['sunlit', 'studio', 'painterly', 'editorial'];
  const noses: ArtStyleRender['nose'][] = ['dot', 'shaded', 'bridge'];
  const resolvedRender: ArtStyleRender = {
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
    ...(customRenderStyleId ? { renderStyleId: customRenderStyleId } : {}),
  };
  return {
    id: 'custom',
    label: s.custom?.label ?? `Custom (${base.label})`,
    description: `Custom style built on ${base.label}.`,
    render: resolvedRender,
    ai: {
      positive: tokens(s.custom?.ai?.positive, base.ai.positive),
      negative: tokens(s.custom?.ai?.negative, base.ai.negative),
      motion: tokens(s.custom?.ai?.motion, base.ai.motion),
    },
    ...(customRenderStyleId ? { renderStyleId: customRenderStyleId } : {}),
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
