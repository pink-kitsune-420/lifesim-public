// Money & Bills (T-504): a bank account with an overdraft, savings and small loans, and bills that arrive on a
// schedule. Missing one escalates: a late fee, then the service is cut off, then a debt collector.
// Setting-free: bills come from the `bills` registry (a setting adds its phone and power companies), the bank counter
// is any place tagged `bank`, and "cut off" means the Phone category (a gate) or the home's tv and kitchen.

import {
  dayOf,
  fmtDateTime,
  hm,
  money,
  MINUTES_PER_DAY,
  SLOTS,
  WEEKDAYS,
  type AccountDef,
  type ActionCtx,
  type Game,
  type Json,
  type ModDefinition,
} from '@lifesim/engine';
import { ledgerOf, MONEY, moveMoney, pay, type MoneyMeta, type OutOfOrder } from '@lifesim/mod-core-life';
import { phoneText } from '@lifesim/mod-phone';

import { businessLoanOffer, creditOffer, creditHistory, recordPayment } from './credit';
export * from './credit';
import { MONTH_DAYS, monthlyBudget, upcomingPayments, type PaymentSource } from './budget';
export * from './budget';
import { BROKERAGE, registerMarkets } from './markets';
export * from './markets';

export interface BillDef {
  id: string;
  /** "Phone bill". */
  label: string;
  payee: string;
  amount: number;
  /** Days between bills, and the day (from the start) of the first one. */
  every: number;
  first: number;
  /** What stops working when it goes unpaid. */
  cuts?: 'phone' | 'power' | null;
  /** Only while this holds (no electricity bill in a hostel). */
  applies?(game: Game): boolean;
}

export interface BillState {
  label: string;
  payee: string;
  amount: number;
  every: number;
  cuts: 'phone' | 'power' | null;
  /** Next due date (09:00 on that day). */
  due: number;
  /** Unpaid so far, fees included. */
  owed: number;
  /** 0 fine, 1 missed (late fee), 2 cut off, 3 sent to collections. */
  stage: number;
  /** When it was first missed. */
  since?: number;
  /** Repayments left (a loan). */
  left?: number;
  principal?: number;
  rate?: number;
}

export const OVERDRAFT = 'bank.overdraft';
export const SAVINGS = 'bank.savings';
export const CD = 'bank.cd';
export const CASH = 'bank.cash';
const accountName = (game: Game, id: string) => (id === MONEY ? 'Checking' : (game.content.stats.get(id)?.label ?? id));

const OVERDRAFT_FEE = 5;
const LATE_FEE = 10;
const COLLECTION_FEE = 25;
const SAVINGS_RATE = 0.001; // ~5.2% APY compounded weekly
const CD_APY = 0.09; // 9.0% APY on locked Term Deposits
const CD_EARLY_PENALTY = 0.02;

export interface TermDepositState {
  principal: number;
  apy: number;
  days: number;
  openedAt: number;
  maturesAt: number;
  projectedInterest: number;
}

export const termDepositOf = (game: Game): TermDepositState | null => (game.world.flags.bankTerm as unknown as TermDepositState | undefined) ?? null;

export interface BankOpResult {
  ok: boolean;
  message: string;
}

/** Transfer a custom amount between any two eligible accounts with full ledger reconciliation. */
export function transferFunds(game: Game, from: string, to: string, amount: number): BankOpResult {
  const amt = Math.round(amount * 100) / 100;
  if (!Number.isFinite(amt) || amt < 0.01) return { ok: false, message: 'Enter an amount above zero.' };
  if (from === to) return { ok: false, message: 'Pick two different accounts.' };
  if (from === CD || to === CD) return { ok: false, message: 'Use Term Deposit controls for CD accounts.' };
  if (!game.content.stats.has(from) || !game.content.stats.has(to)) return { ok: false, message: 'Account not available.' };

  const who = game.world.playerId;
  const place = game.world.places[game.player.location];
  const atAtm = !!place?.tags.some((t) => t === 'bank' || t === 'atm');
  if ((from === CASH || to === CASH) && !atAtm && !game.player.flags.sandbox) {
    return { ok: false, message: 'Visit a bank or ATM to deposit or withdraw physical cash.' };
  }
  const have = game.stat(who, from);
  if (have + 0.001 < amt) return { ok: false, message: `Only ${money(have)} available in ${accountName(game, from)}.` };

  moveMoney(
    game,
    who,
    { [from]: -amt, [to]: amt },
    { with: `${accountName(game, from)} → ${accountName(game, to)}`, category: 'transfer', note: 'Account transfer' },
  );
  return { ok: true, message: `Moved ${money(amt)} from ${accountName(game, from)} to ${accountName(game, to)}.` };
}

