import { expect, it } from 'vitest';
import { Game, loadMods, skillLevel } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { chessPosition } from '../src/chess';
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
  const intelligence = g.stat('player', 'attribute.intelligence');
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
  expect(g.stat('player', 'attribute.intelligence')).toBeCloseTo(intelligence + 0.06);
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

it.each([chessRules, checkersRules])('switches the black seat mid-turn and resumes the same $title match', (rules) => {
  let g = life();
  startBoard(g, 'mara', rules);
  choose(g, 'move-');
  const before = matchOf(g)!;
  const time = g.world.time;
  choose(g, 'seat-local-');
  expect(matchOf(g)).toMatchObject({ id: before.id, local: true, resident: 'mara', position: before.position, moves: before.moves });
  expect(g.options('player', { action: 'activities.checkers' }).some((o) => o.variant?.startsWith('reply-'))).toBe(false);
  g = Game.load(content, g.save()).game;
  choose(g, 'seat-computer-');
  choose(g, 'reply-');
  expect(matchOf(g)?.moves).toHaveLength(2);
  expect(g.world.time).toBe(time);
  expect(Game.replay(content, g.log).world).toEqual(g.world);
});

it('hands an unfinished black jump to the computer from an older same-device save', () => {
  let g = life();
  startBoard(g, g.player.id, checkersRules, false, true);
  const m = matchOf(g)!;
  const cells = Array(64).fill('.');
  cells[8] = 'b';
  cells[17] = 'r';
  cells[35] = 'r';
  g.setFlag(undefined, 'activities.match', { ...m, position: { ...m.position, turn: 'black', board: cells.join('') } });
  choose(g, 'move-8-26-');
  g = Game.load(content, g.save()).game;
  expect(matchOf(g)?.position.continuation).toBe(26);
  choose(g, 'seat-computer-');
  expect(matchOf(g)?.resident).toBeNull();
  choose(g, 'reply-');
  expect(matchOf(g)?.moves).toEqual([
    { from: 8, to: 26 },
    { from: 26, to: 44 },
  ]);
  expect(matchOf(g)?.outcome).toBe('black');
});

it.each([
  [checkersRules, 1],
  [chessRules, 2],
] as const)('plays assisted $0.title rounds on the normal clock with half practice and resident learning', (rules, minutes) => {
  let g = life();
  const skill = rules === chessRules ? 'skill.chess' : 'skill.checkers';
  startBoard(g, 'mara', rules);
  const initialNPC = g.stat('mara', skill),
    initialTime = g.world.time;
  for (let i = 0; i < 6; i++) {
    const old = choose(g, 'auto-');
    expect(g.perform(old).ok).toBe(false);
    while (matchOf(g)!.position.turn === 'red' && matchOf(g)!.position.continuation !== null) choose(g, 'auto-');
    choose(g, 'reply-');
    if (i === 1) g = Game.load(content, g.save()).game;
  }
  expect(g.world.time - initialTime).toBe(6 * minutes);
  expect(g.stat('player', skill)).toBe(1);
  expect(g.stat('player', 'attribute.intelligence')).toBeCloseTo(50.06);
  expect(g.stat('player', 'skill.positioning') + g.stat('player', 'skill.tactics')).toBeCloseTo(0.6);
  expect(g.stat('player', 'skill.strategy')).toBeCloseTo(0.8);
  expect(g.stat('mara', skill)).toBeCloseTo(initialNPC + 0.9);
  expect(Game.replay(content, g.log).world).toEqual(g.world);
  setMatchSeats(g, 'room');
  expect(g.options('player', { action: 'activities.checkers' }).some((o) => o.variant?.startsWith('auto-'))).toBe(false);
});

it('uses the character’s own chess level to handle a defended pawn', () => {
  const move = (points: number) => {
    const g = life();
    startBoard(g, null, chessRules);
    const m = matchOf(g)!;
    g.setFlag(undefined, 'activities.match', { ...m, position: chessPosition('7k/8/p7/1p6/8/8/8/1Q2K3 w - - 0 1') });
    g.setStats('player', { 'skill.chess': points });
    choose(g, 'auto-');
    return matchOf(g)!.moves[0];
  };
  expect(move(0)).toEqual({ from: 57, to: 25 });
  expect(move(80)).not.toEqual({ from: 57, to: 25 });
});

it('ranks equal point totals by skill depth and credits only earned practice to the broader skill', () => {
  const g = life();
  expect(skillLevel(content.stats.get('skill.chess'), 1).level).toBe(0);
  expect(skillLevel(content.stats.get('skill.checkers'), 1).level).toBe(1);
  expect(skillLevel(content.stats.get('skill.cards'), 100)).toMatchObject({ rank: 'Master', next: undefined });
  g.setStats('mara', { 'skill.solitaire': 99 });
  g.addStats('mara', { 'skill.solitaire': 4, 'skill.poker': 2 });
  expect(g.stat('mara', 'skill.cards')).toBe(1.5);
  expect(g.stat('player', 'skill.cards')).toBe(0);
  expect(Game.replay(content, g.log).world).toEqual(g.world);
});

it('keeps half credit on a forced jump even if the player takes over and finishes it after loading', () => {
  let g = life();
  startBoard(g, null, checkersRules);
  const m = matchOf(g)!;
  const cells = Array(64).fill('.');
  cells[40] = 'r';
  cells[33] = 'b';
  cells[19] = 'b';
  g.setFlag(undefined, 'activities.match', { ...m, position: { ...m.position, board: cells.join('') } });
  const t = g.world.time;
  choose(g, 'auto-');
  expect(g.stat('player', 'skill.tactics')).toBe(0);
  g = Game.load(content, g.save()).game;
  choose(g, 'move-26-12-');
  expect(g.world.time - t).toBe(1);
  expect(g.stat('player', 'skill.checkers')).toBe(0.5);
  expect(g.stat('player', 'skill.tactics')).toBe(0.1);
  expect(g.stat('player', 'skill.strategy')).toBe(0.3);
});
