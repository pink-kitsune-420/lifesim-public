import * as THREE from 'three';
import type { ArtStyleRender } from '@lifesim/images';
import type { RigStyleProfile, StyleThemeId } from './style-profile';

export type Flat2DRenderStyle = 'auto' | 'cel' | 'drawn-anime' | 'comic-halftone' | 'watercolor' | 'pixel-art' | 'pixel-modern';
export type ResolvedFlat2DRenderStyle = Exclude<Flat2DRenderStyle, 'auto'>;
export type ViewportShaderMode = Flat2DRenderStyle;

export interface Flat2DStyleOption {
  id: Flat2DRenderStyle;
  label: string;
  shortLabel: string;
}

export const FLAT_2D_STYLE_OPTIONS: readonly Flat2DStyleOption[] = [
  { id: 'auto', label: 'Shader: Auto', shortLabel: 'Auto' },
  { id: 'cel', label: '2.5D Cel', shortLabel: 'Cel' },
  { id: 'drawn-anime', label: 'Flat Drawn Anime', shortLabel: 'Drawn' },
  { id: 'comic-halftone', label: 'Comic Halftone', shortLabel: 'Comic' },
  { id: 'watercolor', label: 'Watercolor Wash', shortLabel: 'Watercolor' },
  { id: 'pixel-art', label: 'Retro Pixel Art', shortLabel: 'Retro Pixel' },
  { id: 'pixel-modern', label: 'Modern Pixel Art', shortLabel: 'Modern Pixel' },
];

export function isPixelShaderStyle(style: Flat2DRenderStyle): style is 'pixel-art' | 'pixel-modern' {
  return style === 'pixel-art' || style === 'pixel-modern';
}

export function resolveEffectiveFlat2DStyle(requested: Flat2DRenderStyle, profile: RigStyleProfile): ResolvedFlat2DRenderStyle {
  if (requested !== 'auto') return requested;
  if (profile.theme === 'soft-anime-cel' || profile.theme === 'semi-realistic-anime') return 'drawn-anime';
  if (profile.theme === 'semi-realistic-illustrated') return 'comic-halftone';
  if (profile.theme === 'painterly-cozy') return 'watercolor';
  return 'cel';
}

/**
 * Shared live uniform bundle toggled around orthographic 2.5D Flat-Anime draw calls.
 * Because `value` references stay stable across compiled shaders, toggling between
 * 3D and 2D modes requires zero material rebuilds or shader recompiles.
 */
export const FLAT_ANIME_UNIFORMS = {
  uFlat2D: { value: 0.0 },
  uFlatCelMix: { value: 0.8 },
  uFlatInkGain: { value: 1.0 },
  uFlatInkColor: { value: new THREE.Color('#231928') },
  uFlatWarmth: { value: 0.14 },
  uFlatGrazingInk: { value: 0.2 },
  uFlatMode: { value: 0.0 },
  uFlatTheme: { value: 0.0 },
  uFlatFaceFlatten: { value: 0.58 },
  uFlatShadowTint: { value: new THREE.Color('#c29cae') },
};

export interface FlatAnimeStyleParams {
  renderStyle: Flat2DRenderStyle;
  modeId: number;
  themeId: number;
  celMix: number;
  inkGain: number;
  inkColor: string;
  warmth: number;
  grazingInk: number;
  faceFlatten: number;
  shadowTint: string;
  backdrop: string;
}

function clamp(n: number, lo: number, hi: number): number {
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo;
}

const THEME_INDEX: Record<StyleThemeId, number> = {
  'semi-realistic-anime': 0,
  'soft-anime-cel': 1,
  'semi-realistic-illustrated': 2,
  'painterly-cozy': 3,
  'editorial-realism': 4,
};

const MODE_INDEX: Record<ResolvedFlat2DRenderStyle, number> = {
  cel: 0,
  'drawn-anime': 1,
  'comic-halftone': 2,
  watercolor: 3,
  'pixel-art': 4,
  'pixel-modern': 5,
};

