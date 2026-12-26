import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, settingScenarios } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { MONEY, shopStockOf } from '@lifesim/mod-core-life';
import {
  deliverPalletToShop,
  ensureIndustryWorld,
  facilitiesOf,
  facilityOf,
  inferIndustryEra,
  runFacilityProcess,
  shopFullnessOf,
  shopStockStateOf,
  stepIndustrySupply,
  supplyPriceFactor,
  supplyStatusLabel,
} from '../src';

const start = (setting = 'city', seed = 11, options: Record<string, string> = {}) => {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const game = Game.create(content, settingScenarios(content, setting)[0]!.id, {
    seed,
    player: { name: 'Elena', pronouns: 'she', age: 29 },
    options: { 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never', 'economy.supply': 'living', ...options },
  });
  game.emit('stats.set', { who: game.player.id, values: { [MONEY]: 1500 } });
  return { content, game };
};

describe('Slice 1 — @lifesim/mod-industry supply chains, shop stockrooms & persistent workers', () => {
  it('spawns deterministic era-matched facilities and persistent workers without perturbing game.rng', () => {
    for (const [setting, expectedEra] of [
      ['city', 'modern'],
      ['aldermere', 'medieval'],
      ['ironbridge', 'industrial'],
      ['highspire', 'arcane'],
      ['farlight', 'scifi'],
    ] as const) {
      const { content, game } = start(setting, 7);
      const rngBefore = game.rng.snapshot();
      ensureIndustryWorld(game);
      expect(game.rng.snapshot()).toEqual(rngBefore);
      expect(inferIndustryEra(game.world)).toBe(expectedEra);

      const facs = facilitiesOf(game.world);
      expect(facs.length).toBe(5);
      for (const f of facs) {
        expect(f.era).toBe(expectedEra);
        expect(f.workers.length).toBeGreaterThanOrEqual(1);
        expect(game.world.characters[f.workers[0]!]).toBeTruthy();
      }
      expect(Game.replay(content, game.log).world).toEqual(game.world);
    }
  });

  it('runs mining, oil refining, sawmill, manufacturing & warehouse pallet delivery chains', () => {
    const { content, game } = start('city', 13);
    ensureIndustryWorld(game);

    // Mining & smelting: raw-ore + coal-seam -> iron-ingot -> steel-plate
    expect(runFacilityProcess(game, 'industry.mine', 'mine.extract-ore', game.player.id).ok).toBe(true);
    expect(runFacilityProcess(game, 'industry.mine', 'mine.smelt-iron', game.player.id).ok).toBe(true);
    expect(runFacilityProcess(game, 'industry.mine', 'mine.roll-steel', game.player.id).ok).toBe(true);
    expect(game.has(game.player.id, 'steel-plate')).toBeGreaterThanOrEqual(1);

    // Oil pumping & fractional distillation
    expect(runFacilityProcess(game, 'industry.oil-refinery', 'oil.pump-crude', game.player.id).ok).toBe(true);
    expect(runFacilityProcess(game, 'industry.oil-refinery', 'oil.distill-fuel', game.player.id).ok).toBe(true);
    expect(game.has(game.player.id, 'refined-fuel')).toBeGreaterThanOrEqual(1);
    expect(game.has(game.player.id, 'lubricant-oil')).toBeGreaterThanOrEqual(1);

    // Sawmill: timber -> debark -> planks + wood pulp
    expect(runFacilityProcess(game, 'industry.sawmill', 'saw.haul-timber', game.player.id).ok).toBe(true);
    expect(runFacilityProcess(game, 'industry.sawmill', 'saw.debark', game.player.id).ok).toBe(true);
    expect(runFacilityProcess(game, 'industry.sawmill', 'saw.mill-planks', game.player.id).ok).toBe(true);
    expect(game.has(game.player.id, 'lumber-plank')).toBeGreaterThanOrEqual(2);

    // Factory & warehouse palletizing
    expect(runFacilityProcess(game, 'industry.factory', 'fac.machine-parts', game.player.id).ok).toBe(true);
    expect(runFacilityProcess(game, 'industry.factory', 'fac.package-goods', game.player.id).ok).toBe(true);
    expect(runFacilityProcess(game, 'industry.warehouse', 'wh.pack-pallet', game.player.id).ok).toBe(true);
    expect(game.has(game.player.id, 'supply-pallet')).toBeGreaterThanOrEqual(1);

    // Deliver pallet to a shop stockroom
    const shop = Object.keys(game.world.places).find((id) => !!shopStockStateOf(game.world, id))!;
    const s = shopStockStateOf(game.world, shop)!;
    const lowItems = Object.fromEntries(Object.keys(s.items).map((k) => [k, 2]));
    game.emit('industry.shop-stock', { placeId: shop, shop: { ...s, items: lowItems, fullness: 0.17, shortageLevel: 2 } });
    expect(supplyPriceFactor(game, shop)).toBeCloseTo(1.25, 2);
    expect(supplyStatusLabel(game.world, shop)).toMatch(/Shortage/i);

    const delivered = deliverPalletToShop(game, shop, game.player.id);
    expect(delivered.ok).toBe(true);
    expect(shopFullnessOf(game.world, shop)).toBeGreaterThan(0.45);
    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });

  it('draws down shop stock on buy, enforces strict out-of-stock, pauses modern facilities on power cut, and ticks daily', () => {
    const { content, game } = start('city', 19, { 'economy.supply': 'strict' });
    ensureIndustryWorld(game);
    const shopId = Object.keys(game.world.places).find((id) => !!shopStockStateOf(game.world, id) && game.isOpen(game.world.places[id]!))!;
    const s = shopStockStateOf(game.world, shopId)!;
    const itemId = Object.keys(s.items)[0]!;
    const itemDef = game.content.items.require(itemId);

    // Buying 1 unit decrements tracked shop stock
    game.emit('move', { who: game.player.id, to: shopId });
    const beforeQty = shopStockOf(game, shopId, itemDef)!;
    const buyOpt = game.options(game.player.id, { action: 'core-life.buy' }).find((o) => o.key === `core-life.buy||${itemId}`);
    expect(buyOpt?.enabled).toBe(true);
    game.perform(buyOpt!.key);
    expect(shopStockOf(game, shopId, itemDef)).toBe(beforeQty - 1);

    // Zero stock blocks purchase in strict mode
    const curShop = shopStockStateOf(game.world, shopId)!;
    game.emit('industry.shop-stock', { placeId: shopId, shop: { ...curShop, items: { ...curShop.items, [itemId]: 0 }, fullness: 0.2 } });
    const blockedOpt = game.options(game.player.id, { action: 'core-life.buy' }).find((o) => o.key === `core-life.buy||${itemId}`);
    expect(blockedOpt?.enabled).toBe(false);
    expect(blockedOpt?.reason).toMatch(/Out of stock/i);

    // Power cut pauses modern facilities
    const mine = facilityOf(game.world, 'industry.mine')!;
    game.emit('flag.set', { key: 'power', value: { grids: { main: { cuts: { [mine.district]: { since: game.world.time } } } } } });
    stepIndustrySupply(game);
    expect(facilityOf(game.world, 'industry.mine')?.status).toBe('no-power');

    // Clear power cut and tick next day
    game.emit('flag.set', { key: 'power', value: { grids: {} } });
    game.emit('time.advance', { to: game.world.time + 1440 });
    stepIndustrySupply(game);
    expect(facilityOf(game.world, 'industry.mine')?.status).toBe('active');
    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });
});
