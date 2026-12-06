import { expect, it } from 'vitest';
import { Game, hm, loadMods } from '@lifesim/engine';
import { ledgerOf, moveMoney, pay } from '@lifesim/mod-core-life';
import { upcomingPayments, monthlyBudget } from '@lifesim/mod-bank';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const start = () => Game.create(content, 'city.new-in-town', { seed: 2, player: { name: 'Alex', pronouns: 'they', age: 24 } });
it('predicts thirty days of rent, bills and loan repayments to the cent', () => {
  const g = start();
  g.advance(hm(11) - g.world.time);
  g.emit('move', { who: 'player', to: 'oldtown.bank' });
  g.perform(g.options().find((o) => o.actionId === 'bank.loan')!.key);
  g.setStats('player', { money: 10000 });
  const forecast = upcomingPayments(g);
  expect(new Set(forecast.map((p) => p.label))).toEqual(new Set(['Rent', 'Phone bill', 'Electricity bill', 'Loan repayment']));
  g.advance(30 * 1440);
  const debits = ledgerOf(g).lines.filter((l) => l.amount < 0 && ['Rent', 'Phone bill', 'Electricity bill', 'Loan repayment'].includes(l.note ?? ''));
  expect(debits.map((l) => [l.t, l.note, -l.amount]).sort()).toEqual(forecast.map((p) => [p.at, p.label, p.amount]).sort());
});
it('separates income and spending and counts an overdraft-funded purchase once', () => {
  const g = start();
  pay(g, 'player', 75, { with: 'Cafe', category: 'wages' });
  moveMoney(g, 'player', { money: -25, 'bank.savings': 25 }, { with: 'Savings', category: 'transfer' });
  moveMoney(g, 'player', { money: -4, 'bank.overdraft': 6 }, { with: 'Power', category: 'bills' });
  expect(monthlyBudget(g, 0)).toEqual([
    { category: 'bills', income: 0, out: 10 },
    { category: 'wages', income: 75, out: 0 },
  ]);
  expect(monthlyBudget(g, 1)).toEqual([]);
});
