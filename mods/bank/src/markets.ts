// Modular Stock Exchange & Portfolio (SecurityDef registry, deterministic daily prices, catalysts, dividends, and trading).

import {
  dayOf,
  hm,
  money,
  Rng,
  type Game,
  type Json,
  type MarketHeadline,
  type MarketHolding,
  type MarketState,
  type ModApi,
  type SecurityDef,
} from '@lifesim/engine';
import { MONEY, moveMoney } from '@lifesim/mod-core-life';

export const BROKERAGE = 'bank.brokerage';
const DAY = 1440;
const HISTORY_LIMIT = 30;
const HEADLINE_LIMIT = 20;

const round2 = (n: number) => Math.round(n * 100) / 100;
const round4 = (n: number) => Math.round(n * 10000) / 10000;

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export const DEFAULT_SECURITIES: SecurityDef[] = [
  {
    id: 'sec.lndx',
    ticker: 'LNDX',
    name: 'Linden All-Market Index ETF',
    sector: 'index',
    basePrice: 100,
    volatility: 0.018,
    drift: 0.09,
    dividendYield: 0.022,
    description: 'Broad low-cost ETF tracking the wider regional economy. Steady growth and modest dividends.',
  },
  {
    id: 'sec.govb',
    ticker: 'GOVB',
    name: 'Municipal Bond Fund',
    sector: 'bonds',
    basePrice: 50,
    volatility: 0.006,
    drift: 0.035,
    dividendYield: 0.042,
    description: 'Defensive public-works bond fund. Low swings and reliable weekly income payouts.',
  },
  {
    id: 'sec.bean',
    ticker: 'BEAN',
    name: 'Bloom & Roast Co.',
    sector: 'consumer',
    basePrice: 36,
    volatility: 0.032,
    drift: 0.1,
    dividendYield: 0.015,
    description: 'Specialty coffee roaster and neighborhood café supplier expanding across the region.',
  },
  {
    id: 'sec.kite',
    ticker: 'KITE',
    name: 'KiteWorks Software',
    sector: 'tech',
    basePrice: 82,
    volatility: 0.052,
    drift: 0.15,
    dividendYield: 0,
    description: 'Fast-moving cloud and developer tools firm. High upside with sharp swings on earnings news.',
  },
  {
    id: 'sec.tram',
    ticker: 'TRAM',
    name: 'MetroRail & Grid Corp',
    sector: 'energy',
    basePrice: 64,
    volatility: 0.022,
    drift: 0.07,
    dividendYield: 0.036,
    description: 'Regional rail, transit electrification, and power distribution utility.',
  },
  {
    id: 'sec.harb',
    ticker: 'HARB',
    name: 'Harbour Freight & Logistics',
    sector: 'consumer',
    basePrice: 48,
    volatility: 0.036,
    drift: 0.08,
    dividendYield: 0.025,
    description: 'Coastal shipping, port cold-storage, and last-mile delivery network.',
  },
  {
    id: 'sec.vita',
    ticker: 'VITA',
    name: 'Northgate BioLabs',
    sector: 'health',
    basePrice: 58,
    volatility: 0.064,
    drift: 0.13,
    dividendYield: 0,
    description: 'Diagnostics and therapeutics lab. Quiet stretches punctuated by dramatic trial headlines.',
  },
  {
    id: 'sec.solr',
    ticker: 'SOLR',
    name: 'Solstice Renewables',
    sector: 'energy',
    basePrice: 42,
    volatility: 0.046,
    drift: 0.13,
    dividendYield: 0.012,
    description: 'Offshore wind and rooftop micro-grid manufacturer riding clean-energy demand.',
  },
];

const UP_NEWS: Record<string, string[]> = {
  tech: [
    'posts strong quarterly cloud subscription growth',
    'lands multi-year municipal software contract',
    'ships major platform upgrade ahead of schedule',
  ],
  consumer: [
    'reports record foot traffic and seasonal sales',
    'expands wholesale supply across neighboring towns',
    'beats margin forecasts on strong demand',
  ],
  energy: [
    'wins regional grid modernization grant',
    'brings new offshore generation capacity online',
    'locks in favorable long-term power agreements',
  ],
  health: [
    'publishes encouraging mid-stage trial results',
    'receives fast-track diagnostic approval',
    'partners with regional clinics on new screening kit',
  ],
  index: ['rallies as local hiring and retail numbers top estimates', 'climbs on broad-based regional optimism'],
  bonds: ['ticks higher as investors seek steady yield', 'draws strong demand in municipal auction'],
};

