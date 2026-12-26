import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import {
  BUILDING_BLUEPRINTS,
  CARPENTRY,
  checkElectricalHazard,
  checkPlumbingPressure,
  classCaps,
  classesFor,
  crewMachineKindsForWorld,
  ELECTRICAL,
  effectiveTradeSkill,
  fittingMethodFor,
  housesOf,
  inspectBuilding,
  MASONRY,
  newHouse,
  PLUMBING,
  repairTradeFault,
  settleHouse,
  tradeForItem,
  wontDo,
  workFittingStep,
  workPieceStep,
} from '../src/index';

const setting = (name?: string) =>
  loadMods(BUNDLED_MODS, name ? modsForSetting(BUNDLED_MODS, name, DEFAULT_MODS, DEFAULT_MODS) : DEFAULT_MODS).content;
const player = { name: 'Wren Hale', pronouns: 'she' as const, age: 27 };

const makeGame = (name?: string, scenario = 'city.new-in-town', seed = 11) => {
  const content = setting(name);
  const game = Game.create(content, scenario, {
    seed,
    player,
    options: {
      'power.cuts': 'never',
      'water.trouble': 'never',
      'gas.cuts': 'never',
      'building.pace': 'quick',
      'building.cost': 'free',
    },
  });
  game.advance(30);
  return { content, game };
};

describe('trade skills, tools, realistic fitting techniques, hazards & inspections', () => {
  it('registers all four trade skills & five trade tools, maps pieces/fittings accurately, and awards trade XP', () => {
    const { game } = makeGame();
    for (const id of [CARPENTRY, MASONRY, ELECTRICAL, PLUMBING]) {
      expect(game.content.stats.has(id), id).toBe(true);
    }
    for (const id of ['pipe-wrench', 'solder-torch', 'voltage-tester', 'trowel', 'spirit-level']) {
      expect(game.content.items.has(id), id).toBe(true);
    }
    expect(tradeForItem({ kind: 'fitting', slot: 'wiring' })).toBe('electrical');
    expect(tradeForItem({ kind: 'fitting', slot: 'plumbing' })).toBe('plumbing');
    expect(tradeForItem({ kind: 'fitting', slot: 'gutter' })).toBe('plumbing');
    expect(tradeForItem({ kind: 'fitting', slot: 'chimney' })).toBe('masonry');
    expect(tradeForItem({ kind: 'piece', piece: { kind: 'footing', part: 'footing.caisson' } })).toBe('masonry');
    expect(tradeForItem({ kind: 'piece', piece: { kind: 'wall', part: 'wall.curtain' } })).toBe('masonry');
    expect(tradeForItem({ kind: 'piece', piece: { kind: 'wall', part: 'wall.frame' } })).toBe('carpentry');

    game.addStats(game.player.id, { [MASONRY]: 60, 'skill.building': 20 });
    expect(effectiveTradeSkill(game, game.player.id, 'masonry')).toBe(49);
  });

  it('installs wiring, copper/PEX/lead/mains plumbing, chimney flues, and gutters step by step', () => {
    const { content, game } = makeGame();
    expect(fittingMethodFor(game, 'plumbing', 'plumbing.pex').id).toBe('fit.plumbing-pex');
    expect(fittingMethodFor(game, 'plumbing', 'plumbing.lead').id).toBe('fit.plumbing-lead');
    expect(fittingMethodFor(game, 'plumbing', 'plumbing.mains').id).toBe('fit.plumbing-mains');
    expect(fittingMethodFor(game, 'chimney', 'chimney.flue').id).toBe('fit.chimney-flue');

    const bp = BUILDING_BLUEPRINTS.find((b) => b.id === 'bp.factory')!;
    const draft = bp.build(game);
    const h = newHouse(game, game.player.id, { x: 80, z: 80, district: 'oldtown' }, draft);
    h.stock = { 'spare-parts': 40, 'scrap-metal': 80, bricks: 80, mortar: 80, 'metal-sheet': 80, 'glass-pane': 20, planks: 40, nails: 40 };
    // Put a toolbox + trade tools in inventory so steps run cleanly.
    game.give(game.player.id, 'toolbox', 1);
    game.give(game.player.id, 'cordless-drill', 1);
    game.give(game.player.id, 'voltage-tester', 1);
    game.give(game.player.id, 'pipe-wrench', 1);
    game.give(game.player.id, 'solder-torch', 1);
    game.emit('building.house', { house: h });

    // Walk through all steps of wiring.industrial.
    let done = false;
    for (let i = 0; i < 6 && !done; i++) {
      const res = workFittingStep(game, game.player.id, h.id, 'wiring');
      expect(res.ok, res.ok ? '' : res.reason).toBe(true);
      if (res.ok) {
        expect(res.shocked).toBe(false);
        done = res.finished;
      }
    }
    expect(done).toBe(true);
    expect(housesOf(game.world)[h.id]!.fittings!.wiring!.done).toBe(true);
    expect(game.stat(game.player.id, ELECTRICAL)).toBeGreaterThan(0);

    // Step through one footing piece and confirm Masonry XP increases.
    const firstFooting = Object.keys(housesOf(game.world)[h.id]!.draft).find((k) => k.startsWith('footing:'))!;
    game.give(game.player.id, 'spade', 1);
    const pieceRes = workPieceStep(game, game.player.id, h.id, firstFooting);
    expect(pieceRes.ok, pieceRes.ok ? '' : pieceRes.reason).toBe(true);
    expect(game.stat(game.player.id, MASONRY)).toBeGreaterThan(0);

    // Replay check.
    const replayed = Game.replay(content, game.log);
    expect(replayed.unknown).toEqual([]);
    expect(housesOf(replayed.world)[h.id]).toEqual(housesOf(game.world)[h.id]);
  });

  it('prevents shocks with a voltage tester, detects plumbing pressure leaks, and passes code inspection when fixed', () => {
    const { game } = makeGame();
    // With voltage tester: 0 shocks across 50 seeds.
    game.give(game.player.id, 'voltage-tester', 1);
    for (let i = 0; i < 50; i++) expect(checkElectricalHazard(game, game.player.id, game.player.homeId!, `t-${i}`, 0).shocked).toBe(false);

    // Without voltage tester: at least one shock across 50 attempts at skill 0.
    game.give(game.player.id, 'voltage-tester', -1);
    let shocked = 0;
    for (let i = 0; i < 50; i++) if (checkElectricalHazard(game, game.player.id, game.player.homeId!, `u-${i}`, 0).shocked) shocked++;
    expect(shocked).toBeGreaterThan(0);

    // Plumbing leak hazard triggers for novices, never for skilled plumbers (>= 45).
    let leaks = 0;
    for (let i = 0; i < 40; i++) if (checkPlumbingPressure(game, `p-${i}`, 5).leak) leaks++;
    expect(leaks).toBeGreaterThan(0);
    for (let i = 0; i < 40; i++) expect(checkPlumbingPressure(game, `p-${i}`, 50).leak).toBe(false);

    // Inspection catches faults and passes once repaired.
    const bp = BUILDING_BLUEPRINTS.find((b) => b.id === 'bp.mansion')!;
    const draft = bp.build(game);
    const h = newHouse(game, game.player.id, { x: 60, z: 60, district: 'oldtown' }, draft);
    // Mark all pieces built with a plumbing fault.
    h.frame = { ...h.draft };
    h.draft = {};
    h.fittings = Object.fromEntries(Object.entries(h.fittings ?? {}).map(([k, v]) => [k, { ...v!, done: true }]));
    h.tradeFaults = { plumbing: 'A supply joint weeps under pressure.' };
    game.emit('building.house', { house: h });
    const bad = inspectBuilding(game, game.player.id, h.id);
    expect(bad.ok).toBe(false);
    expect(bad.issues.some((x) => x.includes('Plumbing fault'))).toBe(true);

    expect(repairTradeFault(game, game.player.id, h.id, 'plumbing').ok).toBe(true);
    const ok = inspectBuilding(game, game.player.id, h.id);
    expect(ok.ok).toBe(true);
    expect(housesOf(game.world)[h.id]!.inspected).toBe(true);
  });
});

