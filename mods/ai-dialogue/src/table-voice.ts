import type { Game, PanelBlock } from '@lifesim/engine';
import { providerFor } from '@lifesim/mod-ai';
import { matchOf, chessRules, checkersRules } from '@lifesim/mod-activities';
import { buildSceneCard, continuityFor, DIRECTOR_PREFIX } from './card';
import { checkLine, lineContext } from './check';

type Beat = NonNullable<Extract<PanelBlock, { type: 'lines' }>['beat']>;
const maxLineLength = 160;
const schema = {
  type: 'object' as const,
  properties: { say: { type: 'string' as const, minLength: 8, maxLength: maxLineLength } },
  required: ['say'],
};

export async function voiceTableBeat(g: Game, beat: Beat, fallback: string, signal: AbortSignal): Promise<string | undefined> {
  const m = matchOf(g),
    provider = providerFor(g.content);
  if (!m?.resident || !g.content.isLoaded('ai-dialogue') || !provider?.settings.enabled || signal.aborted) return;
  const game = m.definition === 'standard-chess' ? 'chess' : 'checkers';
  const card = buildSceneCard(g, m.resident, m.player);
  const rules = game === 'chess' ? chessRules : checkersRules;
  const exchange = beat.event === 'conversation' ? m.chat?.at(-1) : undefined;
  const moves = exchange ? m.moves.slice(0, exchange.ply) : m.moves;
  const recent = moves.slice(-6).map((move) => rules.name(move.from) + '–' + rules.name(move.to) + (move.promotion ?? ''));
  const needsFact = !!exchange?.fact || ['answer', 'explain', 'chain', 'rematch'].includes(beat.event);
  const situation = [
    'You are sitting across the board playing ' + game + '. What just happened: ' + beat.event + '.',
    'You play black. The player goes first. Recent moves, oldest first: ' + (recent.join(', ') || 'none yet') + '.',
    exchange
      ? 'Respond to the message at the time it was sent.'
      : m.outcome
        ? 'Final result: ' + m.outcome + '.'
        : m.position.continuation !== null
          ? 'The player must continue the same jump sequence.'
          : 'It is the player’s turn.',
    'Your experience in this game: ' +
      g.stat(m.resident, 'skill.' + game) +
      '/100. Your Intelligence: ' +
      g.stat(m.resident, 'attribute.intelligence') +
      '/100. Keep scores out of the dialogue.',
    exchange
      ? 'Here is the recent table conversation as quoted dialogue. Answer the last player line naturally. ' +
        JSON.stringify(m.chat?.slice(-4).map(({ said, reply }) => ({ player: said, resident: reply })))
      : m.asked
        ? 'The player just asked what you were thinking with your move.'
        : 'The player has not asked a question.',
    exchange
      ? 'Answer the player directly in your first sentence. This written reply supplies the intended meaning and character details: ' +
        JSON.stringify(fallback)
      : '',
    exchange?.topic === 'close' ? 'Acknowledge the return to play in a few words. Let the conversation end without another question.' : '',
    m.spoken ? 'Your previous line was: ' + m.spoken.text : '',
    beat.fact
      ? 'The engine verified this exact fact: ' +
        beat.fact +
        (needsFact
          ? '. {fact} is a complete clause with its own subject and verb. Write {fact}. as the first sentence. You may add a short personal aside after it.'
          : '. React to how that feels. You may leave out the factual recap, or insert {fact} once.')
      : exchange
        ? 'Talk about their words and your character. Keep tactics out of this reply.'
        : 'There is no move to describe yet. Speak as you sit down to play.',
    'Match your voice examples. Avoid giving a running commentary or repeating your last line.',
    'Use your own rhythm and the scene card. One short remark. You may use a little humor or hesitation. Leave all moves, tactics and results to the placeholder. No narration or new events. Return JSON with one string named say.',
  ]
    .filter(Boolean)
    .join('\n');
  const reply = await provider.complete({
    context: continuityFor(g, 'dialogue', [m.resident]),
    messages: [
      { role: 'system', content: DIRECTOR_PREFIX + '\n' + card.text },
      { role: 'user', content: situation },
    ],
    schema,
    schemaName: 'table_voice',
    maxTokens: 85,
    signal,
  });
  if (signal.aborted || !reply.ok) return;
  const value = (reply.json as { say?: unknown })?.say;
  if (typeof value !== 'string' || value.length < 8 || value.length > maxLineLength) return;
  let raw = value.trim();
  if ((value.length === maxLineLength || reply.finish === 'length') && !/[.!?…][”’\"']?$/.test(raw)) {
    const complete = /^(.+[.!?…][”’\"']?)\s+\S/s.exec(raw)?.[1];
    if (!complete) return;
    raw = complete;
  }
  // Some providers write the verified phrase literally. Handle it like the placeholder.
  if (beat.fact && !raw.includes('{fact}')) {
    const at = raw.toLowerCase().indexOf(beat.fact.toLowerCase());
    if (at >= 0) raw = raw.slice(0, at) + '{fact}' + raw.slice(at + beat.fact.length);
  }
  const mentions = raw.match(/\{fact\}/g)?.length ?? 0;
  if (mentions > (beat.fact ? 1 : 0) || (needsFact && mentions !== 1)) return;
  if (exchange?.fact && /[.!?…]/.test(raw.split('{fact}')[0])) return;
  if (exchange?.topic === 'close' && raw.includes('?')) return;
  // A full verified clause cannot be the object of another verb (e.g. “I liked I liked e5”).
  if (mentions && !/(?:^|[.!?,:…]\s+)\{fact\}(?=\s*[.!?,…]|$)/.test(raw)) return;
  const aside = raw.replace('{fact}', '');
  if (
    /[{}]|\b(?:[a-h][1-8]|kings?|queens?|rooks?|bishops?|knights?|pawns?|checkmate|stalemate|checks?|jumps?|crowns?|castl\w*|promot\w*|captures?|forfeit)\b/i.test(
      aside,
    )
  )
    return;
  const resultClaim = exchange
    ? /\b(?:a draw|we drew|we draw|(?:you|I|we) (?:won|win|lost|lose)(?=[.!?]| (?:the game|this game|the match))|won the (?:game|match))\b/i
    : /\b(?:draw|wins?|won|lose|lost)\b/i;
  if (resultClaim.test(aside)) return;
  const words = raw.replace('{fact}', (_, i: number) =>
    i === 0 || /[.!?]\s*$/.test(raw.slice(0, i)) ? beat.fact.charAt(0).toUpperCase() + beat.fact.slice(1) : beat.fact,
  );
  const checked = checkLine(words, lineContext(g, m.resident, m.player, fallback));
  return checked.text && !checked.issues.length ? checked.text : undefined;
}
