import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, ensureSanitationWorld, modsForSetting, sanitationAtDistrict, settingScenarios, sitesOf } from '@lifesim/bundled';
import { OpenWorld } from '../src/lib/world/open-world';
import { buildWaterProp, WATER_SIZES, type WaterKind } from '../src/lib/world/water-props';
import { sanitationMovers } from '../src/lib/world/water-scene';

const makeWorld = (setting: string) => {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const game = Game.create(content, settingScenarios(content, setting)[0]!.id, {
    seed: 51,
    player: { name: 'Iris', pronouns: 'she', age: 27 },
    options: { 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never', 'water.sanitation': 'gentle' },
  });
  ensureSanitationWorld(game);
  return game;
};

describe('Slice 3 visual — sanitation props, collision-free OpenWorld sites & live movers', () => {
  it('builds rich procedural geometry (>=10 parts) for all 4 new sanitation WaterKinds', () => {
    for (const kind of ['privy-cesspit', 'septic-tank', 'aeration-basin', 'rune-cistern'] as WaterKind[]) {
      const [w, d] = WATER_SIZES[kind];
      const parts = buildWaterProp(kind, w, d);
      expect(parts.length).toBeGreaterThanOrEqual(10);
    }
  });

  it('places sanitationSpots in city, aldermere, and highspire without altering sitesOf order', () => {
    for (const setting of ['city', 'aldermere', 'highspire']) {
      const game = makeWorld(setting);
      const before = sitesOf(game.world).map((s) => s.id);
      const ow = new OpenWorld(game.world);
      const dist = game.place(game.player.location).district;
      const site = sanitationAtDistrict(game.world, dist)!;
      expect(site).toBeTruthy();

      const door = ow.doorOf(game.player.location);
      if (door) ow.chunkAt(door.x, door.z);
      let found: ReturnType<OpenWorld['sanitationNear']>[number] | undefined;
      for (const cx of [-2, -1, 0, 1, 2]) {
        for (const cy of [-2, -1, 0, 1, 2]) {
          const match = ow.chunk(cx, cy).sanitationSpots?.find((s) => s.siteId === site.id);
          if (match) found = match;
        }
      }
      expect(found).toBeTruthy();
      expect(ow.sanitationNear(found!.x, found!.z, 5).length).toBeGreaterThanOrEqual(1);
      expect(sitesOf(game.world).map((s) => s.id)).toEqual(before);

      const movers = sanitationMovers(game.world, ow, found!.x, found!.z, 2.0);
      if (setting === 'city') {
        expect(movers.some((m) => m.id.startsWith('san-bubble:'))).toBe(true);
        expect(movers.some((m) => m.id.startsWith('san-flare:'))).toBe(true);
      } else if (setting === 'aldermere') {
        expect(movers.some((m) => m.id.startsWith('san-odor:'))).toBe(true);
      } else if (setting === 'highspire') {
        expect(movers.some((m) => m.id.startsWith('san-rune:'))).toBe(true);
      }
    }
  });
});
