import { describe, expect, it } from 'vitest';
import { ADULT_AGE, Game, loadMods, type SaveFile } from '@lifesim/engine';
import {
  assignJobRole,
  atlasTravelStateOf,
  BUNDLED_MODS,
  CORE_JOB_ROLES,
  createCustomJobRole,
  currentRegionOf,
  DEFAULT_MODS,
  deleteCustomJobRole,
  estimateRouteTrip,
  exportJobRolePack,
  jobRoleById,
  jobRolesOf,
  macroStateOf,
  modsForSetting,
  packToMod,
  regionChainForDistrict,
  routesFromRegion,
  runJobRoleShift,
  settingScenarios,
  stepLivingWorkforce,
  travelBetweenRegions,
  unassignJobRole,
  updateRegionMacro,
  workforceRosterOf,
  workforceStateOf,
  WORLD_ATLAS_TRAVEL_FLAG,
} from '../src/index';

function bootSetting(settingId: string, seed = 42, extraMods: readonly any[] = []) {
  const mods = modsForSetting(BUNDLED_MODS, settingId, DEFAULT_MODS);
  const allDefs = [...BUNDLED_MODS, ...extraMods];
  const { content } = loadMods(allDefs, [...mods, ...extraMods.map((m) => m.id)]);
  const sc = settingScenarios(content, settingId)[0]!;
  const game = Game.create(content, sc.id, {
    seed,
    player: { name: 'Wren', pronouns: 'she', age: ADULT_AGE },
  });
  return { content, game };
}

