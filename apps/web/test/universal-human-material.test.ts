import * as THREE from 'three';
import { buildCharacterRamps, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { describe, expect, it } from 'vitest';
import { resolveStyleProfile } from '../src/lib/rig3d/style-profile';
import { createMatchingSkinMaterial, createUniversalSkinMaterial } from '../src/lib/rig3d/universal-human-material';
import { render } from './port-test-utils';

/** Resolve `#ifdef` / `#ifndef` / `#if !defined(...)` blocks for a given set of active defines. */
function preprocessDefines(src: string, defines: Set<string>): string {
  const out: string[] = [];
  const stack: boolean[] = [];
  for (const line of src.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('#ifdef ')) {
      const name = trimmed.slice(7).trim();
      stack.push(defines.has(name));
      continue;
    }
    if (trimmed.startsWith('#ifndef ')) {
      const name = trimmed.slice(8).trim();
      stack.push(!defines.has(name));
      continue;
    }
    if (trimmed.startsWith('#if !defined(STUDIO_CAVITY) && !defined(STUDIO_APPENDAGE)')) {
      stack.push(!defines.has('STUDIO_CAVITY') && !defines.has('STUDIO_APPENDAGE'));
      continue;
    }
    if (trimmed.startsWith('#if ')) {
      stack.push(true);
      out.push(line);
      continue;
    }
    if (trimmed.startsWith('#else')) {
      if (stack.length) stack[stack.length - 1] = !stack[stack.length - 1];
      else out.push(line);
      continue;
    }
    if (trimmed.startsWith('#endif')) {
      stack.pop();
      continue;
    }
    if (stack.every(Boolean)) out.push(line);
  }
  return out.join('\n');
}

describe('universal skin & cavity shader attribute budget', () => {
  it('excludes torso-only attributes from STUDIO_CAVITY and STUDIO_APPENDAGE materials to stay under MAX_VERTEX_ATTRIBS=16', () => {
    const palette = rigPaletteFromVisualSpec({}, { age: 25, dressState: 'basewear' });
    const profile = resolveStyleProfile(render);
    const ramps = buildCharacterRamps({ ...palette, eyeColor: '#4f6d9a' }, 'neutral', render);

    const dummyTex = new THREE.Texture();
    const bodyMat = createUniversalSkinMaterial(dummyTex, dummyTex, ramps, render, profile);
    const appMat = createMatchingSkinMaterial({ ramps, render, profile });
    const cavMat = createMatchingSkinMaterial({ ramps, render, profile });
    cavMat.defines = { ...cavMat.defines, STUDIO_CAVITY: 1 };

    try {
      expect(appMat.defines?.STUDIO_APPENDAGE).toBe(1);
      expect(cavMat.defines?.STUDIO_APPENDAGE).toBe(1);
      expect(cavMat.defines?.STUDIO_CAVITY).toBe(1);

      expect(bodyMat.customProgramCacheKey()).toContain('-body-');
      expect(appMat.customProgramCacheKey()).toContain('-app-');
      expect(cavMat.customProgramCacheKey()).toContain('-cav-');

      const cavShader = {
        uniforms: {},
        vertexShader: THREE.ShaderLib.physical.vertexShader,
        fragmentShader: THREE.ShaderLib.physical.fragmentShader,
      } as unknown as THREE.WebGLProgramParametersWithUniforms;
      cavMat.onBeforeCompile(cavShader, undefined as unknown as THREE.WebGLRenderer);

      const resolvedVert = preprocessDefines(cavShader.vertexShader, new Set(['STUDIO_CAVITY', 'STUDIO_APPENDAGE']));
      const customAttrs = [...resolvedVert.matchAll(/^\s*attribute\s+\S+\s+(\w+)\s*;/gm)].map((m) => m[1]);
      expect(customAttrs).toEqual(['portDepth', 'regionTint', 'skinStretch', 'regionDetail', 'regionDetail2', 'regionTintDyn']);
      expect(customAttrs.length).toBeLessThanOrEqual(6);
      for (const excluded of ['nailBed', 'regionDisc', 'regionDiscColor', 'aFaceFlatNormal', 'aFaceFlatMask']) {
        expect(customAttrs).not.toContain(excluded);
      }

      const resolvedFrag = preprocessDefines(cavShader.fragmentShader, new Set(['STUDIO_CAVITY', 'STUDIO_APPENDAGE']));
      expect(resolvedFrag).not.toContain('uCelMix > 0.05');
      expect(resolvedFrag).toContain('deepFoldAO');

      // Base torso bodyMat must also fit within Mesa MAX_VERTEX_ATTRIBS = 16 (at most 10 custom + built-ins)
      const bodyShader = {
        uniforms: {},
        vertexShader: THREE.ShaderLib.physical.vertexShader,
        fragmentShader: THREE.ShaderLib.physical.fragmentShader,
      } as unknown as THREE.WebGLProgramParametersWithUniforms;
      bodyMat.onBeforeCompile(bodyShader, undefined as unknown as THREE.WebGLRenderer);
      const resolvedBodyVert = preprocessDefines(bodyShader.vertexShader, new Set());
      const bodyCustomAttrs = [...resolvedBodyVert.matchAll(/^\s*attribute\s+\S+\s+(\w+)\s*;/gm)].map((m) => m[1]);
      expect(bodyCustomAttrs.length).toBeLessThanOrEqual(10);
    } finally {
      dummyTex.dispose();
      bodyMat.dispose();
      appMat.dispose();
      cavMat.dispose();
    }
  });
});

