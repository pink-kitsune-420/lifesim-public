import { describe, expect, it } from 'vitest';
import { Game, loadMods, type ModDefinition } from '../src';

// T-806: pictures of places come from mods; they never touch the world, and a broken source never breaks the game.
const picked: string[] = [];
const world: ModDefinition = {
  id: 'w',
  name: 'W',
  version: '1.0.0',
  setup(api) {
    api.scenario({
      id: 'w.start',
      label: 'S',
      description: '',
      setup({ game }) {
        game.emit('place.add', { place: { id: 'room', name: 'Room', district: 'd', kind: 'room', tags: [], public: true, description: '' } });
        game.emit('character.add', {
          character: {
            id: 'me',
            name: 'me',
            descriptor: 'you',
            pronouns: 'they',
            age: 30,
            lod: 'full',
            location: 'room',
            stats: {},
            inventory: {},
            conditions: {},
            traits: [],
            flags: {},
            isPlayer: true,
          },
        });
        game.emit('player.set', { id: 'me' });
      },
    });
  },
};
const broken: ModDefinition = {
  id: 'broken',
  name: 'Broken',
  version: '1.0.0',
  setup(api) {
    api.backdrop({
      id: 'broken.pic',
      src: () => {
        throw new Error('boom');
      },
      menu: () => {
        throw new Error('boom');
      },
      choose: () => {
        throw new Error('no server');
      },
    });
  },
};
const painter: ModDefinition = {
  id: 'painter',
  name: 'Painter',
  version: '1.0.0',
  setup(api) {
    api.backdrop({
      id: 'painter.pic',
      src: (_g, place) => ({ url: `data:image/svg+xml,${place}`, note: 'painted' }),
      menu: () => [
        { id: 'again', label: 'Draw another' },
        { id: 'own', label: 'Use my own picture', file: true },
      ],
      choose: (_g, place, item, file) => void picked.push(`${place}:${item}:${file ?? ''}`),
    });
  },
};
const start = (mods: ModDefinition[]) =>
  Game.create(loadMods([world, ...mods], ['w', ...mods.map((m) => m.id)]).content, 'w.start', {
    seed: 1,
    player: { name: 'me', pronouns: 'they', age: 30 },
  });

describe('backdrops', () => {
  it('without a backdrop mod there is no picture and no menu', () => {
    const g = start([]);
    expect(g.backdropOf('room')).toBeUndefined();
    expect(g.backdropMenu('room')).toEqual([]);
  });

  it('a broken source is skipped; the next one gives the picture, the menu and the choices', async () => {
    const g = start([broken, painter]);
    const before = JSON.stringify(g.world);
    expect(g.backdropOf('room')).toEqual({ url: 'data:image/svg+xml,room', note: 'painted', by: 'painter.pic' });
    expect(g.backdropMenu('room').map((m) => `${m.by}/${m.id}`)).toEqual(['painter.pic/again', 'painter.pic/own']);
    expect(await g.chooseBackdrop('room', 'painter.pic', 'own', 'data:x')).toBeNull();
    expect(picked).toEqual(['room:own:data:x']);
    expect(await g.chooseBackdrop('room', 'broken.pic', 'again')).toBe('no server');
    expect(await g.chooseBackdrop('room', 'nobody', 'again')).toBe('Nothing to do.');
    // Pictures are not the world's business.
    expect(JSON.stringify(g.world)).toBe(before);
  });
});
