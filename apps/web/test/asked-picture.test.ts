import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, toolOf, type ImageSource } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { drawnFor, isOwn, pictureServer } from '../src/lib/world/asked-picture';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const game = Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } });
const on = { tool: toolOf(game, 'paint')!, w: 2.6, h: 1.96 };
const signal = new AbortController().signal;

const ip = (...n: number[]) => n.join('.');

describe('asking a picture model for something to draw', () => {
  it('says plainly whether the words leave the house', () => {
    for (const own of ['localhost', '127.0.0.1', ip(192, 168, 1, 4), ip(10, 0, 0, 2), ip(172, 20, 0, 1), 'attic.local'])
      expect(isOwn(own), own).toBe(true);
    for (const out of ['api.openai.com', '172.40.0.1', 'localhost.example.com', '110.0.0.1', '10.evil.com']) expect(isOwn(out), out).toBe(false);
  });

  it('has nobody to ask until a picture server is set up', () => {
    expect(pictureServer(game.content, undefined)).toBeNull();
    expect(pictureServer(game.content, { source: 'painted', endpoint: 'http://127.0.0.1:7860' })).toBeNull();
    expect(pictureServer(game.content, { source: 'sdapi', endpoint: '' })).toBeNull();
    expect(pictureServer(game.content, { source: 'sdapi', endpoint: 'http://127.0.0.1:7860' })).toMatchObject({ host: '127.0.0.1', own: true });
    expect(pictureServer(game.content, { source: 'openai', endpoint: 'https://pictures.example/v1' })).toMatchObject({
      host: 'pictures.example',
      own: false,
    });
    expect(game.content.settings('drawing').ai).toBe(false);
  });

  it('sends nothing it should not, and says what went wrong', async () => {
    let asked = 0;
    const source: ImageSource = { id: 'x', draw: async () => (asked++, Promise.reject(new Error('HTTP 500'))) };
    await expect(drawnFor('porn', source, on, signal)).rejects.toThrow('Not that');
    expect(asked).toBe(0);
    await expect(drawnFor('a fox', source, on, signal)).rejects.toThrow(/did not answer as it should.*HTTP 500/);
    expect(asked).toBe(1);
    await expect(drawnFor('a fox', { id: 'y', draw: async () => 'nonsense' }, on, signal)).rejects.toThrow('not a picture');
  });
});