/** Open a fixed-term Certificate of Deposit (CD) funded from Checking. */
export function openTermDeposit(game: Game, amount: number, days: 7 | 30 = 7): BankOpResult {
  if (termDepositOf(game)) return { ok: false, message: 'You already have an active Term Deposit.' };
  const amt = Math.round(amount * 100) / 100;
  if (!Number.isFinite(amt) || amt < 25) return { ok: false, message: `Minimum Term Deposit is ${money(25)}.` };
  const who = game.world.playerId;
  const have = game.stat(who, MONEY);
  if (have + 0.001 < amt) return { ok: false, message: `You only have ${money(have)} in Checking.` };

  const projectedInterest = Math.max(0.01, Math.round(amt * CD_APY * (days / 365) * 100) / 100);
  const state: TermDepositState = {
    principal: amt,
    apy: CD_APY,
    days,
    openedAt: game.world.time,
    maturesAt: game.world.time + days * DAY,
    projectedInterest,
  };
  moveMoney(
    game,
    who,
    { [MONEY]: -amt, [CD]: amt },
    { with: `${days}-day Term Deposit`, category: 'transfer', note: `${Math.round(CD_APY * 100)}% APY` },
  );
  game.emit('bank.cd.set', { state });
  return { ok: true, message: `Opened ${days}-day Term Deposit of ${money(amt)} (est. +${money(projectedInterest)} at maturity).` };
}

/** Break an active Term Deposit early (2% penalty on principal, remainder returned to Checking). */
export function breakTermDeposit(game: Game): BankOpResult {
  const cd = termDepositOf(game);
  if (!cd) return { ok: false, message: 'No active Term Deposit.' };
  const who = game.world.playerId;
  const bal = game.stat(who, CD);
  const penalty = Math.round(bal * CD_EARLY_PENALTY * 100) / 100;
  const returned = Math.max(0, Math.round((bal - penalty) * 100) / 100);
  moveMoney(game, who, { [CD]: -bal, [MONEY]: bal }, { with: 'Term Deposit', category: 'transfer', note: 'Early withdrawal' });
  if (penalty > 0) {
    moveMoney(game, who, { [MONEY]: -penalty }, { with: 'Term Deposit', category: 'fees', note: 'Early CD withdrawal fee' });
    game.narrate(`You broke your Term Deposit early (${money(penalty)} penalty); ${money(returned)} returned to Checking.`, 'warn');
  }
  game.emit('bank.cd.set', { state: null });
  return { ok: true, message: `Closed Term Deposit early: ${money(returned)} returned to Checking (${money(penalty)} penalty).` };
}

const DAY = MINUTES_PER_DAY;
const DUE_AT = hm(9);

export const billsOf = (game: Game): Record<string, BillState> => (game.world.flags.bills as unknown as Record<string, BillState> | undefined) ?? {};
/** Record a bill's new state (no undefined fields: event data must survive a JSON round trip). */
const setBill = (game: Game, id: string, state: BillState | null) =>
  game.emit('bank.bill', { id, state: state ? (JSON.parse(JSON.stringify(state)) as Json) : null });
const cutOff = (game: Game, what: 'phone' | 'power') => Object.values(billsOf(game)).some((b) => b.cuts === what && b.stage >= 2);
const lower = (label: string) => label.charAt(0).toLowerCase() + label.slice(1);
const atDay = (d: number) => d * DAY + DUE_AT;

/** Take `amount` by direct debit: the balance first, then the overdraft. False (and nothing taken) if it won't stretch. */
function debit(game: Game, amount: number, meta: MoneyMeta): boolean {
  const who = game.world.playerId;
  const cash = game.stat(who, MONEY);
  const room = Math.max(0, creditOffer(game).limit - game.stat(who, OVERDRAFT));
  if (cash + room < amount) return false;
  const fromCash = Math.min(cash, amount);
  moveMoney(game, who, { [MONEY]: -fromCash, [OVERDRAFT]: amount - fromCash }, meta);
  return true;
}

