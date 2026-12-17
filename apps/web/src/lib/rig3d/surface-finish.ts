import type * as THREE from 'three';
import type { SurfaceMediumId } from './body-plan';

const mediumCodes = {
  skin: 0,
  fur: 1,
  scales: 2,
  chitin: 3,
  feathers: 4,
  'synth-metal': 5,
  'translucent-gel': 6,
  silicone: 7,
  'satin-polymer': 8,
  ceramic: 9,
  carbon: 10,
  titanium: 11,
  steel: 12,
  bronze: 13,
  gold: 14,
};
export function surfaceCode(medium: SurfaceMediumId) {
  return Object.hasOwn(mediumCodes, medium) ? mediumCodes[medium] : 0;
}

// Use the same lighting model on the body and procedural appendages.
export const studioFinish = `
          vec3 sn = normalize(normal);
          vec3 sv = normalize(vViewPosition);
          float grazing = 1.0 - clamp(dot(sn,sv),0.0,1.0);
          float fres = grazing*grazing;
          float shine = max(0.0, dot(sn, normalize(sv + normalize(vec3(-0.42,0.59,0.74)))));
          vec3 lit = gl_FragColor.rgb;
          if (uSurfaceMedium < 7.5) {
            vec3 satin = mix(vec3(0.93,0.92,1.0),diffuseColor.rgb,0.31);
            lit = lit * 0.91 + satin * (0.09 * pow(shine,12.0) + 0.075 * fres + 0.11 * pow(shine,65.0));
          } else if (uSurfaceMedium < 8.5) {
            lit = lit * vec3(0.84,0.91,0.98) + vec3(0.52,0.82,0.98)*(0.12*fres + 0.12*pow(shine,28.0));
          } else if (uSurfaceMedium < 9.5) {
            lit = mix(lit,vec3(0.66,0.81,0.87),0.21) + vec3(0.92,0.96,1.0)*(0.39*pow(shine,132.0)+0.15*fres);
          } else if (uSurfaceMedium < 10.5) {
            vec2 yarn = vec2(vSkinRest.x + 0.57*vSkinRest.z,vSkinRest.y)*1210.0;
            vec2 warp = mat2(0.86,-0.5,0.5,0.86)*yarn;
            float weave = sin(warp.x+warp.y)*sin(warp.x-warp.y);
            float fade = 1.0 - smoothstep(0.6,2.6,length(fwidth(warp)));
            lit = (lit*0.118 + vec3(0.013,0.023,0.039))*(1.0+0.125*weave*fade)
                + vec3(0.5,0.67,0.78)*(0.065*fres+0.13*pow(shine,29.0));
          } else {
            bool brushed = uSurfaceMedium < 11.5;
            vec3 alloy = brushed ? vec3(0.32,0.43,0.64) : uSurfaceMedium < 12.5 ? vec3(0.74,0.88,0.98)
              : uSurfaceMedium < 13.5 ? vec3(0.84,0.32,0.11) : vec3(1.0,0.62,0.12);
            vec3 reflected = reflect(-sv,sn);
            float stripe = pow(max(0.0,1.0-abs(reflected.y-0.33)),brushed ? 4.0 : 12.0);
            float sky = smoothstep(-0.22,0.84,reflected.y);
            float lobe = brushed ? 0.27*pow(shine,21.0) : 0.57*pow(shine,106.0);
            float sheen = brushed ? 0.11*stripe : 0.34*stripe;
            lit = alloy*(0.068+0.25*sky+sheen+0.34*fres+lobe) + lit*(brushed?0.23:0.32);
          }
          #ifdef SKIN_MARK_ROWS
          // Ink and dressings sit above the reflective substrate. Keep
          // the local lighting on the pigment and a small shared glint.
          lit = mix(lit, gl_FragColor.rgb, 0.94 * tattooWeight);
          #endif
          gl_FragColor.rgb = lit;
`;

// Use a varying sourced from the existing unposed position. Keep the ink
// callback on marked meshes and leave independent attachment materials alone.
export function finishExtension(material: THREE.MeshStandardMaterial, medium: SurfaceMediumId) {
  const code = surfaceCode(medium);
  if (code < 7) return;
  const previous = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + '-extension-finish-v2';
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.uniforms.uSurfaceMedium = { value: code };
    const varying = 'varying vec3 vExtensionRest;\n';
    shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvExtensionRest = position;');
    shader.fragmentShader =
      varying +
      'uniform float uSurfaceMedium;\n' +
      shader.fragmentShader.replace(
        '#include <tonemapping_fragment>',
        '{\n' + studioFinish.replaceAll('vSkinRest', 'vExtensionRest') + '\n}\n#include <tonemapping_fragment>',
      );
  };
}
