import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { SAVINGS, billsOf, breakTermDeposit, openTermDeposit, termDepositOf, transferFunds } from '../src';

const makeGame = () =>
  Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
    seed: 13,
    player: { name: 'Alex', pronouns: 'they', age: 24 },
  });

describe('mod-bank', () => {
  it('supports savings transfers, term deposits, bills lookup, and deterministic replay', () => {
    const g = makeGame();
    g.addStats(g.player.id, { money: 500 });
    const t = transferFunds(g, 'money', SAVINGS, 100);
    expect(t.ok).toBe(true);
    expect(g.stat(g.player.id, SAVINGS)).toBeGreaterThanOrEqual(100);
    const cd = openTermDeposit(g, 100, 7);
    expect(cd.ok).toBe(true);
    expect(termDepositOf(g)).not.toBeNull();
    const brk = breakTermDeposit(g);
    expect(brk.ok).toBe(true);
    expect(termDepositOf(g)).toBeNull();
    expect(typeof billsOf(g)).toBe('object');
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });
});
