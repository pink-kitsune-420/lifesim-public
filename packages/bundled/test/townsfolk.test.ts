import { describe, expect, it } from 'vitest';
import { Game, loadMods, MINUTES_PER_DAY, TICK } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, tripOf } from '../src';

const worlds = [
  ['city.new-in-town', loadMods(BUNDLED_MODS, DEFAULT_MODS).content],
  ['town.cottage', loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'town', DEFAULT_MODS)).content],
] as const;

describe.each(worlds)('extra townsfolk (%s)', (scenario, content) => {
  const start = (townsfolk: string) =>
    Game.create(content, scenario, { seed: 5, player: { name: 'Alex', pronouns: 'they', age: 25 }, options: { 'core-life.townsfolk': townsfolk } });
  const extra = (g: Game) => Object.values(g.world.characters).filter((c) => c.id.startsWith('townsfolk.'));

  it('adds nobody unless asked', () => {
    const g = start('none');
    g.advance(60);
    expect(extra(g)).toHaveLength(0);
  });

  it('adds distinct adults once, who get out and about, and replays exactly', () => {
    const g = start('many');
    const seen = new Map<string, Set<string>>();
    let travelling = 0;
    while (g.world.time < 2 * MINUTES_PER_DAY) {
      g.advance(TICK);
      for (const c of extra(g)) {
        seen.set(c.id, (seen.get(c.id) ?? new Set()).add(c.location));
        if (tripOf(c)) travelling++;
      }
    }
    const people = extra(g);
    expect(people).toHaveLength(20);
    expect(new Set(people.map((c) => c.name)).size).toBe(20);
    expect(people.every((c) => c.age >= 18)).toBe(true);
    // At home among the other residents, not in a flat that is for rent.
    const others = Object.values(g.world.characters).filter((c) => !c.isPlayer && !c.id.startsWith('townsfolk.'));
    for (const c of people)
      expect(
        others.some((o) => o.homeId === c.homeId),
        c.homeId,
      ).toBe(true);
    // Out of the house, on foot or by bus, most of them within two days.
    expect([...seen.values()].filter((s) => s.size > 1).length).toBeGreaterThan(14);
    expect(travelling).toBeGreaterThan(20);
    for (const c of people)
      for (const b of c.routine!) {
        const hours = g.world.places[b.at]!.hours;
        if (hours && hours.close > hours.open) expect(b.from >= hours.open && b.to <= hours.close, `${b.at} ${b.from}-${b.to}`).toBe(true);
      }
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });
});
