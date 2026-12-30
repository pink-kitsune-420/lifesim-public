import { describe, expect, it } from 'vitest';
import { ADULT_AGE, Game, loadMods, MINUTES_PER_DAY, type SaveFile } from '@lifesim/engine';
import {
  buildDefaultAtlas,
  BUNDLED_MODS,
  checkPack,
  compileUniversePack,
  DEFAULT_MODS,
  macroStateOf,
  modsForSetting,
  packToMod,
  REGION_ROUTES_REGISTRY,
  regionChainForDistrict,
  REGIONS_REGISTRY,
  resolveAtlas,
  routesFromRegion,
  settingScenarios,
  stepWorldAtlas,
  UNIVERSE_TEMPLATES,
  updateRegionMacro,
  WORLD_ATLAS_FLAG,
} from '../src/index';

function bootSetting(settingId: string, seed = 42) {
  const mods = modsForSetting(BUNDLED_MODS, settingId, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const sc = settingScenarios(content, settingId)[0]!;
  const game = Game.create(content, sc.id, {
    seed,
    player: { name: 'Wren', pronouns: 'she', age: ADULT_AGE },
  });
  return { content, game };
}

describe('World Atlas hierarchy & deterministic macro ticks', () => {
  it('wraps city, aldermere, stone-hearth, town, and farlight while preserving every District.id and Place.id verbatim', () => {
    const cases: { id: string; expectArea?: string; expectMultiGround?: boolean }[] = [
      { id: 'city', expectArea: 'city.linden' },
      { id: 'aldermere', expectArea: 'aldermere.manor' },
      { id: 'stone-hearth' },
      { id: 'town', expectArea: 'town.bay' },
      { id: 'farlight', expectMultiGround: true },
    ];

    for (const c of cases) {
      const { game } = bootSetting(c.id, 17);
      const districtIdsBefore = Object.keys(game.world.districts).sort();
      const placeIdsBefore = Object.keys(game.world.places).sort();

      const atlas = resolveAtlas(game);
      expect(game.content.customRegistry(REGIONS_REGISTRY)).toBeTruthy();
      expect(game.content.customRegistry(REGION_ROUTES_REGISTRY)).toBeTruthy();

      expect(Object.keys(game.world.districts).sort()).toEqual(districtIdsBefore);
      expect(Object.keys(game.world.places).sort()).toEqual(placeIdsBefore);

      // Every playable district resolves to a root-first chain ending in a settlement that contains it verbatim.
      for (const dId of districtIdsBefore) {
        const chain = regionChainForDistrict(game, dId);
        expect(chain.length, `${c.id}:${dId}`).toBeGreaterThanOrEqual(2);
        const leaf = chain.at(-1)!;
        expect(leaf.kind).toBe('settlement');
        expect(leaf.districtIds).toContain(dId);
        expect(atlas.districtToSettlement[dId]).toBe(leaf.id);
        expect(chain[0]!.kind === 'planet' || chain[0]!.kind === 'country').toBe(true);
        const routes = routesFromRegion(game, leaf.id);
        expect(routes.length, `${c.id}:${leaf.id} should have routes`).toBeGreaterThan(0);
      }

      if (c.expectArea) {
        expect(atlas.nodes[c.expectArea]).toBeDefined();
        expect(atlas.nodes[c.expectArea]!.kind).toBe('settlement');
      }

      if (c.expectMultiGround) {
        const planets = Object.values(atlas.nodes).filter((n) => n.kind === 'planet');
        expect(planets.length).toBeGreaterThanOrEqual(2);
        const spaceRoutes = atlas.routes.filter((r) => r.mode === 'space');
        expect(spaceRoutes.length).toBeGreaterThan(0);
      }
    }
  });

  it('produces identical macro ticks across twin seeded games and never mutates game.rng', () => {
    const a = bootSetting('city', 123);
    const b = bootSetting('city', 123);

    const rngBeforeA = JSON.stringify(a.game.rng.state);
    const rngBeforeB = JSON.stringify(b.game.rng.state);

    buildDefaultAtlas(a.game.world);
    const atlasA = resolveAtlas(a.game);
    const sid = atlasA.districtToSettlement[Object.keys(a.game.world.districts)[0]!]!;
    regionChainForDistrict(a.game, Object.keys(a.game.world.districts)[0]!);
    routesFromRegion(a.game, sid);
    macroStateOf(a.game, sid);
    expect(JSON.stringify(a.game.rng.state)).toBe(rngBeforeA);

    stepWorldAtlas(a.game);
    stepWorldAtlas(b.game);
    expect(JSON.stringify(a.game.rng.state)).toBe(rngBeforeA);
    expect(JSON.stringify(b.game.rng.state)).toBe(rngBeforeB);
    expect(macroStateOf(a.game, sid)).toEqual(macroStateOf(b.game, sid));

    updateRegionMacro(a.game, sid, { supplyIndex: 77, tariffRate: 0.12 });
    updateRegionMacro(b.game, sid, { supplyIndex: 77, tariffRate: 0.12 });
    expect(JSON.stringify(a.game.rng.state)).toBe(rngBeforeA);
    expect(macroStateOf(a.game, sid).supplyIndex).toBe(77);
    expect(macroStateOf(a.game, sid).tariffRate).toBe(0.12);

    expect(a.game.content.events.get('world.region.tick')?.noise).toBe(true);
    expect(a.game.content.events.get('world.region.update')?.noise).toBe(true);
  });

  it('loads a v0.11.0-alpha legacy save without worldAtlas, advances 3 days, replays cleanly, and compacts noise ticks', () => {
    const { content, game: fresh } = bootSetting('city', 99);
    const legacy = JSON.parse(JSON.stringify(fresh.save())) as SaveFile;
    delete legacy.world.flags[WORLD_ATLAS_FLAG];
    expect(legacy.mods.find((m) => m.id === 'core-life')?.version).toBe('0.3.5');

    const { game, warnings, migrated } = Game.load(content, legacy);
    expect(warnings).toEqual([]);
    expect(migrated).toEqual([]);

    // Works even before the first macro tick runs.
    const dId = Object.keys(game.world.districts)[0]!;
    const sid = regionChainForDistrict(game, dId).at(-1)!.id;
    const baseline = macroStateOf(game, sid);
    expect(baseline.regionId).toBe(sid);
    expect(baseline.supplyIndex).toBeGreaterThanOrEqual(15);
    expect(baseline.supplyIndex).toBeLessThanOrEqual(95);

    game.advance(3 * MINUTES_PER_DAY);
    const tickEventsBefore = game.log.filter((e) => e.type === 'world.region.tick').length;
    expect(tickEventsBefore).toBeGreaterThanOrEqual(3);
    expect(game.world.flags[WORLD_ATLAS_FLAG]).toBeDefined();

    // Exact replay parity.
    expect(Game.replay(content, game.log).world).toEqual(game.world);

    // Compaction folds noise ticks into checkpoint while preserving exact world state & replay parity.
    const beforeState = structuredClone(game.world);
    const beforeLogLen = game.log.length;
    const compacted = game.compact({ keepMinutes: 0, minFold: 1 });
    expect(compacted).not.toBeNull();
    expect(compacted!.folded).toBeGreaterThan(0);
    expect(game.log.length).toBeLessThan(beforeLogLen);
    expect(game.log.filter((e) => e.type === 'world.region.tick').length).toBe(0);
    expect(game.world).toEqual(beforeState);
    expect(Game.replay(content, game.log).world).toEqual(beforeState);
  });

  it('emits regions and regionRoutes from compileUniversePack and validates them in packToMod and checkPack', () => {
    // Multi-body template
    const multi = compileUniversePack({
      ...UNIVERSE_TEMPLATES[0]!,
      name: 'Atlas Multi Test',
      seed: 4242,
    });
    expect(multi.summary.regions).toBeGreaterThanOrEqual(4);
    expect(multi.summary.routes).toBeGreaterThanOrEqual(1);
    expect(multi.summary.regionPreview.length).toBeGreaterThanOrEqual(2);
    expect(multi.summary.routePreview.length).toBeGreaterThanOrEqual(1);

    const settings = BUNDLED_MODS.filter((m) => m.tags?.includes('setting')).map((m) => m.id);
    const parsedMulti = packToMod(multi.packJson, settings);
    expect(parsedMulti.ok).toBe(true);
    if (!parsedMulti.ok) return;
    expect(parsedMulti.pack.regions?.length).toBe(multi.summary.regions);
    expect(parsedMulti.pack.regionRoutes?.length).toBe(multi.summary.routes);

    // Boot compiled pack and verify registry-sourced atlas covers every district verbatim.
    const { content: baseContent } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'city', DEFAULT_MODS));
    const checkIssues = checkPack(parsedMulti.pack, baseContent, settingScenarios(baseContent, 'city')[0]!.id);
    expect(checkIssues.filter((i) => i.severity === 'error')).toEqual([]);

    const packMod = parsedMulti.mod;
    const allMods = [...BUNDLED_MODS, packMod];
    const reqs = ['core-life', 'social', 'work', 'spacecraft', 'factions', 'governments', packMod.id].filter((id) =>
      allMods.some((m) => m.id === id),
    );
    const { content: uContent } = loadMods(allMods, reqs);
    const sc = uContent.scenarios.all().find((s) => s.id === `${multi.packId}.start`)!;
    const uGame = Game.create(uContent, sc.id, {
      seed: 7,
      player: { name: 'Vera', pronouns: 'she', age: ADULT_AGE },
    });
    const uAtlas = resolveAtlas(uGame);
    expect(uAtlas.source).toBe('registry');
    for (const dId of Object.keys(uGame.world.districts)) {
      const chain = regionChainForDistrict(uGame, dId);
      expect(chain.length).toBeGreaterThanOrEqual(4);
      expect(chain.at(-1)!.districtIds).toContain(dId);
    }

    // Invalid pack regions / routes caught by packToMod.
    const bad = packToMod(
      {
        format: 'lifesim-pack',
        id: 'bad-atlas',
        name: 'Bad Atlas',
        version: '0.1.0',
        regions: [
          { id: 'bad-atlas.r1', name: 'Self Loop', kind: 'region', parentId: 'bad-atlas.r1' },
          { id: 'bad-atlas.r2', name: 'Ghost Parent', kind: 'settlement', parentId: 'bad-atlas.missing', districtIds: ['bad-atlas.ghost'] },
        ],
        regionRoutes: [{ id: 'bad-atlas.rt1', from: 'bad-atlas.r1', to: 'bad-atlas.r1', mode: 'road', distanceKm: -5, travelMinutes: 0 }],
      },
      settings,
    );
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errors.some((e) => e.includes('parentId'))).toBe(true);
      expect(bad.errors.some((e) => e.includes('distanceKm'))).toBe(true);
      expect(bad.errors.some((e) => e.includes('travelMinutes'))).toBe(true);
    }
  });
});
