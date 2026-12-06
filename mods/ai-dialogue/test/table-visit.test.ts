import { expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS } from '@lifesim/bundled';
import { chessRules, checkersRules, matchOf, startBoard } from '@lifesim/mod-activities';
import { activeTalk } from '../src';
import { at, moveTo } from './scenes';

const content = loadMods(BUNDLED_MODS, ['city', 'activities', 'ai-dialogue']).content;
function life() {
  const g = Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
  moveTo(g, 'player', 'oldtown.cafe');
  moveTo(g, 'mara', 'oldtown.cafe');
  return g;
}
function turn(g: Game, prefix: string) {
  const action = g.options().find((o) => o.actionId === 'activities.checkers' && o.variant?.startsWith(prefix) && o.enabled)!;
  expect(g.perform(action.key).ok).toBe(true);
}
it.each([
  [chessRules, 'chess'],
  [checkersRules, 'checkers'],
] as const)('remembers a real %s move on a later café visit, once, across saves', (rules, name) => {
  let g = life();
  startBoard(g, 'mara', rules);
  const opening = rules.moves(rules.initial())[0]!;
  turn(g, 'move-' + opening.from + '-' + opening.to + '-');
  turn(g, 'reply-');
  turn(g, 'forfeit-');
  at(g, 1, 8);
  moveTo(g, 'mara', 'oldtown.cafe');
  g = Game.load(content, g.save()).game;
  expect(g.perform('talk.start|mara|').ok).toBe(true);
  const talk = activeTalk(g)!;
  expect(talk.lines[0]!.text).toContain(rules.name(opening.from) + ' to ' + rules.name(opening.to));
  expect(talk.lines[0]!.offer?.label).toBe('Play a ' + name + ' rematch');
  expect(talk.suggestions[0]?.text).toBe('What stayed with you about that game?');
  const key = talk.lines[0]!.offer!.key;
  expect(g.perform('talk.say|mara|s0').ok).toBe(true);
  expect(activeTalk(g)!.lines.at(-1)!.text).toMatch(/piece|board|square|sketch/i);
  expect(activeTalk(g)!.lines.at(-1)!.offer?.key).toBe(key);
  expect(g.perform(key).ok).toBe(true);
  expect(activeTalk(g)).toBeUndefined();
  expect(g.perform(key).ok).toBe(false);
  expect(Game.replay(content, g.log).world).toEqual(g.world);
});
it.each([
  [20, false, 'opened with a3 to c5'],
  [80, false, 'double jump on e7'],
  [20, true, 'double jump on e7'],
] as const)('recalls a grounded detail at skill %s with legacy storage %s', (skill, legacy, detail) => {
  let g = life();
  startBoard(g, 'mara', checkersRules);
  g.setStats('mara', { 'skill.checkers': skill });
  const m = matchOf(g)!;
  const cells = Array(64).fill('.');
  cells[40] = 'r';
  cells[33] = 'b';
  cells[19] = 'b';
  g.setFlag(undefined, 'activities.match', { ...m, position: { ...m.position, board: cells.join('') } });
  turn(g, 'move-40-26-');
  turn(g, 'move-26-12-');
  turn(g, 'leave-');
  if (legacy) g.setRelFlag('mara', 'player', 'activities.opening.american-checkers', null);
  at(g, 1, 8);
  moveTo(g, 'mara', 'oldtown.cafe');
  g = Game.load(content, g.save()).game;
  expect(g.perform('talk.start|mara|').ok).toBe(true);
  expect(activeTalk(g)!.lines[0]!.text).toContain(detail);
  expect(g.perform('talk.leave|mara|').ok).toBe(true);
  g = Game.load(content, g.save()).game;
  expect(g.perform('talk.start|mara|').ok).toBe(true);
  expect(activeTalk(g)!.lines[0]!.tableVisit).toBeUndefined();
});
it('keeps the usual greeting for a first visit and ignores a same-day chess game', () => {
  for (const played of [false, true]) {
    const g = life();
    if (played) {
      startBoard(g, 'mara', chessRules);
      turn(g, 'move-');
      turn(g, 'forfeit-');
    }
    expect(g.perform('talk.start|mara|').ok).toBe(true);
    expect(activeTalk(g)!.lines[0]!.offer).toBeUndefined();
    expect(activeTalk(g)!.lines[0]!.text).not.toMatch(/last game|last time|rematch/i);
  }
});
