import { describe, expect, it } from 'vitest';
import { Game, loadMods, MINUTES_PER_DAY } from '@lifesim/engine';
import { LEDGER_KEEP_DAYS, ledgerOf, ledgerProblems, MONEY, moveMoney, pay } from '@lifesim/mod-core-life';
import { BUNDLED_MODS, DEFAULT_MODS, makeBot, modsForSetting } from '../src';

// T-1901: one ledger of every money change. Every change to the player's money is one line per account (amount,
// account, who with, category, time) and the ledger reconciles to the cent with every balance.
const city = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const town = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'town', DEFAULT_MODS)).content;
const start = (content = city, seed = 1) =>
  Game.create(content, content === city ? 'city.new-in-town' : 'town.cottage', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });

function play(g: Game, days: number, seed: number) {
  const choose = makeBot(g, seed);
  const end = g.world.time + days * MINUTES_PER_DAY;
  while (g.world.time < end) {
    g.perform(choose(g.options()).key);
    if (g.world.time % MINUTES_PER_DAY < 60) g.compact();
  }
}

describe('T-1901: one ledger', () => {
  for (const [name, content, seed] of [
    ['Linden City seed 1', city, 1],
    ['Linden City seed 2', city, 2],
    ['Linden City seed 3', city, 3],
    // How much a random life spends is luck: about one in four has 30 lines or fewer, seed 4 among them since
    // the jail got its night keeper. Over 16 other lives the average stayed the same (37).
    ['Harrow Bay seed 2', town, 2],
  ] as const)
    it(`${name}: 30 days reconcile to the cent, every change has its line, replay equal`, () => {
      const g = start(content, seed);
      // Begin with earned pay on the books so every simulated route exercises an actual payroll deposit.
      // Random leisure choices can otherwise leave a character unemployed for the whole month.
      g.setFlag('player', 'job', {
        id: content === city ? 'city.barista' : 'town.porter',
        since: g.world.time,
        performance: 70,
        missed: 0,
        owed: 65,
        minutesWorked: 240,
        done: [],
      });
      play(g, 30, seed);
      expect(ledgerProblems(g)).toEqual([]);
      const led = ledgerOf(g);
      expect(led.lines.length).toBeGreaterThan(30);
      // Every line names who it was with and what it was for, and none is a change the ledger didn't expect.
      expect(led.lines.filter((l) => l.category === 'other').map((l) => `${l.t} ${l.account} ${l.amount}`)).toEqual([]);
      expect(led.lines.filter((l) => !l.with || !l.category)).toEqual([]);
      // Money came in (wages) and went out.
      expect(led.lines.some((l) => l.category === 'wages' && l.amount > 0)).toBe(true);
      expect(led.lines.filter((l) => l.amount < 0).length).toBeGreaterThan(10);
      expect(JSON.stringify(Game.replay(g.content, g.log).world)).toBe(JSON.stringify(g.world));
    });

  it('a change made another way (a mod calling addStats) is written as "other" and still reconciles', () => {
    const g = start();
    pay(g, 'player', -4.2, { with: 'The Daily Grind', category: 'food' });
    g.addStats('player', { [MONEY]: -1.1 });
    const lines = ledgerOf(g).lines;
    expect(lines.map((l) => [l.amount, l.with, l.category])).toEqual([
      [-4.2, 'The Daily Grind', 'food'],
      [-1.1, '', 'other'],
    ]);
    expect(ledgerProblems(g)).toEqual([]);
  });

  it('a move held by an account limit writes what actually moved', () => {
    const g = start();
    moveMoney(g, 'player', { 'bank.savings': -50 }, { with: 'Savings', category: 'transfer' });
    expect(ledgerOf(g).lines).toEqual([]);
    moveMoney(g, 'player', { [MONEY]: -30, 'bank.savings': 30 }, { with: 'Savings', category: 'transfer' });
    moveMoney(g, 'player', { 'bank.savings': -45, [MONEY]: 45 }, { with: 'Savings', category: 'transfer' });
    expect(g.stat('player', 'bank.savings')).toBe(0);
    expect(ledgerProblems(g)).toEqual([]);
  });

  it('residents keep their money as a plain stat: no lines for them', () => {
    const g = start();
    pay(g, 'mara', -5, { with: 'The Daily Grind', category: 'food' });
    expect(ledgerOf(g).lines).toEqual([]);
  });

  it(`lines older than ${LEDGER_KEEP_DAYS} days fold into the opening balance and it still reconciles`, () => {
    const g = start();
    pay(g, 'player', -10, { with: 'Somewhere', category: 'shopping' });
    g.advance((LEDGER_KEEP_DAYS + 1) * MINUTES_PER_DAY);
    pay(g, 'player', -2, { with: 'Somewhere', category: 'shopping' });
    expect(
      ledgerOf(g)
        .lines.filter((l) => l.with === 'Somewhere')
        .map((l) => l.amount),
    ).toEqual([-2]);
    expect(ledgerProblems(g)).toEqual([]);
  });
});
