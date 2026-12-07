import { expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, packToMod } from '@lifesim/bundled';
import { readExtension, runInput } from '../src/extension-vm';
import { extensionMod } from '../src/extensions';
import source from '../../../examples/extensions/harbour-repair.json';

it('runs two alternating operators, restores registers and pays a bounded result once', () => {
  const d = readExtension(source),
    mod = extensionMod(d),
    content = loadMods([...BUNDLED_MODS, mod], [...DEFAULT_MODS, mod.id]).content;
  let g = Game.create(content, 'city.cafe-visit', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
  const intelligence = g.stat('player', 'attribute.intelligence');
  const fun = g.stat('player', 'need.fun');
  expect(g.perform(d.id + '.start||').ok).toBe(true);
  for (const i of [0, 0, 0, 0, 1]) {
    const key = g.options('player', { action: 'activities.extension-input' }).find((o) => o.variant?.startsWith('input-' + i + '-'))!.key;
    expect(g.perform(key).ok).toBe(true);
    expect(g.perform(key).ok).toBe(false);
    g = Game.load(content, g.save()).game;
  }
  expect(g.stat('player', 'attribute.intelligence')).toBeCloseTo(intelligence + 0.04);
  expect(g.stat('player', 'need.fun')).toBeCloseTo(fun + d.outcomes[0]!.fun);
  expect(g.world.flags['activities.extension']).toMatchObject({ registers: [2, 2, 0], outcome: 0 });
  expect(Game.replay(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, g.log).world).toEqual(g.world);
});
it('isolates failed writes, enforces memory and instruction limits and rejects extra permissions', () => {
  const d = readExtension(source),
    initial = [0, 0, 0];
  expect(() =>
    runInput(
      {
        ...d,
        program: [
          ['const', 9],
          ['store', 0],
          ['jump', 2],
        ],
      },
      initial,
      0,
    ),
  ).toThrow(/budget/);
  expect(initial).toEqual([0, 0, 0]);
  expect(() =>
    runInput(
      {
        ...d,
        program: [
          ['const', 0],
          ['jump', 0],
        ],
      },
      initial,
      0,
    ),
  ).toThrow(/Stack limit/);
  expect(() => runInput({ ...d, program: [['add']] }, initial, 0)).toThrow(/Empty stack/);
  expect(() => readExtension({ ...d, permissions: ['network', 'match-state'] })).toThrow(/permissions/);
  expect(() => readExtension({ ...d, program: [['load', 16]] })).toThrow(/operand/);
  expect(packToMod(d).ok).toBe(false);
});
