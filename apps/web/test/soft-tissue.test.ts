// T-2520: soft-tissue spring bones. The solver on a minimal skeleton (settling, frame-rate stability, the offset
// limit, gravity in the parent frame, reduced motion), weight painting, and the core presets on a real rig.
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { rigPaletteFromVisualSpec } from '@lifesim/bundled';
import {
  buildProceduralAnimeRig,
  chestMassKg,
  createSoftTissueSystem,
  registerRig3DAttachmentHook,
  resetAnatomyDetailForTests,
  setAnatomyDetailSetting,
  setSoftTissueMotionPreference,
  stepSoftSpring,
  softTravelLimitMm,
  createSoftSpringState,
  unregisterRig3DAttachmentHook,
  type Rig3DAttachmentContext,
  type Rig3DSoftBodySpec,
  type SoftTissueSystem,
} from '../src/lib/rig3d';
import { adultPalette, render, useAdultEdition } from './port-test-utils';

useAdultEdition('test.soft-tissue.adult');

afterEach(() => {
  setSoftTissueMotionPreference({ secondaryMotion: true, reducedMotion: false });
});

function miniRig(slotCount = 4) {
  const root = new THREE.Group();
  const hips = new THREE.Bone();
  hips.name = 'hips';
  hips.position.set(0, 1, 0);
  const chest = new THREE.Bone();
  chest.name = 'chest';
  chest.position.set(0, 0.3, 0);
  hips.add(chest);
  root.add(hips);
  const slots = Array.from({ length: slotCount }, () => {
    const b = new THREE.Bone();
    hips.add(b);
    return b;
  });
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton([hips, chest, ...slots]);
  skeleton.calculateInverses();
  return { root, hips, chest, slots, skeleton, bonesByName: { hips, chest } as Record<string, THREE.Bone> };
}

const chestBody = (over: Partial<Rig3DSoftBodySpec> = {}): Rig3DSoftBodySpec => ({
  id: 'chestL',
  parentBone: 'chest',
  anchor: new THREE.Vector3(0.08, 1.27, 0.1),
  normal: new THREE.Vector3(0, 0, 1),
  radiusMm: { u: 60, v: 60, depth: 55 },
  massKg: 0.4,
  stiffness: { x: 95, y: 112, z: 140 },
  damping: { x: 3.4, y: 3.7, z: 4.2 },
  maxOffsetMm: 22,
  rotational: true,
  ...over,
});

const bellyBody = (over: Partial<Rig3DSoftBodySpec> = {}): Rig3DSoftBodySpec => ({
  id: 'belly',
  parentBone: 'hips',
  anchor: new THREE.Vector3(0, 1.05, 0.06),
  normal: new THREE.Vector3(0, 0, 1),
  radiusMm: { u: 90, v: 80, depth: 70 },
  massKg: 0.8,
  stiffness: 240,
  damping: 7,
  maxOffsetMm: 14,
  ...over,
});

function system(r: ReturnType<typeof miniRig>, extra: Partial<Parameters<typeof createSoftTissueSystem>[0]> = {}): SoftTissueSystem {
  return createSoftTissueSystem({
    bonesByName: r.bonesByName,
    skeleton: r.skeleton,
    slots: r.slots,
    root: r.root,
    allowAdult: true,
    followGlobalPreference: false,
    ...extra,
  });
}

const offsetMm = (s: SoftTissueSystem, id: string) => {
  const st = s.list().find((b) => b.id === id)!;
  return Math.hypot(...st.offsetMm);
};

/** Drive the hips with a vertical bob (walk-like) for `seconds` at `fps`, recording the peak offset. */
function bob(r: ReturnType<typeof miniRig>, s: SoftTissueSystem, id: string, fps: number, seconds: number, ampM = 0.04, hz = 1.6) {
  let peak = 0;
  const dt = 1 / fps;
  const frames = Math.round(seconds * fps);
  for (let f = 1; f <= frames; f++) {
    const t = f * dt;
    r.hips.position.y = 1 + ampM * Math.sin(2 * Math.PI * hz * t);
    r.root.updateMatrixWorld(true);
    s.update(dt);
    peak = Math.max(peak, offsetMm(s, id));
  }
  return peak;
}

function rest(r: ReturnType<typeof miniRig>, s: SoftTissueSystem, fps: number, seconds: number) {
  for (let f = 0; f < Math.round(seconds * fps); f++) {
    r.root.updateMatrixWorld(true);
    s.update(1 / fps);
  }
}

