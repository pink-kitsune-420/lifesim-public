import { describe, expect, it, vi } from 'vitest';
import { Vector3, type SkinnedMesh } from 'three';
import { BUILTIN_POSES, resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { ANATOMY_DETAIL_PRESETS, buildProceduralAnimeRig, evaluateUniversalHuman, resolveStyleProfile } from '../src/lib/rig3d';
import { garmentSourceIndices } from '../src/lib/rig3d/universal-human-data';
import { morphTextureBytes } from '../src/lib/rig3d/anatomy-detail';
import { fitLegBends } from '../src/lib/rig3d/leg-weights';
import { legBendRegions } from '../src/lib/rig3d/leg-bend';
import { REST_POSE_SIGNALS as rest } from '../src/lib/rig3d/surface-regions';

const render = resolveArtStyle('soft-anime-cel').render;
const palette = (look: Record<string, string> = {}) =>
  rigPaletteFromVisualSpec({ bottomStyle: 'jeans', ...look }, { actorId: 'bend-test', age: 32, dressState: 'clothed' });
const fitted = () => evaluateUniversalHuman(palette(), render, resolveStyleProfile(render));
const mesh = (rig: ReturnType<typeof buildProceduralAnimeRig>, name: string) => rig.root.getObjectByName(name) as SkinnedMesh;
const high = ANATOMY_DETAIL_PRESETS.high;

describe('leg support and fitted clothing through a bend', () => {
  it('keeps the whole knee supported on both sides of the hinge with a delayed peak', () => {
    const shape = fitted();
    const { scaleXZ, scaleY, joints, bodyPos } = shape;
    const points = Array.from({ length: joints.length / 3 }, (_, i) => new Vector3().fromArray(joints, 3 * i));
    const region = legBendRegions({ ...palette(), thighScale: 1.34 }, points, scaleXZ, scaleY, bodyPos).find((r) => r.id === 'core.left-knee')!;
    expect(region.includeBackfaces).toBe(true);
    const c = region.correctives![0]!;
    const center = region.anchor as Vector3;
    function dz(z: number) {
      const p = center.clone().add(new Vector3(0, 0, z * scaleXZ));
      return c.delta(p, 0, 0, { origin: center, normal: region.normal!, u: new Vector3(1, 0, 0), v: new Vector3(0, 1, 0) }).z;
    }
    expect(dz(-0.04)).toBeCloseTo(34 * scaleXZ * 0.36, 3);
    expect(dz(0.04)).toBeGreaterThan(55 * scaleXZ);
    expect(dz(0.2)).toBeLessThanOrEqual(78 * scaleXZ);
    const values = [0, 0.4, 0.75, 1.2, 1.5, 1.9, 2.2].map((kneeFlexL) => c.driver({ ...rest, kneeFlexL }));
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(values[1]).toBe(0);
    expect(values[4]).toBeLessThan(values[5]!);
    expect(values[6]).toBe(1);
    expect(c.driver({ ...rest, kneeFlexR: 2 })).toBe(0);
  });

  it('keeps foreign weights and saturated vertices intact, and never mutates the decoded mesh', () => {
    const shape = fitted(),
      { asset } = shape;
    const original = asset.bodySkinIdx.slice(),
      paint = asset.bodySkinW.slice();
    const i = shape.bodyPos.findIndex((y, i) => i % 3 === 1 && Math.abs(y - shape.joints[40]!) < 0.01 && Math.abs(shape.bodyPos[i - 1]!) < 0.08);
    expect(i).toBeGreaterThan(0);
    const v = (i - 1) / 3;
    for (const cloth of [false, true]) {
      const ids = new Uint8Array([0, 13, 2, 0, 0, 2, 3, 4]);
      const w = new Float32Array([0.15, 0.75, 0.1, 0, 0.25, 0.25, 0.25, 0.25]);
      const before = w.slice();
      fitLegBends(shape, [v, v], ids, w, cloth);
      expect(w[2]).toBe(before[2]);
      expect(w[0]).not.toBe(before[0]);
      expect(w.slice(0, 4).reduce((a, b) => a + b)).toBeCloseTo(1, 6);
      expect(Math.min(...w)).toBeGreaterThanOrEqual(0);
      expect(w.slice(4)).toEqual(before.slice(4));
      expect(Array.from(ids.slice(4))).toEqual([0, 2, 3, 4]);
    }
    expect(asset.bodySkinIdx).toEqual(original);
    expect(asset.bodySkinW).toEqual(paint);
  });

  it('keeps both trouser joins welded in motion, follows the torso and releases its targets on a budget change', () => {
    const rig = buildProceduralAnimeRig(palette({ heightPct: '82', legLenPct: '84', thighPct: '115' }), render);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      rig.setDetailPreset!(high);
      rig.setDetailViewDistance!(0.35);
      const torso = mesh(rig, 'torso_skin'),
        belt = mesh(rig, 'pelvis_bottoms'),
        upper = mesh(rig, 'thigh'),
        lower = mesh(rig, 'shin');
      let t = 0;
      const tick = () => {
        rig.update(1 / 60, (t += 1 / 60));
        rig.root.updateMatrixWorld(true);
      };
      for (let i = 0; i < 4; i++) tick();
      function join(a: SkinnedMesh, b: SkinnedMesh) {
        const bySource = new Map(Array.from(garmentSourceIndices(b.geometry)!, (v, i) => [v, i] as const));
        const shared = Array.from(garmentSourceIndices(a.geometry)!, (v, i) => [i, bySource.get(v)] as const).filter(([, j]) => j !== undefined);
        expect(shared.length).toBeGreaterThan(20);
        const p = new Vector3(),
          q = new Vector3();
        return () => Math.max(...shared.map(([i, j]) => a.getVertexPosition(i, p).distanceTo(b.getVertexPosition(j!, q))));
      }
      const waist = join(belt, upper),
        knee = join(upper, lower);
      const measures: number[] = [];
      const id = 'core.left-knee:compression';
      const influence = (o: SkinnedMesh) => o.morphTargetInfluences![o.morphTargetDictionary![id]!]!;
      for (const pose of ['squat-stand', 'sit-couch-relax', 'squat-deep', 'squat-stand'] as const) {
        rig.applyPose(BUILTIN_POSES[pose]);
        for (let i = 1; i <= 34; i++) {
          tick();
          if (i % 5 === 0 || i === 34) {
            expect(waist()).toBeLessThan(1e-6);
            expect(knee()).toBeLessThan(1e-6);
            for (const piece of [upper, lower]) expect(influence(piece)).toBe(influence(torso));
          }
        }
        measures.push(influence(upper));
      }
      expect(measures[2]).toBeGreaterThan(0.75);
      expect(measures[3]).toBeLessThan(0.02);
      const bytes = (o: SkinnedMesh) =>
        morphTextureBytes(o.geometry.attributes.position!.count, o.geometry.morphAttributes.position?.length ?? 0, true);
      const cost = rig.getAnatomyFrameStats!().morphBytes;
      expect(cost).toBe(bytes(torso) + bytes(belt) + bytes(upper) + bytes(lower));
      expect(bytes(upper)).toBeGreaterThan(0);
      expect(cost).toBeLessThanOrEqual(high.morphMemoryBytes);
      const dropped = vi.fn();
      upper.geometry.addEventListener('dispose', dropped);
      rig.setDetailPreset!({ ...high, morphMemoryBytes: 1 });
      for (let i = 0; i < 3; i++) tick();
      expect(dropped).toHaveBeenCalled();
      expect(upper.geometry.morphAttributes).toEqual({});
      expect(upper.morphTargetInfluences).toEqual([]);
      expect(upper.morphTargetDictionary).toEqual({});
      expect(rig.getAnatomyFrameStats!().morphBytes).toBe(0);
      expect(warn.mock.calls.some(([msg]) => String(msg).includes(id))).toBe(true);
      rig.setDetailPreset!(high);
      for (let i = 0; i < 3; i++) tick();
      expect(bytes(upper)).toBeGreaterThan(0);
      expect(influence(upper)).toBe(influence(torso));
    } finally {
      warn.mockRestore();
      rig.dispose();
    }
  });
  it.each<Record<string, string>>([{}, { heightPct: '82', legLenPct: '84', thighPct: '115' }, { heightPct: '118', legLenPct: '116' }])(
    'keeps the seated soles level in actor space through repeated cycles for %j',
    (look) => {
      const rig = buildProceduralAnimeRig(palette(look), render);
      try {
        rig.root.position.set(-0.4, 0.3, -0.35);
        rig.root.updateMatrixWorld(true);
        const torso = mesh(rig, 'torso_skin'),
          p = new Vector3();
        const idx = torso.geometry.attributes.skinIndex!;
        const feet = [[], []] as [number[], number[]];
        for (let v = 0; v < idx.count; v++) {
          const bone = torso.skeleton.bones[idx.getX(v)]!.name;
          if (/^[lr](Foot|Toe)/.test(bone)) feet[bone[0] === 'l' ? 0 : 1].push(v);
        }
        let t = 0;
        for (let round = 0; round < 2; round++) {
          for (const pose of ['squat-stand', 'sit-couch-relax'] as const) {
            rig.applyPose(BUILTIN_POSES[pose]);
            for (let i = 0; i < 34; i++) rig.update(1 / 60, (t += 1 / 60));
          }
          rig.root.updateMatrixWorld(true);
          for (const points of feet) {
            const y = Math.min(...points.map((v) => rig.root.worldToLocal(torso.localToWorld(torso.getVertexPosition(v, p))).y));
            expect(Math.abs(y)).toBeLessThan(0.01);
          }
          const joints = (name: string) => rig.root.worldToLocal(mesh(rig, name).getWorldPosition(new Vector3()));
          expect(joints('lShin').x - joints('rShin').x).toBeGreaterThan(0.15);
          expect(Math.abs(joints('lShin').z - joints('rShin').z)).toBeLessThan(0.02);
        }
      } finally {
        rig.dispose();
      }
    },
  );
});
