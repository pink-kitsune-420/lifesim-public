// Relationship stages (T-603): stranger, acquaintance, friend, close friend, dating, partner, living together.
// Friendships grow on their own from how someone feels about you; romance is asked for, one step at a time, and
// only ever between adults (the engine's age guard filters every Romance action). Each stage has its own actions and
// its own expectations: a partner you never see starts to wonder, and in the end ends it.

import { MINUTES_PER_DAY, money, romanceAllowed, SLOTS, type ActionCtx, type Game, type Id, type ModApi } from '@lifesim/engine';
import { impression, pay } from '@lifesim/mod-core-life';
import { boardTiming } from '@lifesim/mod-activities';
import { contactOf, phoneText } from '@lifesim/mod-phone';
import { attachedTo } from './drift';
import { AXES, isBusy, knows, noteTalk, receptiveness, rollOutcome } from './index';
import { startStory, type StoryletDef } from '@lifesim/mod-story';
import {
  cafeBoardChoice,
  CAFE_BREAK,
  DATE_STORY,
  HANG_OUT_STORY,
  holdFor,
  OUTING_MINUTES,
  OUTING_TEXTS,
  outingTopic,
  type OutingKind,
} from './outings';

/** Start a date or a hang-out with `who`, where the player is: they stay for it. */
function startOuting(game: Game, kind: OutingKind, who: Id): void {
  const place = game.world.places[game.player.location];
  holdFor(game, who, game.player.location, 2 * OUTING_MINUTES[kind] + 15);
  startStory(game, `social.${kind}`, { with: who, vars: { place: place?.name ?? 'there', topic: outingTopic(game, who, game.rng.next()) } });
}

export type Stage = 'stranger' | 'acquaintance' | 'friend' | 'close-friend' | 'dating' | 'partner' | 'living-together';
export const STAGES: Stage[] = ['stranger', 'acquaintance', 'friend', 'close-friend', 'dating', 'partner', 'living-together'];
/** Saved on both sides as the relation flag `dating`. */
export interface Dating {
  since: number;
  dates: number;
  lastDate?: number;
}

const DAY = MINUTES_PER_DAY;
const FRIEND = { familiarity: 40, affection: 35 };
const CLOSE = { familiarity: 60, affection: 60, trust: 30 };
const DRIFT_APART = 15;
const DATE_COST = 15;
const DATE_TAGS = ['cafe', 'bar', 'park'];
/** How long each stage goes without contact (talk or text) and without a date before it hurts. */
const EXPECT: Partial<Record<Stage, { talk?: number; date?: number }>> = {
  'close-friend': { talk: 14 },
  dating: { talk: 4, date: 10 },
  partner: { talk: 3, date: 14 },
  'living-together': { date: 21 },
};
const BREAK_AFFECTION = 25;
const BREAK_TENSION = 60;

export function stageOf(game: Game, me: Id, them: Id): Stage {
  const f = game.rel(me, them).flags;
  if (f.partner === true) return f.livesWith === true ? 'living-together' : 'partner';
  if (f.dating) return 'dating';
  if (f.closeFriend === true) return 'close-friend';
  if (f.friends === true) return 'friend';
  if (f.knowsName === true) return 'acquaintance';
  return 'stranger';
}
const atLeast = (s: Stage, min: Stage) => STAGES.indexOf(s) >= STAGES.indexOf(min);
const datingOf = (game: Game, a: Id, b: Id) => game.rel(a, b).flags.dating as unknown as Dating | undefined;

function setBoth(game: Game, a: Id, b: Id, key: string, value: unknown): void {
  game.setRelFlag(a, b, key, value as never);
  game.setRelFlag(b, a, key, value as never);
}

/** Moving in with the player: the NPC's home changes (and the old one is remembered for if it ends). */
export function moveIn(game: Game, who: Id, home: Id): void {
  game.emit('social.move-in', { who, home });
}
/** Back to where they lived before. */
export function moveOut(game: Game, who: Id): void {
  if (game.char(who).flags.prevHome === undefined) return;
  game.emit('social.move-out', { who });
}

