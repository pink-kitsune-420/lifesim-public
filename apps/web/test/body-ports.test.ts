// T-2519: body ports welded into torso_skin. Uses a neutral example port only; Base has no explicit anatomy.
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BODY_ANIMATION_CATALOG,
  createOralPortAdapter,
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
      const t0 = performance.now();
      for (let i = 0; i < frames; i++) {
        contacts[0]!.depthMm = 10 + 5 * Math.sin(i / 10);
        h!.setContacts(contacts, 'bench');
        h!.solve(1 / 60);
      }
      const perFrame = (performance.now() - t0) / frames;
      expect(perFrame).toBeLessThan(1.5);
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

export type { Rig3DPortHandle };
