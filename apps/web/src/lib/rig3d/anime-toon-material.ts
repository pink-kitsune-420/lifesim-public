import * as THREE from 'three';
import type { ArtStyleRender } from '@lifesim/images';
import { FLAT_ANIME_UNIFORMS } from './flat-anime-uniforms';
import { INK_HULL_PARS_GLSL, INK_HULL_WIDTH_GLSL } from './ink-lines';

export interface AnimeToonOptions {
  baseColor: string;
  highlightColor?: string;
  subsurfaceColor?: string;
  shadowColor?: string;
  rimColor?: string;
  map?: THREE.Texture | null;
  render?: ArtStyleRender;
  faceNormalBlend?: number;
  headCenterLocal?: THREE.Vector3;
  isHair?: boolean;
  hairSheen?: number;
  side?: THREE.Side;
  transparent?: boolean;
  alphaTest?: number;
}

const VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vHeadSphereDir;

uniform vec3 uHeadCenterLocal;

void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vec3 hcWorld = (modelMatrix * vec4(uHeadCenterLocal, 1.0)).xyz;
  vec3 d = wp.xyz - hcWorld;
  vHeadSphereDir = length(d) > 0.0001 ? normalize(d) : vec3(0.0, 0.0, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAGMENT_SHADER = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vHeadSphereDir;

uniform sampler2D uMap;
uniform float uUseMap;
uniform vec3 uColorHigh;
uniform vec3 uColorBase;
uniform vec3 uColorSub;
uniform vec3 uColorCore;
uniform vec3 uColorRim;
uniform vec3 uKeyLightDir;
uniform float uShadingStrength;
uniform float uCelMix;
uniform float uRimStrength;
uniform float uFaceNormalBlend;
uniform float uIsHair;
uniform float uHairSheen;
uniform float uAlphaTest;

void main() {
  vec4 tex = uUseMap > 0.5 ? texture2D(uMap, vUv) : vec4(1.0);
  if (tex.a < uAlphaTest) discard;

  vec3 nGeo = normalize(vWorldNormal);
  if (!gl_FrontFacing) nGeo = -nGeo;
  vec3 nSphere = normalize(vHeadSphereDir);
  vec3 nFace = normalize(mix(nGeo, nSphere, clamp(uFaceNormalBlend, 0.0, 1.0)));
  vec3 lDir = normalize(uKeyLightDir);
  vec3 vDir = normalize(cameraPosition - vWorldPos);

  float ndl = dot(nFace, lDir);

  // Soft painterly vs crisp cel shadow transition
  float shadowSoft = mix(0.26, 0.045, clamp(uCelMix, 0.0, 1.0));
  float litMask = smoothstep(-0.08 - shadowSoft, 0.16 + shadowSoft, ndl);
  float hiMask = smoothstep(0.46, 0.7, ndl);

  // Warm subsurface scatter band along the light terminator (prevents grey/muddy skin shadows)
  float termBand = exp(-pow(abs(ndl - 0.04) / 0.18, 2.0)) * (1.0 - hiMask * 0.5);

  vec3 albedo = uUseMap > 0.5 ? tex.rgb : uColorBase;
  vec3 litCol = albedo * mix(vec3(1.0), clamp(uColorHigh / max(uColorBase, vec3(0.015)), vec3(1.0), vec3(1.55)), hiMask * 0.36);

  vec3 shadowRatio = clamp(uColorCore / max(uColorBase, vec3(0.08)), vec3(0.48), vec3(0.94));
  vec3 coreShadowed = albedo * mix(vec3(1.0), shadowRatio, 0.82);
  vec3 subTint = mix(coreShadowed, albedo * clamp(uColorSub / max(uColorBase, vec3(0.08)), vec3(0.62), vec3(1.12)), 0.78);
  vec3 shadowedCol = mix(coreShadowed, subTint, clamp(termBand * 1.15, 0.0, 1.0));

  float sh = clamp(uShadingStrength, 0.0, 1.0);
  vec3 shaded = mix(shadowedCol, litCol, mix(1.0, litMask, sh));
  shaded = mix(shaded, subTint, termBand * 0.28 * sh);

  // Subtle wrap-diffuse continuity on facial planes (never overrides toon warmth with grey)
  if (uFaceNormalBlend > 0.0) {
    float wrapNdl = clamp(ndl * 0.5 + 0.5, 0.0, 1.0);
    float microNdl = clamp(dot(nGeo, lDir) * 0.5 + 0.5, 0.0, 1.0);
    float gentlePlane = mix(wrapNdl, microNdl, 0.25 * (1.0 - clamp(uCelMix, 0.0, 1.0)));
    vec3 planeTint = mix(subTint, litCol, smoothstep(0.28, 0.78, gentlePlane));
    shaded = mix(shaded, planeTint, 0.22 * sh * (1.0 - uCelMix * 0.6));
  }

  // Anisotropic anime hair halo sheen band across the upper crown/strands
  if (uIsHair > 0.5 && uHairSheen > 0.01) {
    vec3 hVec = normalize(lDir + vDir);
    float specBase = max(0.0, dot(nGeo, hVec));
    float bandY = smoothstep(0.18, 0.36, vUv.y) * (1.0 - smoothstep(0.55, 0.76, vUv.y));
    float strandBreak = 0.65 + 0.35 * sin(vUv.x * 95.0);
    float halo = pow(specBase, 14.0) * (0.45 + 0.55 * bandY) * strandBreak;
    shaded = mix(shaded, max(shaded, uColorHigh), clamp(halo * uHairSheen * 0.85, 0.0, 0.85));
  }

  // Key-side anime rim light
  float fresnel = pow(1.0 - max(0.0, dot(nGeo, vDir)), 3.2);
  float rimDir = smoothstep(-0.22, 0.65, dot(nGeo, lDir));
  float rimMask = fresnel * rimDir * clamp(uRimStrength, 0.0, 1.0) * 0.5;
  vec3 finalColor = mix(shaded, uColorRim, clamp(rimMask, 0.0, 0.45));

  gl_FragColor = vec4(finalColor, tex.a);
  #include <colorspace_fragment>
}
`;

const OUTLINE_VERTEX_SHADER = /* glsl */ `
uniform float uThickness;
uniform float uFlat2D;
uniform float uFlatInkGain;
#ifdef INK_LINES
${INK_HULL_PARS_GLSL}
${INK_HULL_WIDTH_GLSL}
#endif
void main() {
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  bool isOrtho = projectionMatrix[3][3] > 0.5;
  float height = isOrtho
    ? (2.0 / max(0.0001, projectionMatrix[1][1]))
    : (2.0 * max(0.0, -view.z) / max(0.0001, projectionMatrix[1][1]));
  float width = isOrtho
    ? clamp(height * 0.0018 * uFlatInkGain, 0.0003, 0.0046) * smoothstep(0.04, 0.18, height)
    : min(uThickness * mix(1.0, uFlatInkGain, uFlat2D), height * mix(0.0014, 0.0022 * uFlatInkGain, uFlat2D)) * smoothstep(0.08, 0.38, height);
  #ifdef INK_LINES
  width = inkHullWidth(width, height, -view.z, mix(1.0, uFlatInkGain / 1.15, uFlat2D));
  #endif
  view.xyz += normalize(normalMatrix * normal) * width;
  gl_Position = projectionMatrix * view;
}
`;

const OUTLINE_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uOutlineColor;
uniform float uFlat2D;
uniform vec3 uFlatInkColor;
void main() {
  gl_FragColor = vec4(mix(uOutlineColor, uFlatInkColor, uFlat2D), 1.0);
  #include <colorspace_fragment>
}
`;

const DEPTH_VERTEX_SHADER = /* glsl */ `
varying float vViewZ;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewZ = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

const DEPTH_FRAGMENT_SHADER = /* glsl */ `
varying float vViewZ;
uniform float uNearDist;
uniform float uFarDist;
void main() {
  float norm = 1.0 - clamp((vViewZ - uNearDist) / max(0.001, uFarDist - uNearDist), 0.0, 1.0);
  gl_FragColor = vec4(vec3(norm), 1.0);
}
`;

export function createAnimeToonMaterial(opts: AnimeToonOptions): THREE.ShaderMaterial {
  const R = opts.render;
  const shading = R ? Math.min(1, 0.42 + R.shading * 0.58) : 0.85;
  const celMix = R?.cel ? 0.9 : 0.3;
  const rimStrength = R ? R.rimLight : 0.55;

  return new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    side: opts.side ?? THREE.FrontSide,
    transparent: Boolean(opts.transparent),
    uniforms: {
      uMap: { value: opts.map ?? null },
      uUseMap: { value: opts.map ? 1 : 0 },
      uColorHigh: { value: new THREE.Color(opts.highlightColor ?? opts.baseColor) },
      uColorBase: { value: new THREE.Color(opts.baseColor) },
      uColorSub: { value: new THREE.Color(opts.subsurfaceColor ?? opts.baseColor) },
      uColorCore: { value: new THREE.Color(opts.shadowColor ?? opts.baseColor) },
      uColorRim: { value: new THREE.Color(opts.rimColor ?? '#fff4dc') },
      uKeyLightDir: { value: new THREE.Vector3(-0.58, 0.44, 0.68).normalize() },
      uShadingStrength: { value: shading },
      uCelMix: { value: celMix },
      uRimStrength: { value: rimStrength },
      uFaceNormalBlend: { value: opts.faceNormalBlend ?? 0 },
      uHeadCenterLocal: { value: opts.headCenterLocal?.clone() ?? new THREE.Vector3(0, 0.1, 0) },
      uIsHair: { value: opts.isHair ? 1 : 0 },
      uHairSheen: { value: opts.hairSheen ?? R?.hairSheen ?? 0.65 },
      uAlphaTest: { value: opts.alphaTest ?? 0.05 },
    },
  });
}

// The outline points back to the mesh that owns it. Keep this runtime link
// out of the JSON metadata copied by Object3D.clone and the GLB exporter.
export function linkOutline(outline: THREE.Object3D, source?: THREE.Object3D) {
  Object.defineProperty(outline.userData, 'sourceMesh', { value: source, writable: true, configurable: true });
}

/** The rigid inverted-hull material (back faces pushed out along the normal). */
export function createOutlineMaterial(lineColor: string, thickness = 0.0032): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: OUTLINE_VERTEX_SHADER,
    fragmentShader: OUTLINE_FRAGMENT_SHADER,
    side: THREE.BackSide,
    uniforms: {
      uThickness: { value: thickness },
      uOutlineColor: { value: new THREE.Color(lineColor) },
      uFlat2D: FLAT_ANIME_UNIFORMS.uFlat2D,
      uFlatInkGain: FLAT_ANIME_UNIFORMS.uFlatInkGain,
      uFlatInkColor: FLAT_ANIME_UNIFORMS.uFlatInkColor,
    },
  });
}

export function createOutlineMesh(sourceMesh: THREE.Mesh, lineColor: string, thickness = 0.0032): THREE.Mesh {
  const mat = createOutlineMaterial(lineColor, thickness);
  const outline = new THREE.Mesh(sourceMesh.geometry, mat);
  outline.userData.isOutline = true;
  outline.userData.baseColor = lineColor;
  linkOutline(outline, sourceMesh);
  outline.name = `${sourceMesh.name || 'mesh'}_outline`;
  return outline;
}

export function createLinearDepthMaterial(nearDist: number, farDist: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: DEPTH_VERTEX_SHADER,
    fragmentShader: DEPTH_FRAGMENT_SHADER,
    uniforms: {
      uNearDist: { value: nearDist },
      uFarDist: { value: farDist },
    },
  });
}
