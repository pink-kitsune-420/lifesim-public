import { STRAND_ATTR } from './hair-geometry';
import { studioFinish } from './surface-finish';
import { linerFragment, linerUniforms } from './lid-ink';
import { skinInk } from './skin-ink';
import * as THREE from 'three';
import { soaksUp, WET_SHEEN_GLSL, WORN_CLOTH_GLSL, WORN_CLOTH_PARS_GLSL } from './wet-cloth';
import { NAIL_FINISHES, type NailFinishId, type RigPalette, hexToRgb, mixHex, type CharacterRamps } from '@lifesim/bundled';
import type { ArtStyleRender } from '@lifesim/images';
import { FLAT_ANIME_UNIFORMS } from './flat-anime-uniforms';
import { DESIGNED_SHADE_GLSL, SHADE_PROXY_VERTEX_GLSL, designedShadingStyle } from './shade-proxy';
import { INK_HULL_PARS_GLSL, INK_HULL_WIDTH_GLSL } from './ink-lines';
import { DQS_SKINNING_UNIFORMS, attachDqsToMaterial, injectDqsSkinningGlsl } from './dqs-skinning';
import { createSurfaceChannelUniforms, SURFACE_CHANNEL_COUNT, type SurfaceChannelUniforms } from './surface-channels';
import { resolveEffectiveFaceArchetype, resolveStudioLighting, rigStyleInfo, type RigStyleProfile } from './style-profile';

type Finishes = Pick<RigPalette, 'fingernails' | 'toenails'>;
type FinishUniforms = { fingers: THREE.Vector4; toes: THREE.Vector4 };
const liveFinishes = new WeakMap<THREE.Material, FinishUniforms>();
const swatches = new Map(NAIL_FINISHES.map(({ id, swatch }) => [id, swatch ? new THREE.Color(swatch) : null]));
function finish(vector: THREE.Vector4, id?: NailFinishId) {
  const color = id && swatches.get(id);
  // The fourth component selects plain skin (-1), natural (0),
  // clear gloss (1) or pigment under the same gloss (2).
  if (color) vector.set(color.r, color.g, color.b, 2);
  else vector.set(0, 0, 0, id === 'plain' ? -1 : id === 'clear' ? 1 : 0);
}
export function setSkinNailFinishes(material: THREE.Material, next: Finishes) {
  const live = liveFinishes.get(material);
  if (!live) return;
  finish(live.fingers, next.fingernails);
  finish(live.toes, next.toenails);
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

export interface SkinPerfusionUniforms extends Partial<SurfaceChannelUniforms> {
  uFlushStrength: { value: number };
  uFlushColor: { value: THREE.Color };
  uPulseMod: { value: number };
  uFluidMap?: { value: THREE.Texture };
  uFluidEnabled?: { value: number };
  uFluidPalette?: { value: THREE.Vector4[] };
  uCavityLight?: { value: number };
  uCavityAperture?: { value: number };
  uSurfaceMedium?: { value: number };
  uSlimeParams?: { value: THREE.Vector4 };
  uSweatParams?: { value: THREE.Vector4 };
  uBioVeinParams?: { value: THREE.Vector4 };
  uScaleChitinParams?: { value: THREE.Vector4 };
}

let dummyFluidTex: THREE.DataTexture | null = null;
function getDummyFluidTexture(): THREE.DataTexture {
  if (!dummyFluidTex) {
    dummyFluidTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat);
    dummyFluidTex.colorSpace = THREE.NoColorSpace;
    dummyFluidTex.minFilter = THREE.LinearFilter;
    dummyFluidTex.magFilter = THREE.LinearFilter;
    dummyFluidTex.needsUpdate = true;
  }
  return dummyFluidTex;
}

export type ModSurfaceMaterialStyle =
  'biological' | 'bionic-chrome' | 'bionic-synth' | 'bioluminescent' | 'textured-organic' | 'chitin-gloss' | 'crystalline' | 'bionic-iris';
const MOD_STYLE_IDS: Readonly<Record<ModSurfaceMaterialStyle, number>> = {
  biological: 0,
  'bionic-chrome': 1,
  'bionic-synth': 2,
  bioluminescent: 3,
  'textured-organic': 4,
  'chitin-gloss': 5,
  crystalline: 6,
  'bionic-iris': 7,
};

interface MaterialSurfaceState {
  wetness: { value: number };
  wetnessChannel: { value: number };
  modStyle: { value: number };
  modEmissiveColor: { value: THREE.Color };
  modEmissiveStrength: { value: number };
  modMetallic: { value: number };
  modPigment: { value: THREE.Vector2 };
}
const liveSurfaceStates = new WeakMap<THREE.Material, MaterialSurfaceState>();

export function setSkinMaterialWetness(material: THREE.Material | null | undefined, wetness01: number, channelIdx = 0): void {
  if (!material) return;
  const s = liveSurfaceStates.get(material);
  if (!s) return;
  s.wetness.value = clamp(wetness01, 0, 1);
  if (channelIdx >= 0) s.wetnessChannel.value = channelIdx;
}

export function setSkinMaterialModStyle(
  material: THREE.Material | null | undefined,
  opts: {
    style?: ModSurfaceMaterialStyle;
    emissiveHex?: string;
    emissiveStrength?: number;
    metallic?: number;
    pigment?: readonly [boolean, boolean];
  },
): void {
  if (!material) return;
  const s = liveSurfaceStates.get(material);
  if (!s) return;
  if (opts.style !== undefined) s.modStyle.value = MOD_STYLE_IDS[opts.style] ?? 0;
  if (opts.emissiveHex !== undefined) s.modEmissiveColor.value.set(opts.emissiveHex);
  if (opts.emissiveStrength !== undefined) s.modEmissiveStrength.value = clamp(opts.emissiveStrength, 0, 3);
  if (opts.pigment) s.modPigment.value.set(Number(opts.pigment[0]), Number(opts.pigment[1]));
  if (opts.metallic !== undefined) s.modMetallic.value = clamp(opts.metallic, 0, 1);
}

/**
 * Per-pixel skin micro-relief (T-2527). `p` is in pattern units; returns a height in about [-1, 1]. Patterns:
 * 1 bumps (sparse papules), 2 radial folds around the region centre, 3 transverse ridges, 4 pores (dimples).
 */
const SKIN_DETAIL_GLSL = `
float sdHash(vec2 c) { return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453); }
float sdCells(vec2 p, float density, float radius) {
  vec2 c = floor(p);
  float h = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = c + vec2(float(i), float(j));
      if (sdHash(g) > density) continue;
      vec2 o = vec2(sdHash(g + 7.13), sdHash(g + 3.71)) * 0.7 + 0.15;
      float r = radius * (0.75 + 0.5 * sdHash(g + 1.37));
      vec2 d = p - g - o;
      h = max(h, exp(-dot(d, d) / (r * r)));
    }
  }
  return h;
}
float skinDetailPattern(int pat, vec2 p) {
  if (pat == 1) return sdCells(p, 0.42, 0.26);
  if (pat == 2) {
    float r = length(p);
    float a = atan(p.y, p.x);
    return sin(a * 22.0 + sin(r * 1.7) * 0.9 + sin(a * 5.0) * 0.6) * smoothstep(0.06, 0.42, r);
  }
  if (pat == 3) return sin(p.y * 6.2832 + sin(p.x * 1.3) * 0.8);
  if (pat == 4) return -sdCells(p, 0.85, 0.13);
  return 0.0;
}
// One relief slot: d = (u, v in pattern units, pattern + 8 × channel, amplitude mm). Codes that are not whole numbers
// come from a triangle straddling two regions: skip them rather than draw a wrong pattern. Fades out where it would
// alias (pattern cells smaller than a pixel or so).
float regionRelief(vec4 d) {
  vec2 fw = fwidth(d.xy); // before any branch: derivatives need uniform control flow
  if (d.w < 0.001 || d.z < 0.5) return 0.0;
  float code = floor(d.z + 0.5);
  if (abs(d.z - code) > 0.02) return 0.0;
  int pat = int(mod(code, 8.0));
  int ch = int(code / 8.0);
  float chv = 1.0;
  for (int i = 1; i < SKIN_CHANNELS; i++) if (i == ch) chv = uDetailChannels[i];
  // A cell contains a much smaller peak. Fade the peak as it falls below
  // pixel size, before the edge of a moving patch can resolve into specks.
  float footprint = max(fw.x, fw.y);
  float aa = pat == 1 ? 1.0 - smoothstep(0.12, 0.42, footprint)
           : pat == 4 ? 1.0 - smoothstep(0.08, 0.28, footprint)
           : 1.0 - smoothstep(0.28, 0.75, footprint);
  if (chv <= 0.0 || aa <= 0.0) return 0.0;
  float h = skinDetailPattern(pat, d.xy);
  // Ultra: a second tap half a pixel over, so fine patterns shimmer less in motion.
  if (uReliefAA > 0.5) h = 0.5 * (h + skinDetailPattern(pat, d.xy + 0.5 * fw));
  return h * d.w * chv * aa;
}
// Bind-space multi-scale full-body micro-pores and fine skin grain (millimetre space).
// Returns vec3(heightOffsetMm, roughnessDelta, cavityAO).
vec3 skinMicroPores(vec3 restPos, vec3 restNorm, float poreStrength) {
  vec3 mm = restPos * 1000.0;
  float fw = max(length(fwidth(mm)), 0.06);
  float aaFine = 1.0 - smoothstep(0.14, 0.52, fw);
  float aaCoarse = 1.0 - smoothstep(0.75, 2.4, fw);
  if (poreStrength <= 0.005 || (aaFine <= 0.001 && aaCoarse <= 0.001)) return vec3(0.0);
  vec3 an = abs(restNorm);
  vec2 pUv = an.z >= an.x && an.z >= an.y ? mm.xy : (an.x >= an.y ? mm.zy : mm.xz);
  float poreCells = sdCells(pUv * 3.8, 0.78, 0.14);
  float grainA = sin(pUv.x * 5.2 + sin(pUv.y * 3.1) * 0.85);
  float grainB = sin(pUv.y * 5.6 - sin(pUv.x * 3.4) * 0.85);
  float microGrain = (grainA * grainB) * 0.5;
  float height = (-poreCells * 0.038 * aaFine + microGrain * 0.022 * aaCoarse) * poreStrength;
  float roughMod = ((0.5 - poreCells) * 0.065 * aaFine + microGrain * 0.04 * aaCoarse) * poreStrength;
  float ao = poreCells * 0.018 * aaFine * poreStrength;
  return vec3(height, roughMod, ao);
}
`;

const NEUTRAL_DESIGN_PROFILE = { theme: 'editorial-realism', stylization: 0 } as RigStyleProfile;

/**
 * The room's light on designed (drawn) surfaces: one lookup in a direction fixed in the world (front, above), so the
 * lit tone keeps its brightness as the camera circles the character.
 */
const DESIGNED_IBL_GLSL = `getIBLIrradiance(normalize((viewMatrix * vec4(0.0, 0.6, 0.8, 0.0)).xyz))`;

/** Designed-shading uniforms of a style (3D amount per material; the flat pass sets its own amount). */
export function createDesignUniforms(profile: RigStyleProfile) {
  const d = designedShadingStyle(profile);
  return {
    uDesign3D: { value: d.amount },
    uDesignThresh: { value: d.threshold },
    uDesignCore: { value: d.core },
    uDesignCoreGap: { value: d.coreGap },
    uDesignShadow: { value: new THREE.Color(d.shadow) },
    uDesignCoreShadow: { value: new THREE.Color(d.coreShadow) },
    uDesignKey: FLAT_ANIME_UNIFORMS.uDesignKey,
    uFlatDesign: FLAT_ANIME_UNIFORMS.uFlatDesign,
    uFlatDesignCore: FLAT_ANIME_UNIFORMS.uFlatDesignCore,
    uFlatDesignCoreGap: FLAT_ANIME_UNIFORMS.uFlatDesignCoreGap,
    uFlatDesignCoreShade: FLAT_ANIME_UNIFORMS.uFlatDesignCoreShade,
    uFlatDesignThresh: FLAT_ANIME_UNIFORMS.uFlatDesignThresh,
  };
}

