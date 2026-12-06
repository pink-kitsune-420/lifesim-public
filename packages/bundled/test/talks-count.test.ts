import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY } from '@lifesim/engine';
import { AXES, threadOf } from '@lifesim/mod-social';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// B-003: every face-to-face social action is a talk: it moves "last talked" and the shared history's talk count.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;

function familiar() {
  const g = Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
  g.advance(MINUTES_PER_DAY + hm(15, 0) - g.world.time);
  for (const [a, b] of [
    ['player', 'mara'],
    ['mara', 'player'],
  ] as const) {
    g.setRelFlag(a, b, 'knowsName', true);
    g.relate(a, b, { [AXES.familiarity]: 40, [AXES.affection]: 30, [AXES.trust]: 30 });
  }
  g.emit('move', { who: 'player', to: 'riverside.park' });
  g.emit('move', { who: 'mara', to: 'riverside.park' });
  return g;
}

describe('B-003: social actions count as talking', () => {
  for (const id of ['social.promise-meet', 'social.offer-help', 'social.borrow', 'social.share']) {
    it(id, () => {
      const g = familiar();
      const o = g.options().find((x) => x.actionId === id && x.target === 'mara' && x.enabled);
      expect(o, `${id} not available`).toBeDefined();
      const talks = threadOf(g, 'mara', 'player')?.talks ?? 0;
      g.perform(o!.key, undefined, { invited: true });
      expect(g.rel('player', 'mara').flags.lastTalk).toBe(g.world.time);
      expect(threadOf(g, 'mara', 'player')!.talks).toBe(talks + 1);
    });
  }
});
