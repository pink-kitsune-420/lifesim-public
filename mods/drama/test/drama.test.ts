import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { EVENTS, candidates, tension } from '../src';

describe('mod-drama', () => {
  it('evaluates drama tension and candidate events with deterministic replay', () => {
    const g = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
      seed: 19,
      player: { name: 'Alex', pronouns: 'they', age: 24 },
    });
    expect(EVENTS.length).toBeGreaterThan(0);
    expect(['struggling', 'ordinary', 'thriving']).toContain(tension(g));
    expect(Array.isArray(candidates(g))).toBe(true);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });
});
