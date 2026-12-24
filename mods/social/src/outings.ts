// Dates and hang-outs as scenes (T-1103). The action is meeting up; the time together is a storylet with that person
// in two choice points: how you spend it, then what you do when they get onto something they care about. The choices
// cost or give different things, and they move the odds of how it goes (asking about their day helps most when
// they're low; teasing makes a good evening great and a so-so one bad; advice lands only with someone who trusts you).

import { boardTiming, startCheckers } from '@lifesim/mod-activities';
import { money, romanceAllowed, type Game, type Id } from '@lifesim/engine';
import { learnResidentName, rematchGreeting, rememberEncounter, impression, MONEY, voiceOf, addStatsPaying } from '@lifesim/mod-core-life';
import type { StoryChoice, StoryCtx, StoryletDef } from '@lifesim/mod-story';
import { attachedTo } from './drift';
import { AXES, receptiveness, rollOutcome, type Outcome } from './index';

export type OutingKind = 'date' | 'hang-out';
/** How long each half of the time together takes (minutes). */
export const OUTING_MINUTES: Record<OutingKind, number> = { date: 45, 'hang-out': 30 };

const GENERIC_TOPICS = ['work', 'a film they saw', 'family', 'their plans for the summer', 'something that happened this week'];

/** Something `who` likes talking about, for the second choice point. */
export function outingTopic(game: Game, who: Id, r: number): string {
  const own = voiceOf(game, who)?.topics ?? [];
  const pool = own.length ? own : GENERIC_TOPICS;
  return pool[Math.floor(r * pool.length) % pool.length]!;
}

/** Keep `who` at `place` for the outing, unless they already have somewhere to be (a promised meeting). */
export function holdFor(game: Game, who: Id, place: Id, minutes: number): void {
  const appt = game.char(who).flags.appointment as { until: number } | undefined;
  if (appt && appt.until > game.world.time) return;
  game.setFlag(who, 'appointment', { place, from: game.world.time, until: game.world.time + minutes, together: true });
}

const num = (c: StoryCtx, k: string) => Number(c.vars[k] ?? 0);
const plus = (c: StoryCtx, k: string, by: number) => String(num(c, k) + by);
const npc = (c: StoryCtx) => c.with!;
const me = (c: StoryCtx) => c.actor.id;

/** Still together? (They might have been called away; then the moment has gone.) */
function together(c: StoryCtx): true | string {
  const them = c.game.world.characters[npc(c)];
  if (!them || them.location !== c.actor.location) return `${c.vars.Name ?? 'They'} ${c.vars.has ?? 'has'} gone.`;
  return true;
}

/** How it went, with what the choices added; then what it does to how they feel, said in a line. */
function finish(c: StoryCtx, kind: OutingKind, bonus: number, risky: boolean) {
  const g = c.game;
  const a = me(c);
  const t = npc(c);
  const base = receptiveness(g, g.char(t), c.actor) + 0.15 + (kind === 'date' ? impression(g, a, 'date') : 0);
  let outcome: Outcome = rollOutcome(g, Math.max(0.05, Math.min(0.95, base + num(c, 'bonus') + bonus)));
  // A tease: a good evening becomes a great one, a so-so one goes wrong.
  if (risky) outcome = outcome === 'good' ? 'great' : outcome === 'meh' ? 'bad' : outcome;
  const place = g.world.places[c.actor.location]?.name ?? 'there';
  if (kind === 'date') {
    g.relate(t, a, {
      [AXES.affection]: { great: 6, good: 4, meh: 1, bad: -3 }[outcome],
      [AXES.attraction]: { great: 4, good: 2, meh: 0, bad: -1 }[outcome],
      [AXES.familiarity]: 2,
      [AXES.tension]: outcome === 'bad' ? 5 : -2,
    });
    g.relate(a, t, { [AXES.affection]: outcome === 'bad' ? 0 : 3 });
    if (outcome === 'great') g.remember(t, [a], `A lovely evening with ${c.actor.name} at ${place}.`, { kind: 'date', salience: 5 });
    if (outcome === 'bad') g.remember(t, [a], `A date with ${c.actor.name} that went badly.`, { kind: 'date', salience: 4 });
  } else {
    const d: Record<string, number> = {
      [AXES.familiarity]: 3,
      [AXES.affection]: { great: 4, good: 3, meh: 1, bad: -2 }[outcome],
      [AXES.trust]: { great: 2, good: 1, meh: 0, bad: 0 }[outcome],
    };
    // Between single adults who get on, sometimes a spark (the engine keeps romantic axes at zero for minors anyway).
    if ((outcome === 'great' || outcome === 'good') && romanceAllowed(g.world, a, t) && !attachedTo(g, a) && !attachedTo(g, t))
      d[AXES.attraction] = outcome === 'great' ? 3 : 1;
    g.relate(t, a, d);
    g.relate(a, t, { [AXES.familiarity]: 3, [AXES.affection]: d[AXES.affection]! > 0 ? 2 : 0 });
    if (outcome === 'great') g.remember(t, [a], `Had a really good time with ${c.actor.name} at ${place}.`, { kind: 'hang-out', salience: 3 });
  }
  const key = `social.${kind}.${outcome === 'bad' ? 'bad' : outcome === 'meh' ? 'meh' : 'good'}`;
  return {
    text: g.text(key, { ...c.vars, place }),
    tone: outcome === 'bad' ? ('warn' as const) : kind === 'date' ? ('good' as const) : ('scene' as const),
    vars: { outcome },
  };
}

