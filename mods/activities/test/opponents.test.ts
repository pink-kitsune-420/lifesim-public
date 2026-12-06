import { expect, it } from 'vitest';
import { checkersRules, chessRules } from '../src';
import { chessPosition } from '../src/chess';
import type { Position } from '../src/checkers';

it.each([checkersRules, chessRules])('personality breaks opening ties for $title at equal skill', (rules) => {
  const opening = rules.initial();
  const bold = rules.opponent!(opening, 55, true),
    careful = rules.opponent!(opening, 55, false);
  expect(bold).not.toEqual(careful);
  expect(rules.moves(opening)).toContainEqual(bold);
  expect(rules.moves(opening)).toContainEqual(careful);
});
it('a skilled chess opponent spots the reply to a poisoned pawn', () => {
  // The queen can take b5. A black pawn on a6 guards b5.
  const trap = chessPosition('7k/8/p7/1p6/8/8/8/1Q2K3 w - - 0 1');
  expect(chessRules.opponent!(trap, 5, true)).toEqual({ from: 57, to: 25 });
  expect(chessRules.opponent!(trap, 75, true)).not.toEqual({ from: 57, to: 25 });
});
it('the checkers lesson identifies the actual next jump', () => {
  const squares = Array(64).fill('.');
  squares[40] = 'r';
  squares[33] = 'b';
  squares[19] = 'b';
  const s: Position = { ...checkersRules.initial(), board: squares.join('') };
  expect(checkersRules.lesson!(s, { from: 40, to: 26 })).toMatch(/c5.*e7/);
});
