import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { town } from '../src';

describe('mod-town', () => {
  it('loads Harrow Bay with quickStart, places, and replays deterministically', () => {
    const mods = DEFAULT_MODS.map((m) => (m === 'city' ? 'town' : m));
    const loaded = loadMods(BUNDLED_MODS, mods);
    expect(town.id).toBe('town');
    const scenarios = loaded.content.scenarios.all().filter((s) => s.id.startsWith('town.'));
    expect(scenarios.length).toBeGreaterThan(0);
    expect(scenarios.some((s) => !!s.quickStart)).toBe(true);
    const g = Game.create(loaded.content, scenarios[0]!.id, {
      seed: 15,
      player: { name: 'Alex', pronouns: 'they', age: 24 },
    });
    expect(Object.keys(g.world.places).length).toBeGreaterThan(3);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });
});
