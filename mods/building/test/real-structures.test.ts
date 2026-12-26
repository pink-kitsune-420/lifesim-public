import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, settingScenarios } from '@lifesim/bundled';
import { MONEY } from '@lifesim/mod-core-life';
import {
  brigadeQuote,
  brigadeStyleFor,
  clearBuildingGutter,
  dispatchBrigadeToPlace,
  douseBuildingFire,
  FIRE_TOOLS,
  hasFireTool,
  igniteBuilding,
  incidentAt,
  repairBuildingDamage,
  stepBuildingIncidents,
} from '../src';

const start = (setting = 'city', seed = 19, options: Record<string, string> = {}) => {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const game = Game.create(content, settingScenarios(content, setting)[0]!.id, {
    seed,
    player: { name: 'Elena', pronouns: 'she', age: 29 },
    options: {
      'power.cuts': 'never',
      'water.trouble': 'never',
      'gas.cuts': 'never',
      'building.wear': 'realistic',
      'building.fire': 'on',
      'world.weather': 'clear',
      ...options,
    },
  });
  game.emit('stats.set', { who: game.player.id, values: { [MONEY]: 1000 } });
  return { content, game };
};

describe('Track 2 — unified building incidents, real triggers, fire tools & utility-coupled brigades', () => {
  it('registers era-matched fire tools and chooses brigade style by world kit/era', () => {
    const city = start('city').game;
    const ald = start('aldermere').game;
    const hi = start('highspire').game;
    const iron = start('ironbridge').game;
    const far = start('farlight').game;

    for (const t of FIRE_TOOLS) {
      expect(city.content.items.has(t.id)).toBe(true);
    }

    expect(brigadeStyleFor(city.world, 'oldtown')).toBe('fire-engine');
    expect(brigadeStyleFor(ald.world, 'market-ward')).toBe('bucket-cart');
    expect(brigadeStyleFor(hi.world, 'spireward')).toBe('arcane-ward');
    expect(brigadeStyleFor(iron.world)).toBe('steam-pumper');
    expect(brigadeStyleFor(far.world)).toBe('foam-rover');
  });

  it('respects building.fire=off and never silently ignites a sleeping player home', () => {
    const off = start('city', 5, { 'building.fire': 'off' }).game;
    const shop = Object.values(off.world.places).find((p) => p.public && !p.hidden && p.kind !== 'home')!;
    expect(igniteBuilding(off, shop.id, 'spark', 45)).toBe(false);

    const g = start('city', 5).game;
    const home = g.player.homeId!;
    g.emit('move', { who: g.player.id, to: home });
    g.world.characters[g.player.id]!.activity = {
      action: 'core-life.sleep',
      label: 'Sleeping',
      from: g.world.time,
      until: g.world.time + 120,
    };
    expect(igniteBuilding(g, home, 'lightning', 50)).toBe(false);
    expect(incidentAt(g.world, home)).toBeNull();
  });

  it('couples modern brigade ETA/fee to water mains & works law, suppresses fire, logs lore, and replays identically', () => {
    const { content, game } = start('city', 11);
    const cafe = game.world.places['oldtown.cafe']!;
    const rngBefore = game.rng.snapshot();

    // Well-kept streets + live mains -> fast 15 min ETA
    game.emit('government.civic-sync', {
      streets: {
        oldtown: {
          district: 'oldtown',
          areaId: 'city.linden',
          areaName: 'Linden City',
          works: 'well',
          order: 'fair',
          arms: 'fair',
          curfew: 'none',
          tradePacts: 0,
          marketFactor: 1,
          eraStyle: 'modern',
          updatedAt: game.world.time,
        },
      },
    });
    const qWell = brigadeQuote(game, cafe.id, cafe.district, false);
    expect(qWell.hydrant).toBe(true);
    expect(qWell.eta).toBe(15);
    expect(qWell.fee).toBe(15);

    // Dry mains -> onboard tank fallback (40 min, hydrant: false, higher fee)
    game.emit('flag.set', {
      key: 'taps',
      value: { dry: { oldtown: { why: 'burst main' } }, frozen: {}, foul: {}, backed: {}, placeBacked: {}, stopcockOff: {}, kept: {} },
    });
    const qDry = brigadeQuote(game, cafe.id, cafe.district, false);
    expect(qDry.hydrant).toBe(false);
    expect(qDry.eta).toBe(40);
    expect(qDry.fee).toBe(55);

    // Ignite, dispatch brigade, advance past ETA, verify suppression & cleanup
    expect(igniteBuilding(game, cafe.id, 'gas-leak', 48)).toBe(true);
    const disp = dispatchBrigadeToPlace(game, cafe.id, game.player.id);
    expect(disp.ok).toBe(true);
    expect(disp.hydrant).toBe(false);
    expect(incidentAt(game.world, cafe.id)?.brigade?.style).toBe('fire-engine');

    game.emit('time.advance', { to: game.world.time + 45 });
    stepBuildingIncidents(game);
    stepBuildingIncidents(game);
    expect(incidentAt(game.world, cafe.id)?.fire).toBeUndefined();
    expect(incidentAt(game.world, cafe.id)?.charred).toBeGreaterThan(0);

    // Repair clears charred damage and removes incident cleanly
    expect(repairBuildingDamage(game, cafe.id, game.player.id)).toBe(true);
    game.emit('time.advance', { to: game.world.time + 40 });
    stepBuildingIncidents(game);
    expect(incidentAt(game.world, cafe.id)).toBeNull();

    // Background ticks never touch game.rng
    expect(game.rng.snapshot()).toEqual(rngBefore);
    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });

  it('uses consumable frost-ward vial and reusable water bucket, logs Lore Codex, and clears blocked gutters', () => {
    const { content, game } = start('highspire', 13);
    const tavern = game.world.places['foundry.tavern']!;
    game.give(game.player.id, 'frost-ward-vial', 1);
    expect(hasFireTool(game, game.player.id)?.consumable).toBe(true);

    expect(igniteBuilding(game, tavern.id, 'chimney-soot', 52)).toBe(true);
    expect(douseBuildingFire(game, tavern.id, game.player.id)).toBe(true);
    expect(game.has(game.player.id, 'frost-ward-vial')).toBe(0);
    const lore = (game.world.flags.lore as { id: string }[] | undefined) ?? [];
    expect(lore.some((l) => l.id.startsWith(`fire-rescue:${tavern.id}:`))).toBe(true);

    // Clogged gutter clear
    game.emit('building.incident', {
      placeId: tavern.id,
      incident: { placeId: tavern.id, district: tavern.district, name: tavern.name, gutterBlocked: true, damp: 40 },
    });
    expect(clearBuildingGutter(game, tavern.id, game.player.id)).toBe(true);
    expect(incidentAt(game.world, tavern.id)?.gutterBlocked).toBeUndefined();
    expect(incidentAt(game.world, tavern.id)?.damp).toBe(20);

    // Water bucket stays reusable
    game.give(game.player.id, 'water-bucket', 1);
    expect(hasFireTool(game, game.player.id)?.consumable).toBe(false);
    expect(igniteBuilding(game, tavern.id, 'stove', 35)).toBe(true);
    expect(douseBuildingFire(game, tavern.id, game.player.id)).toBe(true);
    expect(game.has(game.player.id, 'water-bucket')).toBe(1);

    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });
});