/** The second choice point: they get onto something they care about. */
function topicChoices(kind: OutingKind): StoryChoice[] {
  const minutes = OUTING_MINUTES[kind];
  const fun = kind === 'date' ? 9 : 5;
  return [
    {
      id: 'listen',
      label: 'Ask more about it',
      minutes,
      available: together,
      choose: (c) => {
        c.game.addStats(me(c), { 'need.social': 10, 'need.fun': fun - 2 });
        c.game.relate(npc(c), me(c), { [AXES.trust]: 3 });
        return finish(c, kind, 0.1, false);
      },
    },
    {
      id: 'tease',
      label: (c) => `Tease ${c.vars.them} about it`,
      minutes,
      available: together,
      choose: (c) => {
        c.game.addStats(me(c), { 'need.social': 8, 'need.fun': fun + 4 });
        return finish(c, kind, 0, true);
      },
    },
    kind === 'date'
      ? {
          id: 'own',
          label: 'Tell them something about you',
          minutes,
          available: together,
          fallback: true,
          choose: (c) => {
            c.game.addStats(me(c), { 'need.social': 10, 'need.fun': fun });
            c.game.relate(npc(c), me(c), { [AXES.familiarity]: 3 });
            c.game.relate(me(c), npc(c), { [AXES.trust]: 2 });
            return finish(c, kind, 0, false);
          },
        }
      : {
          id: 'advice',
          label: (c) => `Give ${c.vars.them} your advice`,
          minutes,
          available: together,
          fallback: true,
          choose: (c) => {
            c.game.addStats(me(c), { 'need.social': 8, 'need.fun': fun });
            // Advice from someone they trust is welcome; otherwise it's a lecture.
            const trusted = c.game.axis(npc(c), me(c), AXES.trust) >= 30;
            if (!trusted) c.game.relate(npc(c), me(c), { [AXES.tension]: 3 });
            return finish(c, kind, trusted ? 0.12 : -0.1, false);
          },
        },
  ];
}

const middle = (kind: OutingKind) => ({ text: (c: StoryCtx) => c.game.text(`social.${kind}.topic`, c.vars), choices: topicChoices(kind) });
const toMiddle = (vars: Record<string, string>) => ({ next: 'middle', vars });

