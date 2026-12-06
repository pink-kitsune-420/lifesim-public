import { expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { acceptSeatMove, checkersRules, chessRules, matchOf, setMatchSeats, startBoard } from '../src';
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
function life() {
  return Game.create(content, 'city.cafe-visit', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
}
function choose(g: Game, prefix: string) {
  const option = g.options('player', { action: 'activities.checkers' }).find((o) => o.variant?.startsWith(prefix));
  expect(option, prefix).toBeDefined();
  expect(g.perform(option!.key).ok).toBe(true);
  return option!.key;
}
it.each([
  ['checkers', 1],
  ['chess', 2],
] as const)('practises %s offline with hints, saved progress and one skill point', (game, roundMinutes) => {
  let g = life();
  const t = g.world.time;
  expect(g.perform('activities.practice-' + game + '||').ok).toBe(true);
  expect(g.world.time).toBe(t + 2);
  expect(matchOf(g)?.resident).toBeNull();
  choose(g, 'hint-');
  expect(matchOf(g)?.moves).toHaveLength(0);
  expect(g.stat('player', 'skill.' + game)).toBe(0);
  choose(g, 'move-');
  expect(matchOf(g)!.moves).toHaveLength(1);
  g = Game.load(content, g.save()).game;
  expect(g.world.time).toBe(t + 2 + roundMinutes);
  choose(g, 'reply-');
  expect(g.world.time).toBe(t + 2 + roundMinutes);
  choose(g, 'move-');
  expect(g.stat('player', 'skill.' + game)).toBe(0);
  while ((matchOf(g)?.playerTurns ?? 0) < 3 && !matchOf(g)?.outcome) choose(g, matchOf(g)!.position.turn === 'black' ? 'reply-' : 'move-');
  expect(g.stat('player', 'skill.' + game)).toBe(1);
  g = Game.load(content, g.save()).game;
  choose(g, matchOf(g)?.outcome ? 'leave-' : 'forfeit-');
  expect(matchOf(g)).toBeUndefined();
  expect(g.stat('player', 'skill.' + game)).toBe(1);
  expect(g.world.time).toBe(t + 2 + 3 * roundMinutes);
  expect(g.memoriesOf('player', 'player')).toHaveLength(0);
  expect(Game.replay(content, g.log).world).toEqual(g.world);
});
it('counts a whole jump sequence as a turn and settles a hosted win once, including a repeated guest order', () => {
  const g = life();
  startBoard(g, 'mara', checkersRules);
  const m = matchOf(g)!;
  const cells = Array(64).fill('.');
  cells[8] = 'b';
  cells[17] = 'r';
  cells[44] = 'r';
  g.setFlag(undefined, 'activities.match', { ...m, position: { ...m.position, board: cells.join('') } });
  setMatchSeats(g, 'test-room');
  const before = g.world.time;
  choose(g, 'move-44-35-');
  expect(g.world.time).toBe(before + 1);
  const request = { id: 'one', definition: checkersRules.id, version: 1, expected: 1, move: { from: 8, to: 26 } };
  expect(acceptSeatMove(g, 'test-room', request)).toBe(true);
  expect(g.stat('player', 'skill.checkers')).toBe(0);
  const last = { ...request, id: 'two', expected: 2, move: { from: 26, to: 44 } };
  expect(acceptSeatMove(g, 'test-room', last)).toBe(true);
  expect(acceptSeatMove(g, 'test-room', last)).toBe(true);
  expect(g.world.time).toBe(before + 1);
  expect(g.stat('player', 'skill.checkers')).toBe(1);
  expect(g.memoriesOf('mara', 'player')).toHaveLength(0);
});
it('awards no skill for early resignation or a story puzzle and caps skills at 100', () => {
  const g = life();
  startBoard(g, 'mara', chessRules);
  choose(g, 'forfeit-');
  expect(matchOf(g)).toBeUndefined();
  expect(g.stat('player', 'skill.chess')).toBe(0);
  for (const embedded of [true, false]) {
    startBoard(g, 'mara', checkersRules, embedded);
    const m = matchOf(g)!;
    const cells = Array(64).fill('.');
    cells[40] = 'r';
    cells[33] = 'b';
    cells[19] = 'b';
    g.setFlag(undefined, 'activities.match', { ...m, position: { ...m.position, board: cells.join('') } });
    if (!embedded) g.setStats('player', { 'skill.checkers': 100 });
    choose(g, 'move-40-26-');
    expect(matchOf(g)?.playerTurns ?? 0).toBe(0);
    choose(g, 'move-26-12-');
    expect(g.stat('player', 'skill.checkers')).toBe(embedded ? 0 : 100);
    choose(g, 'leave-');
  }
});
