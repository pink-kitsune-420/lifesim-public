// T-2519: finger effectors — self hands (IK + finger bones) and examiner hands, spread presets, two-hand stretch.
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  fingerContactsFor,
  fingerLayout,
  resetAnatomyDetailForTests,
  RIG3D_FINGER_SPREAD_PRESETS,
  RIG3D_HAND_SOURCES,
  setAnatomyDetailSetting,
  twoHandStretch,
  type Rig3DFingerEffectorSpec,
} from '../src/lib/rig3d';
import { adultPalette, examplePortSpec, useAdultEdition, withPortRig } from './port-test-utils';

useAdultEdition('test.finger-effectors.adult');

beforeEach(() => {
  resetAnatomyDetailForTests({ hardwareConcurrency: 16 });
  setAnatomyDetailSetting('high');
});
afterEach(() => resetAnatomyDetailForTests());

const spec = (over: Partial<Rig3DFingerEffectorSpec> = {}): Rig3DFingerEffectorSpec => ({
  source: 'examiner-1',
  portId: 'example.port',
  fingerCount: 2,
  spread: 'V-spread',
  depthMm: 20,
  pullMm: 8,
  ...over,
});

const angDist = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

describe('finger layout', () => {
  it('places 1–4 fingers plus an optional thumb for every preset', () => {
    for (const spread of RIG3D_FINGER_SPREAD_PRESETS)
      for (const fingerCount of [1, 2, 3, 4] as const)
        for (const thumb of [false, true]) {
          const layout = fingerLayout(spec({ spread, fingerCount, thumb }));
          expect(layout).toHaveLength(fingerCount + (thumb ? 1 : 0));
          expect(layout.map((f) => f.finger).slice(0, fingerCount)).toEqual(['index', 'middle', 'ring', 'pinky'].slice(0, fingerCount));
          for (const f of layout) {
            expect(Number.isFinite(f.angle)).toBe(true);
            expect(f.pullMm).toBeGreaterThanOrEqual(0);
          }
          if (thumb) {
            const t = layout[layout.length - 1]!;
            expect(t.finger).toBe('thumb');
            // The thumb stays on the rim, outside.
            expect(t.depthMm).toBeLessThan(0);
          }
        }
  });

  it('spreads match their names', () => {
    const ring = fingerLayout(spec({ spread: 'ring', fingerCount: 4 }));
    expect(ring.map((f) => f.angle)).toEqual([0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]);
    const scissor = fingerLayout(spec({ spread: 'scissor', fingerCount: 2 }));
    expect(angDist(scissor[0]!.angle, scissor[1]!.angle)).toBeCloseTo(Math.PI, 6);
    const v = fingerLayout(spec({ spread: 'V-spread', fingerCount: 3 }));
    expect(angDist(v[0]!.angle, v[2]!.angle)).toBeCloseTo((150 * Math.PI) / 180, 6);
    const together = fingerLayout(spec({ spread: 'together', fingerCount: 2, pullMm: undefined }));
    expect(together.every((f) => f.pullMm < 10)).toBe(true);
    const hook = fingerLayout(spec({ spread: 'hook-pull', fingerCount: 2, rollDeg: 90, pullMm: 12 }));
    expect(hook.every((f) => f.hook)).toBe(true);
    // Hook-pull drags the bundle toward the roll angle.
    for (const f of hook) expect(angDist(f.angle, Math.PI / 2)).toBeLessThan(Math.PI / 3);
  });

  it('rolls the whole hand and names contacts per source and finger', () => {
    const a = fingerContactsFor(spec({ spread: 'ring', fingerCount: 2, rollDeg: 0 }));
    const b = fingerContactsFor(spec({ spread: 'ring', fingerCount: 2, rollDeg: 90 }));
    expect(angDist(b[0]!.angle!, a[0]!.angle! + Math.PI / 2)).toBeLessThan(1e-9);
    expect(a.map((c) => c.id)).toEqual(['examiner-1:index', 'examiner-1:middle']);
    expect(a.every((c) => c.kind === 'finger' && c.source === 'examiner-1')).toBe(true);
  });

  it('twoHandStretch mirrors two hands on opposite sides of one port', () => {
    const [l, r] = twoHandStretch('p');
    expect([l.source, r.source]).toEqual(['examiner-1', 'examiner-2']);
    expect(Math.abs((l.rollDeg ?? 0) - (r.rollDeg ?? 0))).toBe(180);
    const self = twoHandStretch('p', { sources: ['self-left', 'self-right'], rollDeg: 90, fingerCount: 1 });
    expect(self.map((s) => s.source)).toEqual(['self-left', 'self-right']);
    expect(self.map((s) => s.rollDeg)).toEqual([270, 90]);
    expect(self.every((s) => s.fingerCount === 1)).toBe(true);
  });
});

