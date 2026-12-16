import type { ArtStyleRender } from '@lifesim/images';
import type { Rig3DDetailSizing } from './anatomy-detail';

export type StyleThemeId = 'editorial-realism' | 'painterly-cozy' | 'semi-realistic-illustrated' | 'semi-realistic-anime' | 'soft-anime-cel';

export interface StudioLightingPreset {
  backdrop: string;
  exposure: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  keyColor: string;
  keyIntensity: number;
  keyPos: [number, number, number];
  rimColor: string;
  rimIntensity: number;
  rimPos: [number, number, number];
  fillColor: string;
  fillIntensity: number;
  fillPos: [number, number, number];
  envIntensity: number;
}

export interface RigStyleProfile {
  theme: StyleThemeId;
  /** 0 = photorealistic editorial, ~0.58 = semi-realistic anime, 1 = soft cel anime */
  stylization: number;
  /** Spherical head-normal blend for smooth facial lighting (kept modest so sculptural landmarks stay crisp) */
  faceNormalBlend: number;
  /** Horizontal eye opening scale multiplier */
  eyeWidthScale: number;
  /** Vertical eye opening scale multiplier */
  eyeHeightScale: number;
  /** Iris radius relative to eyeball radius */
  irisRadiusRatio: number;
  /** Specular catchlight crispness & intensity */
  catchlightStrength: number;
  /** Limbal ring darkness */
  limbalStrength: number;
  /** Eyelash ribbon thickness multiplier */
  lashWeight: number;
  /** Brow ribbon thickness multiplier */
  browThicknessScale: number;
  /** Cel-vs-soft shadow mix (0 = smooth PBR, 1 = crisp 2-tone cel) */
  celMix: number;
  /** Ink outline strength (0 = none, 0.35 = illustrated contour, 0.9 = anime cel ink) */
  outlineWeight: number;
  /** Gouache brushwork & warm pigment texture strength */
  painterlyStrength: number;
  /** Nose bridge/tip refinement strength (used by sculpted-anatomy legacy fallback) */
  noseRefinement: number;
  /** Taubin cheek smoothing passes (used by sculpted-anatomy legacy fallback) */
  cheekSmoothPasses: number;
  /** Micro-pore & roughness zone contrast (highest in editorial realism) */
  poreStrength: number;
  /** Horizontal angel-ring hair specular highlight band */
  hairHaloStrength: number;
  /** Hair anisotropic sheen multiplier */
  hairSheen: number;
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

/** Infer primary visual theme cleanly from ArtStyleRender (supports built-in presets & custom mixes). */
export function resolveStyleTheme(render: ArtStyleRender): StyleThemeId {
  if (render.cel) return 'soft-anime-cel';
  if (render.backdrop === 'painterly' || render.texture >= 0.28 || render.warmth >= 0.2) return 'painterly-cozy';
  if (render.backdrop === 'editorial' || render.eyeScale <= 0.98) return 'editorial-realism';
  if (render.eyeScale >= 1.16 || (render.catchlights >= 2 && render.nose !== 'bridge')) return 'semi-realistic-anime';
  return 'semi-realistic-illustrated';
}

/** Compute style-matched 3-point lighting mood, tone exposure, IBL intensity, and backdrop atmosphere. */
export function resolveStudioLighting(render: ArtStyleRender): StudioLightingPreset {
  const theme = resolveStyleTheme(render);
  switch (theme) {
    case 'editorial-realism':
      return {
        backdrop: '#0f1218',
        exposure: 0.72,
        hemiSky: '#cfe0ff',
        hemiGround: '#3d2c26',
        hemiIntensity: 0.3,
        keyColor: '#fff5ec',
        keyIntensity: 1.48,
        keyPos: [-1.85, 2.35, 2.15],
        rimColor: '#a8ceff',
        rimIntensity: 1.05,
        rimPos: [1.95, 1.7, -2.0],
        fillColor: '#f5e6dc',
        fillIntensity: 0.08,
        fillPos: [1.0, 1.0, 1.9],
        envIntensity: 0.38,
      };
    case 'painterly-cozy':
      return {
        backdrop: '#2f2018',
        exposure: 0.78,
        hemiSky: '#ffe3bc',
        hemiGround: '#7a4a33',
        hemiIntensity: 0.56,
        keyColor: '#ffd296',
        keyIntensity: 1.28,
        keyPos: [-1.35, 2.4, 2.5],
        rimColor: '#ffb469',
        rimIntensity: 0.78,
        rimPos: [1.8, 1.55, -2.05],
        fillColor: '#ffce99',
        fillIntensity: 0.34,
        fillPos: [0.85, 1.1, 2.1],
        envIntensity: 0.14,
      };
    case 'semi-realistic-illustrated':
      return {
        backdrop: '#181a2c',
        exposure: 0.84,
        hemiSky: '#cad8ff',
        hemiGround: '#4a325c',
        hemiIntensity: 0.42,
        keyColor: '#fff0dc',
        keyIntensity: 1.36,
        keyPos: [-1.65, 2.25, 2.35],
        rimColor: '#9ecbff',
        rimIntensity: 1.02,
        rimPos: [1.95, 1.65, -2.05],
        fillColor: '#7c98f0',
        fillIntensity: 0.28,
        fillPos: [0.95, 1.15, 2.0],
        envIntensity: 0.22,
      };
    case 'semi-realistic-anime':
      return {
        backdrop: '#17233b',
        exposure: 0.82,
        hemiSky: '#e0eeff',
        hemiGround: '#6c5274',
        hemiIntensity: 0.54,
        keyColor: '#fff8f2',
        keyIntensity: 1.24,
        keyPos: [-1.45, 2.1, 2.55],
        rimColor: render.rimColor || '#ffdfa8',
        rimIntensity: 0.92,
        rimPos: [1.85, 1.6, -2.1],
        fillColor: '#cfe2ff',
        fillIntensity: 0.36,
        fillPos: [0.7, 1.25, 2.15],
        envIntensity: 0.14,
      };
    case 'soft-anime-cel':
      return {
        backdrop: '#241c3c',
        exposure: 0.8,
        hemiSky: '#f4eeff',
        hemiGround: '#7a5d8c',
        hemiIntensity: 0.64,
        keyColor: '#ffffff',
        keyIntensity: 1.22,
        keyPos: [-1.25, 2.0, 2.65],
        rimColor: render.rimColor || '#ffffff',
        rimIntensity: 0.85,
        rimPos: [1.85, 1.55, -2.0],
        fillColor: '#eadfff',
        fillIntensity: 0.42,
        fillPos: [0.65, 1.3, 2.2],
        envIntensity: 0.04,
      };
  }
}

/**
 * Derive a continuous, universal 3D facial/shader profile from any ArtStyleRender
 * (built-in presets or user-customized styles).
 */
export function resolveStyleProfile(render: ArtStyleRender): RigStyleProfile {
  const theme = resolveStyleTheme(render);
  const eyeNorm = clamp01((render.eyeScale - 0.94) / 0.42);
  const noseNorm = render.nose === 'dot' ? 1 : render.nose === 'shaded' ? 0.65 : 0.15;
  const celBonus = render.cel ? 0.22 : 0;
  const stylization = clamp01(eyeNorm * 0.62 + noseNorm * 0.2 + celBonus);

  const celMix =
    theme === 'soft-anime-cel'
      ? 0.96
      : theme === 'semi-realistic-anime'
        ? 0.56
        : theme === 'semi-realistic-illustrated'
          ? 0.22
          : theme === 'painterly-cozy'
            ? 0.08
            : 0.0;

  const outlineWeight =
    theme === 'soft-anime-cel' ? 0.92 : theme === 'semi-realistic-anime' ? 0.46 : theme === 'semi-realistic-illustrated' ? 0.35 : 0.0;

  const painterlyStrength =
    theme === 'painterly-cozy' ? Math.max(0.92, clamp01(render.texture * 2.4)) : theme === 'semi-realistic-illustrated' ? 0.28 : 0.0;

  const poreStrength =
    theme === 'editorial-realism'
      ? 1.0
      : theme === 'semi-realistic-illustrated'
        ? 0.58
        : theme === 'painterly-cozy'
          ? 0.3
          : theme === 'semi-realistic-anime'
            ? 0.24
            : 0.14;

  const hairHaloStrength =
    theme === 'soft-anime-cel'
      ? 1.0
      : theme === 'semi-realistic-anime'
        ? 0.82
        : theme === 'semi-realistic-illustrated'
          ? 0.32
          : theme === 'painterly-cozy'
            ? 0.18
            : 0.06;

  const noseRefinement =
    theme === 'soft-anime-cel'
      ? 0.9
      : theme === 'semi-realistic-anime'
        ? 0.72
        : theme === 'semi-realistic-illustrated'
          ? 0.45
          : theme === 'painterly-cozy'
            ? 0.4
            : clamp01(lerp(0.25, 0.85, stylization));

  const cheekSmoothPasses = theme === 'soft-anime-cel' ? 3 : theme === 'semi-realistic-anime' || theme === 'painterly-cozy' ? 2 : 1;

  return {
    theme,
    stylization,
    faceNormalBlend: lerp(0.06, 0.44, celMix),
    eyeWidthScale: lerp(0.96, 1.12, eyeNorm),
    eyeHeightScale: lerp(0.9, 1.24, eyeNorm),
    irisRadiusRatio: lerp(0.41, 0.56, eyeNorm),
    catchlightStrength: lerp(0.55, 1.0, stylization),
    limbalStrength: lerp(0.36, 0.9, stylization),
    lashWeight: 0.55 + render.lashes * 0.85,
    browThicknessScale: lerp(1.04, 0.84, stylization),
    celMix,
    outlineWeight,
    painterlyStrength,
    noseRefinement,
    cheekSmoothPasses,
    poreStrength,
    hairHaloStrength,
    hairSheen: render.hairSheen,
  };
}

/** What attachments need to know about the active art style (T-2525). Read-only numbers, no renderer objects. */
export interface Rig3DStyleInfo {
  theme: StyleThemeId;
  stylization: number;
  celMix: number;
  outlineWeight: number;
  poreStrength: number;
  painterlyStrength: number;
  /**
   * How much fine surface detail (pores, folds, small bumps, vessels) suits the style: 1 for editorial realism down to
   * about 0.45 for soft anime cel. Forms stay the same; only fine relief and micro-contrast scale.
   */
  detailScale: number;
  /**
   * Anatomy Detail sizing (T-2531): appendage tessellation, relief slots and level. Live on an attachment's context:
   * the rig updates it in place on preset and distance-LOD changes. Absent from older Bases.
   */
  detail?: Rig3DDetailSizing;
}

const DETAIL_SCALE: Record<StyleThemeId, number> = {
  'editorial-realism': 1,
  'semi-realistic-illustrated': 0.85,
  'painterly-cozy': 0.72,
  'semi-realistic-anime': 0.66,
  'soft-anime-cel': 0.45,
};

export type ResolvedFaceArchetype = 'modern-anime' | 'soft-moe' | 'sharp-cool' | 'classic-90s' | 'manhwa' | 'realistic';

/** Resolve explicit character face archetype override or infer a style-native default. */
export function resolveEffectiveFaceArchetype(faceArchetype: string | undefined, profile: Pick<RigStyleProfile, 'theme'>): ResolvedFaceArchetype {
  if (
    faceArchetype === 'modern-anime' ||
    faceArchetype === 'soft-moe' ||
    faceArchetype === 'sharp-cool' ||
    faceArchetype === 'classic-90s' ||
    faceArchetype === 'manhwa'
  ) {
    return faceArchetype;
  }
  switch (profile.theme) {
    case 'soft-anime-cel':
      return 'soft-moe';
    case 'semi-realistic-illustrated':
      return 'manhwa';
    case 'painterly-cozy':
      return 'classic-90s';
    case 'editorial-realism':
      return 'realistic';
    default:
      return 'modern-anime';
  }
}

export function rigStyleInfo(profile: RigStyleProfile): Rig3DStyleInfo {
  return {
    theme: profile.theme,
    stylization: profile.stylization,
    celMix: profile.celMix,
    outlineWeight: profile.outlineWeight,
    poreStrength: profile.poreStrength,
    painterlyStrength: profile.painterlyStrength,
    detailScale: DETAIL_SCALE[profile.theme] ?? 0.75,
  };
}
