import { legalMoves, play, squareName, type Move, type Position } from './checkers';

function value(s: Position, side: Position['turn']) {
  if (s.result) return s.result === 'draw' ? 0 : s.result === side ? 1000 : -1000;
  let total = 0;
  for (const piece of s.board)
    if (piece !== '.') {
      const points = piece === piece.toUpperCase() ? 17 : 10;
      total += piece.toLowerCase() === (side === 'red' ? 'r' : 'b') ? points : -points;
    }
  return total;
}

// Count completed turns so a forced second jump stays in the same line of play.
function lookAhead(s: Position, side: Position['turn'], depth: number): number {
  if (s.result || depth <= 0) return value(s, side);
  const scores = legalMoves(s).map((m) => {
    const next = play(s, m);
    return lookAhead(next, side, depth - Number(next.turn !== s.turn));
  });
  return s.turn === side ? Math.max(...scores) : Math.min(...scores);
}
export function checkersOpponent(s: Position, skill: number, bold: boolean): Move {
  const depth = skill >= 65 ? 3 : skill >= 35 ? 2 : 1;
  function score(m: Move) {
    const next = play(s, m),
      col = m.to % 8,
      row = Math.floor(m.to / 8);
    const progress = s.turn === 'black' ? row : 7 - row;
    const center = 3.5 - Math.abs(col - 3.5);
    const preference = bold ? center + progress / 4 : -center - progress / 4;
    return lookAhead(next, s.turn, depth - Number(next.turn !== s.turn)) + preference / 10;
  }
  return legalMoves(s)
    .map((move) => ({ move, score: score(move) }))
    .sort((a, b) => b.score - a.score)[0]!.move;
}
export function checkersLesson(s: Position, m: Move): string {
  const next = play(s, m),
    to = squareName(m.to);
  if (next.continuation !== null) return 'From ' + to + ' the same checker can jump again to ' + squareName(legalMoves(next)[0]!.to) + '.';
  if (s.board[m.from] !== next.board[m.to]) return 'Landing on ' + to + ' crowns your checker. A king can move and jump backward.';
  if (next.result === s.turn) return 'After you land on ' + to + ', your opponent has no legal move left.';
  if (Math.abs((m.from % 8) - (m.to % 8)) === 2)
    return 'Jump to ' + to + ' to take the checker on ' + squareName((m.from + m.to) / 2) + '. A capture is compulsory here.';
  const exposed = legalMoves(next).some((r) => Math.abs((r.from % 8) - (r.to % 8)) === 2 && (r.from + r.to) / 2 === m.to);
  if (!exposed) return 'On ' + to + ', this piece is out of reach of an immediate jump.';
  return 'Moving from ' + squareName(m.from) + ' to ' + to + ' opens your old square. Watch for a jump on the reply.';
}
