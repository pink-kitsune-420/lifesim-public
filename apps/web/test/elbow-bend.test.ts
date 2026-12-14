import { describe, expect, it } from 'vitest';
import { Bone, MeshBasicMaterial, BufferGeometry, Float32BufferAttribute, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 as V } from 'three';
import { handlingProfile, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { createPosedPatch } from '../src/lib/rig3d/posed-patch';
import { render } from './port-test-utils';

describe('Fitted elbow contour', () => {
  it('handles opposing weights without inverting a flat map and keeps the original relative morph', () => {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    geo.setIndex([0, 1, 2]);
    geo.computeVertexNormals();
    geo.setAttribute('skinIndex', new Uint16BufferAttribute([0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0], 4));
    geo.setAttribute('skinWeight', new Float32BufferAttribute([0.5, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0.5, 0.5, 0, 0], 4));
    geo.morphTargetsRelative = true;
    geo.morphAttributes.position = [new Float32BufferAttribute([0, 0, 0.03, 0, 0, 0.03, 0, 0, 0.03], 3)];
    geo.morphAttributes.normal = [new Float32BufferAttribute([0.2, 0, 0, 0.2, 0, 0, 0.2, 0, 0], 3)];
    const mesh = new SkinnedMesh(geo, new MeshBasicMaterial()),
      bones = [new Bone(), new Bone()];
    mesh.add(...bones);
    mesh.bind(new Skeleton(bones));
    mesh.morphTargetInfluences![0] = 0.5;
    const patch = createPosedPatch(mesh, () => undefined, 0, 1);
    const before = Object.values(geo.attributes).map((a) => a.array.slice());
    try {
      for (const angle of [Math.PI, 0.1, -Math.PI, 0.02]) {
        bones[1]!.rotation.z = angle;
        mesh.updateMatrixWorld(true);
        patch.apply((point, target) => {
          target.copy(point).setZ(0.07);
          return 1;
        });
        for (let k = 0; k < 3; k++) {
          const q = mesh.getVertexPosition(k, new V());
          expect(q.distanceTo(new V(k === 1 ? 1 : 0, k === 2 ? 1 : 0, 0.07))).toBeLessThan(1e-6);
        }
        if (Math.abs(angle) === Math.PI) {
          expect(geo.attributes.skinWeight!.getX(0)).toBe(1);
          expect(geo.attributes.normal!.getX(0)).toBeCloseTo(-0.1, 6);
          expect(geo.attributes.normal!.getZ(0)).toBeCloseTo(1, 6);
        } else expect(geo.attributes.skinWeight!.getX(0)).toBe(0.5);
        patch.restore();
        expect(Object.values(geo.attributes).map((a) => a.array)).toEqual(before);
        expect(mesh.morphTargetInfluences).toEqual([0.5]);
      }
    } finally {
      mesh.skeleton.dispose();
      geo.dispose();
      mesh.material.dispose();
    }
  });

  it('can roll a cuff and refit during a lift without leaving edited sleeve vertices behind', () => {
    const profile = { ...handlingProfile('canvas-tote'), width: 0.23, height: 0.17, strap: 0.22 };
    const make = () =>
      buildProceduralAnimeRig(
        { ...rigPaletteFromVisualSpec({ topStyle: 'parka' }, { age: 32, dressState: 'clothed' }), handlingBag: { profile, stowed: false } },
        render,
      );
    const rig = make(),
      reference = make();
    const panel = (r: typeof rig) => (r.root.getObjectByName('torso_clothing') as SkinnedMesh).geometry;
    const equal = (key: string) => {
      const actual = panel(rig).getAttribute(key).array,
        expected = panel(reference).getAttribute(key).array;
      return actual.length === expected.length && actual.every((x, i) => x === expected[i]);
    };
    try {
      let time = 0;
      const dt = profile.seconds / 44;
      const tick = (n: number) => {
        for (let i = 0; i < n; i++) rig.update(dt, (time += dt));
      };
      tick(4);
      expect(equal('position')).toBe(true);
      rig.dressing!.handle('worn', 0.8, () => {});
      tick(14);
      expect(equal('position')).toBe(false);
      for (const r of [rig, reference]) expect(r.adjustments!.set({ leftCuffPct: 72 })).toBe(true);
      for (const key of ['position', 'normal', 'skinWeight']) expect(equal(key), key).toBe(true);
      tick(4);
      expect(equal('position')).toBe(false);
      for (const r of [rig, reference]) expect(r.refitGarments!(36, 8)).toBe(true);
      for (const key of ['position', 'normal', 'skinWeight']) expect(equal(key), key).toBe(true);
    } finally {
      rig.dispose();
      reference.dispose();
    }
  });
});