const THEME_FLAT_DEFAULTS: Record<StyleThemeId, Omit<FlatAnimeStyleParams, 'inkColor' | 'renderStyle' | 'modeId' | 'themeId'>> = {
  'soft-anime-cel': {
    celMix: 0.96,
    inkGain: 1.24,
    warmth: 0.12,
    grazingInk: 0.24,
    faceFlatten: 0.78,
    shadowTint: '#bda0c8',
    backdrop: '#30274a',
  },
  'semi-realistic-anime': {
    celMix: 0.82,
    inkGain: 1.04,
    warmth: 0.14,
    grazingInk: 0.2,
    faceFlatten: 0.58,
    shadowTint: '#c29cae',
    backdrop: '#2b334f',
  },
  'semi-realistic-illustrated': {
    celMix: 0.8,
    inkGain: 1.22,
    warmth: 0.1,
    grazingInk: 0.28,
    faceFlatten: 0.36,
    shadowTint: '#8e92c6',
    backdrop: '#2a2c44',
  },
  'painterly-cozy': {
    celMix: 0.42,
    inkGain: 0.54,
    warmth: 0.26,
    grazingInk: 0.12,
    faceFlatten: 0.44,
    shadowTint: '#c49482',
    backdrop: '#3b2b22',
  },
  'editorial-realism': {
    celMix: 0.22,
    inkGain: 0.28,
    warmth: 0.08,
    grazingInk: 0.08,
    faceFlatten: 0.1,
    shadowTint: '#a8a8b4',
    backdrop: '#272f42',
  },
};

/** Resolve guaranteed clean 2D/3D shader parameters adapting to both the shader override and active Art Style. */
export function resolveFlatAnimeStyleParams(
  render: ArtStyleRender,
  profile: RigStyleProfile,
  renderStyle: Flat2DRenderStyle = 'auto',
): FlatAnimeStyleParams {
  const effectiveStyle = resolveEffectiveFlat2DStyle(renderStyle, profile);
  const base = THEME_FLAT_DEFAULTS[profile.theme] ?? THEME_FLAT_DEFAULTS['semi-realistic-anime'];
  const celDelta = (render.cel ? 0.08 : 0) + (render.shading - 0.35) * 0.16;
  const outlineNorm = clamp(0.76 + (render.line ?? 0.8) * 0.35, 0.35, 1.38);

  let celMix = clamp(base.celMix + celDelta, 0.2, 0.98);
  let inkGain = clamp(base.inkGain * outlineNorm, 0.22, 1.45);
  let inkColor = render.lineColor || '#231928';
  let warmth = clamp(base.warmth + (render.warmth ?? 0) * 0.35, 0.04, 0.36);
  let grazingInk = clamp(base.grazingInk * (0.85 + (render.line ?? 0.8) * 0.2), 0.06, 0.32);
  let faceFlatten = base.faceFlatten;
  let shadowTint = base.shadowTint;
  let backdrop = base.backdrop;

  if (effectiveStyle === 'drawn-anime') {
    celMix = 0.96;
    inkGain = clamp(Math.max(1.08, inkGain), 1.0, 1.35);
    inkColor = profile.theme === 'soft-anime-cel' ? '#24172b' : '#3b232d';
    warmth = clamp(warmth + 0.06, 0.14, 0.32);
    grazingInk = 0.08;
    faceFlatten = 0.94;
    shadowTint = '#d2acc2';
    backdrop = '#2e3552';
  } else if (effectiveStyle === 'comic-halftone') {
    celMix = 0.95;
    inkGain = clamp(Math.max(1.26, inkGain * 1.18), 1.15, 1.52);
    inkColor = '#15131f';
    warmth = 0.06;
    grazingInk = 0.3;
    faceFlatten = 0.48;
    shadowTint = '#7c7fb4';
    backdrop = '#26283e';
  } else if (effectiveStyle === 'watercolor') {
    celMix = 0.36;
    inkGain = clamp(Math.min(0.62, inkGain * 0.65), 0.28, 0.68);
    inkColor = '#4c3329';
    warmth = 0.28;
    grazingInk = 0.1;
    faceFlatten = 0.52;
    shadowTint = '#c69382';
    backdrop = '#3f3127';
  } else if (effectiveStyle === 'pixel-art') {
    celMix = 0.98;
    inkGain = 1.22;
    inkColor = '#191422';
    warmth = 0.1;
    grazingInk = 0.22;
    faceFlatten = 0.82;
    shadowTint = '#a48eb8';
    backdrop = '#2b334f';
  } else if (effectiveStyle === 'pixel-modern') {
    celMix = 0.86;
    inkGain = 0.9;
    inkColor = '#251b30';
    warmth = 0.16;
    grazingInk = 0.14;
    faceFlatten = 0.68;
    shadowTint = '#b498c0';
    backdrop = '#282f4a';
  }

  return {
    renderStyle: effectiveStyle,
    modeId: MODE_INDEX[effectiveStyle] ?? 0,
    themeId: THEME_INDEX[profile.theme] ?? 0,
    celMix,
    inkGain,
    inkColor,
    warmth,
    grazingInk,
    faceFlatten,
    shadowTint,
    backdrop,
  };
}

