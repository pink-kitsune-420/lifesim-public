// Adaptive life events (T-1601, T-1602): situations with roles filled from the player's own life (someone they know,
// a goal they set, something that happened between them) instead of the same ten surprises for everyone. The director
// in index.ts scores what could happen now; a situation leaves a thread, and the thread comes back days later as a
// follow-up. Consequences reach the resident too: what they remember of the player, and how they feel about them.
//
// Setting-free: casts come from relationships, memories and goals, never from place or person ids.

import { freshPick, MINUTES_PER_DAY, money, Rng, type Game, type Id, type Json } from '@lifesim/engine';
import { MONEY, pay, addStatsPaying } from '@lifesim/mod-core-life';
import type { StoryChoice, StoryCtx, StoryletDef } from '@lifesim/mod-story';
import type { Valence } from './index';

/** Who and what a situation is about, filled from the world. */
export interface Cast {
  /** The person it's with (a resident the player knows). */
  who?: Id;
  /** Which version of the situation ("wardrobe", "lend"). */
  kind?: string;
  /** Words for the text ("venue": "The Blue Lantern"). */
  vars?: Record<string, string>;
  /** How much it is about the player's life (relationship, goal, memory): weighs the director's pick. */
  score: number;
}

export interface SituationDef {
  id: string;
  valence: Valence;
  /** Base weight before the tension curve and the cast's score. */
  weight: number;
  /** Not again within this many days (any cast). */
  cooldownDays: number;
  /** The storylet it plays (`with` = the cast's person). */
  story: string;
  /** Who and what it could be about right now (empty: it can't happen now). */
  casts(game: Game): Cast[];
}

/** A thread: an earlier event that comes back (world.flags.dramaThreads). */
export interface Thread {
  id: string;
  /** The follow-up storylet. */
  story: string;
  who?: Id;
  /** Not before this time. */
  due: number;
  vars: Record<string, string>;
}

export const threadsOf = (game: Game): Thread[] => (game.world.flags.dramaThreads as unknown as Thread[] | undefined) ?? [];

/** Open a thread: the follow-up `story` comes back between `minDays` and `maxDays` from now. */
export function openThread(
  game: Game,
  story: string,
  who: Id | undefined,
  d: Rng,
  minDays: number,
  maxDays: number,
  vars: Record<string, string> = {},
): void {
  const due = game.world.time + Math.round((minDays + d.next() * (maxDays - minDays)) * MINUTES_PER_DAY);
  const thread: Thread = { id: `${story}|${who ?? ''}|${game.world.time}`, story, due, vars, ...(who ? { who } : {}) };
  game.emit('drama.thread', { thread: thread as unknown as Json });
}

