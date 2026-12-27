import * as THREE from 'three';
import { flatExposure } from './tone-mapping';
import type { ArtStyleRender } from '@lifesim/images';
import type { RigStyleProfile, StyleThemeId } from './style-profile';
import { DESIGNED_KEY, DESIGNED_SHADE_GLSL, SHADE_PROXY_ATTR, SHADE_PROXY_VERTEX_GLSL, designedShadingStyle } from './shade-proxy';
import { inkHullPx, INNER_LINE_RATIO, lineArtAmount } from './ink-lines';
import { resolveRenderStyle } from './render-styles';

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
  if (profile.defaultFlatStyle) return profile.defaultFlatStyle;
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
  /** Designed shading (shade-proxy.ts) in the flat pass: amount 0..1, third tone, its gap and colour. */
  uFlatDesign: { value: 0.0 },
  uFlatDesignCore: { value: 0.0 },
  uFlatDesignCoreGap: { value: 0.55 },
  uFlatDesignCoreShade: { value: new THREE.Color('#ffffff') },
  uFlatDesignThresh: { value: 0.08 },
  /** The key light locked to the camera's turn (see DESIGNED_KEY). Constant; shared so skin and clothes cast one design. */
  uDesignKey: { value: DESIGNED_KEY.clone() },
  /** Line art (ink-lines.ts) in the flat pass: amount 0..1 (0 = the old line pass) and inner line width in CSS px. */
  uFlatLineArt: { value: 0.0 },
  uFlatInnerPx: { value: 1.3 },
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
    backdrop: '#261e3e',
  },
  'semi-realistic-anime': {
    celMix: 0.82,
    inkGain: 1.04,
    warmth: 0.14,
    grazingInk: 0.2,
    faceFlatten: 0.58,
    shadowTint: '#c29cae',
    backdrop: '#1b2640',
  },
  'semi-realistic-illustrated': {
    celMix: 0.8,
    inkGain: 1.22,
    warmth: 0.1,
    grazingInk: 0.28,
    faceFlatten: 0.36,
    shadowTint: '#8e92c6',
    backdrop: '#1b1d30',
  },
  'painterly-cozy': {
    celMix: 0.42,
    inkGain: 0.54,
    warmth: 0.26,
    grazingInk: 0.12,
    faceFlatten: 0.44,
    shadowTint: '#c49482',
    backdrop: '#31221a',
  },
  'editorial-realism': {
    celMix: 0.22,
    inkGain: 0.28,
    warmth: 0.08,
    grazingInk: 0.08,
    faceFlatten: 0.1,
    shadowTint: '#a8a8b4',
    backdrop: '#131720',
  },
};