describe('Composable modular job roles, living NPC workforce & inter-city travel', () => {
  it('resolves CORE_JOB_ROLES and non-duplicating shims from work, industry, and building across eras', () => {
    const { game: city } = bootSetting('city');
    const allCity = jobRolesOf(city, { era: 'all' });
    for (const core of CORE_JOB_ROLES) {
      expect(allCity.some((r) => r.id === core.id)).toBe(true);
    }
    expect(allCity.some((r) => r.source === 'work-shim')).toBe(true);

    // Era filtering: utility-tech is industrial/modern/scifi only
    expect(jobRolesOf(city).some((r) => r.id === 'role.utility-tech')).toBe(true);
    const { game: alder } = bootSetting('aldermere');
    expect(jobRolesOf(alder).some((r) => r.id === 'role.utility-tech')).toBe(false);

    // Duck-typed industry business & building site shims
    city.world.flags.businesses = { businesses: { 'biz-1': { id: 'biz-1', name: 'Corner Bakery' } } } as never;
    city.world.flags.houses = { 'site-1': { id: 'site-1', name: 'Oak Cabin', done: false, progress: 0.4 } } as never;
    const withShims = jobRolesOf(city, { era: 'all' });
    expect(withShims.some((r) => r.id === 'biz:biz-1' && r.source === 'industry-shim')).toBe(true);
    expect(withShims.some((r) => r.id === 'site:site-1' && r.source === 'building-shim')).toBe(true);
  });

  it('runs shifts through the shared player/NPC runner across shift, freelance, and owner modes', () => {
    const { game } = bootSetting('city');
    const startMoney = game.stat(game.player.id, 'money');
    const startMaking = game.stat(game.player.id, 'skill.making');

    const rShift = runJobRoleShift(game, {
      actorId: game.player.id,
      roleId: 'role.workshop-smith',
      employmentMode: 'shift',
      playMode: 'hands-on',
    });
    expect(rShift.ok).toBe(true);
    expect(rShift.grossPay).toBeGreaterThan(0);
    expect(game.stat(game.player.id, 'money')).toBeGreaterThan(startMoney);
    expect(game.stat(game.player.id, 'skill.making')).toBeGreaterThan(startMaking);

    const rFree = runJobRoleShift(game, {
      actorId: game.player.id,
      roleId: 'role.quarry-miner',
      employmentMode: 'freelance',
      playMode: 'queued',
    });
    expect(rFree.ok).toBe(true);

    const rOwn = runJobRoleShift(game, {
      actorId: game.player.id,
      roleId: 'role.site-builder',
      employmentMode: 'owner',
      playMode: 'managed',
    });
    expect(rOwn.ok).toBe(true);
    expect(workforceStateOf(game.world).totalShiftsRun).toBe(3);
  });

  it('runs living NPC workforce deterministically with zero rng drift and zero events when empty', () => {
    const { game } = bootSetting('city');
    const logLenBefore = game.log.length;
    expect(stepLivingWorkforce(game)).toBe(false);
    expect(game.log.length).toBe(logLenBefore);

    const npc = Object.values(game.world.characters).find((c) => !c.isPlayer && (c.age ?? ADULT_AGE) >= ADULT_AGE)!;
    expect(npc).toBeTruthy();
    assignJobRole(game, npc.id, 'role.market-steward', {
      employmentMode: 'shift',
      playMode: 'managed',
      employerId: game.player.id,
      wagePerHour: 15,
    });
    expect(workforceRosterOf(game.world).length).toBe(1);

    const rngBefore = JSON.stringify(game.rng);
    expect(stepLivingWorkforce(game)).toBe(true);
    expect(JSON.stringify(game.rng)).toBe(rngBefore);

    unassignJobRole(game, npc.id);
    expect(workforceRosterOf(game.world).length).toBe(0);
  });

  it('round-trips custom composed roles via exportJobRolePack and packToMod', () => {
    const { game } = bootSetting('city');
    const created = createCustomJobRole(game, {
      title: 'Salvage Foreman',
      employmentModes: ['shift', 'freelance', 'owner'],
      playModes: ['hands-on', 'queued', 'managed'],
      tasks: [
        { id: 'scan', label: 'Scan site', verbId: 'interact.land', minutes: 25, skillId: 'skill.fitness' },
        { id: 'reclaim', label: 'Reclaim parts', verbId: 'interact.workshop', minutes: 45, skillId: 'skill.making' },
      ],
      wagePerHour: 26,
      freelancePay: 60,
    });
    expect(jobRoleById(game, created.id)?.title).toBe('Salvage Foreman');

    const packJson = exportJobRolePack(created, { packId: 'salvage-foreman-pack' });
    const parsed = packToMod(packJson);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const { game: fresh } = bootSetting('city', 99, [parsed.mod]);
    const imported = jobRolesOf(fresh).find((r) => r.title === 'Salvage Foreman');
    expect(imported).toBeTruthy();
    expect(imported!.wagePerHour).toBe(26);

    deleteCustomJobRole(game, created.id);
    expect(jobRoleById(game, created.id)).toBeUndefined();
  });

  it('handles inter-city travel, relocation, disrupted route guards, and Deck vehicle speedups', () => {
    const { game, content } = bootSetting('city');
    const startDistrict = game.world.places[game.player.location]!.district;
    const homeSettlement = regionChainForDistrict(game, startDistrict).at(-1)!;
    const routes = routesFromRegion(game, homeSettlement.id);
    expect(routes.length).toBeGreaterThan(0);

    const targetId = routes[0]!.from === homeSettlement.id ? routes[0]!.to : routes[0]!.from;
    const transitEst = estimateRouteTrip(game, homeSettlement.id, targetId);
    expect(transitEst.ok).toBe(true);
    expect(transitEst.fare).toBeGreaterThan(0);

    const vehEst = estimateRouteTrip(game, homeSettlement.id, targetId, { vehicleSpecId: 'deck.logging-lorry' });
    expect(vehEst.ok).toBe(true);
    expect(vehEst.fare).toBeLessThanOrEqual(transitEst.fare);

    // Ensure funds and travel + relocate
    game.emit('stats.set', { who: game.player.id, values: { money: 250 } });
    const supplyBefore = macroStateOf(game, targetId).stockpiles.goods;
    const rngBefore = JSON.stringify(game.rng);

    const trip = travelBetweenRegions(game, game.player.id, targetId, { relocate: true, advanceTime: false });
    expect(trip.ok).toBe(true);
    expect(trip.relocated).toBe(true);
    expect(JSON.stringify(game.rng)).toBe(rngBefore);
    expect(currentRegionOf(game)?.id).toBe(targetId);
    expect(atlasTravelStateOf(game.world).homeRegionId).toBe(targetId);
    expect(macroStateOf(game, targetId).stockpiles.goods).toBeGreaterThanOrEqual(supplyBefore);

    // Disrupted route guard
    updateRegionMacro(game, homeSettlement.id, { activeRouteIds: ['__none__'] });
    const blocked = estimateRouteTrip(game, homeSettlement.id, targetId);
    expect(blocked.ok).toBe(false);

    // Deterministic replay + compaction parity keeps persistent travel state intact
    const replayed = Game.replay(content, game.log);
    expect(replayed.world.flags[WORLD_ATLAS_TRAVEL_FLAG]).toEqual(game.world.flags[WORLD_ATLAS_TRAVEL_FLAG]);

    game.compact({ keepMinutes: 0, minFold: 1 });
    const save: SaveFile = game.save();
    const restored = Game.load(content, save).game;
    expect(restored.world.flags[WORLD_ATLAS_TRAVEL_FLAG]).toEqual(game.world.flags[WORLD_ATLAS_TRAVEL_FLAG]);
  });

  it('physically moves the character between playable settlements in multi-ground worlds (farlight)', () => {
    const { game } = bootSetting('farlight');
    const startDistrict = game.world.places[game.player.location]!.district;
    const origin = regionChainForDistrict(game, startDistrict).at(-1)!;
    const route = routesFromRegion(game, origin.id).find((r) => {
      const otherId = r.from === origin.id ? r.to : r.from;
      return !!estimateRouteTrip(game, origin.id, otherId).playableTargetPlaceId;
    });
    expect(route).toBeTruthy();
    const destId = route!.from === origin.id ? route!.to : route!.from;
    game.emit('stats.set', { who: game.player.id, values: { money: 1500 } });
    const startPlace = game.player.location;
    const res = travelBetweenRegions(game, game.player.id, destId, { advanceTime: false });
    expect(res.ok).toBe(true);
    expect(res.arrivedPlaceId).toBeTruthy();
    expect(game.player.location).toBe(res.arrivedPlaceId);
    expect(game.player.location).not.toBe(startPlace);
  });
});
