import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  areasOf,
  BUNDLED_MODS,
  canTableCouncilMotion,
  claimBountyContract,
  completeBountyContract,
  contestCourtCase,
  courtThemeForArea,
  DEFAULT_MODS,
  fileCourtCase,
  lawAt,
  modsForSetting,
  openBountiesOf,
  openCasesOf,
  openMotionsOf,
  payCourtFine,
  resolveCouncilMotion,
  settingScenarios,
  smugglingRiskOf,
  speakOnMotion,
  stepCivicJustice,
  stepTownLife,
  tableCouncilMotion,
  townMoodNotes,
} from '@lifesim/bundled';

const makeGame = (setting = 'city', seed = 42) => {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const game = Game.create(content, settingScenarios(content, setting)[0]!.id, {
    seed,
    player: { name: 'Elena', pronouns: 'she', age: 29 },
    options: { 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never', 'core-life.town-life': 'living' },
  });
  game.addStats(game.player.id, { money: 1000, 'skill.charisma': 35 });
  return { content, game };
};

describe('Slice 2 — civic lawmaking, live Thursday council motions, courts & bounties', () => {
  it('themes tribunals cleanly across all 5 era families', () => {
    for (const [setting, expectedCourt] of [
      ['aldermere', "Magistrate's Court"],
      ['ironbridge', "Alderman's Assize"],
      ['city', 'Municipal Court'],
      ['highspire', 'Arcane Conclave'],
      ['farlight', 'Station Tribunal'],
    ] as const) {
      const { game } = makeGame(setting);
      const area = areasOf(game).find((a) => !a.silent);
      if (area) expect(courtThemeForArea(game, area.id).courtName).toBe(expectedCourt);
    }
  });

  it('runs a live Thursday Council motion -> speech sway -> deterministic vote into real district law', () => {
    const { content, game } = makeGame('city', 12);
    const area = areasOf(game).find((a) => !a.silent)!;
    // Thursday 17:00
    game.world.time = 3 * 1440 + 1020;
    stepTownLife(game);
    expect(canTableCouncilMotion(game, area.id)).toBe(true);

    const rngBefore = JSON.stringify(game.rng.state);
    const tabled = tableCouncilMotion(game, area.id, 'sanitation', 'civic-crew', game.player.id);
    expect(tabled.ok).toBe(true);
    expect(openMotionsOf(game.world, area.id).length).toBe(1);
    expect(townMoodNotes(game).some((n) => /Council motion/i.test(n))).toBe(true);

    const sp = speakOnMotion(game, tabled.motion!.id, game.player.id, 'support');
    expect(sp.ok).toBe(true);
    expect(sp.sway).toBeGreaterThan(0);

    const res = resolveCouncilMotion(game, tabled.motion!.id);
    expect(res.ok).toBe(true);
    expect(res.motion!.status).toBe('passed');
    const place = Object.values(game.world.places).find((p) => area.districts?.includes(p.district))!;
    expect(lawAt(game, place.id, 'sanitation')?.id).toBe('civic-crew');
    expect(JSON.stringify(game.rng.state)).toBe(rngBefore);

    const replayed = Game.replay(content, game.log);
    expect(replayed.world.flags.civicJustice).toEqual(game.world.flags.civicJustice);
  });

  it('tracks court docket fines, contested hearings, smuggling tension & peacekeeping bounties', () => {
    const { game } = makeGame('city', 88);
    const area = areasOf(game).find((a) => !a.silent)!;

    // File and pay a fine
    const c1 = fileCourtCase(game, area.id, game.player.id, 'curfew', 'Late night curfew citation', 25);
    expect(openCasesOf(game.world, area.id).some((c) => c.id === c1.id)).toBe(true);
    expect(payCourtFine(game, c1.id, game.player.id).ok).toBe(true);

    // Contest a second hearing
    const c2 = fileCourtCase(game, area.id, game.player.id, 'dispute', 'Market table dispute', 20);
    const heard = contestCourtCase(game, c2.id, game.player.id, 'advocate');
    expect(heard.ok).toBe(true);
    expect(townMoodNotes(game).some((n) => /court ruling/i.test(n))).toBe(true);

    // Strict tariffs + curfew elevate smuggling risk and townMoodNotes
    game.emit('government.law', { area: area.id, law: 'trade', choice: 'protectionist', day: 0 });
    game.emit('government.law', { area: area.id, law: 'curfew', choice: 'night', day: 0 });
    game.world.time = 2 * 1440 + 600;
    stepCivicJustice(game);
    expect(smugglingRiskOf(game.world, area.id)).toBeGreaterThanOrEqual(70);
    expect(townMoodNotes(game).some((n) => /smuggling rumors/i.test(n))).toBe(true);

    // Peacekeeping bounty claim + completion
    const bounty = openBountiesOf(game.world, area.id)[0]!;
    expect(bounty).toBeTruthy();
    expect(claimBountyContract(game, bounty.id, game.player.id).ok).toBe(true);
    const before = game.stat(game.player.id, 'money');
    expect(completeBountyContract(game, bounty.id, game.player.id).ok).toBe(true);
    expect(game.stat(game.player.id, 'money')).toBeGreaterThan(before);
  });
});