describe('realistic construction for all building classes & utilities', () => {
  it('validates every multi-class blueprint structurally (mansion, castle, factory, skyscraper, power-plant, waterworks, sewage-works, launch-pad, habitat-dome, realm-portal)', () => {
    const { game } = makeGame();
    expect(BUILDING_BLUEPRINTS.length).toBe(10);
    for (const bp of BUILDING_BLUEPRINTS) {
      const draft = bp.build(game);
      expect(wontDo(game, draft), bp.id).toBeNull();
    }
    expect(fittingMethodFor(game, 'wiring', 'wiring.life-support').id).toBe('fit.wiring-life-support');
    expect(fittingMethodFor(game, 'plumbing', 'plumbing.water-recycler').id).toBe('fit.plumbing-recycler');
    const tower = BUILDING_BLUEPRINTS.find((b) => b.id === 'bp.skyscraper')!.build(game);
    expect(classCaps('skyscraper').maxStoreys).toBe(10);
    expect(Object.values(tower.frame).some((p) => p.level === 5 && p.kind === 'wall')).toBe(true);
    expect(crewMachineKindsForWorld(game.world, { frame: {}, draft: tower.frame, buildingClass: 'skyscraper' })).toContain('tower-crane');
  });

  it('registers completed launch pads and pressurized habitat domes cleanly on replay', () => {
    const { content, game } = makeGame();
    const finish = (id: string, x: number) => {
      const draft = BUILDING_BLUEPRINTS.find((b) => b.id === id)!.build(game);
      const h = newHouse(game, game.player.id, { x, z: 60, district: 'oldtown' }, draft);
      h.frame = { ...h.draft };
      h.draft = {};
      h.fittings = Object.fromEntries(Object.entries(h.fittings ?? {}).map(([k, v]) => [k, { ...v!, done: true }]));
      game.emit('building.house', { house: h });
      settleHouse(game, h.id);
      return housesOf(game.world)[h.id]!;
    };
    const pad = finish('bp.launch-pad', 140);
    const dome = finish('bp.habitat-dome', 190);
    expect(pad.utilityOnline).toBe(true);
    expect(dome.utilityOnline).toBe(true);
    expect(game.world.places[pad.place!]?.tags).toContain('launch-site');
    expect(game.world.places[dome.place!]?.tags).toContain('pressurized');
    const sites = game.world.flags.builtSpaceSites as unknown as Record<string, { kind: string }>;
    expect(sites[`site:${pad.id}`]?.kind).toBe('launch-pad');
    expect(sites[`site:${dome.id}`]?.kind).toBe('habitat-dome');
    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });

  it('gates Realm Portal on magic availability and registers built portals cleanly on replay', () => {
    const { content, game } = makeGame();
    expect(classesFor(game).some((c) => c.id === 'realm-portal')).toBe(false);
    game.emit('flag.set', { key: 'magicLevel', value: 'common' });
    expect(classesFor(game).some((c) => c.id === 'realm-portal')).toBe(true);

    const draft = BUILDING_BLUEPRINTS.find((b) => b.id === 'bp.realm-portal')!.build(game);
    expect(wontDo(game, draft)).toBeNull();
    const h = newHouse(game, game.player.id, { x: 240, z: 60, district: 'oldtown' }, draft);
    h.frame = { ...h.draft };
    h.draft = {};
    h.fittings = Object.fromEntries(Object.entries(h.fittings ?? {}).map(([k, v]) => [k, { ...v!, done: true }]));
    game.emit('building.house', { house: h });
    settleHouse(game, h.id);
    const settled = housesOf(game.world)[h.id]!;
    expect(settled.utilityOnline).toBe(true);
    expect(game.world.places[settled.place!]?.tags).toContain('realm-portal');
    const sites = game.world.flags.builtSpaceSites as unknown as Record<string, { kind: string }>;
    expect(sites[`site:${settled.id}`]?.kind).toBe('realm-portal');
    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });

  it('connects completed power stations, waterworks, and sewage works into the town utilities cleanly', () => {
    const { game } = makeGame();
    const finishClass = (id: string, offset: number) => {
      const bp = BUILDING_BLUEPRINTS.find((b) => b.id === id)!;
      const draft = bp.build(game);
      const h = newHouse(game, game.player.id, { x: offset, z: offset, district: 'oldtown' }, draft);
      h.frame = { ...h.draft };
      h.draft = {};
      h.fittings = Object.fromEntries(Object.entries(h.fittings ?? {}).map(([k, v]) => [k, { ...v!, done: true }]));
      game.emit('building.house', { house: h });
      settleHouse(game, h.id);
      return h.id;
    };

    const powerBefore = (game.world.flags.power as { grids: Record<string, { stations: unknown[] }> }).grids;
    const oldStationCount = Object.values(powerBefore)[0]!.stations.length;
    const ppId = finishClass('bp.power-plant', 120);
    expect(housesOf(game.world)[ppId]!.utilityOnline).toBe(true);
    const powerAfter = (game.world.flags.power as { grids: Record<string, { stations: { id: string; mw: number }[] }> }).grids;
    const added = Object.values(powerAfter)[0]!.stations.find((s) => s.id === `built:${ppId}`);
    expect(Object.values(powerAfter)[0]!.stations.length).toBe(oldStationCount + 1);
    expect(added?.mw).toBe(20);

    const waterBefore = (game.world.flags.water as { nets: Record<string, { towerHours: number }> }).nets;
    const oldHours = Object.values(waterBefore)[0]!.towerHours;
    const wwId = finishClass('bp.waterworks', 160);
    expect(housesOf(game.world)[wwId]!.utilityOnline).toBe(true);
    const waterAfter = (game.world.flags.water as { nets: Record<string, { towerHours: number }> }).nets;
    expect(Object.values(waterAfter)[0]!.towerHours).toBe(oldHours + 4);

    // Seed a sewer blockage and verify completing sewage-works clears it.
    game.emit('water.change', { trouble: { id: 'sewer:oldtown', cause: 'blocked', at: game.world.time, until: game.world.time + 300 } });
    const swId = finishClass('bp.sewage-works', 200);
    expect(housesOf(game.world)[swId]!.utilityOnline).toBe(true);
    const troubles = (game.world.flags.water as { troubles: Record<string, unknown> }).troubles;
    expect(troubles['sewer:oldtown']).toBeUndefined();
  });
});
