import { describe, expect, it } from 'vitest';
import { Vector3, type Mesh } from 'three';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { addStrandDirections, hairGeometry, STRAND_ATTR } from '../src/lib/rig3d/hair-geometry';

type Look = Parameters<typeof rigPaletteFromVisualSpec>[0];
function hair(style: string, look: Look) {
  const rig = buildProceduralAnimeRig(
    rigPaletteFromVisualSpec({ hairTexture: 'straight', ...look }, { age: 30, dressState: 'clothed' }),
    resolveArtStyle(style).render,
  );
  const meshes: Mesh[] = [];
  rig.root.getObjectByName('hair_group')!.traverse((o) => {
    if ((o as Mesh).isMesh && !o.userData.isOutline) meshes.push(o as Mesh);
  });
  return { rig, meshes };
}

describe('Which way hair runs', () => {
  it('follows the picture from tip to root, across the seam of a closed lock too', () => {
    // An upright tube: v runs up it, u round it, and the last column joins 0.75 back to 0.
    const positions: number[] = [];
    const uvs: number[] = [];
    const index: number[] = [];
    for (const y of [0, 1])
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2;
        positions.push(Math.cos(a), y, -Math.sin(a));
        uvs.push(k / 4, y);
      }
    for (let k = 0; k < 4; k++) {
      const n = (k + 1) % 4;
      index.push(k, n, 4 + k, n, 4 + n, 4 + k);
    }
    const g = hairGeometry(positions, uvs, index);
    addStrandDirections(g);
    const at = g.getAttribute(STRAND_ATTR);
    for (let i = 0; i < at.count; i++) expect(at.getY(i)).toBeGreaterThan(0.99);
  });

  it('is known for every lock in the realistic style, lying along the surface', () => {
    const { rig, meshes } = hair('editorial-realism', { hairBack: 'mid-back', hairBangs: 'curtain' });
    try {
      expect(meshes.length).toBeGreaterThan(1);
      const [t, n] = [new Vector3(), new Vector3()];
      for (const mesh of meshes) {
        const at = mesh.geometry.getAttribute(STRAND_ATTR);
        expect(at, mesh.name).toBeDefined();
        let good = 0;
        for (let i = 0; i < at.count; i++) {
          t.fromBufferAttribute(at, i);
          n.fromBufferAttribute(mesh.geometry.getAttribute('normal'), i);
          expect(Number.isFinite(t.x + t.y + t.z)).toBe(true);
          if (Math.abs(t.length() - 1) < 1e-3 && Math.abs(t.dot(n)) < 0.02) good++;
        }
        expect(good / at.count, mesh.name).toBeGreaterThan(0.95);
      }
    } finally {
      rig.dispose();
    }
  });

  it('is left out for stubble and for drawn styles', () => {
    for (const [style, look] of [
      ['editorial-realism', { hairBack: 'buzz' }],
      ['soft-anime-cel', { hairBack: 'mid-back', hairBangs: 'curtain' }],
    ] as const) {
      const { rig, meshes } = hair(style, look);
      expect(meshes.length).toBeGreaterThan(0);
      for (const mesh of meshes) expect(mesh.geometry.getAttribute(STRAND_ATTR), `${style} ${mesh.name}`).toBeUndefined();
      rig.dispose();
    }
  });
});
