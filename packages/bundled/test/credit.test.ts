import { Game, hm, loadMods, type SaveFile } from '@lifesim/engine';
import { expect, it } from 'vitest';
import { billsOf, creditOffer, creditHistory, upcomingPayments } from '@lifesim/mod-bank';
import { ledgerOf } from '@lifesim/mod-core-life';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';
const c = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const start = () => Game.create(c, 'city.new-in-town', { seed: 2, player: { name: 'Alex', age: 24, pronouns: 'they' } });
const until = (g: Game, d: number, h = 10) => g.advance(d * 1440 + hm(h) - g.world.time);
it('paid and missed direct debits change the available overdraft and the real loan quote', () => {
  for (const success of [true, false]) {
    const g = start();
    until(g, 9);
    g.setStats('player', { money: success ? 3000 : 0, 'bank.overdraft': success ? 0 : 200 });
    until(g, success ? 38 : 10);
    const offer = creditOffer(g);
    expect(offer.limit).toBe(success ? 300 : 100);
    expect(offer.principal).toBe(success ? 450 : 150);
    expect(creditHistory(g).at(-1)?.paid).toBe(success);
    g.emit('move', { who: 'player', to: 'oldtown.bank' });
    const choice = g.options().find((o) => o.actionId === 'bank.loan')!;
    expect(choice.label).toContain(offer.rate * 100 + '%');
    const before = g.stat('player', 'money');
    expect(g.perform(choice.key).ok).toBe(true);
    expect(g.stat('player', 'money') - before).toBe(offer.principal);
    expect(billsOf(g).loan!.amount * 6).toBeCloseTo(offer.principal * (1 + offer.rate), 2);
    expect(Game.replay(c, g.log).world).toEqual(g.world);
  }
});
it('a missed instalment caught up next week does not extend a six-instalment loan', () => {
  const g = start();
  until(g, 1);
  g.emit('move', { who: 'player', to: 'oldtown.bank' });
  g.perform(g.options().find((o) => o.actionId === 'bank.loan')!.key);
  until(g, 8, 8);
  g.setStats('player', { money: 0, 'bank.overdraft': 200 });
  until(g, 8);
  expect(billsOf(g).loan!.left).toBe(5);
  g.setStats('player', { money: 10000, 'bank.overdraft': 0 });
  expect(upcomingPayments(g).filter((p) => p.label === 'Loan repayment')[0]?.amount).toBe(120);
  until(g, 45);
  expect(billsOf(g).loan).toBeUndefined();
  expect(
    ledgerOf(g)
      .lines.filter((l) => l.note === 'Loan repayment')
      .reduce((s, l) => s - l.amount, 0),
  ).toBe(340);
});
it('migrates arrears on an older active loan without scheduling the missed instalment twice', () => {
  const g = start();
  until(g, 8);
  g.emit('bank.bill', {
    id: 'loan',
    state: {
      label: 'Loan repayment',
      payee: 'Bank',
      amount: 55,
      every: 7,
      cuts: null,
      due: 15 * 1440 + hm(9),
      owed: 65,
      stage: 1,
      since: 8 * 1440 + hm(9),
      left: 6,
    },
  });
  const save = JSON.parse(JSON.stringify(g.save())) as SaveFile;
  for (const mods of [save.mods, save.world.mods]) mods.find((m) => m.id === 'bank')!.version = '0.1.0';
  const loaded = Game.load(c, save).game;
  expect(billsOf(loaded).loan).toMatchObject({ amount: 55, left: 5, owed: 65 });
  expect(Game.replay(c, loaded.log).world).toEqual(loaded.world);
});
