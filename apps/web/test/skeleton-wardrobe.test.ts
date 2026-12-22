import { it, expect } from 'vitest';
import { rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { useAdultEdition, render } from './port-test-utils';

useAdultEdition('test.skeleton.wardrobe');
for (const boneWardrobe of ['outfit', 'bones'] as const)
  it('preserves the skeletal wardrobe choice across views for ' + boneWardrobe, () => {
    const spec = { speciesModel: 'skeleton', boneWardrobe } as const;
    const fabric = rigPaletteFromVisualSpec(spec, { age: 24, dressState: 'basewear' });
    for (const dressState of ['basewear', 'uncensored', 'clothed'] as const) {
      const pal = rigPaletteFromVisualSpec(spec, { age: 24, dressState });
      expect(pal.dressState).toBe(dressState);
      if (dressState === 'uncensored') {
        expect(pal.topAccent).toBe(fabric.topAccent);
        expect(pal.bottom).toBe(fabric.bottom);
        expect(pal.topAccent).not.toBe(pal.skinShade);
      }
      const rig = buildProceduralAnimeRig(pal, render);
      try {
        rig.update(1 / 60, 0);
        const seen = new Set<string>();
        rig.root.traverseVisible((m) => seen.add(m.name));
        expect(seen.has('anatomy_skeleton')).toBe(true);
        expect(seen.has('torso_skin')).toBe(false);
        expect(seen.has('underwear_bottom')).toBe(dressState !== 'clothed' && boneWardrobe === 'outfit');
        expect(seen.has('torso_clothing')).toBe(dressState === 'clothed' && boneWardrobe === 'outfit');
        expect(rig.getOrifices!()).toHaveLength(0);
      } finally {
        rig.dispose();
      }
    }
  });
it('keeps ordinary basewear and the age fallback when a stale bone setting is present', () => {
  for (const age of [16, 24]) {
    const pal = rigPaletteFromVisualSpec(
      { speciesModel: 'human', boneWardrobe: 'bones' },
      { age, dressState: age === 16 ? 'uncensored' : 'basewear' },
    );
    expect(pal.dressState).toBe('basewear');
    const rig = buildProceduralAnimeRig(pal, render);
    try {
      expect(rig.root.getObjectByName('underwear_bottom')!.visible).toBe(true);
    } finally {
      rig.dispose();
    }
  }
});
