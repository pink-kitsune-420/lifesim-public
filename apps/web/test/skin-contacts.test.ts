// T-2520: skin contacts and rim tension. The field on its own (volume-preserving press, bulges between grabbing
// fingers, exponential pull), then on a real rig: dents and pulls recover to rest, the stretch attribute, gating,
// the contact cap, rim tension spreading into the region, and the per-frame budget.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { rigPaletteFromVisualSpec } from '@lifesim/bundled';
import {
  buildProceduralAnimeRig,
  normalizeSkinContact,
  placeCollider,
  type Rig3DColliderShape,
  dentProfile,
  DENT_CUTOFF,
  resetAnatomyDetailForTests,
  resolveSkinContactFrame,
  setAnatomyDetailSetting,
  skinContactDisplacement,
  twoHandStretch,
  type Rig3DInstance,
  type Rig3DSkinContact,
} from '../src/lib/rig3d';
import { createSkinContactSystem } from '../src/lib/rig3d/skin-contacts';
import { adultPalette, examplePortSpec, render, useAdultEdition, withPortRig } from './port-test-utils';

useAdultEdition('test.skin-contacts.adult');

const flatContact = (mode: Rig3DSkinContact['mode'], over: Partial<Rig3DSkinContact> = {}) =>
  resolveSkinContactFrame({ mode, radiusMm: 12, depthMm: 6, ...over }, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 1), over.pullVector);

/** Evaluate a contact on a dense flat grid (1 mm cells): z displacement per cell. */
function gridField(c: ReturnType<typeof flatContact>, halfMm = 70) {
  const out = new THREE.Vector3();
  const n = new THREE.Vector3(0, 0, 1);
  const cells: Array<{ x: number; y: number; d: THREE.Vector3 }> = [];
  for (let x = -halfMm; x <= halfMm; x++)
    for (let y = -halfMm; y <= halfMm; y++) {
      out.set(0, 0, 0);
      skinContactDisplacement(c, x * 0.001, y * 0.001, 0, n, out);
      cells.push({ x, y, d: out.clone() });
    }
  return cells;
}

describe('skin contact field', () => {
  it('a press dent preserves volume within 10 %: the ring raises what the dent pushes in', () => {
    // Profile integral over the plane is ~0.
    let net = 0;
    let dent = 0;
    for (let i = 0; i < 4000; i++) {
      const r = ((i + 0.5) / 4000) * DENT_CUTOFF;
      const f = dentProfile(r, 1) * r;
      net += f;
      if (f > 0) dent += f;
    }
    expect(Math.abs(net) / dent).toBeLessThan(0.01);
    for (const mode of ['press', 'grab', 'pinch'] as const) {
      const cells = gridField(flatContact(mode));
      let inward = 0;
      let total = 0;
      for (const c of cells) {
        total += c.d.z;
        if (c.d.z < 0) inward += -c.d.z;
      }
      expect(inward).toBeGreaterThan(0);
      expect(Math.abs(total) / inward).toBeLessThan(0.1);
      // There is a raised bulge somewhere around the dent.
      expect(Math.max(...cells.map((c) => c.d.z))).toBeGreaterThan(0);
    }
  });

  it('bulges between the fingers of a grab and gathers (compresses) the skin between thumb and fingers', () => {
    const c = flatContact('grab', { radiusMm: 45, depthMm: 6 });
    const at = (u: number, v: number) => {
      const out = new THREE.Vector3();
      const p = c.point
        .clone()
        .addScaledVector(c.t1, u * 0.001)
        .addScaledVector(c.t2, v * 0.001);
      skinContactDisplacement(c, p.x, p.y, p.z, c.normal, out);
      return out;
    };
    const rf = Math.min(11, Math.max(6, 45 * 0.18));
    const spacing = 2 * 2.2 * rf * 0.6;
    const fingerU = 45 * 0.35;
    // Under a finger: in. Between two fingers: out.
    expect(at(fingerU, spacing * 0.5).dot(c.normal)).toBeLessThan(0);
    expect(at(fingerU, 0).dot(c.normal)).toBeGreaterThan(0);
    // Gather: points on either side of the centre move toward it along t1.
    expect(at(10, 0).dot(c.t1)).toBeLessThan(0);
    expect(at(-10, 0).dot(c.t1)).toBeGreaterThan(0);
  });

  it('drags skin with an exponential falloff for a pull', () => {
    const c = flatContact('pull', { radiusMm: 10, pullVector: new THREE.Vector3(8, 0, 0) });
    const mag = (u: number) => {
      const out = new THREE.Vector3();
      skinContactDisplacement(c, u * 0.001, 0.0, 0, c.normal, out);
      return out.length();
    };
    expect(mag(0)).toBeCloseTo(0.008, 5);
    expect(mag(10) / mag(0)).toBeCloseTo(Math.exp(-1), 2);
    expect(mag(20) / mag(10)).toBeCloseTo(Math.exp(-1), 2);
    // Skin facing away (the far side) is untouched.
    const out = new THREE.Vector3();
    expect(skinContactDisplacement(c, 0, 0, 0, new THREE.Vector3(0, 0, -1), out)).toBe(0);
    expect(out.length()).toBe(0);
  });
});