/** It's over: back to knowing each other, with some hurt. `by` is who ended it. */
export function endRelationship(game: Game, player: Id, npc: Id, by: Id, why: string): void {
  const living = game.rel(player, npc).flags.livesWith === true;
  for (const k of ['dating', 'partner', 'partnerSince', 'livesWith', 'friends', 'closeFriend', 'neglectWarned']) setBoth(game, player, npc, k, null);
  if (living) moveOut(game, npc);
  const other = game.char(npc);
  const me = game.char(player);
  if (by === player) {
    game.relate(npc, player, { [AXES.affection]: -20, [AXES.tension]: 25, [AXES.trust]: -10 });
    game.relate(player, npc, { [AXES.tension]: 10 });
    game.narrate(
      `You tell ${other.name} it's over. ${other.name} doesn't say much.${living ? ` ${game.vars(npc).They} pack${other.pronouns === 'they' ? '' : 's'} a bag and goes.` : ''}`,
      'bad',
    );
    game.remember(player, [npc], `I broke up with ${other.name}.`, { kind: 'bond:breakup', salience: 7 });
    game.remember(npc, [player], `${me.name} broke up with me.`, { kind: 'bond:breakup', salience: 8 });
  } else {
    game.relate(player, npc, { [AXES.tension]: 10 });
    game.narrate(`${other.name} ends it. "${why}"${living ? ` ${game.vars(npc).They} move${other.pronouns === 'they' ? '' : 's'} out.` : ''}`, 'bad');
    game.remember(player, [npc], `${other.name} broke up with me.`, { kind: 'bond:breakup', salience: 8 });
    game.remember(npc, [player], `I ended it with ${me.name}: ${why.toLowerCase()}`, { kind: 'bond:breakup', salience: 7 });
  }
}

export { holdFor };

export function cafeBreakAvailable(c: ActionCtx): true | string {
  return !c.game.isOpen(c.place)
    ? 'The café is closed.'
    : c.game.rel(c.actor.id, c.target!.id).flags.cafeBreakDay === Math.floor(c.world.time / MINUTES_PER_DAY)
      ? "You've already taken a break together today."
      : true;
}
export function reserveCafeBreak(c: ActionCtx) {
  const who = c.target!.id;
  c.game.setRelFlag(c.actor.id, who, 'cafeBreakDay', Math.floor(c.world.time / MINUTES_PER_DAY));
  holdFor(c.game, who, c.actor.location, 12);
}

const cafeChoices = CAFE_BREAK.steps.start!.choices.filter((ch) => !ch.fallback);
export { cafeActivities } from './outings';
const cafeContext = (c: ActionCtx) => ({ game: c.game, actor: c.actor, with: c.target!.id, vars: c.game.vars(c.target!.id) });
export function cafeActivityAvailable(c: ActionCtx, kind = c.variant?.key) {
  if (kind === 'game' && c.game.rel(c.actor.id, c.target!.id).flags.checkersRematch && c.game.isOpen(c.place)) return true;
  const ready = cafeBreakAvailable(c);
  if (ready !== true) return ready;
  return cafeChoices.find((ch) => ch.id === kind)?.available?.(cafeContext(c)) ?? true;
}
export function shareCafeActivity(c: ActionCtx) {
  if (c.variant?.key === 'game' && c.game.content.actions.has('activities.checkers')) {
    startStory(c.game, CAFE_BREAK.id, { with: c.target!.id, step: 'invitation' });
    return;
  }
  const result = cafeChoices.find((ch) => ch.id === c.variant?.key)?.choose(cafeContext(c));
  if (result?.next) startStory(c.game, CAFE_BREAK.id, { with: c.target!.id, step: result.next, vars: result.vars });
}