/** Seeded dice for this moment that leave the shared stream alone. */
export function seeded(game: Game, salt: string): Rng {
  const s = `${game.world.seed}|${game.world.time}|drama|${salt}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return Rng.fromSeed(h >>> 0);
}

/** How long a life event's opening words stay out of use (M16: no event text repeats within 14 days). */
export const OPENING_FRESH = 14 * MINUTES_PER_DAY;

/**
 * An opening line that wasn't shown at the start of a story in the last 14 days, if one is left (story starts survive
 * compaction, so the log has them all). Seeded by the moment, so the shared random stream is left alone.
 */
export function opening(game: Game, id: string, vars: Record<string, string>): string {
  const def = game.content.texts.get(id);
  if (!def?.variants.length) return game.text(id, vars);
  const recent = new Map<string, number>();
  for (let i = game.log.length - 1; i >= 0; i--) {
    const e = game.log[i]!;
    if (e.t < game.world.time - OPENING_FRESH) break;
    if (e.type === 'story.start' && typeof e.data.text === 'string' && !recent.has(e.data.text)) recent.set(e.data.text, e.t);
  }
  return freshPick(def.variants, vars, recent, seeded(game, `opening|${id}`).next());
}

// ---- casting -------------------------------------------------------------------------------------------------------

const P = (game: Game) => game.world.playerId;
export const first = (game: Game, id: Id) => game.char(id).name.split(' ')[0]!;
const knows = (game: Game, id: Id) => !!game.rel(P(game), id).flags.knowsName;
const axis = (game: Game, from: Id, to: Id, a: string) => game.axis(from, to, a);

/** Adults the player knows by name, closest first, who aren't already part of an open thread. */
export function knownPeople(game: Game): Id[] {
  const busy = new Set(threadsOf(game).map((t) => t.who));
  return Object.values(game.world.characters)
    .filter((c) => !c.isPlayer && c.age >= 18 && knows(game, c.id) && !busy.has(c.id))
    .map((c) => c.id)
    .sort((a, b) => closeness(game, b) - closeness(game, a) || a.localeCompare(b));
}
const closeness = (game: Game, id: Id) => axis(game, P(game), id, 'rel.familiarity') + axis(game, P(game), id, 'rel.affection');

/** Cast with `who` at most once in 14 days in the same situation (so its text never comes back that soon). */
function fresh(game: Game, situation: string, who: Id): boolean {
  const recent = (game.world.flags.dramaCast as Record<string, number> | undefined)?.[`${situation}|${who}`];
  return recent === undefined || game.world.time - recent >= 14 * MINUTES_PER_DAY;
}

const activeGoals = (game: Game): string[] => {
  const s = game.player.flags.aspirations as { active?: Record<string, number> } | undefined;
  return Object.keys(s?.active ?? {});
};

// ---- consequences --------------------------------------------------------------------------------------------------

/** How `who` feels about the player changes, and they remember why (T-1602). */
function theyFeel(c: StoryCtx, deltas: Record<string, number>, memory: string, salience = 6): void {
  // Nobody chose (the story timed out): the player wasn't there, so nothing they did reaches the other person.
  if (c.timedOut) return;
  const who = c.with!;
  c.game.relate(who, P(c.game), deltas);
  c.game.remember(who, [P(c.game)], memory, { kind: 'opinion', salience });
}
function iFeel(c: StoryCtx, deltas: Record<string, number>, memory?: string, salience = 5): void {
  const who = c.with!;
  c.game.relate(P(c.game), who, deltas);
  if (memory) c.game.remember(P(c.game), [who], memory, { kind: 'life', salience });
}
const me = (c: StoryCtx) => c.game.player.name.split(' ')[0]!;
const dice = (c: StoryCtx, salt: string) => seeded(c.game, `thread|${salt}`);

// ---- the situations ------------------------------------------------------------------------------------------------

export const SITUATIONS: SituationDef[] = [
  {
    // Someone you know asks for help (T-1601).
    id: 'favour',
    valence: 'bad',
    weight: 3,
    cooldownDays: 4,
    story: 'drama.favour',
    casts(game) {
      const money = game.stat(P(game), MONEY);
      return knownPeople(game)
        .filter((who) => axis(game, P(game), who, 'rel.familiarity') >= 10 && fresh(game, 'favour', who))
        .slice(0, 4)
        .map((who) => {
          const d = seeded(game, `favour|${who}`);
          const kinds = ['wardrobe', 'plants', ...(money >= 60 ? ['lend'] : [])];
          return { who, kind: d.pick(kinds), score: 2 + closeness(game, who) / 40 };
        });
    },
  },
  {
    // Someone you know has a spare ticket (T-1601).
    id: 'invite',
    valence: 'good',
    weight: 3,
    cooldownDays: 4,
    story: 'drama.invite',
    casts(game) {
      const venues = Object.values(game.world.places).filter(
        (p) => p.public && !p.hidden && /bar|pub|club|hall|music/.test(`${p.kind} ${p.tags.join(' ')}`),
      );
      const venue = venues[0]?.name;
      if (!venue) return [];
      return knownPeople(game)
        .filter((who) => axis(game, who, P(game), 'rel.affection') >= 5 && fresh(game, 'invite', who))
        .slice(0, 3)
        .map((who) => ({ who, vars: { venue }, score: 2 + axis(game, who, P(game), 'rel.affection') / 30 }));
    },
  },
  {
    // A chance for a goal the player set (T-1601).
    id: 'goal',
    valence: 'good',
    weight: 2,
    cooldownDays: 5,
    story: 'drama.goal',
    casts(game) {
      const goals = activeGoals(game).filter((g) => ['savings', 'fit', 'friends', 'promotion'].includes(g));
      return goals.map((kind) => ({ kind, score: 2.5 }));
    },
  },
  {
    // Something from the last days with someone comes back to mind (T-1601).
    id: 'echo',
    valence: 'good',
    weight: 2,
    cooldownDays: 3,
    story: 'drama.echo',
    casts(game) {
      const since = game.world.time - 7 * MINUTES_PER_DAY;
      const here = new Set(game.presentAt(game.player.location, P(game)).map((c) => c.id));
      return knownPeople(game)
        .filter((who) => !here.has(who) && fresh(game, 'echo', who))
        .filter((who) => game.memoriesOf(P(game), who).some((m) => m.t >= since && m.salience >= 4))
        .slice(0, 3)
        .map((who) => ({ who, score: 1.5 + closeness(game, who) / 50 }));
    },
  },
];

// ---- their scenes --------------------------------------------------------------------------------------------------

const FAVOUR_ASK: Record<string, { ask: string; yes: string; minutes: number; cost?: number; done: string; theirs: string }> = {
  wardrobe: {
    ask: 'drama.favour.wardrobe',
    yes: 'Go and help',
    minutes: 120,
    done: 'Four flights, two pinched fingers, one wardrobe in place. {first} hugs you on the landing.',
    theirs: '{me} came to help with the wardrobe when nobody else did.',
  },
  plants: {
    ask: 'drama.favour.plants',
    yes: 'Say yes and pick up the key',
    minutes: 30,
    done: 'A key on a ribbon and a list of which plant hates what. {first} looks relieved.',
    theirs: '{me} looked after my plants while I was away.',
  },
  lend: {
    ask: 'drama.favour.lend',
    get yes() {
      return `Lend the ${money(20, { compact: true })}`;
    },
    minutes: 0,
    cost: 20,
    done: 'You send it. {first} replies with a row of hearts and "Friday, promise."',
    theirs: '{me} lent me money when I was short.',
  },
};
const fill = (s: string, vars: Record<string, string>) => s.replace(/\{(\w+)\}/g, (w, k: string) => vars[k] ?? w);

/**
 * One choice per kind of situation, each offered only for its own kind, so each has a fixed time the menu shows (a
 * label never says its duration: T-1402). Ids are `<base>.<kind>`.
 */
function byKind(
  base: string,
  spec: Record<string, { label: string | ((c: StoryCtx) => string); minutes: number }>,
  choose: StoryChoice['choose'],
  can?: (c: StoryCtx) => boolean | string,
): StoryChoice[] {
  return Object.entries(spec).map(([kind, x]) => ({
    id: `${base}.${kind}`,
    label: x.label,
    minutes: x.minutes,
    available: (c: StoryCtx) => (c.vars.kind === kind ? (can?.(c) ?? true) : false),
    choose,
  }));
}

const favourChoices: StoryChoice[] = [
  ...byKind(
    'help',
    Object.fromEntries(
      Object.entries(FAVOUR_ASK).map(([k, a]) => [
        k,
        { label: k === 'lend' ? () => `Lend the ${money(20, { compact: true })}` : a.yes, minutes: a.minutes },
      ]),
    ),
    (c) => {
      const a = FAVOUR_ASK[c.vars.kind ?? 'wardrobe']!;
      const v = { ...c.vars, me: me(c) };
      if (a.cost) pay(c.game, P(c.game), -a.cost, { with: c.vars.first ?? 'A friend', category: 'gifts and favours' });
      if (a.minutes) c.game.addStats(P(c.game), { 'need.energy': -Math.round(a.minutes / 8) });
      theyFeel(c, { 'rel.affection': 8, 'rel.trust': 6 }, fill(a.theirs, v));
      iFeel(c, { 'rel.familiarity': 4 }, `Helped ${c.vars.first} out.`);
      openThread(c.game, c.vars.kind === 'lend' ? 'drama.loan-back' : 'drama.favour-thanks', c.with, dice(c, 'help'), 2, 5, {
        kind: c.vars.kind ?? '',
      });
      return { text: fill(a.done, v), tone: 'good' };
    },
    (c) => {
      const a = FAVOUR_ASK[c.vars.kind ?? 'wardrobe']!;
      return !a.cost || c.game.stat(P(c.game), MONEY) >= a.cost || `You don't have ${money(a.cost, { compact: true })} to spare.`;
    },
  ),
  {
    id: 'decline',
    label: "Say you can't",
    fallback: true,
    choose(c) {
      // No answer at all (the player wasn't around): they ask someone else and think nothing of it.
      if (c.timedOut) return { text: `By the time you see ${c.vars.first}'s message, someone else has stepped in.` };
      theyFeel(c, { 'rel.affection': -6, 'rel.trust': -4 }, `${me(c)} couldn't help when I asked.`, 5);
      openThread(c.game, 'drama.favour-cool', c.with, dice(c, 'decline'), 2, 4);
      return { text: `"No worries," ${c.vars.first} says, in the voice people use when there are worries.` };
    },
  },
];

