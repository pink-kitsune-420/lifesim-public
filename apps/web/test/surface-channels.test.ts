// T-2527: shader micro-relief and animated tint channels (neutral fixtures).
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  buildProceduralAnimeRig,
  createSurfaceChannels,
  registerRig3DAttachmentHook,
  SURFACE_CHANNEL_COUNT,
  SURFACE_DETAIL_PATTERN_IDS,
  unregisterRig3DAttachmentHook,
  type Rig3DAttachmentContext,
  type Rig3DSurfaceRegionSpec,
} from '../src/lib/rig3d';
import { adultPalette, render, useAdultEdition } from './port-test-utils';

useAdultEdition('test.surface-channels.adult');

const SPEC: Rig3DSurfaceRegionSpec = {
  id: 'test.channels.belly',
  anchor: 'chestL',
  radiusMm: { u: 24, v: 24, depth: 18 },
  refineLevels: 1,
  detail: [
    { pattern: 'bumps', scaleMm: 2.5, strengthMm: (u, v) => (Math.hypot(u, v) < 14 ? 0.4 : 0) },
    { pattern: 'radial-folds', scaleMm: 3, strengthMm: () => 0.15, channel: 'test.pucker' },
  ],
  dynamicTint: [{ channel: 'test.flush', colorHex: '#d05a5a', weight: (u, v) => Math.max(0, 1 - Math.hypot(u, v) / 20) }],
};

function withChannels<T>(
  spec: Rig3DSurfaceRegionSpec | null,
  fn: (ctx: Rig3DAttachmentContext, rig: ReturnType<typeof buildProceduralAnimeRig>) => T,
): T {
  const id = `test.channels.${Math.random().toString(36).slice(2)}`;
  let captured: Rig3DAttachmentContext | null = null;
  registerRig3DAttachmentHook({
    id,
    mount: (ctx) => {
      captured = ctx;
      if (spec) ctx.registerSurfaceRegion?.(spec);
    },
  });
  const rig = buildProceduralAnimeRig(adultPalette(), render);
  try {
    return fn(captured!, rig);
  } finally {
    rig.dispose();
    unregisterRig3DAttachmentHook(id);
  }
}

const torsoOf = (rig: { root: THREE.Object3D }) => rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;

