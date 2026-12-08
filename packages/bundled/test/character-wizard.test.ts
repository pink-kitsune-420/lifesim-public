import { describe, expect, it } from 'vitest';
import { loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, draftCharacterOffline, draftCharacterWithAI } from '../src';

describe('Character Wizard AI and offline drafting', () => {
  const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);

  it('drafts a coherent character offline matched to prompt keywords', () => {
    const res = draftCharacterOffline('She is a 29 year old bookish student with long red hair and glasses', content, 42);
    expect(res.source).toBe('offline');
    expect(res.player.pronouns).toBe('she');
    expect(res.player.age).toBe(29);
    expect(res.player.appearance?.hair).toBe('long-red');
    expect(res.player.appearance?.look).toBe('glasses');
    expect(res.player.traits).toContain('bookish');
    expect(res.player.bio?.length).toBeGreaterThan(10);
  });

  it('falls back cleanly to offline drafting when AI is disabled', async () => {
    const { content: noAi } = loadMods(
      BUNDLED_MODS,
      DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
    );
    const res = await draftCharacterWithAI('A friendly night-shift cook in Linden City', noAi);
    expect(res.source).toBe('offline');
    expect(res.player.name.length).toBeGreaterThan(0);
    expect(res.player.traits?.length).toBeGreaterThan(0);
  });
});
