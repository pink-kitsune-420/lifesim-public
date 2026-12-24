import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, freshnessOf, modsForSetting } from '../src/index';

const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'city', DEFAULT_MODS));
const pair = () => {
  const g = Game.create(content, 'city.new-in-town', { seed: 4, player: { name: 'Wren', pronouns: 'she', age: 27 } });
  const ada = g.welcome({ name: 'Ada', pronouns: 'they', age: 31 });
  return { g, wren: g.player.id, ada };
};

describe('what players do for one another', () => {
  it('is never offered towards people nobody plays, or alone', () => {
    const { g } = pair();
    const towards = g.options().filter((o) => o.actionId.startsWith('core-life.hand-'));
    expect(new Set(towards.map((o) => o.target))).toEqual(new Set([g.players().find((id) => id !== g.player.id)]));
    const alone = Game.create(content, 'city.new-in-town', { seed: 4, player: { name: 'Wren', pronouns: 'she', age: 27 } });
    expect(alone.options().some((o) => o.actionId.startsWith('core-life.hand-'))).toBe(false);
  });

  it('passes things on as they are, and each of them reads their own side of it', () => {
    const { g, wren, ada } = pair();
    g.give(wren, 'ing.milk');
    g.advance(20 * 60);
    const old = freshnessOf(g, 'person', 'ing.milk').freshness;
    expect(old).toBeLessThan(100);
    const [mine, theirs] = [g.has(wren, 'ing.milk'), g.has(ada, 'ing.milk')];
    g.give(ada, 'ing.milk', -theirs);
    expect(g.perform(`core-life.hand-over|${ada}|ing.milk`).ok).toBe(true);
    expect([g.has(wren, 'ing.milk'), g.has(ada, 'ing.milk')]).toEqual([mine - 1, 1]);
    g.as(ada, () => expect(freshnessOf(g, 'person', 'ing.milk').freshness).toBeLessThanOrEqual(old));
    const last = (who: string) => g.as(who, () => g.log.filter((e) => e.type === 'narrate' && g.mine(e)).at(-1)!.data.text);
    expect(last(wren)).toMatch(/^You give Ada/);
    expect(last(ada)).toMatch(/^Wren gives you/);
  });

  it('moves money from one ledger to the other', () => {
    const { g, wren, ada } = pair();
    const cash = (who: string) => g.as(who, () => (g.world.flags.ledger as unknown as { lines: object[] }).lines.at(-1));
    const total = () => g.stat(wren, 'money') + g.stat(ada, 'money');
    const before = total();
    expect(g.perform(`core-life.hand-money|${ada}|20`).ok).toBe(true);
    expect(total()).toBe(before);
    expect(cash(wren)).toMatchObject({ amount: -20, with: 'Ada' });
    expect(cash(ada)).toMatchObject({ amount: 20, with: 'Wren' });
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });
});
