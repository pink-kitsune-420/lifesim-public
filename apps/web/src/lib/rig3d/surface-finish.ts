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
  bone: 0,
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

const coatGrain = `
      float coatHash(vec2 p) {
        vec3 q = fract(p.xyx * vec3(.1031, .11369, .13787));
        q += dot(q, q.yzx + 19.19);
        return fract((q.x + q.y) * q.z);
      }
      float coatNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = smoothstep(vec2(0.),vec2(1.),fract(p));
        return mix(mix(coatHash(i),coatHash(i+vec2(1.,0.)),f.x),
          mix(coatHash(i+vec2(0.,1.)),coatHash(i+vec2(1.)),f.x),f.y) - .5;
      }
      // Blend short, slightly irregular fibres in overlapping projections.
      // Filter across the strand width before the camera can resolve stripes.
      float horseHair(vec2 uv) {
        uv.x += .0014*coatNoise(uv*46.) + .00046*coatNoise(uv*170.);
        vec2 fine = uv*vec2(2460.,340.);
        vec2 tufts = uv*vec2(570.,118.);
        float a = 1. - smoothstep(.4,1.5,length(fwidth(fine)));
        float b = 1. - smoothstep(.42,1.7,length(fwidth(tufts)));
        return .27*a*coatNoise(fine) + .108*b*coatNoise(tufts);
      }
`;

// Short, directionally brushed hair in the unposed surface frame. Sampling
// across the growth direction avoids a seam where the loft's UVs wrap.
export function finishEquineCoat(material: THREE.MeshStandardMaterial, limb: boolean) {
  const previous = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + (limb ? '-leg-hair-v2' : '-barrel-hair-v2');
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    const varying = 'varying vec3 vCoatNormal; varying vec3 vCoatRest;\n';
    shader.vertexShader =
      varying + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCoatRest = position; vCoatNormal = normal;');
    shader.fragmentShader =
      varying +
      coatGrain +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      {
        vec3 p = vCoatRest;
        vec3 w = pow(abs(vCoatNormal),vec3(3.));
        w /= max(.0001, w.x + w.y + w.z);
        // The leg grows downwards. Across the flank the lay turns from
        // back to down, then fans around the rounded quarters.
        vec2 flank = ${limb ? 'vec2(p.z+.15*p.y,p.y)' : 'vec2(p.y-.29*p.z+.041*sin(8.*p.z),p.z)'};
        vec2 rear = ${limb ? 'vec2(p.x-.12*p.y,p.y)' : 'vec2(p.x*(1.+.78*p.y)+.004*sin(29.*p.y+17.*p.x),p.y)'};
        float fibre = w.x*horseHair(flank) + w.y*horseHair(p.xz) + w.z*horseHair(rear);
        float mottling = coatNoise(vec2(p.x+.41*p.z,p.y-.58*p.z)*24.);
        float sheen = 0.;
        #ifndef FLAT_SHADED
          float rim = 1.-min(1.,abs(dot(normalize(vNormal),normalize(vViewPosition))));
          sheen = rim*rim;
        #endif
        diffuseColor.rgb *= 1. + fibre + .055*mottling + .125*sheen;
      }
    `,
      );
  };
}

// Feather the bare lower abdomen into the equine chest in bind space.
// The linear coat colour and the ordinary material lighting take over
// together so highlights on skin do not leave a pale rim on dark coats.
export function finishCentaurWaist(material: THREE.MeshStandardMaterial, coat: THREE.Color, hips: THREE.Vector3, scale: number, width: number) {
  const previous = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + '-centaur-waist-v1';
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.uniforms.uWaistCoat = { value: coat };
    shader.uniforms.uWaistFrame = { value: [hips.y, 1 / scale, 1 / width] };
    shader.fragmentShader =
      'uniform vec3 uWaistCoat; uniform vec3 uWaistFrame;\n' +
      coatGrain +
      shader.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          `
      float side = abs(vSkinRest.x)*uWaistFrame.z;
      float drop = (uWaistFrame.x-vSkinRest.y)*uWaistFrame.y;
      vec2 lay = vec2((vSkinRest.x + vSkinRest.z*.36)*uWaistFrame.z,drop);
      float edge = drop + .023*smoothstep(.02,.15,side)
        + .010*coatNoise(lay*vec2(28.,7.)) + .004*coatNoise(lay*vec2(182.,32.));
      float waistBlend = smoothstep(.013,.048,edge)*(1.-smoothstep(.184,.217,side));
      float grain = horseHair(lay) + .05*coatNoise(lay*25.);
      diffuseColor.rgb = mix(diffuseColor.rgb, uWaistCoat*(1.+grain), waistBlend);
      #include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor,.87,waistBlend);`,
        )
        .replace(
          '#include <tonemapping_fragment>',
          'gl_FragColor.rgb = mix(gl_FragColor.rgb, outgoingLight, waistBlend);\n#include <tonemapping_fragment>',
        );
  };
}
