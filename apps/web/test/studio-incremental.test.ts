import { bodyDefinitions } from '../src/lib/studio/character';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig, registerRig3DAttachmentHook, unregisterRig3DAttachmentHook } from '../src/lib/rig3d';
import { pickSurface } from '../src/lib/rig3d/studio-camera';

const render = resolveArtStyle('semi-realistic-anime').render;
const palette = rigPaletteFromVisualSpec({}, { actorId: 'refit' });
const mesh = (root: THREE.Object3D, name: string) => root.getObjectByName(name) as THREE.SkinnedMesh;
function sameBuffers(a: THREE.BufferGeometry, b: THREE.BufferGeometry) {
  expect(Object.keys(a.attributes)).toEqual(Object.keys(b.attributes));
  for (const name of [...Object.keys(a.attributes), 'index']) {
    const left = (name === 'index' ? a.index! : a.getAttribute(name)).array;
    const right = (name === 'index' ? b.index! : b.getAttribute(name)).array;
    expect(left.constructor).toBe(right.constructor);
    expect(left.length).toBe(right.length);
    expect(
      left.every((n, i) => Object.is(n, right[i])),
      name,
    ).toBe(true);
  }
  expect(a.boundingBox).toEqual(b.boundingBox);
}

describe('Studio incremental edits', () => {
  it('routes both fit controls to Outfit for search, reset and live previews', () => {
    const fields = bodyDefinitions.filter((d) => d.id.startsWith('lifesim.look.garment'));
    expect(fields).toHaveLength(2);
    for (const field of fields)
      expect(field).toMatchObject({ category: 'Outfit & Accessories', region: 'Outfit', preview: 'live', affects: ['regional'] });
  });
  it.each(['chinos', 'shorts', 'skirt', 'basewear'])('matches a fresh %s cut through repeated fit edits and restoration', (style) => {
    const pal = {
      ...palette,
      bottomStyle: style,
      topStyle: 'hoodie',
      dressState: style === 'basewear' ? ('basewear' as const) : ('clothed' as const),
    };
    const rig = buildProceduralAnimeRig(pal, render);
    const original = buildProceduralAnimeRig(pal, render);
    const changed = buildProceduralAnimeRig({ ...pal, garmentEasePct: 89, garmentDrapePct: -72 }, render);
    const top = mesh(rig.root, style === 'basewear' ? 'underwear_bottom' : 'torso_clothing');
    const position = top.geometry.getAttribute('position');
    const index = top.geometry.index;
    const skeleton = top.skeleton;
    skeleton.bones[0]!.rotation.x = 0.23;
    const springs = rig.getSoftBodies?.();
    const compare = (other: typeof rig) => {
      let checked = 0;
      rig.root.traverse((o) => {
        if (!(o instanceof THREE.SkinnedMesh) || !o.name || o.userData.isOutline || /outline/i.test(o.name)) return;
        sameBuffers(o.geometry, mesh(other.root, o.name).geometry);
        checked++;
      });
      expect(checked).toBeGreaterThan(1);
    };
    try {
      expect(rig.refitGarments!(NaN, 0)).toBe(false);
      expect(rig.refitGarments!(0, 101)).toBe(false);
      for (const ease of [-100, 100, 0, 89]) expect(rig.refitGarments!(ease, 55)).toBe(true);
      expect(rig.refitGarments!(89, -72)).toBe(true);
      compare(changed);
      expect(top.geometry.getAttribute('position')).toBe(position);
      expect(top.geometry.index).toBe(index);
      expect(top.skeleton).toBe(skeleton);
      expect(skeleton.bones[0]!.rotation.x).toBe(0.23);
      expect(rig.getSoftBodies?.()).toEqual(springs);
      const version = (position as THREE.BufferAttribute).version;
      expect(rig.refitGarments!(89, -72)).toBe(true);
      expect((position as THREE.BufferAttribute).version).toBe(version);
      expect(rig.previewPalette!({ ...pal, garmentEasePct: 89, garmentDrapePct: -72, chestScale: 1.2 })).toBe(true);
      expect(rig.refitGarments!(0, 0)).toBe(false);
      expect(rig.previewPalette!({ ...pal, garmentEasePct: 89, garmentDrapePct: -72 })).toBe(true);
      expect(rig.refitGarments!(0, 0)).toBe(true);
      compare(original);
    } finally {
      original.dispose();
      changed.dispose();
      rig.dispose();
    }
  });
  it.each(['tee', 'hoodie'])('keeps the %s armhole binding identical for a saved fit and a live edit in either direction', (topStyle) => {
    const pal = { ...palette, topStyle, bottomStyle: 'jeans', dressState: 'clothed' as const };
    const narrow = buildProceduralAnimeRig({ ...pal, garmentEasePct: -100, garmentDrapePct: 100 }, render);
    const loose = buildProceduralAnimeRig({ ...pal, garmentEasePct: 100, garmentDrapePct: -100 }, render);
    const live = buildProceduralAnimeRig(pal, render);
    const shirt = (r: typeof live) => mesh(r.root, 'torso_clothing').geometry;
    try {
      const weights = shirt(live).getAttribute('skinWeight');
      expect(live.refitGarments!(-100, 100)).toBe(true);
      sameBuffers(shirt(narrow), shirt(live));
      expect(live.refitGarments!(100, -100)).toBe(true);
      expect(narrow.refitGarments!(100, -100)).toBe(true);
      sameBuffers(shirt(loose), shirt(live));
      sameBuffers(shirt(narrow), shirt(live));
      expect(shirt(live).getAttribute('skinWeight')).toBe(weights);
    } finally {
      live.dispose();
      loose.dispose();
      narrow.dispose();
    }
  });
  it('restores both bind buffers even when a hook removes a deformation during shutdown', () => {
    const id = 'test.studio.retained';
    let deform: (() => void) | undefined;
    registerRig3DAttachmentHook({
      id,
      mount(ctx) {
        deform = () =>
          ctx.deformTorsoVertices(id, (positions) => {
            for (let i = 0; i < positions.length; i += 3) positions[i]! += positions[i + 1]! * 0.07;
          });
        return { dispose: () => ctx.removeTorsoDeformation(id) };
      },
    });
    try {
      const rig = buildProceduralAnimeRig(palette, render);
      const g = mesh(rig.root, 'torso_skin').geometry;
      const pos = g.getAttribute('position').array,
        normal = g.getAttribute('normal').array;
      const original = pos.slice(),
        bindNormals = normal.slice();
      deform!();
      expect(pos.some((x, i) => x !== original[i])).toBe(true);
      expect(normal.some((x, i) => x !== bindNormals[i])).toBe(true);
      rig.dispose();
      expect(pos.every((x, i) => Object.is(x, original[i]))).toBe(true);
      expect(normal.every((x, i) => Object.is(x, bindNormals[i]))).toBe(true);
    } finally {
      unregisterRig3DAttachmentHook(id);
    }
  });
  it('respects mount-time dependencies and retires each rig only once', () => {
    const id = 'test.studio.outfit',
      cleanup = vi.fn();
    registerRig3DAttachmentHook({ id, mount: () => ({ dispose: cleanup }) });
    try {
      const rig = buildProceduralAnimeRig(palette, render);
      const skeleton = mesh(rig.root, 'torso_skin').skeleton;
      const release = vi.spyOn(skeleton, 'dispose');
      expect(rig.refitGarments!(35, 0)).toBe(false);
      rig.dispose();
      rig.dispose();
      expect(cleanup).toHaveBeenCalledTimes(1);
      expect(release).toHaveBeenCalledTimes(1);
    } finally {
      unregisterRig3DAttachmentHook(id);
    }
  });
  it('skins each indexed vertex once per pick, keeps the original hit and follows the next pose', () => {
    const g = new THREE.PlaneGeometry(1, 1, 8, 8);
    const n = g.getAttribute('position').count;
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
    g.setAttribute(
      'skinWeight',
      new THREE.Float32BufferAttribute(
        Array.from({ length: n * 4 }, (_, i) => +(i % 4 === 0)),
        4,
      ),
    );
    const m = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial());
    const bone = new THREE.Bone();
    m.add(bone);
    m.bind(new THREE.Skeleton([bone]));
    m.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(new THREE.Vector3(0.07, 0.09, 1), new THREE.Vector3(0, 0, -1));
    const ref = ray.intersectObject(m)[0]!;
    const spy = vi.spyOn(m, 'getVertexPosition');
    const hit = pickSurface(ray, m)!;
    expect(spy).toHaveBeenCalledTimes(n);
    expect(hit.object).toBe(m);
    expect(hit.point).toEqual(ref.point);
    expect(hit.uv).toEqual(ref.uv);
    expect(hit.faceIndex).toBe(ref.faceIndex);
    bone.position.x = 3;
    m.updateMatrixWorld(true);
    expect(pickSurface(ray, m)).toBeUndefined();
    ray.ray.origin.x += 3;
    expect(pickSurface(ray, m)?.object).toBe(m);
    expect(spy).toHaveBeenCalledTimes(3 * n);
    g.dispose();
    m.material.dispose();
    m.skeleton.dispose();
  });
});
