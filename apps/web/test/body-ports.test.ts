// T-2519: body ports welded into torso_skin. Uses a neutral example port only; Base has no explicit anatomy.
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BODY_ANIMATION_CATALOG,
  createOralPortAdapter,
  createOrificeRegistry,
  createParametricOrificeProp,
  createStandardOrificeController,
  fingerContactsFor,
  registerRig3DAttachmentHook,
  resetAnatomyDetailForTests,
  setAnatomyDetailSetting,
  twoHandStretch,
  unregisterRig3DAttachmentHook,
  type Rig3DPortHandle,
} from '../src/lib/rig3d';
import { adultPalette, edgeStats, EXAMPLE_REGION, examplePortSpec, useAdultEdition, withPortRig } from './port-test-utils';

useAdultEdition('test.body-ports.adult');

beforeEach(() => {
  resetAnatomyDetailForTests({ hardwareConcurrency: 16 });
  setAnatomyDetailSetting('high');
});
afterEach(() => resetAnatomyDetailForTests());

const torsoOf = (rig: { root: THREE.Object3D }) => rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;

function baselineBoundary(): { boundary: number; nonManifold: number } {
  return withPortRig(adultPalette(), [], (_c, rig) => {
    const s = edgeStats(torsoOf(rig).geometry);
    return { boundary: s.boundary, nonManifold: s.nonManifold };
  });
}

/** Triangles (as vertex index triples) of one geometry group. */
function groupTris(geo: THREE.BufferGeometry, g: number): number[][] {
  const group = geo.groups[g]!;
  const idx = geo.index!.array;
  const out: number[][] = [];
  for (let i = group.start; i < group.start + group.count; i += 3) out.push([idx[i]!, idx[i + 1]!, idx[i + 2]!]);
  return out;
}

