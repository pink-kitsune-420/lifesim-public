import type { ArtStyleRender } from '@lifesim/images';
import type { MotionCadencePolicy } from '../presentation/motion-cadence';
import type { Rig3DDetailSizing } from './anatomy-detail';
import { targetsOfBody, type StyledProportionTargets } from './anime-body-shape';
import {
  inferLegacyThemeFromRender,
  resolveRenderStyleFromRender,
  type LegacyStyleThemeId,
  type RenderStyleFlatShaderId,
  type RenderStyleId,
  type RenderStyleOverlayPass,
} from './render-styles';

export type StyleThemeId = LegacyStyleThemeId;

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
  selfShadows: boolean;
}

export interface RigStyleProfile {
  theme: StyleThemeId;
  /** Canonical unified RenderStyle profile id (Phase 6). */
  renderStyleId?: RenderStyleId;
  /** Explicit body-shape blend 0..1 (decoupled from stylization curve). */
  bodyShapeAmount?: number;
  /** Optional custom proportion targets (e.g. Chibi). */
  bodyTargets?: Readonly<StyledProportionTargets>;
  /** The body type and face type somebody chose, if they did. */
  bodyType?: string;
  face?: ArtStyleRender['face'];
  /** Informational stature multiplier relative to neutral realism. */
  statureMultiplier?: number;
  /** True when the style uses chibi proportions (guards against double-chibi). */
  chibiMode?: boolean;
  /** Shadow tone bands: 0 continuous PBR, 2 hard 2-tone cel, 3 lit/shadow/core. */
  toneBands?: 0 | 2 | 3;
  /** Explicit Phase 3 line-art amount (0..1). */
  lineArtAmount?: number;
  /** Explicit outer hull width in CSS pixels. */
  hullPx?: number;
  /** Inner part-ID line ratio relative to hullPx. */
  innerLineRatio?: number;
  /** Default flat shader resolved when viewport shader is 'auto'. */
  defaultFlatStyle?: RenderStyleFlatShaderId;
  /** Post-process overlay pass required by this style (even in 3D). */
  overlayPass?: RenderStyleOverlayPass;
  /** Default motion cadence policy (Phase 5). */
  motion?: Readonly<MotionCadencePolicy>;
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
  return render.renderStyleId ? resolveRenderStyleFromRender(render).legacyThemeId : inferLegacyThemeFromRender(render);
}

/** Compute style-matched 3-point lighting mood, tone exposure, IBL intensity, and backdrop atmosphere. */
export function resolveStudioLighting(render: ArtStyleRender): StudioLightingPreset {
  const rs = resolveRenderStyleFromRender(render);
  const L = rs.shading.lighting;
  const keepRimFromRender = rs.legacyThemeId === 'semi-realistic-anime' || rs.legacyThemeId === 'soft-anime-cel';
  return {
    backdrop: L.backdrop,
    exposure: L.exposure,
    hemiSky: L.hemiSky,
    hemiGround: L.hemiGround,
    hemiIntensity: L.hemiIntensity,
    keyColor: L.keyColor,
    keyIntensity: L.keyIntensity,
    keyPos: [...L.keyPos] as [number, number, number],
    rimColor: keepRimFromRender && render.rimColor ? render.rimColor : L.rimColor,
    rimIntensity: L.rimIntensity,
    rimPos: [...L.rimPos] as [number, number, number],
    fillColor: L.fillColor,
    fillIntensity: L.fillIntensity,
    fillPos: [...L.fillPos] as [number, number, number],
    envIntensity: L.envIntensity,
    selfShadows: !!L.selfShadows,
  };
}

/**
 * Derive a continuous, universal 3D facial/shader profile from any ArtStyleRender
 * (unified RenderStyle presets or user-customized styles).
 */