function attachUniversalSkinShader(
  mat: THREE.MeshStandardMaterial,
  ramps: CharacterRamps,
  render: ArtStyleRender,
  profile: RigStyleProfile,
  perfusionUniforms: SkinPerfusionUniforms,
): void {
  const lighting = resolveStudioLighting(render);
  const subColor = new THREE.Color(ramps.skin.subsurface);
  const shadowColor = new THREE.Color(ramps.skin.shadowCore);
  const baseLum = new THREE.Color(ramps.skin.base).getHSL({ h: 0, s: 0, l: 0 }).l;
  const rimColor = new THREE.Color(lighting.rimColor);
  const sssStrength = lerp(0.38, 0.14, profile.celMix);
  const celMix = profile.celMix;
  const painterly = profile.painterlyStrength;
  const illustrated = profile.theme === 'semi-realistic-illustrated' ? 1.0 : 0.0;
  const realism = profile.theme === 'editorial-realism' ? 1.0 : 0.0;
  const poreStrength = profile.poreStrength;
  const rimStrength = clamp(render.rimLight * (profile.theme === 'soft-anime-cel' ? 0.34 : 0.28), 0.06, 0.42);
  mat.userData.perfusionUniforms = perfusionUniforms;
  // Channels live on the shared perfusion object so every material made from it animates together.
  if (!perfusionUniforms.uDetailChannels || !perfusionUniforms.uTintChannels || !perfusionUniforms.uWetnessChannels) {
    const fresh = createSurfaceChannelUniforms();
    if (!perfusionUniforms.uDetailChannels) perfusionUniforms.uDetailChannels = fresh.uDetailChannels;
    if (!perfusionUniforms.uTintChannels) perfusionUniforms.uTintChannels = fresh.uTintChannels;
    if (!perfusionUniforms.uWetnessChannels) perfusionUniforms.uWetnessChannels = fresh.uWetnessChannels;
    if (!perfusionUniforms.uReliefSlots) perfusionUniforms.uReliefSlots = fresh.uReliefSlots;
    if (!perfusionUniforms.uReliefAA) perfusionUniforms.uReliefAA = fresh.uReliefAA;
  }
  if (!perfusionUniforms.uFluidMap) perfusionUniforms.uFluidMap = { value: getDummyFluidTexture() };
  if (!perfusionUniforms.uFluidEnabled) perfusionUniforms.uFluidEnabled = { value: 0 };
  if (!perfusionUniforms.uCavityLight) perfusionUniforms.uCavityLight = { value: 0 };
  if (!perfusionUniforms.uCavityAperture) perfusionUniforms.uCavityAperture = { value: 0 };
  if (!perfusionUniforms.uFluidPalette) {
    perfusionUniforms.uFluidPalette = {
      value: [
        new THREE.Vector4(0.95, 0.96, 0.98, 0.0), // 0: clear arousal/saliva/lube
        new THREE.Vector4(0.96, 0.94, 0.89, 0.0), // 1: opaque ivory
        new THREE.Vector4(0.92, 0.95, 0.99, 0.0), // 2: thin cervical/watery/sweat
        new THREE.Vector4(0.32, 0.88, 0.98, 0.75), // 3: bioluminescent/mana
        new THREE.Vector4(0.72, 0.11, 0.14, 0.0), // 4: biological blood
        new THREE.Vector4(0.09, 0.88, 0.96, 0.45), // 5: cyan synth coolant
        new THREE.Vector4(0.95, 0.76, 0.22, 0.55), // 6: gold ichor
        new THREE.Vector4(0.14, 0.72, 0.37, 0.18), // 7: emerald hemolymph
      ],
    };
  } else
    while (perfusionUniforms.uFluidPalette.value.length < 8) {
      perfusionUniforms.uFluidPalette.value.push(new THREE.Vector4(0.92, 0.95, 0.99, 0.0));
    }
  if (!perfusionUniforms.uSurfaceMedium) perfusionUniforms.uSurfaceMedium = { value: 0 };
  if (!perfusionUniforms.uSlimeParams) perfusionUniforms.uSlimeParams = { value: new THREE.Vector4(1.0, 0.85, 0.2, 0.5) };
  if (!perfusionUniforms.uSweatParams) perfusionUniforms.uSweatParams = { value: new THREE.Vector4(0, 1.0, 0.18, 0) };
  if (!perfusionUniforms.uBioVeinParams) perfusionUniforms.uBioVeinParams = { value: new THREE.Vector4(0, 0.22, 0.9, 1.0) };
  if (!perfusionUniforms.uScaleChitinParams) perfusionUniforms.uScaleChitinParams = { value: new THREE.Vector4(0, 7.0, 0.85, 0) };
  const channelUniforms = perfusionUniforms as SkinPerfusionUniforms & SurfaceChannelUniforms;
  const detailScale = rigStyleInfo(profile).detailScale;

  const live = { fingers: new THREE.Vector4(0, 0, 0, 0), toes: new THREE.Vector4(0, 0, 0, 0) };
  liveFinishes.set(mat, live);
  const surfState: MaterialSurfaceState = {
    wetness: { value: 0 },
    wetnessChannel: { value: 0 },
    modStyle: { value: 0 },
    modEmissiveColor: { value: new THREE.Color('#38e8ff') },
    modEmissiveStrength: { value: 0 },
    modMetallic: { value: 0 },
    modPigment: { value: new THREE.Vector2() },
  };
  liveSurfaceStates.set(mat, surfState);
  mat.userData.setModStyle = (opts: Parameters<typeof setSkinMaterialModStyle>[1]) => setSkinMaterialModStyle(mat, opts);
  mat.userData.flat2DPatched = true;
  mat.userData.shadeProxy = true;
  attachDqsToMaterial(mat);
  const designUniforms = createDesignUniforms(profile);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDqsWeight = mat.userData.dqsWeightUniform ?? DQS_SKINNING_UNIFORMS.uDqsWeight;
    shader.uniforms.uDqsLegOnly = mat.userData.dqsLegOnlyUniform ?? DQS_SKINNING_UNIFORMS.uDqsLegOnly;
    shader.uniforms.uCheekFrame = { value: mat.userData.cheekFrame ?? new THREE.Vector4() };
    shader.uniforms.uBodyPattern = { value: mat.userData.bodyPattern ?? new THREE.Vector4() };
    shader.uniforms.uHeritage = { value: mat.userData.heritage ?? new THREE.Vector4() };
    shader.uniforms.uBodyPigment = { value: mat.userData.bodyPigment ?? new THREE.Color() };
    if (mat.userData.liner) Object.assign(shader.uniforms, mat.userData.liner);
    if (mat.userData.skinMarks) shader.uniforms.uSkinMarks = { value: mat.userData.skinMarks };
    shader.uniforms.uCheekInk = { value: mat.userData.cheekInk ?? 0 };
    shader.uniforms.uFingerFinish = { value: live.fingers };
    shader.uniforms.uToeFinish = { value: live.toes };
    shader.uniforms.uSubsurfaceColor = { value: subColor };
    shader.uniforms.uShadowColor = { value: shadowColor };
    shader.uniforms.uRimColor = { value: rimColor };
    shader.uniforms.uSssStrength = { value: sssStrength };
    shader.uniforms.uCelMix = { value: celMix };
    shader.uniforms.uPainterly = { value: painterly };
    shader.uniforms.uIllustrated = { value: illustrated };
    shader.uniforms.uRealism = { value: realism };
    shader.uniforms.uPoreStrength = { value: poreStrength };
    shader.uniforms.uSkinBaseLum = { value: baseLum };
    // A drawn edge light ignores the shadows, so real skin leaves nearly all of it to the rim lamp.
    shader.uniforms.uRimStrength = { value: rimStrength * (realism > 0.5 ? 0.25 : 1) };
    shader.uniforms.uFlushStrength = perfusionUniforms.uFlushStrength;
    shader.uniforms.uFlushColor = perfusionUniforms.uFlushColor;
    shader.uniforms.uPulseMod = perfusionUniforms.uPulseMod;
    shader.uniforms.uDetailChannels = channelUniforms.uDetailChannels;
    shader.uniforms.uTintChannels = channelUniforms.uTintChannels;
    shader.uniforms.uWetnessChannels = channelUniforms.uWetnessChannels;
    shader.uniforms.uFluidMap = perfusionUniforms.uFluidMap!;
    shader.uniforms.uFluidEnabled = perfusionUniforms.uFluidEnabled!;
    shader.uniforms.uFluidPalette = perfusionUniforms.uFluidPalette!;
    shader.uniforms.uCavityLight = perfusionUniforms.uCavityLight!;
    shader.uniforms.uCavityAperture = perfusionUniforms.uCavityAperture!;
    shader.uniforms.uSurfaceMedium = perfusionUniforms.uSurfaceMedium!;
    shader.uniforms.uSlimeParams = perfusionUniforms.uSlimeParams!;
    shader.uniforms.uSweatParams = perfusionUniforms.uSweatParams!;
    shader.uniforms.uBioVeinParams = perfusionUniforms.uBioVeinParams!;
    shader.uniforms.uScaleChitinParams = perfusionUniforms.uScaleChitinParams!;
    shader.uniforms.uMaterialWetness = surfState.wetness;
    shader.uniforms.uWetnessChannelIdx = surfState.wetnessChannel;
    shader.uniforms.uModMaterialStyle = surfState.modStyle;
    shader.uniforms.uModEmissiveColor = surfState.modEmissiveColor;
    shader.uniforms.uModEmissiveStrength = surfState.modEmissiveStrength;
    shader.uniforms.uModPigment = surfState.modPigment;
    shader.uniforms.uModMetallic = surfState.modMetallic;
    shader.uniforms.uDetailScale = { value: detailScale };
    shader.uniforms.uReliefSlots = channelUniforms.uReliefSlots;
    shader.uniforms.uReliefAA = channelUniforms.uReliefAA;
    shader.uniforms.uFlat2D = FLAT_ANIME_UNIFORMS.uFlat2D;
    shader.uniforms.uFlatCelMix = FLAT_ANIME_UNIFORMS.uFlatCelMix;
    shader.uniforms.uFlatInkColor = FLAT_ANIME_UNIFORMS.uFlatInkColor;
    shader.uniforms.uFlatWarmth = FLAT_ANIME_UNIFORMS.uFlatWarmth;
    shader.uniforms.uFlatGrazingInk = FLAT_ANIME_UNIFORMS.uFlatGrazingInk;
    shader.uniforms.uFlatMode = FLAT_ANIME_UNIFORMS.uFlatMode;
    shader.uniforms.uFlatTheme = FLAT_ANIME_UNIFORMS.uFlatTheme;
    shader.uniforms.uFlatFaceFlatten = FLAT_ANIME_UNIFORMS.uFlatFaceFlatten;
    shader.uniforms.uFlatShadowTint = FLAT_ANIME_UNIFORMS.uFlatShadowTint;
    Object.assign(shader.uniforms, designUniforms);

    // Surface-region pigment (T-2518): rgb + (1 - coverage), so meshes without the attribute stay untinted.
    // Skin stretch (T-2520): x = signed edge stretch vs rest (−1 compressed .. 1 taut), y = contact/tension intensity.
    // Meshes without the attribute read the GL default (0, 0), i.e. relaxed skin. vSkinRest is the bind-space
    // position, a stable coordinate for the wrinkle pattern.
    shader.vertexShader = (shader.vertexShader ?? '')
      .replace(
        '#include <common>',
        `#include <common>
        #ifdef STUDIO_CAVITY
        attribute float portDepth;
        varying float vPortDepth;
        #endif
        #if !defined(STUDIO_CAVITY) && !defined(STUDIO_APPENDAGE)
        attribute vec4 nailBed;
        varying vec4 vNailBed;
        attribute vec4 aFaceFlatMask;
        varying vec4 vFlatFaceMask;
        #endif
        #ifndef STUDIO_CAVITY
        // Designed shading (shade-proxy.ts): skinned proxy normal × strength, and 1 + shadow bias.
        attribute vec4 aShadeProxy;
        varying vec4 vShadeProxy;
        uniform float uFlat2D;
        uniform float uFlatDesign;
        uniform float uDesign3D;
        #endif
        attribute vec4 regionTint;
        varying vec4 vRegionTint;
        attribute vec2 skinStretch;
        varying vec2 vSkinStretch;
        varying vec3 vSkinRest;
        #ifndef STUDIO_CAVITY
        varying vec3 vSkinRestNorm;
        attribute vec4 regionDisc;
        varying vec4 vRegionDisc;
        attribute vec4 regionDiscColor;
        varying vec4 vRegionDiscColor;
        #endif
        attribute vec4 regionDetail;
        varying vec4 vRegionDetail;
        attribute vec4 regionDetail2;
        varying vec4 vRegionDetail2;
        attribute vec4 regionTintDyn;
        varying vec4 vRegionTintDyn;`,
      )
      .replace(
        '#include <skinnormal_vertex>',
        `#include <skinnormal_vertex>
        #ifndef STUDIO_CAVITY
        ${SHADE_PROXY_VERTEX_GLSL}
        #endif
        #if !defined(STUDIO_CAVITY) && !defined(STUDIO_APPENDAGE)
        vFlatFaceMask = aFaceFlatMask;
        if ((uFlat2D > 0.5 ? uFlatDesign : uDesign3D) <= 0.0) {
          // Without designed shading only the flat look's face flattening reads this: the face normal exactly as
          // before Phase 2, (0, 0, 1) off the face.
          vec3 fo = aShadeProxy.xyz;
          if (aFaceFlatMask.x > 0.001 && dot(fo, fo) > 0.01) {
            #ifdef USE_SKINNING
            fo = vec4(skinMatrix * vec4(fo, 0.0)).xyz;
            #endif
            float fl = length(fo);
            vShadeProxy.xyz = fl > 1e-4 ? normalize(normalMatrix * (fo / fl)) : vec3(0.0, 0.0, 1.0);
          } else {
            vShadeProxy.xyz = vec3(0.0, 0.0, 1.0);
          }
        }
        #endif`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef STUDIO_CAVITY
        vPortDepth = portDepth;
        #endif
        #if !defined(STUDIO_CAVITY) && !defined(STUDIO_APPENDAGE)
        vNailBed = nailBed;
        #endif
        vRegionTint = regionTint;
        vSkinStretch = skinStretch;
        vSkinRest = position;
        #ifndef STUDIO_CAVITY
        vSkinRestNorm = normal;
        vRegionDisc = regionDisc;
        vRegionDiscColor = regionDiscColor;
        #endif
        vRegionDetail = regionDetail;
        vRegionDetail2 = regionDetail2;
        vRegionTintDyn = regionTintDyn;`,
      );
    shader.vertexShader = injectDqsSkinningGlsl(shader.vertexShader);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // Texture-independent details on the nail bed. Coordinates are
        // premultiplied to avoid pulling the design across the cuticle.
        float plate = 0.0;
        float nailRoughness = 0.36;
        #if !defined(STUDIO_CAVITY) && !defined(STUDIO_APPENDAGE)
        if (vNailBed.w >= 0.0 && vNailBed.z > 0.20) {
          vec4 finish = vNailBed.w > 0.5 * vNailBed.z ? uToeFinish : uFingerFinish;
          if (finish.w >= 0.0) {
            vec2 bed = vNailBed.xy / vNailBed.z;
            vec2 g = (bed - 0.5) * vec2(1.87, 1.91);
            float radius = mix(length(g), length(g * g), 0.58);
            float edge = smoothstep(0.24, 0.94, vNailBed.z);
            plate = edge * (1.0 - smoothstep(0.84, 1.08, radius));
            float tip = smoothstep(0.84, 0.975, bed.y + 0.052 * g.x*g.x);
            float root = 1.0 - smoothstep(0.05, 0.23, length(vec2(g.x*0.36, bed.y)));
            vec3 nail = mix(diffuseColor.rgb * vec3(1.06, 0.89, 0.96), vec3(0.92, 0.49, 0.47), 0.162);
            nail = mix(nail, vec3(0.93, 0.78, 0.67), 0.26 * tip + 0.082 * root);
            if (finish.w > 0.0) {
              nailRoughness = 0.22;
              if (finish.w > 1.0) nail = mix(nail, finish.rgb, 0.96);
            }
            diffuseColor.rgb *= 1.0 - 0.095 * (1.0 - plate) * edge;
            diffuseColor.rgb = mix(diffuseColor.rgb, nail, plate);
          }
        }
        #endif

        // Evaluate pigment on the undeformed body, before regional paint.
        // Coordinates are normalized by the current rest skeleton.
        #if !defined(STUDIO_CAVITY) && !defined(STUDIO_APPENDAGE)
        if (uBodyPattern.x > 0.5 && plate < 0.99) {
          vec3 p = vSkinRest * uBodyPattern.y;
          float signedX = p.x;
          p.x = abs(p.x);
          float shoulder = (vSkinRest.y - uBodyPattern.z) * uBodyPattern.y;
          float across = smoothstep(0.035, 0.155, p.x);
          float upper = 1.0 - smoothstep(0.024, 0.094, shoulder);
          float ends = max(across, 1.0 - smoothstep(0.33, 0.78, p.y));
          float mask = (0.33 + 0.63 * ends) * upper * (1.0 - plate);
          float motif = uBodyPattern.x;
          float paint = 0.0;
          float curve = sin(12.0*p.y + 4.0*p.z) + 0.44*sin(24.0*p.x - 16.0*p.z);
          if (motif < 1.5) {
            // Spherical flecks avoid streaks on sides and underneath the arms.
            vec3 cell = vec3(signedX, p.y, p.z) * 28.0;
            vec3 id = floor(cell);
            vec3 rnd = fract(sin(vec3(dot(id,vec3(17.2,39.1,7.4)),dot(id,vec3(25.7,5.6,15.8)),dot(id,vec3(6.3,41.1,12.5))))*764.8);
            float radius = 0.15 + 0.14*rnd.x;
            vec3 d = fract(cell) - 0.5 - 0.34*(rnd-0.5);
            paint = 1.0 - smoothstep(radius - 0.052, radius, length(d));
          } else if (motif < 2.5) {
            float stem = p.x * 44.0 + sin(10.0*p.y + 6.0*p.z)*0.84 + p.z*15.0;
            float line = abs(fract(stem*0.25)-0.5);
            float branch = abs(fract(p.y*15.0 - line*1.9) - 0.5);
            paint = 0.94*(1.0-smoothstep(0.008,0.056,line)) +
              0.78*(1.0-smoothstep(0.01,0.087,branch))*(1.0-smoothstep(0.08,0.42,line));
          } else if (motif < 3.5) {
            float band = sin(62.0*p.y + 13.0*p.z + curve * 2.0 + sin(17.0*p.x));
            paint = smoothstep(0.32,0.78,band) * smoothstep(-0.7,0.33,cos(18.0*p.x + 14.0*p.z));
          } else if (motif < 4.5) {
            float patchField = sin(26.0*signedX + 24.0*p.y + curve) + sin(33.0*p.z - 22.0*signedX + curve)
              + 0.60*cos(24.0*p.y - 28.0*p.z + 0.48*sin(62.0*signedX));
            paint = smoothstep(0.33,0.55,patchField);
            mask = 0.94 * upper * (1.0-plate);
          } else if (motif < 5.5) {
            paint = smoothstep(-0.024,0.096,p.z + curve*0.012) * (1.0-smoothstep(0.07,0.22,p.x));
            mask = upper * 0.76 * (1.0-plate);
          } else if (motif < 6.5) {
            // Match the existing scale relief wherever that medium is active.
            bool scaled = uSurfaceMedium > 1.5 && uSurfaceMedium < 2.5;
            vec2 cell = scaled ? vSkinRest.xy * 1000.0 / max(2.5, uScaleChitinParams.y)
                               : vec2(p.x + 0.45*p.z, p.y) * vec2(44.0,54.0);
            cell.x += 0.5 * mod(floor(cell.y),2.0);
            vec2 d = fract(cell)-0.5;
            paint = scaled ? 0.41*smoothstep(0.32,0.52,length(d))*(0.6 + 0.4*sin(14.0*p.y + curve))
                           : 0.58*(1.0-smoothstep(0.032,0.15,abs(d.y+0.28-d.x*d.x*1.72)));
          } else if (motif < 7.5) {
            vec2 q = vec2(p.x+0.46*p.z,p.y) * 8.0;
            float route = abs(fract(q.x + 0.42*smoothstep(0.18,0.62,fract(q.y*0.5)))-0.5);
            paint = (1.0-smoothstep(0.006,0.034,route)) * smoothstep(0.08,0.15,fract(q.y*0.5));
          } else if (motif < 8.5) {
            float arc = p.y*20.0 + abs(fract((p.x+p.z*0.55)*19.0)-0.5)*0.74;
            paint = 0.64*smoothstep(0.44,0.92,sin(arc*6.283185));
          } else {
            paint = smoothstep(0.64,0.94,sin(37.0*p.x + 17.0*p.z + curve*3.8))*0.62;
          }
          diffuseColor.rgb = mix(diffuseColor.rgb,uBodyPigment,clamp(mask*paint,0.0,1.0));
        }
        #endif
        // Per-pixel disc pigment (T-2555): beneath the per-vertex tint, round at every tessellation. w = 1 - strength,
        // so meshes without the attribute (0, 0, 0, 1) draw none.
        float discW = 0.0;
        #ifndef STUDIO_CAVITY
        float discS = clamp(1.0 - vRegionDiscColor.w, 0.0, 1.0);
        if (discS > 0.001 || vRegionTintDyn.z > 0.5) {
          float discR = length(vRegionDisc.xy);
          discW = 1.0 - smoothstep(vRegionDisc.z, max(vRegionDisc.w, vRegionDisc.z + 0.01), discR);
          diffuseColor.rgb = mix(diffuseColor.rgb, vRegionDiscColor.rgb, discS * discW);
        }
        #endif
        float regionTintW = clamp(1.0 - vRegionTint.w, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vRegionTint.rgb, regionTintW);
        // Animated tint channels (T-2527): flush, pigment darkening.
        if (vRegionTintDyn.y > 0.001) {
          vec4 tintCh = uTintChannels[clamp(int(vRegionTintDyn.x + 0.5), 0, ${SURFACE_CHANNEL_COUNT - 1})];
          diffuseColor.rgb = mix(diffuseColor.rgb, tintCh.rgb, clamp(vRegionTintDyn.y * tintCh.w, 0.0, 1.0));
        }
        #ifndef STUDIO_CAVITY
        if (vRegionTintDyn.z > 0.5 && discW > 0.0) {
          vec4 discCh = uTintChannels[clamp(int(vRegionTintDyn.z + 0.5), 0, ${SURFACE_CHANNEL_COUNT - 1})];
          diffuseColor.rgb = mix(diffuseColor.rgb, discCh.rgb, discW * vRegionTintDyn.w * discCh.w);
        }
        #endif
        float skinTaut = clamp(vSkinStretch.x, 0.0, 1.0);
        float skinBunch = clamp(-vSkinStretch.x, 0.0, 1.0);
        // Subtle taut-skin warmth shift; suppressed on pigmented anatomical rims so they never blanch white.
        // Millimetres in the head's bind frame. Pigment sits below wetness and highlights.
        if (uCheekInk > 0.5) {
          vec3 face = (vSkinRest - uCheekFrame.xyz) * uCheekFrame.w;
          vec2 q = face.xy + vec2(41.0, 29.0);
          float aa = clamp(length(fwidth(q)), 0.24, 5.0) * 0.52;
          float d;
          vec3 ink = vec3(0.057, 0.022, 0.135);
          if (uCheekInk < 1.5) {
            d = max(length(q) - 9.0, 8.0 - length(q - vec2(4.3, 3.1)));
            vec2 star = abs(q - vec2(6.0, 4.0));
            d = min(d, star.x + 0.72 * star.y - 2.9);
            d = min(d, length(q + vec2(9.0, -9.0)) - 1.55);
            d = min(d, length(q + vec2(3.0, 13.0)) - 1.28);
          } else if (uCheekInk < 2.5) {
            ink = vec3(0.012, 0.108, 0.089);
            vec2 twig = mat2(0.8, 0.6, -0.6, 0.8) * q;
            twig.x -= 1.65 * sin(0.26 * twig.y);
            d = max(abs(twig.x) - 0.86, abs(twig.y) - 13.0);
            for (int branch = 0; branch < 3; branch++) {
              float side = branch == 1 ? -1.0 : 1.0;
              vec2 leaf = vec2(side * twig.x, twig.y + 7.0 - float(branch) * 6.5);
              vec2 axis = mat2(0.8, -0.6, 0.6, 0.8) * (leaf - vec2(4.2, 2.6));
              d = min(d, abs(axis.y) + 0.105 * axis.x * axis.x - 2.95);
            }
            d = min(d, length(twig - vec2(0.0, 12.0)) - 2.9);
          } else {
            vec2 rune = abs(q);
            d = min(abs(rune.x + rune.y * 0.78 - 7.7) - 1.33, max(rune.x - 1.05, rune.y - 14.0));
            d = min(d, length(rune - vec2(11.6, 0.0)) - 1.53);
            ink = mix(vec3(0.12, 0.037, 0.028), vec3(1.0, 0.54, 0.065), 1.0 - smoothstep(-1.18, -0.31, d));
          }
          float mark = (1.0 - smoothstep(-aa, aa, d)) * smoothstep(-51.0, -28.0, face.z);
          diffuseColor.rgb = mix(diffuseColor.rgb, ink, mark * 0.94);
        }
        float skinLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        float tautMask = skinTaut * (1.0 - regionTintW * 0.88);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(skinLum) * 1.04 + uSubsurfaceColor * 0.08, tautMask * 0.10);
        vec3 poreSample = vec3(0.0);
        #ifndef STUDIO_CAVITY
        poreSample = skinMicroPores(vSkinRest, vSkinRestNorm, uPoreStrength * (1.0 - plate));
        diffuseColor.rgb *= 1.0 - poreSample.z * (1.0 - uFlat2D);
        #endif

        // Live wetness channels + UV surface fluid coating (meniscus, translucent slick, viscous opaque fluids).
        float chWet = uMaterialWetness;
        if (uWetnessChannelIdx > 0.5) {
          int wci = clamp(int(uWetnessChannelIdx + 0.5), 0, ${SURFACE_CHANNEL_COUNT - 1});
          for (int wi = 1; wi < ${SURFACE_CHANNEL_COUNT}; wi++) if (wi == wci) chWet = max(chWet, uWetnessChannels[wi]);
        }
        float fluidWet = chWet;
        float fluidThick = 0.0;
        float fluidOpac = 0.0;
        float fluidGlow = 0.0;
        vec3 fluidCol = vec3(0.95);
        #ifdef USE_MAP
        if (uFluidEnabled > 0.5) {
          vec4 fl = texture2D(uFluidMap, vMapUv);
          fluidWet = max(fluidWet, fl.r);
          fluidThick = fl.g;
          fluidOpac = fl.b;
          int palIdx = clamp(int(fl.a * 7.0 + 0.5), 0, 7);
          vec4 fPal = uFluidPalette[0];
          for (int pi = 1; pi < 8; pi++) if (pi == palIdx) fPal = uFluidPalette[pi];
          fluidCol = fPal.rgb;
          fluidGlow = fPal.w;
        }
        #endif
        if (fluidWet > 0.01) {
          diffuseColor.rgb *= mix(1.0, 0.82, clamp(fluidWet * (1.0 - fluidOpac * 0.65), 0.0, 1.0));
        }
        if (fluidThick > 0.01 && fluidOpac > 0.01) {
          float coatAlpha = clamp(pow(fluidThick, 0.72) * (0.28 + fluidOpac * 0.72), 0.0, 0.94);
          diffuseColor.rgb = mix(diffuseColor.rgb, fluidCol, coatAlpha);
        }
        // Modular sci-fi / synthetic / bioluminescent / chitin / crystalline skin accents (uniform-only, 0 extra vertex attribs).
        // Uniform-only species surface medium modulation (scales/chitin/slime/synth) & sweat/bioluminescent veins (0 extra vertex attribs).
        float sweatBead = 0.0;
        // Heritage colour to restore after lighting (rgb) and how much (a).
        vec4 heritageInk = vec4(0.0);
        #ifndef STUDIO_CAVITY
        if (uSurfaceMedium > 0.5 && uSurfaceMedium < 1.5) {
          // Fur: clumps of hair that run down the body and limbs, fine strands
          // inside each clump and darker roots between them. Fades out where a
          // pixel covers several clumps so distant fur stays calm.
          vec3 fp = vSkinRest * 1000.0;
          float lane = (fp.x + fp.z) * 0.3 + sin(fp.y * 0.05) * 1.5;
          // Short strokes (about 2.5 x 11 mm) with random tone, staggered per
          // column, read as individual locks rather than continuous stripes.
          vec2 sc = vec2((fp.x + fp.z) / 2.5, fp.y / 11.0 + sin((fp.x + fp.z) * 0.35) * 0.6);
          sc.y += fract(sin(floor(sc.x) * 91.7) * 4375.85);
          vec2 sid = floor(sc);
          vec2 sf = fract(sc);
          float shade = fract(sin(dot(sid, vec2(12.9898, 78.233))) * 43758.5453);
          float taper = smoothstep(0.0, 0.3, sf.y) * (1.0 - smoothstep(0.6, 1.0, sf.y)) * clamp(1.0 - abs(sf.x - 0.5) * 1.7, 0.0, 1.0);
          float stroke = mix(0.25, mix(0.55, 1.0, shade), taper);
          // Each layer fades on its own once a pixel spans a whole period.
          float clumpFade = 1.0 - smoothstep(0.8, 2.4, length(fwidth(vec2(lane, fp.y * 0.07))));
          float strokeFade = 1.0 - smoothstep(0.35, 0.9, length(fwidth(sc)));
          // Two clump fields at different angles break the lanes into patches.
          float lane2 = (fp.x - fp.z) * 0.23 - fp.y * 0.04 + sin(fp.y * 0.031 + fp.x * 0.05) * 1.7;
          float clump = (0.5 + 0.5 * sin(lane) * sin(lane2 + 0.7)) * (0.65 + 0.35 * sin(fp.y * 0.07 + sin(lane * 0.5) * 2.0));
          float fur = mix(0.5, clump, clumpFade) * 0.5 + mix(0.6, stroke, strokeFade) * 0.5;
          diffuseColor.rgb *= mix(0.72, 1.08, fur);
        } else if (uSurfaceMedium > 1.5 && uSurfaceMedium < 2.5) {
          // Scales (Lizardfolk / Dragonkin / Lamia / Merfolk)
          vec3 sp = vSkinRest * 1000.0 / max(2.5, uScaleChitinParams.y);
          float row = floor(sp.y);
          vec2 cell = fract(vec2(sp.x + mod(row, 2.0) * 0.5, sp.y)) - 0.5;
          float sDist = length(cell);
          float sRim = smoothstep(0.32, 0.52, sDist);
          diffuseColor.rgb *= mix(1.04, 0.78, sRim * max(0.45, uScaleChitinParams.x));
        } else if (uSurfaceMedium > 2.5 && uSurfaceMedium < 3.5) {
          // Glossy chitin plates (Arachne / Insectoid)
          float seg = smoothstep(0.91, 0.99, abs(sin(vSkinRest.y * 24.0)));
          diffuseColor.rgb *= mix(0.98, 0.84, seg);
        } else if (uSurfaceMedium > 3.5 && uSurfaceMedium < 4.5) {
          // Feathers: overlapping rows of rounded tips that point down, each
          // casting a soft shadow on the row below, with a shaft and barbs.
          vec2 fq = vec2((vSkinRest.x + 0.5 * vSkinRest.z) * 1000.0 / 12.0, vSkinRest.y * 1000.0 / 10.0);
          fq.x += 0.5 * mod(floor(fq.y), 2.0);
          vec2 fc = fract(fq) - vec2(0.5, 0.0);
          float tipEdge = length(vec2(fc.x, (fc.y - 1.0) * 0.92));
          float tipShade = smoothstep(0.74, 0.99, tipEdge);
          float shaft = (1.0 - smoothstep(0.015, 0.06, abs(fc.x))) * smoothstep(0.2, 0.9, fc.y);
          float barb = 0.5 + 0.5 * sin((abs(fc.x) * 2.6 - fc.y) * 26.0);
          float featherFade = 1.0 - smoothstep(0.25, 0.9, length(fwidth(fq)));
          // A human-featured face on a feathered body stays skin above the shoulders.
          featherFade *= 1.0 - uBodyPattern.w * smoothstep(0.024, 0.094, (vSkinRest.y - uBodyPattern.z) * uBodyPattern.y);
          vec3 feathered = diffuseColor.rgb * mix(1.04, 0.78, tipShade) * mix(1.0, 1.06, shaft) * mix(0.97, 1.02, barb);
          diffuseColor.rgb = mix(diffuseColor.rgb, feathered, featherFade);
        } else if (uSurfaceMedium > 4.5 && uSurfaceMedium < 5.5) {
          // Synthetic Android plating & articulated seam panels
          float panelY = smoothstep(0.94, 0.99, abs(sin(vSkinRest.y * 16.0)));
          float panelX = smoothstep(0.95, 0.99, abs(sin(vSkinRest.x * 22.0)));
          float seam = max(panelY, panelX);
          diffuseColor.rgb = mix(diffuseColor.rgb * 0.96 + vec3(0.03, 0.04, 0.06), diffuseColor.rgb * 0.62, seam);
        } else if (uSurfaceMedium > 5.5 && uSurfaceMedium < 6.5) {
          // Translucent gel (Slime)
          if (uSlimeParams.w > 0.75) {
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.43,0.033,0.34), 0.34);
          } else diffuseColor.rgb = diffuseColor.rgb * vec3(0.20, 0.85, 1.05) + vec3(0.015, 0.18, 0.32);
        }
        if (uHeritage.x > 0.5) {
          vec3 hp = vSkinRest * 1000.0 * uHeritage.w;
          float hs = uHeritage.y;
          float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          // The face: z sits near the mouth, so this rises over the jaw and
          // leaves the chin up as face, the neck and below as body.
          float headward = smoothstep(-0.065, -0.035, (vSkinRest.y - uHeritage.z) * uHeritage.w);
          float detailFade = 1.0 - smoothstep(0.6, 1.4, length(fwidth(hp.xy * 0.09)));
          if (uHeritage.x < 1.5) {
            // Decay: grey-green, desaturated flesh with mottled bruising and a
            // dark vein tracery that fades out with distance.
            float n = sin(hp.x * 0.031 + sin(hp.y * 0.023) * 2.0) * sin(hp.y * 0.027 + hp.z * 0.035) * sin(hp.z * 0.029 + hp.x * 0.017);
            float blotch = smoothstep(0.04, 0.32, n);
            // Studio light lifts pale albedo a lot, so the cast is strong and dark.
            vec3 dead = vec3(0.4, 0.47, 0.36) * (lum * 0.7 + 0.25);
            diffuseColor.rgb = mix(diffuseColor.rgb, dead, 0.8 * hs);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.55, 0.42, 0.52), blotch * 0.65 * hs);
            float vw = abs(sin(hp.x * 0.09 + sin(hp.y * 0.05) * 2.4 + hp.z * 0.07));
            float veins = (1.0 - smoothstep(0.03, 0.11, vw)) * smoothstep(0.35, 0.85, sin(hp.y * 0.013 + hp.x * 0.01) * 0.5 + 0.5);
            diffuseColor.rgb *= 1.0 - veins * 0.32 * hs * detailFade;
            heritageInk = vec4(diffuseColor.rgb, 0.45 * hs);
          } else if (uHeritage.x < 2.5) {
            // Bark: furrowed plates running down the body and limbs, split by
            // short cross cracks; the face keeps its skin with a green cast.
            float along = (hp.x + hp.z) * 0.11 + sin(hp.y * 0.021) * 2.4 + sin(hp.y * 0.067 + hp.x * 0.03) * 0.5;
            float furrow = 1.0 - smoothstep(0.0, 0.32, abs(sin(along)));
            float crack = (1.0 - smoothstep(0.0, 0.1, abs(sin(hp.y * 0.045 + sin(along * 0.5) * 1.4)))) * smoothstep(0.55, 0.8, sin(along * 0.5 + 1.3));
            vec3 barkCol = mix(vec3(0.3, 0.2, 0.12), vec3(0.28, 0.32, 0.15), 0.5 + 0.5 * sin(hp.y * 0.009 + hp.x * 0.004)) * (0.6 + lum * 0.5);
            float body = hs * (1.0 - headward);
            diffuseColor.rgb = mix(diffuseColor.rgb, barkCol, 0.85 * body);
            diffuseColor.rgb *= 1.0 - (furrow * 0.5 + crack * 0.4) * body * mix(0.35, 1.0, detailFade);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.82, 1.0, 0.74), 0.6 * hs * headward);
            heritageInk = vec4(diffuseColor.rgb, 0.75 * body);
          } else if (uHeritage.x < 3.5) {
            // Fungal: an ochre-lilac cast with pale raised spots like a cap.
            vec3 c = hp * 0.028;
            vec3 ci = floor(c);
            float h = fract(sin(dot(ci, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
            float spot = (1.0 - smoothstep(0.1 + 0.12 * h, 0.2 + 0.14 * h, length(fract(c) - 0.5))) * step(0.58, h);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.92, 0.78, 0.84), 0.7 * hs);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.96, 0.92, 0.82), spot * 0.85 * hs * detailFade);
          } else {
            // Pallor: bloodless, cool and slightly translucent-looking.
            vec3 pale = vec3(lum) * vec3(0.95, 0.97, 1.04) * 1.12 + vec3(0.04, 0.04, 0.05);
            diffuseColor.rgb = mix(diffuseColor.rgb, pale, 0.55 * hs);
          }
        }
        if (uSweatParams.x > 0.01) {
          vec3 swP = vSkinRest * (110.0 / max(0.4, uSweatParams.y));
          float beadField = sdCells(swP.xy + vec2(swP.z * 0.7, 0.0), 0.34 * clamp(uSweatParams.x, 0.15, 1.0), 0.18);
          sweatBead = beadField * uSweatParams.x;
          diffuseColor.rgb *= 1.0 - 0.08 * uSweatParams.x;
        }
        if (uBioVeinParams.x > 0.01) {
          vec3 vp = vSkinRest * 42.0;
          float vWave = abs(sin(vp.x * 1.9 + sin(vp.y * 1.4) * 2.1 + vp.z * 1.3));
          float veinNet = (1.0 - smoothstep(0.015, 0.065, vWave)) * smoothstep(0.2, 0.9, sin(vp.y * 0.65) * 0.5 + 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, uBioVeinParams.yzw, clamp(veinNet * uBioVeinParams.x * 0.65, 0.0, 0.85));
        }
        #endif
        // Keep an authored pigment through both the physical and illustrated
        // finish passes. Texture, specular, roughness and emission still apply.
        float pigmentWeight = uModPigment.x;
        #ifdef STUDIO_CAVITY
        pigmentWeight = mix(uModPigment.x, uModPigment.y, clamp(vPortDepth, 0.0, 1.0));
        #endif
        if (uModMaterialStyle > 0.5) {
          vec3 pigmentBase = diffuseColor.rgb;
          if (uModMaterialStyle < 1.5 || uModMaterialStyle > 6.5) {
            // Bionic chrome / iris metallic alloy
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.80, 0.86), 0.65);
          } else if (uModMaterialStyle < 2.5) {
            // Bionic synthetic polymer + subtle seam accent
            float gridBand = smoothstep(0.92, 0.99, abs(sin(vSkinRest.y * 140.0)));
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.22, 0.24, 0.28), uModEmissiveColor, gridBand * 0.55), 0.45);
          } else if (uModMaterialStyle < 3.5) {
            // Bioluminescent organic sheen
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, uModEmissiveColor, 0.42), 0.55);
          } else if (uModMaterialStyle > 4.5 && uModMaterialStyle < 5.5) {
            // Chitin gloss: deep iridescent carapace tint with subtle segmented sheen
            float carapBand = 0.5 + 0.5 * sin(vSkinRest.y * 95.0);
            diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.66, 0.62, 0.72), uModEmissiveColor * 0.48, 0.18 + 0.14 * carapBand);
          } else if (uModMaterialStyle >= 5.5 && uModMaterialStyle <= 6.5) {
            // Crystalline: faceted prismatic glow blend
            float facet = abs(sin(vSkinRest.x * 160.0 + vSkinRest.y * 110.0));
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.72, 0.88, 0.98), uModEmissiveColor, 0.62), 0.48 + 0.20 * facet);
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, pigmentBase, pigmentWeight);
        }
        ${skinInk}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor *= 1.0 - 0.09 * skinTaut;
        roughnessFactor = clamp(roughnessFactor + poreSample.y, 0.44, 0.94);
        roughnessFactor = mix(roughnessFactor, 0.88, uPainterly * 0.52);
        roughnessFactor = mix(roughnessFactor, nailRoughness, plate);
        float effWetRough = clamp(max(fluidWet, fluidThick), 0.0, 1.0);
        if (effWetRough > 0.01) {
          roughnessFactor = mix(roughnessFactor, mix(0.12, 0.22, fluidThick * fluidOpac), effWetRough);
        }
        if (uSweatParams.x > 0.01) {
          roughnessFactor = mix(roughnessFactor, clamp(uSweatParams.z, 0.08, 0.36), clamp(uSweatParams.x * 0.78 + sweatBead * 0.45, 0.0, 1.0));
        }
        if (uSurfaceMedium > 2.5 && uSurfaceMedium < 3.5) roughnessFactor = mix(roughnessFactor, 0.16, 0.78);
        else if (uSurfaceMedium > 5.5 && uSurfaceMedium < 6.5) roughnessFactor = mix(roughnessFactor, 0.08, 0.88);
        else if (uSurfaceMedium > 1.5 && uSurfaceMedium < 2.5) roughnessFactor = mix(roughnessFactor, 0.32, 0.62);
        if (uModMaterialStyle > 0.5) {
          if (uModMaterialStyle < 1.5 || uModMaterialStyle > 6.5) roughnessFactor = mix(roughnessFactor, 0.14, 0.72);
          else if (uModMaterialStyle < 2.5) roughnessFactor = mix(roughnessFactor, 0.26, 0.72);
          else if (uModMaterialStyle > 4.5 && uModMaterialStyle < 5.5) roughnessFactor = mix(roughnessFactor, 0.16, 0.75);
          else if (uModMaterialStyle >= 5.5 && uModMaterialStyle <= 6.5) roughnessFactor = mix(roughnessFactor, 0.10, 0.80);
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        float wh = poreSample.x * 0.001;
        bool skinBump = skinBunch > 0.01;
        if (skinBump) {
          // Fine wrinkles where skin bunches: a bind-space ridge pattern.
          vec3 wp = vSkinRest * 1000.0;
          float wr = sin(wp.y * 0.92 + sin(wp.x * 0.37) * 1.7 + wp.z * 0.21) * 0.6 + sin(wp.x * 0.61 - wp.z * 0.53) * 0.4;
          wh += wr * skinBunch * 0.00028;
        }
        #ifdef STUDIO_CAVITY
        // Organic mucosal rugae micro-relief inside cavities.
        vec3 cp = vSkinRest * 1000.0;
        float rugaMicro = sin(cp.y * 1.25 + sin(cp.x * 0.28 + cp.z * 0.22) * 1.9) * 0.00011;
        wh += rugaMicro * smoothstep(0.05, 0.25, vPortDepth);
        #endif
        // Region micro-relief (T-2527), two slots: pattern + 8 × channel, amplitude in mm. Low samples slot A only
        // (uReliefSlots, T-2531); the branch is on a uniform, so control flow stays uniform for the derivatives.
        float relief = regionRelief(vRegionDetail);
        if (uReliefSlots > 1.5) relief += regionRelief(vRegionDetail2);
        wh += relief * 0.001 * uDetailScale;
        if (fluidThick > 0.01) {
          // Meniscus surface height for raised viscous droplets & rivulet edges.
          wh += fluidThick * 0.00038;
        }
        if (sweatBead > 0.02) {
          wh += sweatBead * 0.00024;
        }
        #ifndef STUDIO_CAVITY
        if (uSurfaceMedium > 1.5 && uSurfaceMedium < 2.5) {
          vec3 sp = vSkinRest * 1000.0 / max(2.5, uScaleChitinParams.y);
          float row = floor(sp.y);
          vec2 cell = fract(vec2(sp.x + mod(row, 2.0) * 0.5, sp.y)) - 0.5;
          wh += (1.0 - smoothstep(0.18, 0.50, length(cell))) * 0.00035 * max(0.45, uScaleChitinParams.x);
        }
        #endif
        wh *= mix(1.0, 0.16, uFlat2D);
        // Adjacent fragments can disagree about coverage. Derivatives inside
        // a varying branch are undefined at precisely that boundary.
        vec3 dpdx = dFdx(-vViewPosition);
        vec3 dpdy = dFdy(-vViewPosition);
        float dhx = dFdx(wh);
        float dhy = dFdy(wh);
        if (abs(dhx) + abs(dhy) > 0.0) {
          vec3 r1 = cross(dpdy, normal);
          vec3 r2 = cross(normal, dpdx);
          float det = dot(dpdx, r1);
          vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
          if (abs(det) > 1e-14) normal = normalize(abs(det) * normal - grad);
        }
        #ifndef STUDIO_CAVITY
        // Designed shading: shade the simple volume instead of every polygon (front faces; a back face keeps its own).
        float designAmt = uFlat2D > 0.5 ? uFlatDesign : uDesign3D;
        if (designAmt > 0.0 && gl_FrontFacing) {
          float spW = length(vShadeProxy.xyz);
          if (spW > 1e-3) normal = normalize(mix(normal, vShadeProxy.xyz / spW, clamp(designAmt * spW, 0.0, 1.0)));
        }
        #endif`,
      )
      .replace(
        '#include <common>',
        `#include <common>
        varying vec4 vRegionTint;
        #ifdef STUDIO_CAVITY
        varying float vPortDepth;
        #endif
        #if !defined(STUDIO_CAVITY) && !defined(STUDIO_APPENDAGE)
        varying vec4 vNailBed;
        varying vec4 vFlatFaceMask;
        #endif
        #ifndef STUDIO_CAVITY
        varying vec4 vShadeProxy;
        #endif
        uniform float uDesign3D;
        uniform float uDesignThresh;
        uniform float uDesignCore;
        uniform float uDesignCoreGap;
        uniform vec3 uDesignShadow;
        uniform vec3 uDesignCoreShadow;
        uniform vec3 uDesignKey;
        uniform float uFlatDesign;
        uniform float uFlatDesignCore;
        uniform float uFlatDesignCoreGap;
        uniform vec3 uFlatDesignCoreShade;
        uniform float uFlatDesignThresh;
        ${DESIGNED_SHADE_GLSL}
        uniform vec3 uSubsurfaceColor;
        uniform vec3 uShadowColor;
        uniform vec3 uRimColor;
        uniform float uSssStrength;
        uniform float uCelMix;
        uniform float uPainterly;
        uniform float uIllustrated;
        uniform float uRealism;
        uniform float uPoreStrength;
        uniform float uSkinBaseLum;
        uniform float uRimStrength;
        uniform float uFlushStrength;
        uniform vec3 uFlushColor;
        ${linerUniforms}
        uniform vec4 uCheekFrame;
        uniform vec4 uBodyPattern;
        // Heritage signature: x kind (1 decay, 2 bark, 3 fungal, 4 pallor), y strength,
        // z rest height near the mouth (m), w 1/body scale.
        uniform vec4 uHeritage;
        uniform vec3 uBodyPigment;
        #ifdef SKIN_MARK_ROWS
        uniform vec4 uSkinMarks[SKIN_MARK_ROWS];
        #endif
        uniform float uCheekInk;
        uniform vec4 uFingerFinish;
        uniform vec4 uToeFinish;
        uniform float uPulseMod;
        varying vec2 vSkinStretch;
        varying vec3 vSkinRest;
        #ifndef STUDIO_CAVITY
        varying vec3 vSkinRestNorm;
        varying vec4 vRegionDisc;
        varying vec4 vRegionDiscColor;
        #endif
        varying vec4 vRegionDetail;
        varying vec4 vRegionDetail2;
        varying vec4 vRegionTintDyn;
        uniform float uDetailChannels[${SURFACE_CHANNEL_COUNT}];
        uniform vec4 uTintChannels[${SURFACE_CHANNEL_COUNT}];
        uniform float uWetnessChannels[${SURFACE_CHANNEL_COUNT}];
        uniform sampler2D uFluidMap;
        uniform float uFluidEnabled;
        uniform vec4 uFluidPalette[8];
        uniform float uCavityLight;
        uniform float uCavityAperture;
        uniform float uSurfaceMedium;
        uniform vec4 uSlimeParams;
        uniform vec4 uSweatParams;
        uniform vec4 uBioVeinParams;
        uniform vec4 uScaleChitinParams;
        uniform float uMaterialWetness;
        uniform float uWetnessChannelIdx;
        uniform float uModMaterialStyle;
        uniform vec3 uModEmissiveColor;
        uniform float uModEmissiveStrength;
        uniform vec2 uModPigment;
        uniform float uModMetallic;
        uniform float uDetailScale;
        uniform float uReliefSlots;
        uniform float uReliefAA;
        uniform float uFlat2D;
        uniform float uFlatCelMix;
        uniform vec3 uFlatInkColor;
        uniform float uFlatWarmth;
        uniform float uFlatGrazingInk;
        uniform float uFlatMode;
        uniform float uFlatTheme;
        uniform float uFlatFaceFlatten;
        uniform vec3 uFlatShadowTint;
        #define SKIN_CHANNELS ${SURFACE_CHANNEL_COUNT}
        ${SKIN_DETAIL_GLSL}`,
      )
      .replace(
        '#include <tonemapping_fragment>',
        `
        if (uFlat2D > 0.5) {
          vec3 fNorm = normalize(normal);
          #if !defined(STUDIO_CAVITY) && !defined(STUDIO_APPENDAGE)
          if (vFlatFaceMask.x > 0.001 && uFlatFaceFlatten > 0.001) {
            if (dot(vShadeProxy.xyz, vShadeProxy.xyz) > 1e-8) fNorm = normalize(mix(fNorm, normalize(vShadeProxy.xyz), clamp(vFlatFaceMask.x * uFlatFaceFlatten, 0.0, 0.96)));
          }
          #endif
          vec3 fView = normalize(vViewPosition);
          float fNdv = clamp(dot(fNorm, fView), 0.0, 1.0);
          float fTaut = clamp(vSkinStretch.x, 0.0, 1.0);
          float fPress = clamp(vSkinStretch.y, 0.0, 1.0);
          vec3 baseSkin = diffuseColor.rgb;
          float modDamp = 1.0 - step(0.5, uModMaterialStyle) * 0.85;
          float flatFlush = clamp(uFlushStrength * (0.28 + 0.36 * fPress + 0.22 * fTaut) + uPulseMod * 0.04 + fPress * 0.08, 0.0, 0.42) * modDamp;
          baseSkin = mix(baseSkin, mix(baseSkin, uFlushColor, 0.44), flatFlush);
          if (uModMaterialStyle > 0.5) {
            vec3 flatPigment = baseSkin;
            if (uModMaterialStyle < 1.5 || uModMaterialStyle > 6.5) {
              baseSkin = mix(baseSkin, vec3(0.76, 0.82, 0.88), 0.72);
            } else if (uModMaterialStyle < 2.5) {
              float gridBand = smoothstep(0.92, 0.99, abs(sin(vSkinRest.y * 140.0)));
              baseSkin = mix(baseSkin, mix(vec3(0.22, 0.25, 0.30), uModEmissiveColor, gridBand * 0.65), 0.55);
            } else if (uModMaterialStyle > 4.5 && uModMaterialStyle < 5.5) {
              baseSkin = mix(baseSkin * vec3(0.68, 0.62, 0.74), uModEmissiveColor * 0.48, 0.24);
            } else if (uModMaterialStyle >= 5.5 && uModMaterialStyle <= 6.5) {
              baseSkin = mix(baseSkin, mix(vec3(0.74, 0.90, 1.0), uModEmissiveColor, 0.62), 0.58);
            } else {
              baseSkin = mix(baseSkin, mix(baseSkin, uModEmissiveColor, 0.48), 0.58);
            }
            baseSkin = mix(baseSkin, flatPigment, pigmentWeight);
          }

          float isCelMode = 1.0 - step(0.5, uFlatMode);
          float isDrawnMode = step(0.5, uFlatMode) * step(uFlatMode, 1.5);
          float isComicMode = step(1.5, uFlatMode) * step(uFlatMode, 2.5);
          float isWaterMode = step(2.5, uFlatMode) * step(uFlatMode, 3.5);
          float isRetroPixelMode = step(3.5, uFlatMode) * step(uFlatMode, 4.5);
          float isModernPixelMode = step(4.5, uFlatMode);
          float comicAmt = max(isComicMode, isCelMode * (1.0 - step(0.5, abs(uFlatTheme - 2.0))) * 0.58);
          float waterAmt = max(isWaterMode, isCelMode * (1.0 - step(0.5, abs(uFlatTheme - 3.0))) * 0.88);
          float photoAmt = isCelMode * (1.0 - step(0.5, abs(uFlatTheme - 4.0)));

          float fThresh = mix(0.0, 0.08, isDrawnMode);
          float effFlatCel = max(uCelMix * (1.0 - max(waterAmt, photoAmt)), uFlatCelMix);
          float fCut = mix(0.11, 0.022, clamp(effFlatCel, 0.0, 1.0));
          fCut = mix(fCut, 0.014, max(isComicMode, isRetroPixelMode));
          fCut = mix(fCut, 0.010, isDrawnMode);
          fCut = mix(fCut, 0.032, isModernPixelMode);
          fCut = mix(fCut, 0.36, clamp(max(waterAmt, photoAmt), 0.0, 1.0));
          float fNdl = dot(fNorm, normalize(vec3(-0.38, 0.72, 0.58)));
          float fLitMask = smoothstep(fThresh - fCut, fThresh + fCut, fNdl);
          float fAboveCore = 1.0;
          float fDesign = uFlatDesign;
          if (fDesign > 0.0) {
            float fBias = 0.0;
            #ifndef STUDIO_CAVITY
            fBias = vShadeProxy.w;
            #endif
            // Hard, pixel-wide edge in the cel and drawn looks; the other looks keep their own softness.
            float fEdge = fCut * mix(1.0 - fDesign, 1.0, step(0.5, max(isComicMode, max(isWaterMode, step(3.5, uFlatMode)))));
            vec2 fdt = designedTone(fNorm, fBias * fDesign, designedKeyView(uDesignKey), mix(fThresh, uFlatDesignThresh, fDesign), uFlatDesignCoreGap, fEdge);
            fLitMask = fdt.x;
            fAboveCore = mix(1.0, fdt.y, uFlatDesignCore * fDesign);
          }
          float flatRegionTint = clamp(1.0 - vRegionTint.w, 0.0, 1.0);

          vec3 coolAnimeSh = mix(baseSkin * uFlatShadowTint, max(uShadowColor * 1.08, baseSkin * mix(vec3(0.76, 0.64, 0.72), vec3(0.52, 0.58, 0.68), 1.0 - modDamp)), 0.34);
          vec3 warmTintSh = mix(baseSkin * vec3(0.76, 0.56, 0.62), coolAnimeSh, 1.0 - modDamp);
          vec3 animeShadow = mix(coolAnimeSh, warmTintSh, flatRegionTint * 0.75 * modDamp);
          vec3 animeLit = baseSkin * mix(1.04, 1.015, isDrawnMode);
          float termEdge = exp(-pow((fNdl - fThresh) / max(fCut * 2.1, 0.045), 2.0));
          vec3 warmTerm = mix(uSubsurfaceColor * 1.16, baseSkin * vec3(1.08, 0.78, 0.70), 0.55);
          vec3 flatSkin = mix(animeShadow, animeLit, fLitMask);
          flatSkin = mix(animeShadow * uFlatDesignCoreShade, flatSkin, fAboveCore);
          if (flatRegionTint > 0.12) {
            float foldCrease = smoothstep(0.32, 0.02, fNdv) * flatRegionTint * 0.22 * modDamp;
            flatSkin = mix(flatSkin, warmTintSh * 0.92, foldCrease);
          }
        if (uModMaterialStyle > 0.5) {
            vec3 mHalf = normalize(normalize(vec3(-0.34, 0.58, 0.74)) + fView);
            float mSpec = smoothstep(0.76, 0.92, max(0.0, dot(fNorm, mHalf)));
            flatSkin += mix(vec3(0.95, 0.98, 1.0), uModEmissiveColor, 0.35) * (mSpec * (uModMaterialStyle < 1.5 ? 0.55 : 0.32));
          }
          if (isModernPixelMode > 0.5) {
            float midStep = smoothstep(-0.30, -0.22, fNdl);
            vec3 deepPix = animeShadow * 0.86;
            vec3 midPix = mix(animeShadow, animeLit, 0.42);
            flatSkin = mix(mix(deepPix, midPix, midStep), animeLit, fLitMask);
          }
          flatSkin = mix(flatSkin, max(flatSkin, warmTerm), termEdge * clamp(uFlatWarmth * 1.5, 0.0, 0.42) * mix(1.0, 0.35, isDrawnMode) * (1.0 - comicAmt * 0.65) * modDamp * (1.0 - fDesign));

          if (comicAmt > 0.05) {
            vec2 hCell = fract(mat2(0.7071, -0.7071, 0.7071, 0.7071) * (gl_FragCoord.xy / mix(7.4, 6.2, comicAmt))) - 0.5;
            float hDot = 1.0 - smoothstep(0.29, 0.39, length(hCell));
            float shBand = (1.0 - fLitMask * 0.82) * smoothstep(-0.56, fThresh + 0.16, fNdl);
            flatSkin = mix(flatSkin, mix(flatSkin * 0.52, uFlatInkColor, 0.56), hDot * shBand * comicAmt * 0.92);
            float coreInk = 1.0 - smoothstep(-0.50, -0.34, fNdl);
            flatSkin = mix(flatSkin, mix(animeShadow * 0.68, uFlatInkColor, 0.42), coreInk * comicAmt * 0.64);
          }

          if (waterAmt > 0.05) {
            float paperNoise = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
            float paperWeave = sin(gl_FragCoord.x * 0.24) * sin(gl_FragCoord.y * 0.24) * 0.5 + 0.5;
            float tooth = mix(-0.04, 0.05, paperNoise * 0.55 + paperWeave * 0.45);
            flatSkin *= 1.0 + tooth * waterAmt;
            float wetEdge = exp(-pow((fNdl + 0.02) / 0.14, 2.0));
            flatSkin = mix(flatSkin, flatSkin * vec3(0.95, 0.80, 0.72), wetEdge * waterAmt * 0.35);
          }

          float fRim = smoothstep(0.70, 0.92, 1.0 - fNdv) * fLitMask;
          flatSkin += baseSkin * (fRim * mix(mix(0.08, 0.02, isDrawnMode), 0.15, isModernPixelMode) * (1.0 - 0.8 * fDesign));
          #ifndef STUDIO_CAVITY
          if (uFlatGrazingInk > 0.01) {
            float faceDamp = 1.0;
            #ifndef STUDIO_APPENDAGE
            faceDamp = 1.0 - vFlatFaceMask.x * mix(0.35, 0.88, isDrawnMode);
            #endif
            float fGraze = smoothstep(0.14, 0.02, fNdv);
            flatSkin = mix(flatSkin, uFlatInkColor, clamp(fGraze * uFlatGrazingInk * 0.52 * faceDamp * (1.0 - flatRegionTint * 0.78), 0.0, 0.26));
          }
          #endif
          // Style-matched wet specular inside 2.5D Flat-Anime (bypassing PBR discard).
          float flatWet = clamp(max(fluidWet, fluidThick), 0.0, 1.0);
          if (flatWet > 0.04) {
            vec3 fHalf = normalize(normalize(vec3(-0.34, 0.58, 0.74)) + fView);
            float fNdh = max(0.0, dot(fNorm, fHalf));
            float fSpec = smoothstep(mix(0.84, 0.90, isCelMode + isDrawnMode), 0.96, fNdh) * flatWet;
            float fEdge = smoothstep(0.55, 0.88, 1.0 - fNdv) * flatWet * 0.28;
            #ifdef STUDIO_CAVITY
            fEdge = 0.0;
            fSpec *= 0.24;
            #endif
            flatSkin += vec3(0.98, 0.99, 1.0) * (fSpec * 0.56 + fEdge);
          }
          #ifdef STUDIO_CAVITY
          float fEnc = smoothstep(0.0, 0.36, vPortDepth);
          float fDeepDepth = smoothstep(0.24, 0.96, vPortDepth);
          vec3 rimMuc = baseSkin * vec3(0.92, 0.58, 0.64) + vec3(0.06, 0.014, 0.024);
          vec3 deepMuc = vec3(0.14, 0.04, 0.08);
          vec3 cavBio = mix(rimMuc, deepMuc, fDeepDepth * 0.88);
          vec3 cavCol = uModMaterialStyle > 0.5 ? mix(baseSkin, baseSkin * 0.62, fDeepDepth * 0.72) : cavBio;
          float rugaeBand = sin(vPortDepth * 44.0 + dot(vSkinRest, vec3(22.0, 17.0, 21.0)) * 0.35);
          float rugaeMask = smoothstep(0.03, 0.20, vPortDepth) * (1.0 - smoothstep(0.65, 0.98, vPortDepth));
          float rugaeShade = (rugaeBand * 0.09 + (1.0 - fNdv) * 0.08) * rugaeMask;
          float cavFalloff2d = mix(8.8, 3.6, clamp(uCavityAperture, 0.0, 1.0));
          float cavLight2d = mix(mix(0.022, 1.0, exp(-vPortDepth * cavFalloff2d)), 1.0, clamp(uCavityLight, 0.0, 1.0));
          float colMix = uModMaterialStyle > 0.5 ? (0.45 + 0.55 * fEnc) : (0.18 + 0.72 * fEnc);
          flatSkin = mix(flatSkin, cavCol * (1.0 + rugaeShade), colMix) * cavLight2d;
          #endif
          if (uModEmissiveStrength > 0.01 || fluidGlow > 0.01) {
            float glowPulse = 0.78 + 0.22 * uPulseMod;
            float fresGlow = 0.45 + 0.55 * pow(1.0 - fNdv, 1.4);
            flatSkin += uModEmissiveColor * (uModEmissiveStrength * 0.24 * fresGlow * glowPulse);
            flatSkin += fluidCol * (fluidThick * fluidGlow * 0.42 * glowPulse);
          }
          gl_FragColor.rgb = flatSkin;
        }
        if (uFlat2D < 0.5) {
          vec3 nView = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
          vec3 vDir = normalize(vViewPosition);
          float ndv = clamp(dot(nView, vDir), 0.0, 1.0);
          float wrapRim = pow(1.0 - ndv, 2.2);
          float perfBoost = 1.0 + uFlushStrength * 0.65 + uPulseMod * 0.12;
          float stTaut = clamp(vSkinStretch.x, 0.0, 1.0);
          float stPress = clamp(vSkinStretch.y, 0.0, 1.0);
          // Warm hemoglobin/melanin subsurface wrap lighting (linear pre-tonemap so ACESFilmic avoids white-out clipping).
          float darkSkin = 1.0 - smoothstep(0.08, 0.34, uSkinBaseLum);
          float fairSkin = smoothstep(0.58, 0.85, uSkinBaseLum);
          float melaninSss = mix(1.08, 0.95, smoothstep(0.18, 0.72, uSkinBaseLum));
          // Artificial surfaces use the material's own reflected colour in
          // shadow. A skin-coloured cel ramp otherwise overwhelms cool finishes.
          bool syntheticSurface = (uModMaterialStyle > 0.5 && uModMaterialStyle < 2.5) || uModMaterialStyle > 6.5;
          float facePigment = 0.0;
          #if !defined(STUDIO_CAVITY) && !defined(STUDIO_APPENDAGE)
          facePigment = regionTintW * vFlatFaceMask.x;
          #endif
          // A cool pigment needs its own shadow hue on skin. Otherwise the
          // warm body ramp paints a red stripe through the shaded region.
          #if !defined(STUDIO_CAVITY) && !defined(STUDIO_APPENDAGE)
          float coolPigment = smoothstep(0.0, 0.08, max(vRegionTint.g, vRegionTint.b) - vRegionTint.r);
          facePigment = max(facePigment, coolPigment * regionTintW);
          #endif
          #ifndef STUDIO_CAVITY
          // Local painted appendages may share the body's warm lighting ramp.
          // Keep the reflected hue tied to the authored surface through shadows.
          facePigment = max(facePigment, pigmentWeight * regionTintW);
          #endif
          // A dark tattoo must retain the chosen hue through the warm cel ramp.
          // Use the composite albedo to preserve overlapping marks.
          vec3 reflectedPigment = vRegionTint.rgb;
          float rimMask = 1.0 - regionTintW * 0.85;
          #ifdef SKIN_MARK_ROWS
          facePigment = max(facePigment, tattooWeight);
          reflectedPigment = mix(reflectedPigment, diffuseColor.rgb, tattooWeight);
          rimMask *= 1.0 - tattooWeight;
          // Composite a soft channel edge once. Mixing with an unused
          // region tint and then applying coverage twice creates a gray halo.
          if (channelWeight > 0.0) {
            facePigment = mix(facePigment, 1.0, channelWeight);
            reflectedPigment = mix(reflectedPigment, diffuseColor.rgb, channelWeight / facePigment);
            rimMask *= 1.0 - channelWeight;
          }
          #endif
          #ifndef STUDIO_CAVITY
          if (!syntheticSurface) gl_FragColor.rgb += uSubsurfaceColor * (wrapRim * uSssStrength * 0.24 * perfBoost * melaninSss * rimMask);
          if (!syntheticSurface) gl_FragColor.rgb += uSubsurfaceColor * (stTaut * uSssStrength * 0.12 * melaninSss * rimMask);
          if (!syntheticSurface && darkSkin > 0.01) {
            // Preserve sculpted dynamic range on deep-melanin skin with warm key-facing sheen and rim lift.
            vec3 darkKeyDir = normalize(vec3(-0.36, 0.52, 0.77));
            float darkKey = clamp(dot(nView, darkKeyDir), 0.0, 1.0);
            vec3 darkHalf = normalize(darkKeyDir + vDir);
            float darkSpec = pow(max(dot(nView, darkHalf), 0.0), 14.0);
            vec3 darkLift = vec3(0.46, 0.34, 0.24) * (darkKey * 0.24 + darkSpec * 0.42 + wrapRim * 0.26) * darkSkin * rimMask;
            // Only the skin itself: brows, moles and tattoos on it stay as dark as they are.
            float ownTone = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)) / max(uSkinBaseLum, 0.01);
            gl_FragColor.rgb += darkLift * mix(1.0, smoothstep(0.35, 0.8, ownTone), uRealism);
          }
          #endif
          // Flush concentrates where tension and contact are high (blood pushed to the edges of a press or a stretch).
          float flushFocus = 1.0 + 1.6 * stPress + 0.6 * stTaut;
          if (!syntheticSurface) gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * 0.9 + uFlushColor * 0.20, clamp(uFlushStrength * (0.24 + 0.30 * wrapRim) * flushFocus + uPulseMod * 0.04 + stPress * 0.08, 0.0, 0.45));
          float lum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
          if (uRealism > 0.5) {
            vec3 contrasted = mix(gl_FragColor.rgb * 0.92, gl_FragColor.rgb * 1.08, smoothstep(0.16, 0.62, lum));
            gl_FragColor.rgb = mix(gl_FragColor.rgb, contrasted, 0.52);
          }
          if (uIllustrated > 0.5) {
            vec3 satBase = mix(vec3(lum), gl_FragColor.rgb, 1.14);
            float shIll = 1.0 - smoothstep(0.18, 0.46, lum);
            vec3 coolIll = satBase * vec3(0.86, 0.88, 1.06);
            vec3 warmIll = satBase * vec3(1.06, 1.02, 0.96);
            gl_FragColor.rgb = mix(warmIll, coolIll, shIll * 0.65);
          }
          if (uPainterly > 0.05) {
            vec3 bp = vSkinRest * 92.0;
            float stroke = sin(bp.x * 1.4 + sin(bp.y * 0.9) * 1.8) * 0.5 + sin(bp.y * 2.1 - bp.z * 1.3) * 0.5;
            float shadowMask = 1.0 - smoothstep(0.16, 0.56, lum);
            float litWarm = smoothstep(0.42, 0.78, lum);
            vec3 gouache = gl_FragColor.rgb * (1.0 + stroke * 0.048 * uPainterly);
            gouache = mix(gouache, max(gouache * vec3(1.02, 0.88, 0.76), uSubsurfaceColor * 1.10), 0.46 * shadowMask);
            gouache = mix(gouache, gouache * vec3(1.07, 1.03, 0.92), 0.38 * litWarm);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, gouache, uPainterly);
          }
          #ifndef STUDIO_CAVITY
          if (uCelMix > 0.05) {
            float sharpness = mix(0.14, 0.028, uCelMix);
            // The same light should cross the cel boundary on the same
            // facial plane across skin tones. Anchor the ramp to base luminance.
            // A pigmented region can be much darker than the rest of
            // the body. Follow the final pigment through the blend edge.
            float localLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
            float rampLum = mix(uSkinBaseLum, localLum, max(regionTintW, discW));
            float band = syntheticSurface ? 0.24 : clamp(0.105 + 0.38 * rampLum, 0.135, 0.38);
            float celStep = smoothstep(band - sharpness, band + sharpness, lum);
            float hiStep = smoothstep(0.56 - sharpness * 0.9, 0.56 + sharpness * 0.9, lum);
            float distanceToBand = (lum - band) / mix(0.14, 0.065, uCelMix);
            float termBand = exp(-distanceToBand * distanceToBand);
            vec3 shadowTint = syntheticSurface ? diffuseColor.rgb * vec3(0.42, 0.46, 0.52) : uShadowColor * 1.02;
            shadowTint = mix(shadowTint, diffuseColor.rgb * 0.48, facePigment);
            vec3 celShadow = mix(gl_FragColor.rgb * 0.72, shadowTint, mix(0.36, 0.52, uCelMix));
            vec3 celLit = gl_FragColor.rgb * mix(1.0, 1.04, uCelMix);
            vec3 highlight = celLit * 1.04 + vec3(0.01, 0.008, 0.006);
            // Roll off luminance together. Capping each channel separately
            // erased the bridge of the nose and bleached warm highlights.
            float highLum = dot(highlight, vec3(0.299, 0.587, 0.114));
            float knee = mix(0.42, 0.34, fairSkin);
            float capSpan = mix(0.82, 0.56, fairSkin);
            float excess = max(highLum - knee, 0.0);
            float shoulder = knee + excess / (1.0 + excess / capSpan);
            vec3 hiCap = syntheticSurface ? min(highlight, vec3(0.86))
                                          : highlight * min(1.0, shoulder / max(highLum, 0.001));
            vec3 celHi = mix(celLit, hiCap, hiStep * smoothstep(0.65, 0.96, uCelMix));
            vec3 celCol = mix(celShadow, celHi, celStep);
            if (!syntheticSurface) celCol = mix(celCol, max(celCol, uSubsurfaceColor * 1.0), termBand * mix(0.20, 0.13, uCelMix));
            gl_FragColor.rgb = mix(gl_FragColor.rgb, celCol, mix(uCelMix * 0.78, 0.92, smoothstep(0.7, 0.96, uCelMix)));
          }
          #endif
          // Designed shading in 3D (Phase 2): flat lit and shadow tones from the scene's light level, split by the
          // camera-locked key on the proxy normal, so the shadow shape is drawn rather than lit.
          float designLit = 1.0;
          #ifndef STUDIO_CAVITY
          if (uDesign3D > 0.0) {
            vec2 dTone = designedTone(normal, vShadeProxy.w * uDesign3D, designedKeyView(uDesignKey), uDesignThresh, uDesignCoreGap, 0.0);
            designLit = dTone.x;
            vec3 dLight = ambientLightColor;
            #if NUM_DIR_LIGHTS > 0
            for (int i = 0; i < NUM_DIR_LIGHTS; i++) dLight += directionalLights[i].color * 0.8;
            #endif
            #if NUM_HEMI_LIGHTS > 0
            for (int i = 0; i < NUM_HEMI_LIGHTS; i++) dLight += mix(hemisphereLights[i].groundColor, hemisphereLights[i].skyColor, 0.75);
            #endif
            #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
            dLight += ${DESIGNED_IBL_GLSL};
            #endif
            vec3 dLitCol = material.diffuseColor * RECIPROCAL_PI * dLight;
            vec3 dShadowCol = dLitCol * uDesignShadow * mix(uDesignCoreShadow, vec3(1.0), mix(1.0, dTone.y, uDesignCore));
            vec3 dCol = mix(dShadowCol, dLitCol, dTone.x) + totalEmissiveRadiance;
            float dFlush = clamp(uFlushStrength * 0.3 * flushFocus + uPulseMod * 0.04 + stPress * 0.08, 0.0, 0.45);
            dCol = mix(dCol, dCol * 0.9 + uFlushColor * 0.2 * max(dLitCol.r, 0.2), dFlush);
            if (!syntheticSurface) gl_FragColor.rgb = mix(gl_FragColor.rgb, dCol, uDesign3D);
          }
          #endif
          // Retain the local markings through warm light and shadow ramps.
          if (facePigment > 0.0) {
            float diffuseLight = 0.57 + 0.48 * max(0.0, dot(nView, normalize(vec3(-0.34, 0.58, 0.74))));
            diffuseLight = mix(diffuseLight, mix(0.66, 1.0, designLit), uDesign3D);
            // Protect the hue in shadow without painting over the highlights.
            float pigmentMix = 0.78;
            if (pigmentWeight > 0.0) {
              float specularLight = smoothstep(0.30, 0.84, lum);
              pigmentMix = mix(0.58, 0.06, specularLight);
              diffuseLight = mix(0.32, 1.10, smoothstep(0.0, 0.68, lum));
            }
            gl_FragColor.rgb = mix(gl_FragColor.rgb, reflectedPigment * diffuseLight, facePigment * pigmentMix);
          }
          #ifndef STUDIO_CAVITY
          float rimBand = smoothstep(mix(0.62, 0.46, uCelMix), 0.92, 1.0 - ndv);
          gl_FragColor.rgb += uRimColor * (rimBand * uRimStrength * 0.78 * rimMask);
          #endif
          float fluidDx = dFdx(fluidThick);
          float fluidDy = dFdy(fluidThick);
          float menEdge = clamp(length(vec2(fluidDx, fluidDy)) * 22.0, 0.0, 1.0);
          float wetAmt = clamp(max(fluidWet, fluidThick), 0.0, 1.0);
          if (wetAmt > 0.03) {
            vec3 keyDir = normalize(vec3(-0.34, 0.58, 0.74));
            vec3 hVec = normalize(keyDir + vDir);
            float ndh = max(0.0, dot(nView, hVec));
            float broadSheen = pow(ndh, 16.0) * 0.18;
            float celSpec = smoothstep(0.86, 0.93, ndh);
            float ggxSpec = pow(ndh, mix(42.0, 110.0, wetAmt)) * 0.65;
            float specVal = (broadSheen + mix(ggxSpec, celSpec * 0.72, clamp(uCelMix, 0.0, 1.0))) * wetAmt;
            float wetRim = pow(1.0 - ndv, 2.5) * wetAmt * 0.24;
            #ifdef STUDIO_CAVITY
            wetRim = 0.0;
            float specCav = mix(mix(0.022, 1.0, exp(-vPortDepth * mix(8.8, 3.6, clamp(uCavityAperture, 0.0, 1.0)))), 1.0, clamp(uCavityLight, 0.0, 1.0));
            specVal *= mix(0.18, 0.52, max(clamp(uCavityLight, 0.0, 1.0), clamp(uCavityAperture, 0.0, 1.0) * 0.7)) * specCav;
            #endif
            gl_FragColor.rgb *= 1.0 - menEdge * 0.16 * clamp(fluidThick, 0.0, 1.0);
            gl_FragColor.rgb += vec3(0.98, 0.99, 1.0) * (specVal + wetRim + menEdge * 0.20 * wetAmt);
          }
          if (uModEmissiveStrength > 0.01 || fluidGlow > 0.01) {
            float glowPulse = 0.78 + 0.22 * uPulseMod;
            float fresGlow = 0.32 + 0.68 * pow(1.0 - ndv, 1.5);
            gl_FragColor.rgb += uModEmissiveColor * (uModEmissiveStrength * 0.26 * fresGlow * glowPulse);
            gl_FragColor.rgb += fluidCol * (fluidThick * fluidGlow * 0.45 * glowPulse);
          }
          #ifndef STUDIO_CAVITY
          if (uBioVeinParams.x > 0.01) {
            vec3 vp = vSkinRest * 42.0;
            float vWave = abs(sin(vp.x * 1.9 + sin(vp.y * 1.4) * 2.1 + vp.z * 1.3));
            float veinNet = (1.0 - smoothstep(0.015, 0.065, vWave)) * smoothstep(0.2, 0.9, sin(vp.y * 0.65) * 0.5 + 0.5);
            gl_FragColor.rgb += uBioVeinParams.yzw * (veinNet * uBioVeinParams.x * (0.35 + 0.25 * uPulseMod));
          }
          if (uSweatParams.x > 0.01) {
            vec3 sKey = normalize(vec3(-0.34, 0.58, 0.74));
            float sNdh = max(0.0, dot(nView, normalize(sKey + vDir)));
            float sSpec = pow(sNdh, 96.0) * (0.38 * uSweatParams.x + 0.55 * sweatBead);
            gl_FragColor.rgb += vec3(0.96, 0.98, 1.0) * sSpec;
          }
          if (heritageInk.a > 0.0) {
            // Bark and decay keep their hue through the cel ramp: re-apply the
            // colour scaled by how lit this point is.
            vec3 lw = vec3(0.299, 0.587, 0.114);
            float litLevel = clamp(dot(gl_FragColor.rgb, lw) / max(dot(heritageInk.rgb, lw), 0.04), 0.25, 1.15);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, heritageInk.rgb * litLevel, heritageInk.a);
          }
          if ((uSurfaceMedium > 0.5 && uSurfaceMedium < 1.5) || (uSurfaceMedium > 3.5 && uSurfaceMedium < 4.5)) {
            // Fur and feathers scatter light at their tips: a soft, coat-colored
            // fringe along the silhouette instead of a hard skin edge.
            float coatRim = pow(1.0 - ndv, 2.6);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, diffuseColor.rgb * 1.06 + vec3(0.03), coatRim * 0.4);
          } else if (uSurfaceMedium > 4.5 && uSurfaceMedium < 5.5) {
            float synthRim = pow(1.0 - ndv, 2.4);
            vec3 synthHalf = normalize(normalize(vec3(-0.32, 0.62, 0.72)) + vDir);
            float synthSpec = pow(max(0.0, dot(nView, synthHalf)), 56.0);
            gl_FragColor.rgb = gl_FragColor.rgb * 0.92 + vec3(0.55, 0.64, 0.76) * (0.18 * synthSpec + 0.08 * synthRim);
          } else if (uSurfaceMedium > 5.5 && uSurfaceMedium < 6.5 && uSlimeParams.x < 0.98) {
            float gelFres = pow(1.0 - ndv, 1.8);
            vec3 edgeColor = uSlimeParams.w > 0.75 ? vec3(0.93,0.23,0.6) : vec3(0.06,0.68,0.94);
            gl_FragColor.rgb += edgeColor * (0.12 + gelFres * 0.45);
            gl_FragColor.a = clamp(mix(uSlimeParams.x, min(0.95, uSlimeParams.x + 0.28), gelFres), 0.28, 1.0);
          }
          #endif
          #ifdef STUDIO_CAVITY
          float cavFalloff = mix(8.8, 3.6, clamp(uCavityAperture, 0.0, 1.0));
          float deepFoldAO = mix(1.0, mix(0.42, 1.0, ndv), smoothstep(0.08, 0.48, vPortDepth));
          float naturalCav = mix(0.022, 1.0, exp(-vPortDepth * cavFalloff)) * deepFoldAO;
          float cavLight = mix(naturalCav, 1.0, clamp(uCavityLight, 0.0, 1.0));
          float enclosure = smoothstep(0.02, 0.38, vPortDepth);
          vec3 mucosaBase = max(diffuseColor.rgb, vec3(0.0));
          vec3 bounce = uModMaterialStyle > 0.5 ? mucosaBase * 0.28 : mucosaBase * vec3(0.55, 0.30, 0.34);
          vec3 litInterior = mix(gl_FragColor.rgb, gl_FragColor.rgb * 0.62 + bounce * 0.16, enclosure * 0.65);
          gl_FragColor.rgb = litInterior * cavLight;
          if (uModEmissiveStrength > 0.01) {
            gl_FragColor.rgb += uModEmissiveColor * (uModEmissiveStrength * 0.24 * (0.4 + 0.6 * vPortDepth) * (1.0 - cavLight));
          }
          #endif
        }
        // Skin follows the chosen complexion. Use the same finish on cel
        // and shaded bodies without overriding independently finished parts.
        #ifndef STUDIO_CAVITY
        if (uSurfaceMedium > 6.5 && uModMaterialStyle < 0.5) {
          ${studioFinish}
        }
        #endif
        ${linerFragment}
        #include <tonemapping_fragment>`,
      );
  };
  mat.customProgramCacheKey = () =>
    `universal-skin-v26-${mat.defines?.STUDIO_CAVITY ? 'cav' : mat.defines?.STUDIO_APPENDAGE ? 'app' : 'body'}-${profile.renderStyleId ?? profile.theme}-${celMix.toFixed(2)}-${painterly.toFixed(2)}`;
}