export function registerStages(api: ModApi): void {
  // Dates and hang-outs are scenes (T-1103).
  const stories = api.registry<StoryletDef>('storylets');
  stories.add(DATE_STORY);
  stories.add(HANG_OUT_STORY);
  stories.add(CAFE_BREAK);
  api.action({
    id: 'social.checkers-board',
    label: 'Set up checkers',
    category: 'Games',
    target: 'character',
    explicitTarget: true,
    minutes: boardTiming.checkers.setupMinutes,
    timeNote: boardTiming.checkers.timeNote,
    visible: (c) =>
      !!(
        c.actor.isPlayer &&
        c.target &&
        !c.target.activity &&
        !c.world.flags.story &&
        !c.world.flags.talk &&
        c.place.tags.includes('cafe') &&
        c.game.content.actions.has('activities.checkers')
      ),
    available: (c) => cafeActivityAvailable(c, 'game'),
    start: (c) => cafeBoardChoice.start(cafeContext(c)),
    perform(c) {
      cafeBoardChoice.choose(cafeContext(c));
    },
  });
  api.action({
    id: 'social.cafe-break',
    label: (c) => 'Take a café break with ' + c.game.displayName(c.actor.id, c.target!.id),
    category: 'Social',
    priority: 40,
    target: 'character',
    minutes: 0,
    visible: (c) => !!c.target && !c.target.isPlayer && !c.target.activity && c.game.place(c.actor.location).tags.includes('cafe'),
    available: cafeBreakAvailable,
    perform: (c) => {
      const who = c.target!.id;
      startStory(c.game, CAFE_BREAK.id, { with: who });
    },
  });
  for (const [k, v] of Object.entries(OUTING_TEXTS)) api.text(k, v);
  // World option (T-701): a world without romance for the player. Residents' own couples still form.
  api.worldOption({
    id: 'social.romance',
    label: 'Romance',
    type: 'boolean',
    default: true,
    description: 'Asking people out, dating, moving in together. Off: friendships only.',
  });
  api.gate({
    id: 'social.romance-off',
    check: (ctx, option) => (option.category === 'Romance' && !ctx.game.option<boolean>('social.romance') ? 'Romance is off in this world.' : true),
  });
  api.event<{ who: Id; home: Id }>({
    id: 'social.move-in',
    reduce(world, d) {
      const c = world.characters[d.who]!;
      if (c.homeId !== undefined && c.flags.prevHome === undefined) c.flags.prevHome = c.homeId;
      c.homeId = d.home;
    },
  });
  api.event<{ who: Id }>({
    id: 'social.move-out',
    reduce(world, d) {
      const c = world.characters[d.who]!;
      if (typeof c.flags.prevHome === 'string') c.homeId = c.flags.prevHome;
      delete c.flags.prevHome;
    },
  });

  // Friendships, each hour: they grow from how someone feels about you, and fade the same way.
  api.system({
    id: 'social.stages',
    each: 'player',
    every: 60,
    run(game) {
      const p = game.world.playerId;
      for (const id of Object.keys(game.world.relations[p] ?? {})) {
        const other = game.world.characters[id];
        if (!other || other.isPlayer || !knows(game, p, id) || !game.rel(id, p).flags.knowsName) continue;
        const ax = (a: string) => game.axis(id, p, a);
        const stage = stageOf(game, p, id);
        if (stage === 'acquaintance' && ax(AXES.familiarity) >= FRIEND.familiarity && ax(AXES.affection) >= FRIEND.affection) {
          setBoth(game, p, id, 'friends', true);
          game.narrate(`You and ${other.name} are friends now.`, 'good');
          game.remember(p, [id], `${other.name} and I have become friends.`, { kind: 'bond:friends', salience: 5 });
          game.remember(id, [p], `${game.player.name} and I have become friends.`, { kind: 'bond:friends', salience: 4 });
        } else if (
          stage === 'friend' &&
          ax(AXES.familiarity) >= CLOSE.familiarity &&
          ax(AXES.affection) >= CLOSE.affection &&
          ax(AXES.trust) >= CLOSE.trust
        ) {
          setBoth(game, p, id, 'closeFriend', true);
          game.narrate(`${other.name} is one of your closest friends now.`, 'good');
          game.remember(p, [id], `${other.name} is one of my closest friends.`, { kind: 'bond:close', salience: 6 });
          game.remember(id, [p], `${game.player.name} is one of my closest friends.`, { kind: 'bond:close', salience: 5 });
        } else if ((stage === 'friend' || stage === 'close-friend') && ax(AXES.affection) < DRIFT_APART) {
          setBoth(game, p, id, 'friends', null);
          setBoth(game, p, id, 'closeFriend', null);
          game.narrate(`You and ${other.name} have drifted apart.`, 'warn');
          game.remember(p, [id], `${other.name} and I drifted apart.`, { kind: 'bond:drift', salience: 4 });
        }
      }
    },
  });

  // Expectations, each morning: partners expect to hear from you and to see you; close friends to hear now and then.
  api.system({
    id: 'social.expectations',
    each: 'player',
    every: DAY,
    offset: 300,
    run(game) {
      const p = game.world.playerId;
      const now = game.world.time;
      for (const id of Object.keys(game.world.relations[p] ?? {})) {
        const other = game.world.characters[id];
        if (!other || other.isPlayer) continue;
        const stage = stageOf(game, p, id);
        const want = EXPECT[stage];
        if (!want) continue;
        const flags = game.rel(p, id).flags;
        const dating = datingOf(game, p, id);
        const since = dating?.since ?? 0;
        const lastTalk = Math.max((flags.lastTalk as number | undefined) ?? since, since);
        const lastDate = Math.max(dating?.lastDate ?? since, since);
        const talkLate = want.talk !== undefined && now - lastTalk > want.talk * DAY;
        const dateLate = want.date !== undefined && now - lastDate > want.date * DAY;
        if (!talkLate && !dateLate) {
          if (flags.neglectWarned !== undefined) setBoth(game, p, id, 'neglectWarned', null);
          continue;
        }
        game.relate(id, p, { [AXES.affection]: stage === 'close-friend' ? -1 : -2, [AXES.tension]: 2 });
        if (flags.neglectWarned === undefined) {
          setBoth(game, p, id, 'neglectWarned', now);
          const line = talkLate ? "Haven't heard from you in days. Everything okay?" : "We haven't seen each other properly in ages.";
          game.narrate(`A text from ${other.name}: "${line}"`, 'warn');
          phoneText(game, contactOf(game, id), false, line);
        }
        if (atLeast(stage, 'dating') && (game.axis(id, p, AXES.affection) < BREAK_AFFECTION || game.axis(id, p, AXES.tension) >= BREAK_TENSION))
          endRelationship(
            game,
            p,
            id,
            id,
            talkLate ? "I never hear from you. I don't think you want this." : "We never see each other. This isn't working.",
          );
      }
    },
  });

  const npcHere = (ctx: ActionCtx) => !!ctx.target && !ctx.target.isPlayer && !ctx.target.activity && knows(ctx.game, ctx.actor.id, ctx.target.id);
  const stage = (ctx: ActionCtx) => stageOf(ctx.game, ctx.actor.id, ctx.target!.id);
  const name = (ctx: ActionCtx) => ctx.game.displayName(ctx.actor.id, ctx.target!.id);
  const working = (ctx: ActionCtx) => (isBusy(ctx.target!, ctx.world.time) ? `${name(ctx)} is working.` : null);
  const recently = (ctx: ActionCtx, key: string, days: number) => {
    const t = ctx.game.rel(ctx.target!.id, ctx.actor.id).flags[key] as number | undefined;
    return t !== undefined && ctx.world.time - t < days * DAY;
  };

  // ---- friends ----
  api.action({
    id: 'social.hang-out',
    label: (ctx) => `Hang out with ${name(ctx)}`,
    category: 'Social',
    target: 'character',
    visible: (ctx) => npcHere(ctx) && atLeast(stage(ctx), 'friend'),
    available(ctx) {
      if (working(ctx)) return working(ctx)!;
      if (recently(ctx, 'hungOut', 0.5)) return "You've just spent time together.";
      if (ctx.game.stat(ctx.actor.id, 'need.energy') < 15) return 'Too tired.';
      return true;
    },
    totalMinutes: 2 * OUTING_MINUTES['hang-out'],
    minutes: 0,
    perform(ctx) {
      const g = ctx.game;
      const t = ctx.target!;
      noteTalk(g, t.id, ctx.actor.id);
      g.setRelFlag(t.id, ctx.actor.id, 'hungOut', g.world.time);
      startOuting(g, 'hang-out', t.id);
    },
  });
  api.text('social.hang-out.good', [
    'An hour goes by without either of you noticing. {Name} laughs at something you say until {their} eyes water.',
    'You and {name} talk about nothing much, and it is exactly what you needed.',
    'You and {name} lose an hour to stories and bad jokes.',
    'Time with {name} goes by fast and leaves you lighter.',
    '{Name} tells you something that makes you both laugh for ages.',
  ]);
  api.text('social.hang-out.meh', [
    '{Name} is a bit distracted today, but it is nice to see {them}.',
    'A quiet hour with {name}. Nothing special, nothing wrong.',
    'A bit of chat, a bit of quiet. An ordinary hour with {name}.',
    "{Name} checks {their} phone a few times. Still, it's company.",
    "It's fine. Not your best hour with {name}, not your worst.",
  ]);
  api.text('social.hang-out.bad', [
    'Something you say lands wrong, and {name} goes quiet for the rest of the hour.',
    '{Name} is in a mood, and the hour drags.',
    "You and {name} can't find anything to talk about.",
    '{Name} leaves early, with a short goodbye.',
    "It goes badly. {Name} seems relieved when it's over.",
  ]);

  api.action({
    id: 'social.confide',
    label: (ctx) => `Confide in ${name(ctx)}`,
    category: 'Social',
    target: 'character',
    visible: (ctx) => npcHere(ctx) && atLeast(stage(ctx), 'friend'),
    available(ctx) {
      if (working(ctx)) return working(ctx)!;
      if (recently(ctx, 'confided', 3)) return 'You talked about it the other day.';
      return true;
    },
    minutes: 30,
    perform(ctx) {
      const g = ctx.game;
      const a = ctx.actor.id;
      const t = ctx.target!;
      noteTalk(g, t.id, a);
      g.setRelFlag(t.id, a, 'confided', g.world.time);
      const outcome = rollOutcome(g, receptiveness(g, t, ctx.actor) + 0.2);
      const good = outcome === 'great' || outcome === 'good';
      g.relate(t.id, a, { [AXES.trust]: good ? 6 : 2, [AXES.affection]: good ? 2 : 0, [AXES.familiarity]: 2 });
      g.relate(a, t.id, { [AXES.trust]: good ? 4 : 1 });
      g.addStats(a, { 'need.social': 10 });
      g.narrate(
        good
          ? `You tell ${t.name.split(' ')[0]} what has been on your mind. ${g.vars(t.id).They} listen${t.pronouns === 'they' ? '' : 's'} properly, and it helps.`
          : `You try to explain what's on your mind. ${t.name.split(' ')[0]} means well, but doesn't quite get it.`,
        'scene',
      );
    },
  });

  api.action({
    id: 'social.lean-on',
    label: (ctx) => `Lean on ${name(ctx)} (you're having a hard time)`,
    category: 'Social',
    target: 'character',
    visible: (ctx) => npcHere(ctx) && atLeast(stage(ctx), 'close-friend'),
    available(ctx) {
      if (ctx.game.derived(ctx.actor.id, 'mood') >= 50) return "You're doing all right.";
      if (recently(ctx, 'leanedOn', 3)) return `${name(ctx)} was there for you only the other day.`;
      return true;
    },
    minutes: 60,
    perform(ctx) {
      const g = ctx.game;
      noteTalk(g, ctx.target!.id, ctx.actor.id);
      g.setRelFlag(ctx.target!.id, ctx.actor.id, 'leanedOn', g.world.time);
      g.addStats(ctx.actor.id, { 'need.fun': 15, 'need.social': 25 });
      g.relate(ctx.target!.id, ctx.actor.id, { [AXES.trust]: 3 });
      g.narrate(`${ctx.target!.name.split(' ')[0]} drops everything and stays until you feel human again.`, 'good');
    },
  });

  // ---- romance (category Romance: the engine never offers these with anyone under 18) ----
  api.action({
    id: 'social.ask-out',
    label: (ctx) => `Ask ${name(ctx)} out`,
    category: 'Romance',
    romantic: true,
    target: 'character',
    visible: (ctx) => npcHere(ctx) && ['acquaintance', 'friend', 'close-friend'].includes(stage(ctx)),
    available(ctx) {
      const g = ctx.game;
      const [a, t] = [ctx.actor.id, ctx.target!.id];
      const mine = attachedTo(g, a);
      if (mine && mine !== t) return "You're already seeing someone.";
      const theirs = attachedTo(g, t);
      if (theirs && theirs !== a) return `${name(ctx)} is seeing someone.`;
      if (recently(ctx, 'askedOut', 5)) return 'You asked recently.';
      if (g.axis(t, a, AXES.familiarity) < 30 || g.axis(t, a, AXES.affection) < 30) return 'Too soon. Get to know them first.';
      if (g.axis(t, a, AXES.attraction) < 25) return "They don't see you that way.";
      return true;
    },
    minutes: 5,
    perform(ctx) {
      const g = ctx.game;
      const a = ctx.actor.id;
      const t = ctx.target!;
      const p = receptiveness(g, t, ctx.actor) + g.axis(t.id, a, AXES.attraction) / 150 + impression(g, a, 'date');
      const outcome = rollOutcome(g, p);
      g.setRelFlag(t.id, a, 'askedOut', g.world.time);
      noteTalk(g, t.id, a);
      if (outcome === 'great' || outcome === 'good') {
        setBoth(g, a, t.id, 'dating', { since: g.world.time, dates: 0 } satisfies Dating);
        g.narrate(`${t.name.split(' ')[0]} goes a little pink. "I'd like that." You're seeing each other.`, 'good');
        g.remember(a, [t.id], `Asked ${t.name} out. ${g.vars(t.id).They} said yes.`, { kind: 'bond:dating', salience: 7 });
        g.remember(t.id, [a], `${ctx.actor.name} asked me out, and I said yes.`, { kind: 'bond:dating', salience: 7 });
      } else {
        g.relate(t.id, a, { [AXES.tension]: 3 });
        g.narrate(`${t.name.split(' ')[0]} hesitates. "I like you, but not like that. Sorry."`, 'warn');
        g.remember(a, [t.id], `Asked ${t.name} out. It was a no.`, { kind: 'rejected', salience: 5 });
      }
    },
  });

  api.action({
    id: 'social.date',
    label: (ctx) => `Go on a date with ${name(ctx)}${ctx.place.tags.includes('park') ? '' : ` (${money(DATE_COST)})`}`,
    category: 'Romance',
    romantic: true,
    totalMinutes: 2 * OUTING_MINUTES.date,
    target: 'character',
    visible: (ctx) => npcHere(ctx) && atLeast(stage(ctx), 'dating') && DATE_TAGS.some((tag) => ctx.place.tags.includes(tag)),
    available(ctx) {
      const g = ctx.game;
      if (working(ctx)) return working(ctx)!;
      const last = datingOf(g, ctx.actor.id, ctx.target!.id)?.lastDate;
      if (last !== undefined && g.world.time - last < DAY / 2) return "You've just been on a date.";
      if (!ctx.place.tags.includes('park') && g.stat(ctx.actor.id, 'money') < DATE_COST) return "You can't afford it.";
      if (g.stat(ctx.actor.id, 'need.energy') < 15) return 'Too tired.';
      return true;
    },
    minutes: 0,
    perform(ctx) {
      const g = ctx.game;
      const a = ctx.actor.id;
      const t = ctx.target!;
      if (!ctx.place.tags.includes('park')) pay(g, a, -DATE_COST, { with: ctx.place.name, category: 'going out', note: 'Date' });
      noteTalk(g, t.id, a);
      const d = datingOf(g, a, t.id) ?? { since: g.world.time, dates: 0 };
      setBoth(g, a, t.id, 'dating', { ...d, dates: d.dates + 1, lastDate: g.world.time } satisfies Dating);
      startOuting(g, 'date', t.id);
    },
  });
  api.text('social.date.good', [
    'You lose track of time with {name}. When you finally look up, {place} is nearly empty.',
    '{Name} tells you a story about {their} family you suspect not many people have heard. You walk the long way back.',
    'Laughing with {name} at {place}, you forget about everything else.',
    "{Name} reaches over and steals a bite from your plate. It's the best evening in a while.",
    'You and {name} talk until {place} starts stacking chairs.',
  ]);
  api.text('social.date.meh', [
    'A nice enough time with {name}, though you both seem tired.',
    'Conversation with {name} comes in fits and starts tonight.',
    "{Name} is quieter than usual. Still, it's good to be out.",
    'A pleasant, unremarkable evening at {place}.',
    'The conversation stalls a few times, but {name} smiles when you part.',
  ]);
  api.text('social.date.bad', [
    "You and {name} end up bickering about something that doesn't matter. It ends early.",
    '{Name} keeps checking the time. You call it a night early.',
    "Something's off between you and {name} tonight.",
    "An argument starts over nothing at {place} and doesn't really end.",
    "It's awkward from start to finish. {Name} goes home early.",
  ]);

  api.action({
    id: 'social.ask-partner',
    label: (ctx) => `Ask ${name(ctx)} to make it official`,
    category: 'Romance',
    romantic: true,
    target: 'character',
    visible: (ctx) => npcHere(ctx) && stage(ctx) === 'dating',
    available(ctx) {
      const g = ctx.game;
      const d = datingOf(g, ctx.actor.id, ctx.target!.id)!;
      if (d.dates < 3) return 'Go on a few more dates first.';
      if (g.world.time - d.since < 10 * DAY) return 'Give it time. You only started seeing each other recently.';
      if (recently(ctx, 'askedPartner', 5)) return 'You asked recently.';
      if (g.axis(ctx.target!.id, ctx.actor.id, AXES.affection) < 65) return `${name(ctx)} isn't sure about you yet.`;
      return true;
    },
    minutes: 10,
    perform(ctx) {
      const g = ctx.game;
      const a = ctx.actor.id;
      const t = ctx.target!;
      noteTalk(g, t.id, a);
      g.setRelFlag(t.id, a, 'askedPartner', g.world.time);
      const outcome = rollOutcome(g, receptiveness(g, t, ctx.actor) + 0.25);
      if (outcome === 'great' || outcome === 'good') {
        setBoth(g, a, t.id, 'partner', true);
        setBoth(g, a, t.id, 'partnerSince', g.world.time);
        g.narrate(`"I thought you'd never ask," ${t.name.split(' ')[0]} says. You're together, properly.`, 'good');
        g.remember(a, [t.id], `${t.name} and I are together now.`, { kind: 'bond:couple', salience: 8 });
        g.remember(t.id, [a], `${ctx.actor.name} and I are together now.`, { kind: 'bond:couple', salience: 8 });
      } else {
        g.narrate(`${t.name.split(' ')[0]} squeezes your hand. "Can we not label it yet?"`, 'warn');
      }
    },
  });

  api.action({
    id: 'social.ask-move-in',
    label: (ctx) => `Ask ${name(ctx)} to move in with you`,
    category: 'Romance',
    romantic: true,
    target: 'character',
    visible: (ctx) => npcHere(ctx) && stage(ctx) === 'partner',
    available(ctx) {
      const g = ctx.game;
      const since = (g.rel(ctx.actor.id, ctx.target!.id).flags.partnerSince as number | undefined) ?? g.world.time;
      if (g.world.time - since < 14 * DAY) return 'Give it time. You have only just got together.';
      const home = ctx.actor.homeId ? g.world.places[ctx.actor.homeId] : undefined;
      if (!home || !home.tags.includes('home') || home.tags.includes('dorm')) return "You'd need a place of your own.";
      if (recently(ctx, 'askedMoveIn', 7)) return 'You asked recently.';
      if (g.axis(ctx.target!.id, ctx.actor.id, AXES.affection) < 75) return `${name(ctx)} isn't ready for that.`;
      return true;
    },
    minutes: 15,
    perform(ctx) {
      const g = ctx.game;
      const a = ctx.actor.id;
      const t = ctx.target!;
      noteTalk(g, t.id, a);
      g.setRelFlag(t.id, a, 'askedMoveIn', g.world.time);
      const outcome = rollOutcome(g, receptiveness(g, t, ctx.actor) + 0.3);
      if (outcome === 'great' || outcome === 'good') {
        moveIn(g, t.id, ctx.actor.homeId!);
        setBoth(g, a, t.id, 'livesWith', true);
        g.narrate(`${t.name.split(' ')[0]} says yes before you've finished asking. By the weekend there are two toothbrushes.`, 'good');
        g.remember(a, [t.id], `${t.name} moved in with me.`, { kind: 'bond:moved-in', salience: 8 });
        g.remember(t.id, [a], `Moved in with ${ctx.actor.name}.`, { kind: 'bond:moved-in', salience: 8 });
      } else {
        g.narrate(`"I love you," ${t.name.split(' ')[0]} says. "I just need my own space a while longer."`, 'warn');
      }
    },
  });

  api.action({
    id: 'social.break-up',
    label: (ctx) => `Break up with ${name(ctx)}`,
    category: 'Social',
    target: 'character',
    visible: (ctx) => npcHere(ctx) && atLeast(stage(ctx), 'dating'),
    minutes: 20,
    perform: (ctx) => endRelationship(ctx.game, ctx.actor.id, ctx.target!.id, ctx.actor.id, ''),
  });

  api.panel({
    id: 'social.stage',
    slot: SLOTS.person,
    order: 5,
    render(game, ctx) {
      const id = ctx.subject;
      if (!id) return null;
      const s = stageOf(game, ctx.viewer, id);
      const d = datingOf(game, ctx.viewer, id);
      const since = game.rel(ctx.viewer, id).flags.partnerSince as number | undefined;
      const days = since !== undefined ? Math.floor((game.world.time - since) / DAY) : 0;
      const text = {
        stranger: null,
        acquaintance: null,
        friend: 'Friends',
        'close-friend': 'Close friends',
        dating: `Dating: ${d?.dates ?? 0} date${d?.dates === 1 ? '' : 's'} so far`,
        partner: `Partners for ${days} day${days === 1 ? '' : 's'}`,
        'living-together': 'Living together',
      }[s];
      return text ? { blocks: [{ type: 'text', text, strong: true }] } : null;
    },
  });
}
