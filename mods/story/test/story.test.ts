import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { STORY_TIMEOUT, activeStory, story, storyQueue, storylets } from '../src';

describe('mod-story', () => {
  it('registers storylets and tracks active/queued stories with deterministic replay', () => {
    expect(story.id).toBe('story');
    expect(STORY_TIMEOUT).toBeGreaterThan(0);
    const g = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
      seed: 24,
      player: { name: 'Alex', pronouns: 'they', age: 24 },
    });
    expect(storylets(g)?.all().length ?? 0).toBeGreaterThan(0);
    expect(activeStory(g) === undefined || typeof activeStory(g)?.id === 'string').toBe(true);
    expect(Array.isArray(storyQueue(g))).toBe(true);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });
});
