// Canonical RenderStyle profile registry (Phase 6).
// Unifies StyleThemeId (3D shading/lighting/body-shape), FLAT_2D_STYLE_OPTIONS (flat shaders/overlays),
// line-art parameters, chibi body targets, and Phase 5 stepped motion cadence into one source of truth.
import type { ArtStyleId, ArtStyleRender, ArtStyleSetting } from '@lifesim/images';
import { CADENCE_12FPS_POLICY, CADENCE_24FPS_POLICY, SMOOTH_CADENCE_POLICY, type MotionCadencePolicy } from '../presentation/motion-cadence';
import { ANIME_PROPORTION_TARGETS, CHIBI_PROPORTION_TARGETS, type StyledProportionTargets } from './anime-body-shape';

export type LegacyStyleThemeId = 'editorial-realism' | 'painterly-cozy' | 'semi-realistic-illustrated' | 'semi-realistic-anime' | 'soft-anime-cel';

export type RenderStyleFlatShaderId = 'cel' | 'drawn-anime' | 'comic-halftone' | 'watercolor' | 'pixel-art' | 'pixel-modern';
export type RenderStyleOverlayPass = 'none' | 'watercolor-paper' | 'comic-frame' | 'pixel-retro' | 'pixel-modern';
export type RenderStylePuppetIllustration = 'ink' | 'paint' | 'cel' | 'paper' | 'pixel';
export type RenderStyleRendererKind = '3d' | '2.5d' | 'flat-2d' | 'sprite';

export type BuiltinRenderStyleId =
  | 'modern-anime-cel'
  | 'hard-cel'
  | 'soft-anime-cel'
  | 'semi-realistic-illustrated'
  | 'painterly-cozy'
  | 'editorial-realism'
  | 'watercolor'
  | 'comic-halftone'
  | 'pixel-art'
  | 'pixel-modern'
  | 'chibi';

export type RenderStyleId = BuiltinRenderStyleId | (string & {});

export interface RenderStyleLighting {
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
  /**
   * Hair, nose and chin throw real shadows on the body, and `envIntensity` sets how far the room's soft light fills them in.
   * For styles without drawn shading; the others keep the full soft light they were drawn for.
   */
  selfShadows?: boolean;
}

export interface RenderStyleDesignedShading {
  amount: number;
  threshold: number;
  core: number;
  coreGap: number;
  shadow: string;
  coreShadow: string;
}

export interface RenderStyleBodyShape {
  /** Explicit 0..1 body-shape blend (decoupled from the stylization curve per owner decision). */
  amount: number;
  /** Optional custom targets (defaults to ANIME_PROPORTION_TARGETS when omitted). */
  targets?: Readonly<StyledProportionTargets>;
  /** Reference stature multiplier relative to neutral realism (informational & cache key). */
  statureMultiplier: number;
  /** True for super-deformed chibi proportions (prevents double-chibi scaling). */
  chibiMode?: boolean;
}

export interface RenderStyleShading {
  celMix: number;
  /** 0 = continuous PBR, 2 = crisp 2-tone cel, 3 = 3-tone (lit / shadow / core). */
  toneBands: 0 | 2 | 3;
  faceNormalBlend: number;
  designedShading: Readonly<RenderStyleDesignedShading>;
  lighting: Readonly<RenderStyleLighting>;
  /** ACES-tuned exposure fed into flatExposure() for Khronos PBR Neutral in 2.5D/flat pass. */
  flatExposure: number;
}

export interface RenderStyleLineArt {
  outlineWeight: number;
  lineArtAmount: number;
  hullPx: number;
  innerLineRatio: number;
  inkColor: string;
  flatInkGain: number;
  grazingInk: number;
  enableCreases: boolean;
}

export interface RenderStyleSurface {
  poreStrength: number;
  painterlyStrength: number;
  hairHaloStrength: number;
  hairSheen: number;
  detailScale: number;
  flatCelMix: number;
  flatWarmth: number;
  flatFaceFlatten: number;
  flatShadowTint: string;
  flatBackdrop: string;
  overlayPass: RenderStyleOverlayPass;
  puppetIllustration: RenderStylePuppetIllustration;
}

