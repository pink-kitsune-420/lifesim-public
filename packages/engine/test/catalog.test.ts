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

  it('rejects malformed cards with clear error messages', () => {
    const bad = parseCharacterCard({ format: 'wrong', version: 2, player: { name: '', age: 12, pronouns: 'xe' } });
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.errors.length).toBeGreaterThanOrEqual(3);
  });
});