describe('soft-tissue solver', () => {
  it('settles within 1.5 s after motion stops, with no drift afterwards', () => {
    for (const spec of [chestBody(), bellyBody()]) {
      const r = miniRig();
      const s = system(r);
      expect(s.register(spec)).not.toBeNull();
      // Bob, then stop dead mid-stroke: an abrupt stop is the worst case for follow-through.
      const peak = bob(r, s, spec.id, 60, 0.9);
      expect(peak).toBeGreaterThan(1);
      r.hips.position.y = 1;
      rest(r, s, 60, 1.5);
      expect(offsetMm(s, spec.id)).toBeLessThan(0.5);
      rest(r, s, 60, 10);
      expect(offsetMm(s, spec.id)).toBeLessThan(0.02);
      s.dispose();
    }
  });

  it('is stable and consistent at 20, 60 and 144 fps', () => {
    const peaks: number[] = [];
    for (const fps of [20, 60, 144]) {
      const r = miniRig();
      const s = system(r);
      s.register(chestBody());
      const peak = bob(r, s, 'chestL', fps, 3);
      const st = s.list()[0]!;
      expect(st.offsetMm.every(Number.isFinite)).toBe(true);
      expect(peak).toBeLessThanOrEqual(22);
      peaks.push(peak);
      r.hips.position.y = 1;
      rest(r, s, fps, 1.5);
      expect(offsetMm(s, 'chestL')).toBeLessThan(0.5);
      s.dispose();
    }
    const ref = peaks[2]!;
    for (const p of peaks) expect(Math.abs(p - ref) / ref).toBeLessThan(0.35);
  });

  it('never lets the offset exceed maxOffsetMm, even under teleports and violent shaking', () => {
    const r = miniRig();
    const s = system(r);
    s.register(chestBody({ maxOffsetMm: 12 }));
    s.register(bellyBody({ maxOffsetMm: 6 }));
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    let worst = 0;
    for (const fps of [20, 60, 144]) {
      for (let f = 0; f < fps * 2; f++) {
        r.hips.position.set(rnd() * 0.2, 1 + rnd() * 0.2, rnd() * 0.2);
        r.hips.rotation.set(rnd(), rnd(), rnd());
        r.root.updateMatrixWorld(true);
        s.update(1 / fps);
        for (const b of s.list()) {
          const lim = b.id === 'chestL' ? 12 : 6;
          const o = Math.hypot(...b.offsetMm);
          worst = Math.max(worst, o / lim);
          expect(o).toBeLessThanOrEqual(lim);
        }
      }
    }
    expect(worst).toBeGreaterThan(0.5);
    // The stepper alone clamps too.
    const st = createSoftSpringState();
    const p = { massKg: 0.5, k: new THREE.Vector3(10, 10, 10), c: new THREE.Vector3(1, 1, 1), maxOffsetM: 0.01 };
    for (let i = 0; i < 200; i++) stepSoftSpring(st, p, new THREE.Vector3(0, -500, 0), new THREE.Vector3(), 1 / 120);
    expect(st.x.length()).toBeLessThan(0.01);
  });

  it('sags with gravity in the parent frame: none standing, toward the back lying, toward the floor on all fours, toward the head upside down', () => {
    const settle = (rot: THREE.Euler) => {
      const r = miniRig();
      const s = system(r);
      s.register(bellyBody({ maxOffsetMm: 40 }));
      r.hips.rotation.copy(rot);
      r.root.updateMatrixWorld(true);
      rest(r, s, 60, 3);
      const st = s.list()[0]!;
      s.dispose();
      return new THREE.Vector3(...st.offsetMm);
    };
    const standing = settle(new THREE.Euler(0, 0, 0));
    expect(standing.length()).toBeLessThan(0.1);
    const supine = settle(new THREE.Euler(-Math.PI / 2, 0, 0)); // front faces up
    const prone = settle(new THREE.Euler(Math.PI / 2, 0, 0)); // front faces the floor (all fours)
    const inverted = settle(new THREE.Euler(0, 0, Math.PI));
    expect(supine.z).toBeLessThan(-5);
    expect(prone.z).toBeGreaterThan(5);
    expect(Math.sign(supine.z)).toBe(-Math.sign(prone.z));
    // Lying releases the standing sag, so the tissue also moves toward the head; upside down doubles that.
    expect(supine.y).toBeGreaterThan(2);
    expect(inverted.y).toBeGreaterThan(supine.y);
  });

  it('paints a batch of registrations once, with the same weights as one at a time (T-2554)', () => {
    const paintedBy = (batched: boolean) => {
      const r = miniRig();
      const s = system(r);
      const geo = new THREE.PlaneGeometry(0.6, 0.6, 50, 50);
      geo.translate(0.04, 1.15, 0.12);
      const n = geo.getAttribute('position').count;
      geo.setAttribute(
        'skinIndex',
        new THREE.Uint8BufferAttribute(
          new Uint8Array(n * 4).map((_, i) => (i % 4 === 0 ? 1 : 0)),
          4,
        ),
      );
      geo.setAttribute(
        'skinWeight',
        new THREE.BufferAttribute(
          new Float32Array(n * 4).map((_, i) => (i % 4 === 0 ? 1 : 0)),
          4,
        ),
      );
      s.addPaintTarget(geo);
      const sw = geo.getAttribute('skinWeight') as THREE.BufferAttribute;
      const before = sw.version;
      const add = () => {
        s.register(chestBody());
        s.register(bellyBody({ paintBones: ['spine', 'hips', 'chest'] }));
        s.register(chestBody({ id: 'chest_2', anchor: new THREE.Vector3(-0.08, 1.27, 0.13) }));
      };
      if (batched) expect(s.batch(() => (add(), 7))).toBe(7);
      else add();
      return {
        paints: sw.version - before,
        I: Array.from(geo.getAttribute('skinIndex').array as Uint8Array),
        W: Array.from(sw.array as Float32Array),
      };
    };
    const one = paintedBy(false);
    const batch = paintedBy(true);
    expect(one.paints).toBe(3);
    expect(batch.paints).toBe(1);
    expect(batch.I).toEqual(one.I);
    expect(batch.W).toEqual(one.W);
    expect(one.W.some((w, i) => i % 4 !== 0 && w > 0)).toBe(true);
  });

  it('keeps both joint contributions when two springs compete for the fourth slot on their shared parent', () => {
    const r = miniRig();
    const left = new THREE.Bone(),
      right = new THREE.Bone();
    left.name = 'left';
    right.name = 'right';
    r.hips.add(left, right);
    r.root.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton([r.hips, left, right, r.chest, ...r.slots]);
    skeleton.calculateInverses();
    const s = system(r, { skeleton, bonesByName: { ...r.bonesByName, left, right } });
    const geo = new THREE.BufferGeometry();
    const index = new THREE.Uint8BufferAttribute([0, 1, 2, 0], 4);
    const weight = new THREE.Float32BufferAttribute([0.76, 0.12, 0.12, 0], 4);
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 0], 3));
    geo.setAttribute('skinIndex', index);
    geo.setAttribute('skinWeight', weight);
    const painted = (bone: number) => [0, 1, 2, 3].reduce((sum, k) => sum + (index.getComponent(0, k) === bone ? weight.getComponent(0, k) : 0), 0);
    try {
      s.addPaintTarget(geo);
      for (const id of ['springA', 'springB'])
        s.register(
          chestBody({
            id,
            parentBone: 'hips',
            anchor: new THREE.Vector3(0, 1, 0),
            paintBones: ['hips', 'left', 'right'],
            weight: 0.4,
          }),
        );
      expect(s.list()).toHaveLength(2);
      expect(painted(1)).toBeGreaterThan(0.01);
      expect(painted(2)).toBeCloseTo(painted(1), 6);
      expect(painted(0)).toBeGreaterThan(0.5);
      const springs = ['springA', 'springB'].map((id) => skeleton.bones.indexOf(s.get(id)!.bone));
      const all = [0, 1, 2, ...springs].map(painted);
      expect(all.reduce((a, b) => a + b)).toBeCloseTo(1, 6);
      expect(all.filter((x) => x > 0)).toHaveLength(4);
    } finally {
      s.dispose();
      geo.dispose();
    }
  });

  it('a spring painted onto four influences trades the deepest bone into its parent, continuously across the patch (T-2551)', () => {
    const r = miniRig();
    const shoulder = new THREE.Bone();
    shoulder.name = 'lShoulder';
    shoulder.position.set(0.15, 0.1, 0);
    r.chest.add(shoulder);
    const upperArm = new THREE.Bone();
    upperArm.name = 'lUpperArm';
    upperArm.position.set(0.1, 0, 0);
    shoulder.add(upperArm);
    r.root.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton([r.hips, r.chest, ...r.slots, shoulder, upperArm]);
    skeleton.calculateInverses();
    const s = createSoftTissueSystem({
      bonesByName: r.bonesByName,
      skeleton,
      slots: r.slots,
      root: r.root,
      allowAdult: true,
      followGlobalPreference: false,
    });
    const iS = skeleton.bones.indexOf(shoulder);
    const iA = skeleton.bones.indexOf(upperArm);
    // A row of skin across the spring, where the shoulder's and the upper arm's small shares cross over.
    const n = 81;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    const I = new Uint8Array(n * 4);
    const W = new Float32Array(n * 4);
    for (let k = 0; k < n; k++) {
      const t = k / (n - 1);
      pos.set([0.05 + 0.06 * t, 1.27, 0.1], k * 3);
      I.set([1, 0, iS, iA], k * 4);
      W.set([0.68, 0.2, 0.03 + 0.06 * t, 0.09 - 0.06 * t], k * 4);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(I, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4));
    s.addPaintTarget(geo);
    s.register(chestBody({ paintBones: ['chest', 'hips'] }));
    const si = geo.getAttribute('skinIndex') as THREE.BufferAttribute;
    const sw = geo.getAttribute('skinWeight') as THREE.BufferAttribute;
    const weightOf = (v: number, bone: number) =>
      [0, 1, 2, 3].reduce((acc, q) => acc + (si.getComponent(v, q) === bone ? sw.getComponent(v, q) : 0), 0);
    const spring = skeleton.bones.indexOf(s.get('chestL')!.bone);
    let folded = 0;
    for (let k = 0; k < n; k++) {
      // Where the spring outweighs the upper arm, the arm's share has gone to its parent (the shoulder).
      if (weightOf(k, spring) > 0.1) expect(weightOf(k, iA)).toBe(0);
      if (weightOf(k, iA) === 0) folded++;
      // No bone's weight jumps between neighbours: never the shoulder dropped on one vertex and the arm on the next.
      if (k) for (const bone of [0, 1, iS, iA, spring]) expect(Math.abs(weightOf(k, bone) - weightOf(k - 1, bone))).toBeLessThan(0.02);
    }
    expect(folded).toBeGreaterThan(n / 2);
  });

  it('paints weights that sum to 1 and reach the spring bone only inside the ellipsoid', () => {
    const r = miniRig();
    const s = system(r);
    const geo = new THREE.PlaneGeometry(0.4, 0.4, 40, 40);
    geo.translate(0.08, 1.27, 0.13);
    const n = geo.getAttribute('position').count;
    geo.setAttribute(
      'skinIndex',
      new THREE.Uint8BufferAttribute(
        new Uint8Array(n * 4).map((_, i) => (i % 4 === 0 ? 1 : 0)),
        4,
      ),
    );
    geo.setAttribute(
      'skinWeight',
      new THREE.BufferAttribute(
        new Float32Array(n * 4).map((_, i) => (i % 4 === 0 ? 1 : 0)),
        4,
      ),
    );
    s.addPaintTarget(geo);
    const h = s.register(chestBody())!;
    const slot = s.list()[0]!.boneIndex;
    const I = geo.getAttribute('skinIndex').array as Uint8Array;
    const W = geo.getAttribute('skinWeight').array as Float32Array;
    const P = geo.getAttribute('position').array as Float32Array;
    let onSlot = 0;
    for (let i = 0; i < n; i++) {
      let sum = 0;
      let w = 0;
      for (let k = 0; k < 4; k++) {
        sum += W[i * 4 + k]!;
        if (I[i * 4 + k] === slot) w += W[i * 4 + k]!;
      }
      expect(sum).toBeCloseTo(1, 5);
      const d = Math.hypot(P[i * 3]! - 0.08, P[i * 3 + 1]! - 1.27);
      if (d > 0.065) expect(w).toBe(0);
      if (w > 0) onSlot++;
    }
    expect(onSlot).toBeGreaterThan(20);
    // The same spec again (attachments resend it every frame, paint bones included) repaints nothing (T-2554).
    const spec = chestBody();
    const version = (geo.getAttribute('skinWeight') as THREE.BufferAttribute).version;
    h.update({ ...spec, paintBones: spec.paintBones ? [...spec.paintBones] : undefined });
    h.update({ ...spec, paintBones: spec.paintBones ? [...spec.paintBones] : undefined });
    expect((geo.getAttribute('skinWeight') as THREE.BufferAttribute).version).toBe(version);
    h.update({ ...spec, paintBones: ['chest', 'hips'] });
    const repainted = (geo.getAttribute('skinWeight') as THREE.BufferAttribute).version;
    expect(repainted).toBeGreaterThan(version);
    h.update({ ...spec, paintBones: ['chest', 'hips'] });
    expect((geo.getAttribute('skinWeight') as THREE.BufferAttribute).version).toBe(repainted);
    // A live reshape repaints; disposing gives the original weights back.
    h.update({ radiusMm: { u: 30, v: 30, depth: 55 } });
    let after = 0;
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) if (I[i * 4 + k] === slot && W[i * 4 + k]! > 0) after++;
    expect(after).toBeLessThan(onSlot);
    s.dispose();
    for (let i = 0; i < n; i++) expect(W[i * 4]).toBe(1);
  });

  it('chains a body under another (parentBody): rides its swing, takes weight from its share, and goes with it', () => {
    const r = miniRig();
    const s = system(r);
    const geo = new THREE.PlaneGeometry(0.4, 0.4, 60, 60);
    geo.translate(0.08, 1.27, 0.13);
    const n = geo.getAttribute('position').count;
    geo.setAttribute(
      'skinIndex',
      new THREE.Uint8BufferAttribute(
        new Uint8Array(n * 4).map((_, i) => (i % 4 === 0 ? 1 : 0)),
        4,
      ),
    );
    geo.setAttribute(
      'skinWeight',
      new THREE.BufferAttribute(
        new Float32Array(n * 4).map((_, i) => (i % 4 === 0 ? 1 : 0)),
        4,
      ),
    );
    s.addPaintTarget(geo);
    const tip = (over: Partial<Rig3DSoftBodySpec> = {}): Rig3DSoftBodySpec => ({
      id: 'tipL',
      parentBone: '',
      parentBody: 'chestL',
      anchor: new THREE.Vector3(0.08, 1.27, 0.13),
      normal: new THREE.Vector3(0, 0, 1),
      radiusMm: { u: 16, v: 16, depth: 14 },
      massKg: 0.02,
      stiffness: 30,
      damping: 0.35,
      maxOffsetMm: 4,
      ...over,
    });
    // The parent must exist first.
    expect(s.register(tip())).toBeNull();
    s.register(chestBody());
    const h = s.register(tip())!;
    expect(h).not.toBeNull();
    const st = s.list().find((b) => b.id === 'tipL')!;
    expect(st.parentBody).toBe('chestL');
    expect(st.parentBone).toBe('chest');
    const parentSlot = s.list().find((b) => b.id === 'chestL')!.boneIndex;
    expect(h.bone.parent).toBe(r.skeleton.bones[parentSlot]);

    // At rest the chained bone is at its bind pose: skin is unchanged.
    rest(r, s, 60, 0.5);
    const skinM = new THREE.Matrix4().multiplyMatrices(h.bone.matrixWorld, r.skeleton.boneInverses[st.boneIndex]!);
    expect(skinM.equals(new THREE.Matrix4()) || skinM.elements.every((v, i) => Math.abs(v - new THREE.Matrix4().elements[i]!) < 1e-6)).toBe(true);

    // Weight: sums to 1, the chained bone only inside its own small ellipsoid, the parent keeps the rest of its share.
    const I = geo.getAttribute('skinIndex').array as Uint8Array;
    const W = geo.getAttribute('skinWeight').array as Float32Array;
    const P = geo.getAttribute('position').array as Float32Array;
    let onTip = 0;
    let parentAround = 0;
    for (let i = 0; i < n; i++) {
      let sum = 0;
      let wt = 0;
      let wp = 0;
      for (let k = 0; k < 4; k++) {
        sum += W[i * 4 + k]!;
        if (I[i * 4 + k] === st.boneIndex) wt += W[i * 4 + k]!;
        if (I[i * 4 + k] === parentSlot) wp += W[i * 4 + k]!;
      }
      expect(sum).toBeCloseTo(1, 5);
      const d = Math.hypot(P[i * 3]! - 0.08, P[i * 3 + 1]! - 1.27);
      if (d > 0.017) expect(wt).toBe(0);
      if (wt > 0) onTip++;
      if (d > 0.02 && d < 0.04 && wp > 0) parentAround++;
    }
    expect(onTip).toBeGreaterThan(4);
    expect(parentAround).toBeGreaterThan(4);

    // It is driven by the parent's swing and settles on its own.
    const peak = bob(r, s, 'tipL', 60, 0.9);
    expect(peak).toBeGreaterThan(0.2);
    expect(peak).toBeLessThanOrEqual(4 + 1e-6);
    r.hips.position.y = 1;
    rest(r, s, 60, 6);
    expect(offsetMm(s, 'tipL')).toBeLessThan(0.05);

    // Replacing or removing the parent removes the chained body with it.
    s.register(chestBody({ massKg: 0.5 }));
    expect(s.list().map((b) => b.id)).toEqual(['chestL']);
    s.register(tip());
    expect(s.unregister('chestL')).toBe(true);
    expect(s.list()).toEqual([]);
    expect(s.get('tipL')).toBeUndefined();
    s.dispose();
    for (let i = 0; i < n; i++) expect(W[i * 4]).toBe(1);
  });

  it('turns jiggle off for reduced motion, the secondary-motion toggle and 0 % jiggle; 150 % moves more', () => {
    const r = miniRig();
    const s = system(r, { followGlobalPreference: true });
    // A wide limit so the soft clamp doesn't flatten the comparison.
    s.register(chestBody({ maxOffsetMm: 80 }));
    const base = bob(r, s, 'chestL', 60, 1.5);
    expect(base).toBeGreaterThan(1);
    setSoftTissueMotionPreference({ reducedMotion: true });
    expect(s.active).toBe(false);
    const reduced = bob(r, s, 'chestL', 60, 1.5);
    expect(reduced).toBe(0);
    expect(s.list()[0]!.enabled).toBe(false);
    const slot = r.skeleton.bones[s.list()[0]!.boneIndex]!;
    expect(slot.quaternion.angleTo(new THREE.Quaternion())).toBeLessThan(1e-9);
    setSoftTissueMotionPreference({ reducedMotion: false, secondaryMotion: false });
    expect(bob(r, s, 'chestL', 60, 1)).toBe(0);
    setSoftTissueMotionPreference({ secondaryMotion: true });
    s.setSettings({ secondaryMotion: false });
    expect(bob(r, s, 'chestL', 60, 1)).toBe(0);
    s.setSettings({ secondaryMotion: true, jigglePct: { chest: 0 } });
    expect(bob(r, s, 'chestL', 60, 1)).toBe(0);
    s.setSettings({ jigglePct: { chest: 150 } });
    rest(r, s, 60, 2);
    expect(bob(r, s, 'chestL', 60, 1.5)).toBeGreaterThan(base * 1.2);
    // Firmness stiffens the spring: less motion.
    s.setSettings({ jigglePct: { chest: 100 }, firmness: { chest: 3 } });
    r.hips.position.y = 1;
    rest(r, s, 60, 3);
    expect(bob(r, s, 'chestL', 60, 1.5)).toBeLessThan(base);
    s.dispose();
  });

  it('follows the Anatomy Detail body set and refuses adult-only bodies when adult content is off', () => {
    const r = miniRig();
    const s = system(r, { allowAdult: false });
    s.register(chestBody());
    s.register(bellyBody());
    expect(s.register(bellyBody({ id: 'addon.body', adultOnly: true }))).toBeNull();
    s.setDetail({ softTissueHz: 30, softTissueBodies: 'breasts-glutes', softTissueColliders: false });
    bob(r, s, 'chestL', 60, 0.5);
    const byId = Object.fromEntries(s.list().map((b) => [b.id, b]));
    expect(byId.chestL!.enabled).toBe(true);
    expect(byId.belly!.enabled).toBe(false);
    s.setDetail({ softTissueHz: 120, softTissueBodies: 'all', softTissueColliders: true });
    bob(r, s, 'chestL', 60, 0.5);
    expect(s.list().find((b) => b.id === 'belly')!.enabled).toBe(true);
    s.dispose();
  });
});

