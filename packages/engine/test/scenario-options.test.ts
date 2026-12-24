import { describe, expect, it } from 'vitest';
import { Game, loadMods, type ModDefinition } from '../src';

const base: ModDefinition = {
  id: 'base',
  name: 'Base',
  version: '1.0.0',
  setup(api) {
    api.worldOption({ id: 'base.storms', label: 'Storms', type: 'boolean', default: true });
    api.scenario({
      id: 'calm',
      label: 'Calm',
      description: 'No storms here.',
      options: { 'base.storms': false, 'base.unknown': 3 },
      setup({ game, player }) {
        game.emit('place.add', { place: { id: 'p', name: 'P', district: 'd', kind: 'home', tags: [], public: true } });
        game.emit('character.add', {
          character: { id: 'me', name: player.name, descriptor: 'you', pronouns: 'she', age: 30, isPlayer: true, lod: 'full', location: 'p', stats: {}, inventory: {}, conditions: {}, traits: [], flags: {} }, // prettier-ignore
        });
        game.emit('player.set', { id: 'me' });
      },
    });
  },
};

describe('options a story starts with', () => {
  const { content } = loadMods([base], ['base']);
  const make = (options?: Record<string, boolean>) => Game.create(content, 'calm', { seed: 1, player: { name: 'A' } as never, options });
  it('come before the defaults, and after what the player chose', () => {
    expect(make().option('base.storms')).toBe(false);
    expect(make({ 'base.storms': true }).option('base.storms')).toBe(true);
    expect(make().world.options).toEqual({ 'base.storms': false });
  });
});
