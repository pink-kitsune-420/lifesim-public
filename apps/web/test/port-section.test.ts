import { it, expect, vi } from 'vitest';
import { contactOutlines, outsideProfiles, sampleSection, samplePath, readRims } from '../src/lib/rig2d/port-section';
import { previewInput, previewModels } from '../src/lib/rig2d/preview-contact';
import type { Rig3DInstance } from '../src/lib/rig3d/rig3d-types';
import type { Rig3DInspectionPort } from '../src/lib/rig3d/inspection';

function port() {
  return {
    adultOnly: true,
    canalLengthMm: () => 100,
    radiusAtMm: (s: number, a: number) => 5 + s + Math.cos(a),
    getContacts: () => [
      { id: 'probe', kind: 'object', depthMm: 70, rollDeg: 90, profile: { lengthMm: 120, section: () => ({ a: 6, b: 3 }) } },
      { id: 'hand', kind: 'finger', depthMm: 22, radiusMm: 8 },
      { id: 'guide', kind: 'finger', depthMm: 80, radialOnly: true },
    ],
    getMetrics: () => ({
      contacts: [
        { id: 'probe', kind: 'object', depthMm: 20, stopped: true, offsetMm: 4 },
        { id: 'hand', kind: 'finger', depthMm: 22 },
        { id: 'guide', kind: 'finger', depthMm: 80 },
      ],
    }),
  } as unknown as Rig3DInspectionPort;
}
it('samples asymmetry at the selected depth and clamps the cursor', () => {
  const sample = sampleSection(port(), 1.2, 0);
  expect(sample.ring).toHaveLength(48);
  expect(sample.ring[0]).toBe(7);
  expect(sample.ring[24]).toBe(5);
  expect(sample.rows[64]).toMatchObject({ top: 7, bottom: 5 });
});
it('uses solved travel, roll and packing offsets, excluding radial-only envelopes', () => {
  const p = port();
  const outlines = contactOutlines(p, 0);
  expect(outlines).toHaveLength(2);
  expect(outlines[0]!.points[0]!.x).toBeCloseTo(4);
  expect(outlines[0]!.points[0]!.y).toBeCloseTo(6);
  expect(contactOutlines(p, 21)).toHaveLength(1);
  expect(contactOutlines(p, 23)).toHaveLength(0);
  expect(Math.max(...outsideProfiles(p)[0]!.points.map((v) => v.x))).toBe(100);
});
it('does not read restricted measurements or offer restricted objects after access changes', () => {
  const p = port();
  const measure = vi.spyOn(p, 'radiusAtMm');
  const rig = {
    adultContactsAllowed: true,
    getInspectionPort: () => p,
    getObjectProfiles: () => [{ id: 'asset', adultOnly: true }],
  } as unknown as Rig3DInstance;
  const read = readRims(rig);
  expect(read('target')?.objects).toHaveLength(2);
  expect(read('target')?.insetMm).toBe(8);
  expect(read('target')?.inner?.[0]).toBeCloseTo(6.08);
  Object.assign(rig, { adultContactsAllowed: false });
  measure.mockClear();
  expect(read('target')).toBeUndefined();
  expect(measure).not.toHaveBeenCalled();
  expect(previewModels(rig).some((item) => item.value === 'profile/asset')).toBe(false);
});
it('clears earlier profiles and finger contacts on release', () => {
  const input = previewInput('rest', 0, '', 0, 15);
  expect(input.contacts).toEqual([]);
  expect(input.prop?.kind).toBe('none');
  expect(input.prop?.objectProfileId).toBeUndefined();
});
it('samples the canal path in the entrance frame, lazily and only with a centreline', () => {
  const p = port();
  expect(samplePath(p)).toBeUndefined();
  // A canal that runs 100 mm inward (against +z, the outward axis) and drifts 10 mm up.
  const v = (x: number, y: number, z: number) => ({ x, y, z });
  Object.assign(p, {
    frameAt: () => ({ position: v(0, 0, 0), axis: v(0, 0, 1), up: v(0, 1, 0), right: v(1, 0, 0) }),
    centerAt: (s: number) => v(0, 0.01 * s, -0.1 * s),
  });
  const path = samplePath(p)!;
  expect(path[0]).toMatchObject({ s: 0, depthMm: 0, x: 0, y: 0 });
  const end = path[path.length - 1]!;
  expect(end.s).toBe(1);
  expect(end.depthMm).toBeCloseTo(100);
  expect(end.y).toBeCloseTo(10);
  expect(end.radii).toHaveLength(48);
  for (let k = 1; k < path.length; k++) expect(path[k]!.depthMm).toBeGreaterThan(path[k - 1]!.depthMm);

  const measure = vi.spyOn(p, 'radiusAtMm');
  const rig = { adultContactsAllowed: true, getInspectionPort: () => p } as unknown as Rig3DInstance;
  const rim = readRims(rig)('target')!;
  const before = measure.mock.calls.length;
  expect(rim.lengthMm).toBe(100);
  expect(measure.mock.calls.length).toBe(before);
  expect(rim.path).toHaveLength(path.length);
  const after = measure.mock.calls.length;
  expect(rim.path).toBe(rim.path);
  expect(measure.mock.calls.length).toBe(after);
});