function makeProceduralTexture(
  w: number,
  h: number,
  fallbackHex: string,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeat = 1,
  linear = false,
): THREE.Texture {
  if (typeof document === 'undefined') {
    const rgb = hexToRgb(fallbackHex);
    const dt = new THREE.DataTexture(new Uint8Array([rgb.r, rgb.g, rgb.b, 255]), 1, 1, THREE.RGBAFormat);
    dt.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    dt.needsUpdate = true;
    return dt;
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Create a bold style-adaptive skin material using both painted albedo & per-zone roughness maps.
 * Distinct shader pipelines transform lighting between Editorial Realism, Painterly Cozy, Illustrated,
 * Semi-Realistic Anime, and Soft Anime Cel while keeping anatomical lighting cohesive.
 */
export function createUniversalSkinMaterial(
  skinMap: THREE.Texture,
  roughnessMap: THREE.Texture,
  ramps: CharacterRamps,
  render: ArtStyleRender,
  profile: RigStyleProfile,
  bumpMap?: THREE.Texture,
  /** Share another skin material's flush/pulse uniforms so both blush together. */
  perfusionUniforms?: SkinPerfusionUniforms,
): THREE.MeshStandardMaterial {
  const lighting = resolveStudioLighting(render);
  const bumpScale =
    profile.theme === 'editorial-realism'
      ? 0.0022
      : profile.theme === 'semi-realistic-illustrated'
        ? 0.001
        : profile.theme === 'painterly-cozy'
          ? 0.0008
          : 0.0002;
  const mat = new THREE.MeshStandardMaterial({
    map: skinMap,
    roughnessMap,
    ...(bumpMap ? { bumpMap, bumpScale } : {}),
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: lighting.envIntensity,
    side: THREE.FrontSide,
  });

  attachUniversalSkinShader(
    mat,
    ramps,
    render,
    profile,
    perfusionUniforms ?? {
      uFlushStrength: { value: 0.15 },
      uFlushColor: { value: new THREE.Color('#d64550') },
      uPulseMod: { value: 0.35 },
    },
  );
  return mat;
}

export interface MatchingSkinMaterialOptions {
  ramps: CharacterRamps;
  render: ArtStyleRender;
  profile: RigStyleProfile;
  perfusionUniforms?: SkinPerfusionUniforms;
  baseColorOverride?: string;
  tintHex?: string;
  tintMix?: number;
  roughness?: number;
  clearcoat?: number;
  materialWetness?: number;
  modStyle?: ModSurfaceMaterialStyle;
  emissiveHex?: string;
  emissiveStrength?: number;
  side?: THREE.Side;
  vertexColors?: boolean;
  featherAlpha?: number;
  /** When true with vertexColors, use ramps.skin.base as material.color so vertex color (1,1,1) matches torso skin identically. */
  relativeToSkin?: boolean;
}

export function createMatchingSkinMaterial(opts: MatchingSkinMaterialOptions): THREE.MeshPhysicalMaterial {
  const lighting = resolveStudioLighting(opts.render);
  const useVertexColors = opts.vertexColors ?? false;
  const tintMix = clamp(opts.tintMix ?? 0, 0, 1);
  // Avoid Three.js multiplying material.color * vertexColor when vertex colors encode direct skin hues.
  const baseHex =
    opts.baseColorOverride ??
    (opts.relativeToSkin ? opts.ramps.skin.base : useVertexColors && opts.tintMix === undefined ? '#ffffff' : opts.ramps.skin.base);
  const color = new THREE.Color(baseHex);
  if (opts.tintHex && tintMix > 0) color.lerp(new THREE.Color(opts.tintHex), tintMix);
  const featherAlpha = clamp(opts.featherAlpha ?? 1, 0, 1);
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    roughness: opts.roughness ?? 0.62,
    metalness: opts.modStyle === 'bionic-chrome' ? 0.65 : 0,
    clearcoat: opts.clearcoat ?? 0,
    clearcoatRoughness: 0.44,
    envMapIntensity: lighting.envIntensity,
    side: opts.side ?? THREE.FrontSide,
    vertexColors: useVertexColors,
    transparent: featherAlpha < 1,
    opacity: featherAlpha,
    depthWrite: featherAlpha >= 0.98,
  });
  mat.defines = { ...(mat.defines ?? {}), STUDIO_APPENDAGE: 1 };
  attachUniversalSkinShader(
    mat,
    opts.ramps,
    opts.render,
    opts.profile,
    opts.perfusionUniforms ?? {
      uFlushStrength: { value: 0.15 },
      uFlushColor: { value: new THREE.Color('#d64550') },
      uPulseMod: { value: 0.35 },
    },
  );
  if (opts.materialWetness !== undefined) setSkinMaterialWetness(mat, opts.materialWetness);
  if (opts.modStyle !== undefined || opts.emissiveHex !== undefined || opts.emissiveStrength !== undefined) {
    setSkinMaterialModStyle(mat, {
      style: opts.modStyle,
      emissiveHex: opts.emissiveHex,
      emissiveStrength: opts.emissiveStrength,
    });
  }
  return mat;
}