describe('body ports', () => {
  it('returns to the authored jaw pose after releasing the aperture without a prop', () => {
    withPortRig(adultPalette(), [], (_ctx, rig) => {
      rig.setOralState?.({ jawOpen: 0.2 });
      let tick = 0;
      function settle(openPct: number) {
        rig.setOrificeState?.('mouth', { openPct });
        for (let i = 0; i < 40; i++) rig.update(1 / 60, ++tick / 60);
        return rig.getOralDebugMetrics?.()?.jawOpen;
      }
      expect(settle(100)).toBeGreaterThan(0.85);
      expect(settle(0)).toBeCloseTo(0.2);
    });
  });

  it('uses the requested joint for the deep wall, closure and inspection axis', () => {
    const joint = withPortRig(adultPalette(), [], (ctx) => ctx.skeleton!.bones.indexOf(ctx.bonesByName.chest!));
    expect(joint).toBeGreaterThanOrEqual(0);
    const spec = examplePortSpec({ interiorBoneIndex: joint });
    spec.canal.closedEnd = true;
    spec.canal.modelCenterlineMm = (s) => new THREE.Vector3(0, 50 * s, 0);
    withPortRig(adultPalette(), [spec], (ctx, rig, [handle]) => {
      expect(handle?.status).toBe('ready');
      const bone = ctx.skeleton!.bones[joint]!;
      bone.rotation.z += 0.32;
      bone.updateWorldMatrix(true, false);
      const pose = new THREE.Matrix4().multiplyMatrices(bone.matrixWorld, ctx.skeleton!.boneInverses[joint]!);
      const local = handle!.frameAt(1);
      const world = rig.getInspectionPort!(spec.id)!.frameAt(1);
      expect(local.axis.y).toBeCloseTo(-1);
      expect(world.position.distanceTo(local.position.applyMatrix4(pose))).toBeLessThan(1e-6);
      expect(world.axis.distanceTo(local.axis.transformDirection(pose))).toBeLessThan(1e-6);
      const { start, rings, radial } = handle!.vertexRange();
      const attr = torsoOf(rig).geometry.attributes;
      for (let i = start + (rings - 1) * radial; i <= start + rings * radial; i++) {
        expect(attr.skinIndex!.getX(i)).toBe(joint);
        expect(attr.skinWeight!.getX(i)).toBeCloseTo(1);
      }
    });
  });

  it('reserves moving skin around a narrow port without changing its rest dimensions', () => {
    const spec = examplePortSpec({ skirtRadiusMm: 18, rim: { restWidthMm: 1, restHeightMm: 1, shape: 'ellipse' } });
    withPortRig(adultPalette(), [spec], (_ctx, rig, [port]) => {
      expect(port?.status).toBe('ready');
      const { start, count, radial, skirt } = port!.vertexRange();
      expect(skirt).toBeGreaterThan(0);
      expect(port!.getRings()[0]!.base[0]).toBeCloseTo(0.5);
      port!.setContacts([{ id: 'test', kind: 'finger', depthMm: 25, radiusMm: 10 }]);
      for (let i = 0; i < 10; i++) rig.update(1 / 60, i / 60);
      const pos = torsoOf(rig).geometry.getAttribute('position');
      const frame = port!.frameAt(0);
      const rim = new THREE.Vector3().fromBufferAttribute(pos, start);
      const first = new THREE.Vector3().fromBufferAttribute(pos, start + count - skirt * radial);
      expect(port!.getRings()[0]!.radius[0]).toBeGreaterThan(5);
      expect(first.sub(rim).dot(frame.right)).toBeGreaterThan(0);
    });
  });

  it('restores stationary seam positions and normals after a contact writes to the shared buffer', () => {
    withPortRig(adultPalette(), [examplePortSpec()], (_c, rig, [h]) => {
      const geo = torsoOf(rig).geometry;
      h!.solve(0);
      const range = h!.vertexRange();
      for (const attr of ['position', 'normal']) {
        const values = geo.getAttribute(attr).array;
        const start = 3 * range.start,
          end = 3 * (range.start + range.count);
        const before = values.slice(start, end);
        values[start] = 5;
        values[end - 1] = 5;
        h!.solve(0);
        expect(values.slice(start, end)).toEqual(before);
      }
    });
  });
  it('welds the rim watertight: only the canal end stays open, and no non-manifold edges', () => {
    const base = baselineBoundary();
    for (const closedEnd of [false, true]) {
      withPortRig(adultPalette(), [examplePortSpec({ canal: { ...examplePortSpec().canal, closedEnd } })], (_c, rig, [h]) => {
        expect(h?.status).toBe('ready');
        const geo = torsoOf(rig).geometry;
        const s = edgeStats(geo);
        const r = h!.vertexRange();
        expect(s.nonManifold).toBe(base.nonManifold);
        expect(s.boundary).toBe(base.boundary + (closedEnd ? 0 : r.radial));
        if (!closedEnd) {
          // The new boundary is exactly the deepest canal ring.
          const deep = new Set<number>();
          for (let j = 0; j < r.radial; j++) deep.add(s.weld[r.start + (r.rings - 1) * r.radial + j]!);
          const onDeep = s.boundaryEdges.filter(([a, b]) => deep.has(a) && deep.has(b));
          expect(onDeep).toHaveLength(r.radial);
        }
      });
    }
  });

  it('traverses every wall edge in opposite directions on curved closed ports', () => {
    for (const level of ['low', 'ultra'] as const) {
      setAnatomyDetailSetting(level);
      const spec = examplePortSpec({
        skirtRadiusMm: 8,
        rim: { restWidthMm: 3, restHeightMm: 21, shape: 'slit' },
        canal: {
          ...examplePortSpec().canal,
          centerline: (s) => new THREE.Vector3(0, -10 * s - 16 * s * s, -42 * s),
          restRadiusMm: () => ({ a: 12, b: 2 }),
          closedEnd: true,
        },
      });
      withPortRig(adultPalette(), [spec], (_c, rig, [h]) => {
        expect(h?.status).toBe('ready');
        const geo = torsoOf(rig).geometry;
        const { start, rings, radial } = h!.vertexRange();
        const apex = start + rings * radial;
        const edges = new Map<number, number>();
        const ids = geo.index!.array;
        for (let i = 0; i < ids.length; i += 3) {
          for (let j = 0; j < 3; j++) {
            const a = ids[i + j]!,
              b = ids[i + ((j + 1) % 3)]!;
            if (Math.min(a, b) < start || Math.max(a, b) > apex) continue;
            const id = Math.min(a, b) * geo.attributes.position!.count + Math.max(a, b);
            edges.set(id, (edges.get(id) ?? 0) + (a > b ? 1 : -1));
          }
        }
        expect(edges.size).toBe((3 * rings - 1) * radial);
        expect([...edges.values()].every((n) => n === 0)).toBe(true);
      });
    }
  });

  it('shares the rim ring between the skin and a separate canal material group', () => {
    withPortRig(adultPalette(), [examplePortSpec()], (_c, rig, [h]) => {
      const mesh = torsoOf(rig);
      const geo = mesh.geometry;
      expect(Array.isArray(mesh.material)).toBe(true);
      expect((mesh.material as THREE.Material[]).length).toBe(2);
      expect(geo.groups.map((g) => g.materialIndex)).toEqual([0, 1]);
      const r = h!.vertexRange();
      const inPort = (v: number) => v >= r.start && v < r.start + r.count;
      const skin = groupTris(geo, 0);
      const canal = groupTris(geo, 1);
      // Canal triangles only use port vertices.
      for (const t of canal) for (const v of t) expect(inPort(v)).toBe(true);
      // Ring 0 (the rim) is used by both groups: the skin annulus and the canal tube.
      const skinUses = new Set(skin.flat());
      const canalUses = new Set(canal.flat());
      for (let j = 0; j < r.radial; j++) {
        expect(skinUses.has(r.start + j)).toBe(true);
        expect(canalUses.has(r.start + j)).toBe(true);
      }
      // Deeper rings belong to the canal only.
      const canalEnd = r.start + r.count - r.skirt * r.radial;
      for (let v = r.start + r.radial; v < canalEnd; v++) expect(skinUses.has(v)).toBe(false);
      // Skirt rings (resampled skin between the rim and the cut) are skin only.
      for (let v = canalEnd; v < r.start + r.count; v++) {
        expect(skinUses.has(v)).toBe(true);
        expect(canalUses.has(v)).toBe(false);
      }
    });
  });

  it('skins the canal to the hips, blending toward the rim skin (thighs) near the opening', () => {
    withPortRig(adultPalette(), [examplePortSpec()], (_c, rig, [h]) => {
      const mesh = torsoOf(rig);
      const geo = mesh.geometry;
      const si = geo.getAttribute('skinIndex');
      const sw = geo.getAttribute('skinWeight');
      const bones = mesh.skeleton.bones;
      const hips = bones.findIndex((b) => b.name === 'hips');
      const r = h!.vertexRange();
      const hipsWeight = (v: number) => {
        let w = 0;
        for (let k = 0; k < 4; k++) if (si.getComponent(v, k) === hips) w += sw.getComponent(v, k);
        return w;
      };
      const deepStart = r.start + (r.rings - 1) * r.radial;
      for (let j = 0; j < r.radial; j++) expect(hipsWeight(deepStart + j)).toBeGreaterThan(0.999);
      const others = new Set<string>();
      for (let j = 0; j < r.radial; j++)
        for (let k = 0; k < 4; k++) {
          const v = r.start + r.radial + j;
          if (sw.getComponent(v, k) > 0.01 && si.getComponent(v, k) !== hips) others.add(bones[si.getComponent(v, k)]!.name);
        }
      expect([...others].some((n) => /thigh|leg/i.test(n))).toBe(true);
      // Weights stay normalised everywhere in the port.
      for (let v = r.start; v < r.start + r.count; v++) {
        let sum = 0;
        for (let k = 0; k < 4; k++) sum += sw.getComponent(v, k);
        expect(sum).toBeCloseTo(1, 4);
      }
    });
  });

  it('keeps the canal inside the pelvis volume across the catalog poses', () => {
    withPortRig(adultPalette(), [examplePortSpec()], (_c, rig, [h]) => {
      const mesh = torsoOf(rig);
      const geo = mesh.geometry;
      const si = geo.getAttribute('skinIndex');
      const sw = geo.getAttribute('skinWeight');
      const hips = mesh.skeleton.bones.find((b) => b.name === 'hips')!;
      const hipsIdx = mesh.skeleton.bones.indexOf(hips);
      const r = h!.vertexRange();
      const skinCount = r.start;
      const pelvisVerts: number[] = [];
      for (let v = 0; v < skinCount; v++) {
        let w = 0;
        for (let k = 0; k < 4; k++) if (si.getComponent(v, k) === hipsIdx) w += sw.getComponent(v, k);
        if (w > 0.5) pelvisVerts.push(v);
      }
      expect(pelvisVerts.length).toBeGreaterThan(100);
      const p = new THREE.Vector3();
      let elapsed = 0;
      const poses = BODY_ANIMATION_CATALOG.filter((e) => e.bodyLoop);
      expect(poses.length).toBeGreaterThan(10);
      for (const entry of poses) {
        rig.setAnimationState?.({ bodyLoop: entry.bodyLoop });
        for (let i = 0; i < 6; i++) {
          elapsed += 0.1;
          rig.update(0.1, elapsed);
        }
        rig.root.updateMatrixWorld(true);
        const box = new THREE.Box3();
        for (const v of pelvisVerts) box.expandByPoint(hips.worldToLocal(mesh.localToWorld(mesh.getVertexPosition(v, p))));
        box.expandByScalar(0.002);
        for (let v = r.start + r.radial; v < r.start + r.count - r.skirt * r.radial; v++) {
          hips.worldToLocal(mesh.localToWorld(mesh.getVertexPosition(v, p)));
          expect(box.containsPoint(p), `${entry.id} vertex ${v - r.start}`).toBe(true);
        }
      }
    });
  });

  it('rebuilds live when Anatomy Detail changes canal rings × radial', () => {
    withPortRig(adultPalette(), [examplePortSpec()], (_c, rig, [h]) => {
      const seen: Array<[number, number]> = [];
      for (const level of ['low', 'medium', 'ultra', 'high'] as const) {
        setAnatomyDetailSetting(level);
        rig.update(1 / 60, 0.1);
        expect(h!.status).toBe('ready');
        const r = h!.vertexRange();
        seen.push([r.rings, r.radial]);
        const s = edgeStats(torsoOf(rig).geometry);
        expect(s.nonManifold).toBe(0);
      }
      expect(seen[0]![1]).toBe(16);
      expect(seen[2]![1]).toBe(48);
      expect(seen[2]![0]).toBeGreaterThan(seen[0]![0]);
      expect(h!.getRings()[0]!.radius.length).toBe(seen[3]![1]);
    });
  });

  it('applies a mid-frame Anatomy Detail change before skin contacts read port ranges', () => {
    // The auto step-down (reportAnatomyFrameTime) and attachments can change detail after the frame's first flush.
    let pending: 'low' | 'medium' | 'ultra' | 'high' | null = null;
    const hookId = 'test.body-ports.midframe-detail';
    registerRig3DAttachmentHook({
      id: hookId,
      mount: () => ({
        update() {
          if (!pending) return;
          setAnatomyDetailSetting(pending);
          pending = null;
        },
        dispose() {},
      }),
    });
    try {
      withPortRig(adultPalette(), [examplePortSpec()], (_c, rig, [h]) => {
        const torso = torsoOf(rig);
        for (const level of ['low', 'ultra', 'medium', 'high'] as const) {
          pending = level;
          expect(() => rig.update(1 / 60, 0.1)).not.toThrow();
          const r = h!.vertexRange();
          expect(h!.status).toBe('ready');
          expect(r.start + r.count).toBeLessThanOrEqual(torso.geometry.getAttribute('position').count);
          expect(() => rig.update(1 / 60, 0.2)).not.toThrow();
        }
      });
    } finally {
      unregisterRig3DAttachmentHook(hookId);
    }
  });

  it('writes the solver result into the canal vertices and reports metrics', () => {
    withPortRig(adultPalette(), [examplePortSpec()], (_c, rig, [h]) => {
      const pos = torsoOf(rig).geometry.getAttribute('position');
      const r = h!.vertexRange();
      const centre = h!.centerAt(0.4);
      const ringStart = r.start + Math.round((r.rings - 1) * 0.4) * r.radial;
      const meanRadius = () => {
        let sum = 0;
        for (let j = 0; j < r.radial; j++) sum += new THREE.Vector3().fromBufferAttribute(pos, ringStart + j).distanceTo(h!.centerAt(0.4));
        return (sum / r.radial) * 1000;
      };
      const restR = meanRadius();
      h!.setContacts([{ id: 'f', kind: 'finger', depthMm: 40, angle: 0 }]);
      for (let i = 0; i < 20; i++) rig.update(1 / 60, 0.2 + i / 60);
      expect(centre.length()).toBeGreaterThan(0);
      expect(meanRadius()).toBeGreaterThan(restR + 3);
      const m = rig.getPortMetrics?.('example.port')!;
      expect(m.depthMm).toBeCloseTo(40, 3);
      expect(Math.min(m.apertureMm.w, m.apertureMm.h)).toBeGreaterThanOrEqual(15.9);
      expect(m.contacts).toHaveLength(1);
      expect(rig.getPorts?.().map((p) => p.id)).toEqual(['example.port']);
    });
  });

  it('unions contact channels, so two hands stretch one port together', () => {
    withPortRig(adultPalette(), [examplePortSpec()], (_c, _rig, [h]) => {
      const [a, b] = twoHandStretch('example.port', { pullMm: 10 });
      h!.setContacts(fingerContactsFor(b), 'fingers:examiner-2');
      for (let i = 0; i < 20; i++) h!.solve(1 / 60);
      const one = h!.getMetrics().apertureMm.w;
      h!.setContacts(fingerContactsFor(a), 'fingers:examiner-1');
      for (let i = 0; i < 20; i++) h!.solve(1 / 60);
      expect(h!.getContacts()).toHaveLength(4);
      expect(h!.getMetrics().apertureMm.w).toBeGreaterThan(one + 8);
      h!.setContacts([], 'fingers:examiner-1');
      expect(h!.getContacts()).toHaveLength(2);
    });
  });

  it('refuses adult-only ports and contacts for characters under 18', () => {
    const adult = examplePortSpec({ id: 'example.adult', adultOnly: true });
    const neutral = examplePortSpec();
    const adultContact = { id: 'x', kind: 'finger' as const, depthMm: 20, adultOnly: true };
    const plain = { id: 'y', kind: 'finger' as const, depthMm: 20 };
    // Minor bodies keep the Base censor geometry at the pelvis, so the neutral port goes on the chest here.
    const chest = { ...EXAMPLE_REGION, anchor: 'chestL' as const, radiusMm: { u: 30, v: 35, depth: 40 } };
    withPortRig(
      adultPalette(16),
      [adult, neutral],
      (ctx, rig, [ha, hn]) => {
        expect(ha).toBeNull();
        expect(hn?.status).toBe('ready');
        expect(ctx.registerPort?.(examplePortSpec({ id: 'late', adultOnly: true }))).toBeNull();
        expect(rig.registerPort?.(examplePortSpec({ id: 'late2', adultOnly: true }))).toBeNull();
        hn!.setContacts([adultContact, plain]);
        expect(hn!.getContacts().map((c) => c.id)).toEqual(['y']);
        expect(
          ctx.registerObjectProfile?.({ id: 'test.minor.adult', lengthMm: 40, stations: [{ sMm: 0, radiusMm: 5 }], adultOnly: true }),
        ).toBeNull();
        expect(
          rig.setPortFingers?.('examiner-1', {
            source: 'examiner-1',
            portId: 'example.port',
            fingerCount: 1,
            spread: 'together',
            depthMm: 10,
            adultOnly: true,
          }),
        ).toBe(false);
        expect(
          rig.setPortFingers?.('examiner-1', { source: 'examiner-1', portId: 'example.port', fingerCount: 1, spread: 'together', depthMm: 10 }),
        ).toBe(true);
      },
      chest,
    );
    withPortRig(adultPalette(28), [adult], (_ctx, _rig, [ha]) => {
      expect(ha?.status).toBe('ready');
      ha!.setContacts([adultContact, plain]);
      expect(ha!.getContacts()).toHaveLength(2);
    });
  });

  it('reports a missing region instead of throwing, and unregisters cleanly', () => {
    const base = baselineBoundary();
    withPortRig(adultPalette(), [examplePortSpec({ id: 'nowhere', regionId: 'no.such.region' }), examplePortSpec()], (_c, rig, [hm, h]) => {
      expect(hm?.status).toBe('missing-region');
      expect(h?.status).toBe('ready');
      h!.dispose();
      rig.update(1 / 60, 0.1);
      const s = edgeStats(torsoOf(rig).geometry);
      expect(s.boundary).toBe(base.boundary);
      expect(s.nonManifold).toBe(base.nonManifold);
    });
  });

  it('cuts cleanly at other neutral anchors and offsets and preserves parent region tangent orientation', () => {
    for (const anchor of ['pelvisAnterior', 'pelvisPosterior', 'pelvisInferior', 'perinealBridge'] as const) {
      let regionFrame: { v: THREE.Vector3; normal: THREE.Vector3 } | null = null;
      const hookId = `test.port-orient.${anchor}`;
      let port: Rig3DPortHandle | null = null;
      registerRig3DAttachmentHook({
        id: hookId,
        mount: (ctx) => {
          const reg = ctx.registerSurfaceRegion?.({ ...EXAMPLE_REGION, id: `reg.${anchor}`, anchor, radiusMm: { u: 30, v: 35, depth: 40 } });
          regionFrame = reg?.frame ?? null;
          port = ctx.registerPort?.(examplePortSpec({ regionId: `reg.${anchor}`, offsetMm: { v: anchor === 'pelvisInferior' ? -4 : 6 } })) ?? null;
        },
      });
      try {
        withPortRig(adultPalette(), [], (_c, rig) => {
          expect(port?.status, anchor).toBe('ready');
          expect(regionFrame, anchor).not.toBeNull();
          expect(edgeStats(torsoOf(rig).geometry).nonManifold).toBe(0);
          const pf = port!.frameAt(0);
          expect(pf.up.dot(regionFrame!.v), `${anchor} port +v must align with parent region +v`).toBeGreaterThan(0.5);
          expect(pf.axis.dot(regionFrame!.normal), `${anchor} port normal must face outward with region`).toBeGreaterThan(0.3);
        });
      } finally {
        unregisterRig3DAttachmentHook(hookId);
      }
    }
  });

  it('solves and writes a port in under 1.5 ms per frame', () => {
    withPortRig(adultPalette(), [examplePortSpec()], (_c, _rig, [h]) => {
      const [a, b] = twoHandStretch('example.port', { pullMm: 10 });
      const contacts = [...fingerContactsFor(a), ...fingerContactsFor(b), { id: 'o', kind: 'object' as const, depthMm: 30, profile: undefined }];
      for (let i = 0; i < 30; i++) h!.solve(1 / 60);
      const frames = 300;
      const samples: number[] = [];
      for (let i = 0; i < frames; i++) {
        contacts[0]!.depthMm = 10 + 5 * Math.sin(i / 10);
        const t0 = performance.now();
        h!.setContacts(contacts, 'bench');
        h!.solve(1 / 60);
        samples.push(performance.now() - t0);
      }
      samples.sort((x, y) => x - y);
      const median = samples[Math.floor(samples.length * 0.5)]!;
      const kept = samples.slice(0, Math.ceil(samples.length * 0.9));
      const mean = kept.reduce((t, x) => t + x, 0) / kept.length;
      const budgetMs = process.env.CI ? 3.5 : 1.5;
      expect(median, `median ${median.toFixed(3)} ms`).toBeLessThan(budgetMs);
      expect(mean, `trimmed mean ${mean.toFixed(3)} ms`).toBeLessThan(budgetMs);
    });
  });
});