export interface RenderStyle {
  id: RenderStyleId;
  label: string;
  shortLabel: string;
  description: string;
  legacyThemeId: LegacyStyleThemeId;
  legacyArtStyleId: Exclude<ArtStyleId, 'custom'>;
  legacyFlatStyleId: RenderStyleFlatShaderId;
  aliases: readonly string[];
  stylization: number;
  bodyShape: Readonly<RenderStyleBodyShape>;
  shading: Readonly<RenderStyleShading>;
  lineArt: Readonly<RenderStyleLineArt>;
  surface: Readonly<RenderStyleSurface>;
  motion: Readonly<MotionCadencePolicy>;
  renderers: readonly RenderStyleRendererKind[];
  builtin?: boolean;
}

export const DEFAULT_RENDER_STYLE_ID: BuiltinRenderStyleId = 'modern-anime-cel';

const ALL_RENDERERS: readonly RenderStyleRendererKind[] = ['3d', '2.5d', 'flat-2d', 'sprite'];

const LIGHTING_EDITORIAL: RenderStyleLighting = {
  backdrop: '#0f1218',
  exposure: 1.05,
  hemiSky: '#cfe0ff',
  hemiGround: '#3d2c26',
  hemiIntensity: 0.3,
  keyColor: '#fff5ec',
  keyIntensity: 3.8,
  keyPos: [-1.85, 2.35, 2.15],
  rimColor: '#a8ceff',
  rimIntensity: 2,
  rimPos: [1.95, 1.7, -2.0],
  fillColor: '#f5e6dc',
  fillIntensity: 0.3,
  fillPos: [1.0, 1.0, 1.9],
  envIntensity: 0.22,
  selfShadows: true,
};

