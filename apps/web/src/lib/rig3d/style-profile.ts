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
        backdrop: '#10131c',
        exposure: 0.69,
        hemiSky: '#d4e2ff',
        hemiGround: '#4a362d',
        hemiIntensity: 0.36,
        keyColor: '#fff2e6',
        keyIntensity: 1.12,
        keyPos: [-1.75, 2.25, 2.3],
        rimColor: '#b8d4ff',
        rimIntensity: 0.78,
        rimPos: [1.9, 1.65, -2.05],
        fillColor: '#ffeede',
        fillIntensity: 0.12,
        fillPos: [0.95, 1.05, 1.95],
        envIntensity: 0.24,
      };
    case 'painterly-cozy':
      return {
        backdrop: '#241a16',
        exposure: 0.71,
        hemiSky: '#ffe6c4',
        hemiGround: '#6b4534',
        hemiIntensity: 0.5,
        keyColor: '#ffe0b2',
        keyIntensity: 1.12,
        keyPos: [-1.45, 2.35, 2.45],
        rimColor: '#ffc285',
        rimIntensity: 0.65,
        rimPos: [1.8, 1.55, -2.1],
        fillColor: '#ffd7ad',
        fillIntensity: 0.24,
        fillPos: [0.85, 1.1, 2.05],
        envIntensity: 0.18,
      };
    case 'semi-realistic-illustrated':
      return {
        backdrop: '#171926',
        exposure: 0.8,
        hemiSky: '#cfdcff',
        hemiGround: '#4b3854',
        hemiIntensity: 0.42,
        keyColor: '#fff3e8',
        keyIntensity: 1.26,
        keyPos: [-1.6, 2.2, 2.4],
        rimColor: '#c4dcff',
        rimIntensity: 0.84,
        rimPos: [1.95, 1.6, -2.1],
        fillColor: '#9fb4ff',
        fillIntensity: 0.2,
        fillPos: [0.9, 1.15, 2.0],
        envIntensity: 0.2,
      };
    case 'semi-realistic-anime':
      return {
        backdrop: '#151b2c',
        exposure: 0.73,
        hemiSky: '#dceaff',
        hemiGround: '#5e4a66',
        hemiIntensity: 0.48,
        keyColor: '#fff6ee',
        keyIntensity: 1.12,
        keyPos: [-1.5, 2.1, 2.5],
        rimColor: render.rimColor || '#ffe6c4',
        rimIntensity: 0.78,
        rimPos: [1.85, 1.6, -2.1],
        fillColor: '#cfe0ff',
        fillIntensity: 0.24,
        fillPos: [0.7, 1.2, 2.1],
        envIntensity: 0.16,
      };
    case 'soft-anime-cel':
      return {
        backdrop: '#1c182c',
        exposure: 0.74,
        hemiSky: '#efe8ff',
        hemiGround: '#6b537a',
        hemiIntensity: 0.56,
        keyColor: '#ffffff',
        keyIntensity: 1.12,
        keyPos: [-1.35, 2.05, 2.6],
        rimColor: render.rimColor || '#ffffff',
        rimIntensity: 0.68,
        rimPos: [1.85, 1.55, -2.0],
        fillColor: '#e4dcff',
        fillIntensity: 0.3,
        fillPos: [0.65, 1.25, 2.2],
        envIntensity: 0.08,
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
      ? 0.92
      : theme === 'semi-realistic-anime'
        ? 0.54
        : theme === 'semi-realistic-illustrated'
          ? 0.26
          : theme === 'painterly-cozy'
            ? 0.14
            : 0.0;

  const outlineWeight =
    theme === 'soft-anime-cel' ? 0.9 : theme === 'semi-realistic-anime' ? 0.42 : theme === 'semi-realistic-illustrated' ? 0.32 : 0.0;

  const painterlyStrength =
    theme === 'painterly-cozy' ? Math.max(0.82, clamp01(render.texture * 2.1)) : theme === 'semi-realistic-illustrated' ? 0.24 : 0.0;

  const poreStrength = theme === 'editorial-realism' ? 1.0 : theme === 'semi-realistic-illustrated' ? 0.35 : theme === 'painterly-cozy' ? 0.12 : 0.02;

  const hairHaloStrength =
    theme === 'soft-anime-cel'
      ? 0.95
      : theme === 'semi-realistic-anime'
        ? 0.68
        : theme === 'semi-realistic-illustrated'
          ? 0.28
          : theme === 'painterly-cozy'
            ? 0.14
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
