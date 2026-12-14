import { describe, expect, it } from 'vitest';
import { exportCharacterCard, parseCharacterCard } from '../src/catalog';
import type { PlayerSpec } from '../src/defs';

describe('character card serialization and validation', () => {
  it('round-trips a full character card with bio, quirks, stats, wardrobe, and sandbox flag', () => {
    const player: PlayerSpec = {
      name: 'Rowan',
      pronouns: 'they',
      age: 26,
      background: 'city.fresh-start',
      traits: ['curious', 'warm'],
      bio: 'Street photographer chasing golden-hour light.',
      quirks: ['night owl', 'always sketching'],
      appearance: { hair: 'curly-black', look: 'glasses' },
      appearanceNote: 'Wears a faded olive canvas jacket.',
      startingStats: { 'skill.charisma': 22, 'skill.computing': 18 },
      startingMoney: 1200,
      startingItems: { groceries: 3 },
      worn: { top: 'smart-shirt' },
      sandbox: true,
    };

    const card = exportCharacterCard(player, { setting: 'city', scenario: 'city.cafe-visit' });
    const parsed = parseCharacterCard(JSON.parse(JSON.stringify(card)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.card.setting).toBe('city');
    expect(parsed.card.player).toEqual(player);
  });

  it('projects a portable v1 card without reading private or unknown player fields', () => {
    const draft: PlayerSpec & { localTag: string } = {
      name: 'Example',
      age: 28,
      pronouns: 'they',
      visualLook: { frameBlendPct: '-36', fingernails: 'rose' },
      startingConditions: ['private-placeholder'],
      identityAnatomy: { pronounDisplay: 'private-placeholder', customAnatomy: { 'sample:axis': 99 } },
      localTag: 'private-placeholder',
    };
    const card = exportCharacterCard(draft);
    expect(Object.keys(card.player).sort()).toEqual(['age', 'name', 'pronouns', 'visualLook']);
    expect(JSON.stringify(card)).not.toContain('private-placeholder');
    expect(draft.identityAnatomy?.customAnatomy).toEqual({ 'sample:axis': 99 });
    draft.visualLook!.frameBlendPct = '51';
    expect(card.player.visualLook!.frameBlendPct).toBe('-36');
    const older = parseCharacterCard({ ...card, player: draft });
    expect(older.ok).toBe(true);
    if (older.ok) expect(older.card.player).toEqual({ ...card.player, visualLook: draft.visualLook });
    Object.defineProperty(draft, 'identityAnatomy', {
      enumerable: true,
      get() {
        throw new Error('Private getter');
      },
    });
    expect(() => exportCharacterCard(draft)).not.toThrow();
  });
  it('copies editable arrays and maps from a reactive draft into plain JSON data', () => {
    const traits = new Proxy(['curious'], {});
    const player: PlayerSpec = {
      name: 'Lee',
      age: 31,
      pronouns: 'he',
      traits,
      worn: new Proxy({ top: 'shirt' }, {}),
      startingStats: { language: 25 },
    };
    const card = exportCharacterCard(player);
    expect(structuredClone(card).player).toEqual({ ...player, traits: ['curious'], worn: { top: 'shirt' } });
    traits[0] = 'calm';
    expect(card.player.traits).toEqual(['curious']);
  });
  it('rejects malformed cards with clear error messages', () => {
    const bad = parseCharacterCard({ format: 'wrong', version: 2, player: { name: '', age: 12, pronouns: 'xe' } });
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.errors.length).toBeGreaterThanOrEqual(3);
  });
});
