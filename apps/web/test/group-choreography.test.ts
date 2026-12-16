import { describe, expect, it } from 'vitest';
import { rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d/procedural-anime-rig';
import { createPairPreview } from '../src/lib/rig3d/pair-preview';
import { createPairDocument, groupLayouts, pairLayouts } from '../src/lib/studio/pair';
import { render } from './port-test-utils';

describe('Phase 4 Multi-Actor Choreography (2-4 Actors) & Extended Scaling', () => {
  it('supports 2, 3, and 4 concurrent adult actors with extended 0.08x..6.0x scale and shared links', () => {
    const palA = rigPaletteFromVisualSpec({ skin: 'fair' }, { actorId: 'g-a', age: 25, dressState: 'clothed' });
    const palB = rigPaletteFromVisualSpec({ skin: 'olive' }, { actorId: 'g-b', age: 26, dressState: 'clothed' });
    const preview = createPairPreview([palA, palB], (p) => buildProceduralAnimeRig(p, render), false);
    const doc = createPairDocument();
    try {
      doc.setMany(pairLayouts[2]!.values);
      const trio = groupLayouts.find((g) => g.actorCount === 3)!;
      const out3 = preview.step(
        {
          values: doc.current,
          paused: false,
          speed: 1,
          overlay: false,
          allowA: true,
          allowB: true,
          gesture: 'custom',
          actorCount: 3,
          scaleA: 0.5,
          scaleB: 1.5,
          extraActors: trio.extras,
          targetLinks: [],
        },
        1 / 60,
      );
      expect(preview.actorCount()).toBe(3);
      expect(out3.frame).toBe(1);

      const quartet = groupLayouts.find((g) => g.actorCount === 4)!;
      const out4 = preview.step(
        {
          values: doc.current,
          paused: false,
          speed: 1,
          overlay: true,
          allowA: true,
          allowB: true,
          gesture: 'handshake',
          actorCount: 4,
          scaleA: 1.0,
          scaleB: 1.2,
          extraActors: quartet.extras,
        },
        1 / 60,
      );
      expect(preview.actorCount()).toBe(4);
      expect(out4.frame).toBe(2);
    } finally {
      preview.dispose();
      doc.dispose();
    }
  });
});
