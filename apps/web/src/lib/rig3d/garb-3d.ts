import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BELT, type Garb, type GarbCloth, type GarbHead, type GarbLayer } from '@lifesim/bundled';

/**
 * Layered clothes on one shell. Every point of the shell knows where on the body it is, and is painted as whatever lies
 * outermost there: tunic, mail over it, a belt, an apron. Nothing has to be fitted over anything else, so no layer can
 * come through another however someone moves.
 */
const MOST = 5;
const CLOTH: Record<GarbCloth, number> = { linen: 0, wool: 1, leather: 2, quilted: 3, mail: 4 };

export interface GarbFrame {
  /** Heights the `down` scale runs through: neck, hips, knees, ankles. */
  ys: readonly [number, number, number, number];
  /** Upper arm, elbow and wrist of each side. */
  arms: Record<'l' | 'r', readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3]>;
  /** Side of each bone that is part of an arm. */
  armOf: ReadonlyMap<number, 'l' | 'r'>;
}

export function garbFrame(bones: readonly THREE.Bone[], rest: readonly THREE.Vector3[]): GarbFrame {
  const at = (name: string) =>
    rest[
      Math.max(
        0,
        bones.findIndex((b) => b.name === name),
      )
    ]!;
  const armOf = new Map<number, 'l' | 'r'>();
  bones.forEach((b, i) => {
    const m = /^([lr])(UpperArm|Forearm|Hand|Thumb|Index|Middle|Ring|Pinky)/.exec(b.name);
    if (m) armOf.set(i, m[1] as 'l' | 'r');
  });
  const arm = (s: string) => [at(`${s}UpperArm`), at(`${s}Forearm`), at(`${s}Hand`)] as const;
  return { ys: [at('neck').y, at('lThigh').y, at('lShin').y, at('lFoot').y], arms: { l: arm('l'), r: arm('r') }, armOf };
}

const downAt = (ys: GarbFrame['ys'], y: number) => {
  const i = y > ys[1] ? 0 : y > ys[2] ? 1 : 2;
  return Math.max(0, i + (ys[i]! - y) / (ys[i]! - ys[i + 1]!));
};
export const heightOf = ({ ys }: GarbFrame, down: number): number => {
  const i = Math.min(2, Math.floor(down));
  return ys[i]! + (ys[i + 1]! - ys[i]!) * (down - i);
};

const ab = new THREE.Vector3();
const ap = new THREE.Vector3();
/** Where along an arm a point is, 0 to 1 at the wrist and on past it. */
function alongArm([a, b, c]: GarbFrame['arms']['l'], p: THREE.Vector3): { arm: number; off: THREE.Vector3 } {
  const [upper, lower] = [a.distanceTo(b), b.distanceTo(c)];
  const share = upper / (upper + lower);
  const on = (from: THREE.Vector3, to: THREE.Vector3) => {
    ab.subVectors(to, from);
    const t = ap.subVectors(p, from).dot(ab) / Math.max(1e-6, ab.lengthSq());
    return { t, off: ap.clone().addScaledVector(ab, -t) };
  };
  const low = on(b, c);
  if (low.t > 0) return { arm: share + low.t * (1 - share), off: low.off };
  const up = on(a, b);
  return { arm: Math.min(1, Math.max(0, up.t)) * share, off: up.off };
}

/** Tells every vertex where on the body it is, and how far round, in metres, for the weave. */
export function placeGarb(geo: THREE.BufferGeometry, frame: GarbFrame): void {
  const pos = geo.getAttribute('position');
  const [index, weight] = [geo.getAttribute('skinIndex'), geo.getAttribute('skinWeight')];
  const out = new Float32Array(pos.count * 4);
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    let held = 0;
    let side: 'l' | 'r' = 'l';
    if (index && weight)
      for (let k = 0; k < 4; k++) {
        const s = frame.armOf.get(index.getComponent(i, k));
        if (s && weight.getComponent(i, k) > 0) {
          held += weight.getComponent(i, k);
          side = s;
        }
      }
    const round = Math.abs(Math.atan2(p.x, p.z - 0.01)) / Math.PI;
    let [arm, tile] = [0, round * 0.5];
    if (held > 0.5) {
      const a = alongArm(frame.arms[side], p);
      arm = Math.max(0.002, a.arm);
      tile = Math.abs(Math.atan2(a.off.z, a.off.y)) * 0.05;
    }
    out.set([arm, downAt(frame.ys, p.y), round, tile], i * 4);
  }
  geo.setAttribute('aGarb', new THREE.BufferAttribute(out, 4));
}

