import { describe, expect, it } from 'vitest';
import { Game, loadMods, setActiveCurrency } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { MAX_ACTIVE, aspirations, aspirationsOf } from '../src';

describe('mod-aspirations', () => {
  it('tracks aspirations state and respects active currency with deterministic replay', () => {
    expect(aspirations.id).toBe('aspirations');
    expect(MAX_ACTIVE).toBe(3);
    setActiveCurrency({ id: 'usd', name: 'US Dollar', code: 'USD', symbol: '$', position: 'prefix', decimals: 2 });
    const g = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
      seed: 17,
      player: { name: 'Alex', pronouns: 'they', age: 24 },
    });
    const st = aspirationsOf(g, g.player.id);
    expect(st.active).toBeTypeOf('object');
    expect(st.done).toBeTypeOf('object');
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });
});
