import type { Game } from '@lifesim/engine';
import type { BoardRules } from './board-rules';
import type { Match } from './index';

export type TableExchange = {
  id: number;
  ply: number;
  said: string;
  written: string;
  fact: string;
  reply?: string;
};

export function lastExchange(m: Match) {
  return m.chat?.at(-1);
}

export function chatKey(m: Match, exchange: TableExchange) {
  return [m.id, m.resident, 'chat', exchange.id].join('|');
}

export function residentMoveFact(m: Match, rules: BoardRules, practiced: boolean): string {
  const last = m.moves.at(-1)!;
  const square = rules.name(last.to);
  if (!practiced) return 'I liked ' + square;
  if (rules.id === 'american-checkers') {
    const exposed = rules.moves(m.position).some((r) => Math.abs((r.from % 8) - (r.to % 8)) === 2 && (r.from + r.to) / 2 === last.to);
    return (exposed ? 'you can jump me on ' : 'you can’t jump me on ') + square + ' this turn';
  }
  return (
    'I wanted my ' +
    rules
      .piece(m.position.board[last.to]!)
      .label.toLowerCase()
      .replace(/^(black|white) /, '') +
    ' on ' +
    square
  );
}

export function newExchange(g: Game, m: Match, rules: BoardRules, said: string, skill: string): TableExchange {
  const id = (lastExchange(m)?.id ?? 0) + 1;
  const sheet = g.content.customRegistry<{ id: string; likes?: string[]; lines?: Record<string, string[]> }>('voices')?.get(m.resident!);
  let fact = '';
  let topic: string, written: string;
  if (
    m.position.turn === 'red' &&
    m.moves.length &&
    m.position.continuation === null &&
    /\b(why.*(move|play|go|choose)|what were you thinking|why (did you|there)|that move)\b/i.test(said)
  ) {
    topic = 'move';
    fact = residentMoveFact(m, rules, g.stat(m.resident!, skill) >= 45);
    written = 'Well, ' + fact + '.';
  } else if (/\b(hint|advice|suggest|where should|what (move|should I play)|how (do|can) I (play|move))\b/i.test(said)) {
    topic = 'hint';
    if (m.position.turn === 'black') fact = 'it’s my turn first';
    else {
      const move = rules.reply(m.position);
      fact = 'you could play ' + rules.name(move.from) + ' to ' + rules.name(move.to);
    }
    written = 'From here, ' + fact + '. See what you think.';
  } else if (/\b(like|love|hobb\w*|paint\w*|draw\w*|favo[u]?rite|interest\w*)\b/i.test(said)) {
    topic = 'interest';
    const likes = sheet?.likes;
    written = likes?.length
      ? 'I’m partial to ' + likes[(id - 1) % likes.length] + '. How about you?'
      : 'A quiet game with company suits me. What do you like?';
  } else if (/\b(thank\w*|nice (one|move)|well played|good game)\b/i.test(said)) {
    topic = 'thanks';
    written = 'Thanks. I’m glad we sat down to play.';
  } else if (/\b(how are you|how.s (work|your day|it going)|busy|shift|today)\b/i.test(said)) {
    topic = 'day';
    written = 'It’s good to sit down for a minute. How’s your day been?';
  } else if (/^(hey|hi|hello)\b/i.test(said)) {
    topic = 'hello';
    written = 'Hey. It’s good to have company.';
  } else {
    topic = 'listen';
    written = id % 2 ? 'Go on. What got you thinking about that?' : 'I’m listening. Tell me a little more?';
  }
  const own = sheet?.lines?.['table.chat.' + topic];
  if (own?.length) written = own[(id - 1) % own.length]!.replaceAll('{fact}', fact);
  return { id, ply: m.moves.length, said, written, fact };
}
