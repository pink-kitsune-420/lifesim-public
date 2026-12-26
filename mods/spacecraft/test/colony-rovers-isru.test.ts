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
import { airAround, airSupplyOf, groundAt, groundsOf } from '@lifesim/mod-core-life';
import {
  colonyResidentsOf,
  eligibleCrewFor,
  ensureLaunchSystem,
  habitatDomesOnGround,
  isArcaneIsruGround,
  isruReserveOf,
  missionOf,
  portalCrewOf,
  ridingRover,
  roverDeployFee,
  roverKindForGround,
  roversOnGround,
  tickRoverCharge,
} from '../src';

const player = { name: 'Elena Vance', pronouns: 'she' as const, age: 29 };

const makeGame = (setting: string | undefined, scenario: string, seed = 42) => {
  const mods = setting ? modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS) : DEFAULT_MODS;
  const { content } = loadMods(BUNDLED_MODS, mods);
  const game = Game.create(content, scenario, {
    seed,
    player,
    options: { 'building.pace': 'quick', 'building.cost': 'free', 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never' },
  });
  game.emit('stats.set', { who: game.player.id, values: { money: 4000 } });
  return { content, game };
};

const pickKnownNpc = (game: Game) => {
  const npc = Object.values(game.world.characters).find((c) => !c.isPlayer && !c.flags.dead);
  if (!npc) throw new Error('Expected at least one NPC');
  game.setRelFlag(game.player.id, npc.id, 'knowsName', true);
  game.relate(game.player.id, npc.id, { 'rel.familiarity': 25, 'rel.affection': 15 });
  return npc;
};

describe('pressurized surface rovers & arcane ley-carriages', () => {
  it('deploys a surface rover on Luna, protects from vacuum air, recharges hourly, and replays deterministically', () => {
    const { content, game } = makeGame('oakridge', 'oakridge.ranch');
    expect(ensureLaunchSystem(game)).toBe(true);

    const lunaPlace = Object.values(game.world.places).find((p) => game.world.districts[p.district]?.ground === 'luna')!;
    const npc = pickKnownNpc(game);

    // Prep & fly lunar-lander to Luna with crew so lander bay grants free rover deploy.
    expect(game.perform('spacecraft.launch-prep||lunar-lander~luna').ok).toBe(true);
    expect(game.perform(`spacecraft.crew-invite||${npc.id}`).ok).toBe(true);
    expect(game.perform('spacecraft.fuel-stage||').ok).toBe(true);
    expect(game.perform('spacecraft.launch-mission||').ok).toBe(true);
    expect(game.perform('spacecraft.advance-stage||').ok).toBe(true);
    expect(game.perform('spacecraft.advance-stage||').ok).toBe(true);
    expect(game.perform('spacecraft.advance-stage||').ok).toBe(true);
    expect(game.player.location).toBe(lunaPlace.id);
    expect(missionOf(game.world)?.phase).toBe('landed');

    const luna = groundAt(game.world, lunaPlace.id)!;
    expect(roverKindForGround(game, luna)).toBe('surface-rover');
    expect(roverDeployFee(game, luna, 'surface-rover', game.player.id)).toBe(0);

    expect(game.perform('spacecraft.deploy-rover||surface-rover').ok).toBe(true);
    const deployed = roversOnGround(game.world, 'luna', game.player.id);
    expect(deployed).toHaveLength(1);

    // Re-deploying on the same ground is disabled with a clear reason.
    const dupOpt = game.options(game.player.id, { action: 'spacecraft.deploy-rover' })[0]!;
    expect(dupOpt.enabled).toBe(false);
    expect(dupOpt.reason).toMatch(/Already deployed/i);

    // Boarding gives full pressurized rover cabin air supply even in vacuum.
    expect(game.perform('spacecraft.board-rover||').ok).toBe(true);
    expect(ridingRover(game.world, game.player.id)?.uid).toBe(deployed[0]!.uid);
    const supply = airSupplyOf(game, game.player.id, 'none');
    expect(supply).not.toBeNull();
    expect(supply!.label).toMatch(/rover/i);

    // Park, drain charge, and confirm hourly recharge restores it cleanly.
    expect(game.perform('spacecraft.park-rover||').ok).toBe(true);
    expect(ridingRover(game.world, game.player.id)).toBeNull();
    game.emit('spacecraft.rover-set', { rover: { ...roversOnGround(game.world, 'luna')[0]!, charge: 40 } });
    tickRoverCharge(game);
    expect(roversOnGround(game.world, 'luna')[0]!.charge).toBe(65);

    const replayed = Game.replay(content, game.log);
    expect(replayed.world.flags.surfaceRovers).toEqual(game.world.flags.surfaceRovers);
    expect(replayed.world.flags.spaceMission).toEqual(game.world.flags.spaceMission);
  });

  it('summons an arcane Ley-Carriage on Feyspire Glade and checks portal companion crossing', () => {
    const { content, game } = makeGame('glimmerfell', 'glimmerfell.cottage');
    const feyPlace = Object.values(game.world.places).find((p) => {
      const g = groundAt(game.world, p.id);
      return g?.kit === 'fey';
    });
    expect(feyPlace).toBeTruthy();

    const npc = pickKnownNpc(game);
    const feyGround = groundAt(game.world, feyPlace!.id)!;
    expect(roverKindForGround(game, feyGround)).toBe('ley-carriage');
    expect(isArcaneIsruGround(game, feyGround)).toBe(true);

    // Move to Feyspire Glade and summon Ley-Carriage.
    game.emit('move', { who: game.player.id, to: feyPlace!.id });
    expect(game.perform('spacecraft.deploy-rover||ley-carriage').ok).toBe(true);
    expect(roversOnGround(game.world, feyGround.id)[0]?.kind).toBe('ley-carriage');

    // Invite companion to portal crew & verify harvest yields luminous aether dust.
    game.emit('spacecraft.portal-crew', { ids: [npc.id] });
    expect(portalCrewOf(game.world)).toEqual([npc.id]);
    expect(game.perform('spacecraft.isru-harvest||').ok).toBe(true);
    expect(game.player.inventory['aether-dust']).toBeGreaterThanOrEqual(3);

    const replayed = Game.replay(content, game.log);
    expect(replayed.world.flags.surfaceRovers).toEqual(game.world.flags.surfaceRovers);
    expect(replayed.world.flags.portalCrew).toEqual(game.world.flags.portalCrew);
  });
});

