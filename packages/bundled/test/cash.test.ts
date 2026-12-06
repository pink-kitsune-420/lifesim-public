import { expect, it } from 'vitest';
import { Game, loadMods, hm, type SaveFile } from '@lifesim/engine';
import { ledgerProblems } from '@lifesim/mod-core-life';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '../src';
for (const [setting, scenario, machine, shop, version] of [
  ['city', 'city.new-in-town', 'oldtown.bank', 'eastfield.noodle', '0.7.0'],
  ['town', 'town.cottage', 'hightown.stores', 'harbour.anchor', '0.1.0'],
] as const)
  it(`${setting}: withdraw and spend cash at a cash-only shop, including on an older save`, () => {
    const content = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS)).content;
    const fresh = Game.create(content, scenario, { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } });
    const save = JSON.parse(JSON.stringify(fresh.save())) as SaveFile;
    for (const mods of [save.mods, save.world.mods]) mods.find((m) => m.id === setting)!.version = version;
    for (const id of [machine, shop]) save.world.places[id]!.tags = save.world.places[id]!.tags.filter((t) => t !== 'atm' && t !== 'cash-only');
    const g = Game.load(content, save).game;
    g.advance(hm(13) - g.world.time);
    const visit = (to: string) => g.emit('move', { who: 'player', to });
    visit(machine);
    const before = g.stat('player', 'money');
    const withdraw = g.options().find((o) => o.actionId === 'bank.withdraw')!;
    expect(g.perform(withdraw.key).ok).toBe(true);
    expect(g.stat('player', 'money')).toBe(before - 50);
    visit(shop);
    const choices = g.options().filter((o) => o.actionId === 'core-life.buy');
    expect(choices.some((o) => !o.enabled && o.reason?.includes('cash only'))).toBe(true);
    const cash = choices.find((o) => o.enabled && o.variant?.startsWith('cash:'))!;
    expect(g.perform(cash.key).ok).toBe(true);
    expect(g.stat('player', 'bank.cash')).toBeLessThan(50);
    expect(g.stat('player', 'money')).toBe(before - 50);
    expect(ledgerProblems(g)).toEqual([]);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });
