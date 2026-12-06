import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, type ModDefinition } from '@lifesim/engine';
import { fireDrama } from '@lifesim/mod-drama';
import { activeStory } from '@lifesim/mod-story';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// B-011: while a story waits for an answer, checking whether a dialog is open (other mods do, hourly) must not
// build every option in the game.
let looked = 0;
const counter: ModDefinition = {
  id: 'zz-count',
  name: 'Test: counts option builds',
  version: '0.0.0',
  setup(api) {
    api.action({
      id: 'zz.count',
      label: 'Never offered',
      category: 'Test',
      minutes: 0,
      visible: () => {
        looked++;
        return false;
      },
      perform: () => {},
    });
  },
};
const content = loadMods([...BUNDLED_MODS, counter], [...DEFAULT_MODS, 'zz-count']).content;

describe('B-011: a waiting story is cheap', () => {
  it('eleven idle hours with a life event unanswered build no options', () => {
    const g = Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
    g.advance(MINUTES_PER_DAY + hm(10) - g.world.time);
    fireDrama(g, 'lost-wallet');
    expect(activeStory(g)).toBeDefined();
    looked = 0;
    g.advance(11 * 60);
    expect(activeStory(g)).toBeDefined();
    expect(looked).toBe(0);
  });
});