describe('soft tissue on the rig', () => {
  it('registers the neutral presets, paints the torso with weights summing to 1, and scales chest mass with chest size', () => {
    resetAnatomyDetailForTests();
    expect(chestMassKg(0)).toBeLessThan(0.05);
    const flat = buildProceduralAnimeRig({ ...adultPalette(30), chestStyle: 'flat' }, render);
    const developed = buildProceduralAnimeRig({ ...adultPalette(30), chestStyle: 'developed', chestScale: 1.3 }, render);
    try {
      const ids = (developed.getSoftBodies?.() ?? []).map((b) => b.id).sort();
      expect(ids).toEqual(['belly', 'chestL', 'chestR', 'gluteL', 'gluteR', 'innerThighL', 'innerThighR']);
      const massOf = (rig: typeof flat) => rig.getSoftBodies!().find((b) => b.id === 'chestL')!.massKg;
      expect(massOf(flat)).toBeLessThan(0.05);
      expect(massOf(developed)).toBeGreaterThan(massOf(flat) * 5);
      const torso = developed.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
      const W = torso.geometry.getAttribute('skinWeight').array as Float32Array;
      const I = torso.geometry.getAttribute('skinIndex').array as Uint8Array;
      const slots = new Set(developed.getSoftBodies!().map((b) => b.boneIndex));
      let painted = 0;
      for (let i = 0; i < W.length / 4; i++) {
        const sum = W[i * 4]! + W[i * 4 + 1]! + W[i * 4 + 2]! + W[i * 4 + 3]!;
        expect(Math.abs(sum - 1)).toBeLessThan(1e-4);
        for (let k = 0; k < 4; k++) if (slots.has(I[i * 4 + k]!) && W[i * 4 + k]! > 0.05) painted++;
      }
      expect(painted).toBeGreaterThan(100);
      // The flat chest barely moves when the body bounces; the developed one follows through.
      const peak = (rig: typeof flat) => {
        rig.setAnimationState?.({ bodyLoop: 'dance' });
        let p = 0;
        for (let f = 0; f < 120; f++) {
          rig.update(1 / 60, f / 60);
          p = Math.max(p, Math.hypot(...rig.getSoftBodies!().find((b) => b.id === 'chestL')!.offsetMm));
        }
        return p;
      };
      expect(peak(developed)).toBeGreaterThan(peak(flat));
    } finally {
      flat.dispose();
      developed.dispose();
    }
  });

  it('lets add-ons register and replace soft bodies, refusing adult-only ones under 18', () => {
    const run = (age: number) => {
      const id = `test.soft.${age}`;
      let ctx: Rig3DAttachmentContext | null = null;
      registerRig3DAttachmentHook({ id, mount: (c) => void (ctx = c) });
      const rig = buildProceduralAnimeRig(age >= 18 ? adultPalette(age) : rigPaletteFromVisualSpec({}, { actorId: `minor-${age}`, age }), render);
      try {
        const c = ctx as Rig3DAttachmentContext | null;
        expect(c?.registerSoftBody).toBeTypeOf('function');
        const spec: Rig3DSoftBodySpec = {
          id: 'addon.tissue',
          parentBone: 'hips',
          anchor: c!.anchors.pelvisAnterior.clone(),
          radiusMm: { u: 30, v: 30, depth: 30 },
          massKg: 0.1,
          stiffness: 200,
          damping: 4,
          maxOffsetMm: 6,
          adultOnly: true,
        };
        const adultHandle = c!.registerSoftBody!(spec);
        const replaced = c!.registerSoftBody!({
          ...spec,
          id: 'chestL',
          adultOnly: false,
          parentBone: 'chest',
          anchor: c!.anchors.chestL.clone(),
          massKg: 0.5,
        });
        return { adultHandle, replaced, bodies: rig.getSoftBodies!() };
      } finally {
        rig.dispose();
        unregisterRig3DAttachmentHook(id);
      }
    };
    const adult = run(30);
    expect(adult.adultHandle).not.toBeNull();
    expect(adult.bodies.some((b) => b.id === 'addon.tissue' && b.adultOnly)).toBe(true);
    expect(adult.replaced).not.toBeNull();
    expect(adult.bodies.filter((b) => b.id === 'chestL')).toHaveLength(1);
    expect(adult.bodies.find((b) => b.id === 'chestL')!.massKg).toBeCloseTo(0.5, 5);
    const minor = run(16);
    expect(minor.adultHandle).toBeNull();
    expect(minor.bodies.some((b) => b.id === 'addon.tissue')).toBe(false);
    // Under 18 the core chest keeps the flat-chest mass.
    const teen = buildProceduralAnimeRig({ ...rigPaletteFromVisualSpec({}, { actorId: 'teen', age: 16 }), chestStyle: 'developed' }, render);
    try {
      expect(teen.getSoftBodies!().find((b) => b.id === 'chestL')!.massKg).toBeLessThan(0.05);
    } finally {
      teen.dispose();
    }
  });

  it('changes rate and body set live with Anatomy Detail', () => {
    resetAnatomyDetailForTests();
    const rig = buildProceduralAnimeRig(adultPalette(30), render);
    try {
      setAnatomyDetailSetting('low');
      for (let f = 0; f < 10; f++) rig.update(1 / 60, f / 60);
      const byId = Object.fromEntries(rig.getSoftBodies!().map((b) => [b.id, b]));
      expect(byId.belly!.enabled).toBe(false);
      expect(byId.gluteL!.enabled).toBe(true);
      setAnatomyDetailSetting('high');
      for (let f = 0; f < 10; f++) rig.update(1 / 60, f / 60);
      expect(rig.getSoftBodies!().find((b) => b.id === 'belly')!.enabled).toBe(true);
    } finally {
      rig.dispose();
      resetAnatomyDetailForTests();
    }
  });
});

