import { expect, it } from 'vitest';
import { initialPosition, legalMoves, play, type Position } from '../src/checkers';

export function fixture(pieces: Record<number, string>, turn: 'red' | 'black' = 'red'): Position {
  const squares = Array(64).fill('.');
  for (const [at, piece] of Object.entries(pieces)) squares[Number(at)] = piece;
  return { ...initialPosition(), board: squares.join(''), turn };
}

it('sets twelve pieces per side with seven opening moves', () => {
  const s = initialPosition();
  expect([...s.board].filter((p) => p === 'r')).toHaveLength(12);
  expect(legalMoves(s)).toHaveLength(7);
});
it('forces captures and keeps the same piece through reload during a double jump', () => {
  const s = fixture({ 40: 'r', 42: 'r', 33: 'b', 19: 'b' });
  expect(legalMoves(s)).toEqual([
    { from: 40, to: 26 },
    { from: 42, to: 24 },
  ]);
  const middle = play(s, { from: 40, to: 26 });
  expect(middle.continuation).toBe(26);
  expect(legalMoves(JSON.parse(JSON.stringify(middle)))).toEqual([{ from: 26, to: 12 }]);
  expect(play(middle, { from: 26, to: 12 }).result).toBe('red');
  expect(() => play(middle, { from: 42, to: 35 })).toThrow();
});
it('crowns on landing and ends the jump turn even with a backwards capture available', () => {
  const crowned = play(fixture({ 17: 'r', 10: 'b', 12: 'b' }), { from: 17, to: 3 });
  expect(crowned).toMatchObject({ turn: 'black', continuation: null });
  expect(crowned.board[3]).toBe('R');
});
it('recognizes a blocked side, and draws after eighty quiet king plies', () => {
  expect(play(fixture({ 17: 'r', 56: 'b' }), { from: 17, to: 8 }).result).toBe('red');
  expect(play({ ...fixture({ 42: 'R', 1: 'B' }), quiet: 79 }, { from: 42, to: 33 }).result).toBe('draw');
});
