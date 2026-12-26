import { describe, expect, it } from 'vitest';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  ensureHusbandrySites,
  ensureIndustryWorld,
  modsForSetting,
  settingScenarios,
  sitesOf,
  stepCaravans,
  type IndustryEra,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { barnPaddockParts, caravanVehicleParts } from '../src/lib/world/caravan-props';
import { collectLivingMapPins } from '../src/lib/world/living-map-pois';
import { OpenWorld } from '../src/lib/world/open-world';

const makeWorld = (setting: string, seed = 81) => {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const game = Game.create(content, settingScenarios(content, setting)[0]!.id, {
    seed,
    player: { name: 'Vera', pronouns: 'she', age: 29 },
    options: { 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never' },
  });
  if (content.isLoaded('animals')) ensureHusbandrySites(game);
  if (content.isLoaded('industry')) {
    ensureIndustryWorld(game);
    stepCaravans(game);
  }
  return game;
};

describe('Slice 4 visual — barn/paddock props, trade caravans & ExteriorMap living-world pins', () => {
  it('builds >=10 procedural parts for barns and caravans across all 5 era families', () => {
    const eras: IndustryEra[] = ['medieval', 'industrial', 'modern', 'arcane', 'scifi'];
    for (const era of eras) {
      expect(barnPaddockParts(era, 85).length).toBeGreaterThanOrEqual(10);
      expect(barnPaddockParts(era, 25).length).toBeGreaterThanOrEqual(10);
      expect(caravanVehicleParts(era).length).toBeGreaterThanOrEqual(10);
    }
  });

  it('adds barn & caravan spots in OpenWorld without altering sitesOf order and collects living map pins safely', () => {
    for (const setting of ['city', 'aldermere', 'highspire', 'farlight']) {
      const game = makeWorld(setting);
      const beforeSites = sitesOf(game.world).map((s) => s.id);
      const ow = new OpenWorld(game.world);
      ow.refresh();
      const pins = collectLivingMapPins(game);
      expect(pins.length).toBeGreaterThanOrEqual(1);
      expect(sitesOf(game.world).map((s) => s.id)).toEqual(beforeSites);
    }
  });
});
