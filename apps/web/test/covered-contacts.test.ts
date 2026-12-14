import { expect, it } from 'vitest';
import { Mesh, Vector3, BufferGeometry, Float32BufferAttribute } from 'three';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig, ANATOMY_DETAIL_PRESETS } from '../src/lib/rig3d';
import { createFittedPressure } from '../src/lib/rig3d/fitted-pressure';
import { createGarmentMotion } from '../src/lib/rig3d/garment-motion';
import { garmentSourceIndices, getUniversalHumanAsset } from '../src/lib/rig3d/universal-human-data';
const render = resolveArtStyle('soft-anime-cel').render;
const palette = (topStyle = 'tee') =>
  rigPaletteFromVisualSpec({ topStyle, bottomStyle: 'jeans', shoeStyle: 'sneakers' }, { actorId: 'test-press', age: 36, dressState: 'clothed' });
const build = (top?: string) => buildProceduralAnimeRig(palette(top), render, { detailPreset: ANATOMY_DETAIL_PRESETS.high });
type Rig = ReturnType<typeof build>;
function pressure(r: Rig, name: 'belly' | 'sternum' = 'belly') {
  const site = r.resolveSkinSite!(name)!;
  const geo = (r.root.getObjectByName('torso_skin') as Mesh).geometry;
  const p = geo.getAttribute('position');
  const v = new Vector3();
  let slot = 0;
  while (slot < p.count && v.fromBufferAttribute(p, slot).distanceToSquared(site.modelPoint) > 1e-12) slot++;
  expect(slot).toBeLessThan(p.count);
  expect(geo.index!.array.includes(slot)).toBe(false);
  expect(
    r.addSkinContact!({
      id: 'probe',
      mode: 'press',
      worldPoint: site.modelPoint,
      normal: site.modelNormal,
      radiusMm: 14,
      depthMm: 7,
      space: 'model',
    }),
  ).toBe(true);
  return { site, geo, slot };
}
it('keeps pressure and edge strain under a fitted top without rendering covered faces', () => {
  const r = build();
  try {
    const { site, geo, slot } = pressure(r);
    const original = geo.index;
    for (let i = 1; i <= 10; i++) r.update(1 / 60, i / 60);
    const stretch = geo.getAttribute('skinStretch');
    const v = new Vector3().fromBufferAttribute(geo.getAttribute('position'), slot);
    expect(v.distanceTo(site.modelPoint)).toBeGreaterThan(0.002);
    expect(stretch.getY(slot)).toBeGreaterThan(0.4);
    expect(Math.abs(stretch.getX(slot))).toBeGreaterThan(0.001);
    expect(geo.index).toBe(original);
    expect(r.removeSkinContact!('probe')).toBe(true);
    for (let i = 11; i <= 100; i++) r.update(1 / 60, i / 60);
    expect(stretch.getY(slot)).toBe(0);
    expect(stretch.getX(slot)).toBe(0);
    expect(v.fromBufferAttribute(geo.getAttribute('position'), slot).distanceTo(site.modelPoint)).toBeLessThan(1e-6);
  } finally {
    r.dispose();
  }
});

