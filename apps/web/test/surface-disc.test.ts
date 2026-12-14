// T-2555: a tint layer drawn per pixel as a soft disc (neutral fixtures).
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createSurfaceChannels } from '../src/lib/rig3d/surface-channels';
import { bakeDetailAndDynamicTint, bakeDiscTint, type Rig3DSurfaceRegionSpec } from '../src/lib/rig3d/surface-regions';

const spec = (tint: Rig3DSurfaceRegionSpec['tint']): Rig3DSurfaceRegionSpec =>
  ({ id: 'test.disc', anchor: 'chestL', radiusMm: { u: 30, v: 30 }, tint }) as Rig3DSurfaceRegionSpec;

/** Region-local (u, v, w, r) for vertices at the given u, v (mm) of a 30 mm footprint. */
function entry(s: Rig3DSurfaceRegionSpec, uv: [number, number][], first = 0) {
  const local = new Float32Array(uv.length * 4);
  uv.forEach(([u, v], k) => local.set([u, v, 0, Math.hypot(u, v) / 30], k * 4));
  return { spec: s, verts: Uint32Array.from(uv.map((_, k) => first + k)), local };
}

describe('bakeDiscTint (T-2555)', () => {
  it('writes the disc in mm round its centre, v divided by vScale, with strength faded by the region rim', () => {
    const geo = new THREE.BufferGeometry();
    const s = spec([{ colorHex: '#ff0000', weight: () => 1, disc: { innerMm: 8, outerMm: 11, strength: 0.9, vScale: 0.5, centerMm: { u: 2 } } }]);
    bakeDiscTint(geo, 3, [
      entry(s, [
        [0, 0],
        [4, 5],
        [0, 29.9],
      ]),
    ]);
    const d = geo.getAttribute('regionDisc') as THREE.BufferAttribute;
    const c = geo.getAttribute('regionDiscColor') as THREE.BufferAttribute;
    expect([d.getX(1), d.getY(1), d.getZ(1), d.getW(1)]).toEqual([2, 10, 8, 11]);
    expect([c.getX(0), c.getY(0), c.getZ(0)]).toEqual([1, 0, 0]);
    expect(c.getW(0)).toBeCloseTo(0.1, 6);
    // At the region rim the disc fades out (w → 1: no strength), so no triangle reaches past the region.
    expect(c.getW(2)).toBeGreaterThan(0.99);
  });

  it('adds no attributes without a disc layer, and removes stale ones', () => {
    const geo = new THREE.BufferGeometry();
    bakeDiscTint(geo, 2, [
      entry(spec([{ colorHex: '#ff0000', weight: () => 1, disc: { innerMm: 1, outerMm: 2 } }]), [
        [0, 0],
        [1, 1],
      ]),
    ]);
    expect(geo.getAttribute('regionDisc')).toBeDefined();
    bakeDiscTint(geo, 2, [
      entry(spec([{ colorHex: '#ff0000', weight: () => 1 }]), [
        [0, 0],
        [1, 1],
      ]),
    ]);
    expect(geo.getAttribute('regionDisc')).toBeUndefined();
    expect(geo.getAttribute('regionDiscColor')).toBeUndefined();
  });

  it('where regions overlap, the vertex keeps the disc of the region it is nearer the centre of', () => {
    const geo = new THREE.BufferGeometry();
    const red = spec([{ colorHex: '#ff0000', weight: () => 1, disc: { innerMm: 1, outerMm: 2 } }]);
    const blue = spec([{ colorHex: '#0000ff', weight: () => 1, disc: { innerMm: 1, outerMm: 2 } }]);
    // Vertex 0 lies near red's centre and near blue's rim; vertex 1 the other way round.
    bakeDiscTint(geo, 2, [
      entry(red, [
        [1, 0],
        [28, 0],
      ]),
      entry(blue, [
        [28, 0],
        [1, 0],
      ]),
    ]);
    const c = geo.getAttribute('regionDiscColor') as THREE.BufferAttribute;
    expect([c.getX(0), c.getZ(0)]).toEqual([1, 0]);
    expect([c.getX(1), c.getZ(1)]).toEqual([0, 1]);
  });
});

it('keeps a live disc independent from a broad animated tint, including outside its pixel edge', () => {
  const geo = new THREE.BufferGeometry();
  const channels = createSurfaceChannels();
  const s = spec([{ colorHex: '#ffffff', weight: () => 1, disc: { innerMm: 5, outerMm: 8 } }]);
  s.dynamicTint = [
    { channel: 'wash', colorHex: '#00ff00', weight: () => 0.5 },
    { channel: 'spot', colorHex: '#0000ff', weight: () => 0, useDisc: true },
  ];
  bakeDetailAndDynamicTint(
    geo,
    2,
    [
      entry(s, [
        [0, 0],
        [10, 0],
      ]),
    ],
    channels,
  );
  const dyn = geo.getAttribute('regionTintDyn');
  for (const i of [0, 1]) {
    expect(dyn.getX(i)).toBe(channels.tintIndex('wash'));
    expect(dyn.getY(i)).toBeCloseTo(0.5);
    expect(dyn.getZ(i)).toBe(channels.tintIndex('spot'));
    expect(dyn.getW(i)).toBe(1);
  }
  bakeDetailAndDynamicTint(geo, 2, [], channels);
  expect(geo.getAttribute('regionTintDyn')).toBeUndefined();
  expect(geo.getAttribute('regionDisc')).toBeUndefined();
});
