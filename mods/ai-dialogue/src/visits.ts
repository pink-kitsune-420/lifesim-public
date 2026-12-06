import type { Game, Id } from '@lifesim/engine';
import { isBusy } from '@lifesim/mod-social';

const visits = [
  {
    tag: 'library',
    key: 'read',
    icon: '📖',
    label: 'Read a page together',
    minutes: 10,
    question: 'What are you reading?',
    answer: 'I keep going back to the first page. Want to read the opening with me?',
    detail: 'Read me the first line?',
    reply: "Here, pull your chair over. It's easier if you can see the page too.",
    outcome: 'You take turns reading a page aloud, keeping your voices low.',
    callback: 'Still thinking about that first page?',
    recollection: 'I liked hearing it twice. You put the pause somewhere different.',
  },
  {
    tag: 'kitchen',
    key: 'meal',
    icon: '🍳',
    label: 'Plan dinner together',
    minutes: 5,
    question: 'What sounds good for dinner?',
    answer: "Something hot that only takes one pan. I'm thinking about the washing-up already.",
    detail: 'What would you put in it?',
    reply: "Whatever needs using up first. I'd start with a look in the cupboard.",
    outcome: 'You compare ideas for a one-pan dinner and settle on what to cook.',
    callback: 'Remember our dinner plan?',
    recollection: 'One pan! I still say the person who cooks gets out of the washing-up.',
  },
  {
    tag: 'quay',
    key: 'boats',
    icon: '⛵',
    label: 'Watch the boats together',
    minutes: 10,
    question: 'Which boat are you watching?',
    answer: 'See the one tugging at its rope? Watch what happens when the water lifts it.',
    detail: 'What should I look for?',
    reply: 'The rope goes slack for a second. Then the boat pulls it tight again.',
    outcome: 'You watch the boats rise together until a rope pulls taut.',
    callback: 'Remember that boat we watched?',
    recollection: 'I remember the rope. You could tell what the water was doing just by looking at it.',
  },
];
export const visitAt = (g: Game) => visits.find((v) => g.place(g.player.location).tags.includes(v.tag));
export function visitMemory(g: Game, who: Id, me: Id) {
  const memories = g.memoriesOf(who, me);
  return visits.find((v) => memories.some((m) => m.kind === 'visit:' + v.key));
}
export const dayQuestion = "How's your day going?";
export function visitReply(g: Game, who: Id, me: Id, words: string) {
  const v = visitAt(g);
  const remembered = visitMemory(g, who, me);
  if (remembered && words === remembered.callback) return { line: remembered.recollection, next: [dayQuestion, 'See you later.'] };
  if (v && words.toLowerCase() === v.question.toLowerCase()) return { line: v.answer, next: [v.detail, dayQuestion] };
  if (v && words === v.detail) return { line: v.reply, next: [dayQuestion, 'See you later.'] };
  if ([dayQuestion, 'Is it busy today?'].includes(words)) {
    const line = isBusy(g.char(who), g.world.time)
      ? "I've got a minute, if you don't mind talking while I work."
      : "I've got time to stop for a bit. How about you?";
    return { line, next: [v?.question ?? "I've got a minute too.", 'See you later.'] };
  }
  if (words === "I've got a minute too.") return { line: 'Good. Stay a while, then.', next: [dayQuestion, 'See you later.'] };
}
