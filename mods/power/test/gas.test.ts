import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { gasCutAt, gasCutIn, gasEraOf, gasLampLit, gasLeakAt, gasLeakIn, hasGas, isGasShutOff } from '@lifesim/mod-core-life';
import { breakGasMain, gasNetOf, igniteGasLeak, mendGasLines, shutOffGas, startGasLeak } from '../src/index';

const player = { name: 'Wren', pronouns: 'she' as const, age: 27 };
const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const OPTIONS = { 'world.season-days': '0', 'world.first-season': 'summer', 'power.cuts': 'never', 'gas.cuts': 'never' };
const start = (scenario = 'city.new-in-town', options = {}) =>
  Game.create(content, scenario, { seed: 7, player, options: { ...OPTIONS, ...options } });
const home = (g: Game) => g.world.places[g.player.homeId!]!;

describe('piped gas networks, valves, leaks & hazards', () => {
  it('classifies gasEraOf across primitive/medieval, industrial, and modern tech ages', () => {
    const g = start();
    expect(gasEraOf(g.world)).toBe('natural-gas');
    g.world.flags.techAge = 'steam' as never;
    expect(gasEraOf(g.world)).toBe('coal-gas');
    g.world.flags.techAge = 'electric' as never;
    expect(gasEraOf(g.world)).toBe('coal-gas');
    g.world.flags.techAge = 'medieval' as never;
    expect(gasEraOf(g.world)).toBe('none');
    g.world.flags.techAge = 'digital' as never;
    expect(gasEraOf(g.world)).toBe('natural-gas');
  });

  it('registers town gas networks in Linden City and Harrow Bay', () => {
    const city = start('city.new-in-town');
    expect(gasNetOf(city.world, home(city).district)?.id).toBe('linden-gas');
    expect(hasGas(city.world, home(city).id)).toBe(true);
    expect(gasLampLit(city.world, home(city).district)).toBe(true);

    const townContent = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'town', DEFAULT_MODS, DEFAULT_MODS)).content;
    const town = Game.create(townContent, 'town.cottage', { seed: 7, player, options: OPTIONS });
    expect(gasNetOf(town.world, home(town).district)?.id).toBe('harrow-gas');
    expect(hasGas(town.world, home(town).id)).toBe(true);
  });

  it('breakGasMain cuts district gas and blocks cooking until mended', () => {
    const g = start();
    const d = home(g).district;
    breakGasMain(g, d, 'frost', { hours: 6 });
    expect(gasCutIn(g.world, d)).not.toBeNull();
    expect(gasCutAt(g.world, home(g).id)).not.toBeNull();
    expect(hasGas(g.world, home(g).id)).toBe(false);
    expect(gasLampLit(g.world, d)).toBe(false);

    const cook = g.options(g.player.id).find((o) => o.actionId === 'core-life.cook');
    if (cook) {
      expect(cook.enabled).toBe(false);
      expect(cook.reason).toMatch(/gas/i);
    }

    mendGasLines(g, [`gasmain:${d}`]);
    expect(hasGas(g.world, home(g).id)).toBe(true);
    expect(gasLampLit(g.world, d)).toBe(true);
  });

  it('handles active gas leaks, shutoff valves, reporting, fire-risk toggle & deterministic replay', () => {
    const g = start('city.new-in-town', { 'gas.fireRisk': 'on' });
    const d = home(g).district;
    const leak = startGasLeak(g, d, { severity: 'major', hours: 5 });
    expect(gasLeakIn(g.world, d)).not.toBeNull();
    expect(gasLeakAt(g.world, home(g).id)).not.toBeNull();

    const cook = g.options(g.player.id).find((o) => o.actionId === 'core-life.cook');
    if (cook) {
      expect(cook.enabled).toBe(false);
      expect(cook.reason).toMatch(/rotten eggs|gas leak/i);
    }

    const report = g.options(g.player.id).find((o) => o.actionId === 'gas.report');
    expect(report?.enabled).toBe(true);
    if (report) g.perform(report.key);

    // Shutting off the district valve silences the leak and marks valve closed.
    shutOffGas(g, d, true);
    expect(isGasShutOff(g.world, d)).toBe(true);
    expect(gasLeakIn(g.world, d)).toBeNull();
    expect(hasGas(g.world, home(g).id)).toBe(false);

    // Reopening exposes the leak again; igniteGasLeak injures when fireRisk is 'on' and replays identically.
    shutOffGas(g, d, false);
    const beforeEnergy = g.stat(g.player.id, 'need.energy');
    expect(igniteGasLeak(g, g.player.id, leak.id)).toBe('burned');
    expect(g.stat(g.player.id, 'need.energy')).toBeLessThan(beforeEnergy);

    const replayed = Game.replay(content, g.log);
    expect(replayed.unknown).toEqual([]);
    expect(replayed.world.characters[g.player.id]!.stats['need.energy']).toBe(g.stat(g.player.id, 'need.energy'));
    expect(replayed.world.flags.gas).toEqual(g.world.flags.gas);

    // With fireRisk off, ignition stays safe.
    const safeGame = start('city.new-in-town', { 'gas.fireRisk': 'off' });
    const safeLeak = startGasLeak(safeGame, home(safeGame).district, { severity: 'major', hours: 4 });
    expect(igniteGasLeak(safeGame, safeGame.player.id, safeLeak.id)).toBe('safe');
  });
});
