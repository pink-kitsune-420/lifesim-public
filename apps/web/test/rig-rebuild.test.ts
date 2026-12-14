import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { it, expect } from 'vitest';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import {
  ANATOMY_DETAIL_PRESETS,
  buildProceduralAnimeRig,
  resolveStyleProfile,
  registerRig3DAttachmentHook,
  unregisterRig3DAttachmentHook,
} from '../src/lib/rig3d';
import { createTorsoSurfaceRegions } from '../src/lib/rig3d/surface-regions';
import { buildUniversalHairSlots, type UniversalHeadHairAnchors } from '../src/lib/rig3d/hair-builder';
import { garmentBoundary } from '../src/lib/rig3d/garment-support';

it('keeps the 10 µm weld grid at the packed coordinate limits and for external geometry', () => {
  const pos: number[] = [];
  const xs = [-131073, -131072, -1, 0, 1, 131071, 131072];
  const ys = [-32769, -32768, 0, 1, 229375, 229376];
  const zs = [-65537, -65536, -1, 0, 65535, 65536];
  const expected: number[] = [];
  for (const x of xs)
    for (const y of ys)
      for (const z of zs) {
        const i = pos.length / 3;
        pos.push(x / 1e5, y / 1e5, z / 1e5, (x + 0.25) / 1e5, (y - 0.25) / 1e5, z / 1e5);
        expected.push(i, i);
      }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length), 3));
  const surface = createTorsoSurfaceRegions({ geometry: geo, resolveAnchor: () => null });
  try {
    expect(Array.from(surface.weldIds())).toEqual(expected);
  } finally {
    surface.dispose();
    geo.dispose();
  }
});

const render = resolveArtStyle('soft-anime-cel').render;
const palette = () => rigPaletteFromVisualSpec({ topStyle: 'tee', bottomStyle: 'jeans' }, { actorId: 'fit-audit', age: 35, dressState: 'clothed' });

it('publishes the contact attribute before hooks mount and after the final surface build', () => {
  const id = 'test.rebuild.attribute';
  const seen: number[] = [];
  registerRig3DAttachmentHook({
    id,
    mount({ root }) {
      const skin = root.getObjectByName('torso_skin') as Mesh;
      if (skin) seen.push(skin.geometry.getAttribute('skinStretch')?.count ?? 0);
    },
  });
  try {
    for (const hook of [true, false]) {
      if (!hook) unregisterRig3DAttachmentHook(id);
      const rig = buildProceduralAnimeRig(palette(), render);
      try {
        const g = (rig.root.getObjectByName('torso_skin') as Mesh).geometry;
        expect(g.getAttribute('skinStretch').count).toEqual(g.getAttribute('position').count);
        expect(g.getAttribute('skinStretch').array.every((n) => n === 0)).toBe(true);
      } finally {
        rig.dispose();
      }
    }
    expect(seen).toHaveLength(1);
    expect(seen[0]).toBeGreaterThan(0);
  } finally {
    unregisterRig3DAttachmentHook(id);
  }
});

it('keeps a pinned cut, reconnects only unpinned corners and preserves original rim neighbours', () => {
  // Tip 0 on triangle 0-1-2 shares a diagonal with the interior fan around vertex 3.
  const source = [0, 1, 2, 2, 1, 3, 1, 4, 3, 4, 5, 3, 5, 2, 3];
  const a = [...source],
    b = [...source];
  const rim = garmentBoundary(a, 6, (i) => i === 0);
  const free = garmentBoundary(b, 6, () => false);
  expect(a).toEqual(source);
  expect(b).toEqual([0, 1, 3, 0, 3, 2, 1, 4, 3, 4, 5, 3, 5, 2, 3]);
  expect(rim).toEqual(free);
  expect(rim.has(3)).toBe(false);
  for (const i of [0, 1, 2, 4, 5]) expect(rim.get(i)).toHaveLength(2);
});

