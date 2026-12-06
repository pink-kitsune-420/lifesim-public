import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, SLOTS } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { myMod } from '../src';

// Test the mod in a real world: the bundled mods plus yours.
const content = loadMods([...BUNDLED_MODS, myMod], [...DEFAULT_MODS, 'my-mod']).content;

describe('my mod', () => {
  it('feeds the ducks in a park, and only in a park', () => {
    const g = Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
    g.advance(hm(10) - g.world.time);
    expect(g.options().some((o) => o.actionId === 'my-mod.feed-ducks')).toBe(false);
    g.emit('move', { who: 'player', to: 'riverside.park' });
    const feed = g.options().find((o) => o.actionId === 'my-mod.feed-ducks');
    expect(feed?.enabled).toBe(true);
    g.perform(feed!.key);
    expect(g.stat('player', 'my-mod.ducks-fed')).toBe(1);
    expect(JSON.stringify(g.panels(SLOTS.you, { viewer: 'player' }))).toContain('fed the ducks 1 time');
    // The replay test: the event log rebuilds the same world.
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });
});