/** Paint a 512x512 style-adapted realistic eyeball texture centered at (0.5, 0.5). */
export function paintUniversalEyeCanvas(
  canvas: HTMLCanvasElement,
  ramps: CharacterRamps,
  render: ArtStyleRender,
  profile: RigStyleProfile,
  pupilScale = 1.0,
  faceArchetype?: string,
  eyePattern?: string,
  shape?: string,
): HTMLCanvasElement {
  const S = 512;
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const cx = S * 0.5;
  const cy = S * 0.5;
  const maxR = S * 0.5;
  const arch = resolveEffectiveFaceArchetype(faceArchetype, profile);
  const isCel = profile.theme === 'soft-anime-cel' || profile.theme === 'semi-realistic-anime' || arch === 'soft-moe' || arch === 'classic-90s';
  const isPainterly = profile.theme === 'painterly-cozy';
  const realEye = arch === 'realistic';

  // 1. Creamy off-white sclera (or dark/iridescent sclera for genetic/chimera variants) + peripheral warmth
  const darkSclera = eyePattern === 'camera' || eyePattern === 'dark-sclera' || eyePattern === 'faceted-insect';
  const scleraGrad = ctx.createRadialGradient(cx, cy, maxR * 0.25, cx, cy, maxR);
  scleraGrad.addColorStop(0, darkSclera ? '#1a1c26' : isCel ? '#fbf8f4' : '#f3ede7');
  scleraGrad.addColorStop(0.68, darkSclera ? '#12131a' : isCel ? '#f2ece6' : '#e9e0d8');
  scleraGrad.addColorStop(1, darkSclera ? '#090a0f' : '#d1b5ae');
  ctx.fillStyle = scleraGrad;
  ctx.fillRect(0, 0, S, S);

  if (arch === 'realistic' && profile.theme === 'editorial-realism') {
    ctx.save();
    ctx.globalAlpha = 0.08;
    ctx.strokeStyle = '#c87e7e';
    ctx.lineWidth = 1.1;
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2 + 0.18;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * maxR * 0.96, cy + Math.sin(ang) * maxR * 0.96);
      ctx.quadraticCurveTo(
        cx + Math.cos(ang + 0.08) * maxR * 0.78,
        cy + Math.sin(ang + 0.08) * maxR * 0.78,
        cx + Math.cos(ang - 0.05) * maxR * 0.62,
        cy + Math.sin(ang - 0.05) * maxR * 0.62,
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  const archIrisMult = arch === 'soft-moe' ? 1.12 : arch === 'classic-90s' ? 1.06 : arch === 'sharp-cool' ? 0.92 : arch === 'realistic' ? 0.9 : 1.0;
  const irisR = maxR * clamp(profile.irisRadiusRatio * archIrisMult, 0.34, 0.62);
  const irisRx = irisR * (shape === 'oval' ? 0.68 : shape === 'wide' ? 1.15 : shape === 'round' ? 1 : arch === 'classic-90s' ? 0.88 : 1);
  const irisRy =
    irisR *
    (shape === 'wide' ? 0.64 : shape === 'oval' ? 1.18 : shape === 'round' ? 1 : arch === 'classic-90s' ? 1.12 : arch === 'soft-moe' ? 1.05 : 1);
  const pupilR =
    irisR *
    (realEye ? 0.42 : lerp(0.34, 0.42, profile.stylization)) *
    (arch === 'sharp-cool' ? 0.88 : arch === 'soft-moe' ? 1.06 : 1.0) *
    clamp(pupilScale, 0.85, 1.24);

  // 2. Layered Iris
  ctx.save();
  ctx.beginPath();
  if (shape === 'diamond') {
    ctx.moveTo(cx, cy - irisRy * 1.16);
    ctx.lineTo(cx + irisRx * 1.12, cy);
    ctx.lineTo(cx, cy + irisRy * 1.16);
    ctx.lineTo(cx - irisRx * 1.12, cy);
    ctx.closePath();
  } else ctx.ellipse(cx, cy, irisRx * 1.03, irisRy * 1.03, 0, 0, Math.PI * 2);
  ctx.clip();

  const irisGrad = ctx.createRadialGradient(cx, cy + irisRy * 0.14, pupilR * 0.85, cx, cy, Math.max(irisRx, irisRy));
  irisGrad.addColorStop(0, isCel ? ramps.iris.darkTop : mixHex(ramps.iris.mid, '#a8844c', 0.2));
  irisGrad.addColorStop(0.36, ramps.iris.mid);
  irisGrad.addColorStop(0.76, ramps.iris.bounceBottom);
  irisGrad.addColorStop(0.92, mixHex(ramps.iris.darkTop, ramps.iris.limbal, profile.limbalStrength * 0.65));
  irisGrad.addColorStop(1, ramps.iris.limbal);
  ctx.fillStyle = irisGrad;
  ctx.fillRect(cx - irisRx * 1.08, cy - irisRy * 1.08, irisRx * 2.16, irisRy * 2.16);

  if (!isPainterly) {
    const strandCount = arch === 'soft-moe' ? 32 : isCel ? 48 : 72;
    for (let i = 0; i < strandCount; i++) {
      const a = (i / strandCount) * Math.PI * 2;
      const jitter = ((i * 73) % 19) / 19;
      ctx.strokeStyle = i % 2 === 0 ? ramps.iris.bounceBottom : ramps.iris.darkTop;
      ctx.globalAlpha = (isCel ? 0.1 : 0.18) + jitter * 0.22;
      ctx.lineWidth = 1.1 + jitter * 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (pupilR * 1.05), cy + Math.sin(a) * (pupilR * 1.05));
      ctx.lineTo(cx + Math.cos(a + 0.02) * (irisRx * 0.92), cy + Math.sin(a + 0.02) * (irisRy * 0.92));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // Soft/crisp limbal ring
  const limbal = ctx.createRadialGradient(cx, cy, irisR * 0.82, cx, cy, Math.max(irisRx, irisRy) * 1.04);
  limbal.addColorStop(0, 'rgba(10, 12, 20, 0)');
  limbal.addColorStop(0.6, `rgba(12, 14, 22, ${(arch === 'sharp-cool' ? 0.62 : 0.46) * profile.limbalStrength})`);
  limbal.addColorStop(1, 'rgba(12, 14, 22, 0.84)');
  ctx.fillStyle = limbal;
  ctx.fillRect(cx - irisRx * 1.08, cy - irisRy * 1.08, irisRx * 2.16, irisRy * 2.16);

  // Pupil + Genetic/Chimera Iris Patterns
  const pupilGrad = ctx.createRadialGradient(cx, cy, pupilR * 0.65, cx, cy, pupilR);
  pupilGrad.addColorStop(0, ramps.iris.pupil);
  pupilGrad.addColorStop(0.86, '#0b0d14');
  pupilGrad.addColorStop(1, 'rgba(12,14,22,0)');
  ctx.fillStyle = pupilGrad;
  if (eyePattern === 'horizontal' || eyePattern === 'slitted-reptile') {
    ctx.fillStyle = ramps.iris.pupil;
    ctx.beginPath();
    const horizontal = eyePattern === 'horizontal';
    ctx.ellipse(cx, cy, pupilR * 0.34, (horizontal ? irisRx : irisRy) * 0.86, horizontal ? Math.PI / 2 : 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (eyePattern === 'double-pupil') {
    ctx.beginPath();
    ctx.arc(cx - irisRx * 0.16, cy, pupilR * 0.62, 0, Math.PI * 2);
    ctx.arc(cx + irisRx * 0.16, cy, pupilR * 0.62, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, pupilR * 1.04, 0, Math.PI * 2);
    ctx.fill();
  }
  if (eyePattern === 'glowing-cyber-ring') {
    ctx.save();
    ctx.shadowColor = '#00dfff';
    ctx.shadowBlur = irisR * 0.13;
    ctx.strokeStyle = '#75fbff';
    ctx.lineWidth = irisR * 0.12;
    ctx.beginPath();
    ctx.arc(cx, cy, irisR * 0.68, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, pupilR * 1.18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (eyePattern === 'starry-galaxy') {
    ctx.fillStyle = '#ffffff';
    for (let st = 0; st < 12; st++) {
      const a = st * 2.39996;
      const rad = irisR * (0.35 + ((st * 19) % 10) / 20);
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, 1.8 + (st % 2), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (eyePattern === 'faceted-insect') {
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.2;
    for (let r = -2; r <= 2; r++) {
      for (let c = -2; c <= 2; c++) {
        ctx.beginPath();
        ctx.arc(cx + c * irisRx * 0.34, cy + r * irisRy * 0.34, irisR * 0.14, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  // Luminous lower caustic arc (muted in realism, vivid crescent in anime presets)
  const lowerBounce = ctx.createRadialGradient(cx, cy + irisRy * 0.38, 0, cx, cy + irisRy * 0.38, irisRx * 0.58);
  lowerBounce.addColorStop(0, ramps.iris.bounceBottom);
  lowerBounce.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalAlpha = arch === 'soft-moe' ? 0.68 : isCel ? 0.54 : isPainterly ? 0.32 : 0.14;
  ctx.fillStyle = lowerBounce;
  ctx.beginPath();
  ctx.arc(cx, cy + irisRy * 0.34, irisRx * 0.58, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.restore();

  if (eyePattern === 'camera') {
    ctx.save();
    ctx.translate(cx, cy);
    for (const [radius, color] of [
      [1.24, '#131d29'],
      [1.1, ramps.iris.bounceBottom],
      [1.025, '#111d2d'],
      [0.86, ramps.iris.mid],
      [0.8, '#0d1622'],
    ] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(0, 0, irisRx * radius, irisRy * radius, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = i % 2 ? '#374a60' : '#233248';
      ctx.beginPath();
      ctx.moveTo(0.8 * irisR, 0);
      ctx.lineTo(0.44 * irisR, 0.61 * irisR);
      ctx.lineTo(0.42 * pupilR, pupilR);
      ctx.lineTo(pupilR, 0);
      ctx.fill();
    }
    ctx.fillStyle = '#a1faff';
    ctx.fillRect(-0.1 * irisR, -irisRy, 0.2 * irisR, 0.11 * irisRy);
    ctx.restore();
  }
  // Upper eyelid shadow arc
  // A real lid stands well clear of the eye and shades the top third of it.
  const lidAO = ctx.createLinearGradient(0, cy - maxR * (realEye ? 0.42 : 0.55), 0, cy + maxR * 0.1);
  lidAO.addColorStop(0, isCel ? 'rgba(22, 16, 28, 0.50)' : realEye ? 'rgba(20, 12, 14, 0.78)' : 'rgba(22, 15, 20, 0.36)');
  lidAO.addColorStop(0.45, realEye ? 'rgba(22, 14, 18, 0.34)' : 'rgba(24, 18, 24, 0.14)');
  lidAO.addColorStop(1, 'rgba(24, 18, 24, 0)');
  ctx.fillStyle = lidAO;
  ctx.fillRect(0, 0, S, S);

  // Archetype-specific anime catchlights
  const catchAlpha = arch === 'soft-moe' || arch === 'classic-90s' ? 0.94 : isCel ? 0.84 : isPainterly ? 0.52 : realEye ? 0.9 : 0.34;
  ctx.fillStyle = `rgba(255, 253, 250, ${catchAlpha})`;
  ctx.beginPath();
  if (arch === 'classic-90s') {
    ctx.ellipse(cx - irisRx * 0.32, cy - irisRy * 0.36, irisRx * 0.24, irisRy * 0.13, -0.15, 0, Math.PI * 2);
  } else if (arch === 'sharp-cool') {
    ctx.ellipse(cx - irisRx * 0.34, cy - irisRy * 0.32, irisRx * 0.16, irisRy * 0.08, -0.6, 0, Math.PI * 2);
  } else if (realEye) {
    ctx.ellipse(cx - irisRx * 0.26, cy - irisRy * 0.26, irisRx * 0.13, irisRy * 0.16, -0.2, 0, Math.PI * 2);
  } else {
    ctx.ellipse(cx - irisRx * 0.34, cy - irisRy * 0.34, irisRx * (isCel ? 0.21 : 0.11), irisRy * (isCel ? 0.17 : 0.08), -0.35, 0, Math.PI * 2);
  }
  ctx.fill();
  if (render.catchlights >= 2 || isCel) {
    ctx.fillStyle = `rgba(255, 253, 250, ${catchAlpha * 0.78})`;
    ctx.beginPath();
    ctx.arc(cx + irisRx * 0.28, cy + irisRy * 0.26, irisR * (arch === 'soft-moe' ? 0.1 : 0.075), 0, Math.PI * 2);
    ctx.fill();
    if (arch === 'soft-moe') {
      ctx.beginPath();
      ctx.arc(cx + irisRx * 0.16, cy - irisRy * 0.42, irisR * 0.055, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return canvas;
}

export function createPbrEyeMaterial(
  ramps: CharacterRamps,
  render: ArtStyleRender,
  profile: RigStyleProfile,
  pupilScale = 1.0,
  faceArchetype?: string,
  eyePattern?: string,
  shape?: string,
): { material: THREE.MeshPhysicalMaterial; map: THREE.Texture } {
  const lighting = resolveStudioLighting(render);
  const map = makeProceduralTexture(512, 512, ramps.iris.mid, (ctx) => {
    paintUniversalEyeCanvas(ctx.canvas, ramps, render, profile, pupilScale, faceArchetype, eyePattern, shape);
  });
  const material = new THREE.MeshPhysicalMaterial({
    map,
    roughness: profile.theme === 'editorial-realism' ? 0.05 : 0.08,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    reflectivity: 0.9,
    envMapIntensity: Math.max(0.45, lighting.envIntensity * 1.8),
  });
  material.userData.flat2DPatched = true;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFlatMode = FLAT_ANIME_UNIFORMS.uFlatMode;
    shader.uniforms.uFlat2D = FLAT_ANIME_UNIFORMS.uFlat2D;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uFlatMode;
        uniform float uFlat2D;`,
      )
      .replace(
        '#include <tonemapping_fragment>',
        `
        if (uFlat2D > 0.5) {
          vec3 eNorm = normalize(normal);
          float eNdl = dot(eNorm, normalize(vec3(-0.3, 0.58, 0.76)));
          float eLit = smoothstep(-0.26, -0.08, eNdl);
          vec3 eCol = mix(diffuseColor.rgb * vec3(0.84, 0.83, 0.92), diffuseColor.rgb * 1.02, eLit);
          // Preserve iris contrast when the whole eye occupies a few cells.
          if (uFlatMode > 3.5) eCol *= mix(0.24, 1.0, smoothstep(0.30, 0.70, max(eCol.r, max(eCol.g, eCol.b))));
          gl_FragColor.rgb = eCol + totalEmissiveRadiance;
        }
        #include <tonemapping_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `universal-eye-v4-${profile.renderStyleId ?? profile.theme}-${faceArchetype ?? 'auto'}`;
  return { material, map };
}

/** Procedural tapered-strand alpha eyelash material (v=0 root -> v=1 feathery tips). */
export function createEyelashMaterial(lashHex: string, render: ArtStyleRender): { material: THREE.MeshStandardMaterial; map: THREE.Texture } {
  const map = makeProceduralTexture(256, 128, lashHex, (ctx, W, H) => {
    ctx.clearRect(0, 0, W, H);
    const rootCol = mixHex(lashHex, '#140f12', 0.65);
    const band = ctx.createLinearGradient(0, H, 0, H * 0.65);
    band.addColorStop(0, rootCol);
    band.addColorStop(1, 'rgba(20, 15, 18, 0)');
    ctx.fillStyle = band;
    ctx.fillRect(0, H * 0.65, W, H * 0.35);

    const wisps = 76;
    for (let i = 0; i < wisps; i++) {
      const t = i / (wisps - 1);
      const x0 = 6 + t * (W - 12);
      const env = Math.sin(t * Math.PI);
      const hFrac = 0.24 + 0.54 * env + (t > 0.52 && t < 0.9 ? 0.1 * env : 0);
      const yTip = H * (1 - clamp(hFrac * (0.58 + render.lashes * 0.34), 0.2, 0.9));
      const curveX = x0 + (t - 0.42) * 10;
      const g = ctx.createLinearGradient(x0, H, curveX, yTip);
      g.addColorStop(0, rootCol);
      g.addColorStop(0.5, rootCol);
      g.addColorStop(1, 'rgba(20, 15, 18, 0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = lerp(1.7, 1.05, render.lashes < 0.4 ? 0.5 : 0);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, H);
      ctx.quadraticCurveTo(x0 + (t - 0.45) * 4, (H + yTip) * 0.55, curveX, yTip);
      ctx.stroke();
    }
  });
  const material = new THREE.MeshStandardMaterial({
    map,
    transparent: true,
    alphaTest: 0.14,
    roughness: 0.64,
    metalness: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  material.userData.flat2DPatched = true;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFlat2D = FLAT_ANIME_UNIFORMS.uFlat2D;
    shader.uniforms.uFlatInkColor = FLAT_ANIME_UNIFORMS.uFlatInkColor;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uFlat2D;
        uniform vec3 uFlatInkColor;`,
      )
      .replace(
        '#include <tonemapping_fragment>',
        `
        if (uFlat2D > 0.5) {
          float crispA = smoothstep(0.16, 0.36, diffuseColor.a);
          if (crispA < 0.04) discard;
          gl_FragColor.rgb = mix(diffuseColor.rgb * 0.72, uFlatInkColor, 0.76);
          gl_FragColor.a = crispA;
        }
        #include <tonemapping_fragment>`,
      );
  };
  material.customProgramCacheKey = () => 'universal-lash-v2';
  return { material, map };
}

function paintHairFiberCanvas(ctx: CanvasRenderingContext2D, S: number, ramps: CharacterRamps, render: ArtStyleRender, profile: RigStyleProfile) {
  const hair = ramps.hair;
  const g = ctx.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0, mixHex(hair.midShade, hair.base, 0.32));
  g.addColorStop(0.23, mixHex(hair.midShade, hair.base, 0.82));
  g.addColorStop(0.5, hair.base);
  g.addColorStop(0.8, mixHex(hair.base, hair.midShade, 0.19));
  g.addColorStop(1, mixHex(hair.base, hair.midShade, 0.47));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  // Break the uniform comb pattern into irregular groups of tapered
  // fibres. Repeat each stroke at the seam of the closed section.
  let seed = 0x7d18ba21;
  const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const strength = clamp(0.18 + render.hairStrands * 0.82, 0.18, 1);
  const light = mixHex(hair.base, hair.sheen, 0.46);
  for (let group = 0; group < 74; group++) {
    const center = next() * S,
      drift = (next() - 0.5) * 19,
      sweep = (next() - 0.5) * 35;
    const count = 2 + Math.floor(next() * 4);
    const bright = next() > 0.62;
    for (let lock = 0; lock < count; lock++) {
      const x = center + (next() - 0.5) * 11,
        y = next() * S * 0.33 - S * 0.15;
      const end = S * (0.63 + next() * 0.53);
      const dx = drift + next() * 4 - 2,
        w = (lock ? 0.5 + next() * 1.2 : 3 + next() * 4) * (1 + profile.painterlyStrength * 0.4);
      ctx.globalAlpha = (lock ? 0.073 : 0.037) * (0.45 + next()) * (0.58 + 0.42 * strength);
      ctx.fillStyle = bright ? light : hair.deepShade;
      for (let wrap = -1; wrap <= 1; wrap++) {
        const xx = x + wrap * S;
        if (xx < -44 || xx > S + 44) continue;
        const c1 = xx + sweep * 0.65 + dx * 0.3,
          c2 = xx - sweep * 0.23 + dx * 0.67;
        ctx.beginPath();
        ctx.moveTo(xx, y);
        ctx.bezierCurveTo(c1 - w, S * 0.36, c2 - w, S * 0.6, xx + dx, end);
        ctx.bezierCurveTo(c2 + w, S * 0.6, c1 + w, S * 0.36, xx, y);
        ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
}

/**
 * Real hair (no drawn shading): single strands worked out per pixel, so a lock needs no more triangles. Each strand has
 * its own shade and lie, light runs along the strands instead of sitting on the lock like a lamp on plastic, roots
 * are darker, and the ends fray. `vMapUv.x` goes round a lock and `vMapUv.y` runs from its tip (0) to its root (1).
 */
const REAL_HAIR_GLSL = /* glsl */ `
uniform float uStrands;
uniform float uFray;
uniform float uRootShade;
varying vec3 vStrand;
float hairHash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
/** Strand shade (x), tuft shade (y), place across the strand -0.5..0.5 (z) and how much of it is big enough to see (w). */
vec4 hairStrand(vec2 uv) {
  float wander = 0.9 * sin(uv.y * 7.0 + uv.x * 19.0) + 0.4 * sin(uv.y * 17.0 + uv.x * 43.0);
  float x = uv.x * uStrands + wander;
  float seen = 1.0 - smoothstep(0.35, 1.1, fwidth(uv.x) * uStrands);
  float tuft = x * 0.19 + 0.3 * sin(uv.y * 5.0);
  float k = fract(tuft);
  float shade = mix(hairHash(floor(tuft)), hairHash(floor(tuft) + 1.0), smoothstep(0.55, 1.0, k));
  return vec4(hairHash(floor(x) + 3.0), shade, fract(x) - 0.5, seen);
}
`;

/** Strands round a lock, and round the whole head for the cap. */
const REAL_HAIR = { strand: { strands: 74, fray: 0.2, root: 0.45 }, cap: { strands: 560, fray: 0.04, root: 0 } } as const;

/** Call after attachHairHaloAndCelHook: adds to its shader. */
function attachRealHair(mat: THREE.MeshStandardMaterial, ramps: CharacterRamps, kind: keyof typeof REAL_HAIR) {
  const shape = REAL_HAIR[kind];
  mat.roughness = 0.82;
  // A frayed end shows the inside of the lock behind it.
  mat.side = THREE.DoubleSide;
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    base.call(mat, shader, renderer);
    shader.uniforms.uStrands = { value: shape.strands };
    shader.uniforms.uFray = { value: shape.fray };
    shader.uniforms.uRootShade = { value: shape.root };
    shader.uniforms.uGlint = { value: new THREE.Color(ramps.hair.specular) };
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `attribute vec3 ${STRAND_ATTR};\nvarying vec3 vStrand;\nvoid main() {`)
      .replace(
        '#include <skinnormal_vertex>',
        `#include <skinnormal_vertex>
        vec3 strand = ${STRAND_ATTR};
        #ifdef USE_SKINNING
        strand = (skinMatrix * vec4(strand, 0.0)).xyz;
        #endif
        vStrand = normalMatrix * strand;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `#ifdef USE_MAP\nuniform vec3 uGlint;\n${REAL_HAIR_GLSL}\n#endif\nvoid main() {`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        #ifdef USE_MAP
        vec4 hs = hairStrand(vMapUv);
        // A buzz cut has no strand directions: short stubble with the skin showing between, and no long shine.
        float longHair = step(0.2, dot(vStrand, vStrand));
        if (uFlat2D < 0.5) {
          float cut = uFray * (0.15 + 0.85 * hairHash(floor((vMapUv.x * uStrands) * (uFray < 0.1 ? 0.9 : 0.22)) + 9.0));
          vec2 dot2 = floor(vMapUv * vec2(uStrands * 1.6, uStrands * 0.55));
          float stubble = hairHash(dot2.x + dot2.y * 57.0);
          if (longHair < 0.5) {
            hs = vec4(stubble, 0.5, 0.0, 1.0 - smoothstep(0.35, 1.1, fwidth(vMapUv.x) * uStrands * 1.6));
            cut = 0.09 * stubble;
          }
          if (vMapUv.y < cut) discard;
          diffuseColor.rgb *= 0.74 + 0.4 * hs.y + (0.5 * hs.x - 0.25 - 0.5 * hs.z * hs.z) * hs.w;
          diffuseColor.rgb *= 1.0 - uRootShade * smoothstep(0.72, 1.0, vMapUv.y);
        }
        #endif`,
      )
      .replace(
        '#include <opaque_fragment>',
        `
        #if defined(USE_MAP) && NUM_DIR_LIGHTS > 0
        if (uFlat2D < 0.5) {
          vec3 hn = normalize(normal);
          vec3 along = normalize(vStrand - hn * dot(hn, vStrand) + vec3(1e-6));
          vec3 toEye = normalize(vViewPosition);
          // What the lights really put here, shadows and all.
          vec3 reach = reflectedLight.directDiffuse / max(diffuseColor.rgb, vec3(0.004));
          vec3 h = normalize(directionalLights[0].direction + toEye);
          float lie = (hs.x - 0.5) * 0.3 * hs.w + (hs.y - 0.5) * 0.22;
          float a = dot(normalize(along + hn * (lie - 0.08)), h);
          float b = dot(normalize(along + hn * (lie + 0.16)), h);
          float glint = pow(max(0.0, 1.0 - a * a), 70.0);
          float glow = pow(max(0.0, 1.0 - b * b), 14.0);
          outgoingLight += longHair * reach * (uGlint * glint * 0.2 + diffuseColor.rgb * glow * 0.75);
        }
        #endif
        #include <opaque_fragment>`,
      );
  };
  const key = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => `${key.call(mat)}-real-${kind}`;
}

function attachHairHaloAndCelHook(mat: THREE.MeshStandardMaterial, ramps: CharacterRamps, profile: RigStyleProfile, suffix: string) {
  const specularCol = new THREE.Color(ramps.hair.specular);
  const deepCol = new THREE.Color(ramps.hair.deepShade);
  const haloStrength = profile.hairHaloStrength;
  const celMix = profile.celMix;

  mat.userData.flat2DPatched = true;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHaloColor = { value: specularCol };
    shader.uniforms.uHairShadow = { value: deepCol };
    shader.uniforms.uHaloStrength = { value: haloStrength };
    shader.uniforms.uHairCel = { value: celMix };
    shader.uniforms.uFlat2D = FLAT_ANIME_UNIFORMS.uFlat2D;
    shader.uniforms.uFlatCelMix = FLAT_ANIME_UNIFORMS.uFlatCelMix;
    shader.uniforms.uFlatMode = FLAT_ANIME_UNIFORMS.uFlatMode;
    shader.uniforms.uFlatTheme = FLAT_ANIME_UNIFORMS.uFlatTheme;
    shader.uniforms.uFlatInkColor = FLAT_ANIME_UNIFORMS.uFlatInkColor;
    Object.assign(shader.uniforms, createDesignUniforms(profile));

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uHaloColor;
        uniform vec3 uHairShadow;
        uniform float uHaloStrength;
        uniform float uHairCel;
        uniform float uFlat2D;
        uniform float uFlatCelMix;
        uniform float uFlatMode;
        uniform float uFlatTheme;
        uniform vec3 uFlatInkColor;
        uniform float uDesign3D;
        uniform float uDesignThresh;
        uniform float uDesignCore;
        uniform float uDesignCoreGap;
        uniform vec3 uDesignShadow;
        uniform vec3 uDesignCoreShadow;
        uniform vec3 uDesignKey;
        uniform float uFlatDesign;
        uniform float uFlatDesignThresh;
        uniform float uFlatDesignCoreGap;
        ${DESIGNED_SHADE_GLSL}
        // Designed hair (Phase 4): the lock's dye averaged (no fibre streaks), and a crisp shine band on the lit side.
        // A macro: the map and its UV are declared after this point.
        #ifdef USE_MAP
        #define hairDesignBase() (diffuse * texture2D(map, vMapUv, 9.0).rgb)
        #else
        #define hairDesignBase() diffuse
        #endif
        float hairShineBand(vec3 n) {
          float band = n.y - 0.3;
          float w = max(fwidth(band) * 0.7, 1e-4);
          float inBand = smoothstep(-0.13 - w, -0.13 + w, band) * (1.0 - smoothstep(0.05 - w, 0.05 + w, band));
          float facing = dot(n, normalize(vec3(-0.2, 0.45, 0.87)));
          float fw = max(fwidth(facing) * 0.7, 1e-4);
          return inBand * smoothstep(0.55 - fw, 0.55 + fw, facing);
        }`,
      )
      .replace(
        '#include <tonemapping_fragment>',
        `
        if (uFlat2D < 0.5 && uDesign3D > 0.0) {
          // Flat fills in the style's Phase 2 tones (lit and shadow, the same light as skin and clothes) plus a shine band.
          vec3 hN = normalize(normal);
          vec2 dTone = designedTone(hN, 0.0, designedKeyView(uDesignKey), uDesignThresh, uDesignCoreGap, 0.0);
          vec3 dLight = ambientLightColor;
          #if NUM_DIR_LIGHTS > 0
          for (int i = 0; i < NUM_DIR_LIGHTS; i++) dLight += directionalLights[i].color * 0.8;
          #endif
          #if NUM_HEMI_LIGHTS > 0
          for (int i = 0; i < NUM_HEMI_LIGHTS; i++) dLight += mix(hemisphereLights[i].groundColor, hemisphereLights[i].skyColor, 0.75);
          #endif
          #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
          dLight += ${DESIGNED_IBL_GLSL};
          #endif
          vec3 dLitCol = hairDesignBase() * RECIPROCAL_PI * dLight;
          vec3 dShadowCol = dLitCol * uDesignShadow * mix(uDesignCoreShadow, vec3(1.0), mix(1.0, dTone.y, uDesignCore));
          vec3 dCol = mix(dShadowCol, dLitCol, dTone.x);
          dCol = mix(dCol, dLitCol * 1.55 + uHaloColor * 0.05, hairShineBand(hN) * dTone.x * 0.85);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, dCol, uDesign3D);
        }
        if (uFlat2D > 0.5) {
          vec3 hNorm = normalize(normal);
          vec3 hView = normalize(vViewPosition);
          float hNdv = clamp(dot(hNorm, hView), 0.0, 1.0);
          float hNdl = dot(hNorm, normalize(vec3(-0.28, 0.62, 0.73)));
          float isCelMode = 1.0 - step(0.5, uFlatMode);
          float isDrawnMode = step(0.5, uFlatMode) * step(uFlatMode, 1.5);
          float isComicMode = step(1.5, uFlatMode) * step(uFlatMode, 2.5);
          float isWaterMode = step(2.5, uFlatMode) * step(uFlatMode, 3.5);
          float comicAmt = max(isComicMode, isCelMode * (1.0 - step(0.5, abs(uFlatTheme - 2.0))) * 0.58);
          float waterAmt = max(isWaterMode, isCelMode * (1.0 - step(0.5, abs(uFlatTheme - 3.0))) * 0.88);
          float photoAmt = isCelMode * (1.0 - step(0.5, abs(uFlatTheme - 4.0)));
          float hThresh = mix(-0.08, -0.20, isDrawnMode);
          float hSharp = mix(0.06, 0.016, clamp(uFlatCelMix, 0.0, 1.0));
          hSharp = mix(hSharp, 0.28, clamp(max(waterAmt, photoAmt), 0.0, 1.0));
          float hLit = smoothstep(hThresh - hSharp, hThresh + hSharp, hNdl);
          vec3 hBase = diffuseColor.rgb;
          if (uFlatDesign > 0.0) {
            // Designed hair: the shared camera-locked key and the dye averaged into one flat fill.
            hLit = mix(hLit, designedTone(hNorm, 0.0, designedKeyView(uDesignKey), uFlatDesignThresh, uFlatDesignCoreGap, 0.0).x, uFlatDesign);
            hBase = mix(hBase, hairDesignBase(), uFlatDesign);
          }
          vec3 hDark = mix(hBase * 0.70, uHairShadow, 0.45);
          vec3 hCol = mix(hDark, hBase * 1.06, hLit);
          if (comicAmt > 0.05) {
            vec2 hCell = fract(mat2(0.7071, -0.7071, 0.7071, 0.7071) * (gl_FragCoord.xy / mix(6.2, 5.2, comicAmt))) - 0.5;
            float hDot = 1.0 - smoothstep(0.24, 0.34, length(hCell));
            hCol = mix(hCol, mix(hDark * 0.75, uFlatInkColor, 0.52), hDot * (1.0 - hLit) * comicAmt * 0.72);
          }
          if (waterAmt > 0.05) {
            float hWeave = sin(gl_FragCoord.x * 0.24) * sin(gl_FragCoord.y * 0.24) * 0.5 + 0.5;
            hCol *= 1.0 + mix(-0.04, 0.05, hWeave) * waterAmt;
          }
          float bandV = smoothstep(0.18, 0.32, abs(hNorm.y - 0.22));
          float ringRaw = (1.0 - bandV) * pow(clamp(dot(hNorm, normalize(vec3(-0.18, 0.55, 0.82))), 0.0, 1.0), 4.5);
          float ringMask = smoothstep(0.28, 0.36, ringRaw);
          vec3 hairHighlight = hBase * 1.56 + uHaloColor * 0.14;
          if (uFlatDesign > 0.0) ringMask = mix(ringMask, hairShineBand(hNorm) * hLit, uFlatDesign);
          hCol = mix(hCol, hairHighlight, ringMask * 0.65 * (1.0 - waterAmt * 0.6));
          float hRim = smoothstep(0.72, 0.95, 1.0 - hNdv);
          hCol += uHaloColor * (hRim * 0.06);
          gl_FragColor.rgb = hCol;
        }
        #include <tonemapping_fragment>`,
      )
      .replace(
        '#include <dithering_fragment>',
        `
        if (uFlat2D < 0.5 && uDesign3D <= 0.0) {
          vec3 hNorm = normalize(vNormal);
          vec3 hView = normalize(vViewPosition);
          float hNdv = clamp(dot(hNorm, hView), 0.0, 1.0);
          // Stylistic horizontal anime angel-ring specular halo across crown/mid-locks
          if (uHaloStrength > 0.05) {
            float bandV = smoothstep(0.40, 0.58, abs(hNorm.y + 0.18));
            float ring = (1.0 - bandV) * pow(clamp(dot(hNorm, normalize(vec3(-0.2, 0.55, 0.8))), 0.0, 1.0), 5.5);
            float ringShape = uHairCel > 0.75 ? smoothstep(0.28, 0.44, ring) * 0.72 : ring;
            gl_FragColor.rgb += uHaloColor * (ringShape * uHaloStrength * 0.28);
          }
          if (uHairCel > 0.05) {
            float hLum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
            float hSharp = mix(0.08, 0.018, uHairCel);
            float hStep = smoothstep(0.24 - hSharp, 0.24 + hSharp, hLum);
            vec3 hCooled = mix(gl_FragColor.rgb * 0.70, uHairShadow, 0.46);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(hCooled, gl_FragColor.rgb * 1.12, hStep), uHairCel * 0.85);
          }
          float rimHair = smoothstep(0.65, 0.96, 1.0 - hNdv);
          gl_FragColor.rgb += uHaloColor * (rimHair * 0.05);
        }
        #include <dithering_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => `universal-hair-v8-${suffix}-${profile.renderStyleId ?? profile.theme}-${celMix.toFixed(2)}`;
}

/** Opaque sculpted hair volume material (scalp dome & under-layers). */
export function createUniversalHairMaterial(
  ramps: CharacterRamps,
  render: ArtStyleRender,
  profile: RigStyleProfile,
): { material: THREE.MeshStandardMaterial; map: THREE.Texture } {
  const lighting = resolveStudioLighting(render);
  const map = makeProceduralTexture(512, 512, ramps.hair.base, (ctx, S) => {
    paintHairFiberCanvas(ctx, S, ramps, render, profile);
  });
  const material = new THREE.MeshStandardMaterial({
    map,
    roughness: clamp(lerp(0.7, 0.56, render.hairSheen), 0.42, 0.75),
    metalness: 0,
    envMapIntensity: Math.max(0.16, lighting.envIntensity * 0.94),
    side: THREE.DoubleSide,
  });
  soaksUp(material, 'hair');
  attachHairHaloAndCelHook(material, ramps, profile, 'cap');
  if (profile.theme === 'editorial-realism') attachRealHair(material, ramps, 'cap');
  return { material, map };
}

/** Opaque material for the sculpted profile of each lock. */
export function createFeatheredHairStrandMaterial(
  ramps: CharacterRamps,
  render: ArtStyleRender,
  profile: RigStyleProfile,
): { material: THREE.MeshStandardMaterial; map: THREE.Texture } {
  const lighting = resolveStudioLighting(render);
  const map = makeProceduralTexture(512, 512, ramps.hair.base, (ctx, S) => {
    paintHairFiberCanvas(ctx, S, ramps, render, profile);
  });
  const material = new THREE.MeshStandardMaterial({
    map,
    alphaTest: 0,
    depthWrite: true,
    roughness: clamp(lerp(0.64, 0.52, render.hairSheen), 0.42, 0.75),
    metalness: 0,
    envMapIntensity: Math.max(0.16, lighting.envIntensity * 0.94),
    side: THREE.FrontSide,
  });
  soaksUp(material, 'hair');
  attachHairHaloAndCelHook(material, ramps, profile, 'strand');
  if (profile.theme === 'editorial-realism') attachRealHair(material, ramps, 'strand');
  return { material, map };
}

export type ClothingFabricKind = 'cotton' | 'fleece' | 'knit' | 'denim' | 'leather' | 'silk';

/** Procedural woven/knit fabric material with native CanvasTexture map + matching style cel/painterly shading. */
export function createClothingMaterial(
  hex: string,
  fabricKind: ClothingFabricKind,
  render: ArtStyleRender,
  profile?: RigStyleProfile,
): { material: THREE.MeshStandardMaterial; map: THREE.Texture } {
  const lighting = resolveStudioLighting(render);
  const painterly = profile?.painterlyStrength ?? 0;
  const celMix = profile?.celMix ?? (render.cel ? 0.85 : 0);
  const repeat = fabricKind === 'leather' ? 1 : 3;
  const map = makeProceduralTexture(
    256,
    256,
    hex,
    (ctx, S) => {
      ctx.fillStyle = hex;
      ctx.fillRect(0, 0, S, S);
      const dark = mixHex(hex, '#0c1018', 0.22);
      const light = mixHex(hex, '#ffffff', 0.14);

      if (fabricKind === 'denim' || fabricKind === 'cotton' || fabricKind === 'knit') {
        const step = fabricKind === 'knit' ? 6 : 4;
        ctx.globalAlpha = fabricKind === 'denim' ? 0.14 : 0.08;
        for (let y = 0; y < S; y += step) {
          ctx.fillStyle = (y / step) % 2 === 0 ? dark : light;
          ctx.fillRect(0, y, S, 1);
        }
        for (let x = 0; x < S; x += step) {
          ctx.fillStyle = (x / step) % 2 === 0 ? light : dark;
          ctx.fillRect(x, 0, 1, S);
        }
        if (fabricKind === 'denim') {
          ctx.strokeStyle = dark;
          ctx.globalAlpha = 0.09;
          for (let d = -S; d < S * 2; d += 8) {
            ctx.beginPath();
            ctx.moveTo(d, 0);
            ctx.lineTo(d + S, S);
            ctx.stroke();
          }
        }
      } else if (fabricKind === 'fleece') {
        for (let i = 0; i < 650; i++) {
          const px = (i * 97) % S;
          const py = (i * 53) % S;
          ctx.fillStyle = i % 2 === 0 ? light : dark;
          ctx.globalAlpha = 0.07;
          ctx.fillRect(px, py, 2, 2);
        }
      } else if (fabricKind === 'leather') {
        ctx.globalAlpha = 0.1;
        for (let i = 0; i < 420; i++) {
          const px = (i * 61) % S;
          const py = (i * 89) % S;
          ctx.fillStyle = i % 3 === 0 ? light : dark;
          ctx.fillRect(px, py, 3, 2);
        }
      }
      if (painterly > 0.25) {
        for (let i = 0; i < 90; i++) {
          ctx.fillStyle = i % 2 === 0 ? light : dark;
          ctx.globalAlpha = 0.07 * painterly;
          ctx.fillRect((i * 83) % S, (i * 47) % S, 16, 5);
        }
      }
      ctx.globalAlpha = 1;
    },
    repeat,
  );
  const roughness = fabricKind === 'leather' ? 0.42 : fabricKind === 'silk' ? 0.36 : fabricKind === 'denim' ? 0.86 : 0.82 - (render.cel ? 0.1 : 0);

  const material = new THREE.MeshStandardMaterial({
    map,
    roughness,
    metalness: fabricKind === 'leather' ? 0.05 : 0.0,
    envMapIntensity: Math.max(0.12, lighting.envIntensity * (fabricKind === 'leather' ? 1.5 : 1.0)),
    side: THREE.DoubleSide,
  });

  const isIll = profile?.theme === 'semi-realistic-illustrated' ? 1.0 : 0.0;
  const { sheen: uWet, age: uClothAge, stains: uClothStains } = soaksUp(material, fabricKind === 'leather' ? 'leather' : 'cloth');
  material.userData.flat2DPatched = true;
  material.userData.shadeProxy = true;
  attachDqsToMaterial(material);
  const clothDesign = profile ? createDesignUniforms(profile) : null;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDqsWeight = material.userData.dqsWeightUniform ?? DQS_SKINNING_UNIFORMS.uDqsWeight;
    shader.uniforms.uDqsLegOnly = material.userData.dqsLegOnlyUniform ?? DQS_SKINNING_UNIFORMS.uDqsLegOnly;
    shader.uniforms.uClothCel = { value: celMix };
    shader.uniforms.uWet = uWet;
    shader.uniforms.uClothAge = uClothAge;
    shader.uniforms.uClothStains = uClothStains;
    Object.assign(shader.uniforms, clothDesign ?? createDesignUniforms({ ...NEUTRAL_DESIGN_PROFILE }));
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aShadeProxy;
        varying vec3 vClothAt;
        varying vec4 vShadeProxy;`,
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n        vClothAt = position;')
      .replace(
        '#include <skinnormal_vertex>',
        `#include <skinnormal_vertex>
        ${SHADE_PROXY_VERTEX_GLSL}`,
      );
    shader.vertexShader = injectDqsSkinningGlsl(shader.vertexShader);
    shader.uniforms.uClothPainterly = { value: painterly };
    shader.uniforms.uClothIll = { value: isIll };
    shader.uniforms.uFlat2D = FLAT_ANIME_UNIFORMS.uFlat2D;
    shader.uniforms.uFlatCelMix = FLAT_ANIME_UNIFORMS.uFlatCelMix;
    shader.uniforms.uFlatInkColor = FLAT_ANIME_UNIFORMS.uFlatInkColor;
    shader.uniforms.uFlatGrazingInk = FLAT_ANIME_UNIFORMS.uFlatGrazingInk;
    shader.uniforms.uFlatMode = FLAT_ANIME_UNIFORMS.uFlatMode;
    shader.uniforms.uFlatTheme = FLAT_ANIME_UNIFORMS.uFlatTheme;
    shader.uniforms.uFlatShadowTint = FLAT_ANIME_UNIFORMS.uFlatShadowTint;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWet;
        ${WORN_CLOTH_PARS_GLSL}
        uniform float uClothCel;
        uniform float uClothPainterly;
        uniform float uClothIll;
        uniform float uFlat2D;
        uniform float uFlatCelMix;
        uniform vec3 uFlatInkColor;
        uniform float uFlatGrazingInk;
        uniform float uFlatMode;
        uniform float uFlatTheme;
        uniform vec3 uFlatShadowTint;
        varying vec4 vShadeProxy;
        uniform float uDesign3D;
        uniform float uDesignThresh;
        uniform float uDesignCore;
        uniform float uDesignCoreGap;
        uniform vec3 uDesignShadow;
        uniform vec3 uDesignCoreShadow;
        uniform vec3 uDesignKey;
        uniform float uFlatDesign;
        uniform float uFlatDesignCore;
        uniform float uFlatDesignCoreGap;
        uniform vec3 uFlatDesignCoreShade;
        uniform float uFlatDesignThresh;
        ${DESIGNED_SHADE_GLSL}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        ${WORN_CLOTH_GLSL}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          // Designed shading: the garment shades the body's simple volume under it.
          float cDesignAmt = uFlat2D > 0.5 ? uFlatDesign : uDesign3D;
          float cW = length(vShadeProxy.xyz);
          if (cDesignAmt > 0.0 && cW > 1e-3 && gl_FrontFacing) normal = normalize(mix(normal, vShadeProxy.xyz / cW, clamp(cDesignAmt * cW, 0.0, 1.0)));
        }`,
      )
      .replace(
        '#include <tonemapping_fragment>',
        `
        if (uFlat2D < 0.5 && uDesign3D > 0.0) {
          vec2 dTone = designedTone(normal, vShadeProxy.w * uDesign3D, designedKeyView(uDesignKey), uDesignThresh, uDesignCoreGap, 0.0);
          vec3 dLight = ambientLightColor;
          #if NUM_DIR_LIGHTS > 0
          for (int i = 0; i < NUM_DIR_LIGHTS; i++) dLight += directionalLights[i].color * 0.8;
          #endif
          #if NUM_HEMI_LIGHTS > 0
          for (int i = 0; i < NUM_HEMI_LIGHTS; i++) dLight += mix(hemisphereLights[i].groundColor, hemisphereLights[i].skyColor, 0.75);
          #endif
          #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
          dLight += ${DESIGNED_IBL_GLSL};
          #endif
          vec3 dLitCol = material.diffuseColor * RECIPROCAL_PI * dLight;
          vec3 dShadowCol = dLitCol * uDesignShadow * mix(uDesignCoreShadow, vec3(1.0), mix(1.0, dTone.y, uDesignCore));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(dShadowCol, dLitCol, dTone.x) + totalEmissiveRadiance, uDesign3D);
          ${WET_SHEEN_GLSL}
        }
        if (uFlat2D > 0.5) {
          // Sample the averaged cloth dye in pixel modes. The fine weave
          // otherwise crosses palette thresholds as the camera moves.
          #ifdef USE_MAP
          if (uFlatMode > 3.5) diffuseColor.rgb = diffuse * texture2D(map, vMapUv, 6.0).rgb;
          #endif
          vec3 cNorm = normalize(normal);
          vec3 cView = normalize(vViewPosition);
          float cNdv = clamp(dot(cNorm, cView), 0.0, 1.0);
          float cNdl = dot(cNorm, normalize(vec3(-0.32, 0.58, 0.74)));
          float cAboveCore = 1.0;
          float isCelMode = 1.0 - step(0.5, uFlatMode);
          float isDrawnMode = step(0.5, uFlatMode) * step(uFlatMode, 1.5);
          float isComicMode = step(1.5, uFlatMode) * step(uFlatMode, 2.5);
          float isWaterMode = step(2.5, uFlatMode) * step(uFlatMode, 3.5);
          float comicAmt = max(isComicMode, isCelMode * (1.0 - step(0.5, abs(uFlatTheme - 2.0))) * 0.58);
          float waterAmt = max(isWaterMode, isCelMode * (1.0 - step(0.5, abs(uFlatTheme - 3.0))) * 0.88);
          float photoAmt = isCelMode * (1.0 - step(0.5, abs(uFlatTheme - 4.0)));
          float cThresh = mix(-0.06, -0.20, isDrawnMode);
          float cCut = mix(0.11, 0.024, clamp(uFlatCelMix, 0.0, 1.0));
          cCut = mix(cCut, 0.30, clamp(max(waterAmt, photoAmt), 0.0, 1.0));
          float cLitMask = smoothstep(cThresh - cCut, cThresh + cCut, cNdl);
          if (uFlatDesign > 0.0) {
            // One camera-locked key for skin and clothes; the drawn look keeps its slightly lower cloth threshold.
            float cEdge = cCut * mix(1.0 - uFlatDesign, 1.0, step(0.5, max(isComicMode, max(isWaterMode, step(3.5, uFlatMode)))));
            vec2 cdt = designedTone(cNorm, vShadeProxy.w * uFlatDesign, designedKeyView(uDesignKey), mix(cThresh, uFlatDesignThresh, uFlatDesign), uFlatDesignCoreGap, cEdge);
            cLitMask = cdt.x;
            cAboveCore = mix(1.0, cdt.y, uFlatDesignCore * uFlatDesign);
          }
          vec3 cDark = diffuseColor.rgb * mix(vec3(0.68, 0.67, 0.78), uFlatShadowTint, 0.55);
          cDark = mix(cDark * uFlatDesignCoreShade, cDark, cAboveCore);
          vec3 cLit = diffuseColor.rgb * 1.04;
          vec3 cFlat = mix(cDark, cLit, cLitMask);
          if (comicAmt > 0.05) {
            vec2 cCell = fract(mat2(0.7071, -0.7071, 0.7071, 0.7071) * (gl_FragCoord.xy / mix(6.2, 5.2, comicAmt))) - 0.5;
            float cDot = 1.0 - smoothstep(0.24, 0.34, length(cCell));
            cFlat = mix(cFlat, mix(cDark * 0.75, uFlatInkColor, 0.48), cDot * (1.0 - cLitMask) * comicAmt * 0.74);
          }
          if (waterAmt > 0.05) {
            float cNoise = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
            float cWeave = sin(gl_FragCoord.x * 0.24) * sin(gl_FragCoord.y * 0.24) * 0.5 + 0.5;
            cFlat *= 1.0 + mix(-0.04, 0.05, cNoise * 0.5 + cWeave * 0.5) * waterAmt;
          }
          float cRim = smoothstep(0.72, 0.94, 1.0 - cNdv) * cLitMask;
          cFlat += diffuseColor.rgb * (cRim * 0.1 * (1.0 - 0.8 * uFlatDesign));
          if (uFlatGrazingInk > 0.01) {
            float cGraze = smoothstep(0.20, 0.03, cNdv);
            cFlat = mix(cFlat, uFlatInkColor, clamp(cGraze * uFlatGrazingInk * 0.85, 0.0, 0.36));
          }
          gl_FragColor.rgb = cFlat;
        }
        #include <tonemapping_fragment>`,
      )
      .replace(
        '#include <dithering_fragment>',
        `
        if (uFlat2D < 0.5) {
          float cLum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
          if (uClothIll > 0.5) {
            float cSh = 1.0 - smoothstep(0.18, 0.46, cLum);
            gl_FragColor.rgb = mix(gl_FragColor.rgb * vec3(1.06, 1.02, 0.96), gl_FragColor.rgb * vec3(0.84, 0.86, 1.08), cSh * 0.55);
          }
          if (uClothPainterly > 0.15) {
            float cSh = 1.0 - smoothstep(0.18, 0.54, cLum);
            vec3 warmCloth = mix(gl_FragColor.rgb * vec3(1.05, 1.01, 0.93), gl_FragColor.rgb * vec3(1.06, 0.88, 0.74), cSh * 0.55);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, warmCloth, uClothPainterly * 0.82);
          }
          if (uClothCel > 0.05 && uDesign3D < 1.0) {
            float cSharp = mix(0.08, 0.016, uClothCel);
            float cStep = smoothstep(0.25 - cSharp, 0.25 + cSharp, cLum);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(gl_FragColor.rgb * 0.72, gl_FragColor.rgb * 1.08, cStep), mix(uClothCel * 0.72, 0.90, smoothstep(0.7, 0.96, uClothCel)) * (1.0 - uDesign3D));
          }
        }
        #include <dithering_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `universal-cloth-v9-${profile?.theme ?? 'std'}-${celMix.toFixed(2)}-${painterly.toFixed(2)}`;

  return { material, map };
}

export function createMouthCavityMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffffff'),
    emissive: new THREE.Color('#24070d'),
    emissiveIntensity: 0.28,
    roughness: 0.58,
    metalness: 0.0,
    envMapIntensity: 0.22,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
}

/** Realistic painted dental arch texture (scalloped gums + 12 individually contoured teeth per arch). */
export function createDentalArchMaterial(): { material: THREE.MeshPhysicalMaterial; map: THREE.Texture } {
  const map = makeProceduralTexture(512, 256, '#e7dfd1', (ctx, W, H) => {
    // Base warm gum rose (v in [0.54..0.96] -> canvas y in [0..H*0.48]; lower v in [0.04..0.46] -> canvas y in [H*0.52..H])
    ctx.fillStyle = '#b9696b';
    ctx.fillRect(0, 0, W, H);

    const drawArch = (isUpper: boolean) => {
      const yGumEdge = isUpper ? H * 0.06 : H * 0.94;
      const yScallop = isUpper ? H * 0.22 : H * 0.78;
      const yBite = isUpper ? H * 0.45 : H * 0.55;

      // Deep gum fade at rear
      const gumG = ctx.createLinearGradient(0, yGumEdge, 0, yBite);
      gumG.addColorStop(0, '#7c393c');
      gumG.addColorStop(0.5, '#b8676b');
      gumG.addColorStop(1, '#cf7d80');
      ctx.fillStyle = gumG;
      ctx.fillRect(0, isUpper ? 0 : H * 0.5, W, H * 0.5);

      // 12 anatomically proportioned teeth (wider central incisors, narrower laterals, pointed canines, flat molars)
      const weights = [0.7, 0.8, 0.95, 0.95, 1.05, 1.35, 1.35, 1.05, 0.95, 0.95, 0.8, 0.7];
      const totalW = weights.reduce((a, b) => a + b, 0);
      let curX = 16;
      const usableW = W - 32;

      for (let t = 0; t < weights.length; t++) {
        const wPx = (weights[t]! / totalW) * usableW;
        const cx = curX + wPx * 0.5;
        const centerDist = Math.abs(t - 5.5) / 5.5;
        const sideShade = 1 - centerDist * 0.26;
        const ivoryTop = mixHex('#f0e8da', '#b9ad99', centerDist * 0.42);
        const ivoryTip = mixHex('#f7f2ea', '#cbc1b0', centerDist * 0.42);

        const tg = ctx.createLinearGradient(0, yScallop, 0, yBite);
        tg.addColorStop(0, mixHex(ivoryTop, '#d9b5ae', 0.25));
        tg.addColorStop(0.28, ivoryTop);
        tg.addColorStop(1, ivoryTip);

        ctx.save();
        ctx.fillStyle = tg;
        ctx.globalAlpha = 0.98 * sideShade + 0.02;
        const pad = 1.6;
        const x0 = curX + pad;
        const x1 = curX + wPx - pad;
        const crownR = 4;
        ctx.beginPath();
        if (isUpper) {
          ctx.moveTo(x0, yScallop);
          ctx.quadraticCurveTo(cx, yScallop - 9, x1, yScallop);
          ctx.lineTo(x1 - 0.5, yBite - crownR);
          ctx.quadraticCurveTo(x1 - 0.5, yBite, x1 - crownR, yBite);
          ctx.lineTo(x0 + crownR, yBite);
          ctx.quadraticCurveTo(x0 + 0.5, yBite, x0 + 0.5, yBite - crownR);
        } else {
          ctx.moveTo(x0, yScallop);
          ctx.quadraticCurveTo(cx, yScallop + 9, x1, yScallop);
          ctx.lineTo(x1 - 0.5, yBite + crownR);
          ctx.quadraticCurveTo(x1 - 0.5, yBite, x1 - crownR, yBite);
          ctx.lineTo(x0 + crownR, yBite);
          ctx.quadraticCurveTo(x0 + 0.5, yBite, x0 + 0.5, yBite + crownR);
        }
        ctx.closePath();
        ctx.fill();

        // Subtle dark interdental shadow gap
        ctx.strokeStyle = 'rgba(42, 18, 22, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();

        curX += wPx;
      }
    };

    drawArch(true);
    drawArch(false);
  });

  const material = new THREE.MeshPhysicalMaterial({
    map,
    roughness: 0.22,
    metalness: 0.0,
    clearcoat: 0.65,
    clearcoatRoughness: 0.14,
    envMapIntensity: 0.45,
    side: THREE.DoubleSide,
  });
  return { material, map };
}

/** Realistic soft moist tongue material. */
export function createTongueMaterial(): { material: THREE.MeshStandardMaterial; map: THREE.Texture } {
  const map = makeProceduralTexture(128, 128, '#aa5d63', (ctx, S) => {
    const g = ctx.createLinearGradient(0, S, 0, 0); // v=0 rear -> v=1 tip
    g.addColorStop(0, '#5a2329');
    g.addColorStop(0.55, '#9d4c54');
    g.addColorStop(1, '#bd6a70');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    // Subtle center median sulcus groove
    ctx.strokeStyle = 'rgba(65, 22, 28, 0.35)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(S * 0.5, S * 0.9);
    ctx.lineTo(S * 0.5, S * 0.18);
    ctx.stroke();
  });
  const material = new THREE.MeshStandardMaterial({
    map,
    roughness: 0.34,
    metalness: 0.0,
    envMapIntensity: 0.35,
    side: THREE.DoubleSide,
  });
  return { material, map };
}

/** Backwards-compatible solid ivory teeth helper if imported externally. */
export function createTeethMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ebe4d6'),
    roughness: 0.28,
    metalness: 0.0,
    envMapIntensity: 0.45,
  });
}

/** Skinned inverted-hull ink outline shader for SkinnedMesh anime cel, illustrated & 2D modes. */
export function createSkinnedOutlineMaterial(lineColor: string, thickness = 0.0022, useOutlineMask = false): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uThickness: { value: thickness },
      uOutlineOpacity: { value: 1 },
      uOutlineColor: { value: new THREE.Color(lineColor) },
      uFlat2D: FLAT_ANIME_UNIFORMS.uFlat2D,
      uFlatInkGain: FLAT_ANIME_UNIFORMS.uFlatInkGain,
      uFlatInkColor: FLAT_ANIME_UNIFORMS.uFlatInkColor,
      uDqsWeight: DQS_SKINNING_UNIFORMS.uDqsWeight,
      uDqsLegOnly: DQS_SKINNING_UNIFORMS.uDqsLegOnly,
    },
    vertexShader: injectDqsSkinningGlsl(`
      uniform float uThickness;
      uniform float uFlat2D;
      uniform float uFlatInkGain;
      ${useOutlineMask ? 'attribute float aOutlineMask;\nvarying float vOutlineMask;' : ''}
      #ifdef INK_LINES
      ${INK_HULL_PARS_GLSL}
      ${INK_HULL_WIDTH_GLSL}
      #endif
      #include <common>
      #include <morphtarget_pars_vertex>
      #include <skinning_pars_vertex>
      void main() {
        #include <morphinstance_vertex>
        #include <beginnormal_vertex>
        #include <morphnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <morphtarget_vertex>
        float mask = ${useOutlineMask ? 'aOutlineMask' : '1.0'};
        ${useOutlineMask ? 'vOutlineMask = mask;' : ''}
        #include <skinning_vertex>
        // objectNormal has already been skinned. Offset in the same space,
        // otherwise the joint rotation is applied a second time at bends.
        vec4 view = modelViewMatrix * vec4(transformed, 1.0);
        // Orthographic cameras encode constant 1 / halfHeight in projectionMatrix[1][1] and projectionMatrix[3][3] == 1.
        bool isOrtho = projectionMatrix[3][3] > 0.5;
        float height = isOrtho
          ? (2.0 / max(0.0001, projectionMatrix[1][1]))
          : (2.0 * max(0.0, -view.z) / max(0.0001, projectionMatrix[1][1]));
        float width = isOrtho
          ? clamp(height * 0.0021 * uFlatInkGain, 0.00035, 0.0056) * smoothstep(0.04, 0.18, height)
          : min(uThickness * mix(1.0, uFlatInkGain, uFlat2D), height * mix(0.0012, 0.0022 * uFlatInkGain, uFlat2D)) * smoothstep(0.08, 0.38, height);
        #ifdef HEAD_CONTOUR
        // Protect the facial contour from subpixel breakup in portrait views.
        if(!isOrtho) width=max(width,min(uThickness,height*0.0023)*smoothstep(0.035,0.13,height));
        #endif
        #ifdef INK_LINES
        width = inkHullWidth(width, height, -view.z, mix(1.0, uFlatInkGain / 1.15, uFlat2D));
        #endif
        view.xyz += normalize(normalMatrix * objectNormal) * (width * mask);
        gl_Position = projectionMatrix * view;
        #ifdef HEAD_CONTOUR
        // Set back, so it shows round the head and under the chin but not through skin that only curves away.
        vec4 back = projectionMatrix * vec4(view.xy, view.z - 0.05, 1.0);
        gl_Position.z = back.z / back.w * gl_Position.w;
        #endif
      }
    `),
    fragmentShader: `
      uniform vec3 uOutlineColor;
      uniform float uOutlineOpacity;
      uniform float uFlat2D;
      uniform vec3 uFlatInkColor;
      ${useOutlineMask ? 'varying float vOutlineMask;' : ''}
      void main() {
        ${useOutlineMask ? 'if (vOutlineMask < 0.02) discard;' : ''}
        gl_FragColor = vec4(mix(uOutlineColor, uFlatInkColor, uFlat2D), uOutlineOpacity);
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    depthWrite: true,
  });
  attachDqsToMaterial(mat);
  return mat;
}