describe('soft-tissue contact with shaped colliders and other bodies (T-2548)', () => {
  const placed = (x: number, y: number, z: number, rotZ = 0) =>
    new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rotZ),
      new THREE.Vector3(1, 1, 1),
    );
  const offsets = (s: SoftTissueSystem, id: string) => s.list().find((b) => b.id === id)!.offsetMm;

  it('a world capsule in front of the tissue pushes the spring back by about half its overlap (the skin takes the rest)', () => {
    const r = miniRig();
    const s = system(r);
    s.register(chestBody({ rotational: false }));
    // Tissue sphere 36 mm round the anchor; a 15 mm capsule across it (along x), overlapping by 10 mm.
    s.setWorldColliders([
      {
        id: 'bar',
        shape: { kind: 'capsule', radiusMm: 15, halfLengthMm: 60 },
        matrixWorld: placed(0.08, 1.27, 0.1 + 0.036 + 0.015 - 0.01, Math.PI / 2),
      },
    ]);
    rest(r, s, 60, 1);
    expect(offsets(s, 'chestL')[2]).toBeLessThan(-3.5);
    expect(offsets(s, 'chestL')[2]).toBeGreaterThan(-6.5);
    // Taken away, the tissue springs back.
    s.setWorldColliders([]);
    rest(r, s, 60, 2);
    expect(Math.abs(offsets(s, 'chestL')[2])).toBeLessThan(1);
    s.dispose();
  });

  it('two bodies squeezed together press on each other instead of passing through (collidesWith)', () => {
    const run = (collide: boolean) => {
      const r = miniRig();
      const s = system(r);
      // 80 mm apart, 72 mm of tissue: an 8 mm gap at rest.
      s.register(chestBody({ id: 'chestL', anchor: new THREE.Vector3(0.04, 1.27, 0.1), rotational: false, collidesWith: collide ? ['chestR'] : [] }));
      s.register(chestBody({ id: 'chestR', anchor: new THREE.Vector3(-0.04, 1.27, 0.1), rotational: false }));
      // Planes on the outer sides, each 40 mm into its body, pushing inward (local +Y outward → world ∓X); the springs take
      // about half of that.
      s.setWorldColliders([
        { id: 'left', shape: { kind: 'plane', radiusMm: 1 }, matrixWorld: placed(0.04 + 0.036 - 0.04, 1.27, 0.1, Math.PI / 2) },
        { id: 'right', shape: { kind: 'plane', radiusMm: 1 }, matrixWorld: placed(-0.04 - 0.036 + 0.04, 1.27, 0.1, -Math.PI / 2) },
      ]);
      rest(r, s, 60, 1);
      const out = { L: offsets(s, 'chestL')[0], R: offsets(s, 'chestR')[0], pairs: s.pairContacts() };
      s.dispose();
      return out;
    };
    const free = run(false);
    const pressed = run(true);
    // Without contact each moves about 20 mm inward and they overlap; with it they stop about where they meet.
    expect(free.L).toBeLessThan(-15);
    expect(free.pairs).toHaveLength(0);
    expect(pressed.L - pressed.R).toBeGreaterThan(-12);
    expect(pressed.pairs.length).toBe(1);
    expect(pressed.pairs[0]!.normal.x).toBeLessThan(-0.9);
  });

  it('counts overlap already there at rest as the baseline, not a push', () => {
    const r = miniRig();
    const s = system(r);
    // 60 mm apart: 12 mm of tissue overlap at rest (cleavage), and nothing pushes them.
    s.register(chestBody({ id: 'chestL', anchor: new THREE.Vector3(0.03, 1.27, 0.1), rotational: false, collidesWith: ['chestR'] }));
    s.register(chestBody({ id: 'chestR', anchor: new THREE.Vector3(-0.03, 1.27, 0.1), rotational: false }));
    rest(r, s, 60, 1);
    expect(Math.abs(offsets(s, 'chestL')[0])).toBeLessThan(0.5);
    expect(s.pairContacts()).toHaveLength(0);
    s.dispose();
  });
});

