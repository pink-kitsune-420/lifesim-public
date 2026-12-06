import { Chess, DEFAULT_POSITION, type Square, type Move as ChessMove } from 'chess.js';
import { squareName, type Position, type Move } from './checkers';
import type { BoardRules } from './board-rules';

export const PROMOTIONS: Record<string, string> = { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' };
const names: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const marks: Record<string, string> = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚', P: '♙', N: '♘', B: '♗', R: '♖', Q: '♕', K: '♔' };
export type ChessSet = { id: string; title: string; marks: Record<string, string> };
const index = (s: string) => (8 - Number(s[1])) * 8 + s.charCodeAt(0) - 97;
const square = (i: number) => squareName(i) as Square;
const input = (m: ChessMove): Move => ({ from: index(m.from), to: index(m.to), ...(m.promotion ? { promotion: m.promotion } : {}) });
const repetitionKey = (g: Chess) => g.fen().split(' ').slice(0, 4).join(' ');

function position(g: Chess, previous: Record<string, number>): Position {
  const key = repetitionKey(g);
  const occurrences = { ...previous, [key]: (previous[key] ?? 0) + 1 };
  const fen = g.fen({ forceEnpassantSquare: true }),
    quiet = Number(fen.split(' ')[4]);
  const turn = g.turn() === 'w' ? 'red' : 'black';
  let reason: string | undefined;
  if (g.isCheckmate()) reason = 'Checkmate';
  else if (g.isStalemate()) reason = 'Stalemate';
  else if (g.isInsufficientMaterial()) reason = 'Insufficient mating material';
  else if (occurrences[key] >= 5) reason = 'Fivefold repetition';
  else if (quiet >= 150) reason = 'Seventy-five moves without a pawn move or capture';
  const result = reason === 'Checkmate' ? (turn === 'red' ? 'black' : 'red') : reason ? 'draw' : null;
  return {
    board: g
      .board()
      .flat()
      .map((p) => (!p ? '.' : p.color === 'w' ? p.type.toUpperCase() : p.type))
      .join(''),
    fen,
    occurrences,
    quiet,
    turn,
    result,
    continuation: null,
    ...(reason ? { reason } : {}),
  };
}
export const chessPosition = (fen = DEFAULT_POSITION) => position(new Chess(fen), {});
const gameOf = (s: Position) => new Chess(s.fen!);
export function chessClaims(s: Position): string[] {
  if (s.result) return [];
  const claims: string[] = [];
  if (s.quiet >= 100) claims.push('Fifty-move rule');
  if ((s.occurrences?.[repetitionKey(gameOf(s))] ?? 0) >= 3) claims.push('Threefold repetition');
  return claims;
}
const worth: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
function chessOpponent(s: Position, skill: number, bold: boolean): Move {
  const g = gameOf(s);
  const options = g.moves({ verbose: true });
  function score(m: ChessMove) {
    if (m.san.endsWith('#')) return 1000;
    let gain = (m.captured ? worth[m.captured]! : 0) + (m.promotion ? worth[m.promotion]! - 1 : 0);
    if (skill >= 35) {
      const after = new Chess(m.after);
      // Examine legal replies, including discovered attacks and en passant.
      let risk = 0;
      for (const reply of after.moves()) {
        if (reply.endsWith('#')) {
          risk = 100;
          break;
        }
        const capture = /x([a-h][1-8])/.exec(reply);
        const promotion = /=([QRBN])/.exec(reply);
        const prize = capture ? worth[after.get(capture[1] as Square)?.type ?? 'p']! : 0;
        const upgrade = promotion ? worth[promotion[1]!.toLowerCase()]! - 1 : 0;
        let loss = prize + upgrade;
        if (skill >= 65 && capture && after.isAttacked(capture[1] as Square, m.color)) {
          const attacker = promotion?.[1] ?? /^[KQRBN]/.exec(reply)?.[0] ?? 'P';
          // A defended landing gives us a possible recapture; pins can still prevent it.
          loss = Math.max(0, loss - (worth[attacker.toLowerCase()] ?? 0) * 0.6);
        }
        risk = Math.max(risk, loss);
      }
      gain -= risk;
    }
    const dest = index(m.to);
    const center = 7 - Math.abs((dest % 8) - 3.5) - Math.abs(Math.floor(dest / 8) - 3.5);
    const preference = bold ? center + (m.san.endsWith('+') ? 3 : 0) : -center + (m.isKingsideCastle() || m.isQueensideCastle() ? 5 : 0);
    return gain + preference / 40;
  }
  return input(options.map((move) => ({ move, score: score(move) })).sort((a, b) => b.score - a.score)[0]!.move);
}
function chessLesson(s: Position, m: Move): string {
  const g = gameOf(s),
    move = g.move({ from: square(m.from), to: square(m.to), promotion: m.promotion });
  if (move.san.endsWith('#')) return 'On ' + move.to + ' your ' + names[move.promotion ?? move.piece] + ' delivers checkmate.';
  if (move.promotion) return 'On ' + move.to + ' your pawn becomes a ' + names[move.promotion] + '.';
  if (move.isKingsideCastle() || move.isQueensideCastle())
    return 'Castling moves the king to ' + move.to + ' and brings the rook toward the center in the same turn.';
  if (move.isEnPassant()) return 'Take the pawn en passant by moving to ' + move.to + '. That capture is available only on this turn.';
  if (move.captured) return 'Your ' + names[move.piece] + ' can take the ' + names[move.captured] + ' on ' + move.to + '.';
  if (move.san.endsWith('+')) return 'Moving to ' + move.to + ' gives check. The next move must get the king out of check.';
  if (['e4', 'd4', 'e5', 'd5'].includes(move.to)) return 'Playing to ' + move.to + ' puts your ' + names[move.piece] + ' in the center.';
  return (
    'From ' + move.from + ' your ' + names[move.piece] + ' can reach ' + move.to + (move.piece === 'n' ? ' by jumping over intervening pieces.' : '.')
  );
}
export const chessRules: BoardRules = {
  id: 'standard-chess',
  title: 'Chess',
  version: 1,
  columns: 8,
  help: 'Checkmate the opposing king. Claim a draw at three repetitions or fifty moves per side without a capture or pawn move. Five repetitions or seventy-five such moves end the game automatically. Mate takes precedence.',
  name: squareName,
  initial: chessPosition,
  moves: (s) => (s.result ? [] : gameOf(s).moves({ verbose: true }).map(input)),
  play: (s, m) => {
    if (s.result) throw Error('The game has ended.');
    const g = gameOf(s);
    g.move({ from: square(m.from), to: square(m.to), promotion: m.promotion });
    return position(g, s.occurrences ?? {});
  },
  reply: (s) => {
    const options = gameOf(s).moves({ verbose: true });
    const score = (m: ChessMove) =>
      m.san.endsWith('#')
        ? 100
        : (m.captured ? worth[m.captured] * 4 - worth[m.piece] / 4 : 0) +
          (m.promotion ? worth[m.promotion] : 0) +
          (m.san.includes('+') ? 1 : 0) +
          (['d4', 'e4', 'd5', 'e5'].includes(m.to) ? 0.5 : 0);
    return input(options.sort((a, b) => score(b) - score(a))[0]!);
  },
  opponent: chessOpponent,
  lesson: chessLesson,
  piece: (s) => ({
    label: s === '.' ? 'Empty' : (s === s.toUpperCase() ? 'White ' : 'Black ') + names[s.toLowerCase()],
    side: s === s.toUpperCase() ? 1 : 2,
    mark: marks[s] ?? '',
  }),
  prompt: (s) => (s.turn === 'red' ? 'White' : 'Black') + ' to move.' + (gameOf(s).inCheck() ? ' Check.' : ''),
  endings: { red: 'White wins.', black: 'Black wins.', draw: 'Draw.', forfeit: 'The game ended by resignation.' },
};
