import { expect, it } from 'vitest';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { evaluateUniversalHuman, resolveStyleProfile } from '../src/lib/rig3d';

const render = resolveArtStyle('soft-anime-cel').render;
// Front-most midline depth in mm ahead of the eyes, at heights measured in
// eye-to-lip drops (positive above the eyes).
function profile(speciesModel: 'anthro-equine' | 'human') {
  const pal = rigPaletteFromVisualSpec({ speciesModel }, { age: 24, dressState: 'clothed' });
  const ev = evaluateUniversalHuman(pal, render, resolveStyleProfile(render));
  const eye = ev.eyeCenterL.clone().lerp(ev.eyeCenterR, 0.5);
  const lipY = ev.bodyPos[ev.asset.lipRings[0]![0]! * 3 + 1]!;
  return [0.9, 0.6, 0.3, 0, -0.3, -0.6].map((level) => {
    let best = -Infinity;
    for (const s of new Set(Array.from(ev.asset.headSrc))) {
      const i = s * 3;
      const y = (ev.bodyPos[i + 1]! - eye.y) / (eye.y - lipY);
      if (Math.abs(ev.bodyPos[i]! - eye.x) < 0.004 && Math.abs(y - level) < 0.06) best = Math.max(best, ev.bodyPos[i + 2]! - eye.z);
    }
    return best * 1000;
  });
}

it('a horse face runs in one line from brow to muzzle, with no step below the eyes', () => {
  const horse = profile('anthro-equine');
  // Rises the whole way down.
  for (let k = 1; k < horse.length; k++) expect(horse[k]!).toBeGreaterThan(horse[k - 1]!);
  // Close to the straight line from brow to muzzle between the eyes and below.
  const line = (k: number) => horse[0]! + ((horse[5]! - horse[0]!) * k) / 5;
  for (const k of [2, 3, 4]) expect(Math.abs(horse[k]! - line(k))).toBeLessThan(22);
  // A human face keeps its brow and nose.
  const human = profile('human');
  expect(human[3]!).toBeLessThan(horse[3]! - 20);
});
