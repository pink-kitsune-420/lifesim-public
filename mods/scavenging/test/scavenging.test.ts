import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { Game, loadMods, type ModDefinition } from '@lifesim/engine';
import { describe, expect, it } from 'vitest';
import { findsLeft, leftAt, PICKINGS, search, type FindDef } from '../src';

const extra: ModDefinition = {
  id: 'extra',
  name: 'Extra',
  version: '0.1.0',
  requires: { scavenging: '^0.1.0' },
  setup(api) {
    api.item({ id: 'locket', label: 'Locket', tags: ['keepsake'] });
    api
      .registry<FindDef>('finds')
      .add({ id: 'locket', place: 'shed', item: 'locket', after: 1, says: 'Behind the skirting board, something shines.' });
  },
};
const { content } = loadMods([...BUNDLED_MODS, extra], [...DEFAULT_MODS, 'extra']);
const start = (seed = 3) => {
  const g = Game.create(content, 'city.new-in-town', { seed, player: { name: 'Wren', pronouns: 'they', age: 27 } } as never);
  g.emit('place.add', {
    place: {
      id: 'shed',
      name: 'Shed',
      district: g.world.places[g.player.location]!.district,
      kind: 'warehouse',
      viewpoint: 'interior',
      tags: ['scavenge:food'],
      public: true,
      description: '',
    },
  } as never);
  return g;
};
const can = (g: Game) => g.options().filter((o) => o.key.startsWith('scavenging.'));

describe('scavenging', () => {
  it('only goes on in places people left', () => {
    const g = start();
    expect(can(g)).toEqual([]);
    g.emit('move', { who: g.player.id, to: 'shed' });
    expect(can(g)).toHaveLength(2);
    expect(g.perform(can(g)[0]!.key).ok).toBe(true);
    expect(leftAt(g, 'shed')).toBe(PICKINGS - 1);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('finds what belongs there, less and less of it, and most of all by those who take their time', () => {
    const haul = (how: 'careful' | 'quick') => {
      let [n, first, last] = [0, 0, 0];
      for (let seed = 1; seed <= 40; seed++) {
        const g = start(seed);
        for (let i = 0; i < PICKINGS; i++) {
          const found = search(g, g.player.id, 'shed', how);
          for (const id of Object.keys(found)) if (id !== 'locket') expect(content.items.require(id).tags).toContain('scavenge:food');
          const got = Object.entries(found).reduce((k, [id, q]) => k + (id === 'locket' ? 0 : q), 0);
          n += got;
          if (i === 0) first += got;
          if (i === PICKINGS - 1) last += got;
        }
        expect(leftAt(g, 'shed')).toBe(0);
        expect(Object.keys(search(g, g.player.id, 'shed', how))).toEqual([]);
      }
      expect(first).toBeGreaterThan(last);
      return n / 40;
    };
    const [slow, fast] = [haul('careful'), haul('quick')];
    expect(slow).toBeGreaterThan(fast);
    expect(slow).toBeGreaterThan(8);
    expect(slow).toBeLessThan(14);
  });

  it('turns up one particular thing once, and a little more after some days', () => {
    const g = start();
    expect(search(g, g.player.id, 'shed', 'careful').locket).toBeUndefined();
    expect(search(g, g.player.id, 'shed', 'careful').locket).toBe(1);
    expect(findsLeft(g, 'shed')).toEqual([]);
    for (let i = 0; i < 6; i++) search(g, g.player.id, 'shed', 'quick');
    expect(leftAt(g, 'shed')).toBe(0);
    g.advance(1440 * 5);
    expect(leftAt(g, 'shed')).toBe(1);
  });
});
