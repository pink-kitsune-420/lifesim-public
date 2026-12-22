import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { decodeMark, encodeMark, resolveArtStyle, rigPaletteFromVisualSpec, type SpeciesModelId } from '@lifesim/bundled';
import { buildProceduralAnimeRig, evaluateUniversalHuman, resolveStyleProfile } from '../src/lib/rig3d';
import { bodyPaletteForStyle } from '../src/lib/rig3d/anime-body-shape';
import { buildHeadGeometry } from '../src/lib/rig3d/universal-human-data';
import { skinPoint, fittedMark } from '../src/lib/rig3d/skin-pick';
const art = resolveArtStyle('soft-anime-cel').render;
const palette = (speciesModel: SpeciesModelId, heightPct = '100', headPct = '100') =>
  rigPaletteFromVisualSpec({ speciesModel, heightPct, headPct }, { age: 24, dressState: 'clothed' });
// The body exactly as a default rig of this style builds it, so a saved mark fits where it was picked.
const shape = (model: SpeciesModelId, height?: string, head?: string) =>
  evaluateUniversalHuman(bodyPaletteForStyle(palette(model, height, head), resolveStyleProfile(art)), art, resolveStyleProfile(art));
const outer = [4275, 4276, 4270, 4271, 4278, 4279, 2078, 2080, 2074, 2073, 2081, 2084];
describe('Continuous upper ear folds', () => {
  it.each(['elf', 'gnome', 'dwarf', 'goblin', 'satyr', 'demon', 'kobold', 'anthro-bovine'] as const)(
    'keeps %s joined on both sides with outward faces',
    (model) => {
      const original = shape('human').asset;
      const base = original.headSrc.length;
      for (const [h, d] of [
        ['82', '114'],
        ['118', '86'],
      ]) {
        const ev = shape(model, h, d),
          g = buildHeadGeometry(ev);
        const p = g.getAttribute('position'),
          norm = g.getAttribute('normal');
        const ids = ev.asset.headTris;
        const offsets = new Map<number, number>();
        let faces = 0,
          minDot = 1,
          area = Infinity;
        const q = (i: number) => new THREE.Vector3().fromBufferAttribute(p, i);
        for (let i = 0; i < ids.length; i += 3) {
          const a = ids[i]!,
            b = ids[i + 1]!,
            c = ids[i + 2]!;
          const edges = [a, b, c];
          for (let j = 0; j < 3; j++) {
            const key = edges[j]! * 65536 + edges[(j + 1) % 3]!;
            offsets.set(key, (offsets.get(key) ?? 0) + 1);
          }
          if (!edges.some((id) => id >= base || outer.includes(id))) continue;
          const tri = new THREE.Triangle(q(a), q(b), q(c)),
            face = tri.getNormal(new THREE.Vector3());
          area = Math.min(area, tri.getArea());
          for (const id of edges) minDot = Math.min(minDot, face.dot(new THREE.Vector3().fromBufferAttribute(norm, id)));
          faces++;
        }
        expect(faces).toBeGreaterThan(1000);
        expect(minDot).toBeGreaterThan(0);
        expect(area).toBeGreaterThan(1e-9);
        let open = 0;
        for (const [key, count] of offsets) {
          const a = Math.floor(key / 65536),
            b = key % 65536;
          if (a >= base || b >= base || outer.includes(a) || outer.includes(b)) {
            if (count !== 1 || offsets.get(b * 65536 + a) !== 1) open++;
          }
        }
        expect(open).toBe(0);
        g.dispose();
      }
    },
  );
  it('retains every legacy face slot and rim corner outside the original upper ridge', () => {
    const a = shape('human').asset;
    const b = shape('elf').asset;
    let changed = 0;
    for (let i = 0; i < a.headTris.length; i++) {
      if (a.headTris[i] !== b.headTris[i]) {
        expect(outer).toContain(a.headTris[i]);
        changed++;
      }
    }
    expect(changed).toBeGreaterThan(0);
    expect(shape('human').asset).toBe(a);
  });
  it('keeps the named meshes welded while moving, turning, smiling and resizing a saved mark', () => {
    const rig = buildProceduralAnimeRig(palette('elf'), art);
    try {
      const mesh = (name: string) => rig.root.getObjectByName(name) as THREE.SkinnedMesh;
      const head = mesh('head_skin');
      const world = (o: THREE.SkinnedMesh, id: number) => o.getVertexPosition(id, new THREE.Vector3()).applyMatrix4(o.matrixWorld);
      rig.root.rotation.set(-0.3, 0.74, 0.12);
      rig.root.position.set(0.18, 0.1, -0.2);
      for (const t of [0, 0.3, 1]) {
        rig.setAnimationState!({ bodyLoop: 'run', face: { smile: t }, oral: { jawOpen: t } });
        rig.update(1 / 60, t);
        rig.root.updateMatrixWorld(true);
        for (const side of [1, -1]) {
          const ear = mesh('species_pinna_' + side);
          const ring = [
            ...outer.slice(side === 1 ? 0 : 6, side === 1 ? 6 : 12),
            ...Array.from({ length: 10 }, (_, i) => 4544 + (side === 1 ? 0 : 331) + i),
          ];
          for (const [i, id] of ring.entries()) expect(world(head, id).distanceTo(world(ear, i))).toBeLessThan(1e-6);
        }
      }
      const ear = mesh('species_pinna_1');
      const [a, b, c] = Array.from(ear.geometry.index!.array.slice(3 * 323, 3 * 324)) as [number, number, number];
      const hit = skinPoint({
        object: ear,
        point: new THREE.Vector3(),
        distance: 0,
        face: { a, b, c, normal: new THREE.Vector3(), materialIndex: 0 },
        barycoord: new THREE.Vector3(0.25, 0.25, 0.5),
      })!;
      expect(hit.anchor?.part).toBe('head');
      const saved = decodeMark(encodeMark({ ...hit, color: '#775522', kind: 'tattoo', size: 18, angle: 0, days: 0 }))!;
      expect(saved.anchor).toBeDefined();
      const original = fittedMark(saved, shape('elf'));
      const resized = fittedMark(saved, shape('elf', '118', '114'));
      expect(new THREE.Vector3(...original.point).distanceTo(new THREE.Vector3(...hit.point))).toBeLessThan(0.0001);
      expect(resized.point[0]).toBeGreaterThan(original.point[0]);
      expect(resized.point[1]).toBeGreaterThan(original.point[1]);
    } finally {
      rig.dispose();
    }
  });
});
