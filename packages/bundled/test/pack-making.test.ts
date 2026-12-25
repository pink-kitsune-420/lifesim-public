import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, packToMod } from '@lifesim/bundled';

const pack = (more: Record<string, unknown>) => ({ format: 'lifesim-pack', id: 'kites', name: 'Kites', version: '0.1.0', ...more });
const KITE = { id: 'kites.kite', label: 'kite', description: 'It flies.', price: 9, tags: ['toy'] };

describe('what a pack can add to the bench', () => {
  it('makes and takes apart things from plain data', () => {
    const built = packToMod(
      pack({
        items: [KITE],
        crafting: [
          {
            id: 'kites.fold',
            label: 'A kite',
            group: 'Toys',
            needs: [{ tag: 'material:cloth', n: 2 }, { item: 'cord' }],
            makes: { item: 'kites.kite' },
            minutes: 40,
          },
        ],
        salvage: [{ id: 'kites.undo', item: 'kites.kite', gives: { 'scrap-cloth': 1 } }],
      }),
    );
    if (!built.ok) throw new Error(built.errors.join(' '));
    const all = [...BUNDLED_MODS, built.mod];
    const { content } = loadMods(all, [...modsForSetting(all, 'city', DEFAULT_MODS, DEFAULT_MODS), 'kites']);
    expect(content.problems.filter((p) => p.severity === 'error')).toEqual([]);
    const g = Game.create(content, content.scenarios.all()[0]!.id, { seed: 2, player: { name: 'Vex', pronouns: 'they', age: 26 } });
    const me = g.player.id;
    g.give(me, 'scrap-cloth', 2);
    g.give(me, 'cord', 1);
    const make = g.options(me, { action: 'crafting.make' }).find((o) => o.key.includes('kites.fold'))!;
    expect(make?.enabled).toBe(true);
    expect(g.perform(make.key).ok).toBe(true);
    expect(g.player.inventory['kites.kite']).toBe(1);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('says what is wrong and where', () => {
    const bad = packToMod(
      pack({
        items: [KITE],
        crafting: [{ id: 'kites.bad', label: 'A kite', needs: [{ n: 2 }], makes: { item: 'kites.kyte' }, minutes: 0 }],
        salvage: [{ id: 'kites.worse', gives: {} }],
        people: [{ id: 'kites.ann', name: 'Ann', descriptor: 'a woman', pronouns: 'she', age: 40, home: 'x', lost: 3 }],
      }),
    );
    expect(bad.ok).toBe(false);
    const said = bad.ok ? '' : bad.errors.join('\n');
    for (const part of ['crafting[0].needs[0]', 'kites.kyte', 'crafting[0].minutes', 'salvage[0]', '"outbreak": true']) expect(said).toContain(part);
  });
});