describe('crewed missions, habitat colonists & ISRU fuel/repair loop', () => {
  it('enforces crew eligibility, settles a colonist in a habitat dome, and keeps them on return burn', () => {
    const { content, game } = makeGame('oakridge', 'oakridge.ranch');
    expect(ensureLaunchSystem(game)).toBe(true);

    const npcs = Object.values(game.world.characters).filter((c) => !c.isPlayer && !c.flags.dead);
    const friend = npcs[0]!;
    const stranger = npcs[1]!;
    game.setRelFlag(game.player.id, friend.id, 'knowsName', true);
    game.relate(game.player.id, friend.id, { 'rel.familiarity': 30, 'rel.affection': 20 });
    // Ensure stranger is elsewhere and unknown
    const otherPlace = Object.values(game.world.places).find(
      (p) => p.id !== game.player.location && p.district === game.world.places[game.player.location]!.district,
    )!;
    game.emit('move', { who: stranger.id, to: otherPlace.id });

    const cands = eligibleCrewFor(game, game.player.id, 2, []);
    expect(cands.find((c) => c.id === friend.id)?.eligible).toBe(true);
    expect(cands.find((c) => c.id === stranger.id)?.eligible).toBe(false);
    expect(cands.find((c) => c.id === stranger.id)?.reason).toMatch(/Get to know/i);

    // Valid crewed mission with friend & extra1; reject unknown NPC & over-cap crew via crew-invite.
    const originPlace = game.player.location;
    expect(game.perform('spacecraft.launch-prep||lunar-lander~luna').ok).toBe(true);
    expect(game.perform(`spacecraft.crew-invite||${stranger.id}`).ok).toBe(false);
    const extra1 = npcs[2]!;
    const extra2 = npcs[3]!;
    for (const x of [extra1, extra2]) {
      game.setRelFlag(game.player.id, x.id, 'knowsName', true);
      game.relate(game.player.id, x.id, { 'rel.familiarity': 20 });
    }
    expect(game.perform(`spacecraft.crew-invite||${friend.id}`).ok).toBe(true);
    expect(game.perform(`spacecraft.crew-invite||${extra1.id}`).ok).toBe(true);
    expect(game.perform(`spacecraft.crew-invite||${extra2.id}`).ok).toBe(false);
    expect(game.perform('spacecraft.fuel-stage||').ok).toBe(true);
    expect(game.perform('spacecraft.launch-mission||').ok).toBe(true);
    expect(game.perform('spacecraft.advance-stage||').ok).toBe(true);
    expect(game.perform('spacecraft.advance-stage||').ok).toBe(true);
    expect(game.perform('spacecraft.advance-stage||').ok).toBe(true);

    const lunaPlace = Object.values(game.world.places).find((p) => game.world.districts[p.district]?.ground === 'luna')!;
    expect(game.world.characters[friend.id]!.location).toBe(lunaPlace.id);
    expect(game.world.characters[extra1.id]!.location).toBe(lunaPlace.id);

    // Register a completed habitat dome on Luna via builtSpaceSites flag.
    game.emit('flag.set', {
      key: 'builtSpaceSites',
      value: {
        'luna-dome-1': {
          id: 'luna-dome-1',
          houseId: 'house-luna-dome',
          placeId: lunaPlace.id,
          district: lunaPlace.district,
          name: 'Tranquility Dome',
          kind: 'habitat-dome',
        },
      } as never,
    });
    expect(habitatDomesOnGround(game.world, 'luna')).toHaveLength(1);

    // Settle friend as colonist; extra1 returns home with player.
    expect(game.perform(`spacecraft.settle-colonist||${friend.id}~luna-dome-1`).ok).toBe(true);
    expect(colonyResidentsOf(game.world)[friend.id]?.groundId).toBe('luna');
    expect(((game.world.flags.lore as unknown as { id: string }[] | undefined) ?? []).some((l) => l.id === `colony:luna:${friend.id}`)).toBe(true);

    expect(game.perform('spacecraft.return-home||').ok).toBe(true);
    expect(game.player.location).toBe(originPlace);
    expect(game.world.characters[extra1.id]!.location).toBe(originPlace);
    expect(game.world.characters[friend.id]!.location).toBe(lunaPlace.id);

    const replayed = Game.replay(content, game.log);
    expect(replayed.world.flags.colonyResidents).toEqual(game.world.flags.colonyResidents);
  });

  it('refines samples & regolith into ISRU propellant credits, O2 canisters, and breach-sealing patches', () => {
    const { content, game } = makeGame('oakridge', 'oakridge.ranch');
    expect(ensureLaunchSystem(game)).toBe(true);
    const lunaPlace = Object.values(game.world.places).find((p) => game.world.districts[p.district]?.ground === 'luna')!;
    game.emit('move', { who: game.player.id, to: lunaPlace.id });

    // Harvest regolith & refine both ore and a sample into propellant credits.
    expect(game.perform('spacecraft.isru-harvest||').ok).toBe(true);
    expect(game.player.inventory['regolith-ore'] ?? 0).toBeGreaterThanOrEqual(2);
    game.give(game.player.id, 'sample.lunar-core', 1);
    expect(game.perform('spacecraft.isru-propellant||sample.lunar-core').ok).toBe(true);
    expect(isruReserveOf(game.world, 'luna')).toBe(60);

    // Synthesize O2 canister and verify it satisfies vacuum breathing.
    expect(game.perform('spacecraft.isru-air||').ok).toBe(true);
    expect(game.player.inventory['o2-canister'] ?? 0).toBeGreaterThanOrEqual(1);
    expect(airAround(game, game.player.id)).toBe('none');
    expect(airSupplyOf(game, game.player.id, 'none')?.id).toBe('o2-canister');

    // Give enough regolith and sinter a hull patch.
    game.give(game.player.id, 'regolith-ore', 2);
    expect(game.perform('spacecraft.isru-patch||').ok).toBe(true);
    expect(game.player.inventory['hull-patch'] ?? 0).toBeGreaterThanOrEqual(1);

    // Verify ISRU credit is deducted on fuel-stage and restored cleanly on abort-mission.
    const reserveBefore = isruReserveOf(game.world, 'luna');
    const cashBefore = game.stat(game.player.id, 'money');
    expect(game.perform('spacecraft.launch-prep||orbital-capsule~earth').ok).toBe(true);
    expect(game.perform('spacecraft.fuel-stage||').ok).toBe(true);
    expect(isruReserveOf(game.world, 'luna')).toBe(0);
    expect(game.stat(game.player.id, 'money')).toBe(cashBefore - Math.max(0, missionOf(game.world)!.fuelCost - reserveBefore));

    expect(game.perform('spacecraft.abort-mission||').ok).toBe(true);
    expect(isruReserveOf(game.world, 'luna')).toBe(reserveBefore);
    expect(game.stat(game.player.id, 'money')).toBe(cashBefore);

    // Test building.patch-breach consumes hull-patch when sealing a breach on a habitat dome.
    const bp = BUILDING_BLUEPRINTS.find((b) => b.id === 'bp.habitat-dome')!;
    const draft = bp.build(game);
    expect(wontDo(game, draft)).toBeNull();
    const h = newHouse(game, game.player.id, { x: 80, z: 40, district: 'luna-tranquility' }, draft);
    h.frame = { ...h.draft };
    h.draft = {};
    h.fittings = Object.fromEntries(Object.entries(h.fittings ?? {}).map(([k, v]) => [k, { ...v!, done: true }]));
    game.emit('building.house', { house: h });
    settleHouse(game, h.id);
    const builtDome = housesOf(game.world)[h.id]!;
    expect(triggerHabitatBreach(game, builtDome.id, 'micrometeoroid')).toBe(true);
    const patchesBefore = game.player.inventory['hull-patch'] ?? 0;
    expect(patchesBefore).toBeGreaterThanOrEqual(1);
    game.emit('move', { who: game.player.id, to: builtDome.place! });
    expect(game.perform(`building.patch-breach||${builtDome.id}/seal`).ok).toBe(true);
    expect(game.player.inventory['hull-patch'] ?? 0).toBe(patchesBefore - 1);
    expect(housesOf(game.world)[builtDome.id]!.breach).toBeUndefined();

    expect(groundsOf(game.world).luna).toBeDefined();
    const replayed = Game.replay(content, game.log);
    expect(replayed.world.flags.isruReserves).toEqual(game.world.flags.isruReserves);
  });
});
