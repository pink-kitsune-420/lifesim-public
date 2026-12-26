import { describe, expect, it } from 'vitest';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  modsForSetting,
  proposeEngagement,
  scheduleCeremony,
  settingScenarios,
  sitesOf,
  type CivicEraStyle,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { ceremonyPropParts } from '../src/lib/world/ceremony-props';
import { OpenWorld } from '../src/lib/world/open-world';
import { Residents } from '../src/lib/world/residents';

const makeWorld = (setting: string, seed = 73) => {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  return Game.create(content, settingScenarios(content, setting)[0]!.id, {
    seed,
    player: { name: 'Claire', pronouns: 'she', age: 28 },
    options: { 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never' },
  });
};

describe('Slice 3 visual — era ceremony arches & celebratory guests', () => {
  it('builds >=10 procedural parts across all 5 era families', () => {
    const eras: CivicEraStyle[] = ['medieval', 'industrial', 'modern', 'arcane', 'scifi'];
    for (const era of eras) expect(ceremonyPropParts(era).length).toBeGreaterThanOrEqual(10);
  });

  it('spawns ceremony arch in OpenWorld without altering sitesOf order and gathers guests', () => {
    const game = makeWorld('city');
    const beforeSites = sitesOf(game.world).map((s) => s.id);
    const npcs = Object.values(game.world.characters).filter((c) => !c.isPlayer && c.age >= 18);
    const park = Object.values(game.world.places).find((p) => p.public && p.tags.includes('park'))!;
    proposeEngagement(game, game.player.id, npcs[0]!.id);
    scheduleCeremony(game, game.player.id, park.id, 1, [npcs[1]!.id, npcs[2]!.id]);

    const ow = new OpenWorld(game.world);
    ow.refresh();
    const door = ow.doorOf(park.id)!;
    ow.chunkAt(door.x, door.z);
    const spots = ow.ceremoniesNear(door.x, door.z, 20);
    expect(spots.length).toBe(1);
    expect(sitesOf(game.world).map((s) => s.id)).toEqual(beforeSites);

    const res = new Residents(game);
    game.world.time = 600;
    res.syncStreet(park.id, `ext:${park.id}`, door, ow, door);
    expect(res.list().some((a) => /celebrating/i.test(a.doing ?? ''))).toBe(true);
  });
});