const VERTEX = /* glsl */ `
attribute vec4 aGarb;
varying vec4 vGarb;
#include <common>`;

const FRAGMENT = /* glsl */ `
#include <common>
varying vec4 vGarb;
uniform int uGarbCount;
uniform vec4 uGarbCut[${MOST}];
uniform vec3 uGarbColor[${MOST}];
uniform vec3 uGarbTrim[${MOST}];
uniform vec4 uGarbBelt;
uniform vec4 uGarbApron;
uniform vec4 uGarbLeg;
uniform float uGarbFold;
vec3 garbTone = vec3( 1.0 );
float garbLine( float v, float at, float w ) { float a = fwidth( v ) + 1e-5; return 1.0 - smoothstep( w, w + a, abs( v - at ) ); }
vec3 garbWeave( vec3 c, float cloth, vec2 m ) {
  if ( cloth < 2.5 ) return c;
  if ( cloth < 3.5 ) {
    // Quilting: padding between rows of stitches.
    float q = m.x / 0.034;
    float puff = abs( fract( q ) - 0.5 ) * 2.0;
    float seen = 1.0 - smoothstep( 0.25, 0.8, fwidth( q ) );
    return c * mix( 0.9, mix( 1.06, 0.62, smoothstep( 0.72, 1.0, puff ) ), seen );
  }
  // Rings hanging in rows, each row half a ring along from the last.
  vec2 r = m / vec2( 0.0115, 0.0095 );
  float row = floor( r.y );
  vec2 cell = vec2( fract( r.x + 0.5 * mod( row, 2.0 ) ) - 0.5, fract( r.y ) - 0.32 );
  float d = length( cell * vec2( 1.0, 0.92 ) );
  float ring = smoothstep( 0.2, 0.3, d ) * ( 1.0 - smoothstep( 0.46, 0.56, d ) );
  float lit = 0.62 + 0.7 * smoothstep( -0.4, 0.55, cell.y );
  float seen = 1.0 - smoothstep( 0.3, 0.9, max( fwidth( r.x + 0.5 * mod( row, 2.0 ) ) > 0.9 ? fwidth( m.x ) / 0.0115 : fwidth( r.x ), fwidth( r.y ) ) );
  return c * mix( 0.8, mix( 0.34, lit, ring ), seen );
}
vec4 garbAt() {
  float arm = vGarb.x, down = vGarb.y, around = vGarb.z;
  bool limb = arm > 0.001;
  vec2 m = vec2( vGarb.w, limb ? arm * 0.5 : down * 0.5 );
  vec4 c = vec4( 0.0 );
  float shade = 1.0;
  for ( int i = 0; i < ${MOST}; i ++ ) {
    if ( i >= uGarbCount ) break;
    vec4 cut = uGarbCut[ i ];
    float left = limb ? cut.x - arm : cut.y - down;
    if ( left < 0.0 ) {
      // A layer that ends just above throws a little shadow on what it lies over.
      if ( c.a > 0.5 ) shade *= mix( 0.66, 1.0, smoothstep( 0.0, 0.05, - left ) );
      continue;
    }
    shade = 1.0;
    bool edge = cut.w > 0.5 && ( left < 0.05 || ( ! limb && down < 0.04 ) );
    c = vec4( edge ? uGarbTrim[ i ] : garbWeave( uGarbColor[ i ], cut.z, m ), 1.0 );
    if ( cut.w > 0.5 ) c.rgb *= 1.0 - 0.35 * garbLine( left, 0.05, 0.003 );
    c.rgb *= mix( 0.7, 1.0, smoothstep( 0.0, 0.012, left ) );
  }
  if ( ! limb && down > 0.8 && down < 3.2 ) {
    // Folds falling from the belt: each starts somewhere else and widens on its way down.
    float spot = around * 11.0 + 0.35 * sin( down * 1.7 + around * 9.0 );
    float n = floor( spot );
    float from = 0.84 + 0.5 * fract( sin( n * 12.99 ) * 43.7 );
    float wide = 0.13 * clamp( ( down - from ) * 1.1, 0.0, 1.0 );
    float inside = abs( fract( spot ) - 0.5 );
    c.rgb *= 1.0 - 0.24 * uGarbFold * ( 1.0 - smoothstep( wide, wide + fwidth( spot ) + 0.02, inside ) ) * step( from, down );
  }
  if ( ! limb && uGarbApron.w > 0.5 && c.a > 0.5 ) {
    float top = uGarbApron.w > 1.5 ? 0.3 : ${BELT.from.toFixed(2)};
    float wide = down < ${BELT.from.toFixed(2)} ? 0.19 : 0.27;
    if ( down > top && down < 2.1 && around < wide ) {
      float edge = min( min( wide - around, 0.35 * ( 2.1 - down ) ), 0.6 * ( down - top ) );
      c.rgb = uGarbApron.rgb * mix( 0.72, 1.0, smoothstep( 0.0, 0.008, edge ) );
      shade = 1.0;
    } else if ( down > top && around < wide + 0.02 ) shade *= 0.82;
  }
  if ( ! limb && uGarbBelt.w > 0.5 && down > ${BELT.from.toFixed(2)} && down < ${BELT.to.toFixed(2)} && c.a > 0.5 ) {
    float across = ( down - ${BELT.from.toFixed(2)} ) / ${(BELT.to - BELT.from).toFixed(2)};
    c.rgb = uGarbBelt.rgb * mix( 0.6, 1.0, smoothstep( 0.0, 0.16, min( across, 1.0 - across ) ) );
    shade = 1.0;
    if ( around < 0.055 ) {
      float square = max( abs( around / 0.055 ), abs( across - 0.5 ) * 2.0 );
      if ( square > 0.55 ) c.rgb = vec3( 0.55, 0.36, 0.13 );
    }
  }
  // Boots drawn up over the hose, or bands wound round them.
  if ( uGarbLeg.w > 0.5 && down > 2.24 ) {
    if ( uGarbLeg.w < 1.5 ) c.rgb = uGarbLeg.rgb * mix( 0.6, 1.0, smoothstep( 0.0, 0.03, abs( down - 2.32 ) ) );
    else c.rgb = uGarbLeg.rgb * ( 1.0 - 0.45 * garbLine( fract( down * 9.0 + around * 1.2 ), 0.5, 0.07 ) );
  }
  return vec4( c.rgb * shade, c.a );
}`;

