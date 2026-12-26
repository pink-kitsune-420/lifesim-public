import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, settingScenarios, sitesOf, syncCivicStreets, type CivicEraStyle } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { justicePropParts } from '../src/lib/world/justice-props';
import { OpenWorld } from '../src/lib/world/open-world';

const makeWorld = (setting: string, seed = 62) => {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const game = Game.create(content, settingScenarios(content, setting)[0]!.id, {
    seed,
    player: { name: 'Maya', pronouns: 'she', age: 27 },
    options: { 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never' },
  });
  syncCivicStreets(game);
  return game;
};

describe('Slice 2 visual — era justice props & OpenWorld tribunal spots', () => {
  it('builds >=10 procedural parts across all 5 era families', () => {
    const eras: CivicEraStyle[] = ['medieval', 'industrial', 'modern', 'arcane', 'scifi'];
    for (const era of eras) {
      expect(justicePropParts(era).length).toBeGreaterThanOrEqual(10);
    }
  });

  it('places justice tribunal spots on civic aprons without altering sitesOf order', () => {
    const game = makeWorld('city');
    const beforeSites = sitesOf(game.world).map((s) => s.id);
    const ow = new OpenWorld(game.world);
    ow.refresh();
    let found = 0;
    for (const cx of [-2, -1, 0, 1, 2]) {
      for (const cy of [-2, -1, 0, 1, 2]) {
        const spots = ow.chunk(cx, cy).justiceSpots ?? [];
        found += spots.length;
        for (const s of spots) {
          expect(ow.justiceNear(s.x, s.z, 5).length).toBeGreaterThanOrEqual(1);
        }
      }
    }
    expect(found).toBeGreaterThanOrEqual(1);
    expect(sitesOf(game.world).map((s) => s.id)).toEqual(beforeSites);
  });
});
