import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, shortLabel } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// B-006: possessives of a person: never "fingers's look" for a stranger, never "her's look" under their name.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;

describe("B-006: someone's look, someone's number", () => {
  it('a stranger: the possessive pronoun, not a description with an apostrophe', () => {
    const g = Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
    g.advance(hm(10) - g.world.time);
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    const labels = g
      .options()
      .filter((o) => o.target === 'mara')
      .map((o) => o.label);
    expect(labels.filter((l) => /'s /.test(l))).toEqual([]);
    expect(labels).toContain('Compliment her look');
  });

  it('under their name, "Mara\'s" becomes "her", not "her\'s"', () => {
    expect(shortLabel("Compliment Mara Kovač's look", 'Mara Kovač', 'her', 'her')).toBe('Compliment her look');
    expect(shortLabel("Ask for Tomasz Lenz's number", 'Tomasz Lenz', 'him', 'his')).toBe('Ask for his number');
    expect(shortLabel('Hang out with Tomasz Lenz', 'Tomasz Lenz', 'him', 'his')).toBe('Hang out');
  });
});