export const SITUATION_STORIES: StoryletDef[] = [
  {
    id: 'drama.favour',
    title: (c) => `${c.vars.first} asks a favour`,
    picture: (c) =>
      ({
        wardrobe: 'a heavy wooden wardrobe wedged on a narrow stairwell landing',
        plants: 'a crowded windowsill of house plants beside a small watering can',
        lend: 'a phone lying on a kitchen table, a message on its screen',
      })[c.vars.kind ?? ''] ?? 'a phone lying on a kitchen table',
    steps: {
      start: {
        text: (c) => opening(c.game, FAVOUR_ASK[c.vars.kind ?? 'wardrobe']!.ask, { ...c.vars, amount: money(20, { compact: true }) }),
        tone: 'warn',
        choices: favourChoices,
      },
    },
  },
  {
    id: 'drama.invite',
    title: (c) => `A spare ticket from ${c.vars.first}`,
    picture: 'a small stage in a pub with warm lights, guitars on stands and two tickets on a table',
    steps: {
      start: {
        text: (c) => opening(c.game, 'drama.invite', c.vars),
        tone: 'good',
        choices: [
          {
            id: 'go',
            label: 'Go along',
            minutes: 180,
            choose(c) {
              c.game.addStats(P(c.game), { 'need.fun': 30, 'need.social': 25, 'need.energy': -10 });
              theyFeel(c, { 'rel.affection': 6, 'rel.familiarity': 6 }, `${me(c)} came to the gig with me. A good night.`, 6);
              iFeel(c, { 'rel.affection': 5, 'rel.familiarity': 6 }, `A night out with ${c.vars.first} at ${c.vars.venue}.`, 6);
              openThread(c.game, 'drama.invite-after', c.with, dice(c, 'go'), 1, 3, { venue: c.vars.venue ?? '' });
              return { text: c.game.text('drama.invite.went', c.vars), tone: 'good' };
            },
          },
          {
            id: 'pass',
            label: 'Not tonight',
            fallback: true,
            choose(c) {
              theyFeel(c, { 'rel.affection': -2 }, `${me(c)} didn't fancy the gig.`, 3);
              openThread(c.game, 'drama.invite-missed', c.with, dice(c, 'pass'), 1, 3, { venue: c.vars.venue ?? '' });
              return { text: `"Next time, then." ${c.vars.first} finds someone else within the hour.` };
            },
          },
        ],
      },
    },
  },
  {
    id: 'drama.goal',
    title: 'A chance',
    picture: (c) =>
      ({
        savings: 'a cluttered garden shed half cleared, boxes on the grass',
        fit: 'running shoes by a front door in morning light',
        friends: 'a pub quiz table with answer sheets, pens and half-full glasses',
        promotion: 'a stockroom after closing, boxes stacked and a clipboard',
      })[c.vars.kind ?? ''] ?? 'an open door onto a bright street',
    steps: {
      start: {
        text: (c) => opening(c.game, `drama.goal.${c.vars.kind}`, { ...c.vars, amount: money(60, { compact: true }) }),
        tone: 'good',
        choices: [
          ...byKind(
            'take',
            {
              savings: { label: () => `Take the job (${money(60, { compact: true })})`, minutes: 180 },
              fit: { label: 'Go for the run', minutes: 60 },
              friends: { label: 'Go to the quiz', minutes: 120 },
              promotion: { label: 'Stay on', minutes: 60 },
            },
            (c) => {
              const k = c.vars.kind;
              if (k === 'savings')
                addStatsPaying(c.game, P(c.game), { [MONEY]: 60, 'need.energy': -20 }, { with: 'Odd job', category: 'wages', note: 'Cash in hand' });
              else if (k === 'fit') c.game.addStats(P(c.game), { 'need.energy': -15, 'need.fun': 10, 'skill.fitness': 2 });
              else if (k === 'friends') c.game.addStats(P(c.game), { 'need.social': 30, 'need.fun': 15 });
              else c.game.addStats(P(c.game), { 'need.energy': -10 });
              if (k === 'promotion') {
                const job = c.game.player.flags.job as { performance?: number } | undefined;
                if (job) c.game.setFlag(P(c.game), 'job', { ...job, performance: Math.min(100, (job.performance ?? 50) + 6) } as unknown as Json);
              }
              const done = c.game.text(`drama.goal.${k}.done`, { ...c.vars, amount: money(60, { compact: true }) });
              c.game.remember(P(c.game), [], done, { kind: 'life', salience: 5 });
              openThread(c.game, 'drama.goal-again', undefined, dice(c, 'goal'), 3, 6, { kind: k ?? '' });
              return { text: done, tone: 'good' };
            },
          ),
          {
            id: 'skip',
            label: 'Not this time',
            fallback: true,
            choose: (c) => {
              c.game.addStats(P(c.game), { 'need.energy': 5 });
              return { text: 'You let it go. There will be other chances.' };
            },
          },
        ],
      },
    },
  },
  {
    id: 'drama.echo',
    title: (c) => `Thinking of ${c.vars.first}`,
    picture: 'a quiet street corner with an empty bench and a lamp post',
    steps: {
      start: {
        text: (c) => opening(c.game, 'drama.echo', c.vars),
        choices: [
          {
            id: 'message',
            label: (c) => `Message ${c.vars.first}`,
            choose(c) {
              c.game.addStats(P(c.game), { 'need.social': 10 });
              theyFeel(c, { 'rel.affection': 4, 'rel.familiarity': 3 }, `${me(c)} messaged out of the blue. Nice.`, 4);
              openThread(c.game, 'drama.echo-reply', c.with, dice(c, 'msg'), 1, 2);
              return { text: 'You type, delete, type again, and send.', tone: 'good' };
            },
          },
          {
            id: 'leave',
            label: 'Leave it for now',
            fallback: true,
            choose: () => ({ text: 'The thought fades into the rest of the day.' }),
          },
        ],
      },
    },
  },

  // ---- follow-ups (T-1602) -----------------------------------------------------------------------------------------
  {
    id: 'drama.favour-thanks',
    title: (c) => `${c.vars.first}, about the other day`,
    picture: 'a kitchen table set for two with bowls of food and a candle',
    steps: {
      start: {
        text: (c) => opening(c.game, 'drama.favour-thanks', c.vars),
        tone: 'good',
        choices: [
          {
            id: 'dinner',
            label: 'Say yes to dinner',
            minutes: 120,
            choose(c) {
              c.game.addStats(P(c.game), { 'need.food': 40, 'need.social': 25, 'need.fun': 10 });
              theyFeel(c, { 'rel.affection': 5, 'rel.familiarity': 6 }, `Had ${me(c)} over for dinner to say thanks.`, 6);
              iFeel(c, { 'rel.affection': 4 }, `Dinner at ${c.vars.first}'s, to say thanks.`, 6);
              return { text: 'Too much food, a lot of laughing, and leftovers to take home.', tone: 'good' };
            },
          },
          {
            id: 'no-need',
            label: "Tell them there's no need",
            fallback: true,
            choose(c) {
              theyFeel(c, { 'rel.trust': 3 }, `${me(c)} wouldn't take anything for helping.`, 4);
              openThread(c.game, 'drama.owed', c.with, dice(c, 'owed'), 3, 6);
              return { text: `"Then I owe you one," ${c.vars.first} says, and clearly means it.` };
            },
          },
        ],
      },
    },
  },
  {
    id: 'drama.favour-cool',
    title: (c) => `Things with ${c.vars.first}`,
    picture: 'a phone on a windowsill with an unanswered message',
    steps: {
      start: {
        text: (c) => opening(c.game, 'drama.favour-cool', c.vars),
        tone: 'warn',
        choices: [
          {
            id: 'apologise',
            label: 'Apologise properly',
            choose(c) {
              theyFeel(c, { 'rel.affection': 5, 'rel.trust': 3, 'rel.tension': -5 }, `${me(c)} said sorry about the other day. Fair enough.`, 5);
              return { text: `${c.vars.first} waves it off, but you can see it helped.`, tone: 'good' };
            },
          },
          {
            id: 'shrug',
            label: 'Let it be',
            fallback: true,
            choose(c) {
              theyFeel(c, { 'rel.tension': 5 }, `Still a bit sore with ${me(c)}.`, 4);
              return { text: 'It sits there between you, small but there.' };
            },
          },
        ],
      },
    },
  },
  {
    id: 'drama.loan-back',
    title: (c) => `${c.vars.first} pays you back`,
    picture: 'a folded banknote beside a takeaway coffee cup on a table',
    steps: {
      start: {
        text: (c) => opening(c.game, 'drama.loan-back', { ...c.vars, amount: money(20, { compact: true }) }),
        tone: 'good',
        choices: [
          {
            id: 'take',
            label: () => `Take the ${money(20, { compact: true })}`,
            fallback: true,
            choose(c) {
              pay(c.game, P(c.game), 20, { with: c.vars.first ?? 'A friend', category: 'gifts and favours', note: 'Paid back' });
              theyFeel(c, { 'rel.trust': 3 }, `Paid ${me(c)} back, on time.`, 4);
              return { text: 'Square again. It feels good, on both sides.' };
            },
          },
          {
            id: 'keep',
            label: 'Tell them to keep it',
            choose(c) {
              theyFeel(c, { 'rel.affection': 8, 'rel.trust': 5 }, `${me(c)} told me to keep the money. I won't forget it.`, 6);
              return { text: `${c.vars.first} protests, then gives up and hugs you instead.`, tone: 'good' };
            },
          },
        ],
      },
    },
  },
  {
    id: 'drama.invite-after',
    title: (c) => `A photo from ${c.vars.first}`,
    picture: 'a blurry photo on a phone screen of a lit stage and raised hands',
    steps: {
      start: {
        text: (c) => opening(c.game, 'drama.invite-after', c.vars),
        tone: 'good',
        choices: [
          {
            id: 'next',
            label: 'Ask when the next one is',
            choose(c) {
              iFeel(c, { 'rel.familiarity': 4 });
              theyFeel(c, { 'rel.affection': 4 }, `${me(c)} wants to come to the next gig.`, 4);
              openThread(c.game, 'drama.invite', c.with, dice(c, 'next'), 5, 9, { venue: c.vars.venue ?? '' });
              return { text: `"First Friday of the month," ${c.vars.first} says. "It's a date."`, tone: 'good' };
            },
          },
          {
            id: 'heart',
            label: 'Send a heart back',
            fallback: true,
            choose: (c) => {
              c.game.addStats(P(c.game), { 'need.social': 5 });
              return { text: 'A small, good thing in the middle of the day.' };
            },
          },
        ],
      },
    },
  },
  {
    id: 'drama.invite-missed',
    title: (c) => `The night you missed`,
    picture: 'a phone screen showing a photo of a crowded pub gig, the room at home dim',
    steps: {
      start: {
        text: (c) => opening(c.game, 'drama.invite-missed', c.vars),
        choices: [
          {
            id: 'next',
            label: "Say you'll come next time",
            choose(c) {
              theyFeel(c, { 'rel.affection': 3 }, `${me(c)} wants to come along next time.`, 4);
              return { text: `"Holding you to that," ${c.vars.first} writes.`, tone: 'good' };
            },
          },
          {
            id: 'scroll',
            label: 'Scroll past',
            fallback: true,
            choose(c) {
              theyFeel(c, { 'rel.affection': -1 }, `${me(c)} didn't say anything about the photos.`, 2);
              return { text: 'You put the phone face down. Some other time.' };
            },
          },
        ],
      },
    },
  },
  {
    id: 'drama.goal-again',
    title: 'It comes round again',
    picture: (c) =>
      ({
        savings: 'stacked cardboard boxes by a garden gate',
        fit: 'a park path at sunrise, a water bottle on a bench',
        friends: 'a pub table with a quiz sheet and a team name written on it',
        promotion: 'a shop counter with a name badge and a ring binder',
      })[c.vars.kind ?? ''] ?? 'an open door onto a bright street',
    steps: {
      start: {
        text: (c) => opening(c.game, `drama.goal-again.${c.vars.kind}`, { ...c.vars, amount: money(40, { compact: true }) }),
        tone: 'good',
        choices: [
          ...byKind(
            'yes',
            {
              savings: { label: () => `Say yes (${money(40, { compact: true })})`, minutes: 120 },
              fit: { label: 'Join them', minutes: 60 },
              friends: { label: 'Go', minutes: 120 },
              promotion: { label: 'Take it on', minutes: 0 },
            },
            (c) => {
              const k = c.vars.kind;
              if (k === 'savings')
                addStatsPaying(c.game, P(c.game), { [MONEY]: 40, 'need.energy': -15 }, { with: 'Odd job', category: 'wages', note: 'Cash in hand' });
              else if (k === 'fit') c.game.addStats(P(c.game), { 'need.energy': -10, 'need.social': 10, 'skill.fitness': 2 });
              else if (k === 'friends') c.game.addStats(P(c.game), { 'need.social': 25, 'need.fun': 15 });
              else c.game.addStats(P(c.game), { 'need.energy': -5, 'skill.charisma': 1 });
              c.game.remember(P(c.game), [], 'Said yes when it came round again.', { kind: 'life', salience: 4 });
              return { text: c.game.text(`drama.goal-again.${k}.done`, { ...c.vars, amount: money(40, { compact: true }) }), tone: 'good' };
            },
          ),
          {
            id: 'no',
            label: 'Not this time',
            fallback: true,
            choose: () => ({ text: 'You say thanks, but no. It was good to be asked.' }),
          },
        ],
      },
    },
  },
  {
    id: 'drama.coffee',
    title: (c) => `Coffee with ${c.vars.first}`,
    picture: 'two coffee cups on a café table by a window',
    steps: {
      start: {
        text: (c) => opening(c.game, 'drama.coffee', c.vars),
        tone: 'good',
        choices: [
          {
            id: 'go',
            label: 'Go',
            minutes: 60,
            choose(c) {
              c.game.addStats(P(c.game), { 'need.social': 25, 'need.fun': 10 });
              theyFeel(c, { 'rel.affection': 5, 'rel.familiarity': 6 }, `Coffee with ${me(c)}. We should do it more.`, 5);
              iFeel(c, { 'rel.affection': 4, 'rel.familiarity': 6 }, `Coffee with ${c.vars.first}.`, 5);
              return { text: c.game.text('drama.coffee.went', c.vars), tone: 'good' };
            },
          },
          {
            id: 'cancel',
            label: 'Cancel',
            fallback: true,
            choose(c) {
              if (c.timedOut) return { text: `You see ${c.vars.first}'s message hours later. Another time.` };
              theyFeel(c, { 'rel.affection': -4, 'rel.trust': -3 }, `${me(c)} cancelled our coffee.`, 5);
              return { text: `"Ah, okay," ${c.vars.first} writes. Then nothing.` };
            },
          },
        ],
      },
    },
  },
  {
    id: 'drama.owed',
    title: (c) => `${c.vars.first} returns the favour`,
    picture: 'a covered dish of home cooking on a doorstep',
    steps: {
      start: {
        text: (c) => opening(c.game, 'drama.owed', c.vars),
        tone: 'good',
        choices: [
          {
            id: 'in',
            label: 'Ask them to stay a while',
            minutes: 60,
            choose(c) {
              c.game.addStats(P(c.game), { 'need.food': 30, 'need.social': 20 });
              theyFeel(c, { 'rel.affection': 4, 'rel.familiarity': 5 }, `Stayed for a while when I took food round to ${me(c)}.`, 5);
              return { text: 'You eat it together, straight from the tin, talking about nothing much.', tone: 'good' };
            },
          },
          {
            id: 'door',
            label: 'Thank them and keep it for later',
            fallback: true,
            choose(c) {
              c.game.addStats(P(c.game), { 'need.food': 20 });
              theyFeel(c, { 'rel.trust': 2 }, `Paid ${me(c)} back for the favour.`, 3);
              return { text: 'Dinner sorted for tomorrow. Even.' };
            },
          },
        ],
      },
    },
  },
  {
    id: 'drama.echo-reply',
    title: (c) => `${c.vars.first} writes back`,
    picture: 'a phone lighting up with a new message on a sofa cushion',
    steps: {
      start: {
        text: (c) => opening(c.game, 'drama.echo-reply', c.vars),
        choices: [
          {
            id: 'meet',
            label: 'Suggest a coffee this week',
            choose(c) {
              iFeel(c, { 'rel.familiarity': 3 });
              theyFeel(c, { 'rel.affection': 4, 'rel.familiarity': 4 }, `${me(c)} and I are getting coffee this week.`, 5);
              openThread(c.game, 'drama.coffee', c.with, dice(c, 'meet'), 2, 4);
              return { text: `"Thursday?" ${c.vars.first} writes. You put it in your phone.`, tone: 'good' };
            },
          },
          {
            id: 'chat',
            label: 'Just chat a while',
            fallback: true,
            choose: (c) => {
              c.game.addStats(P(c.game), { 'need.social': 10 });
              return { text: 'Twenty messages later you are both laughing at your phones.' };
            },
          },
        ],
      },
    },
  },
];

