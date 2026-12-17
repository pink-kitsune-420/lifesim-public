import * as THREE from 'three';
import { healing, surfaceResponse, allMarkKinds, type SkinMark } from '@lifesim/bundled';

// Four vec4s per mark, independent of vertex count. The shader is compiled
// without the loop and uniforms on characters with unmarked skin.
export function markVectors(marks: SkinMark[], medium = 'skin') {
  const cover = (m: SkinMark) => Number(m.kind === 'adhesive' || m.kind === 'gauze');
  return [...marks]
    .sort((a, b) => cover(a) - cover(b))
    .flatMap((m) => {
      const response = surfaceResponse(medium, m.repair);
      const finish = { living: 0, polymer: 1, rigid: 2, gel: 3 }[response];
      const { opening, redness, pigment } = healing(m, response, medium);
      const color = new THREE.Color(m.color);
      return [
        new THREE.Vector4(...m.point, m.size / 2000),
        new THREE.Vector4(...m.normal, (m.angle * Math.PI) / 180),
        new THREE.Vector4(color.r, color.g, color.b, allMarkKinds.indexOf(m.kind)),
        new THREE.Vector4(opening, redness, pigment, finish),
      ];
    });
}

// The head and body share one shader and already occupy all 16 attribute
// locations. Preserve the undeformed head surface in the unused components
// of the facial mask and in the torso-only nail channel. Nail weights are
// unsigned, so a negative w unambiguously identifies the head payload.
export function bindFaceMarks(geo: THREE.BufferGeometry) {
  const p = geo.getAttribute('position'),
    n = geo.getAttribute('normal'),
    mask = geo.getAttribute('aFaceFlatMask');
  const coordinates = new THREE.BufferAttribute(new Float32Array(p.count * 4), 4);
  const normals = new THREE.BufferAttribute(new Float32Array(p.count * 4), 4);
  for (let i = 0; i < p.count; i++) {
    coordinates.setXYZW(i, mask.getX(i), p.getX(i), p.getY(i), p.getZ(i));
    normals.setXYZW(i, n.getX(i), n.getY(i), n.getZ(i), -1);
  }
  geo.setAttribute('aFaceFlatMask', coordinates);
  geo.setAttribute('nailBed', normals);
}