/** Power cut at the player's home (the tv and kitchen), refreshed daily while it lasts; `until` now clears it. */
function power(game: Game, on: boolean): void {
  const home = game.char(game.world.playerId).homeId;
  if (!home) return;
  const all = structuredClone((game.world.flags.outOfOrder as OutOfOrder | undefined) ?? {});
  const until = on ? game.world.time : game.world.time + 2 * DAY;
  all[home] = { ...all[home], tv: until, kitchen: until };
  game.setFlag(undefined, 'outOfOrder', all as unknown as Json);
}

function restore(game: Game, b: BillState): void {
  if (b.cuts === 'power' && b.stage >= 2) power(game, true);
}

/** A bill falls due: paid in full (arrears too), or missed. */
function fallDue(game: Game, id: string, b: BillState): void {
  const total = b.owed + (b.left === 0 ? 0 : b.amount);
  const left = b.left === undefined ? undefined : Math.max(0, b.left - 1);
  const next = b.due + b.every * DAY;
  if (debit(game, total, { with: b.payee, category: b.left !== undefined ? 'loans' : 'bills', note: b.label })) {
    restore(game, b);
    game.narrate(`${b.label} paid: ${money(total)} to ${b.payee}.`, 'info');
    recordPayment(game, b.label, total, b.owed === 0);
    if (left === 0) {
      setBill(game, id, null);
      game.narrate('That was the last one: the loan is paid off.', 'good');
    } else setBill(game, id, { ...b, due: next, owed: 0, stage: 0, since: undefined, left });
    return;
  }
  recordPayment(game, b.label, total, false);
  const first = b.stage === 0;
  const owed = total + (first ? LATE_FEE : 0);
  setBill(game, id, { ...b, left, due: next, owed, stage: Math.max(1, b.stage), since: first ? game.world.time : b.since });
  game.narrate(
    `Your ${lower(b.label)} bounced: ${money(b.amount)} to ${b.payee}${first ? `, plus a ${money(LATE_FEE)} late fee` : ''}. You owe ${money(owed)}.`,
    'bad',
  );
  game.remember(game.world.playerId, [], `Couldn't pay my ${lower(b.label)} (${money(owed)} owed).`, { kind: 'money', salience: 4 });
}

/** Unpaid for a week: cut off. Two weeks: collections. */
function escalate(game: Game, id: string, b: BillState): void {
  if (b.stage < 1 || b.since === undefined) return;
  const days = (game.world.time - b.since) / DAY;
  if (b.stage === 1 && days >= 7) {
    setBill(game, id, { ...b, stage: 2 });
    if (b.cuts === 'power') power(game, false);
    const what =
      b.cuts === 'phone' ? 'Your phone has been cut off.' : b.cuts === 'power' ? 'The power at home has been cut off.' : 'A final reminder arrives.';
    game.narrate(`${what} ${b.payee} wants ${money(b.owed)}.`, 'bad');
  } else if (b.stage === 2 && days >= 14) {
    const owed = b.owed + COLLECTION_FEE;
    setBill(game, id, { ...b, stage: 3, owed });
    game.setFlag(undefined, 'collections', game.world.time);
    game.narrate(`A letter from a debt collection agency: ${b.payee} has sold them your debt. ${money(owed)}, with their fee.`, 'bad');
    game.remember(game.world.playerId, [], `My ${lower(b.label)} went to debt collectors (${money(owed)}).`, { kind: 'money', salience: 7 });
  } else if (b.stage >= 2 && b.cuts === 'power') power(game, false);
}