const LIGHTING_PAINTERLY: RenderStyleLighting = {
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

const LIGHTING_ILLUSTRATED: RenderStyleLighting = {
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

const LIGHTING_MODERN_ANIME: RenderStyleLighting = {
  backdrop: '#17233b',
  exposure: 0.82,
  hemiSky: '#e0eeff',
  hemiGround: '#6c5274',
  hemiIntensity: 0.54,
  keyColor: '#fff8f2',
  keyIntensity: 1.24,
  keyPos: [-1.45, 2.1, 2.55],
  rimColor: '#ffe7c7',
  rimIntensity: 0.92,
  rimPos: [1.85, 1.6, -2.1],
  fillColor: '#cfe2ff',
  fillIntensity: 0.36,
  fillPos: [0.7, 1.25, 2.15],
  envIntensity: 0.14,
};

const LIGHTING_SOFT_CEL: RenderStyleLighting = {
  backdrop: '#241c3c',
  exposure: 0.8,
  hemiSky: '#f4eeff',
  hemiGround: '#7a5d8c',
  hemiIntensity: 0.64,
  keyColor: '#ffffff',
  keyIntensity: 1.22,
  keyPos: [-1.25, 2.0, 2.65],
  rimColor: '#ffffff',
  rimIntensity: 0.85,
  rimPos: [1.85, 1.55, -2.0],
  fillColor: '#eadfff',
  fillIntensity: 0.42,
  fillPos: [0.65, 1.3, 2.2],
  envIntensity: 0.04,
};

const LIGHTING_HARD_CEL: RenderStyleLighting = {
  backdrop: '#1c1830',
  exposure: 0.81,
  hemiSky: '#f0ecff',
  hemiGround: '#593c70',
  hemiIntensity: 0.56,
  keyColor: '#ffffff',
  keyIntensity: 1.34,
  keyPos: [-1.55, 2.15, 2.45],
  rimColor: '#fff4de',
  rimIntensity: 0.96,
  rimPos: [1.9, 1.65, -2.0],
  fillColor: '#dfd4ff',
  fillIntensity: 0.24,
  fillPos: [0.75, 1.2, 2.1],
  envIntensity: 0.04,
};

export const BUILTIN_RENDER_STYLES: readonly RenderStyle[] = [
  {
    id: 'modern-anime-cel',
    label: 'Modern Anime Cel',
    shortLabel: 'Modern Anime',
    description: 'Flagship modern anime look: balanced adult anime proportions, soft cel shading, colored ink and 24 FPS cadence.',
    legacyThemeId: 'semi-realistic-anime',
    legacyArtStyleId: 'semi-realistic-anime',
    legacyFlatStyleId: 'drawn-anime',
    aliases: ['semi-realistic-anime', 'modern-anime', 'drawn-anime'],
    stylization: 0.58,
    bodyShape: {
      amount: 0.85,
      targets: ANIME_PROPORTION_TARGETS,
      statureMultiplier: 1.03,
    },
    shading: {
      celMix: 0.56,
      toneBands: 3,
      faceNormalBlend: 0.06 + (0.44 - 0.06) * 0.56,
      designedShading: { amount: 1.0, threshold: 0.08, core: 1, coreGap: 0.55, shadow: '#d0aab6', coreShadow: '#cbb2c2' },
      lighting: LIGHTING_MODERN_ANIME,
      flatExposure: 0.96,
    },
    lineArt: {
      outlineWeight: 0.46,
      lineArtAmount: 1.0,
      hullPx: 1.1 + 0.46 * 0.75,
      innerLineRatio: 0.72,
      inkColor: '#3a222b',
      flatInkGain: 1.04,
      grazingInk: 0.2,
      enableCreases: true,
    },
    surface: {
      poreStrength: 0.24,
      painterlyStrength: 0.0,
      hairHaloStrength: 0.82,
      hairSheen: 0.78,
      detailScale: 0.66,
      flatCelMix: 0.82,
      flatWarmth: 0.14,
      flatFaceFlatten: 0.58,
      flatShadowTint: '#c29cae',
      flatBackdrop: '#1b2640',
      overlayPass: 'none',
      puppetIllustration: 'ink',
    },
    motion: { ...CADENCE_24FPS_POLICY },
    renderers: ALL_RENDERERS,
    builtin: true,
  },
  {
    id: 'hard-cel',
    label: 'Anime Hard Cel',
    shortLabel: 'Hard Cel',
    description: 'High-impact hard 2-tone cel shading, bold tapered dark-plum ink and stepped 12 FPS limited animation with stepped camera turns.',
    legacyThemeId: 'soft-anime-cel',
    legacyArtStyleId: 'soft-anime-cel',
    legacyFlatStyleId: 'cel',
    aliases: ['cel', 'hard-anime-cel'],
    stylization: 0.92,
    bodyShape: {
      amount: 0.85,
      targets: ANIME_PROPORTION_TARGETS,
      statureMultiplier: 1.04,
    },
    shading: {
      celMix: 1.0,
      toneBands: 2,
      faceNormalBlend: 0.44,
      designedShading: { amount: 1.0, threshold: 0.13, core: 0, coreGap: 0.55, shadow: '#b492c0', coreShadow: '#a884b8' },
      lighting: LIGHTING_HARD_CEL,
      flatExposure: 0.97,
    },
    lineArt: {
      outlineWeight: 1.0,
      lineArtAmount: 1.0,
      hullPx: 2.05,
      innerLineRatio: 0.78,
      inkColor: '#171120',
      flatInkGain: 1.38,
      grazingInk: 0.28,
      enableCreases: true,
    },
    surface: {
      poreStrength: 0.08,
      painterlyStrength: 0.0,
      hairHaloStrength: 1.0,
      hairSheen: 0.94,
      detailScale: 0.42,
      flatCelMix: 1.0,
      flatWarmth: 0.1,
      flatFaceFlatten: 0.86,
      flatShadowTint: '#a682b8',
      flatBackdrop: '#1e1933',
      overlayPass: 'none',
      puppetIllustration: 'cel',
    },
    motion: { ...CADENCE_12FPS_POLICY },
    renderers: ALL_RENDERERS,
    builtin: true,
  },
  {
    id: 'soft-anime-cel',
    label: 'Soft Anime',
    shortLabel: 'Soft Anime',
    description: 'Vibrant TV/OVA cel animation with full anime proportions, luminous hair halo, clean outlines and 24 FPS cadence.',
    legacyThemeId: 'soft-anime-cel',
    legacyArtStyleId: 'soft-anime-cel',
    legacyFlatStyleId: 'drawn-anime',
    aliases: ['anime-cel'],
    stylization: 1.0,
    bodyShape: {
      amount: 1.0,
      targets: ANIME_PROPORTION_TARGETS,
      statureMultiplier: 1.05,
    },
    shading: {
      celMix: 0.96,
      toneBands: 2,
      faceNormalBlend: 0.06 + (0.44 - 0.06) * 0.96,
      designedShading: { amount: 1.0, threshold: 0.1, core: 0, coreGap: 0.55, shadow: '#cdb0d2', coreShadow: '#c8b4cf' },
      lighting: LIGHTING_SOFT_CEL,
      flatExposure: 0.96,
    },
    lineArt: {
      outlineWeight: 0.92,
      lineArtAmount: 1.0,
      hullPx: 1.1 + 0.92 * 0.75,
      innerLineRatio: 0.72,
      inkColor: '#1f1828',
      flatInkGain: 1.24,
      grazingInk: 0.24,
      enableCreases: true,
    },
    surface: {
      poreStrength: 0.14,
      painterlyStrength: 0.0,
      hairHaloStrength: 1.0,
      hairSheen: 0.9,
      detailScale: 0.45,
      flatCelMix: 0.96,
      flatWarmth: 0.12,
      flatFaceFlatten: 0.78,
      flatShadowTint: '#bda0c8',
      flatBackdrop: '#261e3e',
      overlayPass: 'none',
      puppetIllustration: 'ink',
    },
    motion: { ...CADENCE_24FPS_POLICY },
    renderers: ALL_RENDERERS,
    builtin: true,
  },
  {
    id: 'semi-realistic-illustrated',
    label: 'Semi-Realistic Illustrated',
    shortLabel: 'Illustrated',
    description: 'Graphic-novel and manhwa illustration with unshaped natural proportions (bodyShape = 0), cool-violet shadows and smooth motion.',
    legacyThemeId: 'semi-realistic-illustrated',
    legacyArtStyleId: 'semi-realistic-illustrated',
    legacyFlatStyleId: 'comic-halftone',
    aliases: ['graphic-comic'],
    stylization: 0.2,
    bodyShape: {
      // Explicit zero per 2026-12-19 owner decision: decoupled from stylization curve.
      amount: 0,
      targets: ANIME_PROPORTION_TARGETS,
      statureMultiplier: 1.0,
    },
    shading: {
      celMix: 0.22,
      toneBands: 3,
      faceNormalBlend: 0.06 + (0.44 - 0.06) * 0.22,
      designedShading: { amount: 0.35, threshold: 0.02, core: 1, coreGap: 0.5, shadow: '#b4b4d2', coreShadow: '#c0c0d8' },
      lighting: LIGHTING_ILLUSTRATED,
      flatExposure: 0.96,
    },
    lineArt: {
      outlineWeight: 0.35,
      lineArtAmount: 0.35,
      hullPx: 1.1 + 0.35 * 0.75,
      innerLineRatio: 0.72,
      inkColor: '#1c1a29',
      flatInkGain: 1.22,
      grazingInk: 0.28,
      enableCreases: true,
    },
    surface: {
      poreStrength: 0.58,
      painterlyStrength: 0.28,
      hairHaloStrength: 0.32,
      hairSheen: 0.56,
      detailScale: 0.85,
      flatCelMix: 0.8,
      flatWarmth: 0.1,
      flatFaceFlatten: 0.36,
      flatShadowTint: '#8e92c6',
      flatBackdrop: '#1b1d30',
      overlayPass: 'none',
      puppetIllustration: 'paper',
    },
    motion: { ...SMOOTH_CADENCE_POLICY },
    renderers: ALL_RENDERERS,
    builtin: true,
  },
  {
    id: 'painterly-cozy',
    label: 'Painterly Cozy',
    shortLabel: 'Painterly',
    description: 'Warm storybook gouache lighting, soft brushwork texture, delicate contours and 24 FPS cadence.',
    legacyThemeId: 'painterly-cozy',
    legacyArtStyleId: 'painterly-cozy',
    legacyFlatStyleId: 'watercolor',
    aliases: [],
    stylization: 0.38,
    bodyShape: {
      amount: 0.25,
      targets: ANIME_PROPORTION_TARGETS,
      statureMultiplier: 1.01,
    },
    shading: {
      celMix: 0.08,
      toneBands: 2,
      faceNormalBlend: 0.06 + (0.44 - 0.06) * 0.08,
      designedShading: { amount: 0.25, threshold: 0.0, core: 0, coreGap: 0.5, shadow: '#d0ac9e', coreShadow: '#ccb4aa' },
      lighting: LIGHTING_PAINTERLY,
      flatExposure: 0.96,
    },
    lineArt: {
      outlineWeight: 0.0,
      lineArtAmount: 0.25,
      hullPx: 1.1,
      innerLineRatio: 0.72,
      inkColor: '#4a332b',
      flatInkGain: 0.54,
      grazingInk: 0.12,
      enableCreases: true,
    },
    surface: {
      poreStrength: 0.3,
      painterlyStrength: 0.92,
      hairHaloStrength: 0.18,
      hairSheen: 0.38,
      detailScale: 0.72,
      flatCelMix: 0.42,
      flatWarmth: 0.26,
      flatFaceFlatten: 0.44,
      flatShadowTint: '#c49482',
      flatBackdrop: '#31221a',
      overlayPass: 'none',
      puppetIllustration: 'paint',
    },
    motion: { ...CADENCE_24FPS_POLICY },
    renderers: ALL_RENDERERS,
    builtin: true,
  },
  {
    id: 'editorial-realism',
    label: 'Editorial Realism',
    shortLabel: 'Realism',
    description: 'Lineless studio photography with natural proportions (bodyShape = 0), PBR Neutral exposure and smooth motion.',
    legacyThemeId: 'editorial-realism',
    legacyArtStyleId: 'editorial-realism',
    legacyFlatStyleId: 'cel',
    aliases: ['studio-photo'],
    stylization: 0.0,
    bodyShape: {
      amount: 0,
      targets: ANIME_PROPORTION_TARGETS,
      statureMultiplier: 1.0,
    },
    shading: {
      celMix: 0.0,
      toneBands: 0,
      faceNormalBlend: 0.06,
      designedShading: { amount: 0, threshold: 0.0, core: 0, coreGap: 0.5, shadow: '#b4b4c0', coreShadow: '#c0c0c8' },
      lighting: LIGHTING_EDITORIAL,
      flatExposure: 0.96,
    },
    lineArt: {
      outlineWeight: 0.0,
      lineArtAmount: 0.0,
      hullPx: 1.1,
      innerLineRatio: 0.72,
      inkColor: '#25262b',
      flatInkGain: 0.28,
      grazingInk: 0.08,
      enableCreases: false,
    },
    surface: {
      poreStrength: 1.0,
      painterlyStrength: 0.0,
      hairHaloStrength: 0.06,
      hairSheen: 0.48,
      detailScale: 1.0,
      flatCelMix: 0.22,
      flatWarmth: 0.08,
      flatFaceFlatten: 0.1,
      flatShadowTint: '#a8a8b4',
      flatBackdrop: '#131720',
      overlayPass: 'none',
      puppetIllustration: 'cel',
    },
    motion: { ...SMOOTH_CADENCE_POLICY },
    renderers: ALL_RENDERERS,
    builtin: true,
  },
  {
    id: 'watercolor',
    label: 'Watercolor',
    shortLabel: 'Watercolor',
    description: 'Translucent watercolor wash with sepia linework, paper-edge vignette and gentle 24 FPS cadence.',
    legacyThemeId: 'painterly-cozy',
    legacyArtStyleId: 'painterly-cozy',
    legacyFlatStyleId: 'watercolor',
    aliases: ['watercolor-wash'],
    stylization: 0.42,
    bodyShape: {
      amount: 0.3,
      targets: ANIME_PROPORTION_TARGETS,
      statureMultiplier: 1.01,
    },
    shading: {
      celMix: 0.12,
      toneBands: 2,
      faceNormalBlend: 0.14,
      designedShading: { amount: 0.35, threshold: 0.02, core: 0, coreGap: 0.5, shadow: '#cf9e8e', coreShadow: '#c9a69a' },
      lighting: LIGHTING_PAINTERLY,
      flatExposure: 0.98,
    },
    lineArt: {
      outlineWeight: 0.18,
      lineArtAmount: 0.35,
      hullPx: 1.15,
      innerLineRatio: 0.65,
      inkColor: '#4c3329',
      flatInkGain: 0.58,
      grazingInk: 0.1,
      enableCreases: true,
    },
    surface: {
      poreStrength: 0.2,
      painterlyStrength: 0.98,
      hairHaloStrength: 0.18,
      hairSheen: 0.38,
      detailScale: 0.68,
      flatCelMix: 0.36,
      flatWarmth: 0.28,
      flatFaceFlatten: 0.52,
      flatShadowTint: '#c69382',
      flatBackdrop: '#34261e',
      overlayPass: 'watercolor-paper',
      puppetIllustration: 'paint',
    },
    motion: { ...CADENCE_24FPS_POLICY },
    renderers: ALL_RENDERERS,
    builtin: true,
  },
  {
    id: 'comic-halftone',
    label: 'Comic Halftone',
    shortLabel: 'Comic',
    description: 'High-contrast graphic comic ink with crisp panel border, halftone shading and stepped 12 FPS motion.',
    legacyThemeId: 'semi-realistic-illustrated',
    legacyArtStyleId: 'semi-realistic-illustrated',
    legacyFlatStyleId: 'comic-halftone',
    aliases: [],
    stylization: 0.55,
    bodyShape: {
      amount: 0.2,
      targets: ANIME_PROPORTION_TARGETS,
      statureMultiplier: 1.01,
    },
    shading: {
      celMix: 0.92,
      toneBands: 2,
      faceNormalBlend: 0.28,
      designedShading: { amount: 0.85, threshold: 0.06, core: 0, coreGap: 0.5, shadow: '#9699cb', coreShadow: '#8588be' },
      lighting: LIGHTING_ILLUSTRATED,
      flatExposure: 0.96,
    },
    lineArt: {
      outlineWeight: 0.88,
      lineArtAmount: 0.95,
      hullPx: 1.88,
      innerLineRatio: 0.78,
      inkColor: '#15131f',
      flatInkGain: 1.42,
      grazingInk: 0.3,
      enableCreases: true,
    },
    surface: {
      poreStrength: 0.28,
      painterlyStrength: 0.16,
      hairHaloStrength: 0.48,
      hairSheen: 0.62,
      detailScale: 0.7,
      flatCelMix: 0.95,
      flatWarmth: 0.06,
      flatFaceFlatten: 0.48,
      flatShadowTint: '#7c7fb4',
      flatBackdrop: '#1b1d30',
      overlayPass: 'comic-frame',
      puppetIllustration: 'paper',
    },
    motion: { ...CADENCE_12FPS_POLICY },
    renderers: ALL_RENDERERS,
    builtin: true,
  },
  {
    id: 'pixel-art',
    label: 'Pixel Art',
    shortLabel: 'Retro Pixel',
    description: '16-bit retro pixel grid with dark perimeter outline, crisp 2-tone cel cuts and stepped 12 FPS motion.',
    legacyThemeId: 'soft-anime-cel',
    legacyArtStyleId: 'soft-anime-cel',
    legacyFlatStyleId: 'pixel-art',
    aliases: ['retro-pixel'],
    stylization: 0.9,
    bodyShape: {
      amount: 0.8,
      targets: ANIME_PROPORTION_TARGETS,
      statureMultiplier: 1.03,
    },
    shading: {
      celMix: 0.98,
      toneBands: 2,
      faceNormalBlend: 0.42,
      designedShading: { amount: 1.0, threshold: 0.1, core: 0, coreGap: 0.55, shadow: '#baa0cc', coreShadow: '#b094c2' },
      lighting: LIGHTING_SOFT_CEL,
      flatExposure: 0.96,
    },
    lineArt: {
      outlineWeight: 0.9,
      lineArtAmount: 1.0,
      hullPx: 1.78,
      innerLineRatio: 0.72,
      inkColor: '#191422',
      flatInkGain: 1.22,
      grazingInk: 0.22,
      enableCreases: true,
    },
    surface: {
      poreStrength: 0.08,
      painterlyStrength: 0.0,
      hairHaloStrength: 0.92,
      hairSheen: 0.82,
      detailScale: 0.42,
      flatCelMix: 0.98,
      flatWarmth: 0.1,
      flatFaceFlatten: 0.82,
      flatShadowTint: '#a48eb8',
      flatBackdrop: '#231c3a',
      overlayPass: 'pixel-retro',
      puppetIllustration: 'pixel',
    },
    motion: { cadence: '12fps', holdFrames: 1, poseHoldFrames: 0, stepCameraTurn: true },
    renderers: ALL_RENDERERS,
    builtin: true,
  },
  {
    id: 'pixel-modern',
    label: 'Pixel Modern',
    shortLabel: 'Modern Pixel',
    description: 'Hi-bit HD-2D pixel art with richer 3-tone ramps, selective tinted outlines and stepped 12 FPS motion.',
    legacyThemeId: 'semi-realistic-anime',
    legacyArtStyleId: 'semi-realistic-anime',
    legacyFlatStyleId: 'pixel-modern',
    aliases: ['modern-pixel'],
    stylization: 0.76,
    bodyShape: {
      amount: 0.65,
      targets: ANIME_PROPORTION_TARGETS,
      statureMultiplier: 1.03,
    },
    shading: {
      celMix: 0.86,
      toneBands: 3,
      faceNormalBlend: 0.34,
      designedShading: { amount: 1.0, threshold: 0.08, core: 1, coreGap: 0.52, shadow: '#c2a4be', coreShadow: '#b898b6' },
      lighting: LIGHTING_MODERN_ANIME,
      flatExposure: 0.96,
    },
    lineArt: {
      outlineWeight: 0.72,
      lineArtAmount: 1.0,
      hullPx: 1.62,
      innerLineRatio: 0.72,
      inkColor: '#251b30',
      flatInkGain: 0.9,
      grazingInk: 0.14,
      enableCreases: true,
    },
    surface: {
      poreStrength: 0.14,
      painterlyStrength: 0.0,
      hairHaloStrength: 0.86,
      hairSheen: 0.82,
      detailScale: 0.55,
      flatCelMix: 0.86,
      flatWarmth: 0.16,
      flatFaceFlatten: 0.68,
      flatShadowTint: '#b498c0',
      flatBackdrop: '#1b2640',
      overlayPass: 'pixel-modern',
      puppetIllustration: 'pixel',
    },
    motion: { cadence: '12fps', holdFrames: 1, poseHoldFrames: 0, stepCameraTurn: true },
    renderers: ALL_RENDERERS,
    builtin: true,
  },
  {
    id: 'chibi',
    label: 'Chibi',
    shortLabel: 'Chibi',
    description:
      'Compact super-deformed proportions (~3.5–4 heads tall, ~0.68× stature, larger head), crisp cel shading, expressive ink and 24 FPS cadence.',
    legacyThemeId: 'soft-anime-cel',
    legacyArtStyleId: 'soft-anime-cel',
    legacyFlatStyleId: 'drawn-anime',
    aliases: [],
    stylization: 1.0,
    bodyShape: {
      amount: 1.0,
      targets: CHIBI_PROPORTION_TARGETS,
      statureMultiplier: 0.68,
      chibiMode: true,
    },
    shading: {
      celMix: 0.96,
      toneBands: 2,
      faceNormalBlend: 0.44,
      designedShading: { amount: 1.0, threshold: 0.1, core: 0, coreGap: 0.55, shadow: '#d2b2cf', coreShadow: '#c8a8c9' },
      lighting: LIGHTING_SOFT_CEL,
      flatExposure: 0.97,
    },
    lineArt: {
      outlineWeight: 0.68,
      lineArtAmount: 1.0,
      hullPx: 1.56,
      innerLineRatio: 0.74,
      inkColor: '#2c1b2e',
      flatInkGain: 1.06,
      grazingInk: 0.22,
      enableCreases: true,
    },
    surface: {
      poreStrength: 0.1,
      painterlyStrength: 0.0,
      hairHaloStrength: 1.0,
      hairSheen: 0.92,
      detailScale: 0.45,
      flatCelMix: 0.96,
      flatWarmth: 0.14,
      flatFaceFlatten: 0.84,
      flatShadowTint: '#c8a6ce',
      flatBackdrop: '#261e3e',
      overlayPass: 'none',
      puppetIllustration: 'ink',
    },
    motion: { ...CADENCE_24FPS_POLICY },
    renderers: ALL_RENDERERS,
    builtin: true,
  },
];

const builtinById = new Map<string, RenderStyle>(BUILTIN_RENDER_STYLES.map((s) => [s.id, s]));
const builtinAliases = new Map<string, string>();
for (const s of BUILTIN_RENDER_STYLES) {
  builtinAliases.set(s.id, s.id);
  for (const alias of s.aliases) builtinAliases.set(alias, s.id);
}

const customStyles = new Map<string, RenderStyle>();
const customAliases = new Map<string, string>();

export function isBuiltinRenderStyleId(id: string): id is BuiltinRenderStyleId {
  return builtinById.has(id);
}

export function listRenderStyles(): RenderStyle[] {
  return [...BUILTIN_RENDER_STYLES, ...customStyles.values()];
}

export function getRenderStyle(id: string | undefined | null): RenderStyle | undefined {
  if (!id) return undefined;
  const resolvedId = builtinAliases.get(id) ?? customAliases.get(id) ?? id;
  return builtinById.get(resolvedId) ?? customStyles.get(resolvedId);
}

export function resolveRenderStyle(idOrAlias: string | undefined | null): RenderStyle {
  return getRenderStyle(idOrAlias) ?? builtinById.get(DEFAULT_RENDER_STYLE_ID)!;
}

/** Infer primary legacy theme cleanly from ArtStyleRender when no explicit renderStyleId is set. */
export function inferLegacyThemeFromRender(render: ArtStyleRender): LegacyStyleThemeId {
  if (render.cel) return 'soft-anime-cel';
  if (render.backdrop === 'painterly' || render.texture >= 0.28 || render.warmth >= 0.2) return 'painterly-cozy';
  if (render.backdrop === 'editorial' || render.eyeScale <= 0.98) return 'editorial-realism';
  if (render.eyeScale >= 1.16 || (render.catchlights >= 2 && render.nose !== 'bridge')) return 'semi-realistic-anime';
  return 'semi-realistic-illustrated';
}

export function resolveRenderStyleFromRender(render: ArtStyleRender): RenderStyle {
  if (render.renderStyleId) {
    const explicit = getRenderStyle(render.renderStyleId);
    if (explicit) return explicit;
  }
  const theme = inferLegacyThemeFromRender(render);
  return resolveRenderStyle(theme);
}

export function renderStyleToArtSetting(idOrAlias: string): ArtStyleSetting {
  const rs = resolveRenderStyle(idOrAlias);
  if (rs.id === DEFAULT_RENDER_STYLE_ID || rs.id === rs.legacyArtStyleId) {
    return { id: rs.legacyArtStyleId };
  }
  return { id: rs.legacyArtStyleId, renderStyleId: rs.id };
}

export function renderStyleIdFromArtSetting(
  settingOrPreset: Pick<ArtStyleSetting, 'id' | 'renderStyleId'> | { id: string; renderStyleId?: string; render?: ArtStyleRender } | undefined | null,
): RenderStyleId {
  if (!settingOrPreset) return DEFAULT_RENDER_STYLE_ID;
  if (settingOrPreset.renderStyleId) {
    const found = getRenderStyle(settingOrPreset.renderStyleId);
    if (found) return found.id;
  }
  if ('render' in settingOrPreset && settingOrPreset.render) {
    return resolveRenderStyleFromRender(settingOrPreset.render).id;
  }
  return resolveRenderStyle(settingOrPreset.id).id;
}

/** Register a mod-provided RenderStyle. Built-in IDs and aliases cannot be overwritten. */
export function registerRenderStyle(style: Omit<RenderStyle, 'builtin'>): () => void {
  if (!style.id || typeof style.id !== 'string' || !/^[a-z0-9._-]{1,64}$/i.test(style.id)) {
    throw new Error(`Invalid RenderStyle id "${style.id}".`);
  }
  if (!style.label?.trim()) {
    throw new Error(`RenderStyle "${style.id}" requires a label.`);
  }
  if (builtinAliases.has(style.id)) {
    throw new Error(`RenderStyle "${style.id}" conflicts with a built-in style or alias.`);
  }
  for (const alias of style.aliases ?? []) {
    if (builtinAliases.has(alias)) {
      throw new Error(`RenderStyle "${style.id}" alias "${alias}" conflicts with a built-in style or alias.`);
    }
  }
  const entry: RenderStyle = { ...style, builtin: false };
  const prev = customStyles.get(style.id);
  if (prev) {
    for (const a of prev.aliases) {
      if (customAliases.get(a) === style.id) customAliases.delete(a);
    }
  }
  customStyles.set(style.id, entry);
  customAliases.set(style.id, style.id);
  for (const a of entry.aliases) customAliases.set(a, style.id);
  return () => {
    unregisterRenderStyle(style.id);
  };
}

/** Remove a mod-provided RenderStyle. Refuses built-in profiles. */
export function unregisterRenderStyle(id: string): boolean {
  if (builtinById.has(id)) {
    throw new Error(`Cannot unregister built-in RenderStyle "${id}".`);
  }
  const existing = customStyles.get(id);
  if (!existing) return false;
  customStyles.delete(id);
  if (customAliases.get(id) === id) customAliases.delete(id);
  for (const a of existing.aliases) {
    if (customAliases.get(a) === id) customAliases.delete(a);
  }
  return true;
}
