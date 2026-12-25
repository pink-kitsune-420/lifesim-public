// The way out of it. Every world hides its own formula: one right choice for each part of it. A session at a bench
// uses up a sample and tells you how many parts were right, not which. Somebody who knows medicine sees more in the
// same dish, and notes left behind by others give a part away. Shared by everyone in the world.
import type { Game, Id } from '@lifesim/engine';
import { fallenOf } from '@lifesim/mod-combat';
import { isIllWith, caseOf } from './cases';
import { strains } from './strains';

export const MEDICINE = 'skill.medicine';
const MIND = 'attribute.intelligence';

/** One part of the formula, and what it could be. Worlds can replace these with what they would have. */
export interface CurePart {
  id: Id;
  label: string;
  choices: readonly { id: Id; label: string }[];
}
export const CURE_PARTS: readonly CurePart[] = [
  {
    id: 'base',
    label: 'Base',
    choices: [
      { id: 'serum', label: 'Serum' },
      { id: 'saline', label: 'Salt water' },
      { id: 'alcohol', label: 'Alcohol' },
      { id: 'oil', label: 'Oil' },
      { id: 'milk', label: 'Milk' },
    ],
  },
  {
    id: 'agent',
    label: 'What does the work',
    choices: [
      { id: 'mould', label: 'Bread mould' },
      { id: 'willow', label: 'Willow bark' },
      { id: 'silver', label: 'Silver salts' },
      { id: 'foxglove', label: 'Foxglove' },
      { id: 'sulphur', label: 'Sulphur' },
    ],
  },
  {
    id: 'heat',
    label: 'How it is finished',
    choices: [
      { id: 'cold', label: 'Kept on ice' },
      { id: 'body', label: 'Body warm' },
      { id: 'boiled', label: 'Boiled' },
      { id: 'dried', label: 'Dried and ground' },
      { id: 'light', label: 'Left in sunlight' },
    ],
  },
];

export type Mix = Record<Id, Id>;
export interface Trial {
  mix: Mix;
  right: number;
  at: number;
}
export interface CureWork {
  trials: Trial[];
  /** Parts known for certain, and choices known to be wrong. */
  known: Mix;
  wrong: Record<Id, Id[]>;
  /** Places whose notes have been read. */
  read: Id[];
  /** What is set out on the bench. */
  mix: Mix;
  /** When it was found. */
  found?: number;
}
export type CureMode = 'work' | 'notes' | 'none';
export const cureMode = (game: Game): CureMode => game.option<CureMode>('infection.cure');
export const partsOf = (game: Game): readonly CurePart[] => game.content.customRegistry<CurePart>('cure-parts')?.all() ?? [];
export const cureOf = (game: Game): CureWork => ({
  trials: [],
  known: {},
  wrong: {},
  read: [],
  mix: {},
  ...(game.world.flags.cureWork as unknown as Partial<CureWork> | undefined),
});
export const cureFound = (game: Game): boolean => cureOf(game).found !== undefined && cureMode(game) !== 'none';
const save = (game: Game, change: Partial<CureWork>) => game.emit('infection.cure', { work: { ...cureOf(game), ...change } as never });

const spin = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
};
/** The answer. Worked out from the world, so it is never stored anywhere a player would come across it. */
export const formulaOf = (game: Game): Mix =>
  Object.fromEntries(partsOf(game).map((p) => [p.id, p.choices[spin(`${game.world.seed}|cure|${p.id}`) % p.choices.length]!.id]));

