import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { RENT, city, flatmateOf } from '../src';

describe('mod-city', () => {
  it('loads Linden City with quickStart, places, rent, and replays deterministically', () => {
    const loaded = loadMods(BUNDLED_MODS, DEFAULT_MODS);
    expect(city.id).toBe('city');
    expect(RENT).toBeGreaterThan(0);
    const g = Game.create(loaded.content, 'city.new-in-town', {
      seed: 14,
      player: { name: 'Alex', pronouns: 'they', age: 24 },
    });
    expect(Object.keys(g.world.places).length).toBeGreaterThan(5);
    const scenarios = loaded.content.scenarios.all().filter((s) => s.id.startsWith('city.'));
    expect(scenarios.length).toBeGreaterThan(0);
    expect(scenarios.some((s) => !!s.quickStart)).toBe(true);
    const fm = flatmateOf(g);
    expect(fm === null || typeof fm.id === 'string').toBe(true);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });
});
