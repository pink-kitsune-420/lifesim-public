import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUILDING_BLUEPRINTS,
  BUNDLED_MODS,
  DEFAULT_MODS,
  ensureLaunchSystem,
  housesOf,
  missionOf,
  modsForSetting,
  newHouse,
  ROCKET_VEHICLES,
  settleHouse,
  wontDo,
  worldMapChunkDb,
} from '@lifesim/bundled';
import { houseLook } from '../src/lib/world/house-scene';
import { buildOutdoorChunk, OpenWorld } from '../src/lib/world/open-world';
import { rocketPadAssemblyParts } from '../src/lib/world/rocket-props';

const player = { name: 'Commander Kai', pronouns: 'they' as const, age: 32 };

const makeSettingGame = (setting: string, scenario: string, seed = 17) => {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const game = Game.create(content, scenario, {
    seed,
    player,
    options: { 'building.pace': 'quick', 'building.cost': 'free', 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never' },
  });
  game.emit('stats.set', { who: game.player.id, values: { money: 8000 } });
  return { content, game };
};

describe('per-ground outdoor rendering & staged rocket pads', () => {
  it('renders zero modern street props on lunar, martian, and fey chunks and zero Earth trees on lunar/martian', () => {
    const oak = makeSettingGame('oakridge', 'oakridge.ranch').game;
    ensureLaunchSystem(oak);
    const oakLayout = worldMapChunkDb.layout(oak.world);
    const forbiddenModern = new Set(['street-lamp', 'car', 'bin', 'bench']);
    const forbiddenFlora = new Set(['tree', 'oak', 'pine', 'birch', 'grass', 'flowers', 'bush']);

    for (const distId of ['luna-tranquility', 'ares-jezero']) {
      const tile = oakLayout.cities.get(distId)!;
      const outdoor = buildOutdoorChunk(worldMapChunkDb.getChunk(oak.world, tile.cx, tile.cy));
      expect(
        outdoor.objects.some((o) => forbiddenModern.has(o.kind)),
        distId,
      ).toBe(false);
      expect(
        outdoor.objects.some((o) => forbiddenFlora.has(o.kind)),
        distId,
      ).toBe(false);
      expect(outdoor.puddles).toEqual([]);
      expect(outdoor.wild).toEqual([]);
      expect((outdoor.surfaceLandmarks ?? []).length).toBeGreaterThanOrEqual(3);
    }

    const gf = makeSettingGame('glimmerfell', 'glimmerfell.cottage').game;
    const gfLayout = worldMapChunkDb.layout(gf.world);
    const feyTile = gfLayout.cities.get('feyspire-glade')!;
    const feyOutdoor = buildOutdoorChunk(worldMapChunkDb.getChunk(gf.world, feyTile.cx, feyTile.cy));
    expect(feyOutdoor.objects.some((o) => forbiddenModern.has(o.kind))).toBe(false);
    expect((feyOutdoor.surfaceLandmarks ?? []).length).toBeGreaterThanOrEqual(3);
  });

  it('generates distinct procedural PropPart[] stacks for all five ROCKET_VEHICLES across mission phases', () => {
    for (const v of ROCKET_VEHICLES) {
      const prep = rocketPadAssemblyParts({ vehicleId: v.id, phase: 'prep', role: 'origin', withGantry: true });
      const fueled = rocketPadAssemblyParts({ vehicleId: v.id, phase: 'fueled', role: 'origin', withGantry: true });
      const ascent = rocketPadAssemblyParts({ vehicleId: v.id, phase: 'ascent', role: 'origin', withGantry: true });
      const landed = rocketPadAssemblyParts({ vehicleId: v.id, phase: 'landed', role: 'destination', withGantry: false });

      expect(prep.length, `${v.id} prep`).toBeGreaterThan(8);
      expect(fueled.length, `${v.id} fueled`).toBeGreaterThan(prep.length);
      expect(ascent.length, `${v.id} ascent`).toBeGreaterThan(prep.length);
      expect(landed.length, `${v.id} landed`).toBeGreaterThan(4);

      const topPrep = Math.max(...prep.map((p) => p.y + p.h));
      const topAscent = Math.max(...ascent.map((p) => p.y + p.h));
      expect(topAscent, `${v.id} lifted during ascent`).toBeGreaterThan(topPrep);
    }
  });

  it('invalidates houseLook cache and updates rendered launch pad geometry through prep -> fueled -> ascent -> landed', () => {
    const { game } = makeSettingGame('oakridge', 'oakridge.ranch');
    ensureLaunchSystem(game);
    const bp = BUILDING_BLUEPRINTS.find((b) => b.id === 'bp.launch-pad')!;
    const draft = bp.build(game);
    expect(wontDo(game, draft)).toBeNull();

    const h = newHouse(game, game.player.id, { x: 40, z: 40, district: 'maple' }, draft);
    h.frame = { ...h.draft };
    h.draft = {};
    h.fittings = Object.fromEntries(Object.entries(h.fittings ?? {}).map(([k, v]) => [k, { ...v!, done: true }]));
    game.emit('building.house', { house: h });
    settleHouse(game, h.id);
    expect(housesOf(game.world)[h.id]?.buildingClass).toBe('launch-pad');

    const open = new OpenWorld(game.world);
    const look0 = houseLook(game.world, 0, 0);
    const chunk0 = open.chunk(0, 0);
    expect(chunk0.objects.some((o) => o.id.includes(':rocket-stack!'))).toBe(true);

    // prep
    expect(game.perform('spacecraft.launch-prep||lunar-lander~luna').ok).toBe(true);
    const lookPrep = houseLook(game.world, 0, 0);
    expect(lookPrep).not.toBe(look0);

    // fueled
    expect(game.perform('spacecraft.fuel-stage||').ok).toBe(true);
    const lookFueled = houseLook(game.world, 0, 0);
    expect(lookFueled).not.toBe(lookPrep);

    // ascent
    expect(game.perform('spacecraft.launch-mission||').ok).toBe(true);
    const lookAscent = houseLook(game.world, 0, 0);
    expect(lookAscent).not.toBe(lookFueled);

    // advance to orbit -> transfer -> landed on Luna
    expect(game.perform('spacecraft.advance-stage||').ok).toBe(true);
    expect(game.perform('spacecraft.advance-stage||').ok).toBe(true);
    expect(game.perform('spacecraft.advance-stage||').ok).toBe(true);
    expect(missionOf(game.world)?.phase).toBe('landed');

    const lookLanded = houseLook(game.world, 0, 0);
    expect(lookLanded).not.toBe(lookAscent);

    open.refresh();
    const lunaTile = worldMapChunkDb.layout(game.world).cities.get('luna-tranquility')!;
    const lunaChunk = open.chunk(lunaTile.cx, lunaTile.cy);
    expect(lunaChunk.objects.some((o) => o.id.includes(':launch-rocket:lunar-lander:landed:destination'))).toBe(true);
  });
});