it('keeps all fitted hair parts independent across disposal, recolouring, skull edits and style changes', () => {
  const anchors: UniversalHeadHairAnchors = {
    headRx: 0.08,
    headRz: 0.099,
    headH: 0.218,
    origin: new Vector3(0, -0.06, 0),
    skullCenterZ: 0,
    skullSamples: new Float32Array([0, 0.18, 0.015, 0.07, 0.06, 0]),
  };
  const scope = {};
  const profile = resolveStyleProfile(render);
  const pal = palette();
  function make(back: Parameters<typeof buildUniversalHairSlots>[0]['back'], fitScope?: object) {
    const mats = [new MeshBasicMaterial(), new MeshBasicMaterial(), new MeshBasicMaterial()] as const;
    const [hairMat, strandMat, accentMat] = mats;
    const parts: Mesh[] = [];
    const h = buildUniversalHairSlots({
      anchors,
      back,
      fitScope,
      bangs: 'curtain',
      texture: 'wavy',
      profile,
      pal,
      hairMat,
      strandMat,
      accentMat,
      addTrackedMesh: (m) => {
        parts.push(m);
        return m;
      },
    });
    return {
      ...h,
      parts,
      mats,
      dispose() {
        for (const g of h.geometries) g.dispose();
        for (const m of mats) m.dispose();
      },
    };
  }
  function check(back: Parameters<typeof make>[0]) {
    const current = make(back, scope);
    const fresh = make(back);
    try {
      expect(current.parts.length).toEqual(fresh.parts.length);
      expect(current.root.children.map((c) => c.name)).toEqual(fresh.root.children.map((c) => c.name));
      for (let i = 0; i < current.parts.length; i++) {
        const x = current.parts[i]!,
          y = fresh.parts[i]!;
        expect(x.name).toEqual(y.name);
        expect(x.position.equals(y.position) && x.quaternion.equals(y.quaternion)).toBe(true);
        expect(x.parent?.name).toEqual(y.parent?.name);
        expect(current.mats.findIndex((m) => m === x.material)).toEqual(fresh.mats.findIndex((m) => m === y.material));
        expect(x.geometry).not.toBe(y.geometry);
        for (const k of Object.keys(y.geometry.attributes)) {
          const a = x.geometry.getAttribute(k).array,
            b = y.geometry.getAttribute(k).array;
          expect(a).not.toBe(b);
          expect(a.length === b.length && a.every((v, j) => Object.is(v, b[j]))).toBe(true);
        }
      }
    } finally {
      current.dispose();
      fresh.dispose();
    }
  }
  for (const back of ['cropped', 'top-bun', 'twin-braids', 'low-ponytail', 'half-up', 'buzz'] as const) {
    const first = make(back, scope);
    first.scalpMesh.geometry.getAttribute('position').setX(0, 99);
    first.dispose();
    check(back);
  }
  anchors.skullSamples[1] = 0.24;
  check('buzz');
  anchors.origin.y += 0.005;
  check('buzz');
});
it('releases the rendered attributes before replacing the torso or retiring the instance', () => {
  const rig = buildProceduralAnimeRig(palette(), render, { detailPreset: ANATOMY_DETAIL_PRESETS.high });
  const geo = (rig.root.getObjectByName('torso_skin') as Mesh).geometry;
  function watch() {
    const index = geo.index;
    const uploaded = Object.entries(geo.attributes);
    const live: string[] = [];
    const release = () => {
      geo.removeEventListener('dispose', release);
      if (geo.index === index) live.push('index');
      for (const [name, attr] of uploaded) if (geo.getAttribute(name) === attr) live.push(name);
    };
    geo.addEventListener('dispose', release);
    return () => expect(live).toEqual(['index', ...uploaded.map(([name]) => name)]);
  }
  try {
    const onChange = watch();
    rig.setDetailPreset!(ANATOMY_DETAIL_PRESETS.low);
    rig.update(1 / 60, 1 / 60);
    onChange();
    const onRetire = watch();
    rig.dispose();
    onRetire();
  } finally {
    rig.dispose();
  }
});
