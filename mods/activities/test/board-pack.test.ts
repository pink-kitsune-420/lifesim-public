import { expect, it } from 'vitest';
import { Game, loadMods, SLOTS } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, packToMod } from '@lifesim/bundled';
import example from '../../../examples/packs/library-lines.json';
import { boardFromPack, matchOf, startBoard } from '../src';

it('lets an author change the required line without changing runtime code', () => {
  for (const run of [2, 3]) {
    const raw = structuredClone(example);
    raw.boards[0]!.run = run;
    const checked = packToMod(raw);
    if (!checked.ok) throw Error(checked.errors.join(', '));
    const rules = boardFromPack(checked.pack.boards[0]!);
    let s = rules.initial();
    for (const i of [0, 3, 1]) s = rules.play(s, { from: i, to: i });
    expect(s.result).toBe(run === 2 ? 'red' : null);
    expect(() => rules.play(s, { from: 0, to: 0 })).toThrow();
  }
});
it('rejects an unsupported API and an impossible win condition before installation', () => {
  const raw = structuredClone(example);
  raw.boards[0]!.apiVersion = 99;
  raw.boards[0]!.run = 9;
  const r = packToMod(raw);
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.errors.join(' ')).toMatch(/apiVersion.*run/);
});
it('returns a saved life to its world when its board rules are absent', () => {
  const pack = packToMod(example);
  if (!pack.ok) throw Error(pack.errors.join(', '));
  const content = loadMods([...BUNDLED_MODS, pack.mod], [...DEFAULT_MODS, pack.mod.id]).content;
  const g = Game.create(content, 'city.cafe-visit', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
  startBoard(g, 'mara', boardFromPack(pack.pack.boards[0]!));
  const absent = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  const resumed = Game.load(absent, g.save()).game;
  expect(resumed.panels(SLOTS.dialog, { viewer: 'player' })[0]?.title).toBe('Game unavailable');
  const options = resumed.options('player', { action: 'activities.checkers' });
  expect(options).toHaveLength(1);
  expect(resumed.perform(options[0]!.key).ok).toBe(true);
  expect(matchOf(resumed)).toBeUndefined();
  expect(Game.replay(absent, resumed.log).world).toEqual(resumed.world);
});
