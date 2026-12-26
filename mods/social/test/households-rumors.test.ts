import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  acquireBusiness,
  addHouseholdMember,
  assignHouseholdChore,
  availableBusinessListings,
  buildAiContinuityContext,
  BUNDLED_MODS,
  CEREMONY_THEMES,
  contributeHouseholdPool,
  DEFAULT_MODS,
  designateAdultHeir,
  ensureIndustryWorld,
  inferCeremonyEra,
  modsForSetting,
  performCeremony,
  playerHouseholdOf,
  propagateGatheringRumors,
  proposeEngagement,
  scheduleCeremony,
  settingScenarios,
  stepHouseholds,
  succeedToHeir,
  townMoodNotes,
} from '@lifesim/bundled';

const makeGame = (setting = 'city', seed = 42) => {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const game = Game.create(content, settingScenarios(content, setting)[0]!.id, {
    seed,
    player: { name: 'Claire', pronouns: 'she', age: 28 },
    options: { 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never', 'core-life.town-life': 'living' },
  });
  game.addStats(game.player.id, { money: 3000 });
  if (content.isLoaded('industry')) ensureIndustryWorld(game);
  return { content, game };
};

describe('Slice 3 — adult partnerships, shared households, heirs & gathering rumors', () => {
  it('themes ceremonies across all 5 era families', () => {
    for (const [setting, expected] of [
      ['aldermere', 'Handfasting'],
      ['ironbridge', 'Civic Betrothal'],
      ['city', 'Civil Marriage'],
      ['highspire', 'Ley-Binding'],
      ['farlight', 'Star-Vow'],
    ] as const) {
      const { game } = makeGame(setting);
      expect(CEREMONY_THEMES[inferCeremonyEra(game.world)].kind).toBe(expected);
    }
  });

  it('enforces strict 18+ adult invariant across proposals, households, and heir designation', () => {
    const { game } = makeGame('city', 9);
    const adult = Object.values(game.world.characters).find((c) => !c.isPlayer && c.age >= 18)!;
    const minor = { ...adult, id: 'tmp.minor.guard', age: 16 };
    game.world.characters[minor.id] = minor;

    expect(proposeEngagement(game, game.player.id, minor.id).ok).toBe(false);
    expect(addHouseholdMember(game, game.player.homeId!, minor.id, 'roommate').ok).toBe(false);
    expect(designateAdultHeir(game, game.player.id, minor.id).ok).toBe(false);
    delete game.world.characters[minor.id];
  });

  it('runs engagement -> ceremony -> anniversary -> household chores -> estate succession & rumor web', () => {
    const { content, game } = makeGame('city', 31);
    const npcs = Object.values(game.world.characters).filter((c) => !c.isPlayer && c.age >= 18);
    const partner = npcs[0]!;
    const guest1 = npcs[1]!;
    const guest2 = npcs[2]!;

    const prop = proposeEngagement(game, game.player.id, partner.id);
    expect(prop.ok).toBe(true);
    const park = Object.values(game.world.places).find((p) => p.public && p.tags.includes('park')) ?? game.place(game.player.location);
    expect(scheduleCeremony(game, game.player.id, park.id, 1, [guest1.id, guest2.id]).ok).toBe(true);
    expect(townMoodNotes(game).some((n) => /celebration/i.test(n))).toBe(true);

    const perf = performCeremony(game, game.player.id);
    expect(perf.ok).toBe(true);
    expect(game.rel(game.player.id, partner.id).flags.married).toBe(true);

    const customCal = (game.world.flags.customCalendarEvents as { id: string }[] | undefined) ?? [];
    expect(customCal.some((e) => e.id.startsWith('cal.anniversary.'))).toBe(true);

    // Household pool, chores & deterministic daily tick without touching game.rng
    expect(contributeHouseholdPool(game, game.player.id, 100).ok).toBe(true);
    expect(assignHouseholdChore(game, game.player.homeId!, partner.id, 'gardening').ok).toBe(true);
    const rngBefore = JSON.stringify(game.rng.state);
    game.world.time = 3 * 1440 + 600;
    stepHouseholds(game);
    expect(JSON.stringify(game.rng.state)).toBe(rngBefore);
    expect(playerHouseholdOf(game)!.harmony).toBeGreaterThanOrEqual(70);

    // Gathering-driven rumor propagation
    const spread = propagateGatheringRumors(game, { kind: 'market-day', attendees: [partner.id, guest1.id, guest2.id] });
    expect(spread).toBeGreaterThanOrEqual(0);
    const ctx = buildAiContinuityContext(game, { purpose: 'dialogue', about: [partner.id] });
    expect(ctx.text).toMatch(/rumor:|celebrated/i);

    // Own a business + designate adult heir + clean succession
    const listing = availableBusinessListings(game)[0]!;
    acquireBusiness(game, game.player.id, listing.id, 'owned');
    expect(designateAdultHeir(game, game.player.id, partner.id).ok).toBe(true);
    const succ = succeedToHeir(game, game.player.id);
    expect(succ.ok).toBe(true);
    expect(succ.transferred.businesses).toBe(1);

    const replayed = Game.replay(content, game.log);
    expect(replayed.world.flags.households).toEqual(game.world.flags.households);
  });
});
