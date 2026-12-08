// One ledger of every money change (T-1901). Money moves through `pay` / `moveMoney`: one `money.move` event that
// changes the stats and, for the player, writes one line per account it touched (amount, the balance after, who it
// was with, a category, the time). An account is one of the player's money-format stats (`money`; the bank adds
// savings and an overdraft). A change made another way (a mod calling addStats on money) is still written, as
// `other`, so the ledger always reconciles: an account's opening balance plus its lines is its balance, to the cent.

import { clampStat, initialStat, type Game, type GameEvent, type Id, type Json, type ModApi, type World } from '@lifesim/engine';

export const MONEY = 'money';

/** What a line is for. A month view groups by it; a mod may use its own word, but these cover the bundled game. */
export const MONEY_CATEGORIES = [
  'wages',
  'housing',
  'bills',
  'food',
  'drink',
  'shopping',
  'transport',
  'going out',
  'personal care',
  'learning',
  'health',
  'gifts and favours',
  'windfall',
  'loans',
  'fees',
  'interest',
  'investing',
  'transfer',
  'cash',
  'other',
] as const;
export type MoneyCategory = (typeof MONEY_CATEGORIES)[number];

export interface LedgerLine {
  /** Game minute. */
  t: number;
  /** The stat it changed ("money", "bank.savings"…). */
  account: string;
  /** Signed, in the account's own direction (+ is more in it; for a debt account, more owed). */
  amount: number;
  /** The account's balance after this line. */
  balance: number;
  /** Who or what the money went to or came from: a place, a person, a payee, "Savings". */
  with: string;
  category: string;
  note?: string;
}

export interface Ledger {
  /** Each account's balance before its first kept line (lines older than LEDGER_KEEP_DAYS fold into it). */
  open: Record<string, number>;
  lines: LedgerLine[];
  /** Set at the first tick: from then on a change outside `money.move` is written as "other". */
  ready?: boolean;
}

export interface MoneyMeta {
  with: string;
  category: MoneyCategory | (string & {});
  note?: string;
}

interface MoveData extends MoneyMeta {
  who: Id;
  deltas: Record<string, number>;
}

/** How long lines are kept one by one; older ones fold into the opening balances. */
export const LEDGER_KEEP_DAYS = 120;
const DAY = 1440;
const cents = (v: number) => Math.round(v * 100) / 100;

export const ledgerOf = (game: { world: World }): Ledger => (game.world.flags.ledger as unknown as Ledger | undefined) ?? { open: {}, lines: [] };

const isAccount = (content: Game['content'], stat: string) => content.stats.get(stat)?.format === 'money';

/** Add lines to the world's ledger (inside a reducer). `before` is each account's balance before the change. */
function write(world: World, add: { account: string; before: number; after: number; meta: MoneyMeta }[]): void {
  const prev = (world.flags.ledger as unknown as Ledger | undefined) ?? { open: {}, lines: [] };
  const led: Ledger = { ...prev, open: { ...prev.open }, lines: [...prev.lines] };
  for (const a of add) {
    const amount = cents(a.after - a.before);
    if (amount === 0) continue;
    if (!(a.account in led.open) && !led.lines.some((l) => l.account === a.account)) led.open[a.account] = a.before;
    led.lines.push({
      t: world.time,
      account: a.account,
      amount,
      balance: a.after,
      with: a.meta.with,
      category: a.meta.category,
      ...(a.meta.note ? { note: a.meta.note } : {}),
    });
  }
  // Fold what is older than the keep window into the opening balances.
  const cutoff = world.time - LEDGER_KEEP_DAYS * DAY;
  let n = 0;
  while (n < led.lines.length && led.lines[n]!.t < cutoff) {
    const l = led.lines[n]!;
    led.open[l.account] = cents((led.open[l.account] ?? 0) + l.amount);
    n++;
  }
  if (n) led.lines = led.lines.slice(n);
  world.flags.ledger = led as unknown as Json;
}

/** Move money for `who`: each delta to its account, in one event. For the player, one ledger line per account. */
export function moveMoney(game: Game, who: Id, deltas: Record<string, number>, meta: MoneyMeta): void {
  const clean = Object.fromEntries(
    Object.entries(deltas)
      .map(([k, v]) => [k, cents(v)] as const)
      .filter(([, v]) => v !== 0 && Number.isFinite(v)),
  );
  if (!Object.keys(clean).length) return;
  game.emit<MoveData>('money.move', { who, deltas: clean, with: meta.with, category: meta.category, ...(meta.note ? { note: meta.note } : {}) });
}

/** Pay (negative) or receive (positive) `amount` in `who`'s money. */
export function pay(game: Game, who: Id, amount: number, meta: MoneyMeta): void {
  moveMoney(game, who, { [MONEY]: amount }, meta);
}