const DOWN_NEWS: Record<string, string[]> = {
  tech: [
    'warns of slower enterprise renewals this quarter',
    'delays flagship release for security audit',
    'faces stiffer competition from rival cloud tools',
  ],
  consumer: [
    'flags higher supply and roasting costs',
    'reports softer weekend foot traffic during wet weather',
    'trims full-year store expansion outlook',
  ],
  energy: [
    'takes temporary maintenance outage on coastal substation',
    'sees project permitting pushed back a quarter',
    'faces higher component import tariffs',
  ],
  health: [
    'pauses smaller study to review dosage data',
    'posts wider R&D costs than analysts expected',
    'faces regulatory follow-up questions on pipeline',
  ],
  index: ['dips amid cautious regional business sentiment', 'pulls back as investors take profits'],
  bonds: ['edges lower on shifting rate expectations', 'softens slightly after heavy municipal issuance'],
};

export function marketStateOf(game: Game): MarketState {
  const raw = game.world.flags.market as unknown as Partial<MarketState> | undefined;
  const defs = (game.content.customRegistry<SecurityDef>('securities')?.all() ?? []) as SecurityDef[];
  const prices: Record<string, number> = { ...(raw?.prices ?? {}) };
  const history: Record<string, number[]> = { ...(raw?.history ?? {}) };
  for (const s of defs) {
    if (prices[s.id] === undefined) prices[s.id] = round2(s.basePrice);
    if (!history[s.id]?.length) history[s.id] = [prices[s.id]!];
  }
  return {
    prices,
    history,
    holdings: { ...(raw?.holdings ?? {}) },
    headlines: [...(raw?.headlines ?? [])],
    lastTickDay: raw?.lastTickDay,
  };
}

export function securityPrice(game: Game, id: string): number {
  const state = marketStateOf(game);
  return state.prices[id] ?? game.content.customRegistry<SecurityDef>('securities')?.get(id)?.basePrice ?? 10;
}

export interface PortfolioSummary {
  brokerageCash: number;
  investedCost: number;
  marketValue: number;
  unrealizedPnL: number;
  unrealizedPct: number;
  positions: {
    def: SecurityDef;
    price: number;
    prevPrice: number;
    changePct: number;
    history: number[];
    shares: number;
    avgCost: number;
    value: number;
    pnl: number;
  }[];
  headlines: MarketHeadline[];
}

export function portfolioSummary(game: Game): PortfolioSummary {
  const state = marketStateOf(game);
  const defs = (game.content.customRegistry<SecurityDef>('securities')?.all() ?? []) as SecurityDef[];
  const brokerageCash = game.content.stats.has(BROKERAGE) ? game.stat(game.world.playerId, BROKERAGE) : 0;
  let investedCost = 0;
  let marketValue = 0;

  const positions = defs.map((def) => {
    const hist = state.history[def.id] ?? [def.basePrice];
    const price = state.prices[def.id] ?? def.basePrice;
    const prevPrice = hist.length >= 2 ? hist[hist.length - 2]! : def.basePrice;
    const changePct = prevPrice > 0 ? ((price - prevPrice) / prevPrice) * 100 : 0;
    const h = state.holdings[def.id];
    const shares = h?.shares ?? 0;
    const avgCost = h?.avgCost ?? 0;
    const value = round2(shares * price);
    const cost = round2(shares * avgCost);
    investedCost += cost;
    marketValue += value;
    return {
      def,
      price,
      prevPrice,
      changePct,
      history: hist,
      shares,
      avgCost,
      value,
      pnl: round2(value - cost),
    };
  });

  const unrealizedPnL = round2(marketValue - investedCost);
  const unrealizedPct = investedCost > 0 ? (unrealizedPnL / investedCost) * 100 : 0;
  return {
    brokerageCash: round2(brokerageCash),
    investedCost: round2(investedCost),
    marketValue: round2(marketValue),
    unrealizedPnL,
    unrealizedPct,
    positions,
    headlines: state.headlines,
  };
}

export interface TradeResult {
  ok: boolean;
  message: string;
  shares?: number;
  total?: number;
}

/**
 * Buy or sell a security by share count or currency amount, updating the ledger and holdings cleanly.
 * Uses brokerage cash first (or checking `money` when `fundingAccount === 'money'`).
 */