function capture(g: BufferGeometry) {
  return ['position', 'normal'].map((k) => new Float32Array(g.getAttribute(k).array));
}
function difference(g: BufferGeometry, ref: Float32Array[]) {
  return ref.map((samples, t) => {
    const data = g.getAttribute(t ? 'normal' : 'position').array;
    let max = 0;
    for (let i = 0; i < data.length; i++) max = Math.max(max, Math.abs(samples[i]! - data[i]!));
    return max;
  });
}
it('moves the fitted panel with the local press, keeps the cut and returns its positions and normals exactly', () => {
  const rig = build();
  try {
    const panel = (rig.root.getObjectByName('torso_clothing') as Mesh).geometry;
    const before = capture(panel),
      index = panel.index;
    const { site, slot } = pressure(rig, 'sternum');
    const source = garmentSourceIndices(panel)!;
    for (let i = 1; i <= 10; i++) rig.update(1 / 60, i / 60);
    expect(panel.index).toBe(index);
    const link = source.indexOf(getUniversalHumanAsset().torsoSrc[slot]!);
    expect(link).toBeGreaterThanOrEqual(0);
    const movement = new Vector3().fromBufferAttribute(panel.getAttribute('position'), link).sub(new Vector3().fromArray(before[0]!, link * 3));
    expect(movement.dot(site.modelNormal)).toBeLessThan(-0.001);
    expect(difference(panel, before)[1]).toBeGreaterThan(0.01);
    const held = capture(panel);
    rig.setPlayback!({ paused: true });
    for (let i = 11; i <= 40; i++) rig.update(1 / 60, i / 60);
    expect(difference(panel, held)).toEqual([0, 0]);
    rig.setPlayback!({ paused: false });
    expect(rig.removeSkinContact!('probe')).toBe(true);
    for (let i = 41; i <= 120; i++) rig.update(1 / 60, i / 60);
    expect(difference(panel, before)).toEqual([0, 0]);
  } finally {
    rig.dispose();
  }
});
it('releases pressure before a grip or refit and when detail disables skin simulation', () => {
  const rig = build('hoodie');
  try {
    const panel = (rig.root.getObjectByName('torso_clothing') as Mesh).geometry;
    const before = capture(panel);
    pressure(rig, 'sternum');
    let i = 0;
    const advance = (n: number) => {
      for (let k = 0; k < n; k++) rig.update(1 / 60, ++i / 60);
    };
    advance(12);
    expect(difference(panel, before)[0]).toBeGreaterThan(0.0005);
    const hold = rig.garments!.hold('lifesim.look.topLayer', 'left')!;
    expect(hold.move(0.8, 0.12, -0.12)).toBe(true);
    advance(13);
    hold.cancel();
    expect(difference(panel, before)).toEqual([0, 0]);
    advance(1);
    expect(difference(panel, before)[0]).toBeGreaterThan(0.0005);
    expect(rig.refitGarments!(32, -15)).toBe(true);
    const after = capture(panel);
    expect(difference(panel, before)[0]).toBeGreaterThan(0.0001);
    advance(2);
    expect(difference(panel, after)[0]).toBeGreaterThan(0.0005);
    rig.setDetailPreset!(ANATOMY_DETAIL_PRESETS.low);
    advance(3);
    expect(difference(panel, after)).toEqual([0, 0]);
  } finally {
    rig.dispose();
  }
});
function miniature() {
  const layer = (z: number) => {
    const g = new BufferGeometry();
    g.setIndex([0, 1, 2, 1, 3, 2]);
    g.setAttribute('position', new Float32BufferAttribute([0, 0, z, 0.03, 0, z, 0, 0.03, z, 0.03, 0.03, z], 3));
    g.computeVertexNormals();
    return g;
  };
  const skin = layer(0),
    mesh = new Mesh(layer(0.005)),
    p = mesh.geometry.getAttribute('position') as Float32BufferAttribute;
  const contact = createFittedPressure(skin, new Uint16Array([0, 1, 2, 3]));
  const garment = createGarmentMotion(undefined, contact);
  const delta = new Vector3(0.004, 0, -0.006);
  const field = {
    touchedCount: () => 1,
    addDisplacement(i: number, out: Vector3) {
      if (i !== 0) return false;
      out.add(delta);
      return true;
    },
  };
  function move() {
    skin.getAttribute('position').setXYZ(0, delta.x, delta.y, delta.z);
    contact.follow(field);
  }
  const skinVertices = new Uint32Array([0, 1, 2, 0xffffffff]);
  return {
    mesh,
    contact,
    p,
    garment,
    delta,
    move,
    skinVertices,
    close() {
      garment.dispose();
      contact.dispose();
      skin.dispose();
      mesh.geometry.dispose();
      for (const m of [mesh.material].flat()) m.dispose();
    },
  };
}
it('accepts a copied skin map with independent friction and compliance and removes only the registered layer', () => {
  const { mesh, p, garment, move, contact, delta, skinVertices, close } = miniature();
  try {
    const before = capture(mesh.geometry);
    const detach = garment.register(mesh, 'example.layer', { contact: { skinVertices, friction: 0.25, compliance: 0.5 } });
    skinVertices.fill(0xffffffff);
    move();
    move();
    expect(p.getX(0)).toBeCloseTo(0.001, 7);
    expect(p.getZ(0)).toBeCloseTo(0.002, 7);
    expect(p.getZ(3)).toBeCloseTo(0.005, 7);
    expect(difference(mesh.geometry, before)[1]).toBeGreaterThan(0.01);
    delta.set(0, 0, 0.01);
    move();
    expect(p.getZ(0)).toBeGreaterThan(0.01);
    mesh.visible = false;
    move();
    expect(difference(mesh.geometry, before)).toEqual([0, 0]);
    mesh.visible = true;
    move();
    detach();
    detach();
    move();
    expect(difference(mesh.geometry, before)).toEqual([0, 0]);
    contact.follow(null);
  } finally {
    close();
  }
});
it('rejects invalid skin links, rigid overlaps and duplicate geometry without registering them', () => {
  const { mesh, garment, skinVertices, close } = miniature();
  try {
    for (const contact of [
      { skinVertices: skinVertices.slice(1) },
      { skinVertices: new Uint32Array([0, 1, 2, 4]) },
      { skinVertices, friction: Infinity },
      { skinVertices, compliance: -1 },
    ]) {
      expect(() => garment.register(mesh, 'bad', { contact })).toThrow();
      expect(garment.property(mesh)).toBeUndefined();
    }
    expect(() => garment.register(mesh, 'solid', { rigid: true, contact: { skinVertices } })).toThrow();
    const remove = garment.register(mesh, 'good', { contact: { skinVertices } });
    expect(() => garment.register(mesh.clone(), 'bad', { contact: { skinVertices } })).toThrow();
    remove();
  } finally {
    close();
  }
});
it('lets an unsupported gap bridge pressure, and respects a replacement fit', () => {
  const { mesh, p, garment, move, contact, skinVertices, close } = miniature();
  try {
    garment.register(mesh, 'sample', { contact: { skinVertices } });
    p.setZ(0, 0.05);
    p.needsUpdate = true;
    const v = p.version;
    move();
    expect(p.version).toBe(v);
    p.setZ(0, 0.006);
    p.needsUpdate = true;
    move();
    p.setZ(0, 0.018);
    p.needsUpdate = true;
    contact.restore();
    expect(p.getZ(0)).toBeCloseTo(0.018, 7);
  } finally {
    close();
  }
});

it('releases pressure on a shared buffer after a distant sleeve patch, without overwriting a new fit', () => {
  const { mesh, p, garment, move, contact, skinVertices, close } = miniature();
  try {
    garment.register(mesh, 'sample', { contact: { skinVertices } });
    const n = mesh.geometry.getAttribute('normal');
    const before = p.array.slice(),
      normals = n.array.slice();
    for (let i = 0; i < 8; i++) {
      move();
      expect(p.getZ(0)).not.toBe(before[2]);
      p.setX(3, 0.042);
      n.setXYZ(1, 0.6, 0, 0.8);
      p.needsUpdate = n.needsUpdate = true;
      contact.restore();
      expect(p.array.slice(0, 3)).toEqual(before.slice(0, 3));
      expect(n.array.slice(0, 3)).toEqual(normals.slice(0, 3));
      expect(p.getX(3)).toBeCloseTo(0.042, 7);
      expect(n.getX(1)).toBeCloseTo(0.6, 7);
    }
  } finally {
    close();
  }
});
