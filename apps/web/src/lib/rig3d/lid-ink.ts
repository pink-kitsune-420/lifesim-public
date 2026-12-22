import * as THREE from 'three';
import type { CharacterRamps, RigPalette } from '@lifesim/bundled';
import type { RigStyleProfile } from './style-profile';
import { resolveLiner } from './face-texture-painter';

// Inner to outer corners of the universal head (render indices, including UV seams).
// Expression updates write to this buffer before the GPU applies the skeleton.
const margins = [
  [2422, 2415, 2411, 2407, 2401, 2349, 2350, 3423, 3421, 3419, 2366, 2367],
  [75, 68, 64, 60, 54, 2, 1, 1198, 1196, 1194, 19, 20],
];
const stride = margins[0]!.length + 1;
export function fitLiner(geo: THREE.BufferGeometry, pal: RigPalette, ramps: CharacterRamps, profile: RigStyleProfile) {
  const line = Array.from({ length: stride * 2 }, () => new THREE.Vector4());
  const bounds = [new THREE.Vector4(), new THREE.Vector4()];
  const ticks = [new THREE.Vector4(), new THREE.Vector4()];
  const ink = new THREE.Vector4();
  let look: ReturnType<typeof resolveLiner>;
  function update() {
    const p = geo.getAttribute('position');
    for (let side = 0; side < 2; side++) {
      const indices = margins[side]!,
        base = stride * side;
      const width = Math.abs(p.getX(indices[0]!) - p.getX(indices[indices.length - 1]!));
      const r = width * look.width * 0.008;
      for (let i = 0; i < indices.length; i++) {
        const id = indices[i]!;
        const t = i / (indices.length - 1);
        const radius = r * (0.26 + 0.74 * Math.sin(t * 2.6));
        line[base + i]!.set(p.getX(id), p.getY(id) + radius * 0.44, p.getZ(id), radius);
      }
      const outer = line[base + stride - 2]!;
      line[base + stride - 1]!.set(
        outer.x + ((side ? -1 : 1) * width * look.wing) / 60,
        outer.y + (width * look.lift) / 60,
        outer.z - (width * look.wing) / 100,
        0,
      );
      // Outer lower margin. The short stylized accent belongs to the stationary lid.
      const lower = side ? 1222 : 3445;
      ticks[side]!.set(p.getX(lower), p.getY(lower), p.getZ(lower), look.tick ? width : 0);
      const center = line[base + 5]!;
      bounds[side]!.set(center.x, center.y, center.z, width);
    }
  }
  function repaint(next: RigPalette) {
    look = resolveLiner(next, ramps, profile);
    const color = new THREE.Color(look.color);
    ink.set(color.r, color.g, color.b, look.opacity);
    update();
  }
  repaint(pal);
  return {
    uniforms: { uLidTick: { value: ticks }, uLidLine: { value: line }, uLidInk: { value: ink }, uLidBounds: { value: bounds } },
    update,
    repaint,
  };
}

export const linerUniforms = `
#ifdef FITTED_LINER
uniform vec4 uLidLine[${stride * 2}];
uniform vec4 uLidInk;
uniform vec4 uLidTick[2];
uniform vec4 uLidBounds[2];
#endif`;

// Measure coverage in head space, where a blink cannot stretch the stroke.
// Limit depth to the local skin fold and perform the segment search only
// around the eyes. The derivative is taken outside divergent control flow.
export const linerFragment = `
#ifdef FITTED_LINER
 int lidSide=vSkinRest.x>0.0?0:1;
 vec4 lidBox=uLidBounds[lidSide];
 float lidAA=max(0.00004,length(fwidth(vSkinRest.xy))*0.52);
 if(all(lessThan(abs(vSkinRest-lidBox.xyz),lidBox.w*vec3(0.79,0.56,0.65)))){
    float edge=1.0;
    vec4 a=uLidLine[lidSide*${stride}];
    for(int i=1;i<${stride};i++){
      vec4 b=uLidLine[lidSide*${stride}+i];
      vec2 d=b.xy-a.xy;
      float t=clamp(dot(vSkinRest.xy-a.xy,d)/max(dot(d,d),1e-10),0.0,1.0);
      vec4 q=mix(a,b,t);
      float depth=max(0.0,abs(vSkinRest.z-q.z)-0.002);
      edge=min(edge,length(vec3(vSkinRest.xy-q.xy,depth))-q.w);
      a=b;
    }
    vec4 tick=uLidTick[lidSide];
    if(tick.w>0.0){
      vec2 delta=vec2(lidSide==0?0.105:-0.105,-0.075)*tick.w;
      vec2 p=vSkinRest.xy-tick.xy;
      float t=clamp(dot(p,delta)/dot(delta,delta),0.0,1.0);
      float depth=max(0.0,abs(vSkinRest.z-tick.z+t*0.003)-0.002);
      edge=min(edge,length(vec3(p-t*delta,depth))-tick.w*mix(0.014,0.001,t));
    }
    gl_FragColor.rgb=mix(gl_FragColor.rgb,uLidInk.rgb,uLidInk.a*(1.0-smoothstep(-lidAA,lidAA,edge)));
 }
#endif`;
