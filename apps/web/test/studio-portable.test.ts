import { describe, expect, it, vi } from 'vitest';
import { appearancePreset } from '../src/lib/studio/appearance';
import { characterRegistry } from '../src/lib/studio/character';
import { StudioDocument } from '../src/lib/studio/document';
import { Registry, type Definition } from '../src/lib/studio/registry';
import { garmentHandles } from '@lifesim/bundled';

const part: Definition = {
  owner: 'fixture',
  id: 'fixture:part',
  category: 'Fit',
  label: 'Sample',
  default: 'worn',
  garment: 'fabric',
  type: 'string',
  options: ['worn', 'removed'].map((id) => ({ id, label: id })),
};
describe('portable appearance and fit', () => {
  it.each([{ private: true }, { serialize: false }, { preset: false }, { level: 'developer' as const }])(
    'omits a selected garment and owner with %o',
    (rule) => {
      const registry = new Registry();
      registry.register({ ...part, ...rule });
      const value = vi.fn(() => 'worn');
      for (const initial of [{}, { [part.id]: 'removed' }]) {
        const doc = new StudioDocument(registry, initial);
        try {
          for (const ids of [undefined, [part.id]])
            expect(appearancePreset({ doc, value }, ids)).toEqual({ format: 'lifesim.studio', version: 1, values: {}, versions: {}, requires: [] });
        } finally {
          doc.dispose();
        }
      }
      expect(value).not.toHaveBeenCalled();
    },
  );
  it('retains selected public effective values, versions, and zero settings without prescribing other looks', () => {
    const registry = characterRegistry([]);
    registry.register({ ...part, version: 2 });
    const doc = new StudioDocument(registry, { 'lifesim.look.fingernails': 'ivory', 'lifesim.look.frameBlendPct': -38 });
    const hand = 'lifesim.look.' + garmentHandles[0]!.key;
    const value = (id: string) => (id === part.id ? 'worn' : id === 'lifesim.look.heightPct' ? 95 : 0);
    try {
      const p = appearancePreset({ doc, value }, [part.id, hand, 'lifesim.look.frameBlendPct', 'lifesim.look.heightPct', 'missing:unknown']);
      expect(p.requires).toEqual(['fixture', 'lifesim']);
      expect(p.values).toEqual({ [part.id]: 'worn', [hand]: 0, 'lifesim.look.frameBlendPct': -38, 'lifesim.look.heightPct': 95 });
      expect(p.versions[part.id]).toBe(2);
      expect(doc.inspect(p).missing).toEqual([]);
      doc.set(part.id, 'removed');
      expect(appearancePreset({ doc, value }, [part.id]).values[part.id]).toBe('removed');
      expect(appearancePreset({ doc, value }, []).values).toEqual({});
    } finally {
      doc.dispose();
    }
  });
});

import type { PlayerSpec } from '@lifesim/engine';
import { initialProfile, wizardCard, displayFor } from '../src/lib/studio/wizard-profile';

describe('local character choices and optional downloads', () => {
  const local = {
    genderIdentity: 'custom',
    customGenderLabel: 'example',
    pronounDisplay: 'xe/xem',
    bodyFrame: 'masculine',
    chestTrait: 'subtle',
    reproductiveAnatomy: 'none-custom',
    menstruates: false,
    voicePitch: 'high',
    facialHair: 'full',
    startingCycleMode: 'off',
    startingDiabetesMode: 'none',
    customAnatomy: { 'example:key': false, 'example:size': 0, 'example:text': 'local' },
  };
  const player: PlayerSpec = {
    name: 'Lee',
    age: 34,
    pronouns: 'they',
    identityAnatomy: local,
    startingConditions: ['test-only'],
    visualLook: { frameBlendPct: '29' },
    bio: 'note A',
    quirks: ['private'],
    voiceNote: 'note B',
    appearanceNote: 'note C',
    portrait: 'data:image/png;base64,AAAA',
  };

  it.each(['she', 'he', 'they'] as const)('respects every supplied setting independently of %s', (pronouns) => {
    const result = initialProfile({ ...player, pronouns });
    expect(result).toMatchObject({ ...local, explicitDisplay: true });
    expect(result.customAnatomy).not.toBe(local.customAnatomy);
    expect(initialProfile({ ...player, pronouns, identityAnatomy: { pronounDisplay: ' ' } })).toMatchObject({
      pronounDisplay: displayFor(pronouns),
      explicitDisplay: false,
    });
  });
  it('rejects malformed values individually, and leaves other choices intact', () => {
    const result = initialProfile({
      ...player,
      identityAnatomy: { ...local, genderIdentity: 'missing', voicePitch: 3, customAnatomy: { a: NaN, b: {}, c: null, d: 'ok', constructor: 0 } },
    });
    expect(result.genderIdentity).not.toBe('missing');
    expect(result.customAnatomy).toEqual({ d: 'ok' });
    expect(result.pronounDisplay).toBe('xe/xem');
    expect(result.bodyFrame).toBe('masculine');
    expect(result.facialHair).toBe('full');
  });
  it.each([
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ])('exports selected writing %s and portrait %s without private state', (writing, portrait) => {
    const file = wizardCard(player, { setting: 'fixture' }, writing, portrait);
    expect(file.setting).toBe('fixture');
    expect(file.player.visualLook).toEqual(player.visualLook);
    expect(file.player.portrait).toBe(portrait ? player.portrait : undefined);
    for (const key of ['quirks', 'bio', 'voiceNote', 'appearanceNote'] as const) expect(file.player[key]).toEqual(writing ? player[key] : undefined);
    expect(file.player.identityAnatomy).toBeUndefined();
    expect(file.player.startingConditions).toBeUndefined();
    expect(player.identityAnatomy).toEqual(local);
    expect(player.bio).toBe('note A');
  });
});
