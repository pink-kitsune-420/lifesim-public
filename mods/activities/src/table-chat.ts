import { fill, type Game } from '@lifesim/engine';
import { voiceOf } from '@lifesim/mod-core-life';
import { writtenFollowUp } from './table-replies';
import type { BoardRules } from './board-rules';
import type { Match } from './index';

export type TableExchange = {
  id: number;
  ply: number;
  said: string;
  written: string;
  fact: string;
  topic?: string;
  reply?: string;
};

export function lastExchange(m: Match) {
  return m.chat?.at(-1);
}

// Older boards saved the last resident remark separately from the typed conversation.
export function conversationHistory(m: Match): TableExchange[] {
  const history = m.chat ?? [];
  if (!m.spoken || m.spoken.exchangeId !== undefined) return history;
  const { key, text, ply } = m.spoken;
  const said = key.endsWith('|ask') ? 'What were you thinking with that move?' : '';
  const entry = { id: 0, said, reply: text, written: text, fact: '', ply };
  const next = history.findIndex((x) => x.ply > ply || (x.ply === ply && x.said));
  return next < 0 ? [...history, entry] : [...history.slice(0, next), entry, ...history.slice(next)];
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
  const sheet = voiceOf(g, m.resident!);
  const followUp = writtenFollowUp(sheet, said);
  if (followUp) return { id, ply: m.moves.length, said, fact: '', ...followUp };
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
    const analytical = g.stat(m.resident!, 'attribute.intelligence') >= 65;
    const voice = sheet?.lines?.[analytical ? 'table.explain' : 'table.answer'];
    written = fill(
      voice?.length ? voice[(id - 1) % voice.length]! : analytical ? '{Fact}. I tried to see it from your side.' : '{Fact}. Seemed worth a try.',
      { fact, Fact: fact.charAt(0).toUpperCase() + fact.slice(1) },
    );
  } else if (/\b(hint|advice|suggest|where should|what (move|should I play)|how (do|can) I (play|move))\b/i.test(said)) {
    topic = 'hint';
    if (m.position.turn === 'black') fact = 'it’s my turn first';
    else {
      const move = rules.reply(m.position);
      fact = 'you could play ' + rules.name(move.from) + ' to ' + rules.name(move.to);
    }
    written = fact.charAt(0).toUpperCase() + fact.slice(1) + '.';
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
  if (own?.length) written = fill(own[(id - 1) % own.length]!, { fact, Fact: fact.charAt(0).toUpperCase() + fact.slice(1) });
  return { id, ply: m.moves.length, said, written, fact, topic };
}
