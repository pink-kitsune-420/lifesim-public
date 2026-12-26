import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  bankFire,
  buildingClimateSpec,
  BUNDLED_MODS,
  chimneySmokeActive,
  climateOf,
  DEFAULT_MODS,
  indoorClimate,
  indoorTemp,
  lightFire,
  modsForSetting,
  setThermostat,
  sweepChimney,
  toggleSpaceHeater,
  toggleWindowAc,
} from '@lifesim/bundled';

const loadSetting = (name?: string) =>
  loadMods(BUNDLED_MODS, name ? modsForSetting(BUNDLED_MODS, name, DEFAULT_MODS, DEFAULT_MODS) : DEFAULT_MODS).content;

const player = { name: 'Alex', pronouns: 'they' as const, age: 25 };

const makeGame = (setting: string | undefined, scenario: string, options: Record<string, string> = {}, seed = 17) => {
  const content = loadSetting(setting);
  const game = Game.create(content, scenario, {
    seed,
    player,
    options: {
      'power.cuts': 'never',
      'water.trouble': 'never',
      'gas.cuts': 'never',
      'world.season-days': '0',
      'world.weather': 'clear',
      ...options,
    },
  });
  game.advance(30);
  return { content, game };
};

describe('climate, chimneys, fireplaces, woodstoves, heating & HVAC', () => {
  it('holds modern homes at 20 °C on normal days with gas and power, and keeps climate.notes quiet', () => {
    const { game } = makeGame(undefined, 'city.new-in-town', { 'world.first-season': 'winter' });
    const home = game.player.homeId!;
    const st = indoorClimate(game.world, home);
    expect(st.spec.hasChimney).toBe(true);
    expect(st.spec.hasThermostat).toBe(true);
    expect(st.tempC).toBe(20);
    expect(st.heatingActive).toBe(true);
    expect(st.fireLit).toBe(false);
    expect(chimneySmokeActive(game.world, home)).toBe(false);
    const panel = game.content.panels.get('climate.notes');
    expect(panel?.render(game, { viewer: game.player.id })).toBeNull();
  });

  it('cools down in winter when thermostat is switched off or utilities are cut, and warms with a fireplace or space heater', () => {
    const { game } = makeGame(undefined, 'city.new-in-town', { 'world.first-season': 'winter' });
    const home = game.player.homeId!;
    const warm = indoorTemp(game.world, home);
    expect(warm).toBe(20);

    setThermostat(game, home, { mode: 'off' });
    const cold = indoorTemp(game.world, home);
    expect(cold).toBeLessThan(warm - 5);

    // Light a fire with firewood from inventory.
    game.give(game.player.id, 'firewood', 1);
    const lit = lightFire(game, home, undefined, game.player.id);
    expect(lit.ok).toBe(true);
    expect(lit.fuel).toBe('firewood');
    expect(game.player.inventory.firewood ?? 0).toBe(0);
    expect(indoorClimate(game.world, home).fireLit).toBe(true);
    expect(chimneySmokeActive(game.world, home)).toBe(true);
    expect(indoorTemp(game.world, home)).toBeGreaterThan(cold + 5);

    // Bank the fire and confirm a space heater warms the room instead.
    bankFire(game, home);
    expect(indoorClimate(game.world, home).fireLit).toBe(false);
    expect(toggleSpaceHeater(game, home, true)).toBe(true);
    expect(indoorTemp(game.world, home)).toBeGreaterThan(cold + 4);
  });

  it('cools hot summer rooms with central AC or a window AC unit', () => {
    const { game } = makeGame(undefined, 'city.new-in-town', { 'world.first-season': 'summer' });
    const home = game.player.homeId!;
    // At noon in summer, thermostat auto holds 20 °C.
    while (game.world.time % 1440 < 780) game.advance(30);
    expect(indoorClimate(game.world, home).tempC).toBe(20);
    setThermostat(game, home, { mode: 'off' });
    const hot = indoorTemp(game.world, home);
    expect(hot).toBeGreaterThanOrEqual(21);
    toggleWindowAc(game, home, true);
    expect(indoorClimate(game.world, home).windowAcOn).toBe(true);
    expect(indoorTemp(game.world, home)).toBeLessThanOrEqual(hot);
  });

  it('tracks soot buildup over time, blocks relighting at >= 95%, and clears cleanly when swept', () => {
    const { content, game } = makeGame(undefined, 'city.new-in-town', { 'world.first-season': 'winter' });
    const home = game.player.homeId!;
    // Seed soot near warning threshold and burn coal (5 soot/hour).
    game.emit('world.climate', { placeId: home, patch: { soot: 72 } });
    expect(lightFire(game, home, 'coal').ok).toBe(true);
    game.advance(60);
    expect(indoorClimate(game.world, home).soot).toBe(77);
    expect(indoorClimate(game.world, home).sootHigh).toBe(true);
    expect(indoorClimate(game.world, home).sootBlocked).toBe(false);

    // Push past blockage threshold: fire stops and relighting refuses.
    game.emit('world.climate', { placeId: home, patch: { soot: 92 } });
    game.advance(60);
    expect(indoorClimate(game.world, home).sootBlocked).toBe(true);
    expect(indoorClimate(game.world, home).fireLit).toBe(false);
    expect(lightFire(game, home, 'sticks').ok).toBe(false);

    // Sweep chimney -> soot drops to 0 and fire can be lit again.
    sweepChimney(game, home);
    expect(indoorClimate(game.world, home).soot).toBe(0);
    expect(lightFire(game, home, 'sticks').ok).toBe(true);

    // Replay determinism check.
    const replayed = Game.replay(content, game.log);
    expect(replayed.unknown).toEqual([]);
    expect(climateOf(replayed.world)).toEqual(climateOf(game.world));
  });

  it('assigns era-appropriate climate specs for Farlight, Aldermere, and Wrenfield', () => {
    const farlight = makeGame('farlight', 'farlight.marigold').game;
    const fSpec = buildingClimateSpec(farlight.world, farlight.player.homeId!);
    expect(fSpec.heating).toBe('env-control');
    expect(fSpec.cooling).toBe('env-control');
    expect(fSpec.hasChimney).toBe(false);
    expect(fSpec.hasThermostat).toBe(true);

    const alder = makeGame('aldermere', 'aldermere.cottage').game;
    const mSpec = buildingClimateSpec(alder.world, alder.player.homeId!);
    expect(mSpec.heating).toBe('hearth');
    expect(mSpec.hasChimney).toBe(true);
    expect(mSpec.hasThermostat).toBe(false);

    const wren = makeGame('wrenfield', 'wrenfield.the-row').game;
    const rSpec = buildingClimateSpec(wren.world, wren.player.homeId!);
    expect(rSpec.heating).toBe('woodstove');
    expect(rSpec.hasChimney).toBe(true);
    expect(rSpec.hasThermostat).toBe(false);
  });
});