/** The words of these scenes (several of each, so the same one doesn't come back soon). */
export const SITUATION_TEXTS: Record<string, string[]> = {
  'drama.favour.wardrobe': [
    '{first} calls, out of breath. A wardrobe, four flights of stairs and a friend who never turned up. Could you help this evening?',
    'A message from {first}: "Huge ask. Wardrobe, stairs, me, alone. Any chance you could lend a hand tonight?"',
    '{first} is in the middle of moving furniture and losing. "Could you come and hold the other end of a wardrobe tonight?"',
  ],
  'drama.favour.plants': [
    "{first} is away for a few days and the plants won't survive alone. Could you water them? There's a key to pick up.",
    'A message from {first}: "Away till Monday. Would you keep my plants alive? I\'ll leave you the key."',
    '"Tiny favour," {first} writes. "I\'m away a few days. Could you water my plants? Key\'s with the neighbour."',
  ],
  'drama.favour.lend': [
    '{first} messages, clearly embarrassed: payday is late and rent is due. Could you lend {amount} until Friday?',
    'A quiet word from {first}: "I hate asking. {amount} till Friday? I\'m short this week."',
    '{first} calls, awkward: "Could you tide me over with {amount} till Friday? The bank is being slow."',
  ],
  'drama.invite': [
    '{first} has two tickets for a band at {venue} tonight and the friend who was coming dropped out. "Want the other one?"',
    'A message from {first}: "Spare ticket, live music at {venue}, tonight. Yes?"',
    '{first} calls: "There\'s a band on at {venue} tonight and I\'ve got a ticket going spare. Come with me?"',
  ],
  'drama.invite.went': [
    'Loud, sweaty and wonderful. You and {first} shout the chorus of a song neither of you knows.',
    'The band is better than either of you expected. You walk home with ringing ears and a grin.',
  ],
  'drama.goal.savings': [
    'Someone down the street needs a hand clearing out a shed on short notice. Three hours, {amount} cash.',
    'A neighbour of a neighbour is paying {amount} for help with a move this afternoon. Three hours, cash.',
  ],
  'drama.goal.savings.done': ['Three dusty hours and {amount} in your pocket. The savings pot gets a little fatter.'],
  'drama.goal.fit': [
    'The sun is out and your running shoes are by the door. A good day for a proper run.',
    'A running group is meeting at the corner in ten minutes. Anyone welcome, they said.',
  ],
  'drama.goal.fit.done': ['Legs like jelly, lungs on fire, and a stupid amount of pride.'],
  'drama.goal.friends': [
    'A pub quiz tonight is short a team member, and the poster says beginners welcome.',
    "There's a board game night down the road tonight. Strangers welcome, snacks provided.",
  ],
  'drama.goal.friends.done': ['A table of strangers by nine, a table of acquaintances by eleven.'],
  'drama.goal.promotion': [
    'Your manager asks whether anyone could stay an hour later today. It would be noticed.',
    "There's a delivery to sort before close, and your manager looks around for a volunteer.",
  ],
  'drama.goal.promotion.done': ['An extra hour, and a nod from your manager on the way out. It counts for something.'],
  'drama.echo': [
    'Something {first} said the other day comes back to you, and you smile at nothing.',
    'You pass a place that reminds you of {first}, and of the last time you talked.',
    "A song comes on that {first} was humming the last time you met. You find you're humming it too.",
  ],
  'drama.favour-thanks': [
    '{first} hasn\'t forgotten the other day: "Come over for dinner, I\'m cooking. No arguments."',
    'A message from {first}: "Still owe you for the other day. Dinner at mine?"',
    "{first} rings to say thanks again for the other day, and won't hang up until you agree to dinner.",
  ],
  'drama.favour-cool': [
    '{first} is polite with you, a little too polite. The other day is still in the air.',
    'A short reply from {first}, where there would have been a long one before.',
    'You wave to {first} across the street. A small wave comes back, a beat too late.',
  ],
  'drama.loan-back': [
    '{first} sends the {amount} back, with "plus a coffee for the interest, whenever you like."',
    'A transfer from {first}: {amount}, "thanks for saving my week."',
    '{first} hands you a folded {amount} note and a coffee. "Interest," says {first}, nodding at the cup.',
  ],
  'drama.invite-after': [
    '{first} sends a blurry photo from {venue}: the two of you, mid-chorus.',
    'A video from {first}: thirty seconds of the band and your terrible singing.',
    '{first} sends a message: "Still humming that last song from {venue}. Thanks for coming."',
  ],
  'drama.invite-missed': [
    "{first} posts photos from {venue}: a packed room, a sweaty band, everyone grinning. You weren't there.",
    'A photo from {first}: the band at {venue}, mid-song. "You missed a good one!"',
    '{first} sends a voice note from {venue}, the band roaring behind: "You\'d have loved this!"',
  ],
  'drama.goal-again.savings': [
    'The shed people again: they were pleased last time and have more to shift. Two hours, {amount}.',
    'Word got round that you work hard. Someone else wants a hand for an afternoon: {amount}.',
  ],
  'drama.goal-again.savings.done': ['Two more hours, {amount} more in the pot. It is adding up.'],
  'drama.goal-again.fit': [
    'The runners from the corner wave you over again. "Same time, same route?"',
    'Your legs have recovered, mostly. The running group is heading out again.',
  ],
  'drama.goal-again.fit.done': ['Easier than last time. Not easy, but easier.'],
  'drama.goal-again.friends': [
    'The quiz team messages: "Same table this week? We need your general knowledge."',
    "The game night people ask if you're coming back. Apparently you were missed.",
  ],
  'drama.goal-again.friends.done': ['You walk in and people say your name. That is new.'],
  'drama.goal-again.promotion': [
    'Your manager remembers the extra hour. "Would you show the new starter the ropes this week?"',
    "Your manager asks if you'd take on the stock count. It's a sign of trust.",
  ],
  'drama.goal-again.promotion.done': ['More work, but the kind people notice.'],
  'drama.coffee': [
    'It\'s Thursday. {first} messages: "Still on for coffee? I\'ve found a table by the window."',
    '"Coffee today?" {first} writes. "My treat, if you come now."',
    '{first} sends a photo of two cups on a table. "Got here early. Coming?"',
  ],
  'drama.coffee.went': [
    'One coffee turns into two. {first} tells you about a family drama in instalments.',
    'An hour that goes in ten minutes. You leave with plans for next week.',
  ],
  'drama.owed': [
    "{first} hasn't forgotten owing you one: a message says there's a tin of home cooking waiting at your door.",
    '{first} turns up with a dish of something still warm. "You wouldn\'t take anything, so I\'m not asking."',
    'A knock: {first}, holding a covered dish. "For the other day. No arguing."',
  ],
  'drama.echo-reply': [
    '{first} replies within the hour: "Ha, I was just thinking about that!"',
    '"You made my day," {first} writes back, with three exclamation marks.',
    '{first} writes back a long message, then a short one: "We should actually meet up."',
  ],
};