const linear = (hex: string) => new THREE.Color(hex);

export interface GarbPaint {
  layers: readonly GarbLayer[];
  belt?: string;
  apron?: Garb['apron'];
  legs?: Garb['legs'];
  /** Hangs loose, so it falls in folds. */
  loose?: boolean;
}

/** Paints a cloth material with a garb. The material keeps its own shading, whatever the style. */
export function paintGarb(material: THREE.MeshStandardMaterial, paint: GarbPaint): void {
  const layers = paint.layers.slice(-MOST);
  const fill = <T>(of: (l: GarbLayer) => T, none: T) => Array.from({ length: MOST }, (_, i) => (layers[i] ? of(layers[i]) : none));
  const flagged = (hex: string | undefined, on: number) => {
    const c = linear(hex ?? '#000000');
    return new THREE.Vector4(c.r, c.g, c.b, hex ? on : 0);
  };
  const uniforms = {
    uGarbCount: { value: layers.length },
    uGarbCut: {
      value: fill((l) => new THREE.Vector4(l.sleeve >= 1 ? 9 : l.sleeve, l.hem, CLOTH[l.cloth], l.trim ? 1 : 0), new THREE.Vector4()),
    },
    uGarbColor: { value: fill((l) => linear(l.color), new THREE.Color()) },
    uGarbTrim: { value: fill((l) => linear(l.trim ?? l.color), new THREE.Color()) },
    uGarbBelt: { value: flagged(paint.belt, 1) },
    uGarbApron: { value: flagged(paint.apron?.color, paint.apron?.bib ? 2 : 1) },
    uGarbFold: { value: paint.loose ? 1 : 0 },
    uGarbLeg: { value: flagged(paint.legs?.boots ?? paint.legs?.wraps, paint.legs?.boots ? 1 : 2) },
  };
  const shaded = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    shaded.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', VERTEX)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGarb = aGarb;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', FRAGMENT)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec4 garb = garbAt();
          if ( garb.a < 0.5 ) discard;
          garbTone = garb.rgb;
          diffuseColor.rgb *= garb.rgb;
        }`,
      )
      .replace('texture2D(map, vMapUv, 6.0).rgb', 'texture2D(map, vMapUv, 6.0).rgb * garbTone');
  };
  material.customProgramCacheKey = () => `${key}-garb`;
}

/** Cuts a skirt panel off level at a height, and gives it a fuller fall towards the hem than a modern one has. */
export function cutSkirt(pos: Float32Array, tris: ArrayLike<number>, frame: GarbFrame, hem: number): number[] {
  const y0 = heightOf(frame, 0.8);
  const cut = heightOf(frame, hem);
  const kept: number[] = [];
  const low = (i: number) => pos[i * 3 + 1]! < cut;
  for (let i = 0; i + 2 < tris.length; i += 3) {
    const t = [tris[i]!, tris[i + 1]!, tris[i + 2]!];
    if (!t.every(low)) kept.push(...t);
  }
  const drop = Math.max(0.1, y0 - frame.ys[3]);
  for (const i of new Set(kept)) {
    if (low(i)) pos[i * 3 + 1] = cut;
    const t = Math.min(1, Math.max(0, (y0 - pos[i * 3 + 1]!) / drop));
    const z = pos[i * 3 + 2]! - 0.01;
    // Out past the hose under it, and as deep as it is wide by the ankles.
    const out = 0.012 * Math.min(1, t * 8);
    pos[i * 3 + 2] = 0.01 + z * (1 + 0.75 * t) + Math.sign(z) * out;
    pos[i * 3] = pos[i * 3]! * (1 - 0.12 * t) + Math.sign(pos[i * 3]!) * out;
  }
  return kept;
}

/** A cloak hanging from the shoulders behind the arms, as a sheet that swings from its top edge. */
export function cloakGeometry(frame: GarbFrame, bones: readonly THREE.Bone[], hem: number): THREE.BufferGeometry {
  const [cols, rows] = [24, 18];
  const bone = (name: string) =>
    Math.max(
      0,
      bones.findIndex((b) => b.name === name),
    );
  const [chest, spine, hips] = [bone('chest'), bone('spine'), bone('hips')];
  const wide = Math.abs(frame.arms.l[0].x);
  const top = heightOf(frame, 0.02);
  const bottom = heightOf(frame, hem);
  const pos: number[] = [];
  const uv: number[] = [];
  const skin: number[] = [];
  const weights: number[] = [];
  const index: number[] = [];
  const garb: number[] = [];
  for (let r = 0; r <= rows; r++)
    for (let k = 0; k <= cols; k++) {
      const u = (k / cols) * 2 - 1;
      const t = r / rows;
      const y = top + (bottom - top) * t - 0.045 * Math.abs(u) ** 2 * (1 - t);
      const over = Math.min(1, t * 9);
      const half = 0.075 + (wide * 1.02 - 0.075) * Math.sqrt(over) + 0.1 * t;
      const fold = Math.sin(u * 13) * 0.014 * Math.min(1, t * 2.2);
      // It stands clear of the shoulder blades.
      const blades = 0.026 * Math.exp(-(((t - 0.14) / 0.1) ** 2));
      const z =
        -blades -
        0.062 -
        0.058 * Math.min(1, t * 5) -
        0.075 * t -
        0.03 * (1 - u * u) * Math.min(1, t * 3) +
        fold +
        0.05 * Math.abs(u) ** 3 * (1 - over * 0.4);
      pos.push(u * half, y, z);
      uv.push(u * 0.5 + 0.5, 1 - t);
      const d = downAt(frame.ys, y);
      garb.push(0, d, 0.6 + 0.4 * (1 - Math.abs(u)), u * 0.4);
      // Down the back it goes with the spine, and below the hips it hangs from them.
      const a = Math.min(1, Math.max(0, (d - 0.25) / 0.3));
      const b = Math.min(1, Math.max(0, (d - 0.6) / 0.4));
      skin.push(chest, spine, hips, 0);
      weights.push((1 - a) * (1 - b), a * (1 - b), b, 0);
      if (r < rows && k < cols) {
        const i = r * (cols + 1) + k;
        index.push(i, i + 1, i + cols + 1, i + 1, i + cols + 2, i + cols + 1);
      }
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(skin, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  geo.setAttribute('aGarb', new THREE.Float32BufferAttribute(garb, 4));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

type Skull = { origin: THREE.Vector3; headH: number; headRx: number; headRz: number };
/** Rings of a hat from the brim up: how wide, how high, and whether it is the band. */
const HATS: Record<Exclude<GarbHead['kind'], 'hood' | 'bubble'>, readonly (readonly [number, number, number])[]> = {
  'iron-cap': [
    [0.98, 0.1, 1],
    [1.07, 0.1, 1],
    [1.08, 0.2, 1],
    [1.045, 0.215, 0],
    [1.04, 0.35, 0],
    [1, 0.52, 0],
    [0.92, 0.68, 0],
    [0.77, 0.83, 0],
    [0.54, 0.95, 0],
    [0.27, 1.02, 0],
    [0, 1.05, 0],
  ],
  coif: [
    [0.97, -0.18, 0],
    [1.02, -0.17, 0],
    [1.03, 0.05, 0],
    [1.03, 0.26, 0],
    [1.0, 0.46, 0],
    [0.92, 0.66, 0],
    [0.76, 0.82, 0],
    [0.5, 0.94, 0],
    [0.25, 0.99, 0],
    [0, 1, 0],
  ],
  'straw-hat': [
    [1.02, 0.3, 0],
    [1.4, 0.24, 0],
    [1.78, 0.14, 0],
    [1.8, 0.17, 0],
    [1.4, 0.28, 0],
    [1.07, 0.35, 1],
    [1.05, 0.47, 1],
    [1.04, 0.48, 0],
    [0.98, 0.75, 0],
    [0.86, 0.93, 0],
    [0.55, 1.02, 0],
    [0, 1.04, 0],
  ],
};

export function garbHat(head: THREE.Object3D, skull: Skull, hat: GarbHead, material: THREE.MeshStandardMaterial): THREE.Mesh | null {
  if (hat.kind === 'hood' || hat.kind === 'bubble') return null;
  const rings = HATS[hat.kind];
  const geo = new THREE.LatheGeometry(
    rings.map(([r, y]) => new THREE.Vector2(r, y)),
    48,
  );
  const pos = geo.getAttribute('position');
  const [main, band] = [linear(hat.color), linear(hat.trim ?? hat.color)];
  const colors: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const [, y, trim] = rings[i % rings.length]!;
    const turn = Math.atan2(pos.getX(i), pos.getZ(i));
    // A coif is open round the face.
    if (hat.kind === 'coif' && y < 0.3) pos.setY(i, y + (0.34 - y) * THREE.MathUtils.smoothstep(Math.cos(turn), 0.1, 0.55));
    const c = trim ? band : main;
    const straw = hat.kind === 'straw-hat' ? 0.92 + 0.08 * Math.cos(turn * 24 + y * 30) : 1;
    colors.push(c.r * straw, c.g * straw, c.b * straw);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  material.vertexColors = true;
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'worn_headwear';
  mesh.position.copy(skull.origin);
  mesh.position.y += skull.headH * 0.637;
  mesh.scale.set(skull.headRx * 1.24 + 0.009, skull.headH * 0.52, skull.headRz * 1.19 + 0.009);
  head.add(mesh);
  return mesh;
}

/** A hood pushed back: a soft roll round the neck that hangs down behind. */
export function hoodGeometry(frame: GarbFrame, bones: readonly THREE.Bone[]): THREE.BufferGeometry {
  const tube = 0.36;
  const geo = new THREE.TorusGeometry(1, tube, 14, 40);
  const pos = geo.getAttribute('position');
  const chest = Math.max(
    0,
    bones.findIndex((b) => b.name === 'chest'),
  );
  const y0 = heightOf(frame, 0.03);
  const garb = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const r = Math.hypot(x, y);
    // Round the neck, with the back at `behind` 1, then round the roll of cloth itself.
    const [side, behind] = [x / r, y / r];
    const [out, up] = [(r - 1) / tube, z / tube];
    const bag = Math.max(0, behind) ** 1.6;
    const [thick, tall] = [0.02 + 0.024 * bag, 0.026 + 0.046 * bag];
    const reach = out * thick - up * 0.016 * bag;
    pos.setXYZ(
      i,
      side * (0.092 + 0.012 * bag + reach),
      y0 + 0.008 - 0.034 * Math.max(0, -behind) - 0.05 * bag + up * tall - 0.045 * bag ** 3 * Math.max(0, -up),
      0.004 - behind * (0.088 + reach) - 0.05 * bag,
    );
    garb.set([0, 0.1, 0.5, x * 0.1], i * 4);
  }
  const skin = new Uint8Array(pos.count * 4);
  const weights = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    skin[i * 4] = chest;
    weights[i * 4] = 1;
  }
  geo.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(skin, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  geo.setAttribute('aGarb', new THREE.BufferAttribute(garb, 4));
  geo.computeVertexNormals();
  return geo;
}

/** A globe of glass over a head, and the ring it sits on. It hangs on the chest, so that the head turns inside it. */
export function bubbleHelmet(frame: GarbFrame, skull: Skull, hat: GarbHead): { group: THREE.Group; materials: THREE.Material[] } {
  const group = new THREE.Group();
  group.name = 'worn_helmet';
  const neck = frame.ys[0];
  const r = skull.headH * 0.74;
  const middle = neck + skull.headH * 0.56;
  const glass = new THREE.MeshStandardMaterial({
    color: linear(hat.color),
    transparent: true,
    opacity: 0.16,
    roughness: 0.06,
    metalness: 0.1,
    depthWrite: false,
  });
  // Brighter toward the rim, the way glass is.
  glass.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `diffuseColor.a = mix( 0.07, 0.6, pow( 1.0 - abs( dot( normalize( vViewPosition ), normalize( vNormal ) ) ), 2.6 ) );
      #include <opaque_fragment>`,
    );
  };
  const globe = new THREE.Mesh(new THREE.SphereGeometry(r, 36, 26, 0, Math.PI * 2, 0, Math.PI * 0.78), glass);
  globe.position.y = middle;
  globe.renderOrder = 6;
  const shine = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false });
  const glint = new THREE.Mesh(new THREE.SphereGeometry(r * 1.005, 10, 8, Math.PI * 0.62, 0.42, Math.PI * 0.2, 0.34), shine);
  glint.position.y = middle;
  glint.renderOrder = 7;
  const metal = new THREE.MeshStandardMaterial({ color: linear(hat.trim ?? hat.color), roughness: 0.45, metalness: 0.35 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.66, 0.017, 12, 40), metal);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = middle - r * 0.76;
  ring.castShadow = true;
  group.add(globe, glint, ring);
  return { group, materials: [glass, shine, metal] };
}

