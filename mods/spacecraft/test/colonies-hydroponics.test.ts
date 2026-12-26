import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUILDING_BLUEPRINTS,
  BUNDLED_MODS,
  DEFAULT_MODS,
  housesOf,
  modsForSetting,
  newHouse,
  settleHouse,
  triggerHabitatBreach,
  wontDo,
} from '@lifesim/bundled';
import { groundAt } from '@lifesim/mod-core-life';
import { canHarvestHydroponics, colonyDigestsOf, colonyPantryOf, colonyReportsOf, ensureLaunchSystem, isruReserveOf, tickColonies } from '../src';

const player = { name: 'Elena Vance', pronouns: 'she' as const, age: 29 };

const makeGame = (setting: string | undefined, scenario: string, seed = 77) => {
  const mods = setting ? modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS) : DEFAULT_MODS;
  const { content } = loadMods(BUNDLED_MODS, mods);
  const game = Game.create(content, scenario, {
    seed,
    player,
    options: { 'building.pace': 'quick', 'building.cost': 'free', 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never' },
  });
  game.emit('stats.set', { who: game.player.id, values: { money: 5000 } });
  return { content, game };
};

const finishDome = (game: Game, district: string, x = 80, z = 40) => {
  const bp = BUILDING_BLUEPRINTS.find((b) => b.id === 'bp.habitat-dome')!;
  const draft = bp.build(game);
  expect(wontDo(game, draft)).toBeNull();
  const h = newHouse(game, game.player.id, { x, z, district }, draft);
  h.frame = { ...h.draft };
  h.draft = {};
  h.fittings = Object.fromEntries(Object.entries(h.fittings ?? {}).map(([k, v]) => [k, { ...v!, done: true }]));
  game.emit('building.house', { house: h });
  settleHouse(game, h.id);
  return housesOf(game.world)[h.id]!;
};

describe('hydroponic grow bays, moonlit ley-terrariums & autonomous daily colonies', () => {
  it('harvests off-world crops from completed habitat domes with daily cooldown', () => {
    const { content, game } = makeGame('oakridge', 'oakridge.ranch');
    expect(ensureLaunchSystem(game)).toBe(true);
    const dome = finishDome(game, 'luna-tranquility');
    game.emit('move', { who: game.player.id, to: dome.place! });

    expect(canHarvestHydroponics(game, 'luna')).toBe(true);
    expect(game.perform('spacecraft.harvest-hydroponics||').ok).toBe(true);
    const greens = game.player.inventory['hydro-greens'] ?? 0;
    const tubers = game.player.inventory['martian-tubers'] ?? 0;
    expect(greens + tubers).toBe(2);

    // Same-day re-harvest is blocked with a clear reason.
    expect(canHarvestHydroponics(game, 'luna')).toBe(false);
    const opt = game.options(game.player.id, { action: 'spacecraft.harvest-hydroponics' })[0]!;
    expect(opt.enabled).toBe(false);
    expect(opt.reason).toMatch(/tomorrow/i);

    // Next day allows harvesting again.
    game.advance(1440);
    expect(canHarvestHydroponics(game, 'luna')).toBe(true);
    expect(game.perform('spacecraft.harvest-hydroponics||').ok).toBe(true);

    const replayed = Game.replay(content, game.log);
    expect(replayed.world.flags.hydroHarvests).toEqual(game.world.flags.hydroHarvests);
  });

  it('harvests arcane moonberries / starlight herbs on Feyspire Glade when a dome exists', () => {
    const { game } = makeGame('glimmerfell', 'glimmerfell.cottage');
    const feyPlace = Object.values(game.world.places).find((p) => groundAt(game.world, p.id)?.kit === 'fey')!;
    const feyGround = groundAt(game.world, feyPlace.id)!;
    // Register a pressurized sanctum dome via builtSpaceSites for arcane colony testing.
    game.emit('flag.set', {
      key: 'builtSpaceSites',
      value: {
        'fey-dome-1': {
          id: 'fey-dome-1',
          houseId: 'house-fey-dome',
          placeId: feyPlace.id,
          district: feyPlace.district,
          name: 'Moonlit Conservatory',
          kind: 'habitat-dome',
        },
      } as never,
    });
    game.emit('move', { who: game.player.id, to: feyPlace.id });
    expect(game.perform('spacecraft.harvest-hydroponics||').ok).toBe(true);
    const total = (game.player.inventory.moonberry ?? 0) + (game.player.inventory['starlight-herb'] ?? 0);
    expect(total).toBe(2);
    expect(colonyDigestsOf(game).some((d) => d.groundId === feyGround.id && d.arcane)).toBe(true);
  });

  it('trickles ISRU & pantry crops daily and auto-patches dome breaches when engineer has a stocked patch', () => {
    const { content, game } = makeGame('oakridge', 'oakridge.ranch');
    expect(ensureLaunchSystem(game)).toBe(true);
    const dome = finishDome(game, 'luna-tranquility');
    const npc = Object.values(game.world.characters).find((c) => !c.isPlayer && !c.flags.dead)!;

    game.emit('spacecraft.colonist-settle', {
      resident: {
        charId: npc.id,
        groundId: 'luna',
        houseId: dome.id,
        placeId: dome.place!,
        role: 'engineer',
        settledAt: game.world.time,
        originHomeId: npc.homeId ?? null,
      },
    });
    game.emit('move', { who: game.player.id, to: dome.place! });

    // Stock a hull patch into the colony pantry.
    game.give(game.player.id, 'hull-patch', 1);
    expect(game.perform('spacecraft.stock-pantry-patch||').ok).toBe(true);
    expect(colonyPantryOf(game.world, 'luna')['hull-patch']).toBe(1);

    // Trigger a micrometeoroid breach on the dome.
    expect(triggerHabitatBreach(game, dome.id, 'micrometeoroid')).toBe(true);
    expect(housesOf(game.world)[dome.id]!.breach).toBeDefined();
    expect(game.world.places[dome.place!]!.tags).toContain('depressurized');

    // Advance 1 day and run daily colony tick.
    const isruBefore = isruReserveOf(game.world, 'luna');
    game.advance(1440);
    tickColonies(game);

    expect(isruReserveOf(game.world, 'luna')).toBe(isruBefore + 15);
    expect(colonyReportsOf(game.world).luna?.breachPatched).toBe(dome.name);
    expect(colonyPantryOf(game.world, 'luna')['hull-patch'] ?? 0).toBe(0);
    expect(housesOf(game.world)[dome.id]!.breach).toBeUndefined();
    expect(game.world.places[dome.place!]!.tags).toContain('pressurized');
    expect(game.world.places[dome.place!]!.tags).not.toContain('depressurized');

    // Collect the fresh crop produced by the colonist.
    const digest = colonyDigestsOf(game).find((d) => d.groundId === 'luna')!;
    expect(digest.totalCrops).toBe(1);
    expect(game.perform('spacecraft.collect-pantry||').ok).toBe(true);
    expect(colonyDigestsOf(game).find((d) => d.groundId === 'luna')!.totalCrops).toBe(0);

    const replayed = Game.replay(content, game.log);
    expect(replayed.world.flags.colonyPantry).toEqual(game.world.flags.colonyPantry);
    expect(replayed.world.flags.colonyReports).toEqual(game.world.flags.colonyReports);
    expect(replayed.world.flags.isruReserves).toEqual(game.world.flags.isruReserves);
  });
});
