import { describe, expect, it } from 'vitest';
import { Game, loadMods, MINUTES_PER_DAY, type SettingsStore } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

const rainyDays = (climate: string | undefined, seed: number) => {
  const settings: SettingsStore = climate ? { weather: { climate } } : {};
  const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS, { settings });
  expect(content.problems).toEqual([]);
  const g = Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
  let rain = 0;
  for (let d = 0; d < 40; d++) {
    g.advance(MINUTES_PER_DAY);
    if ((g.world.flags.weather as { id: string }).id === 'rain') rain++;
  }
  return rain;
};

describe('weather climate setting', () => {
  it('is read in setup and changes how often it rains', () => {
    const wet = rainyDays('wet', 5) + rainyDays('wet', 6);
    const dry = rainyDays('dry', 5) + rainyDays('dry', 6);
    expect(wet).toBeGreaterThan(dry * 2);
  });

  it('a bad stored climate falls back to mild with a warning', () => {
    const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS, { settings: { weather: { climate: 'monsoon' } } });
    expect(content.settings('weather').climate).toBe('mild');
    expect(content.problems[0]).toMatchObject({ mod: 'weather', kind: 'bad-setting' });
  });
});
