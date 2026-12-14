import * as THREE from 'three';
import type { ArtStyleRender } from '@lifesim/images';
import type { RigStyleProfile, StyleThemeId } from './style-profile';

/**
 * Shared live uniform bundle toggled around orthographic 2.5D Flat-Anime draw calls.
 * Because `value` references stay stable across compiled shaders, toggling between
 * 3D and 2D Flat-Anime requires zero material rebuilds or shader recompiles.
 */
export const FLAT_ANIME_UNIFORMS = {
  uFlat2D: { value: 0.0 },
  uFlatCelMix: { value: 0.8 },
  uFlatInkGain: { value: 1.0 },
  uFlatInkColor: { value: new THREE.Color('#231928') },
  uFlatWarmth: { value: 0.14 },
  uFlatGrazingInk: { value: 0.2 },
};

export interface FlatAnimeStyleParams {
  celMix: number;
  inkGain: number;
  inkColor: string;
  warmth: number;
  grazingInk: number;
  backdrop: string;
}

function clamp(n: number, lo: number, hi: number): number {
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo;
}

const THEME_FLAT_DEFAULTS: Record<StyleThemeId, Omit<FlatAnimeStyleParams, 'inkColor'>> = {
  'soft-anime-cel': {
    celMix: 0.94,
    inkGain: 1.18,
    warmth: 0.12,
    grazingInk: 0.24,
    backdrop: '#30274a',
  },
  'semi-realistic-anime': {
    celMix: 0.82,
    inkGain: 1.04,
    warmth: 0.14,
    grazingInk: 0.22,
    backdrop: '#2b334f',
  },
  'semi-realistic-illustrated': {
    celMix: 0.74,
    inkGain: 1.12,
    warmth: 0.14,
    grazingInk: 0.24,
    backdrop: '#2a2c44',
  },
  'painterly-cozy': {
    celMix: 0.68,
    inkGain: 0.94,
    warmth: 0.22,
    grazingInk: 0.18,
    backdrop: '#3b2b22',
  },
  'editorial-realism': {
    celMix: 0.76,
    inkGain: 0.98,
    warmth: 0.12,
    grazingInk: 0.2,
    backdrop: '#272f42',
  },
};

/** Resolve guaranteed clean 2D anime parameters while adapting to the active or custom Art Style. */
export function resolveFlatAnimeStyleParams(render: ArtStyleRender, profile: RigStyleProfile): FlatAnimeStyleParams {
  const base = THEME_FLAT_DEFAULTS[profile.theme] ?? THEME_FLAT_DEFAULTS['semi-realistic-anime'];
  const celDelta = (render.cel ? 0.08 : 0) + (render.shading - 0.35) * 0.18;
  const outlineNorm = clamp(0.76 + (render.line ?? 0.8) * 0.35, 0.72, 1.35);
  return {
    celMix: clamp(base.celMix + celDelta, 0.62, 0.98),
    inkGain: clamp(base.inkGain * outlineNorm, 0.72, 1.38),
    inkColor: render.lineColor || '#231928',
    warmth: clamp(base.warmth + (render.warmth ?? 0) * 0.35, 0.04, 0.36),
    grazingInk: clamp(base.grazingInk * (0.85 + (render.line ?? 0.8) * 0.2), 0.12, 0.3),
    backdrop: base.backdrop,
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
}

/**
 * Temporarily switch scene uniforms, flat studio lighting, and outline visibility into
 * 2.5D Flat-Anime mode for a single orthographic render call. Always invoke `restore()` in `finally`.
 */
export function beginFlatAnimeScenePass(
  scene: THREE.Scene,
  refs: FlatAnimePassSceneRefs,
  render: ArtStyleRender,
  profile: RigStyleProfile,
  opts: FlatAnimePassOptions = {},
): () => void {
  const params = resolveFlatAnimeStyleParams(render, profile);

  const prevFlat = FLAT_ANIME_UNIFORMS.uFlat2D.value;
  const prevCel = FLAT_ANIME_UNIFORMS.uFlatCelMix.value;
  const prevInkGain = FLAT_ANIME_UNIFORMS.uFlatInkGain.value;
  const prevInkCol = FLAT_ANIME_UNIFORMS.uFlatInkColor.value.clone();
  const prevWarmth = FLAT_ANIME_UNIFORMS.uFlatWarmth.value;
  const prevGrazing = FLAT_ANIME_UNIFORMS.uFlatGrazingInk.value;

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

  refs.renderer.toneMappingExposure = 0.96;
  scene.background = opts.transparentBackdrop ? null : new THREE.Color(params.backdrop);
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

  if (refs.floorGroup) refs.floorGroup.visible = false;
  if (refs.shadowMesh) refs.shadowMesh.visible = false;

  scene.traverse((obj) => {
    if (obj.userData.isOutline) {
      savedVis.push({ obj, vis: obj.visible });
      const src = obj.userData.sourceMesh as THREE.Object3D | undefined;
      obj.visible = src ? src.visible : true;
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
