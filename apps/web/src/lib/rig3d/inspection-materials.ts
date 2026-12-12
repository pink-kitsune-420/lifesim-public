// Surface inspection materials (T-2547): views that show smoothness the art styles hide. Both extend three.js'
// MeshNormalMaterial, so skinned and morphed meshes render as they do in the normal pass.
//
// - Isophotes ("zebra"): stripes of equal view-space normal direction, as reflection stripes are used in car design.
//   On a smooth surface they run in even, gently curving bands; a flat spot widens a band, a dent pinches it into a
//   loop, and a crease breaks or kinks a stripe.
// - Curvature: mean curvature from screen-space derivatives of the normal and position. Domed skin is warm, dished
//   skin blue, flat skin pale; a disc flatter than the skin round it shows as a pale patch in a warm surround.
import * as THREE from 'three';

export type Rig3DInspectionPass = 'zebra' | 'curvature';
export const RIG3D_INSPECTION_PASSES: readonly Rig3DInspectionPass[] = ['zebra', 'curvature'];

/** Stripes per unit of the normal's y and x (view space). */
export const ISOPHOTE_STRIPES = 6;
/** Curvature (1/m) shown at full colour: a 2 cm radius of curvature. */
export const CURVATURE_FULL_SCALE = 50;

const addViewPosition = (shader: THREE.WebGLProgramParametersWithUniforms) => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vInspectPos;')
    .replace('#include <project_vertex>', '#include <project_vertex>\nvInspectPos = mvPosition.xyz;');
  shader.fragmentShader = shader.fragmentShader.replace('uniform float opacity;', 'uniform float opacity;\nvarying vec3 vInspectPos;');
};

export function createIsophoteMaterial(stripes = ISOPHOTE_STRIPES): THREE.MeshNormalMaterial {
  const m = new THREE.MeshNormalMaterial();
  m.onBeforeCompile = (shader) => {
    addViewPosition(shader);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      {
        // Reflection of the view ray: stripes follow the surface as an environment of light bars would.
        vec3 r = reflect(normalize(vInspectPos), normalize(normal));
        float s = fract(r.y * ${stripes.toFixed(1)});
        float aa = fwidth(r.y * ${stripes.toFixed(1)}) * 1.5;
        float band = smoothstep(0.5 - aa, 0.5, s) - smoothstep(1.0 - aa, 1.0, s);
        gl_FragColor = vec4(vec3(mix(0.08, 0.96, band)), opacity);
        return;
      }`,
    );
  };
  m.customProgramCacheKey = () => `isophote-${stripes}`;
  return m;
}

export function createCurvatureMaterial(fullScale = CURVATURE_FULL_SCALE): THREE.MeshNormalMaterial {
  const m = new THREE.MeshNormalMaterial();
  m.onBeforeCompile = (shader) => {
    addViewPosition(shader);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      {
        vec3 n = normalize(normal);
        vec3 px = dFdx(vInspectPos);
        vec3 py = dFdy(vInspectPos);
        vec3 nx = dFdx(n);
        vec3 ny = dFdy(n);
        // Mean curvature: how fast the normal turns per metre across the screen, positive where it spreads (a dome).
        float kx = dot(nx, px) / max(dot(px, px), 1e-12);
        float ky = dot(ny, py) / max(dot(py, py), 1e-12);
        float t = clamp(0.5 * (kx + ky) / ${fullScale.toFixed(1)}, -1.0, 1.0);
        vec3 flat_ = vec3(0.93);
        vec3 dome = vec3(0.86, 0.25, 0.12);
        vec3 dish = vec3(0.12, 0.35, 0.9);
        vec3 c = t >= 0.0 ? mix(flat_, dome, t) : mix(flat_, dish, -t);
        // A little light so the form still reads.
        c *= 0.75 + 0.25 * max(n.z, 0.0);
        gl_FragColor = vec4(c, opacity);
        return;
      }`,
    );
  };
  m.customProgramCacheKey = () => `curvature-${fullScale}`;
  return m;
}
