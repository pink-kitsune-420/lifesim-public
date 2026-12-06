import { describe, expect, it } from 'vitest';
import { Game, loadMods, type ModDefinition } from '../src';

// Gates: one mod can disable whole kinds of options from every mod (a cut-off phone, say), with a reason.
const base: ModDefinition = {
  id: 'base',
  name: 'Base',
  version: '1.0.0',
  setup(api) {
    api.stat({ id: 'coins', label: 'Coins', kind: 'resource', initial: 0 });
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
      },
    });
  },
};
const cutOff: ModDefinition = {
  id: 'bills',
  name: 'Bills',
  version: '1.0.0',
  requires: { base: '^1.0.0' },
  setup(api) {
    api.gate({
      id: 'bills.phone',
      check: (ctx, option) => (option.category === 'Phone' && ctx.game.world.flags.cut ? 'Your phone is cut off.' : true),
    });
  },
};
const start = (mods: string[]) =>
  Game.create(loadMods([base, cutOff], mods).content, 'base.start', { seed: 1, player: { name: 'P', pronouns: 'they', age: 30 } });
const opt = (g: Game, id: string) => g.options().find((o) => o.actionId === id)!;

describe('gates', () => {
  it('disable matching options with their reason, and perform refuses them', () => {
    const g = start(['base', 'bills']);
    expect(opt(g, 'base.call').enabled).toBe(true);
    g.setFlag(undefined, 'cut', true);
    expect(opt(g, 'base.call')).toMatchObject({ enabled: false, reason: 'Your phone is cut off.' });
    expect(opt(g, 'base.wait').enabled).toBe(true);
    // An option that is already disabled keeps its own reason.
    expect(opt(g, 'base.text').reason).toBe('Nobody to text.');
    expect(g.perform(opt(g, 'base.call').key).ok).toBe(false);
    expect(g.stat('p', 'coins')).toBe(0);
  });

  it('without the mod nothing is gated', () => {
    const g = start(['base']);
    g.setFlag(undefined, 'cut', true);
    expect(opt(g, 'base.call').enabled).toBe(true);
  });

  it("options for one action: the same options, gates and reasons as the full list's", () => {
    const g = start(['base', 'bills']);
    for (const id of ['base.call', 'base.text', 'base.wait'])
      expect(g.options('p', { action: id })).toEqual(g.options('p').filter((o) => o.actionId === id));
    expect(g.options('p', { action: 'no.such-action' })).toEqual([]);
  });
});
