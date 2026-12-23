import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { ailmentOf, health, healthOf, infect, isIll } from '../src';

describe('mod-health', () => {
  it('tracks infection and illness status with deterministic replay', () => {
    expect(health.id).toBe('health');
    const g = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
      seed: 20,
      player: { name: 'Alex', pronouns: 'they', age: 24 },
    });
    expect(typeof healthOf(g, g.player.id)).toBe('object');
    expect(typeof isIll(g, g.player.id)).toBe('boolean');
    infect(g, g.player.id, 'flu', { stage: 'sick' });
    expect(ailmentOf(g, g.player.id, 'flu')).not.toBeNull();
    expect(isIll(g, g.player.id)).toBe(true);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });
});
