import * as THREE from 'three';
import { FADED, GRIME, WET_DARK } from '@lifesim/bundled';

// Wet clothes and hair: water darkens them, and hair and leather shine. They stay as opaque as they were. Dirt and long
// wear only ever show on what somebody has on.

type Soaks = 'cloth' | 'hair' | 'leather';
interface Dry {
  color: THREE.Color;
  roughness: number;
}
interface Soaking {
  as: Soaks;
  /** In the shader, for styles that work their light out themselves. */
  sheen: { value: number };
  /** In the shader too: how dirty (x) and how faded (y). */
  age: { value: THREE.Vector2 };
  dry?: Dry;
}
/** Wet cloth is dark more than it is shiny: any glossier and it stops being cloth. */
const WET_ROUGH: Record<Soaks, number> = { cloth: 0.7, leather: 0.32, hair: 0.36 };
const soaking = new WeakMap<THREE.Material, Soaking>();

/** Says that water gets into this material. Returns what its shader reads to shine. */
export function soaksUp(material: THREE.MeshStandardMaterial, as: Soaks): Pick<Soaking, 'sheen' | 'age'> {
  const s: Soaking = { as, sheen: { value: 0 }, age: { value: new THREE.Vector2() } };
  soaking.set(material, s);
  return s;
}

/** Everything `root` wears, and its hair, at a wetness from 0 to 1, and as dirty and faded as it is. */
export function soak(root: THREE.Object3D, wet: number, grime = 0, faded = 0): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (const m of [o.material].flat() as THREE.MeshStandardMaterial[]) {
      const s = soaking.get(m);
      if (!s) continue;
      const dry = (s.dry ??= { color: m.color.clone(), roughness: m.roughness });
      // Colours are mixed in linear light here, where the same darkness to the eye is a deeper cut.
      m.color.copy(dry.color).multiplyScalar((1 - WET_DARK[s.as] * wet) ** 1.6);
      m.roughness = THREE.MathUtils.lerp(dry.roughness, Math.min(dry.roughness, WET_ROUGH[s.as]), wet);
      s.sheen.value = wet;
      s.age.value.set(grime, faded);
    }
  });
}

/** For drawn styles: light caught along the shoulders and the outer edges of sleeves and hems. Needs `dLight` and `normal`. */
export const WET_SHEEN_GLSL = /* glsl */ `
  if (uWet > 0.0) {
    vec3 wetN = normalize(normal);
    float wetEdge = 1.0 - clamp(dot(wetN, normalize(vViewPosition)), 0.0, 1.0);
    float wetGlint = smoothstep(0.5, 0.62, wetEdge) * smoothstep(0.12, 0.4, wetN.y);
    gl_FragColor.rgb += dLight * RECIPROCAL_PI * 0.16 * wetGlint * uWet * uDesign3D;
  }`;

const glsl = (hex: string) => {
  const c = new THREE.Color(hex);
  return `vec3(${[c.r, c.g, c.b].map((v) => v.toFixed(4)).join(', ')})`;
};
/** Faded all over, and dirty in patches that run together. Goes in where the colour of the cloth is known. */
export const WORN_CLOTH_PARS_GLSL = /* glsl */ `
  uniform vec2 uClothAge;
  varying vec3 vClothAt;
  float clothHash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float clothBlot(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(clothHash(i), clothHash(i + vec3(1, 0, 0)), f.x), mix(clothHash(i + vec3(0, 1, 0)), clothHash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(clothHash(i + vec3(0, 0, 1)), clothHash(i + vec3(1, 0, 1)), f.x), mix(clothHash(i + vec3(0, 1, 1)), clothHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }`;
export const WORN_CLOTH_GLSL = /* glsl */ `
  if (uClothAge.x + uClothAge.y > 0.0) {
    float clothSpot = clothBlot(vClothAt * 9.0) * 0.65 + clothBlot(vClothAt * 23.0) * 0.35;
    diffuseColor.rgb = mix(diffuseColor.rgb, ${glsl(FADED.color)}, uClothAge.y * ${FADED.most.toFixed(2)} * (0.6 + 0.8 * clothSpot));
    float clothDirt = smoothstep(0.78 - 0.5 * uClothAge.x, 0.98 - 0.4 * uClothAge.x, clothSpot);
    diffuseColor.rgb = mix(diffuseColor.rgb, ${glsl(GRIME.color)}, uClothAge.x * (0.16 + 0.62 * clothDirt));
  }`;