/** What is carried on the back to breathe from. */
export function backPack(frame: GarbFrame, pack: NonNullable<Garb['pack']>): { group: THREE.Group; materials: THREE.Material[] } {
  const group = new THREE.Group();
  group.name = 'worn_pack';
  const wide = Math.abs(frame.arms.l[0].x);
  const [top, low] = [heightOf(frame, 0.12), heightOf(frame, 0.78)];
  const tall = top - low;
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, m: THREE.Material) => {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * 0.22), m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    group.add(mesh);
  };
  const [shell, band, lamp] = [
    new THREE.MeshStandardMaterial({ color: linear(pack.color), roughness: 0.62 }),
    new THREE.MeshStandardMaterial({ color: linear(pack.trim), roughness: 0.6 }),
    new THREE.MeshStandardMaterial({ color: '#8ff0d8', emissive: '#6fe6cf', emissiveIntensity: 0.9 }),
  ];
  const back = -0.215;
  box(0, (top + low) / 2, back, wide * 1.7, tall, 0.17, shell);
  box(0, low + tall * 0.3, back, wide * 1.74, tall * 0.13, 0.178, band);
  for (const s of [-1, 1]) box(s * wide * 0.92, low + tall * 0.36, back + 0.01, 0.07, tall * 0.5, 0.11, band);
  box(wide * 0.45, top - tall * 0.16, back - 0.085, 0.045, 0.024, 0.012, lamp);
  return { group, materials: [shell, band, lamp] };
}

