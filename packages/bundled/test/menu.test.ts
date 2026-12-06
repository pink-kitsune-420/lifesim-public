import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, buildMenu } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, makeBot, MENU_ORDER, MenuStats, modsForSetting } from '../src';

// T-1201, T-1404: the menu a player sees (Now and Act) and each level of the Act tree have a median of 6 rows or fewer
// over a sim week, and what's pressing is under Now.
function week(setting: 'city' | 'town', seed: number): MenuStats {
  const content = loadMods(BUNDLED_MODS, setting === 'city' ? DEFAULT_MODS : modsForSetting(BUNDLED_MODS, 'town', DEFAULT_MODS)).content;
  const g = Game.create(content, setting === 'city' ? 'city.new-in-town' : 'town.cottage', {
    seed,
    player: { name: 'Alex', pronouns: 'they', age: 24 },
  });
  const choose = makeBot(g, seed);
  const stats = new MenuStats();
  while (g.world.time < 7 * MINUTES_PER_DAY) {
    const options = g.options();
    stats.note(options, undefined, g);
    g.perform(choose(options).key);
    if (g.world.time % MINUTES_PER_DAY < 60) g.compact();
  }
  return stats;
}

describe('a shorter menu', () => {
  for (const [setting, seed] of [
    ['city', 1],
    ['city', 2],
    ['city', 3],
    ['town', 1],
  ] as const)
    it(`${setting} seed ${seed}: median visible options over a week is 6 or fewer`, () => {
      const s = week(setting, seed);
      expect(s.sizes.length).toBeGreaterThan(100);
      expect(s.median).toBeLessThanOrEqual(6);
      expect(s.levelMedian).toBeLessThanOrEqual(6);
    });

  it('hungry at home with food: eating is under Now; at shift time at work, the shift is', () => {
    const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
    const g = Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
    g.emit('stats.set', { who: 'player', values: { 'need.food': 10 } });
    const now = () => buildMenu(g.options(), MENU_ORDER).now.map((o) => o.actionId);
    expect(now()[0]).toMatch(/core-life\.(eat|cook)/);
    g.emit('stats.set', { who: 'player', values: { 'need.food': 90 } });
    g.emit('flag.set', { who: 'player', key: 'job', value: { id: 'city.barista', since: 0, performance: 60, missed: 0, owed: 0, done: [] } });
    g.advance(MINUTES_PER_DAY + hm(6) - g.world.time);
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    // Before the shift: never "Quit" first.
    expect(now()).not.toContain('work.quit');
    const shiftOn = () => g.options().some((o) => o.actionId === 'work.shift' && o.enabled);
    for (let i = 0; i < 72 && !shiftOn(); i++) {
      g.advance(60);
      g.emit('move', { who: 'player', to: 'oldtown.cafe' });
      g.emit('stats.set', { who: 'player', values: { 'need.food': 90, 'need.energy': 90, 'need.hygiene': 90 } });
    }
    expect(now()[0]).toBe('work.shift');
  });
});