/** Take out a business expansion loan backed by `creditOffer(game)` and credit history. */
export function takeBusinessLoan(
  game: Game,
  businessName: string,
  payee = 'Commercial Bank',
): { ok: boolean; billId?: string; principal: number; dailyShare: number; message: string } {
  const c = game.world.flags.collections as number | undefined;
  if (c !== undefined && game.world.time - c < 60 * DAY) {
    return { ok: false, principal: 0, dailyShare: 0, message: "The bank won't extend business credit after a debt collection." };
  }
  const offer = businessLoanOffer(game);
  const billId = `biz-loan:${dayOf(game.world.time)}:${businessName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 24)}`;
  if (billsOf(game)[billId]) {
    return { ok: false, principal: 0, dailyShare: 0, message: 'A business expansion loan is already active for that venture today.' };
  }
  const who = game.world.playerId;
  pay(game, who, offer.principal, { with: payee, category: 'loans', note: `Business loan: ${businessName}` });
  setBill(game, billId, {
    label: `Business loan (${businessName})`,
    payee,
    amount: offer.payment,
    principal: offer.principal,
    rate: offer.rate,
    every: 7,
    cuts: null,
    due: atDay(dayOf(game.world.time) + 7),
    owed: 0,
    stage: 0,
    left: offer.weeks,
  });
  game.narrate(
    `Business expansion loan approved: ${money(offer.principal)} deposited (${money(offer.payment)}/week for ${offer.weeks} weeks).`,
    'good',
  );
  return {
    ok: true,
    billId,
    principal: offer.principal,
    dailyShare: offer.dailyShare,
    message: `Approved ${money(offer.principal)} business loan (${money(offer.payment)}/wk × ${offer.weeks}).`,
  };
}

/** At a bank counter it's "Bank"; anywhere else it's the banking app, which needs the phone. */
const where = (ctx: ActionCtx) => (ctx.place.tags.includes('bank') ? 'Bank' : 'Phone');

