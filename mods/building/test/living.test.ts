import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, ensureLaunchSystem, modsForSetting, readyPlans } from '@lifesim/bundled';
import { airAround } from '@lifesim/mod-core-life';
import {
  BUILDING_BLUEPRINTS,
  clearBlockedGutter,
  extinguishHouseFire,
  houseHealthSummary,
  housesOf,
  ignitePiece,
  newHouse,
  patchHabitatBreach,
  patchHouse,
  repairDamagedPieces,
  settleHouse,
  tickLivingStructures,
  triggerHabitatBreach,
} from '../src';

const player = { name: 'Wren Hale', pronouns: 'she' as const, age: 27 };

const makeGame = (setting?: string, scenario = 'city.new-in-town', options: Record<string, string> = {}) => {
  const mods = setting ? modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS) : DEFAULT_MODS;
  const { content } = loadMods(BUNDLED_MODS, mods);
  const game = Game.create(content, scenario, {
    seed: 17,
    player,
    options: {
      'power.cuts': 'never',
      'water.trouble': 'never',
      'gas.cuts': 'never',
      'building.cost': 'free',
      'building.pace': 'quick',
      'world.weather': 'clear',
      ...options,
    },
  });
  game.emit('stats.set', { who: game.player.id, values: { money: 4000 } });
  return { content, game };
};

const finishDraft = (game: Game, draft: ReturnType<typeof readyPlans>[number]['draft'], district: string, x = 80, z = 80) => {
  const h = newHouse(game, game.player.id, { x, z, district }, draft);
  h.frame = { ...h.draft };
  h.draft = {};
  h.fittings = Object.fromEntries(Object.entries(h.fittings ?? {}).map(([k, v]) => [k, { ...v!, done: true }]));
  game.emit('building.house', { house: h });
  settleHouse(game, h.id);
  return housesOf(game.world)[h.id]!;
};

