export type Seat = 'red' | 'black';
export type Move = { from: number; to: number; promotion?: string };
export type Position = {
  board: string;
  fen?: string;
  occurrences?: Record<string, number>;
  reason?: string;
  turn: Seat;
  continuation: number | null;
  quiet: number;
  result: Seat | 'draw' | null;
};

export const squareName = (at: number) => String.fromCharCode(97 + (at % 8)) + (8 - Math.floor(at / 8));
export function initialPosition(): Position {
  const squares = Array.from({ length: 64 }, (_, i) => {
    const row = Math.floor(i / 8);
    if ((row + (i % 8)) % 2 === 0) return '.';
    return row < 3 ? 'b' : row > 4 ? 'r' : '.';
  });
  return { board: squares.join(''), turn: 'red', continuation: null, quiet: 0, result: null };
}
const color = (p: string): Seat | null => (p === '.' ? null : p.toLowerCase() === 'r' ? 'red' : 'black');

function movesFrom(s: Position, from: number, captures: boolean): Move[] {
  const p = s.board[from]!;
  if (color(p) !== s.turn) return [];
  const row = Math.floor(from / 8),
    col = from % 8;
  const directions = p === p.toUpperCase() ? [-1, 1] : s.turn === 'red' ? [-1] : [1];
  const moves: Move[] = [];
  for (const dy of directions)
    for (const dx of [-1, 1]) {
      const n = captures ? 2 : 1;
      const x = col + n * dx,
        y = row + n * dy;
      if (x < 0 || x >= 8 || y < 0 || y >= 8 || s.board[y * 8 + x] !== '.') continue;
      const neighbor = color(s.board[(row + dy) * 8 + col + dx]!);
      if (!captures || (neighbor && neighbor !== s.turn)) moves.push({ from, to: y * 8 + x });
    }
  return moves;
}
export function legalMoves(s: Position): Move[] {
  if (s.result) return [];
  if (s.continuation !== null) return movesFrom(s, s.continuation, true);
  const pieces = Array.from({ length: 64 }, (_, i) => i).filter((i) => color(s.board[i]!) === s.turn);
  const jumps = pieces.flatMap((i) => movesFrom(s, i, true));
  return jumps.length ? jumps : pieces.flatMap((i) => movesFrom(s, i, false));
}

export function play(s: Position, move: Move): Position {
  const { from, to } = move;
  if (!legalMoves(s).some((m) => m.from === from && m.to === to)) throw new Error('Illegal checkers move');
  const board = [...s.board],
    p = board[from]!;
  const jumped = Math.abs(Math.floor(from / 8) - Math.floor(to / 8)) === 2;
  const crowned = (p === 'r' && to < 8) || (p === 'b' && to >= 56);
  board[from] = '.';
  board[to] = crowned ? p.toUpperCase() : p;
  if (jumped) board[(from + to) / 2] = '.';
  const next: Position = { ...s, board: board.join(''), continuation: null, quiet: jumped || p === p.toLowerCase() ? 0 : s.quiet + 1 };
  if (jumped && !crowned && movesFrom(next, to, true).length) {
    next.continuation = to;
    return next;
  }
  next.turn = s.turn === 'red' ? 'black' : 'red';
  if (!legalMoves(next).length) next.result = s.turn;
  else if (next.quiet >= 80) next.result = 'draw';
  return next;
}

/** The resident prefers a win, a safe landing, then a king or progress toward the far row. */
export function residentMove(s: Position): Move {
  const moves = legalMoves(s);
  function score(move: Move) {
    const next = play(s, move);
    if (next.result === s.turn) return 100;
    if (next.continuation !== null) return 20;
    const exposed = legalMoves(next).some((m) => (m.from + m.to) / 2 === move.to && Math.abs(m.from - m.to) > 9);
    const row = Math.floor(move.to / 8);
    const advance = s.turn === 'red' ? 7 - row : row;
    return (exposed ? -10 : 0) + (next.board[move.to] === (s.turn === 'red' ? 'R' : 'B') ? 5 : 0) + advance / 8;
  }
  return moves.map((move) => ({ move, score: score(move) })).sort((a, b) => b.score - a.score)[0]!.move;
}
