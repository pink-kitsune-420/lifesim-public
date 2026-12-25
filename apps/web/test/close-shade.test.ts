import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig, evaluateUniversalHuman, resolveStyleProfile } from '../src/lib/rig3d';
import { hangOverChest } from '../src/lib/rig3d/chest-compression';
import { resolveExpressionWeights } from '../src/lib/rig3d/rig-surface-math';
import { resolveStudioLighting } from '../src/lib/rig3d/style-profile';
import { CloseShade, worldLights } from '../src/lib/world/close-shade';

const real = resolveArtStyle('editorial-realism').render;
const anime = resolveArtStyle('soft-anime-cel').render;
const palette = rigPaletteFromVisualSpec({ hairBack: 'mid-back', topStyle: 'tee', bottomStyle: 'jeans' }, { age: 30, dressState: 'clothed' });
const compiled = (m: THREE.Material) => {
  const shader = { uniforms: {}, vertexShader: '', fragmentShader: '#include <lights_fragment_begin>' };
  m.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
  return shader.fragmentShader;
};

describe('The realistic style out in the world', () => {
  it('has about as much sun as the other styles, and leaves theirs alone', () => {
    const sun = (r: typeof real) => {
      const l = worldLights(resolveStudioLighting(r));
      return l.exposure * l.keyIntensity;
    };
    expect(sun(real)).toBeLessThan(sun(anime) * 2.6);
    expect(sun(real)).toBeGreaterThan(sun(anime));
    const l = resolveStudioLighting(anime);
    expect(worldLights(l)).toBe(l);
  });

  it('takes the fine shadow from the sun, for people only', () => {
    const rig = buildProceduralAnimeRig(palette, real);
    const shade = new CloseShade();
    try {
      shade.on = true;
      shade.dress(rig.root);
      const skin = rig.root.getObjectByName('head_skin') as THREE.Mesh;
      expect(skin.receiveShadow && skin.castShadow).toBe(true);
      const code = compiled([skin.material].flat()[0]!);
      // three.js can rename what this looks for; the shadow would then vanish without an error.
      expect(code).toContain('UNROLLED_LOOP_INDEX == 0');
      expect(code.indexOf('directionalShadowMap[ 1 ]')).toBeGreaterThan(code.indexOf('i < NUM_DIR_LIGHTS'));
      rig.root.traverse((o) => {
        if (/outline/.test(o.name)) expect(o.receiveShadow).toBe(false);
      });
    } finally {
      rig.dispose();
      shade.dispose();
    }
  });

  it('leaves drawn styles without shadows on themselves', () => {
    const rig = buildProceduralAnimeRig(palette, anime);
    const shade = new CloseShade();
    shade.dress(rig.root);
    let casting = 0;
    rig.root.traverse((o) => {
      if (o.castShadow) casting++;
      expect(o.receiveShadow).toBe(false);
    });
    expect(casting).toBeGreaterThan(3);
    rig.dispose();
  });

  it('follows whoever you play, with the light where the sun is, and rests in the flat view', () => {
    const shade = new CloseShade();
    const sun = new THREE.DirectionalLight();
    sun.position.set(14.2, 7, 25.6);
    sun.target.position.set(10, 0, 20);
    shade.on = true;
    shade.aim(sun, new THREE.Vector3(10, 1, 20), false);
    expect(shade.light.position.toArray().map((n) => +n.toFixed(3))).toEqual([14.2, 8, 25.6]);
    const { near, far } = shade.light.shadow.camera;
    const away = Math.hypot(4.2, 7, 5.6);
    expect(near).toBeGreaterThan(0);
    expect(near).toBeLessThan(away - 2);
    expect(far).toBeGreaterThan(away + 2);
    shade.aim(sun, new THREE.Vector3(), true);
    expect(shade.light.shadow.autoUpdate).toBe(false);
  });
});

describe('Realistic people', () => {
  it('rest with the corners of their mouth up a little, and still frown', () => {
    expect(resolveExpressionWeights('neutral', 0, 0).expr_smile).toBe(0.08);
    expect(resolveExpressionWeights('neutral', 0, 0, 0, 0.3).expr_smile).toBe(0.3);
    expect(resolveExpressionWeights('angry', 0, 0, 0, 0.3)).toEqual(resolveExpressionWeights('angry', 0, 0));
  });

  it('wear tops that hang smoothly and never dip into the skin', () => {
    const body = evaluateUniversalHuman(palette, real, resolveStyleProfile(real));
    const base = body.bodyPos.slice(),
      normals = body.bodyNormals.slice();
    hangOverChest(body.asset, base, normals);
    let moved = 0,
      most = 0;
    for (let i = 0; i < base.length; i += 3) {
      const d = [0, 1, 2].map((k) => base[i + k]! - body.bodyPos[i + k]!);
      const size = Math.hypot(...d);
      if (size > 1e-6) {
        moved++;
        expect(d[0]! * normals[i]! + d[1]! * normals[i + 1]! + d[2]! * normals[i + 2]!).toBeGreaterThan(0);
      }
      most = Math.max(most, size);
    }
    expect(moved).toBeGreaterThan(20);
    expect(moved).toBeLessThan(base.length / 3 / 20);
    expect(most).toBeLessThan(0.02);
  });
});