describe('finger effectors on a rig', () => {
  it('examiner hands build a style-matched hand mesh and push contacts to the port', () => {
    withPortRig(adultPalette(), [examplePortSpec()], (_c, rig, [h]) => {
      expect(rig.setPortFingers?.('examiner-1', spec({ thumb: true }))).toBe(true);
      rig.update(1 / 60, 0.1);
      const hand = rig.root.getObjectByName('examiner_hand')!;
      expect(hand).toBeDefined();
      const visibleFingers = hand.children.filter(
        (c) => c.name.startsWith('examiner_') && c.visible && c.name !== 'examiner_palm' && c.name !== 'examiner_wrist',
      );
      expect(visibleFingers.map((c) => c.name).sort()).toEqual(['examiner_index', 'examiner_middle', 'examiner_thumb']);
      // Bare hands share the character's skin shader.
      const mat = (hand.getObjectByName('examiner_index') as THREE.Mesh).material as THREE.Material;
      expect(mat.type).not.toBe('MeshStandardMaterial');
      expect(
        h!
          .getContacts()
          .map((c) => c.id)
          .sort(),
      ).toEqual(['examiner-1:index', 'examiner-1:middle', 'examiner-1:thumb']);
      expect(rig.getPortFingers?.()).toEqual([{ source: 'examiner-1', portId: 'example.port', reachable: true, depthMm: 20, contacts: 3 }]);
      // A glove swaps the material; clearing removes mesh and contacts.
      rig.setPortFingers?.('examiner-1', spec({ gloved: true }));
      rig.update(1 / 60, 0.2);
      const gloved = rig.root.getObjectByName('examiner_hand')!.getObjectByName('examiner_index') as THREE.Mesh;
      expect((gloved.material as THREE.Material).type).toBe('MeshStandardMaterial');
      expect(rig.setPortFingers?.('examiner-1', null)).toBe(true);
      rig.update(1 / 60, 0.3);
      expect(rig.root.getObjectByName('examiner_hand')).toBeUndefined();
      expect(h!.getContacts()).toHaveLength(0);
    });
  });

  it('two examiner hands stretch one port together', () => {
    withPortRig(adultPalette(), [examplePortSpec()], (_c, rig) => {
      const [a, b] = twoHandStretch('example.port', { pullMm: 10 });
      rig.setPortFingers?.('examiner-2', b);
      let t = 0;
      for (let i = 0; i < 20; i++) rig.update(1 / 60, (t += 1 / 60));
      const one = rig.getPortMetrics?.('example.port')!.apertureMm.w;
      rig.setPortFingers?.('examiner-1', a);
      for (let i = 0; i < 20; i++) rig.update(1 / 60, (t += 1 / 60));
      const m = rig.getPortMetrics?.('example.port')!;
      expect(m.apertureMm.w).toBeGreaterThan(one! + 8);
      expect(new Set(m.contacts.map((c) => c.source))).toEqual(new Set(['examiner-1', 'examiner-2']));
      const hands: THREE.Object3D[] = [];
      rig.root.traverse((o) => o.name === 'examiner_hand' && hands.push(o));
      expect(hands).toHaveLength(2);
      // On opposite sides of the opening.
      const pa = hands[0]!.getObjectByName('examiner_palm')!.getWorldPosition(new THREE.Vector3());
      const pb = hands[1]!.getObjectByName('examiner_palm')!.getWorldPosition(new THREE.Vector3());
      expect(pa.distanceTo(pb)).toBeGreaterThan(0.03);
    });
  });

  it('self hands reach with IK, pose the finger bones and report reachability', () => {
    withPortRig(adultPalette(), [examplePortSpec()], (_c, rig, [h]) => {
      const bone = (n: string) => rig.root.getObjectByName(n)!;
      const restIndex = bone('rIndex2').quaternion.clone();
      const restPinky = bone('rPinky2').quaternion.clone();
      const socket = h!.socketLocal();
      const before = bone('rHand').getWorldPosition(new THREE.Vector3()).distanceTo(socket.position);
      expect(rig.setPortFingers?.('self-right', spec({ source: 'self-right', fingerCount: 1, spread: 'together', depthMm: 10 }))).toBe(true);
      let t = 0;
      for (let i = 0; i < 40; i++) rig.update(1 / 30, (t += 1 / 30));
      rig.root.updateMatrixWorld(true);
      const after = bone('rHand').getWorldPosition(new THREE.Vector3()).distanceTo(socket.position);
      expect(after).toBeLessThan(before);
      // The used index finger extends; the unused pinky folds.
      expect(bone('rPinky2').quaternion.angleTo(restPinky)).toBeGreaterThan(0.5);
      expect(bone('rIndex2').quaternion.angleTo(new THREE.Quaternion())).toBeLessThan(0.2 + restIndex.angleTo(new THREE.Quaternion()));
      const st = rig.getPortFingers?.().find((s) => s.source === 'self-right')!;
      expect(typeof st.reachable).toBe('boolean');
      if (st.reachable) expect(h!.getContacts().map((c) => c.id)).toEqual(['self-right:index']);
      // No examiner mesh for self hands.
      expect(rig.root.getObjectByName('examiner_hand')).toBeUndefined();
    });
  });

  it('refuses adult-only hands under 18 and hands on unknown ports', () => {
    withPortRig(adultPalette(28), [examplePortSpec()], (_c, rig) => {
      expect(rig.setPortFingers?.('examiner-1', spec({ adultOnly: true }))).toBe(true);
      expect(rig.setPortFingers?.('examiner-2', spec({ portId: 'nope' }))).toBe(false);
    });
    withPortRig(adultPalette(28), [examplePortSpec({ adultOnly: true })], (_c, rig) => {
      expect(rig.setPortFingers?.('examiner-1', spec())).toBe(true);
    });
    for (const source of RIG3D_HAND_SOURCES)
      withPortRig(adultPalette(15), [], (_c, rig) => {
        expect(rig.setPortFingers?.(source, spec({ source, portId: 'mouth', adultOnly: true }))).toBe(false);
        expect(rig.setPortFingers?.(source, spec({ source, portId: 'mouth' }))).toBe(true);
      });
  });
});
