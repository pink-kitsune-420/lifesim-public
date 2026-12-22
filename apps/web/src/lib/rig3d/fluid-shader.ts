import * as THREE from 'three';
import { FLAT_ANIME_UNIFORMS } from './flat-anime-uniforms';
import { type RigStyleProfile } from './style-profile';

export interface StyleFluidMaterialOptions {
  colorHex?: string;
  opacity?: number;
  viscosity?: number;
  emissiveHex?: string;
  emissiveStrength?: number;
  profile?: RigStyleProfile;
}

/**
 * Style-aware fluid material for 3D droplets, meniscus strands, and streams.
 * Adapts cleanly across Editorial Realism, Painterly, Illustrated, Anime Cel, and 2.5D Flat-Anime.
 */
export function createStyleFluidMaterial(opts: StyleFluidMaterialOptions = {}): THREE.ShaderMaterial {
  const profile = opts.profile;
  const celMix = profile?.celMix ?? 0.45;
  const painterly = profile?.painterlyStrength ?? 0;
  const rimHex = profile?.theme === 'editorial-realism' ? '#f8fbff' : '#ffffff';
  const color = new THREE.Color(opts.colorHex ?? '#f2f5fa');
  const emissive = new THREE.Color(opts.emissiveHex ?? '#38e8ff');

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: color },
      uOpacity: { value: opts.opacity ?? 0.55 },
      uViscosity: { value: opts.viscosity ?? 0.5 },
      uCelMix: { value: celMix },
      uPainterly: { value: painterly },
      uRimColor: { value: new THREE.Color(rimHex) },
      uEmissiveColor: { value: emissive },
      uEmissiveStrength: { value: opts.emissiveStrength ?? 0 },
      uFlat2D: FLAT_ANIME_UNIFORMS.uFlat2D,
      uFlatMode: FLAT_ANIME_UNIFORMS.uFlatMode,
      uFlatInkColor: FLAT_ANIME_UNIFORMS.uFlatInkColor,
      uFlatCelMix: FLAT_ANIME_UNIFORMS.uFlatCelMix,
    },
    vertexShader: `
      varying vec3 vNormView;
      varying vec3 vViewPos;
      varying vec2 vUv;
      varying vec3 vDropColor;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
        vDropColor = instanceColor;
        #else
        vDropColor = vec3(1.0);
        #endif
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        #ifdef USE_INSTANCING
        mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vNormView = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        #else
        vNormView = normalize(normalMatrix * normal);
        #endif
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uViscosity;
      uniform float uCelMix;
      uniform float uPainterly;
      uniform vec3 uRimColor;
      uniform vec3 uEmissiveColor;
      uniform float uEmissiveStrength;
      uniform float uFlat2D;
      uniform float uFlatMode;
      uniform vec3 uFlatInkColor;
      uniform float uFlatCelMix;
      varying vec3 vNormView;
      varying vec3 vViewPos;
      varying vec2 vUv;
      varying vec3 vDropColor;

      void main() {
        vec3 n = normalize(vNormView);
        vec3 v = normalize(vViewPos);
        if (dot(n, v) < 0.0) n = -n;
        float ndv = clamp(dot(n, v), 0.0, 1.0);
        vec3 lightDir = normalize(vec3(-0.34, 0.58, 0.74));
        float ndl = dot(n, lightDir);
        vec3 halfV = normalize(lightDir + v);
        float ndh = max(0.0, dot(n, halfV));

        float fresnel = pow(1.0 - ndv, mix(2.2, 3.2, 1.0 - uOpacity));
        float effCel = max(uCelMix, uFlat2D * max(0.65, uFlatCelMix));

        // Base color with subtle Beer-Lambert depth tint & subsurface softness for opaque fluids.
        #ifdef USE_INSTANCING_COLOR
        vec3 baseTint = vDropColor;
        #else
        vec3 baseTint = uColor;
        #endif
        vec3 shade = baseTint * mix(0.76, 0.90, uOpacity);
        vec3 lit = mix(baseTint, vec3(1.0), 0.14);
        float diff = smoothstep(-0.25, 0.45, ndl);
        float celDiff = smoothstep(-0.08, 0.06, ndl);
        vec3 bodyCol = mix(shade, lit, mix(diff, celDiff, effCel));

        // Specular catchlight: sharp anime pill in cel/2.5D vs crisp GGX glint in realism.
        float ggx = pow(ndh, mix(48.0, 128.0, 1.0 - uOpacity * 0.4)) * 0.85;
        float celSpec = smoothstep(0.86, 0.93, ndh) * 0.92;
        float spec = mix(ggx, celSpec, effCel);

        vec3 col = bodyCol + vec3(0.98, 0.99, 1.0) * (spec + fresnel * 0.28) + uRimColor * (fresnel * 0.12);
        if (uPainterly > 0.1) {
          col = mix(col, col * vec3(1.03, 0.99, 0.94), uPainterly * 0.35);
        }
        if (effCel > 0.35) {
          float inkEdge = smoothstep(0.28, 0.06, ndv) * effCel * mix(0.45, 0.75, uOpacity);
          col = mix(col, mix(uFlatInkColor, shade * 0.65, 0.5), inkEdge);
        }
        if (uEmissiveStrength > 0.01) {
          col += uEmissiveColor * uEmissiveStrength * (0.65 + 0.35 * fresnel);
        }

        // Translucent droplets read mostly via Fresnel rim + specular catchlight; opaque fluids stay rich in center.
        float alpha = clamp(mix(fresnel * 0.55 + spec * 0.85 + 0.14, 0.72 + fresnel * 0.24, uOpacity), 0.12, 0.96);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  mat.userData.isNonStructural = true;
  mat.userData.isFluidMaterial = true;
  return mat;
}