function torsoOf(rig: Rig3DInstance) {
  const torso = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
  return torso.geometry;
}

const run = (rig: Rig3DInstance, seconds: number, fps = 60, t0 = 0) => {
  for (let f = 0; f < Math.round(seconds * fps); f++) rig.update(1 / fps, t0 + f / fps);
};

function pressAt(rig: Rig3DInstance, site: string, over: Partial<Rig3DSkinContact> = {}): Rig3DSkinContact {
  const s = rig.resolveSkinSite!(site)!;
  expect(s).not.toBeNull();
  return { id: `press-${site}`, mode: 'press', worldPoint: s.modelPoint, normal: s.modelNormal, radiusMm: 14, depthMm: 7, space: 'model', ...over };
}

describe('skin contacts on the rig', () => {
  it('dents on press, drags on pull and recovers exactly to rest; stretch is 0 at rest, + when stretched, − when compressed', () => {
    resetAnatomyDetailForTests();
    setAnatomyDetailSetting('high');
    const rig = buildProceduralAnimeRig(adultPalette(30), render);
    const geo = torsoOf(rig);
    try {
      run(rig, 0.3);
      const pos = geo.getAttribute('position').array as Float32Array;
      const nrm = geo.getAttribute('normal').array as Float32Array;
      const restPos = Float32Array.from(pos);
      const restNrm = Float32Array.from(nrm);
      const stretch = () => geo.getAttribute('skinStretch').array as Float32Array;
      expect(stretch().every((v) => v === 0)).toBe(true);

      for (const site of ['chestL', 'gluteR', 'innerThighL', 'belly']) {
        expect(rig.addSkinContact!(pressAt(rig, site))).toBe(true);
      }
      run(rig, 0.3, 60, 1);
      let moved = 0;
      for (let i = 0; i < pos.length; i++) if (Math.abs(pos[i]! - restPos[i]!) > 1e-6) moved++;
      expect(moved).toBeGreaterThan(30);
      const S = stretch();
      let taut = 0;
      for (let i = 0; i < S.length; i += 2) if (S[i]! > 0.02) taut++;
      expect(taut).toBeGreaterThan(5);
      // Contact intensity rides along for the shader's flush.
      expect(Math.max(...Array.from(S).filter((_, i) => i % 2 === 1))).toBeGreaterThan(0.3);
      expect(rig.getAnatomyFrameStats!().skinContactsMs).toBeGreaterThan(0);

      // A pinch bunches skin: negative stretch somewhere.
      rig.clearSkinContacts!();
      const b = rig.resolveSkinSite!('belly')!;
      rig.addSkinContact!({ id: 'pinch', mode: 'pinch', worldPoint: b.modelPoint, normal: b.modelNormal, radiusMm: 25, depthMm: 5, space: 'model' });
      run(rig, 0.3, 60, 2);
      expect(Math.min(...Array.from(stretch()).filter((_, i) => i % 2 === 0))).toBeLessThan(-0.02);

      // Pull: tangential drag.
      rig.clearSkinContacts!();
      rig.addSkinContact!({
        id: 'pull',
        mode: 'pull',
        worldPoint: b.modelPoint,
        normal: b.modelNormal,
        radiusMm: 15,
        pullVector: new THREE.Vector3(10, 0, 0),
        space: 'model',
      });
      run(rig, 0.3, 60, 3);
      let maxDx = 0;
      for (let i = 0; i < pos.length; i += 3) maxDx = Math.max(maxDx, pos[i]! - restPos[i]!);
      expect(maxDx).toBeGreaterThan(0.005);

      // Release everything: back to the exact rest buffer after the recovery time.
      rig.clearSkinContacts!();
      run(rig, 1, 60, 4);
      expect(rig.getSkinContacts!()).toHaveLength(0);
      let worst = 0;
      for (let i = 0; i < pos.length; i++) worst = Math.max(worst, Math.abs(pos[i]! - restPos[i]!));
      expect(worst).toBe(0);
      let worstN = 0;
      for (let i = 0; i < nrm.length; i++) worstN = Math.max(worstN, Math.abs(nrm[i]! - restNrm[i]!));
      expect(worstN).toBe(0);
      expect(stretch().every((v) => v === 0)).toBe(true);
    } finally {
      rig.dispose();
      resetAnatomyDetailForTests();
    }
  });

  it('places world-space contacts through the skinning and honours maxSkinContacts (0 = off)', () => {
    resetAnatomyDetailForTests();
    setAnatomyDetailSetting('high');
    const rig = buildProceduralAnimeRig(adultPalette(30), render);
    const geo = torsoOf(rig);
    try {
      rig.setAnimationState?.({ bodyLoop: 'lying' });
      run(rig, 0.5);
      const site = rig.resolveSkinSite!('belly')!;
      expect(site.worldPoint.distanceTo(site.modelPoint)).toBeGreaterThan(0.01);
      const pos = geo.getAttribute('position').array as Float32Array;
      const before = Float32Array.from(pos);
      expect(rig.addSkinContact!({ id: 'w', mode: 'press', worldPoint: site.worldPoint, normal: site.worldNormal, radiusMm: 15, depthMm: 6 })).toBe(
        true,
      );
      run(rig, 0.2, 60, 1);
      // The dent lands at the belly in model space.
      let deepest = -1;
      let best = 0;
      for (let i = 0; i < pos.length; i += 3) {
        const d = Math.hypot(pos[i]! - before[i]!, pos[i + 1]! - before[i + 1]!, pos[i + 2]! - before[i + 2]!);
        if (d > best) {
          best = d;
          deepest = i / 3;
        }
      }
      expect(best).toBeGreaterThan(0.003);
      const p = new THREE.Vector3(before[deepest * 3]!, before[deepest * 3 + 1]!, before[deepest * 3 + 2]!);
      expect(p.distanceTo(site.modelPoint)).toBeLessThan(0.012);

      setAnatomyDetailSetting('high', { maxSkinContacts: 0 });
      run(rig, 0.6, 60, 2);
      let worst = 0;
      for (let i = 0; i < pos.length; i++) worst = Math.max(worst, Math.abs(pos[i]! - before[i]!));
      expect(worst).toBe(0);
    } finally {
      rig.dispose();
      resetAnatomyDetailForTests();
    }
  });

  it('refuses adult-only contacts and chest, glute, inner-thigh and pelvic contacts under 18; neutral sites still work', () => {
    resetAnatomyDetailForTests();
    setAnatomyDetailSetting('high');
    const minor = buildProceduralAnimeRig(rigPaletteFromVisualSpec({}, { actorId: 'minor-contacts', age: 15 }), render);
    const adult = buildProceduralAnimeRig(adultPalette(30), render);
    try {
      for (const site of ['chestL', 'gluteL', 'innerThighR', 'pelvisAnterior']) {
        expect(minor.addSkinContact!(pressAt(minor, site))).toBe(false);
        expect(adult.addSkinContact!(pressAt(adult, site))).toBe(true);
      }
      expect(minor.addSkinContact!(pressAt(minor, 'belly'))).toBe(true);
      expect(minor.addSkinContact!(pressAt(minor, 'belly', { id: 'adult', adultOnly: true }))).toBe(false);
      expect(adult.addSkinContact!(pressAt(adult, 'belly', { id: 'adult', adultOnly: true }))).toBe(true);
      expect(minor.getSkinContacts!().map((c) => c.id)).toEqual(['press-belly']);
    } finally {
      minor.dispose();
      adult.dispose();
      resetAnatomyDetailForTests();
    }
  });

  it('spreads a stretched rim into its region (drawn toward the opening), relaxes over recoverySec, and fingers beside the opening press the skin', () => {
    resetAnatomyDetailForTests();
    setAnatomyDetailSetting('high');
    withPortRig(
      adultPalette(30),
      [examplePortSpec({ tissue: { elasticity: 0.8, restingTone: 0.5, damping: 0.3, recoverySec: 0.6, friction: 0.5 } })],
      (_ctx, rig, handles) => {
        const port = handles[0]!;
        expect(port.status).toBe('ready');
        const geo = torsoOf(rig);
        run(rig, 0.5);
        const pos = geo.getAttribute('position').array as Float32Array;
        const restPos = Float32Array.from(pos);
        const range = port.vertexRange();
        const sock = port.socketLocal();
        const [a, b] = twoHandStretch(port.id, { depthMm: 12, pullMm: 14 });
        expect(rig.setPortFingers!(a.source, a)).toBe(true);
        expect(rig.setPortFingers!(b.source, b)).toBe(true);
        run(rig, 0.6, 60, 1);
        expect(port.getMetrics().stretch01).toBeGreaterThan(0.05);
        // Skin outside the port's own vertices moved toward the opening.
        let inward = 0;
        for (let i = 0; i < pos.length / 3; i++) {
          if (i >= range.start && i < range.start + range.count) continue;
          const dx = pos[i * 3]! - restPos[i * 3]!;
          const dy = pos[i * 3 + 1]! - restPos[i * 3 + 1]!;
          const dz = pos[i * 3 + 2]! - restPos[i * 3 + 2]!;
          if (Math.hypot(dx, dy, dz) < 1e-5) continue;
          const toC = sock.position.clone().sub(new THREE.Vector3(restPos[i * 3]!, restPos[i * 3 + 1]!, restPos[i * 3 + 2]!));
          if (toC.dot(new THREE.Vector3(dx, dy, dz)) > 0) inward++;
        }
        expect(inward).toBeGreaterThan(10);
        // The canal stretches (positive stretch on port vertices).
        const S = geo.getAttribute('skinStretch').array as Float32Array;
        let maxS = 0;
        for (let i = range.start; i < range.start + range.count; i++) maxS = Math.max(maxS, S[i * 2]!);
        expect(maxS).toBeGreaterThan(0.05);
        // Hook-pull hands keep their fingers inside; a resting thumb presses beside the opening.
        rig.setPortFingers!('examiner-1', {
          source: 'examiner-1',
          portId: port.id,
          fingerCount: 2,
          thumb: true,
          spread: 'V-spread',
          depthMm: -4,
          pullMm: 18,
        });
        run(rig, 0.2, 60, 2);
        expect(rig.getSkinContacts!().some((c) => c.id.startsWith('fingers:examiner-1:'))).toBe(true);
        // Hands off: everything relaxes back over the tissue's recovery.
        rig.setPortFingers!('examiner-1', null);
        rig.setPortFingers!('examiner-2', null);
        run(rig, 2.5, 60, 3);
        let worst = 0;
        for (let i = 0; i < pos.length / 3; i++) {
          if (i >= range.start && i < range.start + range.count) continue;
          for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(pos[i * 3 + k]! - restPos[i * 3 + k]!));
        }
        expect(worst).toBe(0);
      },
    );
    resetAnatomyDetailForTests();
  });

  it('keeps soft tissue + skin contacts + port update under 1.5 ms per frame', () => {
    resetAnatomyDetailForTests();
    setAnatomyDetailSetting('ultra');
    withPortRig(adultPalette(30), [examplePortSpec()], (_ctx, rig, handles) => {
      const port = handles[0]!;
      const [a, b] = twoHandStretch(port.id, { depthMm: 12, pullMm: 12 });
      rig.setPortFingers!(a.source, a);
      rig.setPortFingers!(b.source, b);
      rig.setAnimationState?.({ bodyLoop: 'dance' });
      for (const site of ['chestL', 'chestR', 'belly', 'gluteL']) rig.addSkinContact!(pressAt(rig, site));
      const bl = rig.resolveSkinSite!('belly', { u: 40 })!;
      rig.addSkinContact!({ id: 'grab', mode: 'grab', worldPoint: bl.worldPoint, normal: bl.worldNormal, radiusMm: 45, depthMm: 6 });
      run(rig, 0.5); // warm up (JIT)
      const samples: number[] = [];
      for (let f = 0; f < 180; f++) {
        rig.update(1 / 60, 1 + f / 60);
        const s = rig.getAnatomyFrameStats!();
        samples.push(s.softTissueMs + s.skinContactsMs + s.portsMs);
      }
      samples.sort((x, y) => x - y);
      const median = samples[Math.floor(samples.length / 2)]!;
      // Trim the slowest 10 %: GC pauses and other test workers preempting this one aren't the frame's cost.
      const kept = samples.slice(0, Math.ceil(samples.length * 0.9));
      const mean = kept.reduce((t, x) => t + x, 0) / kept.length;
      const budgetMs = process.env.CI ? 3.5 : 1.5;
      expect(median, `median ${median.toFixed(3)} ms`).toBeLessThan(budgetMs);
      expect(mean, `trimmed mean ${mean.toFixed(3)} ms`).toBeLessThan(budgetMs);
    });
    resetAnatomyDetailForTests();
  });
});

