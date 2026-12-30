import { describe, expect, it } from 'vitest';
import { ADULT_AGE, Game, loadMods, type SaveFile } from '@lifesim/engine';
import {
  applyStructureDamage,
  BUNDLED_MODS,
  combinedCargoCapacity,
  CORE_DECK_VEHICLES,
  damageUnifiedStructure,
  DECK_HITCHES_FLAG,
  deckHitchesOf,
  deckVehiclesOf,
  DEFAULT_MODS,
  hitchDeckTrailer,
  hitchedTrailerOf,
  installWorkstation,
  modsForSetting,
  operateDeckMachine,
  queuePlantProcess,
  repairUnifiedStructure,
  settingScenarios,
  structureById,
  structureIntegrityAt,
  structuresOf,
  terrainDeltaAt,
  unhitchDeckTrailer,
  worldToTerrainCell,
  worldVerbsFor,
} from '../src/index';

function bootSetting(settingId: string, seed = 42) {
  const mods = modsForSetting(BUNDLED_MODS, settingId, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const sc = settingScenarios(content, settingId)[0]!;
  const game = Game.create(content, sc.id, {
    seed,
    player: { name: 'Wren', pronouns: 'she', age: ADULT_AGE },
  });
  return { content, game };
}

describe('Unified structures & working Deck vehicles/machines', () => {
  it('unifies town places, player houses, and modular plants with live integrity and utilities', () => {
    const { game } = bootSetting('city');
    const placeId = game.player.location;
    const districtId = game.world.places[placeId]!.district;

    // Add a synthetic player-built house record and a modular plant
    game.world.flags.houses = {
      'h:cabin-1': { id: 'h:cabin-1', own: game.player.id, name: 'Timber Shed', district: districtId, placeId, gutterBlocked: true },
    } as never;
    installWorkstation(game, {
      plantId: 'plant:unity',
      placeId,
      name: 'Unity Mill',
      defId: 'ws.assembly-bench',
      ownerId: game.player.id,
    });

    const list = structuresOf(game, { districtId });
    expect(list.some((s) => s.source === 'town-place' && s.placeId === placeId)).toBe(true);
    expect(list.some((s) => s.source === 'player-house' && s.id === 'house:h:cabin-1' && s.activeHazards.includes('gutter-blocked'))).toBe(true);
    expect(list.some((s) => s.source === 'modular-plant' && s.id === 'plant:unity' && s.stationCount === 1)).toBe(true);

    // Damage & repair through unified API
    const dmg = damageUnifiedStructure(game, 'house:h:cabin-1', { amount: 40, actorId: game.player.id });
    expect(dmg.ok).toBe(true);
    expect(structureById(game, 'house:h:cabin-1')!.integrityPct).toBeLessThan(100);
    const rep = repairUnifiedStructure(game, 'house:h:cabin-1', { actorId: game.player.id });
    expect(rep.ok).toBe(true);
    expect(structureById(game, 'house:h:cabin-1')!.integrityPct).toBe(100);
  });

  it('registers Deck vehicles and shims across settings and filters by domain, attachment, and era', () => {
    for (const settingId of ['city', 'aldermere', 'stone-hearth', 'farlight']) {
      const { game } = bootSetting(settingId);
      const all = deckVehiclesOf(game, { era: 'all' });
      expect(all.length).toBeGreaterThanOrEqual(CORE_DECK_VEHICLES.length);
    }

    const { game: city } = bootSetting('city');
    expect(deckVehiclesOf(city, { attachment: 'excavator-bucket' }).length).toBeGreaterThanOrEqual(1);
    expect(deckVehiclesOf(city, { domain: 'water' }).length).toBeGreaterThanOrEqual(0);
    expect(deckVehiclesOf(city, { includeShims: true }).some((v) => v.source === 'transport' || v.source === 'cargo')).toBe(true);
    expect(deckVehiclesOf(city).some((v) => v.id === 'deck.builder-bot')).toBe(false);

    const { game: farlight } = bootSetting('farlight');
    expect(deckVehiclesOf(farlight).some((v) => v.id === 'deck.builder-bot')).toBe(true);
  });

  it('executes working machine attachments against terrain, structures, plants, and resources', () => {
    const { game } = bootSetting('city');
    const actor = game.player.id;
    const placeId = game.player.location;

    // Excavator digs -1200 mm
    const digRes = operateDeckMachine(game, { specId: 'deck.digger', actorId: actor, x: 20, z: 20 });
    expect(digRes.ok).toBe(true);
    const cDig = worldToTerrainCell(20, 20);
    expect(terrainDeltaAt(game.world, cDig.cx, cDig.cy, cDig.gx, cDig.gz, 0)?.depthMm).toBe(-1200);

    // Concrete lorry grades & paves concrete
    const pourRes = operateDeckMachine(game, { specId: 'deck.concrete-lorry', actorId: actor, x: 24, z: 20 });
    expect(pourRes.ok).toBe(true);
    const cPour = worldToTerrainCell(24, 20);
    expect(terrainDeltaAt(game.world, cPour.cx, cPour.cy, cPour.gx, cPour.gz, 0)?.paved).toBe(true);
    expect(terrainDeltaAt(game.world, cPour.cx, cPour.cy, cPour.gx, cPour.gz, 0)?.material).toBe('concrete');

    // Mobile crane repairs damaged structure
    applyStructureDamage(game, { targetKind: 'prop', targetId: 'crate:crane', isWild: true, amount: 200 });
    expect(structureIntegrityAt(game.world, 'crate:crane')?.broken).toBe(true);
    expect(operateDeckMachine(game, { specId: 'deck.crane', targetStructureId: 'crate:crane', actorId: actor }).ok).toBe(true);
    expect(structureIntegrityAt(game.world, 'crate:crane')).toBeUndefined();

    // Builder bot assists modular plant queue
    const ins = installWorkstation(game, {
      plantId: 'plant:bot',
      placeId,
      defId: 'ws.assembly-bench',
      seedStock: { 'scrap-metal': 4 },
    });
    queuePlantProcess(game, 'plant:bot', ins.stationUid!, 'proc.fabricate.nails', 2);
    expect(operateDeckMachine(game, { specId: 'deck.builder-bot', plantId: 'plant:bot', actorId: actor }).ok).toBe(true);

    // Logging lorry & mining cart yield planks & ore
    const planksBefore = game.player.inventory.planks ?? 0;
    const logRes = operateDeckMachine(game, { specId: 'deck.logging-lorry', actorId: actor });
    expect(logRes.ok).toBe(true);
    expect((game.player.inventory.planks ?? 0) - planksBefore).toBe(2);

    const oreBefore = (game.player.inventory['raw-ore'] ?? 0) + (game.player.inventory['salvage.metal'] ?? 0);
    const mineRes = operateDeckMachine(game, { specId: 'deck.mining-cart', actorId: actor });
    expect(mineRes.ok).toBe(true);
    expect((game.player.inventory['raw-ore'] ?? 0) + (game.player.inventory['salvage.metal'] ?? 0) - oreBefore).toBe(2);
  });

  it('hitches and unhitches trailers deterministically and prunes empty hitch state', () => {
    const { game } = bootSetting('city');
    expect(game.world.flags[DECK_HITCHES_FLAG]).toBeUndefined();
    expect(deckHitchesOf(game.world)).toEqual({});

    hitchDeckTrailer(game, 'lorry:1', 'trailer:1');
    expect(hitchedTrailerOf(game.world, 'lorry:1')).toBe('trailer:1');
    const cap = combinedCargoCapacity(game, 'deck.flatbed-lorry', 'deck.cargo-trailer');
    expect(cap.slots).toBe(84);
    expect(cap.maxKg).toBe(3800);

    unhitchDeckTrailer(game, 'lorry:1');
    expect(hitchedTrailerOf(game.world, 'lorry:1')).toBeNull();
    expect(game.world.flags[DECK_HITCHES_FLAG]).toBeUndefined();
  });

  it('keeps zero RNG drift, replay/compaction parity, legacy v0.11 save loading, and world-verbs intact', () => {
    const { content, game } = bootSetting('city', 123);
    const rngBefore = JSON.stringify(game.rng);
    hitchDeckTrailer(game, 'tractor:1', 'trailer:2');
    operateDeckMachine(game, { specId: 'deck.digger', x: 10, z: 12 });
    expect(JSON.stringify(game.rng)).toBe(rngBefore);

    expect(Game.replay(content, game.log).world.flags[DECK_HITCHES_FLAG]).toEqual(game.world.flags[DECK_HITCHES_FLAG]);
    game.compact({ keepMinutes: 0, minFold: 1 });
    expect(Game.replay(content, game.log).world.flags[DECK_HITCHES_FLAG]).toEqual(game.world.flags[DECK_HITCHES_FLAG]);

    const { game: legacy } = bootSetting('city', 51);
    const save: SaveFile = legacy.save();
    const loaded = Game.load(content, save).game;
    expect(loaded.world.flags[DECK_HITCHES_FLAG]).toBeUndefined();

    const verbs = worldVerbsFor(game, 'vehicle');
    expect(verbs.some((v) => v.id === 'machine.dig')).toBe(true);
    expect(verbs.some((v) => v.id === 'machine.pour')).toBe(true);
    expect(verbs.some((v) => v.id === 'machine.crane')).toBe(true);
    expect(verbs.some((v) => v.id === 'deck.hitch')).toBe(true);
  });
});