export function executeMarketTrade(
  game: Game,
  securityId: string,
  side: 'buy' | 'sell',
  opts: { shares?: number; amount?: number; all?: boolean; fundingAccount?: string } = {},
): TradeResult {
  const def = game.content.customRegistry<SecurityDef>('securities')?.get(securityId);
  if (!def) return { ok: false, message: 'Unknown security.' };
  const who = game.world.playerId;
  const price = securityPrice(game, def.id);
  if (price <= 0) return { ok: false, message: 'Market price unavailable.' };

  const state = marketStateOf(game);
  const current = state.holdings[def.id] ?? { shares: 0, avgCost: 0 };
  const account = opts.fundingAccount === MONEY || !game.content.stats.has(BROKERAGE) ? MONEY : BROKERAGE;

  if (side === 'buy') {
    const avail = game.stat(who, account);
    let total = 0;
    let shares = 0;
    if (opts.all) {
      total = round2(avail);
      shares = round4(total / price);
    } else if (opts.amount !== undefined && opts.amount > 0) {
      total = round2(opts.amount);
      shares = round4(total / price);
    } else if (opts.shares !== undefined && opts.shares > 0) {
      shares = round4(opts.shares);
      total = round2(shares * price);
    }
    if (shares <= 0 || total < 0.01) return { ok: false, message: 'Enter a valid amount or share count.' };
    if (avail + 0.001 < total) return { ok: false, message: `Not enough funds in ${account === BROKERAGE ? 'Brokerage' : 'Checking'}.` };

    const newShares = round4(current.shares + shares);
    const newAvg = round4((current.shares * current.avgCost + total) / Math.max(0.0001, newShares));
    moveMoney(
      game,
      who,
      { [account]: -total },
      { with: `${def.ticker} (${def.name})`, category: 'investing', note: `Buy ${shares} sh @ ${money(price)}` },
    );
    game.emit('market.trade', { id: def.id, holding: { shares: newShares, avgCost: newAvg } });
    return { ok: true, shares, total, message: `Bought ${shares} ${def.ticker} for ${money(total)}.` };
  }

  // Sell
  if (current.shares <= 0) return { ok: false, message: `You don't own any ${def.ticker}.` };
  let shares = 0;
  if (opts.all) shares = current.shares;
  else if (opts.shares !== undefined && opts.shares > 0) shares = Math.min(current.shares, round4(opts.shares));
  else if (opts.amount !== undefined && opts.amount > 0) shares = Math.min(current.shares, round4(opts.amount / price));

  if (shares <= 0) return { ok: false, message: 'Enter a valid share count or amount to sell.' };
  const total = round2(shares * price);
  if (total < 0.01) return { ok: false, message: 'Sale amount is too small.' };
  const remaining = round4(Math.max(0, current.shares - shares));
  const nextHolding: MarketHolding | null = remaining >= 0.0005 ? { shares: remaining, avgCost: current.avgCost } : null;

  moveMoney(
    game,
    who,
    { [account]: total },
    { with: `${def.ticker} (${def.name})`, category: 'investing', note: `Sell ${shares} sh @ ${money(price)}` },
  );
  game.emit('market.trade', { id: def.id, holding: nextHolding });
  return { ok: true, shares, total, message: `Sold ${shares} ${def.ticker} for ${money(total)}.` };
}

function advanceMarketDay(game: Game): void {
  const defs = (game.content.customRegistry<SecurityDef>('securities')?.all() ?? []) as SecurityDef[];
  if (!defs.length) return;
  const today = dayOf(game.world.time);
  const prev = marketStateOf(game);
  if (prev.lastTickDay === today) return;

  const seed = (game.world.flags.marketSeed as number | undefined) ?? 42019;
  const prices: Record<string, number> = { ...prev.prices };
  const history: Record<string, number[]> = { ...prev.history };
  const headlines: MarketHeadline[] = [...prev.headlines];

  // Shared daily macro pulse so stocks move loosely with a realistic market mood.
  const macroRng = new Rng([seed, today, 991, 17]);
  const macro = (macroRng.next() - 0.49) * 0.014;

  for (const s of defs) {
    const r = new Rng([seed, today, hashStr(s.id), 31]);
    const cur = prices[s.id] ?? s.basePrice;
    // Box-Muller-like symmetric draw from sum of 3 uniforms centered at 0.
    const z = (r.next() + r.next() + r.next() - 1.5) * 1.15;
    const dailyDrift = s.drift / 252;
    // Gentle mean reversion so prices stay plausible over multi-month sims.
    const ratio = cur / Math.max(1, s.basePrice);
    const reversion = (1 - Math.min(2.5, Math.max(0.4, ratio))) * 0.012;

    let catalyst = 0;
    if (r.chance(0.06)) {
      const up = r.chance(0.54);
      catalyst = (up ? 1 : -1) * (s.volatility * (1.2 + r.next() * 1.1));
      const pool = (up ? UP_NEWS[s.sector] : DOWN_NEWS[s.sector]) ?? (up ? UP_NEWS.index! : DOWN_NEWS.index!);
      const line = pool[Math.floor(r.next() * pool.length)] ?? (up ? 'rallies on strong demand' : 'slips on cautious guidance');
      const pct = round2((dailyDrift + macro + z * s.volatility + catalyst) * 100);
      headlines.unshift({ t: game.world.time, ticker: s.ticker, headline: `${s.name} ${line}.`, pct });
    }

    const change = Math.max(-0.22, Math.min(0.28, dailyDrift + macro + reversion + z * s.volatility + catalyst));
    const nextPrice = Math.max(round2(s.basePrice * 0.25), round2(cur * (1 + change)));
    prices[s.id] = nextPrice;
    history[s.id] = [...(history[s.id] ?? [cur]), nextPrice].slice(-HISTORY_LIMIT);
  }

  game.emit('market.tick', {
    prices,
    history,
    headlines: headlines.slice(0, HEADLINE_LIMIT),
    lastTickDay: today,
  });

  // Weekly dividend payout on Sundays for held dividend-paying securities.
  if (today % 7 === 6) {
    let dividendTotal = 0;
    for (const s of defs) {
      const h = prev.holdings[s.id];
      if (!h || h.shares <= 0 || !s.dividendYield) continue;
      const weeklyRate = s.dividendYield / 52;
      dividendTotal += h.shares * (prices[s.id] ?? s.basePrice) * weeklyRate;
    }
    const payout = round2(dividendTotal);
    if (payout >= 0.01) {
      const targetAcc = game.content.stats.has(BROKERAGE) ? BROKERAGE : MONEY;
      moveMoney(game, game.world.playerId, { [targetAcc]: payout }, { with: 'Stock Exchange', category: 'interest', note: 'Weekly dividends' });
    }
  }
}