describe('stretch-aware skin shader', () => {
  it('injects skin stretch (blanching, roughness, wrinkles, flush focus) into skin and canal materials in every art style', async () => {
    const { ART_STYLE_IDS } = await import('@lifesim/images');
    const { resolveArtStyle, buildCharacterRamps } = await import('@lifesim/bundled');
    const { createMatchingSkinMaterial, createUniversalSkinMaterial, resolveStyleProfile } = await import('../src/lib/rig3d');
    const compile = (mat: THREE.Material, lib: 'standard' | 'physical') => {
      const shader = {
        uniforms: {} as Record<string, unknown>,
        vertexShader: THREE.ShaderLib[lib].vertexShader,
        fragmentShader: THREE.ShaderLib[lib].fragmentShader,
      };
      mat.onBeforeCompile(shader as never, undefined as never);
      return shader;
    };
    const pal = rigPaletteFromVisualSpec({}, { actorId: 'shader-test', age: 30 });
    const tex = new THREE.DataTexture(new Uint8Array([200, 160, 150, 255]), 1, 1);
    let checked = 0;
    for (const id of ART_STYLE_IDS.filter((x) => x !== 'custom')) {
      const r = resolveArtStyle(id).render;
      const profile = resolveStyleProfile(r);
      const ramps = buildCharacterRamps({ ...pal, eyeColor: '#4f6d9a' }, 'neutral', r, 0.1);
      const mats: Array<[THREE.Material, 'standard' | 'physical']> = [
        [createUniversalSkinMaterial(tex, tex, ramps, r, profile, tex), 'standard'],
        [createMatchingSkinMaterial({ ramps, render: r, profile, roughness: 0.38, clearcoat: 0.25 }), 'physical'],
      ];
      for (const [mat, lib] of mats) {
        const sh = compile(mat, lib);
        expect(sh.vertexShader).toContain('attribute vec2 skinStretch;');
        expect(sh.vertexShader).toContain('vSkinStretch = skinStretch;');
        expect(sh.vertexShader).toContain('vSkinRest = position;');
        expect(sh.fragmentShader).toContain('varying vec2 vSkinStretch;');
        // Each injection landed after its anchor (taut: blanch + low roughness; bunched: wrinkle normals; flush focus).
        expect(sh.fragmentShader).toMatch(/#include <map_fragment>[\s\S]*tautMask \* 0\.10/);
        expect(sh.fragmentShader).toMatch(/#include <roughnessmap_fragment>\s*roughnessFactor \*= 1\.0 - 0\.09 \* skinTaut;/);
        expect(sh.fragmentShader).toMatch(/#include <normal_fragment_maps>[\s\S]*dFdx\(wh\)[\s\S]*normal = normalize/);
        expect(sh.fragmentShader).toContain('flushFocus');
        expect(sh.fragmentShader).toContain('regionTintW');
        expect(mat.customProgramCacheKey()).toMatch(/universal-skin-v\d+/);
        expect(sh.vertexShader).toContain('vNailBed = nailBed');
        expect(sh.fragmentShader).toContain('uFingerFinish');
        mat.dispose();
        checked++;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(8);
    tex.dispose();
  });

  it('gives the port canal material the same stretch shading, fed by the shared skinStretch attribute', () => {
    resetAnatomyDetailForTests();
    withPortRig(adultPalette(30), [examplePortSpec()], (_ctx, rig) => {
      run(rig, 0.1);
      const torso = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
      const mats = torso.material as THREE.Material[];
      expect(Array.isArray(mats)).toBe(true);
      const canal = mats[1]!;
      expect(canal.name).toBe('port_canal_mucosa');
      const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
      canal.onBeforeCompile(shader as never, undefined as never);
      expect(shader.vertexShader).toContain('attribute vec2 skinStretch;');
      expect(shader.fragmentShader).toContain('roughnessFactor *= 1.0 - 0.09 * skinTaut;');
      const attr = torso.geometry.getAttribute('skinStretch');
      expect(attr.itemSize).toBe(2);
      expect(attr.count).toBe(torso.geometry.getAttribute('position').count);
    });
  });
});

describe('port scenes with skin contacts', () => {
  it('applies validated skin contacts at named sites and refuses adult-only and restricted ones under 18', async () => {
    const { applyPortScene, normalizePortScene } = await import('../src/lib/rig3d');
    const scene = {
      version: 1,
      id: 'exam',
      ports: [],
      skinContacts: [
        { id: 'palpate', mode: 'press', site: 'belly', offsetMm: { u: 20 }, radiusMm: 30, depthMm: 8 },
        { id: 'grip', mode: 'grab', site: 'gluteL', radiusMm: 45 },
        { id: 'drag', mode: 'pull', site: 'belly', radiusMm: 15 }, // no pull: dropped
        { id: 'adult', mode: 'press', site: 'belly', radiusMm: 10, adultOnly: true },
        { id: 'bad', mode: 'poke', site: 'belly', radiusMm: 10 },
      ],
    };
    const norm = normalizePortScene(scene)!;
    expect(norm).not.toBeNull();
    expect(norm.skinContacts!.map((c) => c.id)).toEqual(['palpate', 'grip', 'adult']);
    const adult = buildProceduralAnimeRig(adultPalette(30), render);
    const minor = buildProceduralAnimeRig(rigPaletteFromVisualSpec({}, { actorId: 'scene-minor', age: 12 }), render);
    try {
      const ra = applyPortScene(adult, scene, { actorAge: 30 });
      expect(ra.applied).toEqual(expect.arrayContaining(['skin:palpate@belly', 'skin:grip@gluteL', 'skin:adult@belly']));
      expect(adult.getSkinContacts!().filter((c) => c.source === 'scene')).toHaveLength(3);
      const rm = applyPortScene(minor, scene, { actorAge: 12 });
      expect(rm.applied).toEqual(['skin:palpate@belly']);
      expect(rm.refused).toEqual(
        expect.arrayContaining([
          { what: 'skin:grip', reason: 'refused by rig' },
          { what: 'skin:adult', reason: 'adult-only' },
        ]),
      );
      // A new scene replaces the old scene's contacts.
      applyPortScene(
        adult,
        { version: 1, ports: [], skinContacts: [{ id: 'only', mode: 'press', site: 'sternum', radiusMm: 20 }] },
        { actorAge: 30 },
      );
      const live = adult.getSkinContacts!().filter((c) => c.source === 'scene' && !c.released);
      expect(live.map((c) => c.id)).toEqual(['scene:only']);
    } finally {
      adult.dispose();
      minor.dispose();
    }
  });
});

describe("skin contact mode 'shape' (T-2548)", () => {
  // Flat skin at z = 0 facing +z, model space (metres); the solid sits on it, 5 mm into it.
  const contact = (shape: Rig3DColliderShape, centerZmm: number) => {
    const rc = resolveSkinContactFrame({ mode: 'shape', radiusMm: 150 }, new THREE.Vector3(), new THREE.Vector3(0, 0, 1));
    // A capsule or cylinder along local +Y turned to lie along x.
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(0, 0, centerZmm / 1000),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2),
      new THREE.Vector3(1, 1, 1),
    );
    rc.placed = placeCollider(shape, m);
    rc.depthM = 0.005;
    return rc;
  };
  const up = new THREE.Vector3(0, 0, 1);
  const dz = (rc: ReturnType<typeof contact>, xMm: number, yMm: number, n = up) => {
    const out = new THREE.Vector3();
    skinContactDisplacement(rc, xMm / 1000, yMm / 1000, 0, n, out);
    return out.z * 1000;
  };

  it('a capsule leaves a groove along its whole length, where a round press would fade out', () => {
    const rc = contact({ kind: 'capsule', radiusMm: 10, halfLengthMm: 60 }, 5);
    expect(dz(rc, 0, 0)).toBeCloseTo(-5, 0);
    expect(dz(rc, 45, 0)).toBeCloseTo(-5, 0);
    // Across the groove the skin follows the round section: shallower towards its edge.
    expect(dz(rc, 0, 6)).toBeGreaterThan(dz(rc, 0, 0));
    expect(dz(rc, 0, 6)).toBeLessThan(-1);
    // Beside it, displaced tissue rises a little, and far off nothing moves.
    expect(dz(rc, 0, 14)).toBeGreaterThan(0.1);
    expect(Math.abs(dz(rc, 0, 60))).toBeLessThan(0.05);
  });

  it('a box leaves a flat bed', () => {
    const rc = contact({ kind: 'box', radiusMm: 3, halfExtentsMm: [20, 30, 15] }, 15 - 5);
    const centre = dz(rc, 0, 0);
    expect(centre).toBeCloseTo(-5, 0);
    expect(Math.abs(dz(rc, 0, 12) - centre)).toBeLessThan(0.2);
    expect(Math.abs(dz(rc, 18, -8) - centre)).toBeLessThan(0.2);
  });

  it('leaves skin facing away from the solid alone', () => {
    const rc = contact({ kind: 'capsule', radiusMm: 10, halfLengthMm: 60 }, 5);
    expect(dz(rc, 0, 0, new THREE.Vector3(0, 0, -1))).toBe(0);
  });

  it('refuses a shape contact without a valid shape', () => {
    const base = { id: 's', mode: 'shape', worldPoint: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 1 }, radiusMm: 40 };
    expect(normalizeSkinContact(base)).toBeNull();
    expect(normalizeSkinContact({ ...base, shape: { kind: 'capsule', radiusMm: 10 }, shapeCenter: { x: 0, y: 0, z: 0.01 } })?.shape?.kind).toBe(
      'capsule',
    );
  });
});

it('uses corner angles on the first skin strip beyond a balanced opening, including its UV twins', () => {
  const geometry = new THREE.BufferGeometry();
  // Two 90-degree corners at the same point. One face is ten times
  // larger. The two texture vertices must share a 45-degree normal.
  const rest = new Float32Array([
    0, 0, 0, 0, 0, 0, 0.001, 0, 0, 0, 0.001, 0, 0, 0, 0.01, 0.002, 0, 0, 0.002, 0.001, 0, 0.003, 0, 0, 0.001, 0.001, 0, 0.002, 0.002, 0, 0.003, 0.001,
    0,
  ]);
  geometry.setAttribute('position', new THREE.BufferAttribute(rest.slice(), 3));
  geometry.setIndex([0, 2, 3, 1, 3, 4, 2, 8, 3]);
  geometry.computeVertexNormals();
  const normals = Float32Array.from(geometry.getAttribute('normal').array);
  const system = createSkinContactSystem({
    geometry,
    staticPositions: () => rest,
    staticNormals: () => normals,
    weldIds: () => Uint32Array.from({ length: rest.length / 3 }, (_, i) => (i === 1 ? 0 : i)),
    ports: () => [
      {
        balanceBoundaryNormals: true,
        id: 'test.edge',
        origin: new THREE.Vector3(),
        U: new THREE.Vector3(1, 0, 0),
        V: new THREE.Vector3(0, 1, 0),
        N: new THREE.Vector3(0, 0, 1),
        range: { start: 5, count: 6, rings: 1, radial: 3, skirt: 1 },
        rim: { radius: [1, 1, 1], rest: [1, 1, 1], base: [1, 1, 1], stretch: [0, 0, 0] },
        regionVerts: new Uint32Array(),
        atRest: true,
        recoverySec: 0.2,
      },
    ],
  });
  try {
    system.update(1 / 60);
    const n = geometry.getAttribute('normal');
    for (const i of [0, 1]) {
      expect(n.getX(i)).toBeCloseTo(Math.SQRT1_2, 5);
      expect(n.getZ(i)).toBeCloseTo(Math.SQRT1_2, 5);
    }
    expect(geometry.getAttribute('position').array).toEqual(rest);
  } finally {
    system.dispose();
    geometry.dispose();
  }
});
