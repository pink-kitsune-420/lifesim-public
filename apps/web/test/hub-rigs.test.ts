import { describe, expect, it } from 'vitest';
import type { RigPalette } from '@lifesim/bundled';
import {
  applyProportionToPalette,
  attachProportionToPassport,
  defaultProportionConfig,
  formatProportionSummary,
  normalizeProportionConfig,
  presetDefaults,
  proportionFromPassportMeta,
} from '../src/lib/creator/proportion-presets';

describe('Step 7: Creator Hub proportion presets & passport parity', () => {
  it('clamps extreme and invalid custom proportions safely', () => {
    const extreme = normalizeProportionConfig({ preset: 'custom', headScale: 99, heightScale: -4, limbRatio: Number.NaN });
    expect(extreme.headScale).toBe(1.75);
    expect(extreme.heightScale).toBe(0.55);
    expect(extreme.limbRatio).toBe(1.0);

    const low = normalizeProportionConfig({ preset: 'custom', headScale: 0.1, heightScale: 4.5, limbRatio: 0.01 });
    expect(low.headScale).toBe(0.75);
    expect(low.heightScale).toBe(1.35);
    expect(low.limbRatio).toBe(0.65);
  });

  it('preserves dressState, age, speciesModel, and customAnatomy when applying extreme proportions', () => {
    const base = {
      skin: '#f1c9a5',
      hair: '#3a221d',
      top: '#3b82f6',
      bottom: '#1e293b',
      dressState: 'uncensored',
      age: 26,
      speciesModel: 'elf',
      customAnatomy: { sample: 'kept' },
    } as unknown as RigPalette;

    const chibi = applyProportionToPalette(base, presetDefaults('chibi-compact'));
    expect(chibi.headScale).toBeCloseTo(1.48, 2);
    expect(chibi.heightScale).toBeCloseTo(0.66, 2);
    expect(chibi.armScale).toBeCloseTo(0.76, 2);
    expect(chibi.legLenScale).toBeCloseTo(0.76, 2);
    expect(chibi.dressState).toBe('uncensored');
    expect(chibi.age).toBe(26);
    expect(chibi.speciesModel).toBe('elf');
    expect((chibi as unknown as { customAnatomy?: { sample: string } }).customAnatomy?.sample).toBe('kept');

    const tall = applyProportionToPalette(base, presetDefaults('heroic-tall'));
    expect(tall.heightScale).toBeCloseTo(1.12, 2);
    expect(tall.armScale).toBeCloseTo(1.08, 2);
  });

  it('round-trips proportions through passport metadata (nested creatorMeta & top-level)', () => {
    const orig = { name: 'Nova', age: 25, customTag: 'keep-me' };
    const cfg = presetDefaults('chibi-rounded');
    const attached = attachProportionToPassport(orig, cfg);
    expect(attached.proportion).toEqual(cfg);
    expect(attached.customTag).toBe('keep-me');
    expect('proportion' in orig).toBe(false);

    expect(proportionFromPassportMeta(attached)).toEqual(cfg);
    expect(proportionFromPassportMeta({ creatorMeta: { proportion: presetDefaults('heroic-tall') } })).toEqual(presetDefaults('heroic-tall'));
    expect(proportionFromPassportMeta(null)).toEqual(defaultProportionConfig());
  });

  it('formats readable proportion summaries for standard and chibi presets', () => {
    expect(formatProportionSummary(defaultProportionConfig())).toBe('Standard Anime · Head 1.00× · Height 1.00× · Limbs 1.00×');
    expect(formatProportionSummary(presetDefaults('chibi-compact'))).toBe('Chibi · Compact · Head 1.48× · Height 0.66× · Limbs 0.76×');
  });
});