/** Gloves cut from the hands themselves and let out a little, so every finger still moves. */
export function gloveGeometry(body: THREE.BufferGeometry, bones: readonly THREE.Bone[]): THREE.BufferGeometry | null {
  const [pos, normal] = [body.getAttribute('position'), body.getAttribute('normal')];
  const [index, weight] = [body.getAttribute('skinIndex'), body.getAttribute('skinWeight')];
  const tris = body.getIndex();
  if (!tris || !index || !weight || !normal) return null;
  const hand = new Set(bones.flatMap((b, i) => (/^[lr](Hand|Thumb|Index|Middle|Ring|Pinky)/.test(b.name) ? [i] : [])));
  const held = (i: number) => {
    let n = 0;
    for (let k = 0; k < 4; k++) if (hand.has(index.getComponent(i, k))) n += weight.getComponent(i, k);
    return n;
  };
  const from = new Map<number, number>();
  const kept: number[] = [];
  const out = { p: [] as number[], n: [] as number[], uv: [] as number[], i: [] as number[], w: [] as number[] };
  const copy = (i: number) => {
    const known = from.get(i);
    if (known !== undefined) return known;
    const at = out.p.length / 3;
    from.set(i, at);
    const [nx, ny, nz] = [normal.getX(i), normal.getY(i), normal.getZ(i)];
    const by = 0.0035;
    out.p.push(pos.getX(i) + nx * by, pos.getY(i) + ny * by, pos.getZ(i) + nz * by);
    out.n.push(nx, ny, nz);
    out.uv.push(0, 0);
    for (let k = 0; k < 4; k++) {
      out.i.push(index.getComponent(i, k));
      out.w.push(weight.getComponent(i, k));
    }
    return at;
  };
  for (let t = 0; t < tris.count; t += 3) {
    const abc = [tris.getX(t), tris.getX(t + 1), tris.getX(t + 2)];
    if (abc.some((i) => held(i) > 0.35)) kept.push(...abc.map(copy));
  }
  if (!kept.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(out.p, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(out.n, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(out.i, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(out.w, 4));
  geo.setIndex(kept);
  return geo;
}
