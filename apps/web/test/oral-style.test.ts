import { expect, it } from 'vitest';
import { rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';

function sample(style: 'natural' | 'exaggerated', fps: number) {
  const pal = rigPaletteFromVisualSpec({ motionStyle: style }, { age: 24, dressState: 'clothed' });
  const rig = buildProceduralAnimeRig(pal);
  try {
    const jaw = () => rig.getOralDebugMetrics!()!.jawOpen;
    const out: number[] = [];
    for (const action of ['chew', 'yawn', 'sip', 'blow'] as const) {
      let peak = 0;
      rig.setOralState!({ action, mode: 'rest', naturalRhythm: false, jawOpen: -1, lipOpen: -1 });
      rig.update(0, 0);
      for (let i = 1; i <= fps * (action === 'yawn' ? 3 : 1); i++) {
        // Reapplying the same partial update must not restart the cycle.
        rig.setOralState!({ action });
        rig.update(1 / fps, i / fps);
        peak = Math.max(peak, jaw());
      }
      out.push(peak);
    }
    rig.setOralState!({ action: 'chew', jawOpen: 0.41 });
    rig.update(0, 9);
    expect(jaw()).toBeCloseTo(0.41, 4);
    return out;
  } finally {
    rig.dispose();
  }
}
it('keeps oral motion distinct and close across frame rates', () => {
  const natural = sample('natural', 30);
  const bold = sample('exaggerated', 30);
  const fast = sample('exaggerated', 60);
  natural.forEach((v, i) => {
    expect(bold[i]!).toBeGreaterThan(v + 0.015);
    expect(Math.abs(fast[i]! - bold[i]!)).toBeLessThan(0.04);
  });
}, 30000);

it('releases a scheduled sip on action change and preserves explicit swallows', () => {
  const pal = rigPaletteFromVisualSpec({ motionStyle: 'natural' }, { age: 24, dressState: 'clothed' });
  const rig = buildProceduralAnimeRig(pal);
  try {
    const jaw = () => rig.getOralDebugMetrics!()!.jawOpen;
    rig.setOralState!({ action: 'sip', naturalRhythm: false, jawOpen: 0.5 });
    for (let i = 0; i < 70; i++) rig.update(1 / 60, i / 60);
    expect(jaw()).toBeCloseTo(0.08);
    rig.setOralState!({ action: 'chew' });
    expect(jaw()).toBeCloseTo(0.5);
    rig.setOralState!({ swallowTrigger: 1 });
    rig.setOralState!({ action: 'blow' });
    expect(jaw()).toBeCloseTo(0.08);
    for (let i = 70; i < 150; i++) rig.update(1 / 60, i / 60);
    expect(jaw()).toBeCloseTo(0.5);
  } finally {
    rig.dispose();
  }
});
