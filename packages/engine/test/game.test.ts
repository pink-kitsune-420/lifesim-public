import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, type Character, type ModDefinition } from '../src';

const person = (id: string, extra: Partial<Character> = {}): Character => ({
  id,
  name: id,
  descriptor: `a stranger called ${id}`,
  pronouns: 'they',
  age: 30,
  lod: 'full',
  location: 'room',
  stats: {},
  inventory: {},
  conditions: {},
  traits: [],
  flags: {},
  ...extra,
});

const testMod: ModDefinition = {
  id: 'test',
  name: 'Test',
  version: '1.0.0',
  setup(api) {
    api.stat({ id: 'energy', label: 'Energy', kind: 'need', min: 0, max: 100, initial: 50 });
    api.stat({ id: 'coins', label: 'Coins', kind: 'resource', initial: 0 });
    api.text('hello', ['Hi {name}, {they} {is} here.']);
    api.system({ id: 'test.drain', run: (g) => g.addStats(g.world.playerId, { energy: -1 }) });
    api.system({ id: 'test.daily', every: 1440, offset: hm(9), run: (g) => g.addStats(g.world.playerId, { coins: 10 }) });
    api.on('stats.add', (ev, g) => {
      if (ev.data.deltas.coins && g.stat(g.world.playerId, 'coins') >= 20 && !g.world.flags.rich) g.setFlag(undefined, 'rich', true);
    });
    api.action({
      id: 'test.rest',
      label: 'Rest',
      category: 'Needs',
      minutes: 60,
      tick: (ctx, m) => ctx.game.addStats(ctx.actor.id, { energy: m / 3 }),
      perform: () => {},
    });
    api.action({
      id: 'test.buy',
      label: 'Buy',
      category: 'Shop',
      variants: () => [
        { key: 'cheap', label: 'Buy cheap', data: 5 },
        { key: 'dear', label: 'Buy dear', data: 500 },
      ],
      available: (ctx) => (ctx.game.stat(ctx.actor.id, 'coins') >= Number(ctx.variant!.data) ? true : 'Too expensive.'),
      minutes: 5,
      perform: (ctx) => ctx.game.addStats(ctx.actor.id, { coins: -Number(ctx.variant!.data) }),
    });
    api.action({
      id: 'test.wave',
      label: (ctx) => `Wave at ${ctx.game.displayName(ctx.actor.id, ctx.target!.id)}`,
      category: 'Social',
      target: 'character',
      minutes: 1,
      perform: (ctx) => ctx.game.narrate(ctx.game.text('hello', ctx.game.vars(ctx.target!.id))),
    });
    api.action({
      id: 'test.crash',
      label: 'Crash',
      category: 'Bugs',
      available: () => {
        throw new Error('mod bug');
      },
      minutes: 0,
      perform: () => {},
    });
    api.scenario({
      id: 'test.start',
      label: 'Start',
      description: '',
      setup({ game, player }) {
        game.emit('place.add', { place: { id: 'room', name: 'Room', district: 'd', kind: 'room', tags: [], public: true, description: '' } });
        game.emit('character.add', { character: person('player', { name: player.name, isPlayer: true }) });
        game.emit('character.add', { character: person('bo', { lod: 'abstract' }) });
        game.emit('player.set', { id: 'player' });
      },
    });
  },
};

const content = () => loadMods([testMod], ['test']).content;
const newGame = (seed = 42) => Game.create(content(), 'test.start', { seed, player: { name: 'Ada', pronouns: 'she', age: 25 } });

describe('Game', () => {
  it('lists options with disabled reasons and hides nothing silently', () => {
    const g = newGame();
    const opts = g.options();
    expect(opts.find((o) => o.key === 'test.buy||dear')).toMatchObject({ enabled: false, reason: 'Too expensive.' });
    expect(opts.find((o) => o.actionId === 'test.wave')).toMatchObject({ label: 'Wave at a stranger called bo', target: 'bo' });
    expect(opts.some((o) => o.actionId === 'test.crash')).toBe(false);
    expect(g.runtimeProblems[0]!.where).toBe('action test.crash');
  });

  it('advances time in ticks, runs systems on schedule and fires hooks', () => {
    const g = newGame();
    g.advance(hm(24));
    expect(g.world.time).toBe(hm(24));
    expect(g.stat('player', 'energy')).toBe(0); // 96 ticks of -1, clamped at the stat's min
    expect(g.stat('player', 'coins')).toBe(10);
    g.advance(hm(24));
    expect(g.world.flags.rich).toBe(true);
  });

  it('performs actions: ticks while time passes, clamps stats, marks the actor busy meanwhile', () => {
    const g = newGame();
    const r = g.perform('test.rest||');
    expect(r.ok).toBe(true);
    expect(g.world.time).toBe(60);
    expect(g.stat('player', 'energy')).toBe(50 + 20 - 4);
    expect(g.player.activity).toBeUndefined();
    expect(r.events.some((e) => e.type === 'activity.set')).toBe(true);
    expect(g.perform('test.buy||dear')).toMatchObject({ ok: false, reason: 'Too expensive.' });
  });

  it('fills text placeholders with pronouns and the name the viewer knows', () => {
    const g = newGame();
    g.perform('test.wave|bo|');
    expect(g.log.at(-1)!.data.text).toBe('Hi a stranger called bo, they are here.');
    g.setRelFlag('player', 'bo', 'knowsName', true);
    g.perform('test.wave|bo|');
    expect(g.log.at(-1)!.data.text).toBe('Hi bo, they are here.');
  });

  it('replaying the event log rebuilds the exact world', () => {
    const g = newGame();
    g.perform('test.rest||');
    g.advance(hm(30));
    g.perform('test.buy||cheap');
    const { world, unknown } = Game.replay(g.content, g.log);
    expect(unknown).toEqual([]);
    expect(world).toEqual(g.world);
  });

  it('is deterministic for a seed and survives save/load', () => {
    const a = newGame(7);
    const b = newGame(7);
    for (const g of [a, b]) {
      g.advance(hm(40));
      g.perform('test.wave|bo|');
    }
    expect(a.world).toEqual(b.world);
    expect(a.rng.state).toEqual(b.rng.state);

    const { game: c, warnings } = Game.load(content(), JSON.parse(JSON.stringify(a.save())));
    expect(warnings).toEqual([]);
    expect(c.world).toEqual(a.world);
    c.advance(60);
    a.advance(60);
    expect(c.world).toEqual(a.world);
  });

  it('loading shares no mutable state with the save: playing on never changes the save it came from', () => {
    const a = newGame();
    a.advance(120);
    const save = a.save();
    const before = JSON.stringify(save);
    const { game } = Game.load(content(), save);
    game.advance(6 * 60);
    game.compact({ keepMinutes: 60, minFold: 1 });
    game.advance(60);
    expect(JSON.stringify(save)).toBe(before);
    // And the other way round: the original game playing on doesn't change the loaded one. (Not the wall-clock
    // savedAt stamp, which differs between two saves a millisecond apart.)
    const stable = () => JSON.stringify({ ...game.save(), savedAt: '' });
    const loaded = stable();
    a.advance(60);
    expect(stable()).toBe(loaded);
  });

  it('warns when a save was made with a different mod list', () => {
    const save = newGame().save();
    save.mods.push({ id: 'gone', version: '1.0.0' });
    const { warnings } = Game.load(content(), save);
    expect(warnings[0]).toMatch(/"gone"/);
  });
});
