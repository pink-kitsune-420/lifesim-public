import * as THREE from 'three';
import { WET_DARK } from '@lifesim/bundled';

// Wet clothes and hair: water darkens them, and hair and leather shine. They stay as opaque as they were.

type Soaks = 'cloth' | 'hair' | 'leather';
interface Dry {
  color: THREE.Color;
  roughness: number;
}
interface Soaking {
  as: Soaks;
  /** In the shader, for styles that work their light out themselves. */
  sheen: { value: number };
  dry?: Dry;
}
/** Wet cloth is dark more than it is shiny: any glossier and it stops being cloth. */
const WET_ROUGH: Record<Soaks, number> = { cloth: 0.7, leather: 0.32, hair: 0.36 };
const soaking = new WeakMap<THREE.Material, Soaking>();

/** Says that water gets into this material. Returns what its shader reads to shine. */
export function soaksUp(material: THREE.MeshStandardMaterial, as: Soaks): { value: number } {
  const sheen = { value: 0 };
  soaking.set(material, { as, sheen });
  return sheen;
}

/** Everything `root` wears, and its hair, at a wetness from 0 to 1. */
export function soak(root: THREE.Object3D, wet: number): void {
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