export function registerMarkets(api: ModApi): void {
  const secReg = api.defineRegistry<SecurityDef>('securities');
  for (const s of DEFAULT_SECURITIES) secReg.add(s);

  api.stat({ id: BROKERAGE, label: 'Brokerage', kind: 'resource', min: 0, initial: 0, format: 'money' });

  api.event<{ prices: Record<string, number>; history: Record<string, number[]>; headlines: MarketHeadline[]; lastTickDay: number }>({
    id: 'market.tick',
    noise: true,
    reduce(world, d) {
      const prev = (world.flags.market as unknown as Partial<MarketState> | undefined) ?? {};
      world.flags.market = {
        holdings: prev.holdings ?? {},
        prices: d.prices,
        history: d.history,
        headlines: d.headlines,
        lastTickDay: d.lastTickDay,
      } as unknown as Json;
    },
  });

  api.event<{ id: string; holding: MarketHolding | null }>({
    id: 'market.trade',
    reduce(world, d) {
      const prev = (world.flags.market as unknown as Partial<MarketState> | undefined) ?? {};
      const holdings = { ...(prev.holdings ?? {}) };
      if (d.holding && d.holding.shares > 0) holdings[d.id] = d.holding;
      else delete holdings[d.id];
      world.flags.market = {
        prices: prev.prices ?? {},
        history: prev.history ?? {},
        headlines: prev.headlines ?? [],
        ...(prev.lastTickDay !== undefined ? { lastTickDay: prev.lastTickDay } : {}),
        holdings,
      } as unknown as Json;
    },
    describe: (d) => (d.holding ? `Updated position in ${d.id}` : `Closed position in ${d.id}`),
  });

  // Initialize a short 7-day baseline history on new games so sparklines look alive on Day 1 without perturbing game.rng.
  api.on('player.set', (_ev, game) => {
    if (game.world.flags.market) return;
    const defs = (game.content.customRegistry<SecurityDef>('securities')?.all() ?? []) as SecurityDef[];
    const seed = hashStr(`${game.player.name}:${game.world.time}`) || 42019;
    game.setFlag(undefined, 'marketSeed', seed);
    const prices: Record<string, number> = {};
    const history: Record<string, number[]> = {};
    for (const s of defs) {
      const r = new Rng([seed, 0, hashStr(s.id), 47]);
      let p = s.basePrice;
      const pts: number[] = [];
      for (let d = 0; d < 7; d++) {
        const z = (r.next() + r.next() - 1) * s.volatility;
        p = Math.max(round2(s.basePrice * 0.7), round2(p * (1 + z)));
        pts.push(p);
      }
      prices[s.id] = p;
      history[s.id] = pts;
    }
    game.emit('market.tick', {
      prices,
      history,
      headlines: [
        {
          t: game.world.time,
          ticker: defs[0]?.ticker ?? 'LNDX',
          headline: 'Markets open steady for the week with healthy volume across local sectors.',
          pct: 0.4,
        },
      ],
      lastTickDay: -1,
    });
  });

  api.system({
    id: 'bank.market-tick',
    every: DAY,
    offset: hm(9),
    run(game) {
      advanceMarketDay(game);
    },
  });
}
