import * as THREE from 'three';
import type { ArtStyleRender } from '@lifesim/images';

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
uniform float uAlphaTest;

void main() {
  vec4 tex = uUseMap > 0.5 ? texture2D(uMap, vUv) : vec4(1.0);
  if (tex.a < uAlphaTest) discard;

  vec3 nGeo = normalize(vWorldNormal);
  if (!gl_FrontFacing) nGeo = -nGeo;
  vec3 nFace = normalize(mix(nGeo, normalize(vHeadSphereDir), clamp(uFaceNormalBlend, 0.0, 1.0)));
  vec3 lDir = normalize(uKeyLightDir);
  vec3 vDir = normalize(cameraPosition - vWorldPos);

  float ndl = dot(nFace, lDir);

  // Soft painterly vs crisp cel shadow transition
  float shadowSoft = mix(0.24, 0.055, clamp(uCelMix, 0.0, 1.0));
  float litMask = smoothstep(-0.08 - shadowSoft, 0.14 + shadowSoft, ndl);
  float hiMask = smoothstep(0.46, 0.68, ndl);

  // Warm subsurface scatter band right along the light terminator
  float termBand = exp(-pow(abs(ndl - 0.04) / 0.16, 2.0)) * (1.0 - hiMask * 0.5);

  vec3 albedo = uUseMap > 0.5 ? tex.rgb : uColorBase;
  vec3 litCol = albedo * mix(vec3(1.0), clamp(uColorHigh / max(uColorBase, vec3(0.012)), vec3(1.0), vec3(1.65)), hiMask * 0.32);

  // Preserve texture detail in shadow by tinting toward cool shadow core + warm subsurface
  vec3 shadowRatio = clamp(uColorCore / max(uColorBase, vec3(0.08)), vec3(0.42), vec3(0.92));
  vec3 coreShadowed = albedo * mix(vec3(1.0), shadowRatio, 0.86);
  vec3 subTint = mix(coreShadowed, albedo * clamp(uColorSub / max(uColorBase, vec3(0.08)), vec3(0.55), vec3(1.08)), 0.72);
  vec3 shadowedCol = mix(coreShadowed, subTint, clamp(termBand * 1.1, 0.0, 1.0));

  vec3 shaded = mix(shadowedCol, litCol, mix(1.0, litMask, clamp(uShadingStrength, 0.0, 1.0)));
  shaded = mix(shaded, subTint, termBand * 0.25 * clamp(uShadingStrength, 0.0, 1.0));

  // A broad key rolls across the facial planes between the cel bands.
  if (uFaceNormalBlend > 0.0) {
    float diffuse = smoothstep(-0.52, 0.96, ndl);
    vec3 planeColor = albedo * mix(vec3(0.60, 0.54, 0.52), vec3(1.09, 1.075, 1.06), diffuse);
    shaded = mix(shaded, planeColor, 0.78 * uShadingStrength);
  }

  // Key-side anime rim light
  float fresnel = pow(1.0 - max(0.0, dot(nGeo, vDir)), 3.0);
  float rimDir = smoothstep(-0.25, 0.65, dot(nGeo, lDir));
  float rimMask = smoothstep(0.32, 0.78, fresnel * (0.45 + 0.55 * rimDir));
  shaded += min(uColorRim, albedo + vec3(0.035)) * (rimMask * clamp(uRimStrength, 0.0, 1.0) * 0.28);

  gl_FragColor = vec4(shaded, tex.a);
  #include <colorspace_fragment>
}
`;

const OUTLINE_VERTEX_SHADER = /* glsl */ `
uniform float uThickness;
void main() {
  vec3 displaced = position + normalize(normal) * uThickness;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
}
`;

const OUTLINE_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uOutlineColor;
void main() {
  gl_FragColor = vec4(uOutlineColor, 1.0);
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
  const shading = R ? Math.min(1, 0.45 + R.shading * 0.55) : 0.85;
  const celMix = R?.cel ? 0.88 : 0.35;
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
      uKeyLightDir: { value: new THREE.Vector3(-0.52, 0.62, 0.72).normalize() },
      uShadingStrength: { value: shading },
      uCelMix: { value: celMix },
      uRimStrength: { value: rimStrength },
      uFaceNormalBlend: { value: opts.faceNormalBlend ?? 0 },
      uHeadCenterLocal: { value: opts.headCenterLocal?.clone() ?? new THREE.Vector3(0, 0.1, 0) },
      uAlphaTest: { value: opts.alphaTest ?? 0.05 },
    },
  });
}

export function createOutlineMesh(sourceMesh: THREE.Mesh, lineColor: string, thickness = 0.0032): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    vertexShader: OUTLINE_VERTEX_SHADER,
    fragmentShader: OUTLINE_FRAGMENT_SHADER,
    side: THREE.BackSide,
    uniforms: {
      uThickness: { value: thickness },
      uOutlineColor: { value: new THREE.Color(lineColor) },
    },
  });
  const outline = new THREE.Mesh(sourceMesh.geometry, mat);
  outline.userData.isOutline = true;
  outline.userData.baseColor = lineColor;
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
