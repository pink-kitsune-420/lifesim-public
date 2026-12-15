import * as THREE from 'three';
import { NAIL_FINISHES, type NailFinishId, type RigPalette, hexToRgb, mixHex, type CharacterRamps } from '@lifesim/bundled';
import type { ArtStyleRender } from '@lifesim/images';
import { FLAT_ANIME_UNIFORMS } from './flat-anime-uniforms';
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
    return sin(a * 22.0 + sin(r * 1.7) * 0.9 + sin(a * 5.0) * 0.6) * smoothstep(0.15, 1.0, r);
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
`;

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
  const rimColor = new THREE.Color(lighting.rimColor);
  const sssStrength = lerp(0.36, 0.14, profile.celMix);
  const celMix = profile.celMix;
  const painterly = profile.painterlyStrength;
  const illustrated = profile.theme === 'semi-realistic-illustrated' ? 1.0 : 0.0;
  const realism = profile.theme === 'editorial-realism' ? 1.0 : 0.0;
  const rimStrength = clamp(render.rimLight * (profile.theme === 'soft-anime-cel' ? 0.34 : 0.28), 0.06, 0.42);
  mat.userData.perfusionUniforms = perfusionUniforms;
  // Channels live on the shared perfusion object so every material made from it animates together.
  if (!perfusionUniforms.uDetailChannels || !perfusionUniforms.uTintChannels) Object.assign(perfusionUniforms, createSurfaceChannelUniforms());
  if (!perfusionUniforms.uReliefSlots || !perfusionUniforms.uReliefAA) {
    const fresh = createSurfaceChannelUniforms();
    Object.assign(perfusionUniforms, { uReliefSlots: fresh.uReliefSlots, uReliefAA: fresh.uReliefAA });
  }
  const channelUniforms = perfusionUniforms as SkinPerfusionUniforms & SurfaceChannelUniforms;
  const detailScale = rigStyleInfo(profile).detailScale;

  const live = { fingers: new THREE.Vector4(0, 0, 0, 0), toes: new THREE.Vector4(0, 0, 0, 0) };
  liveFinishes.set(mat, live);
  mat.onBeforeCompile = (shader) => {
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
    shader.uniforms.uRimStrength = { value: rimStrength };
    shader.uniforms.uFlushStrength = perfusionUniforms.uFlushStrength;
    shader.uniforms.uFlushColor = perfusionUniforms.uFlushColor;
    shader.uniforms.uPulseMod = perfusionUniforms.uPulseMod;
    shader.uniforms.uDetailChannels = channelUniforms.uDetailChannels;
    shader.uniforms.uTintChannels = channelUniforms.uTintChannels;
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
        attribute vec4 nailBed;
        attribute vec4 regionTint;
        varying vec4 vNailBed;
        varying vec4 vRegionTint;
        attribute vec2 skinStretch;
        varying vec2 vSkinStretch;
        varying vec3 vSkinRest;
        attribute vec4 regionDetail;
        varying vec4 vRegionDetail;
        attribute vec4 regionDetail2;
        varying vec4 vRegionDetail2;
        attribute vec4 regionTintDyn;
        varying vec4 vRegionTintDyn;
        attribute vec4 regionDisc;
        varying vec4 vRegionDisc;
        attribute vec4 regionDiscColor;
        varying vec4 vRegionDiscColor;
        attribute vec3 aFaceFlatNormal;
        attribute float aFaceFlatMask;
        varying vec3 vFlatFaceNormView;
        varying float vFlatFaceMask;`,
      )
      .replace(
        '#include <skinnormal_vertex>',
        `#include <skinnormal_vertex>
        vec3 flatObjNorm = aFaceFlatNormal;
        if (aFaceFlatMask > 0.001 && dot(flatObjNorm, flatObjNorm) > 0.01) {
          #ifdef USE_SKINNING
          flatObjNorm = vec4(skinMatrix * vec4(flatObjNorm, 0.0)).xyz;
          #endif
          float fNormLen = length(flatObjNorm);
          vFlatFaceNormView = fNormLen > 1e-4 ? normalize(normalMatrix * (flatObjNorm / fNormLen)) : vec3(0.0, 0.0, 1.0);
        } else {
          vFlatFaceNormView = vec3(0.0, 0.0, 1.0);
        }
        vFlatFaceMask = aFaceFlatMask;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef STUDIO_CAVITY
        vPortDepth = portDepth;
        #endif
        vNailBed = nailBed;
        vRegionTint = regionTint;
        vSkinStretch = skinStretch;
        vSkinRest = position;
        vRegionDetail = regionDetail;
        vRegionDetail2 = regionDetail2;
        vRegionTintDyn = regionTintDyn;
        vRegionDisc = regionDisc;
        vRegionDiscColor = regionDiscColor;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // Texture-independent details on the nail bed. Coordinates are
        // premultiplied to avoid pulling the design across the cuticle.
        float plate = 0.0;
        float nailRoughness = 0.36;
        if (vNailBed.z > 0.20) {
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

        // Per-pixel disc pigment (T-2555): beneath the per-vertex tint, round at every tessellation. w = 1 - strength,
        // so meshes without the attribute (0, 0, 0, 1) draw none.
        float discS = clamp(1.0 - vRegionDiscColor.w, 0.0, 1.0);
        float discW = 0.0;
        if (discS > 0.001 || vRegionTintDyn.z > 0.5) {
          float discR = length(vRegionDisc.xy);
          discW = 1.0 - smoothstep(vRegionDisc.z, max(vRegionDisc.w, vRegionDisc.z + 0.01), discR);
          diffuseColor.rgb = mix(diffuseColor.rgb, vRegionDiscColor.rgb, discS * discW);
        }
        float regionTintW = clamp(1.0 - vRegionTint.w, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vRegionTint.rgb, regionTintW);
        // Animated tint channels (T-2527): flush, pigment darkening.
        if (vRegionTintDyn.y > 0.001) {
          vec4 tintCh = uTintChannels[clamp(int(vRegionTintDyn.x + 0.5), 0, ${SURFACE_CHANNEL_COUNT - 1})];
          diffuseColor.rgb = mix(diffuseColor.rgb, tintCh.rgb, clamp(vRegionTintDyn.y * tintCh.w, 0.0, 1.0));
        }
        if (vRegionTintDyn.z > 0.5 && discW > 0.0) {
          vec4 discCh = uTintChannels[clamp(int(vRegionTintDyn.z + 0.5), 0, ${SURFACE_CHANNEL_COUNT - 1})];
          diffuseColor.rgb = mix(diffuseColor.rgb, discCh.rgb, discW * vRegionTintDyn.w * discCh.w);
        }
        float skinTaut = clamp(vSkinStretch.x, 0.0, 1.0);
        float skinBunch = clamp(-vSkinStretch.x, 0.0, 1.0);
        // Taut skin blanches: lighter and less saturated where it is stretched over the tissue below.
        float skinLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(skinLum) * 1.12 + uSubsurfaceColor * 0.06, skinTaut * 0.34);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor *= 1.0 - 0.38 * skinTaut;
        roughnessFactor = mix(roughnessFactor, 0.88, uPainterly * 0.52);
        roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.86, uRealism * 0.65);
        roughnessFactor = mix(roughnessFactor, nailRoughness, plate);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        float wh = 0.0;
        bool skinBump = skinBunch > 0.01;
        if (skinBump) {
          // Fine wrinkles where skin bunches: a bind-space ridge pattern.
          vec3 wp = vSkinRest * 1000.0;
          float wr = sin(wp.y * 0.92 + sin(wp.x * 0.37) * 1.7 + wp.z * 0.21) * 0.6 + sin(wp.x * 0.61 - wp.z * 0.53) * 0.4;
          wh = wr * skinBunch * 0.00028;
        }
        // Region micro-relief (T-2527), two slots: pattern + 8 × channel, amplitude in mm. Low samples slot A only
        // (uReliefSlots, T-2531); the branch is on a uniform, so control flow stays uniform for the derivatives.
        float relief = regionRelief(vRegionDetail);
        if (uReliefSlots > 1.5) relief += regionRelief(vRegionDetail2);
        wh += relief * 0.001 * uDetailScale;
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
        }`,
      )
      .replace(
        '#include <common>',
        `#include <common>
        varying vec4 vNailBed;
        varying vec4 vRegionTint;
        #ifdef STUDIO_CAVITY
        varying float vPortDepth;
        #endif
        uniform vec3 uSubsurfaceColor;
        uniform vec3 uShadowColor;
        uniform vec3 uRimColor;
        uniform float uSssStrength;
        uniform float uCelMix;
        uniform float uPainterly;
        uniform float uIllustrated;
        uniform float uRealism;
        uniform float uRimStrength;
        uniform float uFlushStrength;
        uniform vec3 uFlushColor;
        uniform vec4 uFingerFinish;
        uniform vec4 uToeFinish;
        uniform float uPulseMod;
        varying vec2 vSkinStretch;
        varying vec3 vSkinRest;
        varying vec4 vRegionDetail;
        varying vec4 vRegionDetail2;
        varying vec4 vRegionTintDyn;
        varying vec4 vRegionDisc;
        varying vec4 vRegionDiscColor;
        uniform float uDetailChannels[${SURFACE_CHANNEL_COUNT}];
        uniform vec4 uTintChannels[${SURFACE_CHANNEL_COUNT}];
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
        varying vec3 vFlatFaceNormView;
        varying float vFlatFaceMask;
        #define SKIN_CHANNELS ${SURFACE_CHANNEL_COUNT}
        ${SKIN_DETAIL_GLSL}`,
      )
      .replace(
        '#include <tonemapping_fragment>',
        `
        if (uFlat2D > 0.5) {
          vec3 fNorm = normalize(normal);
          if (vFlatFaceMask > 0.001 && uFlatFaceFlatten > 0.001) {
            fNorm = normalize(mix(fNorm, normalize(vFlatFaceNormView), clamp(vFlatFaceMask * uFlatFaceFlatten, 0.0, 0.96)));
          }
          vec3 fView = normalize(vViewPosition);
          float fNdv = clamp(dot(fNorm, fView), 0.0, 1.0);
          float fTaut = clamp(vSkinStretch.x, 0.0, 1.0);
          float fPress = clamp(vSkinStretch.y, 0.0, 1.0);
          vec3 baseSkin = diffuseColor.rgb;
          float flatFlush = clamp(uFlushStrength * (0.28 + 0.36 * fPress + 0.22 * fTaut) + uPulseMod * 0.04 + fPress * 0.08, 0.0, 0.42);
          baseSkin = mix(baseSkin, mix(baseSkin, uFlushColor, 0.44), flatFlush);

          float isCelMode = 1.0 - step(0.5, uFlatMode);
          float isDrawnMode = step(0.5, uFlatMode) * step(uFlatMode, 1.5);
          float isComicMode = step(1.5, uFlatMode) * step(uFlatMode, 2.5);
          float isWaterMode = step(2.5, uFlatMode) * step(uFlatMode, 3.5);
          float isPixelMode = step(3.5, uFlatMode);
          float comicAmt = max(isComicMode, isCelMode * (1.0 - step(0.5, abs(uFlatTheme - 2.0))) * 0.58);
          float waterAmt = max(isWaterMode, isCelMode * (1.0 - step(0.5, abs(uFlatTheme - 3.0))) * 0.88);
          float photoAmt = isCelMode * (1.0 - step(0.5, abs(uFlatTheme - 4.0)));

          float fThresh = mix(-0.04, -0.22, isDrawnMode);
          float effFlatCel = max(uCelMix * (1.0 - max(waterAmt, photoAmt)), uFlatCelMix);
          float fCut = mix(0.11, 0.022, clamp(effFlatCel, 0.0, 1.0));
          fCut = mix(fCut, 0.014, max(isDrawnMode, max(isComicMode, isPixelMode)));
          fCut = mix(fCut, 0.36, clamp(max(waterAmt, photoAmt), 0.0, 1.0));
          float fNdl = dot(fNorm, normalize(vec3(-0.34, 0.58, 0.74)));
          float fLitMask = smoothstep(fThresh - fCut, fThresh + fCut, fNdl);

          vec3 animeShadow = mix(baseSkin * uFlatShadowTint, max(uShadowColor * 1.08, baseSkin * vec3(0.76, 0.64, 0.72)), 0.34);
          vec3 animeLit = baseSkin * mix(1.04, 1.015, isDrawnMode);
          float termEdge = exp(-pow((fNdl - fThresh) / max(fCut * 2.1, 0.045), 2.0));
          vec3 warmTerm = mix(uSubsurfaceColor * 1.16, baseSkin * vec3(1.08, 0.78, 0.70), 0.55);
          vec3 flatSkin = mix(animeShadow, animeLit, fLitMask);
          flatSkin = mix(flatSkin, max(flatSkin, warmTerm), termEdge * clamp(uFlatWarmth * 1.5, 0.0, 0.42) * (1.0 - comicAmt * 0.65));

          if (comicAmt > 0.05) {
            vec2 hCell = fract(mat2(0.7071, -0.7071, 0.7071, 0.7071) * (gl_FragCoord.xy / mix(6.2, 5.2, comicAmt))) - 0.5;
            float hDot = 1.0 - smoothstep(0.24, 0.34, length(hCell));
            float shBand = (1.0 - fLitMask) * smoothstep(-0.44, fThresh, fNdl);
            flatSkin = mix(flatSkin, mix(flatSkin * 0.62, uFlatInkColor, 0.46), hDot * shBand * comicAmt * 0.78);
            float coreInk = 1.0 - smoothstep(-0.50, -0.34, fNdl);
            flatSkin = mix(flatSkin, mix(animeShadow * 0.72, uFlatInkColor, 0.34), coreInk * comicAmt * 0.55);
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
          flatSkin += baseSkin * (fRim * mix(0.08, 0.04, isDrawnMode));
          #ifndef STUDIO_CAVITY
          if (uFlatGrazingInk > 0.01) {
            float faceDamp = 1.0 - vFlatFaceMask * mix(0.35, 0.88, isDrawnMode);
            float fGraze = smoothstep(0.14, 0.02, fNdv);
            flatSkin = mix(flatSkin, uFlatInkColor, clamp(fGraze * uFlatGrazingInk * 0.52 * faceDamp, 0.0, 0.26));
          }
          #endif
          #ifdef STUDIO_CAVITY
          float fEnc = 0.25 + 0.75 * smoothstep(0.0, 0.24, vPortDepth);
          flatSkin = mix(flatSkin, flatSkin * vec3(0.72, 0.58, 0.64) + vec3(0.04, 0.012, 0.02), fEnc * 0.52);
          #endif
          gl_FragColor.rgb = flatSkin;
        }
        #include <tonemapping_fragment>`,
      )
      .replace(
        '#include <dithering_fragment>',
        `
        if (uFlat2D < 0.5) {
          vec3 nView = normalize(vNormal);
          vec3 vDir = normalize(vViewPosition);
          float ndv = clamp(dot(nView, vDir), 0.0, 1.0);
          float wrapRim = pow(1.0 - ndv, 2.2);
          float perfBoost = 1.0 + uFlushStrength * 0.65 + uPulseMod * 0.12;
          float stTaut = clamp(vSkinStretch.x, 0.0, 1.0);
          float stPress = clamp(vSkinStretch.y, 0.0, 1.0);
          gl_FragColor.rgb += uSubsurfaceColor * (wrapRim * uSssStrength * 0.34 * perfBoost);
          // Thin, taut skin lets more subsurface light through.
          gl_FragColor.rgb += uSubsurfaceColor * (stTaut * uSssStrength * 0.22);
          // Flush concentrates where tension and contact are high (blood pushed to the edges of a press or a stretch).
          float flushFocus = 1.0 + 1.6 * stPress + 0.8 * stTaut;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * 0.9 + uFlushColor * 0.24, clamp(uFlushStrength * (0.28 + 0.36 * wrapRim) * flushFocus + uPulseMod * 0.04 + stPress * 0.1, 0.0, 0.5));
          float lum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
          if (uRealism > 0.5) {
            // Photographic editorial studio: subtle micro-contrast S-curve and natural specular clarity.
            vec3 contrasted = mix(gl_FragColor.rgb * 0.92, gl_FragColor.rgb * 1.08, smoothstep(0.16, 0.62, lum));
            gl_FragColor.rgb = mix(gl_FragColor.rgb, contrasted, 0.55);
          }
          if (uIllustrated > 0.5) {
            // Graphic-novel illustration: richer midtone chroma with cool-violet shadows vs warm key highlights.
            vec3 satBase = mix(vec3(lum), gl_FragColor.rgb, 1.14);
            float shIll = 1.0 - smoothstep(0.18, 0.46, lum);
            vec3 coolIll = satBase * vec3(0.86, 0.88, 1.06);
            vec3 warmIll = satBase * vec3(1.06, 1.02, 0.96);
            gl_FragColor.rgb = mix(warmIll, coolIll, shIll * 0.65);
          }
          if (uPainterly > 0.05) {
            // Gouache / oil brushwork grain in bind-space + warm terracotta shadow bounce and sunlit cream highlights.
            vec3 bp = vSkinRest * 92.0;
            float stroke = sin(bp.x * 1.4 + sin(bp.y * 0.9) * 1.8) * 0.5 + sin(bp.y * 2.1 - bp.z * 1.3) * 0.5;
            float shadowMask = 1.0 - smoothstep(0.16, 0.56, lum);
            float litWarm = smoothstep(0.42, 0.78, lum);
            vec3 gouache = gl_FragColor.rgb * (1.0 + stroke * 0.048 * uPainterly);
            gouache = mix(gouache, max(gouache * vec3(1.02, 0.88, 0.76), uSubsurfaceColor * 1.14), 0.46 * shadowMask);
            gouache = mix(gouache, gouache * vec3(1.07, 1.03, 0.92), 0.38 * litWarm);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, gouache, uPainterly);
          }
          if (uCelMix > 0.05) {
            // Multi-band anime shading: crisp 3-step cel quantization with unclipped skin/face tones and warm terminator.
            float sharpness = mix(0.14, 0.028, uCelMix);
            float celStep = smoothstep(0.24 - sharpness, 0.24 + sharpness, lum);
            float hiStep = smoothstep(0.56 - sharpness * 0.9, 0.56 + sharpness * 0.9, lum);
            float termBand = exp(-pow((lum - 0.24) / mix(0.14, 0.065, uCelMix), 2.0));
            vec3 celShadow = mix(gl_FragColor.rgb * 0.72, uShadowColor * 1.04, mix(0.36, 0.52, uCelMix));
            vec3 celLit = gl_FragColor.rgb * mix(1.0, 1.04, uCelMix);
            vec3 hiCap = min(celLit * 1.04 + vec3(0.01, 0.008, 0.006), vec3(0.86));
            vec3 celHi = mix(celLit, hiCap, hiStep * smoothstep(0.65, 0.96, uCelMix));
            vec3 celCol = mix(celShadow, celHi, celStep);
            celCol = mix(celCol, max(celCol, uSubsurfaceColor * 1.02), termBand * mix(0.22, 0.14, uCelMix));
            gl_FragColor.rgb = mix(gl_FragColor.rgb, celCol, mix(uCelMix * 0.78, 0.92, smoothstep(0.7, 0.96, uCelMix)));
          }
          float rimBand = smoothstep(mix(0.62, 0.46, uCelMix), 0.92, 1.0 - ndv);
          gl_FragColor.rgb += uRimColor * (rimBand * uRimStrength);
          #ifdef STUDIO_CAVITY
          // Fade the exposed-skin lighting into a softer local bounce.
          // Preserve a hint of reflection and the current surface pigment.
          float enclosure = 0.25 + 0.75 * smoothstep(0.0, 0.24, vPortDepth);
          vec3 bounce = sqrt(max(diffuseColor.rgb, vec3(0.0))) * vec3(0.6,0.46,0.5);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * 0.15 + bounce, enclosure);
          #endif
        }
        #include <dithering_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => `universal-skin-v12-${profile.theme}-${celMix.toFixed(2)}-${painterly.toFixed(2)}`;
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
  side?: THREE.Side;
  vertexColors?: boolean;
  featherAlpha?: number;
}

export function createMatchingSkinMaterial(opts: MatchingSkinMaterialOptions): THREE.MeshPhysicalMaterial {
  const lighting = resolveStudioLighting(opts.render);
  const useVertexColors = opts.vertexColors ?? false;
  const tintMix = clamp(opts.tintMix ?? 0, 0, 1);
  // Avoid Three.js multiplying material.color * vertexColor when vertex colors encode direct skin hues.
  const baseHex = opts.baseColorOverride ?? (useVertexColors && opts.tintMix === undefined ? '#ffffff' : opts.ramps.skin.base);
  const color = new THREE.Color(baseHex);
  if (opts.tintHex && tintMix > 0) color.lerp(new THREE.Color(opts.tintHex), tintMix);
  const featherAlpha = clamp(opts.featherAlpha ?? 1, 0, 1);
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    roughness: opts.roughness ?? 0.6,
    metalness: 0,
    clearcoat: opts.clearcoat ?? 0,
    clearcoatRoughness: 0.32,
    envMapIntensity: lighting.envIntensity,
    side: opts.side ?? THREE.FrontSide,
    vertexColors: useVertexColors,
    transparent: featherAlpha < 1,
    opacity: featherAlpha,
    depthWrite: featherAlpha >= 0.98,
  });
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

  // 1. Creamy off-white sclera + peripheral rose warmth
  const scleraGrad = ctx.createRadialGradient(cx, cy, maxR * 0.25, cx, cy, maxR);
  scleraGrad.addColorStop(0, isCel ? '#fbf8f4' : '#f3ede7');
  scleraGrad.addColorStop(0.68, isCel ? '#f2ece6' : '#e9e0d8');
  scleraGrad.addColorStop(1, '#d1b5ae');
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
  const irisRx = arch === 'classic-90s' ? irisR * 0.88 : irisR;
  const irisRy = arch === 'classic-90s' ? irisR * 1.12 : arch === 'soft-moe' ? irisR * 1.05 : irisR;
  const pupilR =
    irisR * lerp(0.34, 0.42, profile.stylization) * (arch === 'sharp-cool' ? 0.88 : arch === 'soft-moe' ? 1.06 : 1.0) * clamp(pupilScale, 0.85, 1.24);

  // 2. Layered Iris
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, irisRx * 1.03, irisRy * 1.03, 0, 0, Math.PI * 2);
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

  // Pupil
  const pupilGrad = ctx.createRadialGradient(cx, cy, pupilR * 0.65, cx, cy, pupilR);
  pupilGrad.addColorStop(0, ramps.iris.pupil);
  pupilGrad.addColorStop(0.86, '#0b0d14');
  pupilGrad.addColorStop(1, 'rgba(12,14,22,0)');
  ctx.fillStyle = pupilGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, pupilR * 1.04, 0, Math.PI * 2);
  ctx.fill();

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

  // Upper eyelid shadow arc
  const lidAO = ctx.createLinearGradient(0, cy - maxR * 0.55, 0, cy + maxR * 0.1);
  lidAO.addColorStop(0, isCel ? 'rgba(22, 16, 28, 0.50)' : 'rgba(22, 15, 20, 0.36)');
  lidAO.addColorStop(0.45, 'rgba(24, 18, 24, 0.14)');
  lidAO.addColorStop(1, 'rgba(24, 18, 24, 0)');
  ctx.fillStyle = lidAO;
  ctx.fillRect(0, 0, S, S);

  // Archetype-specific anime catchlights
  const catchAlpha = arch === 'soft-moe' || arch === 'classic-90s' ? 0.94 : isCel ? 0.84 : isPainterly ? 0.52 : 0.34;
  ctx.fillStyle = `rgba(255, 253, 250, ${catchAlpha})`;
  ctx.beginPath();
  if (arch === 'classic-90s') {
    ctx.ellipse(cx - irisRx * 0.32, cy - irisRy * 0.36, irisRx * 0.24, irisRy * 0.13, -0.15, 0, Math.PI * 2);
  } else if (arch === 'sharp-cool') {
    ctx.ellipse(cx - irisRx * 0.34, cy - irisRy * 0.32, irisRx * 0.16, irisRy * 0.08, -0.6, 0, Math.PI * 2);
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
): { material: THREE.MeshPhysicalMaterial; map: THREE.Texture } {
  const lighting = resolveStudioLighting(render);
  const map = makeProceduralTexture(512, 512, ramps.iris.mid, (ctx) => {
    paintUniversalEyeCanvas(ctx.canvas, ramps, render, profile, pupilScale, faceArchetype);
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
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFlat2D = FLAT_ANIME_UNIFORMS.uFlat2D;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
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
          gl_FragColor.rgb = eCol + totalEmissiveRadiance;
        }
        #include <tonemapping_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `universal-eye-v3-${profile.theme}-${faceArchetype ?? 'auto'}`;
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

function attachHairHaloAndCelHook(mat: THREE.MeshStandardMaterial, ramps: CharacterRamps, profile: RigStyleProfile, suffix: string) {
  const specularCol = new THREE.Color(ramps.hair.specular);
  const deepCol = new THREE.Color(ramps.hair.deepShade);
  const haloStrength = profile.hairHaloStrength;
  const celMix = profile.celMix;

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
        uniform vec3 uFlatInkColor;`,
      )
      .replace(
        '#include <tonemapping_fragment>',
        `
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
          vec3 hDark = mix(diffuseColor.rgb * 0.70, uHairShadow, 0.45);
          vec3 hCol = mix(hDark, diffuseColor.rgb * 1.06, hLit);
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
          vec3 hairHighlight = diffuseColor.rgb * 1.56 + uHaloColor * 0.14;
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
        if (uFlat2D < 0.5) {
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
  mat.customProgramCacheKey = () => `universal-hair-v7-${suffix}-${profile.theme}-${celMix.toFixed(2)}`;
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
  attachHairHaloAndCelHook(material, ramps, profile, 'cap');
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
  attachHairHaloAndCelHook(material, ramps, profile, 'strand');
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
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uClothCel = { value: celMix };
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
        uniform float uClothCel;
        uniform float uClothPainterly;
        uniform float uClothIll;
        uniform float uFlat2D;
        uniform float uFlatCelMix;
        uniform vec3 uFlatInkColor;
        uniform float uFlatGrazingInk;
        uniform float uFlatMode;
        uniform float uFlatTheme;
        uniform vec3 uFlatShadowTint;`,
      )
      .replace(
        '#include <tonemapping_fragment>',
        `
        if (uFlat2D > 0.5) {
          vec3 cNorm = normalize(normal);
          vec3 cView = normalize(vViewPosition);
          float cNdv = clamp(dot(cNorm, cView), 0.0, 1.0);
          float cNdl = dot(cNorm, normalize(vec3(-0.32, 0.58, 0.74)));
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
          vec3 cDark = diffuseColor.rgb * mix(vec3(0.68, 0.67, 0.78), uFlatShadowTint, 0.55);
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
          cFlat += diffuseColor.rgb * (cRim * 0.1);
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
          if (uClothCel > 0.05) {
            float cSharp = mix(0.08, 0.016, uClothCel);
            float cStep = smoothstep(0.25 - cSharp, 0.25 + cSharp, cLum);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(gl_FragColor.rgb * 0.72, gl_FragColor.rgb * 1.08, cStep), mix(uClothCel * 0.72, 0.90, smoothstep(0.7, 0.96, uClothCel)));
          }
        }
        #include <dithering_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `universal-cloth-v5-${profile?.theme ?? 'std'}-${celMix.toFixed(2)}-${painterly.toFixed(2)}`;

  return { material, map };
}

export function createMouthCavityMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffffff'),
    emissive: new THREE.Color('#24070d'),
    emissiveIntensity: 0.28,
    roughness: 0.36,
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
  return new THREE.ShaderMaterial({
    uniforms: {
      uThickness: { value: thickness },
      uOutlineColor: { value: new THREE.Color(lineColor) },
      uFlat2D: FLAT_ANIME_UNIFORMS.uFlat2D,
      uFlatInkGain: FLAT_ANIME_UNIFORMS.uFlatInkGain,
      uFlatInkColor: FLAT_ANIME_UNIFORMS.uFlatInkColor,
    },
    vertexShader: `
      uniform float uThickness;
      uniform float uFlat2D;
      uniform float uFlatInkGain;
      ${useOutlineMask ? 'attribute float aOutlineMask;\nvarying float vOutlineMask;' : ''}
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
          ? clamp(height * 0.0026 * uFlatInkGain, 0.00042, 0.0068) * smoothstep(0.04, 0.18, height)
          : min(uThickness, height * 0.0012) * smoothstep(0.08, 0.38, height);
        view.xyz += normalize(normalMatrix * objectNormal) * (width * mask);
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: `
      uniform vec3 uOutlineColor;
      uniform float uFlat2D;
      uniform vec3 uFlatInkColor;
      ${useOutlineMask ? 'varying float vOutlineMask;' : ''}
      void main() {
        ${useOutlineMask ? 'if (vOutlineMask < 0.02) discard;' : ''}
        gl_FragColor = vec4(mix(uOutlineColor, uFlatInkColor, uFlat2D), 1.0);
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    depthWrite: true,
  });
}
