import { describe, expect, it } from 'vitest';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  ERA_WORLD_PROFILES,
  acquireBusiness,
  addHouseholdMember,
  assignHouseholdChore,
  availableBusinessListings,
  contributeHouseholdPool,
  designateAdultHeir,
  eligibleBusinessCandidates,
  hireBusinessStaff,
  modsForSetting,
  playerBusinessesOf,
  playerHouseholdOf,
  settingScenarios,
  type WorldEraFamily,
} from '@lifesim/bundled';
import { ADULT_AGE, Game, loadMods } from '@lifesim/engine';

function makeGame(setting = 'city') {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const sc = settingScenarios(content, setting)[0]!;
  return Game.create(content, sc.id, {
    seed: 21,
    player: { name: 'Vera', pronouns: 'she', age: 28 },
    options: { 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never' },
  });
}

describe('Slice E — OwnershipHub multi-business hiring, Household controls & ScreenTheaterModal era vocabulary', () => {
  it('computes eligibleBusinessCandidates independently per business (hiring works for 2nd+ business)', () => {
    const game = makeGame('city');
    const listings = availableBusinessListings(game);
    expect(listings.length).toBeGreaterThanOrEqual(2);
    game.addStats(game.player.id, { money: 20000 });
    expect(acquireBusiness(game, game.player.id, listings[0]!.id, 'owned').ok).toBe(true);
    expect(acquireBusiness(game, game.player.id, listings[1]!.id, 'owned').ok).toBe(true);

    const [biz1, biz2] = playerBusinessesOf(game, game.player.id);
    expect(biz1).toBeDefined();
    expect(biz2).toBeDefined();

    const c1 = eligibleBusinessCandidates(game, biz1!.id);
    expect(c1.length).toBeGreaterThanOrEqual(1);
    const hire1 = hireBusinessStaff(game, biz1!.id, c1[0]!.id, 'clerk', 'day', 26);
    expect(hire1.ok).toBe(true);

    const c2 = eligibleBusinessCandidates(game, biz2!.id);
    expect(c2.length).toBeGreaterThanOrEqual(1);
    const hire2 = hireBusinessStaff(game, biz2!.id, c2[0]!.id, 'manager', 'evening', 34);
    expect(hire2.ok).toBe(true);

    const updated = playerBusinessesOf(game, game.player.id);
    expect(updated.find((b) => b.id === biz1!.id)!.staff.length).toBe(1);
    expect(updated.find((b) => b.id === biz2!.id)!.staff.length).toBe(1);
  });

  it('supports Household pool contribution, chore rotation, and strict 18+ adult heir designation', () => {
    const game = makeGame('city');
    const homeId = game.player.homeId!;
    const adultNpc = Object.values(game.world.characters).find((c) => !c.isPlayer && (c.age ?? 0) >= ADULT_AGE);
    expect(adultNpc).toBeDefined();
    game.addStats(game.player.id, { money: 500 });

    const joinRes = addHouseholdMember(game, homeId, adultNpc!.id, 'roommate', 15);
    expect(joinRes.ok).toBe(true);
    expect(contributeHouseholdPool(game, game.player.id, 40).ok).toBe(true);
    expect(playerHouseholdOf(game, game.player.id)?.poolBalance).toBeGreaterThanOrEqual(40);

    const beforeTask = playerHouseholdOf(game, game.player.id)!.chores.find((c) => c.npcId === adultNpc!.id)?.task;
    const nextTask = beforeTask === 'cooking' ? 'cleaning' : beforeTask === 'cleaning' ? 'gardening' : 'cooking';
    expect(assignHouseholdChore(game, homeId, adultNpc!.id, nextTask).ok).toBe(true);
    expect(playerHouseholdOf(game, game.player.id)!.chores.find((c) => c.npcId === adultNpc!.id)?.task).toBe(nextTask);

    expect(designateAdultHeir(game, game.player.id, adultNpc!.id).ok).toBe(true);
    expect(playerHouseholdOf(game, game.player.id)?.heirId).toBe(adultNpc!.id);
  });

  it('provides era-localized ScreenTheaterModal vocabulary across all 5 era families with zero modern TV leak', () => {
    const eras: WorldEraFamily[] = ['medieval', 'industrial', 'modern', 'arcane', 'scifi'];
    for (const era of eras) {
      const v = ERA_WORLD_PROFILES[era].vocabulary;
      expect(v.watchTabLabel.length).toBeGreaterThan(2);
      expect(v.playActionLabel.length).toBeGreaterThan(2);
      expect(v.moviesHeading.length).toBeGreaterThan(2);
      expect(v.channelsHeading.length).toBeGreaterThan(2);
      expect(v.watchPartyHeading.length).toBeGreaterThan(2);
      expect(v.startWatchPartyLabel.length).toBeGreaterThan(2);
      expect(v.localMediaHeading.length).toBeGreaterThan(2);
      expect(v.loadLocalLabel.length).toBeGreaterThan(2);
      if (era !== 'modern') {
        expect(v.watchTabLabel).not.toContain('TV');
        expect(v.playActionLabel).not.toContain('TV');
        expect(v.loadLocalLabel).not.toContain('Video');
      }
    }
  });
});