/** `game.addStats` for a change that includes money: the money through the ledger, the rest as usual. */
export function addStatsPaying(game: Game, who: Id, deltas: Record<string, number>, meta: MoneyMeta): void {
  const cash: Record<string, number> = {};
  const rest: Record<string, number> = {};
  for (const [k, v] of Object.entries(deltas)) (isAccount(game.content, k) ? cash : rest)[k] = v;
  moveMoney(game, who, cash, meta);
  game.addStats(who, rest);
}

/** Where the ledger and the balances disagree, as readable problems (none when it reconciles to the cent). */
export function ledgerProblems(game: Game): string[] {
  const led = ledgerOf(game);
  const me = game.world.characters[game.world.playerId];
  if (!me) return [];
  const out: string[] = [];
  const accounts = new Set([...Object.keys(led.open), ...led.lines.map((l) => l.account)]);
  for (const acc of accounts) {
    const lines = led.lines.filter((l) => l.account === acc);
    const sum = cents(lines.reduce((s, l) => s + l.amount, led.open[acc] ?? initialStat(game.content, acc)));
    const bal = cents(me.stats[acc] ?? initialStat(game.content, acc));
    if (Math.abs(sum - bal) >= 0.005) out.push(`${acc}: ledger ${sum.toFixed(2)}, balance ${bal.toFixed(2)}`);
    let run = led.open[acc] ?? initialStat(game.content, acc);
    for (const l of lines) {
      run = cents(run + l.amount);
      if (Math.abs(run - l.balance) >= 0.005) {
        out.push(`${acc}: line at ${l.t} says ${l.balance.toFixed(2)}, running total ${run.toFixed(2)}`);
        break;
      }
    }
  }
  return out;
}

/** What the ledger has not explained yet for one account (a straggler's change). */
function unexplained(game: Game, acc: string): number {
  const led = ledgerOf(game);
  const last = [...led.lines].reverse().find((l) => l.account === acc);
  const known = last ? last.balance : (led.open[acc] ?? initialStat(game.content, acc));
  const now = game.world.characters[game.world.playerId]?.stats[acc] ?? initialStat(game.content, acc);
  return cents(now - known);
}

export function registerLedger(api: ModApi): void {
  api.event<MoveData>({
    id: 'money.move',
    reduce(world, d, content) {
      const c = world.characters[d.who];
      if (!c) return;
      const add: Parameters<typeof write>[1] = [];
      for (const [k, v] of Object.entries(d.deltas)) {
        const before = c.stats[k] ?? initialStat(content, k);
        const after = clampStat(content, k, before + v);
        c.stats[k] = after;
        if (d.who === world.playerId && isAccount(content, k)) add.push({ account: k, before, after, meta: d });
      }
      if (add.length) write(world, add);
    },
  });
  // A line for a change the ledger didn't see coming (amount and balance only; reducers can't see the before value).
  api.event<{ account: string; amount: number; balance: number }>({
    id: 'money.line',
    reduce(world, d) {
      write(world, [{ account: d.account, before: cents(d.balance - d.amount), after: d.balance, meta: { with: '', category: 'other' } }]);
    },
  });
  // The player's money changed outside money.move, once the game is under way: write the difference down. Before
  // the first tick (the scenario setting things up) a change only moves where the account opens.
  const straggler = (e: GameEvent, game: Game) => {
    const d = e.data as { who: Id; deltas?: Record<string, number>; values?: Record<string, number> };
    if (d.who !== game.world.playerId) return;
    const led = ledgerOf(game);
    for (const acc of Object.keys(d.deltas ?? d.values ?? {})) {
      if (!isAccount(game.content, acc) || !(led.ready || acc in led.open)) continue;
      const diff = unexplained(game, acc);
      if (diff !== 0) game.emit('money.line', { account: acc, amount: diff, balance: game.world.characters[d.who]!.stats[acc] ?? 0 });
    }
  };
  api.event<{ balances: Record<string, number> }>({
    id: 'money.open',
    reduce(world, d) {
      const prev = (world.flags.ledger as unknown as Ledger | undefined) ?? { open: {}, lines: [] };
      world.flags.ledger = { open: { ...d.balances, ...prev.open }, lines: prev.lines, ready: true } as unknown as Json;
    },
  });
  api.on('stats.add', straggler);
  api.on('stats.set', straggler);
  // The first tick: every account of the player opens at its balance (money.move before then opened its own).
  api.on('time.advance', (_e, game) => {
    if (ledgerOf(game).ready) return;
    const me = game.world.characters[game.world.playerId];
    if (!me) return;
    const balances: Record<string, number> = {};
    for (const st of game.content.stats.all()) if (st.format === 'money') balances[st.id] = me.stats[st.id] ?? initialStat(game.content, st.id);
    game.emit('money.open', { balances });
  });
}
