import * as THREE from 'three';
import type { StudioLightingPreset } from '../rig3d/style-profile';
import { castsShadow } from './distant-figure';

/** A style's lamps may be amber or violet, but the sun is not: a grey road would be brown and snow would be tan. In a room some of it stays. */
const TINT_LEFT = { outside: 0.3, inside: 0.5 };
const made = {
  outside: new WeakMap<StudioLightingPreset, StudioLightingPreset>(),
  inside: new WeakMap<StudioLightingPreset, StudioLightingPreset>(),
};
function plainer(l: StudioLightingPreset, left: number): StudioLightingPreset {
  const tame = (hex: string) => {
    const c = new THREE.Color(hex);
    const white = Math.max(c.r, c.g, c.b);
    return `#${c.lerp(new THREE.Color(white, white, white), 1 - left).getHexString()}`;
  };
  return {
    ...l,
    hemiSky: tame(l.hemiSky),
    hemiGround: tame(l.hemiGround),
    keyColor: tame(l.keyColor),
    fillColor: tame(l.fillColor),
    rimColor: tame(l.rimColor),
  };
}

/**
 * The studio's lights are set for one person against a dark backdrop. For a style whose people are lit like real ones
 * (`selfShadows`) that much light bleaches a street, so out in the world there is less sun and more sky.
 */
export function worldLights(studio: StudioLightingPreset, where?: keyof typeof TINT_LEFT): StudioLightingPreset {
  if (where) {
    let lit = made[where].get(studio);
    if (!lit) made[where].set(studio, (lit = plainer(worldLights(studio), TINT_LEFT[where])));
    return lit;
  }
  if (!studio.selfShadows) return studio;
  return {
    ...studio,
    keyIntensity: studio.keyIntensity * 0.56,
    hemiIntensity: studio.hemiIntensity * 2.4,
    rimIntensity: studio.rimIntensity * 0.28,
  };
}

/** Half the width (m) of the square of fine shadow around whoever you play: room for the person they talk to. */
const REACH = 2;
const SHADE = 'closeShade';

const shadeChunk = () => {
  const from = THREE.ShaderChunk.lights_fragment_begin;
  const at = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  // The last loop over plain lights is the one for directional lights.
  const loop = from.indexOf('i < NUM_DIR_LIGHTS');
  const spot = from.indexOf(at, loop);
  if (loop < 0 || spot < 0) return from;
  return `${from.slice(0, spot)}#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1 && UNROLLED_LOOP_INDEX == 0
		if ( receiveShadow ) directLight.color *= getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowIntensity, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] );
		#endif
		${from.slice(spot)}`;
};

/**
 * Shadows fine enough for a nose. The world's own shadow map stretches over a whole street, so this is a second one, a few
 * metres wide, that only people look at. Its light is black: it adds nothing, and its shadow is taken from the sun's light
 * instead. It has to be added to the scene after the sun.
 */
export class CloseShade {
  readonly light = new THREE.DirectionalLight('#000000', 1);

  constructor() {
    const { shadow } = this.light;
    this.light.name = 'close-shade';
    shadow.mapSize.set(2048, 2048);
    shadow.bias = -0.0005;
    shadow.normalBias = 0.004;
    shadow.radius = 2;
    shadow.camera.left = shadow.camera.bottom = -REACH;
    shadow.camera.right = shadow.camera.top = REACH;
  }

  /** For a style that has it. Changing it rebuilds shaders, so it follows the style and nothing else. */
  set on(on: boolean) {
    this.light.castShadow = on;
  }
  get on() {
    return this.light.castShadow;
  }

  /** Puts the fine shadows round a point, with the light where the sun is. `drawn`: the flat look has no use for them. */
  aim(sun: THREE.DirectionalLight, at: THREE.Vector3, drawn: boolean) {
    const { shadow, target, position } = this.light;
    shadow.autoUpdate = !drawn;
    if (!this.on || drawn) return;
    position.copy(sun.position).sub(sun.target.position);
    const far = position.length();
    position.add(at);
    target.position.copy(at);
    if (shadow.camera.near !== far - REACH * 1.5) {
      shadow.camera.near = far - REACH * 1.5;
      shadow.camera.far = far + REACH * 1.5;
      shadow.camera.updateProjectionMatrix();
    }
  }

  /** Someone new: they throw shadows, and with a style that has it, feel them too. */
  dress(root: THREE.Object3D) {
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = castsShadow(o);
      if (!this.on || !o.castShadow) return;
      o.receiveShadow = true;
      for (const m of [o.material].flat()) if (m instanceof THREE.MeshStandardMaterial) shaded(m);
    });
  }

  dispose() {
    this.light.dispose();
  }
}

function shaded(mat: THREE.MeshStandardMaterial) {
  if (mat.userData[SHADE]) return;
  mat.userData[SHADE] = true;
  const { onBeforeCompile: base, customProgramCacheKey: key } = mat;
  mat.onBeforeCompile = (shader, renderer) => {
    base.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', shadeChunk());
  };
  mat.customProgramCacheKey = () => `${key.call(mat)}-${SHADE}`;
  mat.needsUpdate = true;
}
