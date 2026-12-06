import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { needWord } from '@lifesim/mod-core-life';
import { AXES } from '@lifesim/mod-social';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-1202: needs and feelings in words.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;

describe('in words', () => {
  it('every need and every relationship axis has words for every value', () => {
    const shown = content.stats.all().filter((s) => (s.kind === 'need' || s.kind === 'relation') && !s.hidden);
    expect(shown.length).toBeGreaterThanOrEqual(9);
    for (const s of shown)
      for (let v = s.min ?? 0; v <= (s.max ?? 100); v += 5) {
        const w = s.describe?.(v);
        expect(w, `${s.id} at ${v}`).toMatch(/^[a-z][a-z ]+$/);
      }
  });

  it('hunger reads as you would say it', () => {
    expect(needWord('need.food', 90)).toBe('full');
    expect(needWord('need.food', 25)).toBe('hungry');
    expect(needWord('need.food', 5)).toBe('starving');
    expect(needWord('need.energy', 20)).toBe('very tired');
    const g = Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
    g.relate('mara', 'player', { [AXES.affection]: 50 });
    expect(content.stats.get(AXES.affection)!.describe!(g.axis('mara', 'player', AXES.affection))).toBe('fond');
  });
});
