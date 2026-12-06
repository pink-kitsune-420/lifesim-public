import { initialPosition, legalMoves, play, residentMove, squareName, type Move, type Position, type Seat } from './checkers';

import { checkersOpponent, checkersLesson } from './checkers-coach';

export type BoardResult = Seat | 'draw' | 'forfeit';
export interface BoardRules {
  id: string;
  version: string | number;
  title: string;
  columns: number;
  help: string;
  initial(): Position;
  moves(position: Position): Move[];
  play(position: Position, move: Move): Position;
  reply(position: Position): Move;
  opponent?(s: Position, skill: number, bold: boolean): Move;
  lesson?(s: Position, move: Move): string;
  name(at: number): string;
  piece(symbol: string): { label: string; mark: string; side: number };
  prompt(position: Position): string;
  endings: Record<BoardResult, string>;
}
const labels: Record<string, string> = { r: 'Red checker', R: 'Red king', b: 'Black checker', B: 'Black king', '.': 'Empty' };
export const checkersRules: BoardRules = {
  id: 'american-checkers',
  version: 1,
  title: 'Checkers',
  columns: 8,
  help: 'Take every opposing piece or block every move. A jump is compulsory. After 80 consecutive king moves without a capture the game is drawn.',
  initial: initialPosition,
  moves: legalMoves,
  play,
  reply: residentMove,
  opponent: checkersOpponent,
  lesson: checkersLesson,
  name: squareName,
  piece: (p) => ({ label: labels[p]!, mark: p === '.' ? '' : p.toUpperCase() === p ? '♛' : '●', side: p.toLowerCase() === 'r' ? 1 : 2 }),
  prompt: (p) =>
    p.continuation === null ? 'Your turn. Choose a red piece, then its destination.' : 'Continue jumping with ' + squareName(p.continuation) + '.',
  endings: {
    red: 'You won. “I should have watched that diagonal,” {name} says.',
    black: 'You lost. “That last piece made all the difference,” {name} says.',
    draw: 'A draw. “Shall we call that one even?” {name} asks.',
    forfeit: 'You fold up the board. “We can finish another time,” {name} says.',
  },
};

export interface BoardPack {
  apiVersion: 1;
  id: string;
  version: string;
  title: string;
  venues: string[];
  seats: [string, string];
  display: 'board';
  input: 'place' | 'move';
  rules: 'line' | 'american-checkers';
  size: number;
  run: number;
  marks: [string, string];
  outcomes: Record<BoardResult, string>;
  minutes: number;
}
export function boardFromPack(d: BoardPack): BoardRules {
  if (d.rules === 'american-checkers')
    return {
      ...checkersRules,
      id: d.id,
      version: d.version,
      title: d.title,
      endings: d.outcomes,
      piece: (s) => {
        const p = checkersRules.piece(s);
        return { ...p, mark: s === '.' ? '' : d.marks[p.side - 1] + (s === s.toUpperCase() ? '♛' : '') };
      },
    };
  const name = (at: number) => String.fromCharCode(97 + (at % d.size)) + (d.size - Math.floor(at / d.size));
  function moves(s: Position) {
    return s.result ? [] : [...s.board].flatMap((p, i) => (p === '.' ? [{ from: i, to: i }] : []));
  }
  function place(s: Position, m: Move): Position {
    if (m.from !== m.to || s.result || s.board[m.to] !== '.') throw new Error('Choose an empty square.');
    const cells = [...s.board],
      piece = s.turn === 'red' ? 'r' : 'b';
    cells[m.to] = piece;
    const row = Math.floor(m.to / d.size),
      col = m.to % d.size;
    const win = [
      [1, 0],
      [0, 1],
      [1, 1],
      [1, -1],
    ].some(([dx, dy]) => {
      let count = 1;
      for (const sign of [-1, 1]) {
        let x = col + sign * dx,
          y = row + sign * dy;
        while (x >= 0 && x < d.size && y >= 0 && y < d.size && cells[y * d.size + x] === piece) {
          count++;
          x += sign * dx;
          y += sign * dy;
        }
      }
      return count >= d.run;
    });
    return { ...s, board: cells.join(''), turn: s.turn === 'red' ? 'black' : 'red', result: win ? s.turn : cells.includes('.') ? null : 'draw' };
  }
  return {
    id: d.id,
    version: d.version,
    title: d.title,
    columns: d.size,
    help: 'Place one mark per turn. Make a line of ' + d.run + ' horizontally, vertically or diagonally.',
    name,
    initial: () => ({ board: '.'.repeat(d.size * d.size), turn: 'red', continuation: null, quiet: 0, result: null }),
    moves,
    play: place,
    reply: (s) => moves(s).find((m) => place(s, m).result === s.turn) ?? moves(s)[0]!,
    piece: (s) => ({
      label: s === '.' ? 'Empty' : d.seats[s === 'r' ? 0 : 1],
      mark: s === '.' ? '' : d.marks[s === 'r' ? 0 : 1],
      side: s === 'r' ? 1 : 2,
    }),
    prompt: (s) => d.seats[s.turn === 'red' ? 0 : 1] + ' to play. Choose an empty square.',
    endings: d.outcomes,
  };
}