describe('surface channels (T-2527)', () => {
  it('conditions skin weights locally without reshaping the surface or changing the joint budget', () => {
    const sample = (skinSmoothing: boolean) =>
      withChannels({ ...SPEC, skinSmoothing }, (ctx, rig) => {
        const g = torsoOf(rig).geometry;
        return {
          anchor: ctx.anchors.chestL.clone(),
          position: g.getAttribute('position').array.slice(),
          weights: g.getAttribute('skinWeight').array.slice(),
          indices: g.getAttribute('skinIndex').array.slice(),
        };
      });
    const before = sample(false);
    const after = sample(true);
    expect(after.position).toEqual(before.position);
    const p = new THREE.Vector3();
    let changed = 0;
    for (let off = 0; off < after.weights.length; off += 4) {
      let same = true;
      let sum = 0;
      for (let i = off; i < off + 4; i++) {
        same &&= before.weights[i] === after.weights[i] && before.indices[i] === after.indices[i];
        sum += after.weights[i]!;
      }
      if (same) continue;
      changed++;
      expect(sum).toBeCloseTo(1, 5);
      expect(p.fromArray(after.position, (off / 4) * 3).distanceTo(after.anchor)).toBeLessThan(0.04);
    }
    expect(changed).toBeGreaterThan(0);
  });

  it('allocates up to seven channels per kind and clamps values', () => {
    const ch = createSurfaceChannels();
    expect(ch.detailIndex(undefined)).toBe(0);
    const ids = Array.from({ length: SURFACE_CHANNEL_COUNT }, (_, i) => `d${i}`);
    const idx = ids.map((id) => ch.detailIndex(id));
    expect(idx.slice(0, SURFACE_CHANNEL_COUNT - 1)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(idx[SURFACE_CHANNEL_COUNT - 1]).toBe(-1);
    expect(ch.detailIndex('d0')).toBe(1);
    expect(ch.setDetail('d0', 9)).toBe(true);
    expect(ch.detailValue('d0')).toBe(3);
    expect(ch.tintIndex('t', '#ff0000')).toBe(1);
    expect(ch.tintValue('t')).toEqual({ color: '#ff0000', strength: 0 });
    ch.setTint('t', null, 2);
    expect(ch.tintValue('t')!.strength).toBe(1);
  });

  it('bakes micro-relief and dynamic tint inside the footprint only', () =>
    withChannels(SPEC, (ctx, rig) => {
      const g = torsoOf(rig).geometry;
      const detail = g.getAttribute('regionDetail') as THREE.BufferAttribute;
      const detail2 = g.getAttribute('regionDetail2') as THREE.BufferAttribute;
      expect(detail2, 'second layer in the second slot').toBeTruthy();
      const dyn = g.getAttribute('regionTintDyn') as THREE.BufferAttribute;
      expect(detail).toBeTruthy();
      expect(dyn).toBeTruthy();
      const pos = g.getAttribute('position') as THREE.BufferAttribute;
      const anchor = ctx.anchors.chestL;
      const p = new THREE.Vector3();
      let inside = 0;
      let bumps = 0;
      let folds = 0;
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i);
        const far = p.distanceTo(anchor) > 0.04;
        const code = detail.getZ(i);
        const code2 = detail2.getZ(i);
        if (far) {
          expect(code, `vertex ${i} outside`).toBe(0);
          expect(code2).toBe(0);
          expect(detail.getW(i)).toBe(0);
          expect(dyn.getY(i)).toBe(0);
          continue;
        }
        if (code > 0) {
          inside++;
          // Every footprint vertex carries both codes, so no triangle mixes patterns.
          expect(code % 8).toBe(SURFACE_DETAIL_PATTERN_IDS.bumps);
          expect(code2 % 8).toBe(SURFACE_DETAIL_PATTERN_IDS['radial-folds']);
        }
        if (detail.getW(i) > 0) bumps++;
        if (code2 > 0) {
          folds++;
          expect(Math.floor(code2 / 8), 'folds ride an animated channel').toBeGreaterThan(0);
        }
        if (dyn.getY(i) > 0) expect(dyn.getX(i)).toBeGreaterThan(0);
      }
      expect(inside).toBeGreaterThan(20);
      expect(bumps).toBeGreaterThan(5);
      expect(folds).toBeGreaterThan(5);
    }));

  it('animates channels through uniforms without rebuilding the torso', () =>
    withChannels(SPEC, (ctx, rig) => {
      rig.update(1 / 60, 0);
      const torso = torsoOf(rig);
      const before = { pos: torso.geometry.getAttribute('position'), detail: torso.geometry.getAttribute('regionDetail') };
      const mat = (Array.isArray(torso.material) ? torso.material[0] : torso.material) as THREE.MeshStandardMaterial;
      const uni = mat.userData.perfusionUniforms;
      expect(ctx.setDetailChannel!('test.pucker', 2)).toBe(true);
      expect(ctx.setTintChannel!('test.flush', null, 0.6)).toBe(true);
      rig.update(1 / 60, 1 / 60);
      expect(torso.geometry.getAttribute('position')).toBe(before.pos);
      expect(torso.geometry.getAttribute('regionDetail')).toBe(before.detail);
      expect(uni.uDetailChannels.value).toContain(2);
      expect(uni.uTintChannels.value.some((v: THREE.Vector4) => Math.abs(v.w - 0.6) < 1e-6 && v.x > v.y * 2)).toBe(true);
      expect(rig.getSurfaceChannel!('test.flush').tint!.strength).toBeCloseTo(0.6, 6);
      // Materials made for attachments share the same channel uniforms.
      const own = ctx.createTorsoSkinMaterial!();
      expect(own.userData.perfusionUniforms.uDetailChannels).toBe(uni.uDetailChannels);
    }));

  it('lets attachments read live skin contacts with their bind-space centre', () =>
    withChannels(null, (ctx, rig) => {
      const a = ctx.anchors.chestL;
      const n = new THREE.Vector3(0, 0, 1);
      expect(
        rig.addSkinContact!({ id: 'probe', mode: 'press', worldPoint: a.clone(), normal: n.clone(), radiusMm: 8, depthMm: 3, space: 'model' }),
      ).toBe(true);
      rig.update(1 / 60, 0);
      rig.update(1 / 60, 1 / 60);
      const list = ctx.getSkinContacts!();
      expect(list).toHaveLength(1);
      expect(list[0]!.modelPoint!.distanceTo(a)).toBeLessThan(1e-6);
      expect(list[0]!.depthMm).toBeCloseTo(3, 3);
      expect(list[0]!.envelope).toBeGreaterThan(0);
    }));

  it('injects micro-relief, tint channels and style detail scale into the skin shader in every art style', async () => {
    const { ART_STYLE_IDS } = await import('@lifesim/images');
    const { resolveArtStyle, buildCharacterRamps, rigPaletteFromVisualSpec } = await import('@lifesim/bundled');
    const { createUniversalSkinMaterial, createMatchingSkinMaterial, resolveStyleProfile, rigStyleInfo } = await import('../src/lib/rig3d');
    const pal = rigPaletteFromVisualSpec({}, { actorId: 'channels-shader', age: 30 });
    const tex = new THREE.DataTexture(new Uint8Array([200, 160, 150, 255]), 1, 1);
    for (const id of ART_STYLE_IDS.filter((x) => x !== 'custom')) {
      const r = resolveArtStyle(id).render;
      const profile = resolveStyleProfile(r);
      const ramps = buildCharacterRamps({ ...pal, eyeColor: '#4f6d9a' }, 'neutral', r, 0.1);
      for (const [mat, lib] of [
        [createUniversalSkinMaterial(tex, tex, ramps, r, profile, tex), 'standard'],
        [createMatchingSkinMaterial({ ramps, render: r, profile }), 'physical'],
      ] as const) {
        const shader = {
          uniforms: {} as Record<string, { value: unknown }>,
          vertexShader: THREE.ShaderLib[lib].vertexShader,
          fragmentShader: THREE.ShaderLib[lib].fragmentShader,
        };
        mat.onBeforeCompile(shader as never, undefined as never);
        expect(shader.vertexShader).toContain('attribute vec4 regionDetail;');
        expect(shader.vertexShader).toContain('attribute vec4 regionTintDyn;');
        // Per-pixel disc pigment (T-2555), declared on both sides and drawn beneath the per-vertex tint.
        expect(shader.vertexShader).toContain('attribute vec4 regionDisc;');
        expect(shader.vertexShader).toContain('attribute vec4 regionDiscColor;');
        expect(shader.fragmentShader).toContain('varying vec4 vRegionDisc;');
        const f = shader.fragmentShader;
        expect(f.indexOf('float discS')).toBeGreaterThan(-1);
        expect(f.indexOf('float discS')).toBeLessThan(f.indexOf('float regionTintW'));
        expect(shader.fragmentShader).toContain('float skinDetailPattern(int pat, vec2 p)');
        expect(shader.fragmentShader).toContain(`uniform vec4 uTintChannels[${SURFACE_CHANNEL_COUNT}];`);
        expect(shader.fragmentShader).toContain('float regionRelief(vec4 d)');
        expect(shader.fragmentShader).toContain('float relief = regionRelief(vRegionDetail);');
        expect(f).toMatch(/dFdx\(wh\);\s+float dhy = dFdy\(wh\);\s+if/);
        expect(f).not.toMatch(/if \(skinBump\)\s*\{[^}]*dFdx/);
        expect(shader.fragmentShader).toContain('if (uReliefSlots > 1.5) relief += regionRelief(vRegionDetail2);');
        expect(shader.vertexShader).toContain('attribute vec4 regionDetail2;');
        expect(shader.uniforms.uDetailScale!.value).toBe(rigStyleInfo(profile).detailScale);
        expect((shader.uniforms.uDetailChannels!.value as number[]).length).toBe(SURFACE_CHANNEL_COUNT);
      }
    }
  });
});