const rightIn = (a: Mix, b: Mix) => Object.keys(a).filter((k) => a[k] === b[k]).length;
/** Every formula that fits what has been learned so far. */
export function stillPossible(game: Game): Mix[] {
  const w = cureOf(game);
  let all: Mix[] = [{}];
  for (const p of partsOf(game)) {
    const open = p.choices.filter((c) => (w.known[p.id] ? w.known[p.id] === c.id : !w.wrong[p.id]?.includes(c.id)));
    all = all.flatMap((m) => open.map((c) => ({ ...m, [p.id]: c.id })));
  }
  return all.filter((m) => w.trials.every((t) => rightIn(t.mix, m) === t.right));
}
/** 0 to 100: how much of the guessing is over. */
export function closeness(game: Game): number {
  if (cureFound(game)) return 100;
  const total = partsOf(game).reduce((n, p) => n * p.choices.length, 1);
  return Math.min(99, Math.round(100 * (1 - Math.log(Math.max(1, stillPossible(game).length)) / Math.log(Math.max(2, total)))));
}

/** Somebody here who knows more about it than you do, and is fit to help. */
export function helperFor(game: Game, who: Id): Id | null {
  const best = game
    .presentAt(game.char(who).location, who)
    .filter((c) => !c.isPlayer && !fallenOf(c) && !strains(game).some((s) => isIllWith(caseOf(game, c.id, s.id))))
    .sort((a, b) => game.stat(b.id, MEDICINE) - game.stat(a.id, MEDICINE))[0];
  return best && game.stat(best.id, MEDICINE) >= Math.max(30, game.stat(who, MEDICINE) + 5) ? best.id : null;
}
const mindOf = (game: Game, who: Id) => (game.content.stats.has(MIND) ? game.stat(who, MIND) : Number(game.char(who).stats[MIND] ?? 50));
/** Enough of either will do: training, a good head, or standing next to somebody with training. */
export const upToIt = (game: Game, who: Id): boolean => game.stat(who, MEDICINE) >= 10 || mindOf(game, who) >= 65 || !!helperFor(game, who);
/** 0 to 1: how much more they see in a dish than somebody guessing would. */
export function insight(game: Game, who: Id): number {
  const helper = helperFor(game, who);
  const medicine = Math.max(game.stat(who, MEDICINE), helper ? game.stat(helper, MEDICINE) * 0.8 : 0);
  return Math.max(0.05, Math.min(0.9, 0.1 + medicine * 0.007 + (mindOf(game, who) - 50) * 0.006));
}

export const setPart = (game: Game, part: Id, choice: Id) => save(game, { mix: { ...cureOf(game).mix, [part]: choice } });
export const isSet = (game: Game): boolean => partsOf(game).every((p) => cureOf(game).mix[p.id]);
export const nameOf = (game: Game, part: Id, choice: Id): string =>
  partsOf(game)
    .find((p) => p.id === part)
    ?.choices.find((c) => c.id === choice)?.label ?? choice;

/** What they would try next, left to themselves: the better they are, the less often it is a waste of a sample. */
export function likeliest(game: Game, who: Id): Mix {
  const fits = stillPossible(game);
  const pick = <T>(from: readonly T[]): T => from[Math.floor(game.rng.next() * from.length)]!;
  // Putting all of the tries together takes some training. Without it, they only steer clear of what they were told.
  const single = Object.keys(cureOf(game).known).length === partsOf(game).length;
  if (fits.length && (single || game.rng.next() < 0.1 + insight(game, who) * 1.1)) return pick(fits);
  const { known, wrong } = cureOf(game);
  return Object.fromEntries(partsOf(game).map((p) => [p.id, known[p.id] ?? pick(p.choices.filter((c) => !wrong[p.id]?.includes(c.id))).id]));
}