it('keeps synthetic cel shadow and perfusion separate from the skin palette when switching finishes', () => {
  const palette = rigPaletteFromVisualSpec({}, { age: 25, dressState: 'basewear' });
  const ramps = buildCharacterRamps({ ...palette, eyeColor: '#4f6d9a' }, 'neutral', render);
  const mat = createMatchingSkinMaterial({ ramps, render, profile: resolveStyleProfile(render) });
  try {
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.physical.vertexShader,
      fragmentShader: THREE.ShaderLib.physical.fragmentShader,
    } as unknown as THREE.WebGLProgramParametersWithUniforms;
    mat.onBeforeCompile(shader, undefined as unknown as THREE.WebGLRenderer);
    const frag = preprocessDefines(shader.fragmentShader, new Set(['STUDIO_APPENDAGE']));
    expect(frag).toContain('shadowTint = syntheticSurface ? diffuseColor.rgb');
    expect(frag).toContain('float band = syntheticSurface ? 0.24 : clamp(');
    expect(frag).toContain('hiCap = syntheticSurface ? min(highlight, vec3(0.86))');
    expect(frag).toContain('shoulder / max(highLum');
    expect(frag).toContain('mix(uSkinBaseLum, localLum, max(regionTintW, discW))');
    expect(frag).not.toContain('pow((lum -');
    expect(frag).toContain('if (!syntheticSurface) gl_FragColor.rgb = mix(gl_FragColor.rgb');
    for (const [style, id] of [['bionic-synth', 2], ['bionic-chrome', 1], ['biological', 0]] as const) {
      mat.userData.setModStyle({ style });
      expect(shader.uniforms.uModMaterialStyle!.value).toBe(id);
    }
  } finally {
    mat.dispose();
  }
});

it('feathers living punctures without tinting clear skin at partial coverage', () => {
  const palette = rigPaletteFromVisualSpec({}, { age: 25 });
  const ramps = buildCharacterRamps({ ...palette, eyeColor: '#4f6d9a' }, 'neutral', render);
  const mat = createMatchingSkinMaterial({ ramps, render, profile: resolveStyleProfile(render) });
  try {
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.physical.vertexShader,
      fragmentShader: THREE.ShaderLib.physical.fragmentShader,
    } as unknown as THREE.WebGLProgramParametersWithUniforms;
    mat.onBeforeCompile(shader, undefined as unknown as THREE.WebGLRenderer);
    const bare = preprocessDefines(shader.fragmentShader, new Set());
    const marked = preprocessDefines(shader.fragmentShader, new Set(['SKIN_MARK_ROWS']));
    expect(bare).not.toContain('channelWeight');
    expect(bare).not.toContain('halfSpan');
    expect(marked).toContain('float halfSpan=width*taper');
    expect(marked).toContain('core=lower-upper');
    expect(marked).toContain('gate*max(core,bank)*phase.z');
    expect(marked).toContain('roundMark && phase.w<0.5');
    expect(marked).toContain('smoothstep(inner-aa,span+aa,dist)');
    expect(marked).toContain('float channelWeight = 0.0');
    expect(marked).toContain('facePigment = mix(facePigment, 1.0, channelWeight)');
    expect(marked).toContain('mix(reflectedPigment, diffuseColor.rgb, channelWeight / facePigment)');
    expect(marked).toContain('rimMask *= 1.0 - channelWeight');
  } finally {
    mat.dispose();
  }
});
