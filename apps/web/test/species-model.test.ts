import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CHARACTER_SPECIES_OPTIONS, resolveArtStyle, rigPaletteFromVisualSpec, type CoatColorId, type SpeciesModelId } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';

describe('species & anthro character models', () => {
  it('mounts and disposes all 9 anatomy-neutral species models with finite geometry and coat palette sync', () => {
    const render = resolveArtStyle('semi-realistic-anime').render;
    const coatMap: Partial<Record<SpeciesModelId, CoatColorId>> = {
      'anthro-canine': 'silver-wolf',
      'anthro-feline': 'golden-tabby',
      'anthro-equine': 'chestnut-bay',
      'anthro-draconic': 'emerald-scale',
      'anthro-lagomorph': 'snow-white',
    };
    const countNodes = (root: THREE.Object3D, prefix: string) => {
      let n = 0;
      root.traverse((o) => {
        if (o.name.startsWith(prefix)) n++;
      });
      return n;
    };

    for (const opt of CHARACTER_SPECIES_OPTIONS.speciesModel) {
      const speciesModel = opt.id as SpeciesModelId;
      const coatColor = coatMap[speciesModel] ?? 'match-skin';
      const pal = rigPaletteFromVisualSpec(
        { speciesModel, coatColor, legStance: 'digitigrade', shoeLayer: 'removed' },
        { actorId: `species-${speciesModel}`, age: 24, dressState: 'basewear' },
      );
      if (coatColor !== 'match-skin') {
        const expectedSwatch = CHARACTER_SPECIES_OPTIONS.coatColor.find((c) => c.id === coatColor)?.swatch;
        expect(pal.skin).toBe(expectedSwatch);
      }
      const rig = buildProceduralAnimeRig(pal, render);
      try {
        rig.update(1 / 60, 0.25);
        const headCount = countNodes(rig.root, 'species_');
        if (speciesModel === 'human') {
          expect(countNodes(rig.root, 'species_muzzle_')).toBe(0);
          expect(countNodes(rig.root, 'species_tail_')).toBe(0);
        } else {
          expect(headCount).toBeGreaterThan(0);
          rig.root.traverse((obj) => {
            if (obj instanceof THREE.Mesh && obj.name.startsWith('species_')) {
              const pos = obj.geometry.getAttribute('position');
              for (let i = 0; i < pos.count; i++) {
                expect(Number.isFinite(pos.getX(i))).toBe(true);
                expect(Number.isFinite(pos.getY(i))).toBe(true);
                expect(Number.isFinite(pos.getZ(i))).toBe(true);
              }
            }
          });
        }
      } finally {
        rig.dispose();
      }
    }
  });
});