const WORDS = ['none of it', 'one part of it', 'two parts of it', 'three parts of it', 'four parts of it'];
/** One session with one sample. Returns what there is to say about it. */
export function tryMix(game: Game, who: Id, mix: Mix): string {
  const answer = formulaOf(game);
  const parts = partsOf(game);
  const right = rightIn(answer, mix);
  const w = cureOf(game);
  const trials = [...w.trials, { mix, right, at: game.world.time }];
  if (right === parts.length) {
    save(game, { trials, known: answer, mix, found: game.world.time });
    game.remember(who, [], 'Found the cure.', { kind: 'life', salience: 10 });
    return 'It stops. You check it four times, because you want it too much. It stays stopped. This is it.';
  }
  const known = { ...w.known };
  const wrong = { ...w.wrong };
  let more = '';
  const open = parts.filter((p) => !known[p.id] && !wrong[p.id]?.includes(mix[p.id]!));
  if (open.length && game.rng.next() < insight(game, who)) {
    const p = open[Math.floor(game.rng.next() * open.length)]!;
    const name = nameOf(game, p.id, mix[p.id]!).toLowerCase();
    const helper = helperFor(game, who);
    const said = helper ? `${cap(game.displayName(who, helper))} looks over your shoulder.` : 'Then you see it.';
    if (answer[p.id] === mix[p.id]) {
      known[p.id] = mix[p.id]!;
      more = ` ${said} The ${name} is right.`;
    } else {
      wrong[p.id] = [...(wrong[p.id] ?? []), mix[p.id]!];
      more = ` ${said} It can’t be the ${name}.`;
    }
  }
  save(game, { trials, known, wrong, mix });
  return `It slows, and then it starts again. You had ${WORDS[right] ?? `${right} parts of it`} right.${more}`;
}
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** What the blood of somebody it can't have gives away, the first time anyone looks. */
export function learnFromBlood(game: Game): string | null {
  const w = cureOf(game);
  const p = partsOf(game).find((q) => !w.known[q.id]);
  if (!p) return null;
  const right = formulaOf(game)[p.id]!;
  save(game, { known: { ...w.known, [p.id]: right } });
  return `Whatever it is that stops the fever in you, it behaves like something you know: ${nameOf(game, p.id, right).toLowerCase()}.`;
}

// ---- What others left behind

/** Where somebody's notes are, and which part each gives away. A world can say so with the tag `cure-notes`. */
export function notesOf(game: Game): Record<Id, Id> {
  const open = Object.values(game.world.places).filter((p) => !p.hidden && p.public);
  const marked = open.filter((p) => p.tags.includes('cure-notes'));
  const likely = marked.length ? marked : open.filter((p) => p.tags.some((t) => ['clinic', 'library', 'lab', 'hospital', 'college'].includes(t)));
  const order = likely.map((p) => p.id).sort((a, b) => spin(`${game.world.seed}|${a}`) - spin(`${game.world.seed}|${b}`));
  return Object.fromEntries(partsOf(game).flatMap((p, i) => (order.length ? [[p.id, order[i % order.length]!]] : [])));
}
/** Parts still to be read about here. */
export const notesAt = (game: Game, place: Id): Id[] =>
  cureOf(game).read.includes(place)
    ? []
    : Object.entries(notesOf(game))
        .filter(([, at]) => at === place)
        .map(([part]) => part);
/** Whether there could be anything to find here: true until somebody has looked. */
export const worthLooking = (game: Game, place: Id): boolean => {
  const p = game.world.places[place];
  if (!p || cureOf(game).read.includes(place)) return false;
  const marked = Object.values(game.world.places).some((q) => q.tags.includes('cure-notes'));
  return marked ? p.tags.includes('cure-notes') : p.tags.some((t) => ['clinic', 'library', 'lab', 'hospital', 'college'].includes(t));
};
export function readNotes(game: Game, place: Id): string {
  const parts = notesAt(game, place);
  const answer = formulaOf(game);
  const w = cureOf(game);
  save(game, { read: [...w.read, place], known: { ...w.known, ...Object.fromEntries(parts.map((p) => [p, answer[p]!])) } });
  if (!parts.length) return 'An hour of other people’s handwriting, and nothing in it that helps.';
  const said = parts.map((p) => nameOf(game, p, answer[p]!).toLowerCase()).join(', and ');
  return `Between two shopping lists, in tiny letters, underlined twice: ${said}. Whoever it was, they were close.`;
}
