import type { ArtStyleRender } from '@lifesim/images';

export interface RigStyleProfile {
  /** 0 = photorealistic editorial, ~0.6 = semi-realistic anime, 1 = soft cel anime */
  stylization: number;
  /** Spherical head-normal blend for smooth facial lighting (higher in anime/cel) */
  faceNormalBlend: number;
  /** Masked Taubin smoothing iterations on realistic cheek/nasolabial folds */
  cheekSmoothPasses: number;
  /** 0..1 nose bridge/tip refinement for anime/cel styles */
  noseRefinement: number;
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
  /** Cel-vs-soft shadow mix */
  celMix: number;
  /** Hair anisotropic sheen multiplier */
  hairSheen: number;
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

/**
 * Derive a continuous, universal 3D facial/shader profile from any ArtStyleRender
 * (built-in presets or user-customized styles).
 */
export function resolveStyleProfile(render: ArtStyleRender): RigStyleProfile {
  const eyeNorm = clamp01((render.eyeScale - 0.94) / 0.42);
  const noseNorm = render.nose === 'dot' ? 1 : render.nose === 'shaded' ? 0.65 : 0.15;
  const celBonus = render.cel ? 0.18 : 0;
  const stylization = clamp01(eyeNorm * 0.66 + noseNorm * 0.22 + celBonus);

  const cheekSmoothPasses = stylization < 0.18 ? 0 : stylization < 0.45 ? 1 : stylization < 0.78 ? 3 : 4;

  return {
    stylization,
    faceNormalBlend: lerp(0.14, 0.84, stylization),
    cheekSmoothPasses,
    noseRefinement: lerp(0.0, 0.9, stylization),
    eyeWidthScale: lerp(0.94, 1.16, eyeNorm),
    eyeHeightScale: lerp(0.86, 1.38, eyeNorm),
    irisRadiusRatio: lerp(0.39, 0.62, eyeNorm),
    catchlightStrength: lerp(0.65, 1.0, stylization),
    limbalStrength: lerp(0.38, 0.88, stylization),
    lashWeight: 0.6 + render.lashes * 0.85,
    browThicknessScale: lerp(1.05, 0.82, stylization),
    celMix: render.cel ? 0.92 : lerp(0.12, 0.45, stylization),
    hairSheen: render.hairSheen,
  };
}
