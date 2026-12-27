import { describe, expect, it } from 'vitest';
import { ADULT_AGE, Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS } from '@lifesim/bundled';
import { transportEraOf, vehicleAllowedInEra } from '../src/index';

function bootSetting(settingId: string) {
  const clashes = new Set(BUNDLED_MODS.find((m) => m.id === settingId)?.conflicts ?? []);
  const wanted = BUNDLED_MODS.filter(
    (m) => m.id === settingId || (!m.tags?.includes('setting') && !clashes.has(m.id) && m.id !== 'ai' && m.id !== 'ai-dialogue'),
  ).map((m) => m.id);
  const { content } = loadMods(BUNDLED_MODS, wanted);
  const scenario = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === settingId)!;
  return Game.create(content, scenario.id, {
    seed: 7,
    player: { name: 'Tester', pronouns: 'they', age: ADULT_AGE, bio: '', appearance: {} as never },
  });
}

describe('Era-gated vehicles across world kits', () => {
  it('resolves exact vehicle eras and blocks anachronisms in industrial, steampunk, solarpunk, and vintage packs', () => {
    const iron = bootSetting('ironbridge');
    const brass = bootSetting('brassworks');
    const sun = bootSetting('sunreach');
    const foundry = bootSetting('new-foundry');
    const city = bootSetting('city');

    expect(transportEraOf(iron)).toBe('industrial');
    expect(transportEraOf(brass)).toBe('steampunk');
    expect(transportEraOf(sun)).toBe('solarpunk');
    expect(transportEraOf(foundry)).toBe('vintage');
    expect(transportEraOf(city)).toBe('modern');

    expect(vehicleAllowedInEra(iron, { eras: ['industrial', 'steampunk'] })).toBe(true);
    expect(vehicleAllowedInEra(iron, { eras: ['steampunk', 'vintage', 'modern', 'solarpunk'] })).toBe(false);
    expect(vehicleAllowedInEra(iron, { eras: ['vintage', 'modern'] })).toBe(false);
    expect(vehicleAllowedInEra(sun, { eras: ['solarpunk', 'scifi'] })).toBe(true);
    expect(vehicleAllowedInEra(sun, { eras: ['vintage', 'modern'] })).toBe(false);
    expect(vehicleAllowedInEra(city, { eras: ['industrial', 'steampunk'] })).toBe(false);

    // Playable `train` travel mode is enabled on rail-era packs and unavailable in primitive/medieval worlds.
    const railEras = ['industrial', 'steampunk', 'vintage', 'modern', 'solarpunk', 'arcane'];
    expect(railEras.includes(transportEraOf(iron))).toBe(true);
    expect(railEras.includes(transportEraOf(brass))).toBe(true);
    expect(railEras.includes(transportEraOf(sun))).toBe(true);
    expect(railEras.includes(transportEraOf(foundry))).toBe(true);
    expect(railEras.includes(transportEraOf(city))).toBe(true);
    expect(railEras.includes(transportEraOf(bootSetting('stone-hearth')))).toBe(false);
    expect(railEras.includes(transportEraOf(bootSetting('aldermere')))).toBe(false);
  });
});
