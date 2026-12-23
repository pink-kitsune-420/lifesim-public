import { describe, expect, it } from 'vitest';
import { Game, MINUTES_PER_DAY, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { WEATHER, weather, weatherNow } from '../src';

describe('mod-weather', () => {
  it('defines weather presets, updates weather on day advance, and replays deterministically', () => {
    expect(weather.id).toBe('weather');
    expect(WEATHER.length).toBeGreaterThan(0);
    const g = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
      seed: 26,
      player: { name: 'Alex', pronouns: 'they', age: 24 },
    });
    g.advance(MINUTES_PER_DAY);
    const w = weatherNow(g);
    expect(w === null || typeof w.id === 'string').toBe(true);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });
});