describe('living structures: damp, rot, fire, breaches & piece-level repairs', () => {
  it('soaks timber faster under rain with blocked gutters, rots past 55 damp, dries in sun, and respects wear: off', () => {
    const { content, game } = makeGame(undefined, 'city.new-in-town', { 'building.wear': 'realistic' });
    const cabin = finishDraft(game, readyPlans(game).find((r) => r.ready.id === 'cabin')!.draft, 'oldtown');
    patchHouse(game, cabin.id, { gutterBlocked: true });
    game.emit('flag.set', { key: 'weather', value: { id: 'rain', label: 'Rain', line: 'Steady rain.' } });

    for (let i = 0; i < 8; i++) {
      game.emit('time.advance', { to: game.world.time + 60 });
      tickLivingStructures(game);
    }
    const soaked = housesOf(game.world)[cabin.id]!;
    const sumWet = houseHealthSummary(game, soaked);
    expect(sumWet.dampCount).toBeGreaterThan(0);
    expect(sumWet.damagedCount).toBeGreaterThan(0);

    // Clear gutter and repair up to 3 pieces.
    expect(clearBlockedGutter(game, cabin.id)).toBe(true);
    const repaired = repairDamagedPieces(game, cabin.id, game.player.id, 3);
    expect(repaired.repaired.length).toBeGreaterThan(0);

    // Sunny weather evaporates remaining dampness.
    game.emit('flag.set', { key: 'weather', value: { id: 'sunny', label: 'Sunny', line: 'Clear sky.' } });
    for (let i = 0; i < 16; i++) {
      game.emit('time.advance', { to: game.world.time + 60 });
      tickLivingStructures(game);
    }
    expect(Object.keys(housesOf(game.world)[cabin.id]!.damp ?? {}).length).toBe(0);

    // Replay equality.
    const replayed = Game.replay(content, game.log);
    expect(replayed.unknown).toEqual([]);
    expect(replayed.world).toEqual(game.world);

    // With wear: off, rain does nothing.
    const offGame = makeGame(undefined, 'city.new-in-town', { 'building.wear': 'off' }).game;
    const hOff = finishDraft(offGame, readyPlans(offGame).find((r) => r.ready.id === 'cabin')!.draft, 'oldtown');
    offGame.emit('flag.set', { key: 'weather', value: { id: 'rain', label: 'Rain', line: 'Rain.' } });
    for (let i = 0; i < 10; i++) tickLivingStructures(offGame);
    expect(houseHealthSummary(offGame, housesOf(offGame.world)[hOff.id]!).status).toBe('sound');
  });

  it('spreads fire across flammable timber, collapses burned-out pieces, respects fire: off, and extinguishes cleanly', () => {
    const offFire = makeGame(undefined, 'city.new-in-town', { 'building.fire': 'off' }).game;
    const hOff = finishDraft(offFire, readyPlans(offFire).find((r) => r.ready.id === 'cabin')!.draft, 'oldtown');
    expect(ignitePiece(offFire, hOff.id, undefined, 'test spark')).toBe(false);

    const { content, game } = makeGame(undefined, 'city.new-in-town', { 'building.wear': 'realistic', 'building.fire': 'on' });
    const cabin = finishDraft(game, readyPlans(game).find((r) => r.ready.id === 'cabin')!.draft, 'oldtown');
    const beforePieces = Object.keys(cabin.frame).length;
    expect(ignitePiece(game, cabin.id, undefined, 'a hearth spark')).toBe(true);
    expect(houseHealthSummary(game, housesOf(game.world)[cabin.id]!).status).toBe('burning');

    // Extinguish works cleanly when invoked right away.
    expect(extinguishHouseFire(game, cabin.id, game.player.id)).toBe(true);
    expect(housesOf(game.world)[cabin.id]!.fire).toBeUndefined();

    // Let a second fire burn long enough to spread and collapse at least one piece back into draft.
    expect(ignitePiece(game, cabin.id, undefined, 'an unattended stove')).toBe(true);
    for (let i = 0; i < 10; i++) {
      game.emit('time.advance', { to: game.world.time + 60 });
      tickLivingStructures(game);
    }
    const after = housesOf(game.world)[cabin.id]!;
    expect(Object.keys(after.frame).length).toBeLessThan(beforePieces);
    expect(Object.keys(after.draft).length).toBeGreaterThan(0);

    const replayed = Game.replay(content, game.log);
    expect(replayed.unknown).toEqual([]);
    expect(replayed.world).toEqual(game.world);
  });

  it('depressurizes a breached Lunar habitat dome indoors and restores breathable air when patched', () => {
    const { content, game } = makeGame('oakridge', 'oakridge.ranch');
    expect(ensureLaunchSystem(game)).toBe(true);
    game.emit('move', { who: game.player.id, to: 'luna.landing' });

    const domeDraft = BUILDING_BLUEPRINTS.find((b) => b.id === 'bp.habitat-dome')!.build(game);
    const dome = finishDraft(game, domeDraft, 'luna-tranquility', 80, 40);
    game.emit('move', { who: game.player.id, to: dome.place! });
    expect(game.world.places[dome.place!]?.tags).toContain('pressurized');
    expect(airAround(game, game.player.id)).toBeNull();

    // Breach drops cabin pressure immediately.
    expect(triggerHabitatBreach(game, dome.id, 'micrometeoroid')).toBe(true);
    expect(housesOf(game.world)[dome.id]!.breach?.cause).toBe('micrometeoroid');
    expect(game.world.places[dome.place!]?.tags).toContain('depressurized');
    expect(airAround(game, game.player.id)).toBe('none');

    // Patching seals the hull and restores breathable air.
    expect(patchHabitatBreach(game, dome.id, game.player.id)).toBe(true);
    expect(housesOf(game.world)[dome.id]!.breach).toBeUndefined();
    expect(game.world.places[dome.place!]?.tags).toContain('pressurized');
    expect(airAround(game, game.player.id)).toBeNull();

    const replayed = Game.replay(content, game.log);
    expect(replayed.unknown).toEqual([]);
    expect(replayed.world).toEqual(game.world);
  });
});