export const DATE_STORY: StoryletDef = {
  id: 'social.date',
  title: (c) => `A date with ${c.vars.name}`,
  steps: {
    start: {
      text: (c) => c.game.text('social.date.open', c.vars),
      choices: [
        {
          id: 'share',
          label: 'Share something to eat',
          minutes: OUTING_MINUTES.date,
          available: together,
          choose: (c) => {
            c.game.addStats(me(c), { 'need.food': 15, 'need.fun': 8, 'need.social': 10 });
            c.game.relate(npc(c), me(c), { [AXES.affection]: 1 });
            return { text: c.game.text('social.date.share', c.vars), ...toMiddle({ bonus: plus(c, 'bonus', 0.05) }) };
          },
        },
        {
          id: 'ask',
          label: (c) => `Ask about ${c.vars.their} day`,
          minutes: OUTING_MINUTES.date,
          available: together,
          choose: (c) => {
            c.game.addStats(me(c), { 'need.fun': 5, 'need.social': 12 });
            c.game.relate(npc(c), me(c), { [AXES.trust]: 2 });
            // It helps most when their day was bad.
            const low = c.game.derived(npc(c), 'mood') < 45;
            return {
              text: c.game.text(low ? 'social.date.ask.low' : 'social.date.ask', c.vars),
              ...toMiddle({ bonus: plus(c, 'bonus', low ? 0.12 : 0.02) }),
            };
          },
        },
        {
          id: 'walk',
          label: 'Go for a walk instead',
          minutes: OUTING_MINUTES.date,
          available: together,
          fallback: true,
          choose: (c) => {
            c.game.addStats(me(c), { 'need.fun': 6, 'need.social': 8, 'skill.fitness': 0.3 });
            c.game.relate(npc(c), me(c), { [AXES.familiarity]: 2 });
            return { text: c.game.text('social.date.walk', c.vars), ...toMiddle({ bonus: plus(c, 'bonus', 0) }) };
          },
        },
      ],
    },
    middle: middle('date'),
  },
};

// A short café visit can happen before a friendship grows into a longer outing.
const coffeeBreak = { key: 'coffee', title: 'Share a coffee', minutes: 5, cost: 3, icon: '☕' };
const checkerBreak = { key: 'game', title: 'Play checkers', minutes: 5, cost: 0, icon: '▦' };
export const cafeActivities = [coffeeBreak, checkerBreak].map((a) => ({
  ...a,
  get label() {
    return a.cost ? `${a.title} · ${money(a.cost, { compact: true })}` : a.title;
  },
}));

function bookBreak(c: StoryCtx) {
  if (c.game.rel(me(c), npc(c)).flags.checkersRematch) c.game.setRelFlag(me(c), npc(c), 'checkersRematch', null);
  c.game.setRelFlag(me(c), npc(c), 'cafeBreakDay', Math.floor(c.game.world.time / 1440));
  holdFor(c.game, npc(c), c.actor.location, 12);
}

