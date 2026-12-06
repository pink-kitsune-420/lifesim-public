import { describe, expect, it } from 'vitest';
import { Game, loadMods, type Character, type ModDefinition } from '../src';

// T-1203: an interruptible activity of the player's ends at the tick where something happens.
const person = (id: string, extra: Partial<Character> = {}): Character => ({
  id,
  name: id,
  descriptor: id,
  pronouns: 'they',
  age: 30,
  lod: 'abstract',
  location: 'room',
  stats: {},
  inventory: {},
  conditions: {},
  traits: [],
  flags: {},
  ...extra,
});

const mod: ModDefinition = {
  id: 'idle',
  name: 'Idle',
  version: '1.0.0',
  setup(api) {
    for (const [id, interruptible] of [
      ['idle.wait', true],
      ['idle.nap', false],
    ] as const)
      api.action({
        id,
        label: id,
        category: 'Time',
        minutes: 180,
        interruptible,
        perform: (ctx) => ctx.game.emit('flag.set', { key: 'done', value: ctx.world.time }),
      });
    // A knock at the door at 01:00 (game time 60): wants the player's attention.
    api.system({
      id: 'idle.knock',
      every: 15,
      run(game) {
        if (game.world.time === 60) {
          game.emit('flag.set', { key: 'knocked', value: true });
          game.interrupt('A knock at the door.');
        }
      },
    });
    api.scenario({
      id: 'idle.start',
      label: 'S',
      description: '',
      setup({ game }) {
        game.emit('place.add', { place: { id: 'room', name: 'Room', district: 'd', kind: 'room', tags: [], public: true, description: '' } });
        game.emit('character.add', { character: person('me', { isPlayer: true, lod: 'full' }) });
        game.emit('player.set', { id: 'me' });
      },
    });
  },
};
const content = loadMods([mod], ['idle']).content;
const start = () => Game.create(content, 'idle.start', { seed: 1, player: { name: 'me', pronouns: 'they', age: 30 } });

describe('interrupting a wait', () => {
  it('stops at the tick where something happened, says why, and still finishes the action', () => {
    const g = start();
    const r = g.perform(g.options().find((o) => o.actionId === 'idle.wait')!.key);
    expect(r).toMatchObject({ ok: true, minutes: 60, interrupted: 'A knock at the door.' });
    expect(g.world.time).toBe(60);
    expect(g.world.flags.done).toBe(60);
    expect(g.player.activity).toBeFalsy();
    expect(g.log.filter((e) => e.type === 'activity.set').at(-1)!.data).toMatchObject({ activity: null, stopped: 'A knock at the door.' });
    expect(Game.replay(content, g.log).world).toEqual(g.world);
    // Nothing else is pending: the next wait runs its full length.
    expect(g.perform(g.options().find((o) => o.actionId === 'idle.wait')!.key)).toMatchObject({ minutes: 180 });
    expect(g.world.time).toBe(240);
  });

  it('an activity that is not interruptible runs on; interrupt outside one does nothing', () => {
    const g = start();
    const r = g.perform(g.options().find((o) => o.actionId === 'idle.nap')!.key);
    expect(r.interrupted).toBeUndefined();
    expect(g.world.time).toBe(180);
    expect(g.world.flags.knocked).toBe(true);
    g.interrupt('nobody listening');
    expect(g.perform(g.options().find((o) => o.actionId === 'idle.wait')!.key).minutes).toBe(180);
  });
});
