import { dayOf, hm, MINUTES_PER_DAY as DAY, type Game } from '@lifesim/engine';
import { ledgerOf } from '@lifesim/mod-core-life';
import type { BillDef, BillState } from './index';

export interface Schedule {
  label: string;
  due: number;
  every: number;
  amount: number;
  owed?: number;
  left?: number;
}
export interface PaymentSource {
  id: string;
  schedule(game: Game): Schedule | null;
}
export interface UpcomingPayment {
  label: string;
  at: number;
  amount: number;
}
export const MONTH_DAYS = 30;

/** Project the next month using the current contracts. Arrears are included only on the next due date. */
export function upcomingPayments(game: Game): UpcomingPayment[] {
  const now = game.world.time;
  const end = now + MONTH_DAYS * DAY;
  const bills = (game.world.flags.bills ?? {}) as unknown as Record<string, BillState>;
  const schedules: Schedule[] = Object.values(bills);
  for (const def of game.content.customRegistry<BillDef>('bills')?.all() ?? []) {
    if (bills[def.id] || def.applies?.(game) === false || def.every <= 0) continue;
    const first = def.first * DAY + hm(9);
    const periods = Math.max(0, Math.ceil((now - first) / (DAY * def.every)));
    schedules.push({ ...def, due: first + periods * def.every * DAY });
  }
  for (const source of game.content.customRegistry<PaymentSource>('payment-schedules')?.all() ?? []) {
    const schedule = source.schedule(game);
    if (schedule) schedules.push(schedule);
  }
  const payments: UpcomingPayment[] = [];
  for (const s of schedules) {
    if (s.every <= 0) continue;
    for (let i = 0, at = s.due; at <= end && i < (s.left === 0 && s.owed ? 1 : (s.left ?? Infinity)); i++, at += s.every * DAY) {
      if (at > now)
        payments.push({ label: s.label, at, amount: Math.round(((s.left === 0 ? 0 : s.amount) + (i === 0 ? (s.owed ?? 0) : 0)) * 100) / 100 });
    }
  }
  return payments.sort((a, b) => a.at - b.at || a.label.localeCompare(b.label));
}

export function monthlyBudget(game: Game, month: number) {
  const totals = new Map<string, { category: string; income: number; out: number }>();
  for (const line of ledgerOf(game).lines) {
    if (Math.floor(dayOf(line.t) / MONTH_DAYS) !== month || line.category === 'transfer') continue;
    const signed = line.account === 'bank.overdraft' ? -line.amount : line.amount;
    const row = totals.get(line.category) ?? { category: line.category, income: 0, out: 0 };
    const key = signed > 0 ? 'income' : 'out';
    row[key] = Math.round((row[key] + Math.abs(signed)) * 100) / 100;
    totals.set(line.category, row);
  }
  return [...totals.values()].sort((a, b) => a.category.localeCompare(b.category));
}
