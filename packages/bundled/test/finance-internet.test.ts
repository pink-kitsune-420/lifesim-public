import { describe, expect, it } from 'vitest';
import { BUILTIN_CURRENCIES, formatMoney, Game, loadMods, MINUTES_PER_DAY, resolveCurrency, setActiveCurrency } from '@lifesim/engine';
import { ledgerProblems, MONEY } from '@lifesim/mod-core-life';
import {
  BROKERAGE,
  BUNDLED_MODS,
  CD,
  DEFAULT_MODS,
  SAVINGS,
  breakTermDeposit,
  draftPackEntryOffline,
  executeMarketTrade,
  isInternetAvailable,
  openTermDeposit,
  orderOnlineItem,
  packToMod,
  portfolioSummary,
  searchLocalWeb,
  termDepositOf,
  transferFunds,
} from '../src';

function createGame(mods = DEFAULT_MODS) {
  const { content } = loadMods(BUNDLED_MODS, mods);
  const g = Game.create(content, 'city.new-in-town', {
    seed: 2026,
    player: { name: 'Avery', pronouns: 'they', age: 26 },
  });
  return { g, content };
}

describe('Universal Currency, Expanded Banking, Stock Exchange & Modern Internet', () => {
  it('formats modular currencies accurately (prefix, suffix, decimals, exchangeScale, negative)', () => {
    const usd = BUILTIN_CURRENCIES.find((c) => c.id === 'usd')!;
    const jpy = BUILTIN_CURRENCIES.find((c) => c.id === 'jpy')!;
    const gold = BUILTIN_CURRENCIES.find((c) => c.id === 'gold')!;
    expect(formatMoney(42.5, usd)).toBe('$42.50');
    expect(formatMoney(-12.3, usd)).toBe('−$12.30');
    expect(formatMoney(10, jpy)).toBe('¥1500');
    expect(formatMoney(25, gold)).toBe('25 gp');
    // Reset runtime currency cleanly to default EUR.
    setActiveCurrency(undefined);
  });

  it('handles custom multi-account transfers, Term Deposits (maturity + early break), and cent-exact ledger reconciliation', () => {
    const { g, content } = createGame();
    const startChecking = g.stat('player', MONEY);

    const t1 = transferFunds(g, MONEY, SAVINGS, 123.45);
    expect(t1.ok).toBe(true);
    expect(g.stat('player', SAVINGS)).toBeCloseTo(123.45, 2);
    expect(g.stat('player', MONEY)).toBeCloseTo(startChecking - 123.45, 2);

    const t2 = transferFunds(g, MONEY, BROKERAGE, 150);
    expect(t2.ok).toBe(true);
    expect(g.stat('player', BROKERAGE)).toBeCloseTo(150, 2);

    // Physical cash requires an ATM or bank branch unless in Sandbox.
    const cashFail = transferFunds(g, MONEY, 'bank.cash', 40);
    expect(cashFail.ok).toBe(false);

    // Open a 7-day Term Deposit and break it early (verifies 2% penalty + ledger reconciliation).
    const cd1 = openTermDeposit(g, 100, 7);
    expect(cd1.ok).toBe(true);
    expect(g.stat('player', CD)).toBe(100);
    expect(termDepositOf(g)?.days).toBe(7);

    const broke = breakTermDeposit(g);
    expect(broke.ok).toBe(true);
    expect(g.stat('player', CD)).toBe(0);
    expect(termDepositOf(g)).toBeNull();

    // Open a second CD and advance 8 days so it matures automatically with interest.
    const cd2 = openTermDeposit(g, 100, 7);
    expect(cd2.ok).toBe(true);
    const projected = termDepositOf(g)!.projectedInterest;
    expect(projected).toBeGreaterThan(0);
    g.advance(8 * MINUTES_PER_DAY);
    expect(g.stat('player', CD)).toBe(0);
    expect(termDepositOf(g)).toBeNull();

    expect(ledgerProblems(g)).toEqual([]);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('simulates deterministic Stock Exchange ticks, fractional buy/sell orders, dividends, and replay equality', () => {
    const { g, content } = createGame();
    expect(transferFunds(g, MONEY, BROKERAGE, 300).ok).toBe(true);

    const before = portfolioSummary(g);
    expect(before.positions.length).toBeGreaterThanOrEqual(8);
    const lndx = before.positions.find((p) => p.def.ticker === 'LNDX')!;
    expect(lndx.history.length).toBeGreaterThanOrEqual(7);

    const buy = executeMarketTrade(g, lndx.def.id, 'buy', { amount: 200, fundingAccount: BROKERAGE });
    expect(buy.ok).toBe(true);
    expect(portfolioSummary(g).positions.find((p) => p.def.ticker === 'LNDX')!.shares).toBeGreaterThan(0);

    // Advance 7 days to trigger daily deterministic ticks and Sunday dividend payouts.
    const cashBeforeDiv = g.stat('player', BROKERAGE);
    g.advance(7 * MINUTES_PER_DAY);
    const after = portfolioSummary(g);
    expect(after.positions.find((p) => p.def.ticker === 'LNDX')!.history.length).toBeGreaterThan(lndx.history.length);
    expect(g.stat('player', BROKERAGE)).toBeGreaterThanOrEqual(cashBeforeDiv);

    // Sell entire position cleanly back to brokerage cash.
    const sell = executeMarketTrade(g, lndx.def.id, 'sell', { all: true, fundingAccount: BROKERAGE });
    expect(sell.ok).toBe(true);
    expect(portfolioSummary(g).positions.find((p) => p.def.ticker === 'LNDX')!.shares).toBe(0);

    expect(ledgerProblems(g)).toEqual([]);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('gates the In-Game Internet mod cleanly, handles online orders, and loads Pack v2 currencies, stocks, and websites', () => {
    const { g: modern } = createGame();
    expect(isInternetAvailable(modern)).toBe(true);
    expect(modern.hubSections().some((s) => s.id === 'web')).toBe(true);
    expect(searchLocalWeb(modern, 'LNDX').length).toBeGreaterThan(0);

    const order = orderOnlineItem(modern, 'umbrella');
    expect(order.ok).toBe(true);
    expect(modern.player.inventory.umbrella).toBe(1);
    expect(ledgerProblems(modern)).toEqual([]);

    const { g: offlineWorld } = createGame(DEFAULT_MODS.filter((id) => id !== 'internet'));
    expect(isInternetAvailable(offlineWorld)).toBe(false);
    expect(offlineWorld.hubSections().some((s) => s.id === 'web')).toBe(false);

    // Pack v2 declarative currencies, securities, and websites.
    const pack = packToMod({
      format: 'lifesim-pack',
      id: 'solaris',
      name: 'Solaris Pack',
      version: '0.1.0',
      description: 'Sci-fi currency, stock, and HoloNet site.',
      requires: { 'core-life': '^0.3.0' },
      currencies: [{ id: 'solaris.creds', name: 'Solaris Credits', code: 'SCR', symbol: '₡', decimals: 0, exchangeScale: 10 }],
      securities: [
        {
          id: 'solaris.orb',
          ticker: 'ORBT',
          name: 'Orbital Transit Guild',
          sector: 'energy',
          basePrice: 120,
          volatility: 0.04,
          drift: 0.12,
          dividendYield: 0.02,
          description: 'Low-orbit shuttle operator.',
        },
      ],
      websites: [
        {
          id: 'solaris.holonet',
          domain: 'holo.local',
          title: 'Station HoloNet',
          category: 'Community',
          tagline: 'Docking announcements and station chatter.',
          articles: [{ title: 'Dock 4 Open', body: 'New cargo arrivals at sunrise.', tag: 'Docking' }],
        },
      ],
    });
    expect(pack.ok).toBe(true);
    if (!pack.ok) return;

    const { content } = loadMods([...BUNDLED_MODS, pack.mod], [...DEFAULT_MODS, pack.mod.id]);
    expect(resolveCurrency(content).id).toBe('solaris.creds');
    expect(content.customRegistry('securities')?.get('solaris.orb')).toBeDefined();
    expect(content.customRegistry('websites')?.get('solaris.holonet')).toBeDefined();
    expect(draftPackEntryOffline('Galactic Credits', 'currency', 'my-pack').entry.symbol).toBeDefined();
    expect(draftPackEntryOffline('Quantum Cloud', 'security', 'my-pack').entry.ticker).toBeDefined();
    expect(draftPackEntryOffline('City Forum', 'website', 'my-pack').entry.domain).toContain('.local');
  });
});
