import { describe, expect, it } from 'vitest';
import { type SkinnedMesh, Vector3, Vector4 } from 'three';
import { BUILTIN_POSES, rigPaletteFromVisualSpec, resolveArtStyle } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { inspectCrossings, inspectMeshQuality } from '../src/lib/rig3d/mesh-quality';

const build = (look: Record<string, string>) =>
  buildProceduralAnimeRig(
    rigPaletteFromVisualSpec({ topStyle: 'tee', bottomStyle: 'shorts', ...look }, { actorId: 'hip-motion', age: 32, dressState: 'clothed' }),
    resolveArtStyle('soft-anime-cel').render,
  );

describe('articulated footwear', () => {
  it.each(['sneakers', 'loafers', 'boots', 'sandals'])('provides a smooth pair and clean weights for %s', (shoeStyle) => {
    const rig = build({ shoeStyle });
    try {
      const mesh = rig.root.getObjectByName('shoes') as SkinnedMesh;
      const { geometry: g } = mesh;
      const quality = inspectMeshQuality(g);
      expect(quality.folded).toBe(0);
      expect(quality.slivers).toBe(0);
      const { position, normal, color, skinIndex, skinWeight } = g.attributes;
      expect(color!.count).toBe(position!.count);
      const bones = new Set<string>();
      let error = 0,
        min = Infinity;
      for (let i = 0; i < position!.count; i++) {
        let sum = 0;
        for (let j = 0; j < 4; j++) {
          const w = skinWeight!.getComponent(i, j);
          if (!w) continue;
          min = Math.min(min, w);
          bones.add(mesh.skeleton.bones[skinIndex!.getComponent(i, j)]!.name);
          sum += w;
        }
        error = Math.max(error, Math.abs(1 - sum), Math.abs(1 - new Vector3().fromBufferAttribute(normal!, i).length()));
      }
      expect(min).toBeGreaterThan(0);
      expect(error).toBeLessThan(1e-5);
      for (const name of ['lFoot', 'rFoot', 'lToe', 'rToe']) expect(bones.has(name)).toBe(true);
      expect(g.boundingBox!.min.y).toBeCloseTo(rig.getSolePlane!(), 6);
      const skin = (rig.root.getObjectByName('torso_skin') as SkinnedMesh).geometry;
      const toes = Array.from(skin.index!.array).some((i) => skin.attributes.position!.getY(i) < 0.025 && skin.attributes.position!.getZ(i) > 0.16);
      expect(toes).toBe(shoeStyle === 'sandals');
    } finally {
      rig.dispose();
    }
  });

  it.each(['sneakers', 'loafers', 'boots', 'sandals'])('keeps %s clear through knee and ankle flexion', (shoeStyle) => {
    const rig = build({ shoeStyle, heightPct: '82', footPct: '80', legLenPct: '84' });
    try {
      const mesh = rig.root.getObjectByName('shoes') as SkinnedMesh;
      const posed = mesh.geometry.clone(),
        dir = new Vector4(),
        point = new Vector3();
      const normal = mesh.geometry.attributes.normal!;
      let time = 0;
      for (const key of ['squat-stand', 'sit-couch-relax', 'squat-deep', 'squat-stand'] as const) {
        rig.applyPose(BUILTIN_POSES[key]);
        rig.setAnimationState!({ bodyLoop: 'pose-static' });
        for (let i = 1; i <= 34; i++) {
          rig.update(1 / 60, (time += 1 / 60));
          rig.root.updateMatrixWorld(true);
          if (i !== 6 && i !== 34) continue;
          for (let j = 0; j < normal.count; j++) {
            mesh.getVertexPosition(j, point);
            posed.attributes.position!.setXYZ(j, point.x, point.y, point.z);
            mesh.applyBoneTransform(j, dir.set(normal.getX(j), normal.getY(j), normal.getZ(j), 0));
            point.set(dir.x, dir.y, dir.z).normalize();
            posed.attributes.normal!.setXYZ(j, point.x, point.y, point.z);
          }
          expect(inspectMeshQuality(posed), key + ' ' + i).toMatchObject({ folded: 0, slivers: 0 });
          expect(inspectCrossings(mesh).count, key + ' ' + i).toBe(0);
        }
      }
      posed.dispose();
    } finally {
      rig.dispose();
    }
  });
  it('uses distinct collars, tracks the fitted sole and preserves bare feet on removal', () => {
    const bounds = (shoeStyle: string, footPct = '100') => {
      const rig = build({ shoeStyle, footPct });
      try {
        const mesh = rig.root.getObjectByName('shoes') as SkinnedMesh;
        return mesh.geometry.boundingBox!.clone();
      } finally {
        rig.dispose();
      }
    };
    expect(bounds('boots').max.y - bounds('sneakers').max.y).toBeGreaterThan(0.045);
    expect(bounds('sneakers').max.y).toBeGreaterThan(bounds('loafers').max.y);
    const length = (scale: string) => bounds('sneakers', scale).getSize(new Vector3()).z;
    expect(length('120') / length('80')).toBeGreaterThan(1.32);
    for (const look of [
      { shoeStyle: 'barefoot', shoeLayer: 'worn' },
      { shoeStyle: 'boots', shoeLayer: 'removed' },
    ]) {
      const rig = build(look);
      try {
        expect(rig.root.getObjectByName('shoes')).toBeUndefined();
        expect(rig.getSolePlane!()).toBe(0);
      } finally {
        rig.dispose();
      }
    }
  });
});
