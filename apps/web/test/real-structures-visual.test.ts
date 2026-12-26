import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  dispatchBrigadeToPlace,
  igniteBuilding,
  modsForSetting,
  settingScenarios,
  type BrigadeStyle,
} from '@lifesim/bundled';
import { brigadeRigParts, buildingHazardOverlays } from '../src/lib/world/hazard-props';
import { OpenWorld } from '../src/lib/world/open-world';
import { hazardMovers } from '../src/lib/world/station-movers';

const STYLES: readonly BrigadeStyle[] = ['fire-engine', 'steam-pumper', 'bucket-cart', 'arcane-ward', 'foam-rover'];

const makeCity = () => {
  const mods = modsForSetting(BUNDLED_MODS, 'city', DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  return Game.create(content, settingScenarios(content, 'city')[0]!.id, {
    seed: 23,
    player: { name: 'Ada', pronouns: 'she', age: 29 },
    options: { 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never', 'building.fire': 'on' },
  });
};

describe('Track 2 visual — brigade rigs, hazard overlays, OpenWorld & live hazardMovers', () => {
  it('builds rich procedural geometry for all 5 era brigade rigs and hazard overlays', () => {
    for (const style of STYLES) {
      const parts = brigadeRigParts(style);
      expect(parts.length).toBeGreaterThanOrEqual(12);
    }

    const fireOv = buildingHazardOverlays(8, 8, 6, { fire: 60 });
    expect(fireOv.some((p) => p.glow)).toBe(true);

    const dampCharOv = buildingHazardOverlays(8, 8, 6, { charred: 40, damp: 45, gutterBlocked: true });
    expect(dampCharOv.length).toBeGreaterThanOrEqual(8);
  });

  it('populates hazardSites, parks brigade rig, invalidates chunk cache, and emits live flames/smoke/spray movers', () => {
    const game = makeCity();
    const cafe = game.world.places['oldtown.cafe']!;
    const ow = new OpenWorld(game.world);
    expect(ow.chunk(0, 0).hazardSites ?? []).toEqual([]);

    // Ignite & dispatch brigade — chunk refreshes automatically on refresh()
    expect(igniteBuilding(game, cafe.id, 'electrical', 58)).toBe(true);
    expect(dispatchBrigadeToPlace(game, cafe.id, game.player.id).ok).toBe(true);
    // Advance past ETA so brigade is actively spraying
    game.emit('time.advance', { to: game.world.time + 30 });
    ow.refresh();

    const c = ow.chunk(0, 0);
    const hs = c.hazardSites?.find((s) => s.placeId === cafe.id);
    expect(hs).toBeTruthy();
    expect(hs!.fire).toBeGreaterThan(0);
    expect(hs!.brigade?.spraying).toBe(true);
    expect(c.objects.some((o) => o.id.includes(`brigade:${cafe.id}:fire-engine`))).toBe(true);
    expect(ow.hazardsNear(hs!.x, hs!.z, 5).length).toBeGreaterThanOrEqual(1);

    const movers = hazardMovers(game.world, ow, hs!.x, hs!.z, 3.2);
    expect(movers.some((m) => m.id.startsWith('hz-flame:'))).toBe(true);
    expect(movers.some((m) => m.id.startsWith('hz-smoke:'))).toBe(true);
    expect(movers.some((m) => m.id.startsWith('hz-spray:'))).toBe(true);
  });
});
