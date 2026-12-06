import { fill, type Game, type PanelBlock } from '@lifesim/engine';
import type { BoardRules } from './board-rules';
import { chatKey, lastExchange, residentMoveFact } from './table-chat';
import type { Match } from './index';

export function playsBoldly(traits: string[]): boolean {
  return !traits.includes('shy') && traits.some((t) => ['outgoing', 'sporty', 'creative'].includes(t));
}

export const speechKey = (m: Match) => [m.id, m.resident, m.moves.length, m.outcome ?? 'playing', m.asked ? 'ask' : 'watch'].join('|');

type Beat = { event: string; fact: string; lines: string[]; delay: number };
function situation(g: Game, m: Match, rules: BoardRules, skill: string): Beat | undefined {
  const resident = m.resident!;
  const practiced = g.stat(resident, skill) >= 45,
    analytical = g.stat(resident, 'attribute.intelligence') >= 65;
  const last = m.moves.at(-1);
  if (!last && !m.outcome) {
    const recall = g.rel(resident, m.player).flags['activities.recall.' + rules.id];
    if (typeof recall === 'string') return { event: 'rematch', fact: recall, lines: ['I remember that board. Last time, {fact}.'], delay: 800 };
    const event = practiced ? (analytical ? 'study' : 'regular') : analytical ? 'curious' : 'new';
    const opening = {
      study: ['Give me a second. I like to see where the first few moves might go.'],
      regular: ['Go on, you open. I’ll see what you give me.'],
      curious: ['Can we take this one slowly? I’m trying to see a move ahead.'],
      new: ['You go first. I’m a little rusty.'],
    };
    return { event, fact: '', lines: opening[event], delay: 650 };
  }
  if (m.asked && last && !m.outcome) {
    const fact = residentMoveFact(m, rules, practiced);
    return {
      event: analytical ? 'explain' : 'answer',
      fact,
      lines: analytical ? ['I kept coming back to one thing: {fact}. What were you looking at?'] : ['Well, {fact}. Seemed worth a try.'],
      delay: 1050,
    };
  }
  if (m.outcome === 'forfeit') return;
  if (m.outcome === 'draw') return { event: 'draw', fact: 'we drew', lines: ['I could sit here a little longer. Another?'], delay: 950 };
  if (m.position.continuation !== null) {
    return { event: 'chain', fact: 'you can jump again from ' + rules.name(m.position.continuation), lines: ['Hang on, {fact}.'], delay: 700 };
  }
  if (m.remark && !m.remark.includes('jumped the checker')) {
    const fact = m.remark.slice(0, -1).replace(/^You /, 'you ');
    return { event: m.remarkCue ?? 'turn', fact, lines: ['Give me a second to take that in.'], delay: 850 };
  }
  if (m.outcome === 'red') return { event: 'your-win', fact: 'you won', lines: ['Well played. Let me have another go sometime?'], delay: 950 };
  if (m.outcome === 'black') return { event: 'my-win', fact: 'I won', lines: ['Same time tomorrow? I’d play you again.'], delay: 950 };
}

export function tableTalk(g: Game, m: Match, rules: BoardRules, skill: string): Extract<PanelBlock, { type: 'lines' }> | undefined {
  if (!m.resident || m.local || m.room || m.embedded) return;
  const exchange = lastExchange(m);
  if (exchange && !exchange.reply)
    return {
      type: 'lines',
      beat: { key: chatKey(m, exchange), delay: 950, ready: false, fact: exchange.fact, event: 'conversation' },
      lines: [{ speaker: g.displayName(m.player, m.resident), text: exchange.written }],
    };
  if (m.position.turn === 'black' && !m.outcome) return;
  if (exchange?.ply === m.moves.length && !m.asked && !m.outcome) return;
  const beat = situation(g, m, rules, skill);
  if (!beat) return;
  const key = speechKey(m),
    ready = m.spoken?.key === key;
  const sheet = g.content.customRegistry<{ id: string; lines?: Record<string, string[]> }>('voices')?.get(m.resident);
  const own = sheet?.lines?.['table.' + beat.event] ?? (m.remarkCue === beat.event ? sheet?.lines?.['table.turn'] : undefined);
  const pool = own?.length ? own : beat.lines;
  let hash = 0;
  for (const c of key) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) >>> 0;
  const fact = beat.fact;
  const text = ready ? m.spoken!.text : fill(pool[hash % pool.length]!, { fact, Fact: fact.charAt(0).toUpperCase() + fact.slice(1) });
  const lines = m.asked && !m.outcome ? [{ speaker: g.player.name, text: 'What were you thinking with that move?', me: true }] : [];
  return {
    type: 'lines',
    beat: { key, delay: beat.delay, ready, fact, event: beat.event },
    lines: [...lines, { speaker: g.displayName(m.player, m.resident), text }],
  };
}
