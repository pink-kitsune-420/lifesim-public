import { describe, expect, it } from 'vitest';
import { Game, loadMods, MINUTES_PER_DAY } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, makeBot, repetition } from '../src';

// B-014: the bot's fallback wait is still the hour-long one; the open-ended wait is an occasional choice, and its
// "nothing happened" line doesn't take over the written text.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;

describe('B-014: the bot and the open-ended wait', () => {
  // One week holds about a dozen waits, too few to judge by, so four lives are counted together.
  it('a week: most waits are fixed, and repeats stay where they were before T-1203', () => {
    const waits = { until: 0, fixed: 0 };
    for (const seed of [1, 2, 3, 4]) {
      const g = Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
      const choose = makeBot(g, seed);
      while (g.world.time < 7 * MINUTES_PER_DAY) {
        const o = choose(g.options());
        if (o.actionId === 'core-life.wait') waits[o.variant === 'until' ? 'until' : 'fixed']++;
        g.perform(o.key);
      }
      expect(repetition(g).rate, `seed ${seed}`).toBeLessThan(0.05);
    }
    expect(waits.until).toBeGreaterThan(0);
    expect(waits.until / (waits.until + waits.fixed)).toBeLessThan(0.35);
  });
});
