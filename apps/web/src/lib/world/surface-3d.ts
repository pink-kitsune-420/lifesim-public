import type * as THREE from 'three';
import type { WorldFinish, WorldStyle } from './world-style';

// The surface a style paints on, for the 3D views. Strokes, pigment, grain and halftone dots are worked out from
// object/world coordinates (never screen-space gl_FragCoord), so they stay locked onto walls, vehicles and planets
// when the camera moves or drags.

const NOISE = /* glsl */ `
float wsHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float wsNoise(vec3 x) {
  vec3 i = mod(floor(x), 289.0);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(wsHash(i), wsHash(i + vec3(1, 0, 0)), f.x), mix(wsHash(i + vec3(0, 1, 0)), wsHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(wsHash(i + vec3(0, 0, 1)), wsHash(i + vec3(1, 0, 1)), f.x), mix(wsHash(i + vec3(0, 1, 1)), wsHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}`;

/** What each finish does to a surface's own colour. */
const COLOUR: Partial<Record<WorldFinish, string>> = {
  wash: /* glsl */ `
  float wsN = wsNoise(vWorldAt * 0.55) * 0.7 + wsNoise(vWorldAt * 1.6 + 7.0) * 0.3;
  float wsLine = max(0.0, 1.0 - abs(wsN - 0.5) * 40.0) * max(0.0, wsNoise(vWorldAt * 0.9 + 31.0) - 0.45) * 0.4;
  float wsTooth = wsNoise(vWorldAt * 18.0 + 13.0) - 0.5;
  float wsPool = (0.5 - wsN) * 0.68 * uSurface;
  // More water or more pigment: the same colour, paler or deeper.
  diffuseColor.rgb = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.0 + wsPool * (wsPool < 0.0 ? 1.1 : 1.5)));
  diffuseColor.rgb *= 1.0 - (wsLine + wsTooth * 0.07) * uSurface;`,
  brush: /* glsl */ `
  vec2 wsFlat = vec2(vWorldAt.x + vWorldAt.y * 0.35, vWorldAt.z - vWorldAt.y * 0.9);
  // Two ways of laying the brush, each in its own patches.
  vec2 wsOne = vec2(dot(wsFlat, vec2(0.88, 0.48)), dot(wsFlat, vec2(-0.48, 0.88)));
  vec2 wsTwo = vec2(dot(wsFlat, vec2(0.8, -0.6)), dot(wsFlat, vec2(0.6, 0.8)));
  float wsPatch = smoothstep(0.42, 0.58, wsNoise(vec3(wsFlat * 0.8, 3.0)));
  float wsA = mix(wsNoise(vec3(wsOne * vec2(1.5, 7.5), 1.0)), wsNoise(vec3(wsTwo * vec2(1.5, 7.5), 2.0)), wsPatch);
  float wsB = mix(wsNoise(vec3(wsOne * vec2(3.0, 15.0), 5.0)), wsNoise(vec3(wsTwo * vec2(3.0, 15.0), 6.0)), wsPatch);
  float wsStroke = (smoothstep(0.25, 0.75, wsA) - 0.5) * 0.6 + (smoothstep(0.3, 0.7, wsB) - 0.5) * 0.4;
  diffuseColor.rgb *= 1.0 + wsStroke * 0.24 * uSurface;
  diffuseColor.rgb += vec3(0.022, 0.012, -0.004) * wsStroke * uSurface;`,
  grain: /* glsl */ `
  float wsG = (wsNoise(vWorldAt * 34.0) - 0.5) * 0.16 + (wsNoise(vWorldAt * 6.0) - 0.5) * 0.12 + (wsNoise(vWorldAt * 0.7) - 0.5) * 0.2;
  diffuseColor.rgb *= 1.0 + wsG * uSurface;`,
};

/** Surface-anchored comic dots where light is short, larger the darker it is. */
const DOTS = /* glsl */ `
  float wsLit = dot(outgoingLight, vec3(0.3, 0.59, 0.11)) / max(0.03, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)));
  float wsShade = 1.0 - smoothstep(0.3, 0.86, wsLit);
  vec2 wsCell = fract(mat2(0.7071, -0.7071, 0.7071, 0.7071) * vec2(vWorldAt.x + vWorldAt.z, vWorldAt.y * 1.4) * 5.0) - 0.5;
  float wsDot = 1.0 - smoothstep(-0.1, 0.1, length(wsCell) - 0.52 * sqrt(wsShade));
  outgoingLight = mix(outgoingLight, outgoingLight * vec3(0.34, 0.32, 0.46), wsDot * step(0.05, wsShade) * uSurface);
  #include <opaque_fragment>`;

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];

/**
 * Adds a style's surface to a material's shader, or nothing for flat colour.
 * Pass `localSpace: true` for moving meshes (vehicles, animals, celestial props) so texture grain rides with the object.
 */
export function surfaceShader(
  style: WorldStyle | undefined,
  options?: { localSpace?: boolean },
): { key: string; apply(shader: Shader): void } | null {
  if (!style || style.finish === 'flat') return null;
  const { finish, strength } = style;
  const local = !!options?.localSpace;
  const varyExpr = local
    ? 'vWorldAt = transformed;'
    : '#ifdef USE_INSTANCING\nvWorldAt = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\nvWorldAt = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif';
  return {
    key: `${finish}${local ? ':local' : ''}`,
    apply(shader) {
      shader.uniforms.uSurface = { value: strength };
      shader.vertexShader = `varying vec3 vWorldAt;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n${varyExpr}`,
      );
      const colour = COLOUR[finish];
      if (!colour) {
        shader.fragmentShader = `uniform float uSurface;\nvarying vec3 vWorldAt;\n${shader.fragmentShader}`.replace(
          '#include <opaque_fragment>',
          DOTS,
        );
        return;
      }
      shader.fragmentShader = `uniform float uSurface;\nvarying vec3 vWorldAt;\n${NOISE}\n${shader.fragmentShader}`.replace(
        '#include <color_fragment>',
        `#include <color_fragment>\n${colour}`,
      );
    },
  };
}