describe('scene colliders on the rig (T-2548)', () => {
  it('a solid pressed on the chest pushes its spring and shapes the skin; cleared, both let go', () => {
    resetAnatomyDetailForTests();
    const rig = buildProceduralAnimeRig({ ...adultPalette(30), chestStyle: 'developed', chestScale: 1.3 }, render);
    // The same body never touched, frame for frame: idle breathing moves the chest too.
    const control = buildProceduralAnimeRig({ ...adultPalette(30), chestStyle: 'developed', chestScale: 1.3 }, render);
    try {
      for (let f = 0; f < 10; f++) rig.update(1 / 60, f / 60);
      for (let f = 0; f < 140; f++) control.update(1 / 60, f / 60);
      const chest = rig.getSoftBodies!().find((b) => b.id === 'chestL')!;
      // A capsule lying across the front of the left chest, 8 mm into the skin.
      const site = rig.resolveSkinSite!('chestL')!;
      const front = site.worldNormal.clone().normalize();
      const at = site.worldPoint.clone().addScaledVector(front, (15 - 8) / 1000);
      const m = new THREE.Matrix4().compose(
        at,
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2),
        new THREE.Vector3(1, 1, 1),
      );
      rig.setSceneColliders!('test', [{ id: 'bar', shape: { kind: 'capsule', radiusMm: 15, halfLengthMm: 50 }, matrixWorld: m }]);
      for (let f = 10; f < 50; f++) rig.update(1 / 60, f / 60);
      const pushed = rig.getSoftBodies!().find((b) => b.id === 'chestL')!;
      // The press is measured on the skin at rest; the spring takes part of it and the skin shapes round the rest.
      const press = rig.getSkinContacts!().find((c) => c.source === 'scene-colliders')!;
      expect(press.depthMm).toBeGreaterThan(5);
      const give = Math.hypot(...pushed.offsetMm) - Math.hypot(...chest.offsetMm);
      expect(give).toBeGreaterThan(0.2 * press.depthMm);
      expect(give).toBeLessThan(0.7 * press.depthMm);
      const contacts = rig.getSkinContacts!().filter((c) => c.source === 'scene-colliders' && !c.released);
      expect(contacts.length).toBeGreaterThan(0);
      expect(contacts[0]!.mode).toBe('shape');
      expect(rig.getSceneColliders!()).toHaveLength(1);
      rig.setSceneColliders!('test', []);
      for (let f = 50; f < 140; f++) rig.update(1 / 60, f / 60);
      expect(rig.getSceneColliders!()).toHaveLength(0);
      expect(rig.getSkinContacts!().filter((c) => c.source === 'scene-colliders')).toHaveLength(0);
      const back = rig.getSoftBodies!().find((b) => b.id === 'chestL')!;
      const untouched = control.getSoftBodies!().find((b) => b.id === 'chestL')!;
      expect(new THREE.Vector3(...back.centerWorld).distanceTo(new THREE.Vector3(...untouched.centerWorld))).toBeLessThan(0.001);
    } finally {
      rig.dispose();
      control.dispose();
    }
  });
});

