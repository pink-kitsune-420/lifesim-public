import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { certFlag, learning, learningOf } from '../src';

describe('mod-learning', () => {
  it('exposes learning state, certification flags, and deterministic replay', () => {
    expect(learning.id).toBe('learning');
    expect(certFlag('first-aid')).toBe('cert:first-aid');
    const g = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
      seed: 22,
      player: { name: 'Alex', pronouns: 'they', age: 24 },
    });
    const st = learningOf(g, g.player.id);
    expect(st).toBeTypeOf('object');
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });
});
