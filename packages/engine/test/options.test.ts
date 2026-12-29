import { describe, expect, it } from 'vitest';
import { Game, loadMods, type ModDefinition, type SaveFile } from '../src';

// World options (T-701): chosen when a world is created, stored in it, read by mods with game.option().
const base: ModDefinition = {
  id: 'base',
  name: 'Base',
  version: '1.0.0',
  setup(api) {
    api.stat({ id: 'coins', label: 'Coins', kind: 'resource', initial: 0 });
    api.worldOption({
      id: 'base.pace',
      label: 'Pace',
      type: 'select',
      default: 'normal',
      options: [
        { value: 'slow', label: 'Slow' },
        { value: 'normal', label: 'Normal' },
      ],
    });
    api.worldOption({ id: 'base.storms', label: 'Storms', type: 'boolean', default: true, anytime: true });
    api.worldOption({ id: 'base.coins', label: 'Starting coins', type: 'number', default: 5, min: 0, max: 100, integer: true });
    api.action({
      id: 'base.call',
      label: 'Call home',
      category: 'Phone',
      minutes: 5,
      perform: (ctx) => ctx.game.addStats(ctx.actor.id, { coins: 1 }),
    });
    api.action({ id: 'base.text', label: 'Text a friend', category: 'Phone', available: () => 'Nobody to text.', minutes: 5, perform: () => {} });
    api.action({ id: 'base.wait', label: 'Wait', category: 'Time', minutes: 15, perform: () => {} });
    api.scenario({
      id: 'base.start',
      label: 'Start',
      description: '',
      setup({ game }) {
        game.emit('place.add', { place: { id: 'room', name: 'Room', district: 'd', kind: 'room', tags: [], public: true, description: '' } });
        game.emit('character.add', {
          character: {
            id: 'p',
            name: 'P',
            descriptor: 'p',
            pronouns: 'they',
            age: 30,
            isPlayer: true,
            lod: 'full',
            location: 'room',
            stats: {},
            inventory: {},
            conditions: {},
            traits: [],
            flags: {},
          },
        });
        game.emit('player.set', { id: 'p' });
        game.addStats('p', { coins: game.option<number>('base.coins') });
      },
    });
  },
};
const content = loadMods([base], ['base']).content;
const player = { name: 'P', pronouns: 'they' as const, age: 30 };

describe('world options', () => {
  it('are stored in the world, used by the scenario, and survive replay and save/load', () => {
    const g = Game.create(content, 'base.start', { seed: 1, player, options: { 'base.pace': 'slow', 'base.storms': false, 'base.coins': 40 } });
    expect(g.world.options).toEqual({ 'base.pace': 'slow', 'base.storms': false, 'base.coins': 40 });
    expect(g.option('base.pace')).toBe('slow');
    expect(g.option('base.storms')).toBe(false);
    expect(g.stat('p', 'coins')).toBe(40);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
    const { game } = Game.load(content, JSON.parse(JSON.stringify(g.save())) as SaveFile);
    expect(game.option('base.pace')).toBe('slow');
  });

  it('can change later only where the option says so, and the change is replayed and saved', () => {
    const g = Game.create(content, 'base.start', { seed: 1, player });
    expect(g.setOption('base.storms', false)).toBeNull();
    expect(g.option('base.storms')).toBe(false);
    expect(g.setOption('base.pace', 'slow')).toMatch(/when a world is made/);
    expect(g.setOption('base.storms', 'maybe')).toMatch(/on or off/);
    expect(g.option('base.pace')).toBe('normal');
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
    const { game } = Game.load(content, JSON.parse(JSON.stringify(g.save())) as SaveFile);
    expect(game.option('base.storms')).toBe(false);
  });

  it('missing values take the default; unknown or invalid ones are dropped', () => {
    const g = Game.create(content, 'base.start', {
      seed: 1,
      player,
      options: { 'base.pace': 'warp', 'base.coins': 1000, 'base.nope': 1 } as Record<string, string | number | boolean>,
    });
    expect(g.world.options ?? {}).toEqual({});
    expect(g.option('base.pace')).toBe('normal');
    expect(g.option('base.storms')).toBe(true);
    expect(g.stat('p', 'coins')).toBe(5);
    expect(() => g.option('base.nope')).toThrow(/Unknown world option/);
  });

  it('a world from before options existed reads the defaults', () => {
    const g = Game.create(content, 'base.start', { seed: 1, player });
    const save = JSON.parse(JSON.stringify(g.save())) as SaveFile;
    delete (save.world as { options?: unknown }).options;
    const { game } = Game.load(content, save);
    expect(game.option('base.storms')).toBe(true);
    expect(game.option<number>('base.coins')).toBe(5);
  });
});

describe('picking something', () => {
  it('works out only what was picked, and answers the same as the whole list would', () => {
    const asked: string[] = [];
    const mod: ModDefinition = {
      id: 'count',
      name: 'Count',
      version: '1.0.0',
      setup(api) {
        for (const id of ['count.a', 'count.b'])
          api.action({
            id,
            label: id,
            category: 'Test',
            variants: () => (asked.push(id), [{ key: 'one', label: 'One' }]),
            minutes: 5,
            perform: () => {},
          });
      },
    };
    const g = Game.create(loadMods([base, mod], ['base', 'count']).content, 'base.start', {
      seed: 1,
      player: { name: 'P', pronouns: 'they', age: 30 },
    });
    asked.length = 0;
    expect(g.perform('count.a||one').ok).toBe(true);
    expect(asked).toEqual(['count.a']);
    // Neither something that isn't there nor something that isn't possible gets through.
    for (const key of ['count.a||two', 'count.c||one', 'count.a', '', '|']) expect(g.perform(key)).toMatchObject({ ok: false, minutes: 0 });
    expect(g.perform('base.text||')).toMatchObject({ ok: false, reason: 'Nobody to text.' });
  });
});
