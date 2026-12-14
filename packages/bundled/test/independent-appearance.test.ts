import { describe, it, expect } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { characterPromptFromVisualSpec, visualSpecFromCharacter } from '../src/procedural-art';
import { visualBibleOf } from '../src/visual-bible';
import { buildActivityRoutineCutscene } from '../src/cutscene-director';
import { BUNDLED_MODS, DEFAULT_MODS, characterRigPaletteOf } from '../src';

describe('a chosen appearance survives different personal language', () => {
  const { content } = loadMods(
    BUNDLED_MODS,
    DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
  );
  const look = visualSpecFromCharacter({
    id: 'figure',
    flags: { visualLook: { frameBlendPct: '21', facialHair: 'none', hairStyle: 'bun', fingernails: 'ivory', chestStyle: 'subtle' } },
  });
  const options = ['they', 'she', 'he'] as const;
  const games = options.map((pronouns) =>
    Game.create(content, 'city.new-in-town', { seed: 623, player: { name: 'Lee', age: 34, pronouns, visualLook: { ...look } } }),
  );
  it('keeps an explicit frame and finish during play', () => {
    for (const game of games) {
      const palette = characterRigPaletteOf(game);
      expect(palette.frameBlendPct).toBe(21);
      expect(palette.fingernails).toBe('ivory');
    }
  });
  it('does not turn a pronoun into an identity label in a portrait description', () => {
    const text = options.map((pronouns) => characterPromptFromVisualSpec(look, { age: 34, pronouns }));
    expect(new Set(text).size).toBe(1);
    expect(text[0]).toContain('34-year-old person');
    expect(characterPromptFromVisualSpec(look, { identityLabel: 'Example' })).toContain('(example)');
  });
  it('uses the same appearance in the cast description', () => {
    const text = games.map((g) => visualBibleOf(g, [g.player.id], false).characters[g.player.id]!.descriptor);
    expect(new Set(text).size).toBe(1);
    expect(text[0]).toContain('34-year-old person');
  });
  it('uses the same appearance in a clothed routine', () => {
    const text = games.map(
      (g) => buildActivityRoutineCutscene(g, { id: 'fixture', category: 'hobby', title: 'Reading' }, { dressState: 'clothed' }).beats[0]!.prompt,
    );
    expect(new Set(text).size).toBe(1);
    expect(text[0]).toContain('34-year-old person');
  });
});