export interface FlatAnimePassSceneRefs {
  renderer: THREE.WebGLRenderer;
  hemiLight?: THREE.HemisphereLight | null;
  keyLight?: THREE.DirectionalLight | null;
  rimLight?: THREE.DirectionalLight | null;
  fillLight?: THREE.DirectionalLight | null;
  floorGroup?: THREE.Object3D | null;
  shadowMesh?: THREE.Object3D | null;
}

export interface FlatAnimePassOptions {
  transparentBackdrop?: boolean;
  hideStageHelpers?: boolean;
  keepBackdrop?: boolean;
  renderStyle?: Flat2DRenderStyle;
}

/**
 * Temporarily switch scene uniforms, flat studio lighting, and outline visibility into
 * stylized shader mode (orthographic 2D or perspective 3D) for a single render call.
 * Always invoke `restore()` in `finally`.
 */
export function beginFlatAnimeScenePass(
  scene: THREE.Scene,
  refs: FlatAnimePassSceneRefs,
  render: ArtStyleRender,
  profile: RigStyleProfile,
  opts: FlatAnimePassOptions = {},
): () => void {
  const params = resolveFlatAnimeStyleParams(render, profile, opts.renderStyle ?? 'auto');

  const prevFlat = FLAT_ANIME_UNIFORMS.uFlat2D.value;
  const prevCel = FLAT_ANIME_UNIFORMS.uFlatCelMix.value;
  const prevInkGain = FLAT_ANIME_UNIFORMS.uFlatInkGain.value;
  const prevInkCol = FLAT_ANIME_UNIFORMS.uFlatInkColor.value.clone();
  const prevWarmth = FLAT_ANIME_UNIFORMS.uFlatWarmth.value;
  const prevGrazing = FLAT_ANIME_UNIFORMS.uFlatGrazingInk.value;
  const prevMode = FLAT_ANIME_UNIFORMS.uFlatMode.value;
  const prevTheme = FLAT_ANIME_UNIFORMS.uFlatTheme.value;
  const prevFlatten = FLAT_ANIME_UNIFORMS.uFlatFaceFlatten.value;
  const prevShadowTint = FLAT_ANIME_UNIFORMS.uFlatShadowTint.value.clone();

  const prevExposure = refs.renderer.toneMappingExposure;
  const prevBg = scene.background;
  const prevEnv = scene.environment;
  const prevFloorVis = refs.floorGroup ? refs.floorGroup.visible : undefined;
  const prevShadowVis = refs.shadowMesh ? refs.shadowMesh.visible : undefined;

  const prevHemi = refs.hemiLight
    ? {
        sky: refs.hemiLight.color.clone(),
        ground: refs.hemiLight.groundColor.clone(),
        intensity: refs.hemiLight.intensity,
      }
    : null;
  const prevKey = refs.keyLight
    ? {
        color: refs.keyLight.color.clone(),
        intensity: refs.keyLight.intensity,
        pos: refs.keyLight.position.clone(),
      }
    : null;
  const prevRim = refs.rimLight
    ? {
        color: refs.rimLight.color.clone(),
        intensity: refs.rimLight.intensity,
        pos: refs.rimLight.position.clone(),
      }
    : null;
  const prevFill = refs.fillLight
    ? {
        color: refs.fillLight.color.clone(),
        intensity: refs.fillLight.intensity,
        pos: refs.fillLight.position.clone(),
      }
    : null;

  const savedVis: Array<{ obj: THREE.Object3D; vis: boolean }> = [];

  FLAT_ANIME_UNIFORMS.uFlat2D.value = 1.0;
  FLAT_ANIME_UNIFORMS.uFlatCelMix.value = params.celMix;
  FLAT_ANIME_UNIFORMS.uFlatInkGain.value = params.inkGain;
  FLAT_ANIME_UNIFORMS.uFlatInkColor.value.set(params.inkColor);
  FLAT_ANIME_UNIFORMS.uFlatWarmth.value = params.warmth;
  FLAT_ANIME_UNIFORMS.uFlatGrazingInk.value = params.grazingInk;
  FLAT_ANIME_UNIFORMS.uFlatMode.value = params.modeId;
  FLAT_ANIME_UNIFORMS.uFlatTheme.value = params.themeId;
  FLAT_ANIME_UNIFORMS.uFlatFaceFlatten.value = params.faceFlatten;
  FLAT_ANIME_UNIFORMS.uFlatShadowTint.value.set(params.shadowTint);

  refs.renderer.toneMappingExposure = 0.96;
  if (!opts.keepBackdrop) {
    scene.background = opts.transparentBackdrop ? null : new THREE.Color(params.backdrop);
  }
  scene.environment = null;

  if (refs.hemiLight) {
    refs.hemiLight.color.set('#e6eaff');
    refs.hemiLight.groundColor.set('#7a5974');
    refs.hemiLight.intensity = 0.38;
  }
  if (refs.keyLight) {
    refs.keyLight.color.set('#fff4ea');
    refs.keyLight.intensity = 0.86;
    refs.keyLight.position.set(-1.9, 2.2, 1.85);
  }
  if (refs.rimLight) {
    refs.rimLight.color.set(render.rimColor || '#ffe8cb');
    refs.rimLight.intensity = 0.54;
    refs.rimLight.position.set(1.75, 1.55, -2.0);
  }
  if (refs.fillLight) {
    refs.fillLight.color.set('#dfe7ff');
    refs.fillLight.intensity = 0.14;
    refs.fillLight.position.set(0.9, 1.15, 2.2);
  }

  if (opts.hideStageHelpers !== false) {
    if (refs.floorGroup) refs.floorGroup.visible = false;
    if (refs.shadowMesh) refs.shadowMesh.visible = false;
  }

  scene.traverse((obj) => {
    if (obj.userData.isOutline) {
      savedVis.push({ obj, vis: obj.visible });
      const src = obj.userData.sourceMesh as THREE.Object3D | undefined;
      obj.visible = params.inkGain > 0.05 && (src ? src.visible : true);
    } else if (opts.hideStageHelpers !== false && obj.userData.isStageHelper) {
      savedVis.push({ obj, vis: obj.visible });
      obj.visible = false;
    }
  });

  return () => {
    FLAT_ANIME_UNIFORMS.uFlat2D.value = prevFlat;
    FLAT_ANIME_UNIFORMS.uFlatCelMix.value = prevCel;
    FLAT_ANIME_UNIFORMS.uFlatInkGain.value = prevInkGain;
    FLAT_ANIME_UNIFORMS.uFlatInkColor.value.copy(prevInkCol);
    FLAT_ANIME_UNIFORMS.uFlatWarmth.value = prevWarmth;
    FLAT_ANIME_UNIFORMS.uFlatGrazingInk.value = prevGrazing;
    FLAT_ANIME_UNIFORMS.uFlatMode.value = prevMode;
    FLAT_ANIME_UNIFORMS.uFlatTheme.value = prevTheme;
    FLAT_ANIME_UNIFORMS.uFlatFaceFlatten.value = prevFlatten;
    FLAT_ANIME_UNIFORMS.uFlatShadowTint.value.copy(prevShadowTint);

    refs.renderer.toneMappingExposure = prevExposure;
    scene.background = prevBg;
    scene.environment = prevEnv;
    if (refs.floorGroup && prevFloorVis !== undefined) refs.floorGroup.visible = prevFloorVis;
    if (refs.shadowMesh && prevShadowVis !== undefined) refs.shadowMesh.visible = prevShadowVis;

    if (refs.hemiLight && prevHemi) {
      refs.hemiLight.color.copy(prevHemi.sky);
      refs.hemiLight.groundColor.copy(prevHemi.ground);
      refs.hemiLight.intensity = prevHemi.intensity;
    }
    if (refs.keyLight && prevKey) {
      refs.keyLight.color.copy(prevKey.color);
      refs.keyLight.intensity = prevKey.intensity;
      refs.keyLight.position.copy(prevKey.pos);
    }
    if (refs.rimLight && prevRim) {
      refs.rimLight.color.copy(prevRim.color);
      refs.rimLight.intensity = prevRim.intensity;
      refs.rimLight.position.copy(prevRim.pos);
    }
    if (refs.fillLight && prevFill) {
      refs.fillLight.color.copy(prevFill.color);
      refs.fillLight.intensity = prevFill.intensity;
      refs.fillLight.position.copy(prevFill.pos);
    }

    for (const s of savedVis) s.obj.visible = s.vis;
  };
}
