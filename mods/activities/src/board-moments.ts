import type { Position, Move } from './checkers';
import { squareName } from './checkers';
export type BoardMoment = { rank: number; detail: string; cue?: string };

// Describe the transition that was actually played. A turn may include multiple jumps.
export function boardMoment(chess: boolean, before: Position, move: Move, after: Position, previous: Move[]): BoardMoment | undefined {
  const subject = before.turn === 'red' ? 'you' : 'I',
    owner = before.turn === 'red' ? 'your-' : 'my-',
    to = squareName(move.to),
    piece = before.board[move.from]!;
  if (!chess) {
    if (before.continuation !== null && after.continuation === null) {
      let count = 1,
        from = move.from;
      for (let i = previous.length - 1; i >= 0; i--) {
        const earlier = previous[i]!;
        if (earlier.to !== from || Math.abs((earlier.from % 8) - (earlier.to % 8)) !== 2) break;
        count++;
        from = earlier.from;
      }
      return {
        rank: 4,
        cue: owner + 'combination',
        detail:
          subject + ' finished ' + (count === 2 ? 'a double jump' : count > 2 ? 'a chain of ' + count + ' jumps' : 'a jump sequence') + ' on ' + to,
      };
    }
    if (piece !== after.board[move.to]) return { rank: 3, cue: owner + 'crown', detail: subject + ' crowned a checker on ' + to };
    if (Math.abs((move.from % 8) - (move.to % 8)) === 2)
      return { rank: 1, detail: subject + ' jumped the checker on ' + squareName((move.from + move.to) / 2) };
  } else {
    if (after.reason === 'Checkmate') return { rank: 5, cue: owner + 'mate', detail: subject + ' delivered checkmate on ' + to };
    if (move.promotion) return { rank: 4, cue: owner + 'promotion', detail: subject + ' promoted a pawn on ' + to };
    if (piece.toLowerCase() === 'k' && Math.abs(move.from - move.to) === 2)
      return { rank: 2, cue: owner + 'castle', detail: subject + ' castled on the ' + (move.to > move.from ? 'king' : 'queen') + 'side' };
    if (before.board[move.to]?.toLowerCase() === 'q') return { rank: 3, cue: owner + 'queen', detail: subject + ' took the queen on ' + to };
    if (piece.toLowerCase() === 'p' && move.from % 8 !== move.to % 8 && before.board[move.to] === '.')
      return { rank: 3, cue: owner + 'en-passant', detail: subject + ' captured en passant on ' + to };
  }
}
