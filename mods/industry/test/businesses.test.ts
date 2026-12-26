import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  acquireBusiness,
  addSupplyContract,
  availableBusinessListings,
  businessAt,
  businessLoanOffer,
  businessMarkupFactor,
  businessesOf,
  ensureIndustryWorld,
  fireBusinessStaff,
  hireBusinessStaff,
  playerBusinessesOf,
  registerBusinessTemplate,
  registerExternalPriceModifier,
  registerExternalShopStock,
  setBusinessPolicy,
  shopStockStateOf,
  stepOwnedBusinesses,
  takeBusinessLoan,
  unregisterBusinessTemplate,
  unregisterExternalPriceModifier,
  unregisterExternalShopStock,
  workOwnerShift,
  BUNDLED_MODS,
  DEFAULT_MODS,
  modsForSetting,
  settingScenarios,
} from '@lifesim/bundled';

const makeGame = (setting = 'city', seed = 42, moneyStart = 3000) => {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const game = Game.create(content, settingScenarios(content, setting)[0]!.id, {
    seed,
    player: { name: 'Rowan', pronouns: 'they', age: 29 },
    options: { 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never' },
  });
  game.addStats(game.player.id, { money: moneyStart });
  ensureIndustryWorld(game);
  return { content, game };
};

describe('Slice 1 — player-owned businesses, staffing, contracts & P&L', () => {
  it('discovers era-matched listings across all 5 era families', () => {
    const city = makeGame('city').game;
    const alder = makeGame('aldermere').game;
    const iron = makeGame('ironbridge').game;
    const high = makeGame('highspire').game;
    const far = makeGame('farlight').game;

    expect(availableBusinessListings(city).length).toBeGreaterThan(0);
    expect(availableBusinessListings(alder).length).toBeGreaterThan(0);
    expect(availableBusinessListings(iron).some((l) => l.era === 'industrial')).toBe(true);
    expect(availableBusinessListings(high).some((l) => l.era === 'arcane')).toBe(true);
    expect(availableBusinessListings(far).some((l) => l.era === 'scifi')).toBe(true);
  });

  it('buys/leases, finances via bank expansion loan, hires/fires 18+ staff, and records lore milestone', () => {
    const { game } = makeGame('city', 11, 2500);
    const listings = availableBusinessListings(game);
    const shop = listings.find((l) => l.kind === 'shopfront') ?? listings[0]!;

    const offer = businessLoanOffer(game);
    expect(offer.principal).toBeGreaterThanOrEqual(600);
    const loan = takeBusinessLoan(game, shop.name);
    expect(loan.ok).toBe(true);

    const acq = acquireBusiness(game, game.player.id, shop.id, 'owned', { loanBillId: loan.billId, dailyLoanShare: loan.dailyShare });
    expect(acq.ok).toBe(true);
    const biz = acq.business!;
    expect(businessAt(game.world, biz.placeId)?.id).toBe(biz.id);
    expect(playerBusinessesOf(game).length).toBe(1);

    // Lore milestone for first acquisition
    const lore = (game.world.flags.lore as { id: string }[] | undefined) ?? [];
    expect(lore.some((e) => e.id.startsWith('business:first-acquired:'))).toBe(true);

    // Hire adult NPC, reject underage NPC cleanly
    const npcs = Object.values(game.world.characters).filter((c) => !c.isPlayer && c.age >= 18);
    expect(npcs.length).toBeGreaterThan(0);
    const hired = hireBusinessStaff(game, biz.id, npcs[0]!.id, 'clerk', 'day', 28);
    expect(hired.ok).toBe(true);
    expect(game.log.some((e) => e.type === 'business.hire')).toBe(true);
    expect((game.world.characters[npcs[0]!.id]!.flags.businessStaff as { businessId?: string })?.businessId).toBe(biz.id);

    // Verify hard 18+ gate even if an under-18 character existed in state
    const bad = { ...npcs[0]!, id: 'tmp.minor.test', age: 16 };
    game.world.characters[bad.id] = bad;
    const rejected = hireBusinessStaff(game, biz.id, bad.id, 'clerk', 'day', 20);
    expect(rejected.ok).toBe(false);
    expect(rejected.reason).toMatch(/18\+/);
    delete game.world.characters[bad.id];

    // Markup clamping & policy event
    setBusinessPolicy(game, biz.id, { markup: 1.8 });
    expect(game.log.some((e) => e.type === 'business.set-policy')).toBe(true);
    expect(businessAt(game.world, biz.placeId)?.markup).toBe(1.35);
    expect(businessMarkupFactor(game, biz.placeId)).toBeCloseTo(1.35, 2);

    setBusinessPolicy(game, biz.id, { markup: 0.4 });
    expect(businessAt(game.world, biz.placeId)?.markup).toBe(0.85);

    // Fire staff emits business.fire and clears flag
    const fired = fireBusinessStaff(game, biz.id, npcs[0]!.id);
    expect(fired.ok).toBe(true);
    expect(game.log.some((e) => e.type === 'business.fire')).toBe(true);
    expect(game.world.characters[npcs[0]!.id]!.flags.businessStaff).toBeFalsy();
  });

  it('runs supply contracts, daily restock, rolling 14-day ledger, and owner shift without mutating game.rng', () => {
    const { content, game } = makeGame('city', 77, 2500);
    const shop = availableBusinessListings(game).find((l) => l.kind === 'shopfront') ?? availableBusinessListings(game)[0]!;
    const biz = acquireBusiness(game, game.player.id, shop.id, 'leased').business!;
    const npc = Object.values(game.world.characters).find((c) => !c.isPlayer && c.age >= 18)!;
    hireBusinessStaff(game, biz.id, npc.id, 'manager', 'day', 25);
    setBusinessPolicy(game, biz.id, { markup: 1.15 });
    const ct = addSupplyContract(game, biz.id, 'industry.warehouse', 'packaged-goods', 4);
    expect(ct.ok).toBe(true);

    // Drop shop stock low to prove contract + staff restock
    const s = shopStockStateOf(game.world, biz.placeId);
    if (s) {
      const lowItems = Object.fromEntries(Object.keys(s.items).map((k) => [k, 1]));
      game.emit('industry.shop-stock', { placeId: biz.placeId, shop: { ...s, items: lowItems, fullness: 0.1 } });
    }

    const rngBefore = JSON.stringify(game.rng.state);
    for (let d = 1; d <= 16; d++) {
      game.world.time = d * 1440 + 600;
      stepOwnedBusinesses(game);
    }
    expect(JSON.stringify(game.rng.state)).toBe(rngBefore);

    const after = businessesOf(game.world)[0]!;
    expect(after.ledger.length).toBe(14);
    expect(after.ledger.every((r) => Number.isFinite(r.netProfit) && r.payroll === 25 && r.rent > 0)).toBe(true);
    if (shopStockStateOf(game.world, biz.placeId)) {
      expect(shopStockStateOf(game.world, biz.placeId)!.fullness).toBeGreaterThan(0.2);
    }

    const shift = workOwnerShift(game, biz.id, game.player.id);
    expect(shift.ok).toBe(true);
    expect(shift.earned).toBeGreaterThan(0);

    // Exact replay safety check
    const replayed = Game.replay(content, game.log);
    expect(replayed.world.flags.businesses).toEqual(game.world.flags.businesses);
    expect(replayed.world.characters[game.player.id]!.stats.money).toBeCloseTo(game.world.characters[game.player.id]!.stats.money, 2);
  });

  it('supports neutral runtime extension registries for custom business templates, stock & price modifiers', () => {
    const { game } = makeGame('city', 19, 2500);
    registerBusinessTemplate({
      id: 'test.custom-salon',
      kind: 'venue',
      label: 'Test Salon',
      eraLabels: { modern: 'Modern Test Salon' },
      buyPrice: 400,
      leaseDaily: 20,
      tags: ['cafe'],
      adultOnly: false,
    });
    registerExternalShopStock({ id: 'test.ext-stock', stockOf: (_g, _p, itemId) => (itemId === 'test-sku' ? 7 : null) });
    registerExternalPriceModifier({ id: 'test.ext-price', factor: () => 1.1 });

    try {
      expect(availableBusinessListings(game).some((l) => l.name === 'Modern Test Salon')).toBe(true);
      const shop = availableBusinessListings(game)[0]!;
      expect(businessMarkupFactor(game, shop.placeId)).toBeCloseTo(1.1, 2);
    } finally {
      unregisterBusinessTemplate('test.custom-salon');
      unregisterExternalShopStock('test.ext-stock');
      unregisterExternalPriceModifier('test.ext-price');
    }
  });
});
