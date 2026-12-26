import { describe, expect, it } from 'vitest';
import {
  acquireBusiness,
  availableBusinessListings,
  BUNDLED_MODS,
  DEFAULT_MODS,
  ensureIndustryWorld,
  hireBusinessStaff,
  modsForSetting,
  settingScenarios,
  sitesOf,
  type BusinessKind,
  type IndustryEra,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { businessSignboardParts } from '../src/lib/world/business-props';
import { OpenWorld } from '../src/lib/world/open-world';
import { Residents } from '../src/lib/world/residents';

const makeWorld = (setting: string, seed = 51) => {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const game = Game.create(content, settingScenarios(content, setting)[0]!.id, {
    seed,
    player: { name: 'Iris', pronouns: 'she', age: 28 },
    options: { 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never' },
  });
  game.addStats(game.player.id, { money: 3000 });
  ensureIndustryWorld(game);
  return game;
};

describe('Slice 1 visual — business signboards, OpenWorld spots & working staff on shift', () => {
  it('builds >=10 procedural parts for every era family and business open/staffed state', () => {
    const eras: IndustryEra[] = ['medieval', 'industrial', 'modern', 'arcane', 'scifi'];
    const kinds: BusinessKind[] = ['shopfront', 'workshop', 'facility', 'farmstead', 'venue'];
    for (const era of eras) {
      for (const kind of kinds) {
        expect(businessSignboardParts(era, kind, true, true).length).toBeGreaterThanOrEqual(10);
        expect(businessSignboardParts(era, kind, false, false).length).toBeGreaterThanOrEqual(10);
      }
    }
  });

  it('adds owned business signboard spots in OpenWorld without altering sitesOf order and shows staff on shift', () => {
    const game = makeWorld('city');
    const beforeSites = sitesOf(game.world).map((s) => s.id);
    const listing = availableBusinessListings(game).find((l) => l.kind === 'shopfront') ?? availableBusinessListings(game)[0]!;
    const biz = acquireBusiness(game, game.player.id, listing.id, 'owned').business!;
    const npc = Object.values(game.world.characters).find((c) => !c.isPlayer && c.age >= 18)!;
    hireBusinessStaff(game, biz.id, npc.id, 'clerk', 'day', 26);

    const ow = new OpenWorld(game.world);
    ow.refresh();
    const door = ow.doorOf(biz.placeId)!;
    expect(door).toBeTruthy();
    ow.chunkAt(door.x, door.z);
    const spots = ow.businessesNear(door.x, door.z, 12);
    expect(spots.length).toBeGreaterThanOrEqual(1);
    expect(spots[0]!.businessId).toBe(biz.id);
    expect(spots[0]!.staffCount).toBe(1);
    expect(sitesOf(game.world).map((s) => s.id)).toEqual(beforeSites);

    // Daytime shift (10:00) -> hired NPC appears working near business signboard
    game.world.time = 600;
    const residents = new Residents(game);
    residents.syncStreet(biz.placeId, `ext:${biz.placeId}`, door, ow, door);
    const worker = residents.list().find((a) => a.id === npc.id);
    expect(worker).toBeTruthy();
    expect(worker!.motion).toBe('working');
    expect(worker!.doing).toMatch(/working day shift/);
  });
});