export const bank: ModDefinition = {
  id: 'bank',
  name: 'Money & Bills',
  version: '0.1.2',
  migrations: [
    {
      to: '0.1.1',
      describe: 'Count overdue loan instalments once in the remaining schedule.',
      run(world) {
        const loan = (world.flags.bills as unknown as Record<string, BillState> | undefined)?.loan;
        if (loan?.left !== undefined && loan.owed > 0 && loan.since !== undefined && loan.every > 0) {
          const overdue = Math.max(0, Math.round((loan.due - loan.since) / (loan.every * DAY)));
          loan.left = Math.max(0, loan.left - overdue);
        }
      },
    },
    {
      to: '0.1.2',
      describe: 'Keep the shares you hold apart from the market itself.',
      run(world) {
        const market = world.flags.market as { holdings?: Json } | undefined;
        if (!market?.holdings) return;
        world.flags.holdings = market.holdings;
        delete market.holdings;
      },
    },
  ],
  description: 'A bank account with an overdraft, savings and small loans; bills that arrive on schedule and escalate when unpaid.',
  requires: { 'core-life': '^0.3.0' },
  setup(api) {
    api.defineRegistry<BillDef>('bills');
    api.defineRegistry<PaymentSource>('payment-schedules');
    // Each player has their own (see seats.ts).
    api.personal('bills', 'bankTerm', 'creditHistory', 'collections', 'holdings');
    const accounts = api.defineRegistry<AccountDef>('accounts');
    accounts.add({
      id: MONEY,
      label: 'Checking',
      kind: 'checking',
      description: 'Everyday account for wages, bills, card purchases, and transfers.',
    });
    accounts.add({
      id: SAVINGS,
      label: 'High-Yield Savings',
      kind: 'savings',
      apy: SAVINGS_RATE * 52,
      description: 'Liquid savings earning weekly compounded interest every Sunday.',
    });
    accounts.add({
      id: CD,
      label: 'Term Deposit (CD)',
      kind: 'term',
      apy: CD_APY,
      lockDays: 7,
      earlyPenalty: CD_EARLY_PENALTY,
      description: 'Higher-rate locked deposit (7 or 30 days) paying out principal + interest at maturity.',
    });
    accounts.add({
      id: BROKERAGE,
      label: 'Brokerage Cash',
      kind: 'brokerage',
      description: 'Settlement cash for buying and selling stocks, ETFs, and bonds on the Exchange.',
    });
    accounts.add({
      id: CASH,
      label: 'Cash in hand',
      kind: 'cash',
      atmOnly: true,
      description: 'Physical bills for cash-only venues. Deposit or withdraw at any bank or ATM.',
    });
    registerMarkets(api);
    api.panel({
      id: 'bank.next-payment',
      slot: SLOTS.commitments,
      render(g) {
        const pay = upcomingPayments(g)[0];
        return pay
          ? {
              title: 'Next commitment',
              dueAt: pay.at,
              blocks: [{ type: 'text', text: fmtDateTime(pay.at) + ' · ' + pay.label + ' ' + money(pay.amount) }],
            }
          : null;
      },
    });
    api.hubSection({
      id: 'money',
      keywords: ['rent', 'bill', 'bills', 'budget', 'money', 'credit', 'bank', 'loan', 'balance'],
    });
    api.panel({
      id: 'bank.budget',
      slot: SLOTS.money,
      order: 33,
      render(game) {
        const month = Math.floor(dayOf(game.world.time) / MONTH_DAYS);
        const payments = upcomingPayments(game);
        const totals = monthlyBudget(game, month);
        return {
          title: 'Budget',
          blocks: [
            { type: 'text', strong: true, text: 'Upcoming payments · next 30 days' },
            { type: 'list', items: payments.map((p) => ({ text: `Day ${dayOf(p.at) + 1} · ${p.label}`, note: money(p.amount) })) },
            { type: 'text', strong: true, text: `Month ${month + 1} · days ${month * MONTH_DAYS + 1}–${(month + 1) * MONTH_DAYS}` },
            ...(totals.length
              ? [
                  {
                    type: 'rows' as const,
                    rows: totals.map((row) => ({ label: row.category, value: `${money(row.income)} in · ${money(row.out)} out` })),
                  },
                ]
              : [{ type: 'text' as const, text: 'No income or spending yet.' }]),
          ],
        };
      },
    });
    api.stat({ id: OVERDRAFT, label: 'Overdraft', kind: 'resource', min: 0, initial: 0, format: 'money' });
    api.stat({ id: CASH, label: 'Cash in hand', kind: 'resource', min: 0, initial: 0, format: 'money' });
    api.stat({ id: CD, label: 'Term Deposit', kind: 'resource', min: 0, initial: 0, format: 'money' });
    api.event<{ state: TermDepositState | null }>({
      id: 'bank.cd.set',
      reduce(world, d) {
        if (d.state) world.flags.bankTerm = structuredClone(d.state) as unknown as Json;
        else delete world.flags.bankTerm;
      },
    });
    api.action({
      id: 'bank.withdraw',
      label: () => `Withdraw ${money(50)} in cash`,
      category: 'Bank',
      visible: (ctx) => ctx.actor.isPlayer === true && ctx.place.tags.some((t) => t === 'bank' || t === 'atm'),
      available: (ctx) =>
        !ctx.place.tags.includes('atm') && !ctx.game.isOpen(ctx.place)
          ? 'The bank is closed.'
          : ctx.game.stat(ctx.actor.id, MONEY) < 50
            ? `You need ${money(50)} in your checking account.`
            : true,
      minutes: 2,
      perform(ctx) {
        moveMoney(ctx.game, ctx.actor.id, { [MONEY]: -50, [CASH]: 50 }, { with: ctx.place.name, category: 'transfer', note: 'Cash withdrawal' });
        ctx.game.narrate(`You withdraw ${money(50)} in cash.`, 'info');
      },
    });
    api.stat({ id: SAVINGS, label: 'Savings', kind: 'resource', min: 0, initial: 0, format: 'money' });

    api.event<{ id: string; state: BillState | null }>({
      id: 'bank.bill',
      reduce(world, d) {
        const all = { ...((world.flags.bills as unknown as Record<string, BillState> | undefined) ?? {}) };
        if (d.state) all[d.id] = structuredClone(d.state);
        else delete all[d.id];
        world.flags.bills = all as unknown as Json;
      },
    });

    // The cut-off phone: everything in the Phone category stops, for the player.
    api.gate({
      id: 'bank.phone',
      check: (ctx, o) => (o.category === 'Phone' && ctx.actor.isPlayer && cutOff(ctx.game, 'phone') ? 'Your phone has been cut off.' : true),
    });

    // Every morning at 09:00: new bills, notices, due dates, escalation.
    api.system({
      id: 'bank.bills',
      each: 'player',
      every: DAY,
      offset: DUE_AT,
      run(game) {
        const today = dayOf(game.world.time);
        for (const def of game.content.customRegistry<BillDef>('bills')!.all()) {
          const applies = def.applies?.(game) ?? true;
          const st = billsOf(game)[def.id];
          if (!st && applies) {
            const n = Math.max(0, Math.ceil((today - def.first) / def.every));
            setBill(game, def.id, {
              label: def.label,
              payee: def.payee,
              amount: def.amount,
              every: def.every,
              cuts: def.cuts ?? null,
              due: atDay(def.first + n * def.every),
              owed: 0,
              stage: 0,
            });
          } else if (st && !applies && st.owed === 0) setBill(game, def.id, null);
        }
        for (const [id, b] of Object.entries(billsOf(game))) {
          const dueDay = dayOf(b.due);
          if (dueDay - today === 3 && b.left === undefined) {
            game.narrate(`Your ${lower(b.label)} is in: ${money(b.amount)} from ${b.payee}, due ${WEEKDAYS[dueDay % 7]}.`, 'info');
            phoneText(
              game,
              { key: `payee:${b.payee}`, name: b.payee },
              false,
              `Your bill is ready: ${money(b.amount)}, paid by direct debit on ${WEEKDAYS[dueDay % 7]}.`,
            );
          }
          if (game.world.time >= b.due) fallDue(game, id, b);
          else escalate(game, id, b);
        }
      },
    });

    // Every night: money that came in pays off the overdraft. Sundays: the overdraft fee. Mondays: savings interest.
    api.system({
      id: 'bank.nightly',
      each: 'player',
      every: DAY,
      offset: hm(23),
      run(game) {
        const who = game.world.playerId;
        const od = game.stat(who, OVERDRAFT);
        const cash = game.stat(who, MONEY);
        if (od > 0 && cash > 0) {
          const pay = Math.min(od, cash);
          moveMoney(game, who, { [MONEY]: -pay, [OVERDRAFT]: -pay }, { with: 'Overdraft', category: 'transfer', note: 'Paid off' });
        }
        if (dayOf(game.world.time) % 7 === 6 && game.stat(who, OVERDRAFT) > 0) {
          moveMoney(game, who, { [OVERDRAFT]: OVERDRAFT_FEE }, { with: 'Bank', category: 'fees', note: 'Overdraft fee' });
          game.narrate(`The bank charges ${money(OVERDRAFT_FEE)} for being overdrawn this week.`, 'warn');
        }
        if (dayOf(game.world.time) % 7 === 6 && game.stat(who, SAVINGS) > 0)
          moveMoney(game, who, { [SAVINGS]: Math.round(game.stat(who, SAVINGS) * SAVINGS_RATE * 100) / 100 }, { with: 'Bank', category: 'interest' });
        // Mature active Term Deposit (CD) and credit principal + interest back to Checking.
        const cd = termDepositOf(game);
        if (cd && game.world.time >= cd.maturesAt) {
          const bal = game.stat(who, CD);
          if (bal > 0) {
            moveMoney(game, who, { [CD]: -bal, [MONEY]: bal }, { with: 'Term Deposit', category: 'transfer', note: 'Matured principal' });
            moveMoney(
              game,
              who,
              { [MONEY]: cd.projectedInterest },
              { with: 'Term Deposit', category: 'interest', note: `${cd.days}-day CD interest` },
            );
            game.narrate(`Your ${cd.days}-day Term Deposit matured! ${money(bal + cd.projectedInterest)} landed in Checking.`, 'good');
          }
          game.emit('bank.cd.set', { state: null });
        }
      },
    });

    api.action({
      id: 'bank.pay',
      label: 'Pay a bill',
      category: 'Phone',
      visible: (ctx) => ctx.actor.isPlayer === true,
      variants: (ctx) =>
        Object.entries(billsOf(ctx.game))
          .filter(([, b]) => b.owed > 0)
          .map(([id, b]) => ({ key: id, label: `Pay the ${lower(b.label)} (${money(b.owed)})`, category: where(ctx) })),
      available: (ctx) => (ctx.game.stat(ctx.actor.id, MONEY) < billsOf(ctx.game)[ctx.variant!.key]!.owed ? "You can't cover it yet." : true),
      minutes: (ctx) => (where(ctx) === 'Bank' ? 15 : 5),
      perform(ctx) {
        const g = ctx.game;
        const id = ctx.variant!.key;
        const b = billsOf(g)[id]!;
        pay(g, ctx.actor.id, -b.owed, { with: b.payee, category: b.left !== undefined ? 'loans' : 'bills', note: b.label });
        restore(g, b);
        setBill(g, id, b.left === 0 ? null : { ...b, owed: 0, stage: 0, since: undefined });
        g.narrate(
          `You pay ${money(b.owed)} to ${b.payee}.${b.stage >= 2 ? (b.cuts === 'phone' ? ' Your phone comes back to life.' : b.cuts === 'power' ? ' The power comes back on.' : '') : ''}`,
          'good',
        );
      },
    });

    const saveSteps = (): [string, string][] => [
      ['in:50', `Put ${money(50)} into savings`],
      ['in:200', `Put ${money(200)} into savings`],
      ['out:50', `Take ${money(50)} out of savings`],
      ['out:all', 'Take all your savings out'],
    ];
    api.action({
      id: 'bank.save',
      label: 'Savings',
      category: 'Phone',
      visible: (ctx) => ctx.actor.isPlayer === true,
      variants: (ctx) =>
        saveSteps()
          .filter(([k]) => k.startsWith('in') || ctx.game.stat(ctx.actor.id, SAVINGS) > 0)
          .map(([key, label]) => ({
            key,
            label,
            category: where(ctx),
          })),
      available(ctx) {
        const [dir, amt] = ctx.variant!.key.split(':') as ['in' | 'out', string];
        const have = ctx.game.stat(ctx.actor.id, dir === 'in' ? MONEY : SAVINGS);
        if (amt !== 'all' && have < Number(amt)) return dir === 'in' ? "You don't have that much." : "There isn't that much saved.";
        return true;
      },
      minutes: 2,
      perform(ctx) {
        const g = ctx.game;
        const [dir, amt] = ctx.variant!.key.split(':') as ['in' | 'out', string];
        const n = amt === 'all' ? g.stat(ctx.actor.id, dir === 'in' ? MONEY : SAVINGS) : Number(amt);
        moveMoney(g, ctx.actor.id, dir === 'in' ? { [MONEY]: -n, [SAVINGS]: n } : { [MONEY]: n, [SAVINGS]: -n }, {
          with: dir === 'in' ? 'Savings' : 'Current account',
          category: 'transfer',
        });
        g.narrate(dir === 'in' ? `${money(n)} goes into savings.` : `You move ${money(n)} back to your account.`, 'info');
      },
    });

    api.action({
      id: 'bank.loan',
      label(ctx) {
        const offer = creditOffer(ctx.game);
        return `Borrow ${money(offer.principal)} · ${offer.rate * 100}% interest for the term · ${money(offer.payment)} a week for ${offer.weeks} weeks`;
      },
      category: 'Bank',
      visible: (ctx) => ctx.place.tags.includes('bank') && ctx.actor.isPlayer === true,
      available(ctx) {
        const g = ctx.game;
        if (!g.isOpen(ctx.place)) return 'The bank is closed.';
        if (billsOf(g).loan) return 'You already have a loan.';
        const c = g.world.flags.collections as number | undefined;
        if (c !== undefined && g.world.time - c < 60 * DAY) return "The bank won't lend to you after a debt collection.";
        return true;
      },
      minutes: 30,
      start(ctx) {
        const g = ctx.game;
        const offer = creditOffer(g);
        pay(g, ctx.actor.id, offer.principal, { with: ctx.place.name, category: 'loans', note: 'Loan' });
        setBill(g, 'loan', {
          label: 'Loan repayment',
          payee: ctx.place.name,
          amount: offer.payment,
          principal: offer.principal,
          rate: offer.rate,
          every: 7,
          cuts: null,
          due: atDay(dayOf(g.world.time) + 7),
          owed: 0,
          stage: 0,
          left: offer.weeks,
        });
        g.narrate(
          `${money(offer.principal)} lands in your account. ${money(offer.payment)} a week comes back out, for ${offer.weeks} weeks.`,
          'info',
        );
      },
      perform(ctx) {
        const loan = billsOf(ctx.game).loan;
        if (loan?.principal) ctx.game.remember(ctx.actor.id, [], `Took out a ${money(loan.principal)} loan.`, { kind: 'money', salience: 5 });
      },
    });

    api.action({
      id: 'bank.business-loan',
      label(ctx) {
        const offer = businessLoanOffer(ctx.game);
        return `Business loan: ${money(offer.principal)} · ${Math.round(offer.rate * 100)}% · ${money(offer.payment)}/wk × ${offer.weeks}w`;
      },
      category: 'Bank',
      visible: (ctx) => ctx.place.tags.includes('bank') && ctx.actor.isPlayer === true,
      available(ctx) {
        if (!ctx.game.isOpen(ctx.place)) return 'The bank is closed.';
        const c = ctx.game.world.flags.collections as number | undefined;
        if (c !== undefined && ctx.game.world.time - c < 60 * DAY) return "The bank won't extend business credit after a debt collection.";
        return true;
      },
      minutes: 30,
      perform(ctx) {
        const res = takeBusinessLoan(ctx.game, 'Enterprise Expansion', ctx.place.name);
        if (!res.ok) ctx.game.narrate(res.message, 'warn');
      },
    });

    api.panel({
      id: 'bank.credit',
      slot: SLOTS.money,
      order: 36,
      render(game) {
        const offer = creditOffer(game);
        const loan = billsOf(game).loan;
        return {
          title: 'Credit',
          blocks: [
            {
              type: 'rows',
              rows: [
                { label: 'Arranged overdraft', value: money(offer.limit) },
                { label: 'Weekly fee while overdrawn', value: money(OVERDRAFT_FEE) },
              ],
            },
            ...(loan
              ? [
                  {
                    type: 'text' as const,
                    text: `Loan · ${money(loan.principal ?? 300)} principal · ${(loan.rate ?? 0.1) * 100}% term interest · ${loan.left} instalments left · ${money(loan.owed)} overdue`,
                  },
                ]
              : []),
            {
              type: 'list',
              items: creditHistory(game)
                .slice()
                .reverse()
                .map((h) => ({ text: `Day ${dayOf(h.at) + 1} · ${h.label}`, note: `${h.paid ? 'On time' : 'Late'} · ${money(h.amount)}` })),
            },
          ],
        };
      },
    });
    api.panel({
      id: 'bank.statement',
      slot: SLOTS.money,
      order: 35,
      render(game) {
        const groups = new Map<number, string[]>();
        for (const line of [...ledgerOf(game).lines].reverse()) {
          const day = dayOf(line.t) + 1;
          const entries = groups.get(day) ?? [];
          entries.push(
            `${accountName(game, line.account)} · ${line.amount > 0 ? '+' : ''}${money(line.amount)} · ${line.with || 'Other'} · ${line.category}${line.note ? ' · ' + line.note : ''} · balance ${money(line.balance)}`,
          );
          groups.set(day, entries);
        }
        return {
          title: 'Statement',
          blocks: [
            {
              type: 'searchable',
              label: 'Search statement',
              empty: 'No matching transactions.',
              groups: [...groups].map(([day, entries]) => ({ label: `Day ${day}`, entries })),
            },
          ],
        };
      },
    });
    api.panel({
      id: 'bank.money',
      slot: SLOTS.money,
      order: 32,
      render(game, ctx) {
        const rows: { label: string; value: string; tone?: 'bad' | 'warn' }[] = [];
        const saved = game.stat(ctx.viewer, SAVINGS);
        const od = game.stat(ctx.viewer, OVERDRAFT);
        rows.push({ label: 'Current account', value: money(game.stat(ctx.viewer, MONEY)) }, { label: 'Savings', value: money(saved) });
        rows.push({ label: 'Cash in hand', value: money(game.stat(ctx.viewer, 'bank.cash')) });
        if (od > 0) rows.push({ label: 'Overdrawn', value: money(od), tone: 'warn' });
        for (const b of Object.values(billsOf(game))) {
          const label = b.label.replace(/ bill$/, '');
          if (b.stage >= 2 && b.cuts) rows.push({ label, value: `${money(b.owed)} overdue, cut off`, tone: 'bad' });
          else if (b.stage >= 1) rows.push({ label, value: `${money(b.owed)} overdue`, tone: 'bad' });
          else
            rows.push({
              label,
              value: `${money(b.amount)} ${WEEKDAYS[dayOf(b.due) % 7]!.slice(0, 3)} ${b.left !== undefined ? `(${b.left} left)` : `day ${dayOf(b.due) + 1}`}`,
            });
        }
        const transfers = game.options().filter((o) => o.actionId === 'bank.save');
        return {
          title: 'Money',
          blocks: [
            { type: 'rows', rows },
            { type: 'actions', actions: transfers },
          ],
        };
      },
    });
  },
};
