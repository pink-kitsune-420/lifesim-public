import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, SLOTS, type SaveFile } from '@lifesim/engine';
import { billsOf, OVERDRAFT, SAVINGS } from '@lifesim/mod-bank';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-504: a bank account with an overdraft, savings, small loans, and bills that arrive on schedule.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const start = (seed = 1) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const opt = (g: Game, action: string, variant?: string) =>
  g.options().find((o) => o.actionId === action && (variant === undefined || o.variant === variant));
const lines = (g: Game, re: RegExp) => g.log.filter((e) => e.type === 'narrate' && re.test(e.data.text)).map((e) => e.t);
const setMoney = (g: Game, money: number, overdraft = 0) => g.emit('stats.set', { who: 'player', values: { money, [OVERDRAFT]: overdraft } });

describe('money', () => {
  it('bills arrive on schedule, with a notice three days before', () => {
    const g = start();
    for (let d = 1; d <= 60; d++) {
      until(g, day(d, 8));
      setMoney(g, 2000);
    }
    expect(lines(g, /^Phone bill paid: €15\.00/)).toEqual([day(10, 9), day(38, 9)]);
    expect(lines(g, /^Electricity bill paid: €42\.00/)).toEqual([day(20, 9), day(48, 9)]);
    expect(lines(g, /^Your phone bill is in/)).toEqual([day(7, 9), day(35, 9)]);
    expect(lines(g, /^Your electricity bill is in/)).toEqual([day(17, 9), day(45, 9)]);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('an unpaid phone bill: late fee, then cut off, then debt collectors', () => {
    const g = start();
    until(g, day(9, 12));
    setMoney(g, 0, 200); // broke, and the overdraft is used up
    until(g, day(10, 10));
    expect(billsOf(g).phone).toMatchObject({ owed: 25, stage: 1 });
    expect(lines(g, /phone bill bounced/i).length).toBe(1);
    // A week on: cut off. Everything on the phone stops working, with the reason.
    until(g, day(17, 10));
    expect(billsOf(g).phone!.stage).toBe(2);
    // (With money for a moment, so it's the cut-off and not an empty account that stops them.)
    setMoney(g, 5000, 200);
    const phone = g.options().filter((o) => o.category === 'Phone');
    expect(phone.length).toBeGreaterThan(0);
    for (const o of phone) expect(o.enabled, o.label).toBe(false);
    expect(phone.filter((o) => o.reason === 'Your phone has been cut off.').length).toBeGreaterThan(2);
    setMoney(g, 0, 200);
    // Two weeks on: a collection agency, a fee, a memory, and no loans.
    until(g, day(24, 10));
    expect(billsOf(g).phone).toMatchObject({ owed: 50, stage: 3 });
    expect(g.world.flags.collections).toBe(day(24, 9));
    expect(g.memoriesOf('player').some((m) => /debt collect/i.test(m.text))).toBe(true);
    g.emit('move', { who: 'player', to: 'oldtown.bank' });
    expect(opt(g, 'bank.loan')?.reason).toBe("The bank won't lend to you after a debt collection.");
    // Paying at the counter works with the phone cut off, and brings it back.
    setMoney(g, 100, 200);
    const pay = opt(g, 'bank.pay', 'phone');
    expect(pay).toMatchObject({ enabled: true, category: 'Bank', label: 'Pay the phone bill (€50.00)' });
    g.perform(pay!.key);
    expect(billsOf(g).phone).toMatchObject({ owed: 0, stage: 0 });
    expect(g.stat('player', 'money')).toBe(50);
    expect(g.options().filter((o) => o.category === 'Phone' && o.reason === 'Your phone has been cut off.')).toEqual([]);
  });

  it('an unpaid electricity bill cuts the power at home', () => {
    const g = start();
    until(g, day(19, 12));
    setMoney(g, 0, 200);
    until(g, day(27, 10));
    g.emit('move', { who: 'player', to: 'riverside.flat' });
    g.give('player', 'groceries', 1);
    expect(opt(g, 'core-life.tv')?.enabled).toBe(false);
    expect(opt(g, 'core-life.cook')?.enabled).toBe(false);
    setMoney(g, 200, 0);
    g.perform(opt(g, 'bank.pay', 'electricity')!.key);
    expect(opt(g, 'core-life.tv')?.enabled).toBe(true);
  });

  it('the overdraft covers a short bill; the balance never goes below zero; it is paid back when money comes in', () => {
    const g = start();
    until(g, day(9, 12));
    setMoney(g, 5);
    until(g, day(10, 10));
    expect(g.stat('player', 'money')).toBe(0);
    expect(g.stat('player', OVERDRAFT)).toBe(10);
    expect(billsOf(g).phone!.stage).toBe(0);
    // Shops don't take the overdraft.
    g.emit('move', { who: 'player', to: 'riverside.market' });
    expect(opt(g, 'core-life.buy', 'groceries')?.reason).toBe("You can't afford it.");
    setMoney(g, 100, 10);
    until(g, day(11, 10));
    expect(g.stat('player', OVERDRAFT)).toBe(0);
    expect(g.stat('player', 'money')).toBe(90);
    expect(JSON.stringify(g.panels(SLOTS.money, { viewer: 'player' }))).toContain('Electricity');
  });

  it('savings: in, out, and a little interest', () => {
    const g = start();
    until(g, day(1, 10));
    setMoney(g, 500);
    g.perform(opt(g, 'bank.save', 'in:200')!.key);
    expect(g.stat('player', 'money')).toBe(300);
    expect(g.stat('player', SAVINGS)).toBe(200);
    until(g, day(8, 10));
    expect(g.stat('player', SAVINGS)).toBeCloseTo(200.2, 2);
    g.perform(opt(g, 'bank.save', 'out:all')!.key);
    expect(g.stat('player', SAVINGS)).toBe(0);
  });

  it('a small loan: €300 now, six weekly repayments; missing one counts like a missed bill', () => {
    const g = start();
    until(g, day(1, 10));
    g.emit('move', { who: 'player', to: 'oldtown.bank' });
    setMoney(g, 50);
    const loan = opt(g, 'bank.loan');
    expect(loan?.enabled, loan?.reason).toBe(true);
    g.perform(loan!.key);
    expect(g.stat('player', 'money')).toBe(350);
    expect(opt(g, 'bank.loan')?.reason).toBe('You already have a loan.');
    for (let d = 2; d <= 50; d++) {
      until(g, day(d, 8));
      setMoney(g, 1000);
    }
    expect(lines(g, /^Loan repayment paid: €55\.00/).length).toBe(6);
    expect(billsOf(g).loan).toBeUndefined();

    const h = start(2);
    until(h, day(1, 10));
    h.emit('move', { who: 'player', to: 'oldtown.bank' });
    h.perform(opt(h, 'bank.loan')!.key);
    until(h, day(7, 12));
    setMoney(h, 0, 200);
    until(h, day(8, 13));
    expect(billsOf(h).loan).toMatchObject({ owed: 65, stage: 1 });
  });

  it('older saves pick up the bank', () => {
    const g = start(4);
    until(g, day(0, 10));
    const save = JSON.parse(JSON.stringify(g.save())) as SaveFile;
    for (const list of [save.mods, save.world.mods]) list.find((m) => m.id === 'city')!.version = '0.5.0';
    delete save.world.places['oldtown.bank'];
    const { game, migrated } = Game.load(content, save);
    expect(migrated.some((m) => m.startsWith('Linden City 0.5.0 → 0.6.0'))).toBe(true);
    expect(game.world.places['oldtown.bank']?.tags).toContain('bank');
    game.advance(MINUTES_PER_DAY);
    expect(game.runtimeProblems).toEqual([]);
  });
});