describe('mouth port adapter', () => {
  it('exposes the same contact API over the oral rig without rebuilding a mesh', () => {
    withPortRig(adultPalette(), [], (_c, rig) => {
      const before = new Map<string, string>();
      rig.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) before.set(m.uuid, `${m.geometry.uuid}:${m.geometry.getAttribute('position').count}`);
      });
      expect(rig.setPortFingers?.('examiner-1', { source: 'examiner-1', portId: 'mouth', fingerCount: 1, spread: 'together', depthMm: 25 })).toBe(
        true,
      );
      let elapsed = 0;
      for (let i = 0; i < 30; i++) rig.update(1 / 60, (elapsed += 1 / 60));
      const m = rig.getPortMetrics?.('mouth')!;
      expect(m.contacts).toHaveLength(1);
      expect(m.apertureMm.h).toBeGreaterThan(15);
      rig.root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        const was = before.get(mesh.uuid);
        if (mesh.isMesh && was) expect(`${mesh.geometry.uuid}:${mesh.geometry.getAttribute('position').count}`).toBe(was);
      });
    });
  });

  it('turns contacts into a jaw and lip pose', () => {
    const socket = { position: new THREE.Vector3(), axis: new THREE.Vector3(0, 0, 1), up: new THREE.Vector3(0, 1, 0) };
    const mouth = createOralPortAdapter({ socket: () => socket });
    mouth.solve(1 / 60);
    expect(mouth.oralPose().engaged).toBe(false);
    mouth.setContacts([{ id: 'f', kind: 'finger', depthMm: 30 }]);
    for (let i = 0; i < 20; i++) mouth.solve(1 / 60);
    const pose = mouth.oralPose();
    expect(pose.engaged).toBe(true);
    expect(pose.jawOpen).toBeGreaterThan(0.1);
    expect(pose.lipOpen).toBeGreaterThan(0.2);
    // Under 18 by default: adult-only contacts are dropped.
    mouth.setContacts([{ id: 'a', kind: 'finger', depthMm: 30, adultOnly: true }]);
    expect(mouth.getContacts()).toHaveLength(0);
    expect(mouth.socketLocal().position).toBeInstanceOf(THREE.Vector3);
  });
});

