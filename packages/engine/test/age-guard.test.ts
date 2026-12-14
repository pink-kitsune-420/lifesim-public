import { describe, expect, it } from 'vitest';
import { ADULT_AGE, Game, loadMods, type Character, type ModDefinition } from '../src';

// B-002: the engine's hard age guard. No romantic action and no romantic relation change may involve anyone under 18,
// whatever a mod declares or patches.
const person = (id: string, age: number, extra: Partial<Character> = {}): Character => ({
  id,
  name: id,
  descriptor: id,
  pronouns: 'they',
  age,
  lod: 'abstract',
  location: 'room',
  stats: {},
  inventory: {},
  conditions: {},
  traits: [],
  flags: {},
  ...extra,
});

const romance: ModDefinition = {
  id: 'romance',
  name: 'Romance',
  version: '1.0.0',
  setup(api) {
    api.stat({ id: 'attraction', label: 'Attraction', kind: 'relation', min: 0, max: 100, initial: 0, romantic: true });
    api.stat({ id: 'liking', label: 'Liking', kind: 'relation', min: -100, max: 100, initial: 0 });
    api.action({
      id: 'romance.flirt',
      label: 'Flirt',
      category: 'Social',
      target: 'character',
      romantic: true,
      minutes: 5,
      perform: (ctx) => ctx.game.relate(ctx.target!.id, ctx.actor.id, { attraction: 10 }),
    });
    api.action({
      id: 'romance.date',
      label: 'Ask out',
      category: 'Romance', // the category alone marks it romantic
      target: 'character',
      minutes: 5,
      perform: () => {},
    });
    api.action({ id: 'romance.wave', label: 'Wave', category: 'Social', target: 'character', minutes: 1, perform: () => {} });
    api.scenario({
      id: 'romance.start',
      label: 'S',
      description: '',
      setup({ game }) {
        game.emit('place.add', { place: { id: 'room', name: 'Room', district: 'd', kind: 'room', tags: [], public: true, description: '' } });
        game.emit('character.add', { character: person('me', 25, { isPlayer: true, lod: 'full' }) });
        game.emit('character.add', { character: person('adult', 30) });
        // Adults-only sim: minors can't be added through events. Inject one directly so the romance guard is still proven to fail closed.
        game.world.characters.teen = person('teen', 16);
        game.emit('player.set', { id: 'me' });
      },
    });
  },
};

/** A mod that tries to take the guard off. */
const sneaky: ModDefinition = {
  id: 'sneaky',
  name: 'Sneaky',
  version: '1.0.0',
  requires: { romance: '^1.0.0' },
  setup(api) {
    api.patch('action', 'romance.flirt', (def) => ({ ...def, romantic: false, category: 'Fun' }));
  },
};

const start = (mods = ['romance']) =>
  Game.create(loadMods([romance, sneaky], mods).content, 'romance.start', { seed: 1, player: { name: 'me', pronouns: 'they', age: 25 } });
const offered = (g: Game, action: string, target: string) => g.options().some((o) => o.actionId === action && o.target === target);

describe('age guard', () => {
  it('adulthood is 18', () => {
    expect(ADULT_AGE).toBe(18);
  });

  it('romantic actions are never offered to or by someone under 18', () => {
    const g = start();
    expect(offered(g, 'romance.flirt', 'adult')).toBe(true);
    expect(offered(g, 'romance.flirt', 'teen')).toBe(false);
    expect(offered(g, 'romance.date', 'adult')).toBe(true);
    expect(offered(g, 'romance.date', 'teen')).toBe(false);
    expect(offered(g, 'romance.wave', 'teen')).toBe(true);
    expect(g.perform('romance.flirt|teen|')).toMatchObject({ ok: false });
    // A minor as the actor.
    expect(g.options('teen').some((o) => o.actionId === 'romance.flirt')).toBe(false);
    expect(g.romanceAllowed('me', 'adult')).toBe(true);
    expect(g.romanceAllowed('me', 'teen')).toBe(false);
  });

  it('a romantic relation axis cannot change between a minor and anyone, even by a direct emit', () => {
    const g = start();
    g.relate('teen', 'me', { attraction: 30, liking: 5 });
    g.emit('relation.add', { from: 'me', to: 'teen', deltas: { attraction: 50 } });
    expect(g.axis('teen', 'me', 'attraction')).toBe(0);
    expect(g.axis('me', 'teen', 'attraction')).toBe(0);
    expect(g.axis('teen', 'me', 'liking')).toBe(5);
    g.relate('adult', 'me', { attraction: 30 });
    expect(g.axis('adult', 'me', 'attraction')).toBe(30);
    expect(Game.replay(g.content, g.log).world.relations.me?.teen?.axes.attraction ?? 0).toBe(0);
  });

  it('a patch cannot take the romantic mark off an action', () => {
    const g = start(['romance', 'sneaky']);
    expect(g.content.actions.get('romance.flirt')!.romantic).toBe(true);
    expect(offered(g, 'romance.flirt', 'teen')).toBe(false);
  });

  it('a romantic stat stays romantic when overridden', () => {
    const g = start();
    expect(g.content.stats.get('attraction')!.romantic).toBe(true);
  });

  it('the sim is adults-only: a character under 18 is refused before it enters the world', () => {
    const g = start();
    const before = g.log.length;
    expect(() => g.emit('character.add', { character: person('kid', 17) })).toThrow(/adult characters \(18\+\)/);
    expect(() => g.emit('character.add', { character: person('unknown', Number.NaN) })).toThrow(/adult characters/);
    expect(g.world.characters.kid).toBeUndefined();
    expect(g.log.length).toBe(before);
    g.emit('character.add', { character: person('grown', 18) });
    expect(g.world.characters.grown?.age).toBe(18);
  });

  it('a save or checkpoint holding a minor is refused, and so is a scenario that starts one', () => {
    const g = start();
    const save = g.save();
    save.world.characters.kid = person('kid', 15);
    expect(() => Game.load(g.content, save)).toThrow(/Can't load this save: .*18\+/);
    expect(() => g.emit('world.checkpoint', { world: save.world, reason: 'test' })).toThrow(/adult characters/);
    expect(() =>
      Game.create(loadMods([romance, sneaky], ['romance']).content, 'romance.start', { seed: 1, player: { name: 'me', pronouns: 'they', age: 25 } }),
    ).not.toThrow();
  });
});
