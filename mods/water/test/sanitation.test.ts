import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, settingScenarios } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { foulAt, keepWater, keptAt, MONEY } from '@lifesim/mod-core-life';
import { dayOn, yieldOf, type Bed, type CropKind } from '../../farming/src';
import {
  compostSludge,
  emptyCesspit,
  ensureSanitationWorld,
  inferSanitationEra,
  operateTreatmentStage,
  sanitationAtDistrict,
  sanitationOf,
  sanitationSitesOf,
  stepSanitation,
  useReclaimedWater,
  waterOf,
} from '../src';

const start = (setting = 'city', seed = 41, options: Record<string, string> = {}) => {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const game = Game.create(content, settingScenarios(content, setting)[0]!.id, {
    seed,
    player: { name: 'Vera', pronouns: 'she', age: 28 },
    options: {
      'power.cuts': 'never',
      'water.trouble': 'some',
      'water.sanitation': 'gentle',
      'gas.cuts': 'never',
      ...options,
    },
  });
  game.emit('stats.set', { who: game.player.id, values: { [MONEY]: 1200 } });
  return { content, game };
};

describe('Slice 3 — cesspits, privies, sewage treatment chains & farm compost', () => {
  it('infers sanitation eras cleanly and spawns deterministic sites without touching game.rng', () => {
    for (const [setting, expected] of [
      ['city', 'modern'],
      ['aldermere', 'medieval'],
      ['ironbridge', 'industrial'],
      ['highspire', 'arcane'],
      ['farlight', 'scifi'],
    ] as const) {
      const { content, game } = start(setting, 7);
      const rngBefore = game.rng.snapshot();
      ensureSanitationWorld(game);
      expect(game.rng.snapshot()).toEqual(rngBefore);
      expect(inferSanitationEra(game.world)).toBe(expected);
      expect(sanitationSitesOf(game.world).length).toBeGreaterThanOrEqual(1);
      expect(Game.replay(content, game.log).world).toEqual(game.world);
    }
  });

  it('fills cesspits across modes, triggers realistic groundwater fouling, and empties/composts with quicklime', () => {
    const gentle = start('aldermere', 15, { 'water.sanitation': 'gentle' });
    const realistic = start('aldermere', 15, { 'water.sanitation': 'realistic', 'water.trouble': 'some' });
    const off = start('aldermere', 15, { 'water.sanitation': 'off' });

    for (const { game } of [gentle, realistic, off]) ensureSanitationWorld(game);
    const siteG = sanitationSitesOf(gentle.game.world)[0]!;
    const siteR = sanitationSitesOf(realistic.game.world)[0]!;
    const siteO = sanitationSitesOf(off.game.world)[0]!;
    expect(siteG.kind).toBe('privy-cesspit');

    const beforeG = siteG.fill;
    const beforeO = siteO.fill;
    const rngBefore = realistic.game.rng.snapshot();
    stepSanitation(gentle.game);
    stepSanitation(realistic.game);
    stepSanitation(off.game);
    expect(realistic.game.rng.snapshot()).toEqual(rngBefore);

    expect(sanitationOf(gentle.game.world).sites[siteG.id]!.fill).toBeGreaterThan(beforeG);
    expect(sanitationOf(realistic.game.world).sites[siteR.id]!.fill).toBeGreaterThan(sanitationOf(gentle.game.world).sites[siteG.id]!.fill);
    expect(sanitationOf(off.game.world).sites[siteO.id]!.fill).toBe(beforeO);

    // Push realistic cesspit to 94% -> next step overflows and fouls groundwater
    const curR = sanitationOf(realistic.game.world);
    realistic.game.emit('water.sanitation', {
      state: { ...curR, sites: { ...curR.sites, [siteR.id]: { ...curR.sites[siteR.id]!, fill: 94, overflowing: false } } },
    });
    stepSanitation(realistic.game);
    expect(sanitationOf(realistic.game.world).sites[siteR.id]!.overflowing).toBe(true);
    expect(waterOf(realistic.game.world).troubles[`foul:${siteR.district}`]).toBeTruthy();

    // Check boil-water helper aligns if district has piped water
    const distPlace = Object.values(realistic.game.world.places).find((p) => p.district === siteR.district);
    if (distPlace && !distPlace.tags.includes('no-pipes') && siteR.district === 'market-ward') {
      expect(foulAt(realistic.game.world, distPlace.id)).toBeTruthy();
    }

    // Empty with quicklime -> less hygiene loss, compost + sludge output
    const me = realistic.game.player.id;
    realistic.game.give(me, 'quicklime-sack', 1);
    const hyBefore = realistic.game.stat(me, 'need.hygiene');
    const emptied = emptyCesspit(realistic.game, me, siteR.id);
    expect(emptied.ok).toBe(true);
    expect(emptied.usedLime).toBe(true);
    expect(sanitationOf(realistic.game.world).sites[siteR.id]!.fill).toBe(0);
    expect(sanitationOf(realistic.game.world).sites[siteR.id]!.overflowing).toBe(false);
    expect(hyBefore - realistic.game.stat(me, 'need.hygiene')).toBeLessThanOrEqual(10);
    expect(realistic.game.has(me, 'compost-fertilizer')).toBeGreaterThanOrEqual(1);
    expect(realistic.game.has(me, 'raw-sludge')).toBeGreaterThanOrEqual(1);

    // Compost sludge + quicklime -> 2x fertilizer
    realistic.game.give(me, 'quicklime-sack', 1);
    expect(compostSludge(realistic.game, me).ok).toBe(true);
    expect(realistic.game.has(me, 'compost-fertilizer')).toBeGreaterThanOrEqual(3);

    expect(Game.replay(realistic.content, realistic.game.log).world).toEqual(realistic.game.world);
  });

  it('runs all 4 treatment stages, handles power cuts, refills tanks with reclaimed water, and extends water.net panel', () => {
    const { content, game } = start('city', 23);
    const me = game.player.id;
    ensureSanitationWorld(game);
    const dist = game.place(game.player.location).district;
    const site = sanitationAtDistrict(game.world, dist)!;
    expect(site.kind).toBe('treatment-works');

    // Run 4 full stages -> harvest compost, reclaimed water, biogas & Lore Codex
    for (let i = 0; i < 4; i++) {
      const res = operateTreatmentStage(game, me, site.id);
      expect(res.ok).toBe(true);
      if (i === 3) expect(res.completedCycle).toBe(true);
    }
    expect(game.has(me, 'compost-fertilizer')).toBeGreaterThanOrEqual(2);
    expect(game.has(me, 'reclaimed-water')).toBeGreaterThanOrEqual(1);
    expect(game.has(me, 'biogas-canister')).toBeGreaterThanOrEqual(1);
    expect(((game.world.flags.lore as unknown as { id: string }[] | undefined) ?? []).some((l) => l.id.startsWith('sanitation-cycle:'))).toBe(true);

    // Power cut causes treatment fill to climb
    const curFill = sanitationAtDistrict(game.world, dist)!.fill;
    game.emit('flag.set', { key: 'power', value: { grids: { main: { cuts: { [dist]: { since: game.world.time } } } } } });
    stepSanitation(game);
    expect(sanitationAtDistrict(game.world, dist)!.fill).toBeGreaterThan(curFill);

    // Reclaimed water tops up household water tank
    const home = game.char(me).homeId!;
    game.emit('move', { who: me, to: home });
    keepWater(game, home, 10);
    expect(useReclaimedWater(game, me).ok).toBe(true);
    expect(keptAt(game.world, home)).toBe(35);

    // Existing water.net panel includes Sanitation row without adding new SLOTS.me panel IDs
    const panel = game.content.panels.get('water.net')!;
    const rendered = JSON.stringify(panel.render(game, { viewer: me }));
    expect(rendered).toContain('Sewage Treatment Plant');

    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });

  it('boosts crop growth and harvest yield when compost fertilizer is applied to a bed', () => {
    const { content, game } = start('aldermere', 33);
    const crop = game.content.customRegistry<CropKind>('crops')!.all()[0]!;
    const plainBed: Bed = { id: 'test#0', crop: crop.id, growth: 0.2, water: 80, weeds: 0, health: 80 };
    const fertBed: Bed = { ...plainBed, id: 'test#1', fertilized: 5 };

    const plainNext = dayOn(plainBed, crop, 'sunny', 1);
    const fertNext = dayOn(fertBed, crop, 'sunny', 1);
    expect(fertNext.growth).toBeGreaterThan(plainNext.growth);
    expect(fertNext.fertilized).toBe(4);
    expect(plainNext.fertilized).toBeUndefined();

    // Final day decrements fertilized off cleanly
    const lastFert = dayOn({ ...fertBed, fertilized: 1 }, crop, 'sunny', 1);
    expect(lastFert.fertilized).toBeUndefined();

    // Harvest yield boost
    const plainYield = yieldOf(game, { ...plainBed, growth: 1, health: 100 }, game.player.id)[0]!.qty;
    const fertYield = yieldOf(game, { ...fertBed, growth: 1, health: 100 }, game.player.id)[0]!.qty;
    expect(fertYield).toBeGreaterThan(plainYield);

    // farming.fertilize action consumes compost-fertilizer from inventory
    const me = game.player.id;
    const gardenPlace = Object.values(game.world.places).find((p) => p.tags.includes('cottage') || p.tags.includes('farm'));
    if (gardenPlace) {
      game.emit('move', { who: me, to: gardenPlace.id });
      game.give(me, 'compost-fertilizer', 1);
      const opts = game.options(me, { action: 'farming.fertilize' });
      expect(opts.length).toBeGreaterThan(0);
      game.perform(opts[0]!.key);
      expect(game.has(me, 'compost-fertilizer')).toBe(0);
    }

    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });
});