export const skinInk = `
#ifdef SKIN_MARK_ROWS
float tattooWeight = 0.0;
float channelWeight = 0.0;
vec3 markPoint = vSkinRest;
vec3 markNormal = vSkinRestNorm;
#ifdef HEAD_MARK_REST
  if(vNailBed.w < -0.5){
    markPoint = vFlatFaceMask.yzw;
    markNormal = vNailBed.xyz;
  }
#endif
for(int i=0;i<SKIN_MARK_ROWS;i+=4){
  vec4 center=uSkinMarks[i], axis=uSkinMarks[i+1], ink=uSkinMarks[i+2], phase=uSkinMarks[i+3];
  vec3 n=normalize(axis.xyz);
  vec3 offset=(markPoint-center.xyz)/center.w;
  float facing=dot(n,markNormal);
  vec3 right=normalize(cross(abs(n.y)<0.97?vec3(0,1,0):vec3(0,0,1),n));
  float c=cos(axis.w), s=sin(axis.w);
  vec2 uv=mat2(c,-s,s,c)*vec2(dot(offset,right),dot(offset,cross(n,right)));
  float aa=clamp(length(fwidth(uv))*0.43,0.009,0.28);
  float gate=smoothstep(0.18,0.62,facing)*(1.0-smoothstep(0.28,0.61,abs(dot(offset,n))));
  if(gate<0.001 || dot(uv,uv)>1.54) continue;
  float r=length(uv);
  vec2 a=abs(uv);
  if(ink.w<0.5){
    // A four-point compass rose, ring and satellites.
    float star=pow(sqrt(a.x)+sqrt(a.y),2.0)-0.99;
    float ring=max(abs(r-0.66)-0.046,0.16-min(a.x,a.y));
    float d=min(min(star,ring),length(a-vec2(0.57))-0.08);
    float coverage=gate*(1.0-smoothstep(-aa,aa,d));
    tattooWeight=mix(tattooWeight,1.0,coverage);
    diffuseColor.rgb=mix(diffuseColor.rgb,ink.rgb,coverage);
  }else if(ink.w>5.5){
    // Continuous rest-space detail avoids swimming or frame-dependent noise.
    if(phase.z<=0.0) continue;
    vec3 substrate=diffuseColor.rgb;
    vec2 warped=uv+0.064*sin(uv.yx*19.0+cos(uv*13.0));
    float grain=sin(warped.x*23.0+sin(warped.y*17.0))*sin(warped.y*32.0-warped.x*9.0);
    float coarse=sin(uv.y*7.0+uv.x*2.0)*cos(uv.x*9.0-uv.y);
    float edge=length(uv*vec2(1.0,1.14))+0.078*coarse+0.04*grain;
    float patchMask=1.0-smoothstep(0.41,1.0,edge);
    vec3 tone=substrate;
    float strength=patchMask;
    if(ink.w<6.5){
      // Bruise. A broad diffuse shadow under intact skin with a fading rim.
      float age=clamp(phase.y+0.36*edge+0.06*coarse,0.0,1.0);
      vec3 stain=mix(vec3(0.53,0.24,0.46),vec3(0.58,0.61,0.29),smoothstep(0.28,0.74,age));
      stain=mix(stain,vec3(1.0,0.81,0.33),smoothstep(0.69,1.0,age));
      tone=substrate*stain+ink.rgb*0.12;
      strength=(1.0-smoothstep(0.09,1.06,edge))*(0.87+0.09*coarse);
    }else if(ink.w<7.5){
      // Acne. Irregular groups of small raised spots with softer surrounds.
      vec2 uvCell=uv*2.8;
      vec2 cell=floor(uvCell);
      vec2 jitter=fract(sin(vec2(dot(cell,vec2(37.0,61.0)),dot(cell,vec2(17.0,93.0))))*218.51);
      vec2 p=fract(uvCell)-0.5-0.55*(jitter-0.5);
      float d=length(p)/(0.63+jitter.y*0.48);
      strength=(1.0-smoothstep(0.08,0.37+aa,d))*patchMask*step(0.26,jitter.x);
      tone=mix(substrate*vec3(1.0,0.47,0.45),ink.rgb,0.28+0.42*phase.y);
      tone+=vec3(0.47)*(1.0-smoothstep(0.02,0.09+aa,length(p-vec2(0.018,0.052))))*phase.y;
    }else if(ink.w<8.5){
      // Eczema. Broken borders, fine dry flecks and residual discoloration.
      float flecks=smoothstep(0.52,0.94,grain)*(1.0-smoothstep(0.02,0.10,aa));
      strength=(1.0-smoothstep(0.4,0.91,edge+0.15*grain))*(0.59+0.18*coarse);
      tone=mix(substrate*vec3(1.0,0.53,0.48),ink.rgb,0.49*phase.y)+vec3(0.32)*flecks;
    }else if(ink.w<9.5){
      float center=1.0-smoothstep(0.04,0.34,edge);
      strength=(1.0-smoothstep(0.1,1.03,edge))*(0.72+0.24*phase.y);
      tone=mix(substrate*vec3(1.04,0.4,0.38),ink.rgb,0.22+0.65*center);
    }else if(ink.w<10.5){
      float streak=sin(uv.y*47.0+uv.x*6.0+0.39*grain);
      strength*=smoothstep(0.37,0.97,abs(streak));
      tone=mix(substrate*0.37,ink.rgb,step(0.0,streak));
    }else if(ink.w<11.5){
      tone=mix(substrate,ink.rgb,0.79);
      strength*=0.71+0.2*coarse+0.08*grain;
    }else if(ink.w<12.5){
      // Stable mottled pigment. Keep the feathered dots inside their cells.
      vec2 st=uv*7.2+0.36*sin(uv.yx*8.0+cos(uv*6.1));
      vec2 id=floor(st);
      vec3 seed=fract(vec3(id.xyx)*vec3(0.1031,0.1030,0.0973));
      seed+=dot(seed,seed.yzx+33.33);
      seed=fract((seed.xxy+seed.yzz)*seed.zyx);
      vec2 shift=fract(st)-0.5-0.59*(seed.xy-0.5);
      float radius=0.105+0.142*seed.z;
      float blur=min(0.4,aa*7.2);
      float spot=1.0-smoothstep(radius*0.34-blur,radius+blur,length(shift));
      float cluster=0.16*sin(uv.x*11.0+uv.y*4.0);
      strength=spot*(1.0-smoothstep(0.54,1.0,r))*smoothstep(0.2,0.49,seed.x+cluster)*(0.38+0.35*seed.y);
      strength*=min(1.0,radius/max(0.01,blur));
      tone=substrate*0.12+ink.rgb*0.48;
    }else if(ink.w<13.5){
      float dist=length(uv*vec2(0.99,1.08))+0.022*coarse;
      strength=1.0-smoothstep(0.66-aa,0.97+aa,dist);
      tone=mix(ink.rgb*0.66,ink.rgb,smoothstep(0.0,0.83,dist))+substrate*0.032;
    }else if(ink.w<14.5){
      float border=length(uv*vec2(1.04,1.29))+0.11*coarse+0.045*sin(14.0*uv.x+3.0*uv.y);
      strength=(1.0-smoothstep(0.67-aa,0.86+aa,border))*(0.59+0.045*coarse);
      tone=ink.rgb;
    }
    else{
      bool squarePad=ink.w>15.5;
      vec2 ext=squarePad?vec2(0.79,0.69):vec2(0.93,0.29);
      vec2 q=a-ext+0.095;
      float dist=length(max(q,0.0))+min(max(q.x,q.y),0.0)-0.095;
      float seam=1.0-smoothstep(0.0,0.036+aa,abs(dist+0.05));
      float pad=1.0-smoothstep(-aa,aa,max(a.x-(squarePad?0.58:0.31),a.y-(squarePad?0.48:0.22)));
      float pore=1.0-smoothstep(0.075,0.20+aa,length(fract(uv*8.0+0.5)-0.5));
      float weave=sin(uv.x*122.0)*sin(uv.y*117.0)*(1.0-smoothstep(0.01,0.06,aa));
      tone=mix(ink.rgb*(0.98-0.22*seam-0.43*pore),mix(ink.rgb,vec3(1.0),0.23)*(0.91+0.09*weave),pad);
      strength=1.0-smoothstep(-aa,aa,dist);
      tattooWeight=max(tattooWeight,gate*strength);
    }
    float mask=clamp(gate*strength*phase.z,0.0,1.0);
    channelWeight=max(channelWeight,mask);
    diffuseColor.rgb=mix(substrate,tone,mask);
  }else{
    bool roundMark=ink.w>3.5;
    float line=uv.y-0.032*sin(uv.x*4.2);
    if(ink.w>2.5 && ink.w<3.5){
      // Vary the curvature along the tear. Its two tips stay narrow.
      float bend=uv.x+0.068*sin(6.3*uv.x+0.6);
      line+=0.047*sin(bend*10.0)+0.023*sin(21.0*uv.x-0.7);
    }
    float taper=sqrt(max(0.0,1.0-uv.x*uv.x));
    bool rigid=abs(phase.w-2.0)<0.5;
    float width=(ink.w>2.5?0.065:0.04)+phase.x*(ink.w>2.5?0.085:0.037);
    if(ink.w>2.5 && ink.w<3.5) width*=0.83+0.13*sin(uv.x*9.6);
    if(rigid && ink.w>1.5) width*=0.58;
    float edge=roundMark?r-(0.24+0.39*phase.x):max(abs(line)-width*taper,a.x-1.0);
    float core=1.0-smoothstep(-aa,aa,edge);
    float halo=1.0-smoothstep(0.0,roundMark?0.36:0.19,edge);
    if(roundMark && phase.w<0.5){
      // The visual footprint includes the rim, not just the opening.
      // Keep a defined center and feather the residual pigment into skin.
      float span=0.24+0.52*phase.x;
      float dist=length(uv*vec2(1.0,1.0+0.14*(1.0-phase.x)));
      float inner=0.45*phase.x;
      core=1.0-smoothstep(inner-aa,span+aa,dist);
      halo=1.0-smoothstep(inner,span+0.27,dist);
    }
    vec3 base=diffuseColor.rgb;
    vec3 healed=mix(base,ink.rgb,0.56);
    vec3 tint=mix(healed,base*vec3(0.45,0.12,0.14),phase.x);
    if(roundMark)tint=mix(healed,base*0.08,phase.x);
    vec3 rim=mix(base,base*vec3(1.05,0.52,0.48),0.63*phase.y);
    rim+=vec3(0.085)*(roundMark?max(-uv.y,0.0):smoothstep(0.0,0.12,line))*(1.0-phase.y);
    if(ink.w<1.5){
      // Taper both slopes of the scar. Filter the two boundaries
      // separately so a grazing view can resolve a subpixel line.
      float halfSpan=width*taper;
      float lower=smoothstep(-aa,aa,line+halfSpan);
      float upper=smoothstep(-aa,aa,line-halfSpan);
      core=lower-upper;
      float relief=halfSpan/(halfSpan+aa);
      float slope=smoothstep(-halfSpan-aa,halfSpan+aa,line);
      tint=mix(base,ink.rgb,0.72)*(0.84+0.46*relief*(slope-0.5));
      float shoulder=1.0-smoothstep(halfSpan,3.0*halfSpan+aa,abs(line));
      float bank=shoulder*relief;
      rim=base*(1.0-0.16*bank*(1.0-slope))+0.068*bank*slope;
      halo=1.0;
      // Keep the warm shadow ramp from turning one slope red.
      channelWeight=max(channelWeight,gate*max(core,bank)*phase.z);
    }else{
      if(phase.w<0.5){
        // A narrow pink line outlasts the open center.
        tint=mix(tint,base*vec3(0.88,0.39,0.35),phase.y*(1.0-phase.x)*0.82);
        tint*=1.0-0.24*(1.0-phase.x);
        if(roundMark){
          // Model the lip inside the feathered boundary. The lower
          // slope catches light even on surfaces without a mesh channel.
          float depth=r/max(0.16,phase.x);
          float feather=aa/max(0.16,phase.x);
          float cavity=1.0-smoothstep(0.22-feather,0.36+feather,depth);
          float lip=smoothstep(-0.38,0.40,-uv.y/max(0.16,phase.x));
          float ridge=1.0-smoothstep(0.0,0.125+feather,abs(depth-0.41));
          vec3 bevel=mix(base*0.25,base*0.89+0.065,lip);
          vec3 lining=base*(0.034+0.14*lip*smoothstep(0.06,0.31,depth));
          tint=mix(tint,mix(bevel,lining,cavity),phase.x);
          tint+=vec3(0.095)*ridge*lip*phase.x;
        }
      }else{
        // Use the finish itself for the bevel and a recessed shadow.
        float lip=roundMark ? -uv.y/max(0.01,r) : smoothstep(-0.045,0.045,line)*2.0-1.0;
        float shine=rigid ? 0.63 : (phase.w>2.5 ? 0.48 : 0.22);
        rim=mix(base*0.64,vec3(1.0),shine*max(0.0,lip));
        tint=mix(healed,base*(rigid?0.075:0.24),phase.x);
        if(roundMark) tint*=0.42;
      }
    }
    // Let an established channel retain its bevel color in the cel
    // shadow ramp. Redness already comes from the healing phase.
    if(phase.w>0.5) channelWeight=max(channelWeight,gate*max(core,halo)*phase.z);
    if(roundMark && phase.w<0.5)
      channelWeight=max(channelWeight,gate*core*phase.z*(1.0-phase.y));
    diffuseColor.rgb=mix(base,mix(mix(base,rim,halo),tint,core),gate*phase.z);
  }
}
#endif`;

// Unmarked meshes keep Three's stock material program.
export function paintPlate(material: THREE.MeshStandardMaterial, marks: SkinMark[], medium: string) {
  paintRestSurface(material, marks, medium, 'plateRest');
}

export function paintRestSurface(material: THREE.MeshStandardMaterial, marks: SkinMark[], medium: string, source: 'position' | 'plateRest') {
  if (!marks.length) return;
  const vectors = markVectors(marks, medium);
  const cache = material.customProgramCacheKey();
  material.customProgramCacheKey = () => cache + '-ink-' + source + vectors.length;
  material.defines = { ...material.defines, SKIN_MARK_ROWS: vectors.length };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSkinMarks = { value: vectors };
    const varying = 'varying vec3 vSkinRest; varying vec3 vSkinRestNorm;\n';
    shader.vertexShader =
      (source === 'plateRest' ? 'attribute vec3 plateRest;\n' : '') +
      varying +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSkinRest=' + source + '; vSkinRestNorm=normal;');
    shader.fragmentShader =
      varying +
      'uniform vec4 uSkinMarks[SKIN_MARK_ROWS];\n' +
      shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + skinInk);
  };
}