const checkers: StoryChoice = {
  id: checkerBreak.key,
  label: 'Quick game · free',
  minutes: checkerBreak.minutes,
  start: bookBreak,
  available: together,
  choose: (c) => {
    c.game.addStats(me(c), {
      'need.fun': 4,
      'need.social': 2,
      'attribute.intelligence': 0.04,
      'skill.checkers': c.game.content.stats.has('skill.checkers') ? 0.25 : 0,
    });
    const greeting = rematchGreeting(c.game, npc(c), 'checkers');
    rememberEncounter(c.game, npc(c), 'checkers');
    return { next: 'board', vars: { activity: 'game', greeting: greeting ? '“' + greeting + '” ' : '' } };
  },
};
export const cafeBoardChoice = {
  id: 'play-board',
  label: 'Play the board · free',
  minutes: boardTiming.checkers.setupMinutes,
  timeNote: boardTiming.checkers.timeNote,
  available: (c) => (c.game.content.actions.has('activities.checkers') ? together(c) : 'Checkers board is not available in this world.'),
  start: bookBreak,
  choose: (c) => {
    startCheckers(c.game, npc(c));
    return {};
  },
} satisfies StoryChoice;
function introduceOverBreak(next: 'cups' | 'board'): StoryChoice {
  return {
    id: 'introduce',
    label: 'Introduce yourself',
    available: (c) => !c.game.rel(me(c), npc(c)).flags.knowsName && together(c),
    choose: (c) => {
      learnResidentName(c.game, npc(c), true);
      return {
        text: '“I’m ' + c.actor.name.split(' ')[0] + ', by the way.” “' + c.game.char(npc(c)).name + '. Nice to meet you.”',
        next: next === 'cups' ? 'after-coffee-introduction' : 'after-game-introduction',
      };
    },
  };
}
const returnToDay: StoryChoice = { id: 'leave', label: 'Get back to your day', fallback: true, choose: () => ({}) };
export const CAFE_BREAK: StoryletDef = {
  id: 'social.cafe-break',
  title: 'A café break with {name}',
  illustration: 'companions',
  steps: {
    start: {
      text: 'There is time for a short break. {Name} pulls up a chair.',
      choices: [
        {
          id: coffeeBreak.key,
          label: () => `${coffeeBreak.title} · ${money(coffeeBreak.cost, { compact: true })}`,
          minutes: coffeeBreak.minutes,
          start: bookBreak,
          available: (c) =>
            c.game.stat(me(c), MONEY) < coffeeBreak.cost ? `You can't spare ${money(coffeeBreak.cost, { compact: true })}.` : together(c),
          choose: (c) => {
            addStatsPaying(
              c.game,
              me(c),
              { [MONEY]: -coffeeBreak.cost, 'need.energy': 3, 'need.social': 2 },
              { with: c.game.place(c.actor.location).name, category: 'going out', note: 'Coffee' },
            );
            rememberEncounter(c.game, npc(c), 'coffee');
            return { next: 'cups', vars: { activity: 'coffee' } };
          },
        },
        checkers,
        cafeBoardChoice,
        returnToDay,
      ],
    },
    invitation: { text: '{Name} pulls up a chair and sets out the checkers.', choices: [cafeBoardChoice, checkers, returnToDay] },
    cups: {
      text: 'The cups warm your hands. {Name} sets a small checkerboard beside the saucers.',
      choices: [introduceOverBreak('cups'), checkers, cafeBoardChoice, returnToDay],
    },
    board: {
      text: (c) => (c.vars.greeting ?? '') + 'A red checker hops across the board. {Name} waits to see your next move.',
      choices: [introduceOverBreak('board'), returnToDay],
    },
    'after-coffee-introduction': { text: 'There’s still time for a game.', choices: [checkers, cafeBoardChoice, returnToDay] },
    'after-game-introduction': { text: 'You put the checkers away together.', choices: [returnToDay] },
  },
};

export const HANG_OUT_STORY: StoryletDef = {
  id: 'social.hang-out',
  illustration: 'companions',
  title: (c) => `Time with ${c.vars.name}`,
  steps: {
    start: {
      text: (c) => c.game.text('social.hang-out.open', c.vars),
      choices: [
        {
          id: 'coffee',
          label: () => `Get a coffee together (${money(3, { compact: true })})`,
          minutes: OUTING_MINUTES['hang-out'],
          available: (c) => (c.game.stat(me(c), MONEY) < 3 ? `You can't spare ${money(3, { compact: true })}.` : together(c)),
          choose: (c) => {
            addStatsPaying(
              c.game,
              me(c),
              { [MONEY]: -3, 'need.energy': 6, 'need.fun': 5, 'need.social': 8 },
              { with: c.game.place(c.game.player.location).name, category: 'going out', note: 'Coffee' },
            );
            return { text: c.game.text('social.hang-out.coffee', c.vars), ...toMiddle({ activity: 'coffee', bonus: plus(c, 'bonus', 0.05) }) };
          },
        },
        {
          id: 'game',
          label: 'Play a game of something',
          minutes: OUTING_MINUTES['hang-out'],
          available: together,
          choose: (c) => {
            c.game.addStats(me(c), { 'need.fun': 12, 'need.social': 6 });
            // Competitive: closer if it goes well, a little prickly otherwise.
            c.game.relate(npc(c), me(c), { [AXES.familiarity]: 2, [AXES.tension]: 1 });
            return { text: c.game.text('social.hang-out.game', c.vars), ...toMiddle({ activity: 'game', bonus: plus(c, 'bonus', 0.03) }) };
          },
        },
        {
          id: 'talk',
          label: 'Just sit and talk',
          minutes: OUTING_MINUTES['hang-out'],
          available: together,
          fallback: true,
          choose: (c) => {
            c.game.addStats(me(c), { 'need.fun': 4, 'need.social': 12 });
            c.game.relate(npc(c), me(c), { [AXES.familiarity]: 3 });
            return { text: c.game.text('social.hang-out.talk', c.vars), ...toMiddle({ activity: 'talk', bonus: plus(c, 'bonus', 0) }) };
          },
        },
      ],
    },
    middle: middle('hang-out'),
  },
};

