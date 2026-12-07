import { fill, type Game } from '@lifesim/engine';
import { voiceOf } from '@lifesim/mod-core-life';
import { playsBoldly } from './table-talk';
import { pokerNames, type PokerVariant } from './poker';

export type PokerExchange = { id: number; speaker: string; resident: string; said: string; answer: string; delivered: boolean };
type TableFacts = { pot: number; price: number; drawing: boolean; lastAction?: string; moment?: string; variant: string };
export function pokerVoice(
  g: Game,
  resident: string,
  kind: 'fact' | 'recall' | 'allin' | 'showdown' | 'bet' | 'read',
  fact: string,
  amount?: number,
) {
  const sheet = voiceOf(g, resident);
  const lines = sheet?.lines?.['poker.' + kind] ?? sheet?.lines?.['poker.fact'] ?? sheet?.lines?.['table.answer'];
  const template =
    lines?.[0] ?? (kind === 'recall' ? 'I remember our hand. {Fact}.' : playsBoldly(g.char(resident).traits) ? 'Look at that. {Fact}.' : '{Fact}.');
  const bare = fact.replace(/[.!?]+$/, '');
  return fill(template, { amount: String(amount ?? ''), fact: bare, Fact: bare.charAt(0).toUpperCase() + bare.slice(1) });
}
export type PokerRecall = { id: string; variant: PokerVariant; outcome: string; moment: string };
export function pokerRecall(g: Game, who: string, me: string) {
  return g.rel(who, me).flags['activities.poker.recall'] as PokerRecall | undefined;
}
export function pokerAnswer(g: Game, resident: string, said: string, facts: TableFacts, history: PokerExchange[], personal = true) {
  const text = said.toLowerCase();
  const sheet = voiceOf(g, resident);
  const prior = history.filter((x) => x.resident === resident && x.delivered);
  const speak = (fact: string) => pokerVoice(g, resident, 'fact', fact);
  const recall = personal && pokerRecall(g, resident, g.player.id);
  if (/what (did we|were we) talk|remember (our chat|what I said)/i.test(said) && personal) {
    const chat = g
      .memoriesOf(resident, g.player.id)
      .filter((m) => m.kind === 'poker.chat')
      .at(-1);
    if (chat) return pokerVoice(g, resident, 'recall', chat.text);
  }
  if (/this hand|this game|stood out/.test(text) && facts.moment) return pokerVoice(g, resident, 'read', facts.moment);
  if (/remember|last hand|last game|last time/.test(text))
    return recall ? pokerVoice(g, resident, 'recall', recall.moment || recall.outcome) : speak('this is the first hand I remember playing with you');
  if (/your (hand|cards)|what .*holding|show me|bluff/.test(text)) return speak('my cards stay face down until the last bet');
  if (/pot|chips|stakes/.test(text)) return speak('there are ' + facts.pot + ' chips in the middle');
  if (/why|last (bet|move|play)|what happened/.test(text) && facts.lastAction)
    return speak('the last play was “' + facts.lastAction.replace(/\.$/, '') + '”');
  if (/draw|replace|stand pat/.test(text) && facts.variant === 'draw')
    return speak(facts.drawing ? 'you can trade any of the five or stand pat' : 'we get one chance to trade cards between betting rounds');
  if (/call|check|advice|hint|bet|rules/.test(text))
    return speak(facts.price ? 'it takes ' + facts.price + ' more to match the bet' : 'you can check when the bet is matched');
  const topic = /paint|hobb|like|interest|time off/.test(text)
    ? 'interest'
    : /thank|nice|well played/.test(text)
      ? 'thanks'
      : /day|work|shift/.test(text)
        ? 'day'
        : /^(hi|hey|hello)\b/.test(text)
          ? 'hello'
          : 'listen';
  const lines = sheet?.lines?.['table.chat.' + topic];
  if (lines?.length) return lines[prior.length % lines.length]!;
  if (topic === 'interest' && sheet?.likes?.length)
    return speak('I could talk about ' + sheet.likes[prior.length % sheet.likes.length] + ' for hours');
  if (topic === 'day' && sheet?.topics?.length) return speak('I’ve had ' + sheet.topics[prior.length % sheet.topics.length] + ' on my mind');
  return speak(
    topic === 'thanks'
      ? 'I’m glad we sat down together'
      : topic === 'hello'
        ? 'it’s good to see you at the table'
        : 'I’m listening. What happened next?',
  );
}
export function pokerVisit(g: Game, who: string, me: string) {
  const memory = pokerRecall(g, who, me);
  if (!memory) return;
  return {
    id: memory.id,
    name: pokerNames[memory.variant],
    key: 'scene.poker-' + memory.variant + '|' + who + '|',
    line: pokerVoice(g, who, 'recall', memory.outcome),
    answer: pokerVoice(g, who, 'fact', memory.moment || memory.outcome),
  };
}
