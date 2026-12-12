import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createCurvatureMaterial, createIsophoteMaterial } from '../src/lib/rig3d';

// The views patch three.js' normal shader at named includes: if an upgrade renames one, the patch must not silently
// fall back to the plain normal view.
describe('surface inspection materials (T-2547)', () => {
  for (const [name, make] of [
    ['isophote', createIsophoteMaterial],
    ['curvature', createCurvatureMaterial],
  ] as const) {
    it(`${name}: patches the normal shader's vertex and fragment stages`, () => {
      const m = make();
      const shader = {
        vertexShader: THREE.ShaderLib.normal.vertexShader,
        fragmentShader: THREE.ShaderLib.normal.fragmentShader,
        uniforms: {},
      } as unknown as THREE.WebGLProgramParametersWithUniforms;
      m.onBeforeCompile(shader, undefined as unknown as THREE.WebGLRenderer);
      expect(shader.vertexShader).toContain('vInspectPos = mvPosition.xyz;');
      expect(shader.fragmentShader).toContain('varying vec3 vInspectPos;');
      expect(shader.fragmentShader).toContain('gl_FragColor = vec4(');
      expect(m.customProgramCacheKey()).toContain(name);
      m.dispose();
    });
  }
});