export function resolveStyleProfile(render: ArtStyleRender): RigStyleProfile {
  const rs = resolveRenderStyleFromRender(render);
  const theme = rs.legacyThemeId;
  const eyeNorm = clamp01((render.eyeScale - 0.94) / 0.42);
  const noseNorm = render.nose === 'dot' ? 1 : render.nose === 'shaded' ? 0.65 : 0.15;
  const celBonus = render.cel ? 0.22 : 0;
  const stylization = render.renderStyleId ? rs.stylization : clamp01(eyeNorm * 0.62 + noseNorm * 0.2 + celBonus);

  const celMix = rs.shading.celMix;
  const outlineWeight = rs.lineArt.outlineWeight;
  const painterlyStrength =
    rs.id === 'painterly-cozy' ? Math.max(rs.surface.painterlyStrength, clamp01(render.texture * 2.4)) : rs.surface.painterlyStrength;
  const poreStrength = rs.surface.poreStrength;
  const hairHaloStrength = rs.surface.hairHaloStrength;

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
    renderStyleId: rs.id,
    // A body type somebody chose takes the place of the style's own, at full strength.
    bodyShapeAmount: render.body ? 1 : rs.bodyShape.amount,
    bodyTargets: render.body ? targetsOfBody(render.body.shape) : rs.bodyShape.targets,
    ...(render.body ? { bodyType: render.body.id } : {}),
    ...(render.face ? { face: render.face } : {}),
    statureMultiplier: rs.bodyShape.statureMultiplier,
    chibiMode: render.body ? false : rs.bodyShape.chibiMode,
    toneBands: rs.shading.toneBands,
    lineArtAmount: rs.lineArt.lineArtAmount,
    hullPx: rs.lineArt.hullPx,
    innerLineRatio: rs.lineArt.innerLineRatio,
    defaultFlatStyle: rs.legacyFlatStyleId,
    overlayPass: rs.surface.overlayPass,
    motion: rs.motion,
    stylization,
    faceNormalBlend: rs.shading.faceNormalBlend,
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
    hairSheen: render.renderStyleId ? rs.surface.hairSheen : render.hairSheen,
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

export type ResolvedFaceArchetype = 'modern-anime' | 'soft-moe' | 'sharp-cool' | 'classic-90s' | 'manhwa' | 'realistic';

const FACE_ARCHETYPES: ReadonlySet<string> = new Set(['modern-anime', 'soft-moe', 'sharp-cool', 'classic-90s', 'manhwa', 'realistic']);

/** The face whose shape somebody has: the one a chosen face type starts from, whatever art style draws it. */
export function shapedFaceArchetype(faceArchetype: string | undefined, profile: Pick<RigStyleProfile, 'theme' | 'face'>): ResolvedFaceArchetype {
  const like = profile.face?.like;
  return like && FACE_ARCHETYPES.has(like) ? (like as ResolvedFaceArchetype) : resolveEffectiveFaceArchetype(faceArchetype, profile);
}

/** Resolve explicit character face archetype override or infer a style-native default. */
export function resolveEffectiveFaceArchetype(
  faceArchetype: string | undefined,
  profile: Pick<RigStyleProfile, 'theme' | 'face'>,
): ResolvedFaceArchetype {
  // Every named archetype is a way of drawing an anime face, and most characters were given one at random.
  if (profile.theme === 'editorial-realism') return 'realistic';
  // A chosen face type is everybody's. Lifelike features in a drawn style get the most grown-up of the drawn ones.
  const like = profile.face?.like;
  if (like && FACE_ARCHETYPES.has(like)) return like === 'realistic' ? 'manhwa' : (like as ResolvedFaceArchetype);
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
    default:
      return 'modern-anime';
  }
}

export function rigStyleInfo(profile: RigStyleProfile): Rig3DStyleInfo {
  const detailScale = resolveRenderStyleFromRender({
    shading: profile.celMix,
    cel: profile.theme === 'soft-anime-cel',
    rimLight: 0.5,
    rimColor: '#ffffff',
    line: profile.outlineWeight,
    lineColor: '#231928',
    eyeScale: 1.1,
    lashes: 0.5,
    irisGradient: true,
    catchlights: 1,
    hairSheen: profile.hairSheen,
    hairStrands: 4,
    blush: 0.2,
    saturation: 1,
    warmth: 0,
    nose: 'shaded',
    backdrop: profile.theme === 'editorial-realism' ? 'editorial' : profile.theme === 'painterly-cozy' ? 'painterly' : 'studio',
    texture: profile.painterlyStrength,
    ...(profile.renderStyleId ? { renderStyleId: profile.renderStyleId } : {}),
  }).surface.detailScale;
  return {
    theme: profile.theme,
    stylization: profile.stylization,
    celMix: profile.celMix,
    outlineWeight: profile.outlineWeight,
    poreStrength: profile.poreStrength,
    painterlyStrength: profile.painterlyStrength,
    detailScale,
  };
}
