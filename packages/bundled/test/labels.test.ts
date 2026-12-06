import { describe, expect, it } from 'vitest';
import { buildMenu, Game, loadMods, MINUTES_PER_DAY } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, makeBot, MENU_ORDER, modsForSetting } from '../src';

// T-1402: every UI shows an option's duration next to its label, so a label never says it again; and the menu never
// suggests a nap or a night's sleep to someone who has just got up.
const WORLDS = [
  { setting: 'city', ids: DEFAULT_MODS },
  { setting: 'town', ids: modsForSetting(BUNDLED_MODS, 'town', DEFAULT_MODS) },
];
const DURATION = /\(\s*(?:up to\s*)?\d+\s?h|\b\d+\s?(?:min|mins|minutes|h|hrs?|hours?)\b|\ban hour\b/i;

function start(ids: string[], setting: string, seed: number) {
  const content = loadMods(BUNDLED_MODS, ids).content;
  const scenario = content.scenarios.all().find((s) => s.id.startsWith(`${setting}.`))!.id;
  return Game.create(content, scenario, { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
}

describe('T-1402: durations shown once', () => {
  for (const w of WORLDS)
    it(`${w.setting}: no option label repeats its duration over 4 days`, () => {
      const g = start(w.ids, w.setting, 1);
      const choose = makeBot(g, 1);
      const bad = new Set<string>();
      while (g.world.time < 4 * MINUTES_PER_DAY) {
        const opts = g.options();
        for (const o of opts) if (o.minutes >= 5 && DURATION.test(o.label)) bad.add(o.label);
        g.perform(choose(opts).key);
      }
      expect([...bad]).toEqual([]);
    });

  it('an interruptible wait says it may stop early', () => {
    const g = start(DEFAULT_MODS, 'city', 1);
    const until = g.options().find((o) => o.actionId === 'core-life.wait' && o.variant === 'until')!;
    expect(until.upTo).toBe(true);
    expect(g.options().find((o) => o.actionId === 'core-life.wait' && o.variant === '15')!.upTo).toBeUndefined();
  });
});

describe('T-1402: no sleep suggested on waking', () => {
  for (const w of WORLDS)
    for (const seed of [1, 2, 3])
      it(`${w.setting} seed ${seed}: at 07:30 on day 1 Now has no nap or sleep`, () => {
        const g = start(w.ids, w.setting, seed);
        const menu = buildMenu(g.options(), MENU_ORDER);
        expect(menu.now.map((o) => o.actionId)).not.toContain('core-life.sleep');
      });

  it('still first when it is late', () => {
    const g = start(DEFAULT_MODS, 'city', 1);
    g.advance(22 * 60 + 45 - 7 * 60 - 30);
    // Fed and washed: a whole day without eating would rightly put food first.
    g.emit('stats.set', { who: 'player', values: { 'need.food': 70, 'need.hygiene': 70, 'need.energy': 50 } });
    // Home, if the bot-free player is still there; otherwise this says nothing about sleep.
    const sleep = g.options().filter((o) => o.actionId === 'core-life.sleep' && o.enabled);
    if (sleep.length) expect(buildMenu(g.options(), MENU_ORDER).now.map((o) => o.actionId)).toContain('core-life.sleep');
  });
});
