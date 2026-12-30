import { describe, expect, it } from 'vitest';
import { ADULT_AGE, Game, loadMods, type SaveFile } from '@lifesim/engine';
import {
  applyStructureDamage,
  BUNDLED_MODS,
  CORE_PROCESSES,
  CORE_WORKSTATIONS,
  DEFAULT_MODS,
  dispatchPlantFreight,
  dispatchesOf,
  ECONOMY_REALISM_OPTION,
  economyRealismOf,
  installWorkstation,
  LOGISTICS_FLAG,
  logisticsForWorld,
  modsForSetting,
  workshopPlantOf,
  PLANTS_FLAG,
  workshopPlantsOf,
  plantUtilityStatus,
  processesOf,
  queuePlantProcess,
  repairStructure,
  runProcessBatch,
  settingScenarios,
  tickPlantProduction,
  workstationsOf,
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

describe('Unified processes, modular workstations, era logistics & economy realism', () => {
  it('registers core processes, workstations, and automatic crafting/salvage shims across settings', () => {
    for (const settingId of ['city', 'aldermere', 'stone-hearth', 'farlight']) {
      const { game } = bootSetting(settingId);
      const procs = processesOf(game, { era: 'all' });
      const ws = workstationsOf(game, { era: 'all' });
      expect(procs.length).toBeGreaterThanOrEqual(CORE_PROCESSES.length);
      expect(ws.length).toBeGreaterThanOrEqual(CORE_WORKSTATIONS.length);
    }

    const { game } = bootSetting('city');
    const allProcs = processesOf(game, { era: 'all', includeShims: true });
    expect(allProcs.some((p) => p.id.startsWith('shim.craft.'))).toBe(true);
    expect(allProcs.some((p) => p.id.startsWith('shim.salvage.'))).toBe(true);
    expect(allProcs.some((p) => p.stage === 'extract')).toBe(true);
    expect(allProcs.some((p) => p.stage === 'refine')).toBe(true);
    expect(allProcs.some((p) => p.stage === 'fabricate')).toBe(true);
    expect(allProcs.some((p) => p.stage === 'reclaim')).toBe(true);
  });

  it('enforces exact mass conservation and halts utility-wired workstations during power cuts until repaired', () => {
    const { game } = bootSetting('city');
    const placeId = game.player.location;
    const districtId = game.world.places[placeId]!.district;

    // Install smelter with raw ore + coal buffer
    const ins = installWorkstation(game, {
      plantId: 'plant:foundry',
      placeId,
      name: 'Riverside Foundry',
      defId: 'ws.smelter',
      ownerId: game.player.id,
      seedStock: { 'iron-ingot': 4, 'coal-seam': 3 },
    });
    expect(ins.ok).toBe(true);
    expect(queuePlantProcess(game, 'plant:foundry', ins.stationUid!, 'proc.refine.steel', 2).ok).toBe(true);

    // Break district power pole -> power cut halts steel refining under Living
    const pole = applyStructureDamage(game, {
      targetKind: 'utility-pole',
      targetId: 'pole:plant-test',
      amount: 200,
      districtId,
      confirmedGuard: true,
    });
    expect(pole.utilityFault).toBe('power');
    expect(plantUtilityStatus(game, workshopPlantOf(game.world, 'plant:foundry')!).power).toBe(false);

    const halted = tickPlantProduction(game, 'plant:foundry', 120);
    expect(halted.batchesCompleted).toBe(0);
    expect(halted.haltedByUtility).toMatch(/power/i);
    expect(workshopPlantOf(game.world, 'plant:foundry')!.stock['iron-ingot']).toBe(4);

    // Repair power pole -> refining resumes with exact conservation
    repairStructure(game, 'pole:plant-test', { full: true });
    const resumed = tickPlantProduction(game, 'plant:foundry', 120);
    expect(resumed.batchesCompleted).toBe(2);
    const p = workshopPlantOf(game.world, 'plant:foundry')!;
    expect(p.stock['iron-ingot'] ?? 0).toBe(0);
    expect(p.stock['coal-seam'] ?? 0).toBe(1);
    expect(p.stock['steel-plate'] ?? 0).toBe(2);
  });

  it('supports Cozy / Living / Hardcore economy realism modes', () => {
    const { game } = bootSetting('city');
    const placeId = game.player.location;
    const districtId = game.world.places[placeId]!.district;

    expect(economyRealismOf(game)).toBe('living');
    const pool = { 'iron-ingot': 2, 'coal-seam': 1 };

    // Cause a power cut
    applyStructureDamage(game, {
      targetKind: 'utility-pole',
      targetId: 'pole:realism',
      amount: 200,
      districtId,
      confirmedGuard: true,
    });

    // Living & Hardcore halt without power
    expect(runProcessBatch(game, 'proc.refine.steel', { stockPool: pool, placeId, ventInstalled: true }).ok).toBe(false);
    game.setOption(ECONOMY_REALISM_OPTION, 'hardcore');
    expect(economyRealismOf(game)).toBe('hardcore');
    expect(runProcessBatch(game, 'proc.refine.steel', { stockPool: pool, placeId, ventInstalled: true }).ok).toBe(false);

    // Cozy softens utility outage while still conserving inputs strictly
    game.setOption(ECONOMY_REALISM_OPTION, 'cozy');
    expect(economyRealismOf(game)).toBe('cozy');
    const cozyRun = runProcessBatch(game, 'proc.refine.steel', { stockPool: pool, placeId, ventInstalled: true });
    expect(cozyRun.ok).toBe(true);
    expect(pool['iron-ingot']).toBe(0);
    expect(pool['coal-seam']).toBe(0);
  });

  it('scales logistics tiers by era and dispatches/delivers freight deterministically', () => {
    expect(logisticsForWorld(bootSetting('stone-hearth').game.world).tier).toBe('hand-basket');
    expect(logisticsForWorld(bootSetting('aldermere').game.world).tier).toBe('cart-wagon');
    expect(logisticsForWorld(bootSetting('city').game.world).tier).toBe('lorry-rail');
    expect(logisticsForWorld(bootSetting('farlight').game.world).tier).toBe('pipe-conveyor-bot');

    const { game } = bootSetting('city');
    const placeId = game.player.location;
    installWorkstation(game, {
      plantId: 'plant:ship',
      placeId,
      defId: 'ws.storage-rack',
      ownerId: game.player.id,
      seedStock: { planks: 5 },
    });
    const before = game.player.inventory.planks ?? 0;
    const disp = dispatchPlantFreight(game, { fromPlantId: 'plant:ship', toPlaceId: placeId, itemId: 'planks', qty: 3 });
    expect(disp.ok).toBe(true);
    expect(disp.dispatch?.tier).toBe('lorry-rail');
    expect(workshopPlantOf(game.world, 'plant:ship')!.stock.planks).toBe(2);
    expect(dispatchesOf(game.world).length).toBe(1);

    game.advance(300);
    expect(dispatchesOf(game.world)[0]?.delivered).toBe(true);
    expect((game.player.inventory.planks ?? 0) - before).toBe(3);
  });

  it('matches active-bubble vs macro batch parity, keeps zero RNG drift, replays/compacts cleanly, and loads v0.11 saves', () => {
    const a = bootSetting('city', 88);
    const b = bootSetting('city', 88);
    const rngBefore = JSON.stringify(a.game.rng);

    for (const { game } of [a, b]) {
      const ins = installWorkstation(game, {
        plantId: 'plant:parity',
        placeId: game.player.location,
        defId: 'ws.assembly-bench',
        ownerId: game.player.id,
        seedStock: { 'scrap-metal': 20 },
      });
      queuePlantProcess(game, 'plant:parity', ins.stationUid!, 'proc.fabricate.nails', 10);
    }

    // 12 x 30-min active ticks === 1 x 360-min macro tick
    for (let i = 0; i < 12; i++) tickPlantProduction(a.game, 'plant:parity', 30);
    tickPlantProduction(b.game, 'plant:parity', 360);
    expect(workshopPlantOf(a.game.world, 'plant:parity')!.stock).toEqual(workshopPlantOf(b.game.world, 'plant:parity')!.stock);
    expect(JSON.stringify(a.game.rng)).toBe(rngBefore);

    const replayed = Game.replay(a.content, a.game.log);
    expect(replayed.world.flags[PLANTS_FLAG]).toEqual(a.game.world.flags[PLANTS_FLAG]);
    a.game.compact({ keepMinutes: 0, minFold: 1 });
    expect(Game.replay(a.content, a.game.log).world.flags[PLANTS_FLAG]).toEqual(a.game.world.flags[PLANTS_FLAG]);

    // Legacy v0.11 save without plants/logistics loads cleanly
    const { game: legacy } = bootSetting('city', 91);
    const save: SaveFile = legacy.save();
    const loaded = Game.load(a.content, save).game;
    expect(workshopPlantsOf(loaded.world)).toEqual({});
    expect(loaded.world.flags[LOGISTICS_FLAG]).toBeUndefined();

    // WorldVerbs registered
    const verbs = worldVerbsFor(a.game, 'workshop');
    expect(verbs.some((v) => v.id === 'process.run')).toBe(true);
    expect(verbs.some((v) => v.id === 'plant.install')).toBe(true);
    expect(verbs.some((v) => v.id === 'logistics.dispatch')).toBe(true);
  });
});