/** Resolve guaranteed clean 2D/3D shader parameters adapting to both the shader override and active RenderStyle. */
export function resolveFlatAnimeStyleParams(
  render: ArtStyleRender,
  profile: RigStyleProfile,
  renderStyle: Flat2DRenderStyle = 'auto',
): FlatAnimeStyleParams {
  const rs = resolveRenderStyle(profile.renderStyleId ?? profile.theme);
  const effectiveStyle = resolveEffectiveFlat2DStyle(renderStyle, profile);
  const useProfileDirectly = renderStyle === 'auto' && Boolean(render.renderStyleId);
  const fallbackBase = THEME_FLAT_DEFAULTS[profile.theme] ?? THEME_FLAT_DEFAULTS['semi-realistic-anime'];
  const base = useProfileDirectly
    ? {
        celMix: rs.surface.flatCelMix,
        inkGain: rs.lineArt.flatInkGain,
        warmth: rs.surface.flatWarmth,
        grazingInk: rs.lineArt.grazingInk,
        faceFlatten: rs.surface.flatFaceFlatten,
        shadowTint: rs.surface.flatShadowTint,
        backdrop: rs.surface.flatBackdrop,
      }
    : fallbackBase;
  const celDelta = (render.cel ? 0.08 : 0) + (render.shading - 0.35) * 0.16;
  const outlineNorm = clamp(0.76 + (render.line ?? 0.8) * 0.35, 0.35, 1.38);

  let celMix = useProfileDirectly ? clamp(base.celMix, 0.2, 1.0) : clamp(base.celMix + celDelta, 0.2, 0.98);
  let inkGain = useProfileDirectly ? clamp(base.inkGain, 0.22, 1.52) : clamp(base.inkGain * outlineNorm, 0.22, 1.45);
  let inkColor = useProfileDirectly ? rs.lineArt.inkColor : render.lineColor || rs.lineArt.inkColor || '#231928';
  let warmth = useProfileDirectly ? clamp(base.warmth, 0.04, 0.36) : clamp(base.warmth + (render.warmth ?? 0) * 0.35, 0.04, 0.36);
  let grazingInk = useProfileDirectly ? clamp(base.grazingInk, 0.04, 0.32) : clamp(base.grazingInk * (0.85 + (render.line ?? 0.8) * 0.2), 0.06, 0.32);
  let faceFlatten = base.faceFlatten;
  let shadowTint = base.shadowTint;
  let backdrop = base.backdrop;

  if (!useProfileDirectly) {
    if (effectiveStyle === 'drawn-anime') {
      celMix = 0.98;
      inkGain = clamp(Math.max(1.05, inkGain), 1.0, 1.32);
      inkColor = profile.theme === 'soft-anime-cel' ? '#2c1b2e' : '#3a2128';
      warmth = clamp(warmth + 0.04, 0.12, 0.28);
      grazingInk = 0.04;
      faceFlatten = 0.95;
      shadowTint = '#d4aec2';
      backdrop = '#1b2640';
    } else if (effectiveStyle === 'comic-halftone') {
      celMix = 0.95;
      inkGain = clamp(Math.max(1.26, inkGain * 1.18), 1.15, 1.52);
      inkColor = '#15131f';
      warmth = 0.06;
      grazingInk = 0.3;
      faceFlatten = 0.48;
      shadowTint = '#7c7fb4';
      backdrop = '#1b1d30';
    } else if (effectiveStyle === 'watercolor') {
      celMix = 0.36;
      inkGain = clamp(Math.min(0.62, inkGain * 0.65), 0.28, 0.68);
      inkColor = '#4c3329';
      warmth = 0.28;
      grazingInk = 0.1;
      faceFlatten = 0.52;
      shadowTint = '#c69382';
      backdrop = '#34261e';
    } else if (effectiveStyle === 'pixel-art') {
      celMix = 0.98;
      inkGain = 1.22;
      inkColor = '#191422';
      warmth = 0.1;
      grazingInk = 0.22;
      faceFlatten = 0.82;
      shadowTint = '#a48eb8';
      backdrop = '#231c3a';
    } else if (effectiveStyle === 'pixel-modern') {
      celMix = 0.86;
      inkGain = 0.9;
      inkColor = '#251b30';
      warmth = 0.16;
      grazingInk = 0.14;
      faceFlatten = 0.68;
      shadowTint = '#b498c0';
      backdrop = '#1b2640';
    }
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

/**
 * Patch any generic MeshStandardMaterial / MeshPhysicalMaterial (including standalone
 * 18+ add-on parts, species attachments, gear, and props) so it switches seamlessly into
 * crisp flat 2-tone cel shading whenever `uFlat2D > 0.5`. Idempotent per material instance.
 */
export function patchMaterialForFlat2D(mat: THREE.Material | null | undefined, hasShadeProxy = false): void {
  if (!mat) return;
  // A rig surface with a shade proxy (shade-proxy.ts) shades its simple volume in the flat pass.
  const generic = !mat.userData?.flat2DPatched || mat.userData?.flat2DGeneric;
  if (hasShadeProxy && generic && !mat.userData?.flat2DProxy && (mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
    mat.userData = { ...(mat.userData ?? {}), flat2DProxy: true };
    mat.defines = { ...(mat.defines ?? {}), SHADE_PROXY: 1 };
    mat.needsUpdate = true;
  }
  const anyMat = mat as THREE.Material & {
    isMeshStandardMaterial?: boolean;
    isMeshPhysicalMaterial?: boolean;
    customProgramCacheKey?: () => string;
  };
  if (anyMat.userData?.flat2DPatched) return;
  if (!anyMat.isMeshStandardMaterial && !anyMat.isMeshPhysicalMaterial) return;

  anyMat.userData = { ...(anyMat.userData ?? {}), flat2DPatched: true, flat2DGeneric: true };
  const prevCompile = typeof anyMat.onBeforeCompile === 'function' ? anyMat.onBeforeCompile.bind(anyMat) : null;
  const prevCacheKey = typeof anyMat.customProgramCacheKey === 'function' ? anyMat.customProgramCacheKey.bind(anyMat) : null;

  anyMat.customProgramCacheKey = () => (prevCacheKey ? `${prevCacheKey()}|flat2d-pbr-v2` : 'flat2d-pbr-v2');
  anyMat.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    if (!shader.uniforms.uFlat2D) shader.uniforms.uFlat2D = FLAT_ANIME_UNIFORMS.uFlat2D;
    if (!shader.uniforms.uFlatCelMix) shader.uniforms.uFlatCelMix = FLAT_ANIME_UNIFORMS.uFlatCelMix;
    if (!shader.uniforms.uFlatMode) shader.uniforms.uFlatMode = FLAT_ANIME_UNIFORMS.uFlatMode;
    if (!shader.uniforms.uFlatInkColor) shader.uniforms.uFlatInkColor = FLAT_ANIME_UNIFORMS.uFlatInkColor;
    if (!shader.uniforms.uFlatShadowTint) shader.uniforms.uFlatShadowTint = FLAT_ANIME_UNIFORMS.uFlatShadowTint;
    if (!shader.uniforms.uFlatGrazingInk) shader.uniforms.uFlatGrazingInk = FLAT_ANIME_UNIFORMS.uFlatGrazingInk;
    if (!shader.uniforms.uFlatDesign) shader.uniforms.uFlatDesign = FLAT_ANIME_UNIFORMS.uFlatDesign;
    if (!shader.uniforms.uFlatDesignCore) shader.uniforms.uFlatDesignCore = FLAT_ANIME_UNIFORMS.uFlatDesignCore;
    if (!shader.uniforms.uFlatDesignCoreGap) shader.uniforms.uFlatDesignCoreGap = FLAT_ANIME_UNIFORMS.uFlatDesignCoreGap;
    if (!shader.uniforms.uFlatDesignCoreShade) shader.uniforms.uFlatDesignCoreShade = FLAT_ANIME_UNIFORMS.uFlatDesignCoreShade;
    if (!shader.uniforms.uDesignKey) shader.uniforms.uDesignKey = FLAT_ANIME_UNIFORMS.uDesignKey;
    if (!shader.uniforms.uFlatDesignThresh) shader.uniforms.uFlatDesignThresh = FLAT_ANIME_UNIFORMS.uFlatDesignThresh;

    if (shader.vertexShader && !shader.vertexShader.includes('FLAT2D_SHADE_PROXY')) {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
        // FLAT2D_SHADE_PROXY
        #ifdef SHADE_PROXY
        attribute vec4 ${SHADE_PROXY_ATTR};
        varying vec4 vShadeProxy;
        #endif`,
        )
        .replace(
          '#include <skinnormal_vertex>',
          `#include <skinnormal_vertex>
        #ifdef SHADE_PROXY
        ${SHADE_PROXY_VERTEX_GLSL}
        #endif`,
        );
    }

    if (!shader.fragmentShader.includes('uFlat2D')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
        uniform float uFlat2D;
        uniform float uFlatCelMix;
        uniform float uFlatMode;
        uniform vec3 uFlatInkColor;
        uniform vec3 uFlatShadowTint;
        uniform float uFlatGrazingInk;
        uniform float uFlatDesign;
        uniform float uFlatDesignCore;
        uniform float uFlatDesignCoreGap;
        uniform vec3 uFlatDesignCoreShade;
        uniform float uFlatDesignThresh;
        uniform vec3 uDesignKey;
        #ifdef SHADE_PROXY
        varying vec4 vShadeProxy;
        #endif
        ${DESIGNED_SHADE_GLSL}`,
      );
    }

    if (!shader.fragmentShader.includes('FLAT2D_PBR_CEL_BLOCK')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <tonemapping_fragment>',
        `
        // FLAT2D_PBR_CEL_BLOCK
        if (uFlat2D > 0.5) {
          vec3 pNorm = normalize(normal);
          if (!gl_FrontFacing) pNorm = -pNorm;
          vec3 pView = normalize(vViewPosition);
          float pNdl = dot(pNorm, normalize(vec3(-0.38, 0.72, 0.58)));
          float pNdv = clamp(dot(pNorm, pView), 0.0, 1.0);
          float pDrawn = step(0.5, uFlatMode) * step(uFlatMode, 1.5);
          float pThresh = mix(0.0, 0.08, pDrawn);
          float pCut = mix(0.08, 0.014, clamp(max(uFlatCelMix, pDrawn), 0.0, 1.0));
          float pLit = smoothstep(pThresh - pCut, pThresh + pCut, pNdl);
          float pAboveCore = 1.0;
          if (uFlatDesign > 0.0) {
            vec3 pN = pNorm;
            float pBias = 0.0;
            #ifdef SHADE_PROXY
            float pW = length(vShadeProxy.xyz);
            if (pW > 1e-3 && gl_FrontFacing) pN = normalize(mix(pNorm, vShadeProxy.xyz / pW, clamp(uFlatDesign * pW, 0.0, 1.0)));
            pBias = vShadeProxy.w;
            #endif
            float pEdge = pCut * mix(1.0 - uFlatDesign, 1.0, step(1.5, uFlatMode));
            vec2 pdt = designedTone(pN, pBias * uFlatDesign, designedKeyView(uDesignKey), mix(pThresh, uFlatDesignThresh, uFlatDesign), uFlatDesignCoreGap, pEdge);
            pLit = pdt.x;
            pAboveCore = mix(1.0, pdt.y, uFlatDesignCore * uFlatDesign);
          }
          vec3 pBase = diffuseColor.rgb;
          vec3 pShadow = pBase * mix(vec3(0.72, 0.66, 0.76), uFlatShadowTint, 0.52);
          pShadow = mix(pShadow * uFlatDesignCoreShade, pShadow, pAboveCore);
          vec3 pCel = mix(pShadow, pBase * 1.03, pLit) + totalEmissiveRadiance;
          float pRim = smoothstep(0.74, 0.94, 1.0 - pNdv) * pLit;
          pCel += pBase * (pRim * mix(0.07, 0.02, pDrawn) * (1.0 - 0.8 * uFlatDesign));
          if (uFlatGrazingInk > 0.01) {
            float pGraze = smoothstep(0.16, 0.02, pNdv);
            pCel = mix(pCel, uFlatInkColor, clamp(pGraze * uFlatGrazingInk * 0.48, 0.0, 0.24));
          }
          gl_FragColor.rgb = pCel;
        }
        #include <tonemapping_fragment>`,
      );
    }
  };
  anyMat.needsUpdate = true;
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
  /** Optional subset of scene roots to traverse (avoids scanning static city chunks every 2.5D frame). */
  traverseRoots?: readonly THREE.Object3D[];
}

