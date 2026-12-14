import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { registerAnatomyExtension, unregisterAnatomyExtension, rigPaletteFromVisualSpec, isModApiCompatible } from '@lifesim/bundled';
import {
  registerRig3DAttachmentHook,
  unregisterRig3DAttachmentHook,
  buildProceduralAnimeRig,
  resolveMorphWeights,
  resolveStyleProfile,
} from '../src/lib/rig3d';
import { render } from './port-test-utils';

const id = 'example.companion';
const frame = id + ':frame';
const size = id + ':size';
const shape = id + ':ears';
const weights = (values: Record<string, number>) =>
  resolveMorphWeights(rigPaletteFromVisualSpec({ chestStyle: 'flat' }, { age: 28, customAnatomy: values }), render, resolveStyleProfile(render));
describe('optional body mod', () => {
  it('loads as a preloaded script, overrides only saved controls and follows poses until disposal', () => {
    const initial = weights({});
    const api = { registerAnatomyExtension, registerRig3DAttachmentHook, isModApiCompatible };
    const hooks: ((apiArg: typeof api) => void)[] = [];
    runInNewContext(readFileSync(new URL('../../../examples/body-mods/companion.js', import.meta.url), 'utf8'), {
      __LIFESIM_PRELOADED_ADDONS__: hooks,
    });
    try {
      hooks[0]!(api);
      expect(weights({})).toEqual(initial);
      expect(weights({ frame: 100, [frame]: NaN })).toEqual(initial);
      expect(weights({ [frame]: 125 })).toEqual({ ...initial, gender_female: 1 });
      const tail = buildProceduralAnimeRig(rigPaletteFromVisualSpec({}, { age: 28, customAnatomy: { [id + ':tail']: 'brush' } }), render);
      const root = tail.root.getObjectByName(id + '.tail.0');
      try {
        expect(root?.parent?.name).toBe('hips');
        const tip = tail.root.getObjectByName(id + '.tail.8')!;
        const start = tip.rotation.x;
        expect(tail.setCustomAnatomy!({ [id + ':tail']: 'brush', [id + ':curl']: 85 })).toBe(true);
        tail.update(1 / 60, 1);
        expect(tip.rotation.x).toBeGreaterThan(start);
        expect(tip.rotation.x).toBeCloseTo(0.2125);
      } finally {
        tail.dispose();
      }
      expect(root?.parent).toBeNull();
      for (const ears of ['cat', 'dog']) {
        const customAnatomy = { [shape]: ears, [frame]: 10 };
        const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({}, { age: 28, customAnatomy }), render);
        const group = rig.root.getObjectByName(id);
        try {
          expect(group?.parent?.name).toBe('head');
          expect(group?.children).toHaveLength(2);
          expect(rig.setCustomAnatomy!({ ...customAnatomy, [size]: 130 })).toBe(true);
          rig.update(1 / 60, 0);
          expect(group?.children[0]?.scale.x).toBeCloseTo(1.3);
          expect(rig.setCustomAnatomy!({ ...customAnatomy, [frame]: 80 })).toBe(false);
        } finally {
          rig.dispose();
        }
        expect(group?.parent).toBeNull();
      }
    } finally {
      unregisterRig3DAttachmentHook(id);
      unregisterAnatomyExtension(id);
    }
    expect(weights({ [frame]: 100 })).toEqual(initial);
  });
});
