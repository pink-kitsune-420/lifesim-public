import { expect, it } from 'vitest';
import { chessPosition, chessRules as rules, chessClaims } from '../src/chess';
const at = (s: string) => (8 - Number(s[1])) * 8 + s.charCodeAt(0) - 97;
const m = (a: string, b: string) => ({ from: at(a), to: at(b) });
it('rejects castling through check, a pinned rook move and an en passant capture exposing its king', () => {
  expect(rules.moves(chessPosition('k4r2/8/8/8/8/8/8/4K2R w K - 0 1'))).not.toContainEqual(m('e1', 'g1'));
  expect(rules.moves(chessPosition('k3r3/8/8/8/8/8/4R3/4K3 w - - 0 1'))).not.toContainEqual(m('e2', 'd2'));
  expect(rules.moves(chessPosition('k3r3/8/8/3pP3/8/8/8/4K3 w - d6 0 2'))).not.toContainEqual(m('e5', 'd6'));
});
it('restores the en passant window, both sets of castling rights and the move history', () => {
  const initial = chessPosition('r3k2r/3p4/8/4P3/8/8/8/R3K2R b KQkq - 0 1');
  const first = rules.play(initial, m('d7', 'd5')),
    saved = JSON.parse(JSON.stringify(first));
  expect(saved.fen).toContain(' w KQkq d6 ');
  expect(rules.moves(saved)).toContainEqual(m('e5', 'd6'));
  const sequence = [m('e5', 'd6'), m('e8', 'c8'), m('e1', 'g1')];
  const after = sequence.reduce(rules.play, saved);
  expect(after.board[at('d5')]).toBe('.');
  expect(after.fen).toContain(' b - - ');
  expect([m('d7', 'd5'), ...sequence].reduce(rules.play, initial)).toEqual(after);
});
it('requires a promotion choice, detects mate, stalemate, and a draw for insufficient material', () => {
  const s = chessPosition('7k/P7/8/8/8/8/8/K7 w - - 0 1');
  expect(
    rules
      .moves(s)
      .filter((x) => x.from === at('a7'))
      .map((x) => x.promotion)
      .sort(),
  ).toEqual(['b', 'n', 'q', 'r']);
  expect(rules.play(s, { ...m('a7', 'a8'), promotion: 'n' }).reason).toBe('Insufficient mating material');
  const mate = [m('f2', 'f3'), m('e7', 'e5'), m('g2', 'g4'), m('d8', 'h4')].reduce(rules.play, chessPosition());
  expect(mate).toMatchObject({ reason: 'Checkmate', result: 'black' });
  expect(chessPosition('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).toMatchObject({ reason: 'Stalemate', result: 'draw' });
});
it('distinguishes the threefold and fifty-move claims from automatic draws', () => {
  let s = chessPosition();
  for (let cycle = 1; cycle <= 4; cycle++) {
    for (const move of [m('g1', 'f3'), m('g8', 'f6'), m('f3', 'g1'), m('f6', 'g8')]) s = rules.play(s, move);
    if (cycle === 2) {
      expect(s.result).toBeNull();
      expect(chessClaims(s)).toContain('Threefold repetition');
    }
  }
  expect(s.reason).toBe('Fivefold repetition');
  expect(chessClaims(chessPosition('k7/8/8/8/8/8/6R1/7K w - - 100 51'))).toContain('Fifty-move rule');
  expect(rules.play(chessPosition('k7/8/8/8/8/8/6R1/7K w - - 149 75'), m('g2', 'f2')).result).toBe('draw');
});