describe('orifice prop canal alignment and skin colliders', () => {
  it('aligns socketLocal to curved canal entry tangent, bends inserted shafts along centerAtLocal, and emits live capsule colliders', () => {
    const port = {
      id: 'curved-test',
      adultOnly: false,
      setContacts() {},
      getContacts: () => [],
      setTone() {},
      solve: () => ({
        id: 'curved-test',
        diameterMm: 22,
        apertureMm: { w: 22, h: 22 },
        depthMm: 80,
        lengthMm: 100,
        tensionPct: 20,
        stretch01: 0.4,
        rimDragMm: 0,
        contacts: [],
        endContact: false,
        endForce01: 0,
        gapeResidualMm: 0,
        gapeRecoverySecRemaining: 0,
        fatigue01: 0,
        radialEversionMm: 0,
        openAreaMm2: 12.57,
      }),
      getMetrics: () => ({
        id: 'curved-test',
        diameterMm: 22,
        apertureMm: { w: 22, h: 22 },
        depthMm: 80,
        lengthMm: 100,
        tensionPct: 20,
        stretch01: 0.4,
        rimDragMm: 0,
        contacts: [],
        endContact: false,
        endForce01: 0,
        gapeResidualMm: 0,
        gapeRecoverySecRemaining: 0,
        fatigue01: 0,
        radialEversionMm: 0,
        openAreaMm2: 12.57,
      }),
      getRings: () => [],
      canalLengthMm: () => 100,
      socketLocal: () => ({ position: new THREE.Vector3(0, 0, 0), axis: new THREE.Vector3(0, 0, 1), up: new THREE.Vector3(0, 1, 0) }),
      centerAtLocal: (s: number, _inv?: THREE.Matrix4, out = new THREE.Vector3()) => out.set(16 * s * s * 0.001, 0, -s * 0.1),
    };
    const registry = createOrificeRegistry();
    const root = new THREE.Group();
    const bone = new THREE.Bone();
    root.add(bone);
    root.updateMatrixWorld(true);
    const controller = createStandardOrificeController(THREE, {
      definition: {
        id: 'curved-test',
        label: 'Curved',
        category: 'pelvic',
        biomechanics: {
          restDiameterMm: 4,
          maxDiameterMm: 45,
          canalDepthMm: 100,
          elasticity: 0.85,
          restingTone: 0.25,
          rimDragFactor: 0.4,
        },
      },
      port,
      parentGroup: root,
      mountBone: bone,
      withProp: true,
      getSocketLocal: () => port.socketLocal(),
      initialState: { prop: { kind: 'cylinder', diameterMm: 22, lengthMm: 120, insertionDepthMm: 80 } },
    });
    registry.register(controller);
    registry.update({ elapsedSeconds: 0, dtSeconds: 1 / 60 } as never);

    const propGroup = root.getObjectByName('universal_orifice_prop')!;
    const propMesh = propGroup.children[0] as THREE.Mesh;
    const pos = propMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    let tipSumX = 0;
    let tipCount = 0;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getZ(i) < 0.005) {
        tipSumX += pos.getX(i);
        tipCount++;
      }
    }
    expect(tipCount).toBeGreaterThan(0);
    expect(Math.abs(tipSumX / tipCount)).toBeGreaterThan(0.005);

    const colliders = registry.getPropColliders();
    expect(colliders).toHaveLength(1);
    expect(colliders[0]!.shape.kind).toBe('capsule');
    if (colliders[0]!.shape.kind === 'capsule') {
      expect(colliders[0]!.shape.radiusMm).toBeGreaterThanOrEqual(10);
      expect(colliders[0]!.shape.halfLengthMm).toBeGreaterThan(10);
    }

    // Withdrawing resets geometry back to straight centerline
    const straightProp = createParametricOrificeProp(THREE);
    straightProp.update({ kind: 'cylinder', diameterMm: 22, lengthMm: 120, insertionDepthMm: 80 }, port.socketLocal(), 0, 1 / 60, { port });
    straightProp.update({ kind: 'cylinder', diameterMm: 22, lengthMm: 120, insertionDepthMm: 0 }, port.socketLocal(), 0, 1 / 60, { port });
    const restPos = (straightProp.group.children[0] as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute;
    let sumX = 0;
    for (let i = 0; i < restPos.count; i++) if (restPos.getZ(i) < 0.002) sumX += restPos.getX(i);
    expect(Math.abs(sumX)).toBeLessThan(0.001);
    straightProp.dispose();
    registry.dispose();
  });

  it('supports extended rugae profiles, frameAtLocal, and per-port materialKey groups', () => {
    const spec = examplePortSpec();
    spec.id = 'spiral-port';
    spec.rim = { restWidthMm: 10, restHeightMm: 10, shape: 'lobed', lobes: 4, contourDepth: 0.22 };
    spec.canal.rugae = { count: 6, depthMm: 1.4, profile: 'spiral', twistTurns: 2 };
    spec.materials = { canalHex: '#b87080', style: 'metallic', metalness: 0.8, roughness: 0.24 };
    withPortRig(adultPalette(), [spec], (_ctx, rig, handles) => {
      const torso = torsoOf(rig);
      const geo = torso.geometry;
      const hSpiral = handles[0]!;
      expect(geo.groups.some((g) => (g.materialIndex ?? 0) >= 2)).toBe(true);
      expect(Array.isArray(torso.material) && torso.material.length >= 3).toBe(true);
      const f = hSpiral.frameAtLocal(0.5);
      expect(f.axis.length()).toBeCloseTo(1, 3);
      expect(f.up.length()).toBeCloseTo(1, 3);
    });
  });

  it('culls closed resting canals at GPU draw-group level and wakes on dilation, contact, xray, cutaway, or scope', () => {
    const spec = examplePortSpec();
    spec.rim = { restWidthMm: 2, restHeightMm: 2, shape: 'ellipse' };
    withPortRig(adultPalette(), [spec], (_c, rig, [h]) => {
      const torso = torsoOf(rig);
      const geo = torso.geometry;
      const statsClosed = rig.getPortCullingStats?.();
      expect(statsClosed).toBeDefined();
      expect(statsClosed!.totalPorts).toBe(1);
      expect(statsClosed!.culledCanals).toBe(1);
      expect(statsClosed!.activeCanals).toBe(0);
      expect(statsClosed!.savedTriangles).toBeGreaterThan(20);
      const radial = h!.vertexRange().radial;
      const shallowFoldsCount = Math.min(3, h!.vertexRange().rings - 1) * radial * 6;
      expect(geo.groups[1]!.count).toBe(shallowFoldsCount);

      // surfaceFrameAtLocal aligns cleanly with outer skin normal (even when canal tangents pitch inward)
      const sf = h!.surfaceFrameAtLocal();
      expect(sf.axis.length()).toBeCloseTo(1, 3);
      expect(sf.up.dot(h!.frameAt(0).up)).toBeGreaterThan(0.95);

      // Wakes immediately on dilation while opaque resting plug hides cleanly
      const plug = rig.root.getObjectByName(`port_cull_plug_${spec.id}`);
      expect(plug).toBeDefined();
      expect(plug!.visible).toBe(true);
      h!.setTone({ open01: 0.45 });
      rig.update(1 / 60, 1 / 60);
      expect(rig.getPortCullingStats?.().activeCanals).toBe(1);
      expect(plug!.visible).toBe(false);
      expect(geo.groups[1]!.count).toBeGreaterThan(shallowFoldsCount);

      // Returns to culled state with opaque resting plug after closed hysteresis (> 0.35s)
      h!.setTone({ open01: 0 });
      for (let i = 0; i < 30; i++) rig.update(1 / 30, (i + 2) / 30);
      expect(rig.getPortCullingStats?.().culledCanals).toBe(1);
      expect(plug!.visible).toBe(true);
      expect(geo.groups[1]!.count).toBe(shallowFoldsCount);

      // Wakes on X-Ray, Cutaway, Interior Scope, and active contact; cavity uniforms update cleanly
      rig.setInspectionVisibility?.({ xray: true, probeLight: true });
      const mat0 = Array.isArray(torso.material) ? torso.material[0]! : torso.material;
      const pu = mat0.userData.perfusionUniforms as { uCavityLight?: { value: number } };
      expect(rig.getPortCullingStats?.().activeCanals).toBe(1);
      expect(pu.uCavityLight?.value).toBe(1);
      rig.setInspectionVisibility?.({ xray: false, cutaway: false, interiorPortId: null, probeLight: false });
      expect(pu.uCavityLight?.value).toBe(0);
      expect(rig.getPortCullingStats?.().culledCanals).toBe(1);

      h!.setContacts([
        { id: 'probe', kind: 'object', profile: { id: 'probe', label: 'Probe', lengthMm: 60, section: () => ({ a: 8, b: 8 }) }, depthMm: 28 },
      ]);
      rig.update(1 / 60, 2);
      expect(rig.getPortCullingStats?.().activeCanals).toBe(1);

      // Outline mask is zeroed over port vertices to avoid BackSide seam spikes
      const maskAttr = geo.getAttribute('aOutlineMask') as THREE.BufferAttribute | undefined;
      if (maskAttr) {
        const range = h!.vertexRange();
        for (let i = range.start; i < range.start + range.count; i++) {
          expect(maskAttr.getX(i)).toBe(0);
        }
      }
    });
  });

  it('poseOpenEnabled parts pelvic ports naturally on wide squat/spread and stays closed when toggled off', async () => {
    const { createStandardOrificeController } = await import('../src/lib/rig3d/orifice-system');
    let lastOpen = -1;
    const mockPort = {
      id: 'pelvic-pose-test',
      adultOnly: true,
      setContacts() {},
      getContacts: () => [],
      setTone(t: { open01?: number }) {
        lastOpen = t.open01 ?? 0;
      },
      solve: () => ({
        id: 'pelvic-pose-test',
        apertureMm: { w: 4, h: 12 },
        diameterMm: 6.9,
        depthMm: 0,
        lengthMm: 90,
        tensionPct: 20,
        stretch01: 0,
        rimDragMm: 0,
        contacts: [],
        endContact: false,
        endForce01: 0,
        gapeResidualMm: 0,
        gapeRecoverySecRemaining: 0,
        fatigue01: 0,
        radialEversionMm: 0,
        openAreaMm2: 12,
      }),
      getMetrics: () => ({
        id: 'pelvic-pose-test',
        apertureMm: { w: 4, h: 12 },
        diameterMm: 6.9,
        depthMm: 0,
        lengthMm: 90,
        tensionPct: 20,
        stretch01: 0,
        rimDragMm: 0,
        contacts: [],
        endContact: false,
        endForce01: 0,
        gapeResidualMm: 0,
        gapeRecoverySecRemaining: 0,
        fatigue01: 0,
        radialEversionMm: 0,
        openAreaMm2: 12,
      }),
      getRings: () => [],
      socketLocal: () => ({ position: new THREE.Vector3(), axis: new THREE.Vector3(0, 0, 1), up: new THREE.Vector3(0, 1, 0) }),
    };
    const ctrl = createStandardOrificeController(THREE, {
      definition: {
        id: 'pelvic-pose-test',
        label: 'Test',
        category: 'pelvic',
        biomechanics: {
          restDiameterMm: 4,
          maxDiameterMm: 50,
          canalDepthMm: 90,
          elasticity: 0.85,
          restingTone: 0.2,
          rimDragFactor: 0.4,
          poseApertureWeight: 0.25,
        },
      },
      withProp: false,
      port: mockPort,
      getSocketLocal: () => ({ position: new THREE.Vector3(), axis: new THREE.Vector3(0, 0, 1), up: new THREE.Vector3(0, 1, 0) }),
    });
    const baseFrame = { dtSeconds: 1 / 60, elapsedSeconds: 0 } as unknown as Parameters<typeof ctrl.update>[0];
    // Standing closed thighs -> 0 pose opening
    ctrl.update({ ...baseFrame, poseSignals: { hipFlexL: 0, hipFlexR: 0, thighGap01: 0.15, pelvisTilt: 0 } } as typeof baseFrame);
    expect(lastOpen).toBe(0);
    // Deep squat / wide spread -> subtle natural opening
    ctrl.update({ ...baseFrame, poseSignals: { hipFlexL: 1.3, hipFlexR: 1.3, thighGap01: 0.78, pelvisTilt: -0.2 } } as typeof baseFrame);
    expect(lastOpen).toBeGreaterThan(0.12);
    // Toggled off -> strictly 0
    ctrl.setState({ poseOpenEnabled: false });
    ctrl.update({ ...baseFrame, poseSignals: { hipFlexL: 1.3, hipFlexR: 1.3, thighGap01: 0.78, pelvisTilt: -0.2 } } as typeof baseFrame);
    expect(lastOpen).toBe(0);
  });

  it('surfaceFrameAtLocal returns a right-handed basis (det = +1) on both anterior and posterior ports', () => {
    const antSpec = examplePortSpec({ id: 'ant.rh' });
    withPortRig(adultPalette(), [antSpec], (_ctx, _rig, [h]) => {
      const sf = h!.surfaceFrameAtLocal();
      expect(new THREE.Vector3().crossVectors(sf.right, sf.up).dot(sf.axis)).toBeGreaterThan(0.99);
    });
    const postRegion = { ...EXAMPLE_REGION, id: 'example.post', anchor: 'pelvisPosterior' as const };
    const postSpec = examplePortSpec({ id: 'post.rh', regionId: postRegion.id });
    withPortRig(
      adultPalette(),
      [postSpec],
      (ctx, _rig, [h]) => {
        const hips = ctx.bonesByName?.hips;
        const hipIdx = hips ? (ctx.skeleton?.bones?.indexOf(hips) ?? -1) : -1;
        const inv = hipIdx >= 0 ? ctx.skeleton?.boneInverses?.[hipIdx] : undefined;
        const sf = h!.surfaceFrameAtLocal(inv);
        expect(new THREE.Vector3().crossVectors(sf.right, sf.up).dot(sf.axis)).toBeGreaterThan(0.99);
        expect(sf.axis.dot(ctx.anchors.pelvisPosteriorNormal)).toBeGreaterThan(0.95);
      },
      postRegion,
    );
  });

  it('supports pooled silicone/elastomer/bio-gel canal materials, extended rugae geometries, and rest-tick caching', () => {
    for (const [idx, [style, profile]] of (
      [
        ['silicone', 'nubbed'],
        ['elastomer', 'muscular-rings'],
        ['bio-gel', 'knot-chamber'],
        ['synthetic', 'tapered-snug'],
      ] as const
    ).entries()) {
      const spec = examplePortSpec({ id: `pool-${idx}` });
      spec.canal.rugae = { count: 8, depthMm: 1.5, profile };
      spec.materials = { canalHex: '#505868', deepHex: '#181c24', style, emissiveHex: '#38e8ff' };
      withPortRig(adultPalette(), [spec], (_ctx, rig, [h]) => {
        const torso = torsoOf(rig);
        const mats = torso.material as THREE.Material[];
        const portMat = mats.find((m) => m.name === `port_canal_${style}`) as THREE.MeshPhysicalMaterial | undefined;
        expect(portMat).toBeDefined();
        expect(portMat!.customProgramCacheKey?.()).toBe('port_canal_pooled_v1');
        // Rest-tick skip preserves finite buffers when closed and stationary
        for (let t = 0; t < 25; t++) rig.update(1 / 30, (t + 1) / 30);
        h!.setTone({ open01: 0.65 });
        rig.update(1 / 60, 2);
        const pos = torso.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) expect(Number.isFinite(pos.getX(i))).toBe(true);
      });
    }
  });

  it('keeps annulus skirt winding consistent with zero flipped triangles across 100% dilation and produces static lip seat on insertion', () => {
    const spec = examplePortSpec({ skirtRadiusMm: 16, rim: { restWidthMm: 4, restHeightMm: 4, shape: 'ellipse' } });
    spec.tissue.friction = 0.7;
    spec.tissue.restingTone = 0.6;
    withPortRig(adultPalette(), [spec], (_ctx, rig, [h]) => {
      h!.setContacts([{ id: 'hold', kind: 'object', depthMm: 42, radiusMm: 11 }]);
      h!.setTone({ clench01: 0.4, wetness01: 0 });
      for (let i = 0; i < 12; i++) rig.update(1 / 60, (i + 1) / 60);
      expect(h!.getMetrics().rimDragMm).toBeGreaterThan(0.15);

      const torso = torsoOf(rig);
      const pos = torso.geometry.getAttribute('position') as THREE.BufferAttribute;
      const nrmAttr = torso.geometry.getAttribute('normal') as THREE.BufferAttribute;
      const idx = torso.geometry.index!.array;
      const { start, count, skirt, radial } = h!.vertexRange();
      const skirtMin = start + count - skirt * radial;
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      const c = new THREE.Vector3();
      const na = new THREE.Vector3();
      const nb = new THREE.Vector3();
      const nc = new THREE.Vector3();
      const e1 = new THREE.Vector3();
      const e2 = new THREE.Vector3();
      const nrm = new THREE.Vector3();
      let checked = 0;
      for (let t = 0; t < idx.length; t += 3) {
        const i0 = idx[t]!;
        const i1 = idx[t + 1]!;
        const i2 = idx[t + 2]!;
        if (i0 < skirtMin && i1 < skirtMin && i2 < skirtMin) continue;
        if (i0 >= start + count && i1 >= start + count && i2 >= start + count) continue;
        a.fromBufferAttribute(pos, i0);
        b.fromBufferAttribute(pos, i1);
        c.fromBufferAttribute(pos, i2);
        na.fromBufferAttribute(nrmAttr, i0).add(nb.fromBufferAttribute(nrmAttr, i1)).add(nc.fromBufferAttribute(nrmAttr, i2));
        nrm.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a));
        expect(nrm.dot(na)).toBeGreaterThan(0);
        checked++;
      }
      expect(checked).toBeGreaterThan(20);

      h!.setContacts([]);
      for (let i = 0; i < 60; i++) rig.update(1 / 60, 1 + (i + 1) / 60);
      expect(Math.abs(h!.getMetrics().rimDragMm)).toBeLessThan(0.05);
    });
  });
});

export type { Rig3DPortHandle };
