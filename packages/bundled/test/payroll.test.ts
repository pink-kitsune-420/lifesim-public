import { expect, it } from 'vitest';
import { Game, loadMods, hm, SLOTS } from '@lifesim/engine';
import { ledgerOf } from '@lifesim/mod-core-life';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '../src';
for (const [setting, scenario, job, hour, rate] of [
  ['city', 'city.new-in-town', 'city.barista', 18, 0.1],
  ['town', 'town.cottage', 'town.porter', 17, 0.08],
] as const)
  it(`${setting} deposits net wages at the local payday and keeps the itemised slip`, () => {
    const c = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS)).content;
    const g = Game.create(c, scenario, { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } });
    const at = 4 * 1440 + hm(hour);
    g.advance(at - 15 - g.world.time);
    g.setFlag('player', 'job', { id: job, since: 0, performance: 80, missed: 0, owed: 200.55, minutesWorked: 840, done: [] });
    const before = g.stat('player', 'money');
    g.advance(15);
    const deduction = Math.round(100.55 * rate * 100) / 100;
    const net = Math.round((200.55 - deduction) * 100) / 100;
    expect(g.player.flags.payslips).toMatchObject([{ at, minutes: 840, gross: 200.55, deduction, net }]);
    expect(g.stat('player', 'money') - before).toBeCloseTo(net, 2);
    expect(ledgerOf(g).lines.filter((l) => l.category === 'wages')).toMatchObject([{ amount: net, t: at }]);
    expect(JSON.stringify(g.panels(SLOTS.money, { viewer: 'player' }))).toContain('14.00 h');
    expect(Game.replay(c, g.log).world).toEqual(g.world);
  });
