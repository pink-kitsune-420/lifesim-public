import { describe, expect, it } from 'vitest';
import { Game, loadMods, type ModDefinition } from '../src';

// T-702: traits can scale how fast someone gains or loses a stat, through addStats (so replay holds).
const mod: ModDefinition = {
  id: 'base',
  name: 'Base',
  version: '1.0.0',
  setup(api) {
    api.stat({ id: 'fit', label: 'Fitness', kind: 'skill', min: 0, max: 100, initial: 10 });
    api.stat({ id: 'fun', label: 'Fun', kind: 'need', min: 0, max: 100, initial: 50 });
    api.trait({ id: 'sporty', label: 'Sporty', description: '', gains: { fit: 1.5 }, drains: { fun: 2 } });
    api.trait({ id: 'calm', label: 'Calm', description: '' });
    api.scenario({
      id: 'base.start',
      label: 'Start',
      description: '',
      setup({ game, player }) {
        game.emit('place.add', { place: { id: 'room', name: 'Room', district: 'd', kind: 'room', tags: [], public: true, description: '' } });
        for (const [id, traits] of [
          ['p', player.traits ?? []],
          ['q', ['calm']],
        ] as const)
          game.emit('character.add', {
            character: {
              id,
              name: id,
              descriptor: id,
              pronouns: 'they',
              age: 30,
              isPlayer: id === 'p',
              lod: 'full',
              location: 'room',
              stats: {},
              inventory: {},
              conditions: {},
              traits: [...traits],
              flags: {},
            },
          });
        game.emit('player.set', { id: 'p' });
      },
    });
  },
};

describe('trait modifiers', () => {
  it('scale gains and losses of the listed stats only, for those with the trait', () => {
    const g = Game.create(loadMods([mod], ['base']).content, 'base.start', {
      seed: 1,
      player: { name: 'P', pronouns: 'they', age: 30, traits: ['sporty'] },
    });
    g.addStats('p', { fit: 4, fun: -5 });
    g.addStats('q', { fit: 4, fun: -5 });
    g.addStats('p', { fit: -2, fun: 3 });
    expect(g.stat('p', 'fit')).toBe(10 + 6 - 2);
    expect(g.stat('p', 'fun')).toBe(50 - 10 + 3);
    expect(g.stat('q', 'fit')).toBe(14);
    expect(g.stat('q', 'fun')).toBe(45);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });
});
