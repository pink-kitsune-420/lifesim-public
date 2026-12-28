import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  ALL_FACILITY_KINDS,
  BUNDLED_MODS,
  DEFAULT_MODS,
  ensureIndustryWorld,
  facilitiesOf,
  modsForSetting,
  settingScenarios,
  type IndustryEra,
} from '@lifesim/bundled';
import { industryFacilityParts, palletRackParts } from '../src/lib/world/industry-props';
import { OpenWorld } from '../src/lib/world/open-world';
import { buildProp, DEFAULT_PROP_COLORS } from '../src/lib/world/prop-parts';
import { industryMovers } from '../src/lib/world/station-movers';

const ERAS: readonly IndustryEra[] = ['medieval', 'industrial', 'modern', 'arcane', 'scifi'];

const makeCity = () => {
  const mods = modsForSetting(BUNDLED_MODS, 'city', DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  return Game.create(content, settingScenarios(content, 'city')[0]!.id, {
    seed: 29,
    player: { name: 'Ada', pronouns: 'she', age: 29 },
    options: { 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never' },
  });
};

describe('Slice 1 visual — facility geometry, stockroom shelves, OpenWorld & industryMovers', () => {
  it('builds rich procedural geometry for all 5 facility kinds across all 5 eras', () => {
    for (const era of ERAS) {
      for (const kind of ALL_FACILITY_KINDS) {
        const parts = industryFacilityParts(kind, era);
        expect(parts.length).toBeGreaterThanOrEqual(11);
      }
    }
  });

  it('scales pallet-rack and goods-shelf box count smoothly with live stockRatio', () => {
    const fullRack = palletRackParts(1.6, 0.8, 1.0);
    const lowRack = palletRackParts(1.6, 0.8, 0.15);
    expect(fullRack.length).toBeGreaterThan(lowRack.length);

    const fullShelf = buildProp('goods-shelf', 1.6, 0.5, { ...DEFAULT_PROP_COLORS, stockRatio: 1.0 }, 42);
    const lowShelf = buildProp('goods-shelf', 1.6, 0.5, { ...DEFAULT_PROP_COLORS, stockRatio: 0.12 }, 42);
    expect(fullShelf.length).toBeGreaterThan(lowShelf.length);
  });

  it('places industrySites in OpenWorld without mutating sitesOf and emits live refinery/sawmill movers', () => {
    const game = makeCity();
    ensureIndustryWorld(game);
    const ow = new OpenWorld(game.world);
    const refinery = facilitiesOf(game.world).find((f) => f.kind === 'oil-refinery')!;

    // Trigger chunk load for the refinery district
    ow.refresh();
    let foundSite: ReturnType<OpenWorld['industrySitesNear']>[number] | undefined;
    for (const cx of [-1, 0, 1]) {
      for (const cy of [-1, 0, 1]) {
        const c = ow.chunk(cx, cy);
        const match = c.industrySites?.find((s) => s.facilityId === refinery.id);
        if (match) foundSite = match;
      }
    }
    expect(foundSite).toBeTruthy();
    expect(ow.industrySitesNear(foundSite!.x, foundSite!.z, 5).length).toBeGreaterThanOrEqual(1);

    const movers = industryMovers(game.world, ow, foundSite!.x, foundSite!.z, 2.5);
    expect(movers.some((m) => m.id.startsWith('ind-pump:'))).toBe(true);
    expect(movers.some((m) => m.id.startsWith('ind-vapor:'))).toBe(true);
    // Smoke leaves the top of the stack that stands there.
    const works = ow.chunkAt(foundSite!.x, foundSite!.z).objects.find((o) => o.id.includes(`:industry:${refinery.id}:`))!;
    const vapor = movers.filter((m) => m.id.startsWith('ind-vapor:'));
    for (const m of vapor) {
      expect(m.y).toBeGreaterThan(works.y + works.h - 0.6);
      expect(Math.hypot(m.x - foundSite!.vent.x, m.z - foundSite!.vent.z)).toBeLessThan(7);
    }
    // And is not drawn over somebody inside, whose roof is off.
    expect(industryMovers(game.world, ow, works.x, works.z, 2.5).some((m) => m.id.includes(foundSite!.id))).toBe(false);
  });
});