describe('paint-aware travel', () => {
  it('limits the slope at the surface without changing legacy springs or broad small excursions', () => {
    const shape = chestBody({ maxOffsetMm: 40 });
    expect(softTravelLimitMm(shape)).toBe(40);
    expect(softTravelLimitMm({ ...shape, maxPaintStrain: Number.NaN })).toBe(40);
    const limited = { ...shape, maxPaintStrain: 0.4, surfaceDepthMm: 22 };
    const maxSlope = 8 / (3 * Math.sqrt(3));
    const bound = (60 * 0.4) / maxSlope;
    expect(softTravelLimitMm({ ...limited, rotational: false })).toBeCloseTo(bound);
    expect(softTravelLimitMm(limited)).toBeCloseTo(bound / 1.5);
    expect(softTravelLimitMm({ ...limited, maxOffsetMm: 3 })).toBe(3);
    expect(softTravelLimitMm({ ...limited, radiusMm: { u: 60, v: 30, depth: 55 } })).toBeCloseTo(bound / 3);
  });

  it('preserves nonzero motion, including after a change of footprint', () => {
    const r = miniRig();
    const solver = system(r);
    const spec = chestBody({ maxOffsetMm: 36, maxPaintStrain: 0.4, surfaceDepthMm: 22 });
    const handle = solver.register(spec)!;
    try {
      const shake = () => {
        let peak = 0;
        for (let n = 0; n < 50; n++) {
          r.root.position.y = Math.cos(n * 0.24) * 0.4;
          r.root.updateMatrixWorld(true);
          solver.update(1 / 60);
          peak = Math.max(peak, Math.hypot(...solver.list()[0]!.offsetMm));
        }
        return peak;
      };
      const peak = shake();
      expect(peak).toBeGreaterThan(4);
      expect(peak).toBeLessThanOrEqual(softTravelLimitMm(spec));
      handle.update({ radiusMm: { u: 30, v: 45, depth: 55 } });
      const small = shake();
      expect(small).toBeGreaterThan(2);
      expect(small).toBeLessThanOrEqual(softTravelLimitMm(handle.spec));
    } finally {
      solver.dispose();
    }
  });
});