const _flatInkCol = new THREE.Color();
const _flatShadowTint = new THREE.Color();
const _flatDesignShade = new THREE.Color();
const _flatHemiSky = new THREE.Color();
const _flatHemiGround = new THREE.Color();
const _flatKeyCol = new THREE.Color();
const _flatKeyPos = new THREE.Vector3();
const _flatRimCol = new THREE.Color();
const _flatRimPos = new THREE.Vector3();
const _flatFillCol = new THREE.Color();
const _flatFillPos = new THREE.Vector3();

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
  const prevInkCol = _flatInkCol.copy(FLAT_ANIME_UNIFORMS.uFlatInkColor.value);
  const prevWarmth = FLAT_ANIME_UNIFORMS.uFlatWarmth.value;
  const prevGrazing = FLAT_ANIME_UNIFORMS.uFlatGrazingInk.value;
  const prevMode = FLAT_ANIME_UNIFORMS.uFlatMode.value;
  const prevTheme = FLAT_ANIME_UNIFORMS.uFlatTheme.value;
  const prevFlatten = FLAT_ANIME_UNIFORMS.uFlatFaceFlatten.value;
  const prevShadowTint = _flatShadowTint.copy(FLAT_ANIME_UNIFORMS.uFlatShadowTint.value);
  const prevDesign = FLAT_ANIME_UNIFORMS.uFlatDesign.value;
  const prevDesignCore = FLAT_ANIME_UNIFORMS.uFlatDesignCore.value;
  const prevDesignGap = FLAT_ANIME_UNIFORMS.uFlatDesignCoreGap.value;
  const prevDesignShade = _flatDesignShade.copy(FLAT_ANIME_UNIFORMS.uFlatDesignCoreShade.value);
  const prevDesignThresh = FLAT_ANIME_UNIFORMS.uFlatDesignThresh.value;
  const prevLineArt = FLAT_ANIME_UNIFORMS.uFlatLineArt.value;
  const prevInnerPx = FLAT_ANIME_UNIFORMS.uFlatInnerPx.value;

  const prevExposure = refs.renderer.toneMappingExposure;
  const prevBg = scene.background;
  const prevEnv = scene.environment;
  const prevFloorVis = refs.floorGroup ? refs.floorGroup.visible : undefined;
  const prevShadowVis = refs.shadowMesh ? refs.shadowMesh.visible : undefined;

  const prevHemiIntensity = refs.hemiLight ? refs.hemiLight.intensity : 0;
  if (refs.hemiLight) {
    _flatHemiSky.copy(refs.hemiLight.color);
    _flatHemiGround.copy(refs.hemiLight.groundColor);
  }
  const prevKeyIntensity = refs.keyLight ? refs.keyLight.intensity : 0;
  if (refs.keyLight) {
    _flatKeyCol.copy(refs.keyLight.color);
    _flatKeyPos.copy(refs.keyLight.position);
  }
  const prevRimIntensity = refs.rimLight ? refs.rimLight.intensity : 0;
  if (refs.rimLight) {
    _flatRimCol.copy(refs.rimLight.color);
    _flatRimPos.copy(refs.rimLight.position);
  }
  const prevFillIntensity = refs.fillLight ? refs.fillLight.intensity : 0;
  if (refs.fillLight) {
    _flatFillCol.copy(refs.fillLight.color);
    _flatFillPos.copy(refs.fillLight.position);
  }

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
  const rs = resolveRenderStyle(profile.renderStyleId ?? profile.theme);
  const design = designedShadingStyle(profile);
  FLAT_ANIME_UNIFORMS.uFlatDesign.value = design.amount;
  FLAT_ANIME_UNIFORMS.uFlatDesignCore.value = design.core;
  FLAT_ANIME_UNIFORMS.uFlatDesignCoreGap.value = design.coreGap;
  FLAT_ANIME_UNIFORMS.uFlatDesignCoreShade.value.set(design.coreShadow);
  FLAT_ANIME_UNIFORMS.uFlatDesignThresh.value = design.threshold;
  FLAT_ANIME_UNIFORMS.uFlatLineArt.value = lineArtAmount(profile);
  FLAT_ANIME_UNIFORMS.uFlatInnerPx.value = inkHullPx(profile) * (rs.lineArt.innerLineRatio ?? INNER_LINE_RATIO);

  refs.renderer.toneMappingExposure = flatExposure(rs.shading.flatExposure);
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

  const visitNode = (obj: THREE.Object3D) => {
    if (obj.userData.isOutline) {
      savedVis.push({ obj, vis: obj.visible });
      const src = obj.userData.sourceMesh as THREE.Object3D | undefined;
      obj.visible = params.inkGain > 0.05 && (src ? src.visible : true);
    } else if (opts.hideStageHelpers !== false && obj.userData.isStageHelper) {
      savedVis.push({ obj, vis: obj.visible });
      obj.visible = false;
    } else if ((obj as THREE.Mesh).isMesh && !obj.userData.isStageHelper && !obj.userData.skipFlat2D) {
      const m = (obj as THREE.Mesh).material;
      const proxy = !!(obj as THREE.Mesh).geometry?.getAttribute(SHADE_PROXY_ATTR);
      if (Array.isArray(m)) {
        for (const item of m) patchMaterialForFlat2D(item, proxy);
      } else {
        patchMaterialForFlat2D(m, proxy);
      }
    }
  };
  if (opts.traverseRoots) {
    for (const root of opts.traverseRoots) root.traverse(visitNode);
  } else {
    scene.traverse(visitNode);
  }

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
    FLAT_ANIME_UNIFORMS.uFlatDesign.value = prevDesign;
    FLAT_ANIME_UNIFORMS.uFlatDesignCore.value = prevDesignCore;
    FLAT_ANIME_UNIFORMS.uFlatDesignCoreGap.value = prevDesignGap;
    FLAT_ANIME_UNIFORMS.uFlatDesignCoreShade.value.copy(prevDesignShade);
    FLAT_ANIME_UNIFORMS.uFlatDesignThresh.value = prevDesignThresh;
    FLAT_ANIME_UNIFORMS.uFlatLineArt.value = prevLineArt;
    FLAT_ANIME_UNIFORMS.uFlatInnerPx.value = prevInnerPx;

    refs.renderer.toneMappingExposure = prevExposure;
    scene.background = prevBg;
    scene.environment = prevEnv;
    if (refs.floorGroup && prevFloorVis !== undefined) refs.floorGroup.visible = prevFloorVis;
    if (refs.shadowMesh && prevShadowVis !== undefined) refs.shadowMesh.visible = prevShadowVis;

    if (refs.hemiLight) {
      refs.hemiLight.color.copy(_flatHemiSky);
      refs.hemiLight.groundColor.copy(_flatHemiGround);
      refs.hemiLight.intensity = prevHemiIntensity;
    }
    if (refs.keyLight) {
      refs.keyLight.color.copy(_flatKeyCol);
      refs.keyLight.intensity = prevKeyIntensity;
      refs.keyLight.position.copy(_flatKeyPos);
    }
    if (refs.rimLight) {
      refs.rimLight.color.copy(_flatRimCol);
      refs.rimLight.intensity = prevRimIntensity;
      refs.rimLight.position.copy(_flatRimPos);
    }
    if (refs.fillLight) {
      refs.fillLight.color.copy(_flatFillCol);
      refs.fillLight.intensity = prevFillIntensity;
      refs.fillLight.position.copy(_flatFillPos);
    }

    for (const s of savedVis) s.obj.visible = s.vis;
  };
}