export const OUTING_TEXTS: Record<string, string[]> = {
  'social.date.open': [
    'You and {name} find a table at {place}. {Name} looks happy to be here.',
    '{Name} is already there when you arrive, and stands up to say hello.',
    'You meet {name} at {place}. For a moment neither of you knows what to say, then you both laugh.',
    '{Name} arrives a few minutes late, a little out of breath. "Sorry! Hi."',
    'At {place}, {name} has saved you a seat.',
  ],
  'social.date.share': [
    'You order something to share and fight politely over the last bite.',
    '{Name} insists you try {their} favourite thing on the menu. {They} {was} right.',
    'Two forks, one plate. It feels easy.',
    'You split something warm and messy, and {name} laughs at the state of your hands.',
    'You share a plate and swap halves halfway through.',
  ],
  'social.date.ask': [
    '{Name} tells you about {their} day: nothing dramatic, but {they} like{s} that you asked.',
    '"Honestly? Fine. Better now," {name} says, and means it.',
    '{Name} talks about {their} week, and you listen properly.',
    '"Oh, the usual," {name} says, then tells you all of it anyway.',
    '{Name} seems pleased to be asked. You hear about all of it.',
  ],
  'social.date.ask.low': [
    '{Name} hesitates, then lets it out: a rotten day. {They} look{s} lighter for saying it.',
    '"Do you really want to know? It was awful." {Name} tells you, and you can see it helps.',
    '{Name} sighs. "Thanks for asking. Really." The day comes out in a rush.',
    '{Name} admits it has been a hard one. You listen, and {their} shoulders drop.',
    '"Rough," {name} says, and then, because you wait, tells you why.',
  ],
  'social.date.walk': [
    'You walk instead, side by side, with no particular place to go.',
    '{Name} likes the idea. You wander the streets and talk about nothing much.',
    'A walk: cold air, slow steps, {name} close enough that your arms touch.',
    'You stroll for a while. It is easier to talk walking.',
    'You and {name} take the long way round everything.',
  ],
  'social.date.topic': [
    'Later, {name} gets onto {topic} and lights up.',
    '{Name} starts talking about {topic}. You can tell it matters to {them}.',
    'Somehow the evening turns to {topic}. {Name} has a lot to say.',
    '"Can I tell you about {topic}?" {name} asks, already telling you.',
    'The conversation wanders to {topic}, and {name} goes all animated.',
  ],
  'social.hang-out.open': [
    'You and {name} have an hour. What do you feel like?',
    '{Name} drops into the seat next to you. "So. What are we doing?"',
    'You and {name} meet up at {place}.',
    '"Free for a bit?" {name} asks. You are.',
    'You find {name} at {place}, and {they} make{s} room for you.',
  ],
  'social.hang-out.coffee': [
    'You get two coffees and find somewhere to sit.',
    '{Name} orders something complicated. You get the plain one.',
    'Coffee, warm hands, nowhere to be.',
    '{Name} beats you to paying, then lets you get the next round.',
    'Two coffees, one table, an easy silence.',
  ],
  'social.hang-out.game': [
    'Cards. {Name} is ruthless and enjoys it far too much.',
    'You play a game of something on {name}’s phone. {They} win{s}, and gloat{s}.',
    'A quick game turns into best of five. {Name} accuses you of cheating.',
    'You play, badly. {Name} plays worse. It is very funny.',
    'You find a game to play and get far too competitive about it.',
  ],
  'social.hang-out.talk': [
    'You sit and talk. Nothing much, which is the nice part.',
    'You and {name} talk about everything and nothing.',
    '{Name} catches you up on the gossip.',
    'An easy talk, the kind where you don’t notice the time.',
    'You just talk. It turns out you had a lot saved up.',
  ],
  'social.hang-out.topic': [
    'Then {name} brings up {topic}.',
    '{Name} gets onto {topic}, as {they} often do{es}.',
    'The talk drifts to {topic}. {Name} has opinions.',
    '"Oh, I meant to tell you about {topic}," {name} says.',
    '{Name} starts in on {topic}.',
  ],
};
