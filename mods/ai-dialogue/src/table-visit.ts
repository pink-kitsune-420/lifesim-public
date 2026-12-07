import { dayOf, type Game, type Id } from '@lifesim/engine';
import { unsettled } from '@lifesim/mod-social';
import { checkersRules, chessRules, pokerVisit } from '@lifesim/mod-activities';

export const tableQuestion = 'What stayed with you about that game?';

export function previousTable(g: Game, who: Id, me: Id) {
  const memory = g
    .memoriesOf(who, me)
    .filter((m) => m.kind === 'poker' || (who === 'mara' && (m.kind === chessRules.id || m.kind === 'checkers')))
    .at(-1);
  if (memory?.kind === 'poker') return pokerVisit(g, who, me);
  if (!g.place(g.player.location).tags.includes('cafe')) return;
  if (!memory || dayOf(memory.t) >= dayOf(g.world.time)) return;
  const chess = memory.kind === chessRules.id;
  const rules = chess ? chessRules : checkersRules;
  const name = chess ? 'chess' : 'checkers';
  const flags = g.rel(who, me).flags;
  const highlight = flags['activities.recall.' + rules.id];
  if (typeof highlight !== 'string' || !highlight) return;
  const opening = flags['activities.opening.' + rules.id];
  const practiced = g.stat(who, 'skill.' + name) >= 45;
  const fact = !practiced && typeof opening === 'string' ? opening : highlight;
  const when = dayOf(g.world.time) - dayOf(memory.t) === 1 ? 'yesterday' : 'the other day';
  const sentence = fact.charAt(0).toUpperCase() + fact.slice(1);
  return {
    id: memory.t + '|' + rules.id,
    name,
    key: chess ? 'talk.chess|' + who + '|' : 'talk.activity|' + who + '|game',
    line: 'I kept picturing our ' + name + ' board from ' + when + '. ' + sentence + '.',
    answer:
      practiced && typeof opening === 'string' && opening !== fact
        ? 'I remember how it started, too. ' + opening.charAt(0).toUpperCase() + opening.slice(1) + '. It looked like a different board by the end.'
        : practiced
          ? 'I keep drawing little squares in the margin of my sketchbook. I want to try answering that move a different way.'
          : 'It’s the shape of the pieces that sticks. I could sketch that bit of the board for you.',
  };
}

export function newTableVisit(g: Game, who: Id, me: Id) {
  if (unsettled(g, who, me).length) return;
  const visit = previousTable(g, who, me);
  return visit && g.rel(who, me).flags['talk.lastTableVisit'] !== visit.id ? visit : undefined;
}
