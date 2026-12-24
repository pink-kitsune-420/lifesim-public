// Promises the game can check (T-301): meet somewhere at a time, pay back a loan, help someone out. Each has a
// deadline; the engine settles it as kept or broken, and both sides remember. A broken promise stays "unsettled"
// between the two until they next talk, so the other person can bring it up.

import { MONEY, routineSpot, pay } from '@lifesim/mod-core-life';
import {
  dayOf,
  SLOTS,
  fmtDateTime,
  fmtClock,
  minuteOfDay,
  MINUTES_PER_DAY,
  money,
  WEEKDAYS,
  type ActionCtx,
  type Character,
  type Game,
  type Id,
  type Json,
  type ModApi,
  type World,
  isAway,
} from '@lifesim/engine';
import { addFact } from './gossip';
import { noteBeat } from './history';
import { AXES, isBusy, knows, noteTalk, receptiveness, rollOutcome } from './index';

export type PledgeKind = 'meet' | 'repay' | 'help';
export type PledgeStatus = 'open' | 'kept' | 'broken';

export interface Pledge {
  id: string;
  kind: PledgeKind;
  /** Who promised (the player, so far). */
  by: Id;
  /** Who it was promised to. */
  to: Id;
  made: number;
  /** After this it is broken (for a meeting: the end of the hour to turn up in). */
  due: number;
  place?: Id;
  /** A meeting's time. */
  at?: number;
  amount?: number;
  status: PledgeStatus;
  settled?: number;
  /** A broken promise they have since talked about. */
  aired?: boolean;
  /** Where the promiser was during a missed meeting, and who saw them there (T-304). */
  seen?: { place: Id; who: Id[] };
  /** The excuse given for a broken promise. */
  excuse?: 'forgot' | 'ill';
  /** The invitation this promise came from (T-404). */
  invite?: string;
}

/** How long to turn up for a meeting, and how long the other person stays. */
const GRACE = 60;
const STAY = 90;
const LOAN = 20;
const KEEP_SETTLED = 60;
/** A broken promise is on their mind for this long, or until they talk. */
const UNSETTLED_FOR = 7 * MINUTES_PER_DAY;
const INVITED = 0.35;

const listOf = (world: World): Pledge[] => (world.flags.promises as unknown as Pledge[] | undefined) ?? [];
const store = (world: World, list: Pledge[]) => {
  world.flags.promises = list as unknown as Json;
};

export const allPromises = (game: Game): Pledge[] => listOf(game.world);

/** Promises made by or to `who`: open ones, or all that are still on record. */
export function promisesOf(game: Game, who: Id, which: 'open' | 'all' = 'open'): Pledge[] {
  return allPromises(game).filter((p) => (p.by === who || p.to === who) && (which === 'all' || p.status === 'open'));
}

export const openBetween = (game: Game, by: Id, to: Id, kind: PledgeKind) =>
  allPromises(game).find((p) => p.by === by && p.to === to && p.kind === kind && p.status === 'open');

/** Broken promises `player` made to `npc` that they haven't talked about yet (recent ones only). */
export function unsettled(game: Game, npc: Id, player: Id): Pledge[] {
  const now = game.world.time;
  return allPromises(game).filter(
    (p) => p.by === player && p.to === npc && p.status === 'broken' && !p.aired && now - (p.settled ?? now) < UNSETTLED_FOR,
  );
}

/** They talked: what was unsettled has been brought up (or could have been). */
export function airPromises(game: Game, npc: Id, player: Id): void {
  for (const p of unsettled(game, npc, player)) game.emit('promise.aired', { id: p.id });
}

const placeName = (game: Game, id: Id | undefined) => (id && game.world.places[id]?.name) || 'the usual place';
const dayWord = (now: number, t: number) => {
  const d = dayOf(t) - dayOf(now);
  return d === 0 ? 'today' : d === 1 ? 'tomorrow' : d === -1 ? 'yesterday' : `on ${WEEKDAYS[dayOf(t) % 7]}`;
};
/** "on Tuesday at 16:00": a fixed wording for records (memories outlive "tomorrow"). */
export const onDay = (t: number) => `on ${WEEKDAYS[dayOf(t) % 7]} at ${fmtClock(minuteOfDay(t))}`;

/**
 * What a promise was, in words. By default as told to the person it was made to ("meet you at Riverside Park on
 * Tuesday at 16:00", "pay you back the €20 they borrowed"); pass `they: 'you', you: 'them'` for the promiser's side.
 */
export function describePledge(game: Game, p: Pledge, they = 'they', you = 'you'): string {
  switch (p.kind) {
    case 'meet':
      return `meet ${you} at ${placeName(game, p.place)} ${onDay(p.at!)}`;
    case 'repay':
      return `pay ${you} back the ${money(p.amount ?? LOAN, { compact: true })} ${they} borrowed, by ${WEEKDAYS[dayOf(p.due) % 7]}`;
    case 'help':
      return `help ${you} out with something, by ${WEEKDAYS[dayOf(p.due) % 7]}`;
  }
}

/** The next full hour (between 9:00 and 21:00), `days` from now. */
function meetTime(now: number, days: number): number {
  const hour = Math.min(21, Math.max(9, Math.floor(minuteOfDay(now) / 60) + 1));
  return (dayOf(now) + days) * MINUTES_PER_DAY + hour * 60;
}

const name = (ctx: ActionCtx) => ctx.game.displayName(ctx.actor.id, ctx.target!.id);
const npcTarget = (ctx: ActionCtx) => !!ctx.target && !ctx.target.isPlayer && !ctx.target.activity;
/** Promises are for people who know you a bit: hidden before that, so a new acquaintance's list stays short. */
const FAMILIAR = 20;
const familiar = (ctx: ActionCtx) =>
  npcTarget(ctx) && knows(ctx.game, ctx.actor.id, ctx.target!.id) && ctx.game.axis(ctx.target!.id, ctx.actor.id, AXES.familiarity) >= FAMILIAR;
const agrees = (ctx: ActionCtx, bonus = 0) => {
  const outcome = rollOutcome(ctx.game, receptiveness(ctx.game, ctx.target!, ctx.actor) + bonus + (ctx.invited ? INVITED : 0));
  return outcome === 'great' || outcome === 'good';
};

/** Make a promise (the other person holds the appointment for a meeting). */
export function makePledge(game: Game, p: Omit<Pledge, 'id' | 'made' | 'status'>): Pledge {
  const pledge: Pledge = { ...p, id: `${p.kind}:${p.by}:${p.to}:${game.world.time}`, made: game.world.time, status: 'open' };
  game.emit('promise.make', { promise: pledge });
  if (p.kind === 'meet') game.setFlag(p.to, 'appointment', { place: p.place!, from: p.at! - 15, until: p.at! + STAY });
  return pledge;
}

const KEPT: Record<PledgeKind, (who: string, v: Record<string, string>, place: string) => [mine: string, theirs: string]> = {
  meet: (who, v, place) => [`${who} came to meet me at ${place}, as ${v.they} promised.`, `Met NPC at ${place}, as I promised.`],
  repay: (who, v) => [
    `${who} paid back the ${money(LOAN, { compact: true })} I lent ${v.them}.`,
    `Paid NPC back the ${money(LOAN, { compact: true })} I borrowed.`,
  ],
  help: (who) => [`${who} helped me out, as promised.`, `Helped NPC out, as I promised.`],
};
const BROKEN: Record<PledgeKind, (who: string, v: Record<string, string>, place: string, p: Pledge) => [mine: string, theirs: string]> = {
  meet: (who, _v, place, p) => [
    `${who} promised to meet me at ${place} ${onDay(p.at!)} and never came.`,
    `I promised to meet NPC at ${place} ${onDay(p.at!)} and didn't go.`,
  ],
  repay: (who, _v, _place, p) => [
    `${who} borrowed ${money(p.amount ?? LOAN, { compact: true })} from me and didn't pay it back by ${WEEKDAYS[dayOf(p.due) % 7]}.`,
    `I borrowed ${money(p.amount ?? LOAN, { compact: true })} from NPC and didn't pay it back in time.`,
  ],
  help: (who) => [`${who} offered to help me out and never did.`, `I offered to help NPC out and never did.`],
};

/** Settle a promise once: memories on both sides, and what it does to how they see the promiser. */
function settle(game: Game, p: Pledge, status: 'kept' | 'broken'): void {
  if (p.status !== 'open') return;
  game.emit('promise.settle', { id: p.id, status });
  noteBeat(game, p.by, p.to, status === 'broken' ? 'promise-broken' : p.kind === 'help' ? 'helped' : 'promise-kept', {
    place: p.place,
    by: p.by,
    pledge: { ...p, status },
  });
  const by = game.char(p.by);
  const to = game.char(p.to);
  const place = placeName(game, p.place);
  const v = game.vars(by.id);
  if (status === 'kept') {
    game.relate(to.id, by.id, { [AXES.trust]: 5, [AXES.affection]: 3 });
    const [mine, theirs] = KEPT[p.kind](by.name, v, place);
    game.remember(to.id, [by.id], mine, { kind: 'promise-kept', salience: 4 });
    game.remember(by.id, [to.id], theirs.replace('NPC', to.name), { kind: 'promise-kept', salience: 4 });
  } else {
    game.relate(to.id, by.id, { [AXES.trust]: -8, [AXES.tension]: 6, [AXES.affection]: -3 });
    const [mine, theirs] = BROKEN[p.kind](by.name, v, place, p);
    game.remember(to.id, [by.id], mine, { kind: 'promise-broken', salience: 7 });
    game.remember(by.id, [to.id], theirs.replace('NPC', to.name), { kind: 'promise-broken', salience: 5 });
    // Something that happened, which they can tell others about (T-303).
    if (p.kind === 'meet')
      addFact(game, { id: `stood-up:${p.id}`, about: [by.id, to.id], text: `${by.name} stood ${to.name} up at ${place}.`, kind: 'event', juicy: 3 }, [
        to.id,
      ]);
    const seen = allPromises(game).find((x) => x.id === p.id)?.seen;
    if (p.kind === 'meet' && seen?.who.length)
      addFact(
        game,
        {
          id: `seen:${p.id}`,
          about: [by.id],
          text: `${by.name} was at ${placeName(game, seen.place)} ${onDay(p.at!)}.`,
          kind: 'event',
          juicy: 2,
          topic: `whereabouts:${by.id}:${p.at}`,
        },
        seen.who,
      );
    // They don't wait around after being stood up.
    if (p.kind === 'meet' && to.flags.appointment) game.setFlag(to.id, 'appointment', null);
    if (by.isPlayer) game.narrate(game.text(`social.promise.broken.${p.kind}`, { ...game.vars(to.id), place }), 'warn');
  }
}

export function registerPromises(api: ModApi): void {
  api.panel({
    id: 'social.next-pledge',
    slot: SLOTS.commitments,
    render(g, { viewer }) {
      const p = promisesOf(g, viewer)
        .filter((p) => p.by === viewer)
        .sort((a, b) => (a.at ?? a.due) - (b.at ?? b.due))[0];
      if (!p) return null;
      const at = p.at ?? p.due;
      return {
        title: 'Next commitment',
        dueAt: at,
        blocks: [{ type: 'text', text: fmtDateTime(at) + ' · ' + describePledge(g, p, 'you', g.displayName(viewer, p.to)) }],
      };
    },
  });
  api.event<{ promise: Pledge }>({
    id: 'promise.make',
    reduce(world, d) {
      store(world, [...listOf(world), structuredClone(d.promise)]);
    },
  });
  api.event<{ id: string; status: PledgeStatus }>({
    id: 'promise.settle',
    reduce(world, d) {
      const list = listOf(world).map((p) => (p.id === d.id ? { ...p, status: d.status, settled: world.time } : p));
      // Keep every open promise and the most recent settled ones.
      const settled = list.filter((p) => p.status !== 'open');
      const drop = new Set(settled.slice(0, Math.max(0, settled.length - KEEP_SETTLED)).map((p) => p.id));
      store(
        world,
        list.filter((p) => !drop.has(p.id)),
      );
    },
  });
  api.event<{ id: string; place: Id; who: Id[] }>({
    id: 'promise.seen',
    reduce(world, d) {
      store(
        world,
        listOf(world).map((p) =>
          p.id === d.id ? { ...p, seen: { place: p.seen?.place ?? d.place, who: [...new Set([...(p.seen?.who ?? []), ...d.who])] } } : p,
        ),
      );
    },
  });
  api.event<{ id: string; excuse: 'forgot' | 'ill' }>({
    id: 'promise.excuse',
    reduce(world, d) {
      store(
        world,
        listOf(world).map((p) => (p.id === d.id ? { ...p, excuse: d.excuse } : p)),
      );
    },
  });
  api.event<{ id: string }>({
    id: 'promise.aired',
    reduce(world, d) {
      store(
        world,
        listOf(world).map((p) => (p.id === d.id ? { ...p, aired: true } : p)),
      );
    },
  });

  // A promise can't be kept, or broken, by someone who isn't playing: it waits for as long as they were gone.
  api.event<{ who: Id; by: number }>({
    id: 'promise.wait',
    noise: true,
    reduce(world, d) {
      store(
        world,
        listOf(world).map((p) =>
          p.status === 'open' && (p.by === d.who || p.to === d.who)
            ? { ...p, due: p.due + d.by, ...(p.at === undefined ? {} : { at: p.at + d.by }) }
            : p,
        ),
      );
    },
  });
  api.on('seat.away', (ev, game) => {
    const { who, away } = ev.data as { who: Id; away: boolean };
    const since = game.char(who).flags.awaySince as number | undefined;
    if (away) return game.setFlag(who, 'awaySince', game.world.time);
    if (since === undefined) return;
    game.setFlag(who, 'awaySince', null);
    // Whole days, so that a meeting stays at its hour.
    const by = Math.ceil((game.world.time - since) / MINUTES_PER_DAY) * MINUTES_PER_DAY;
    if (by && promisesOf(game, who).length) game.emit('promise.wait', { who, by });
  });

  // Deadlines and meetings, checked every quarter hour.
  api.system({
    id: 'social.promises',
    every: 15,
    run(game) {
      const t = game.world.time;
      const step = (p: Pledge) => {
        if (p.kind === 'meet') {
          const by = game.char(p.by);
          const to = game.char(p.to);
          // Somewhere else during the meeting: whoever is there sees them (T-304).
          if (t >= p.at! && t <= p.at! + GRACE && by.location !== p.place && !game.world.places[by.location]?.hidden) {
            const who = game
              .presentAt(by.location)
              .filter((c) => !c.isPlayer && c.id !== by.id && c.id !== to.id && !p.seen?.who.includes(c.id))
              .map((c) => c.id);
            if (who.length) game.emit('promise.seen', { id: p.id, place: by.location, who });
          }
          if (t >= p.at! && t <= p.at! + GRACE && by.location === p.place && to.location === p.place) {
            settle(game, p, 'kept');
            if (by.isPlayer) game.narrate(game.text('social.promise.met', { ...game.vars(to.id), place: placeName(game, p.place) }), 'good');
          } else if (t > p.at! + GRACE) settle(game, p, 'broken');
        } else if (t > p.due) settle(game, p, 'broken');
      };
      for (const p of allPromises(game))
        if (p.status === 'open' && !isAway(game.world, p.by) && !isAway(game.world, p.to)) game.as(p.by, () => step(p));
      // Appointments end on their own.
      for (const c of Object.values(game.world.characters)) {
        const a = c.flags.appointment as { until: number } | undefined;
        if (a && t >= a.until) game.setFlag(c.id, 'appointment', null);
      }
    },
  });

  api.action({
    id: 'social.promise-meet',
    label: 'Promise to meet',
    category: 'Social',
    target: 'character',
    visible: (ctx) => familiar(ctx) && ctx.place.public,
    variants(ctx) {
      const now = ctx.world.time;
      return [1, 2].map((d) => {
        const at = meetTime(now, d);
        return { key: `d${d}`, label: `Promise to meet ${name(ctx)} here ${dayWord(now, at)} at ${fmtClock(minuteOfDay(at))}`, data: { at } };
      });
    },
    offer: (ctx) => {
      const at = (ctx.variant!.data as { at: number }).at;
      return `meet up here again ${dayWord(ctx.world.time, at)} at ${fmtClock(minuteOfDay(at))}`;
    },
    available(ctx) {
      const g = ctx.game;
      const t = ctx.target!;
      const at = (ctx.variant!.data as { at: number }).at;
      if (openBetween(g, ctx.actor.id, t.id, 'meet')) return 'You already have plans to meet.';
      if (routineSpot(t, at)?.busy) return `${g.vars(t.id).They} will be working then.`;
      return true;
    },
    minutes: 2,
    perform(ctx) {
      // Face to face: it's a talk (B-003).
      noteTalk(ctx.game, ctx.target!.id, ctx.actor.id);
      const g = ctx.game;
      const t = ctx.target!;
      const at = (ctx.variant!.data as { at: number }).at;
      const place = ctx.place.name;
      const when = `${dayWord(g.world.time, at)} at ${fmtClock(minuteOfDay(at))}`;
      const v = { ...g.vars(t.id), name: name(ctx), place, when, When: when.charAt(0).toUpperCase() + when.slice(1) };
      if (!agrees(ctx, 0.15)) {
        g.narrate(g.text('social.promise.meet.no', v), 'warn');
        return;
      }
      makePledge(g, { kind: 'meet', by: ctx.actor.id, to: t.id, place: ctx.place.id, at, due: at + GRACE });
      g.narrate(g.text('social.promise.meet.yes', v), 'good');
      g.remember(t.id, [ctx.actor.id], `Agreed to meet ${ctx.actor.name} at ${place} ${onDay(at)}.`, { kind: 'plan', salience: 3 });
      g.remember(ctx.actor.id, [t.id], `Promised to meet ${t.name} at ${place} ${onDay(at)}.`, { kind: 'plan', salience: 3 });
    },
  });

  api.action({
    id: 'social.borrow',
    label: (ctx) => `Ask ${name(ctx)} to lend you ${money(LOAN, { compact: true })}`,
    category: 'Social',
    target: 'character',
    visible: (ctx) => familiar(ctx) && !openBetween(ctx.game, ctx.actor.id, ctx.target!.id, 'repay'),
    available(ctx) {
      const g = ctx.game;
      const t = ctx.target!.id;
      const asked = g.rel(t, ctx.actor.id).flags.loanAsked as number | undefined;
      if (asked !== undefined && g.world.time - asked < 2 * MINUTES_PER_DAY) return 'You asked recently.';
      if (g.axis(t, ctx.actor.id, AXES.trust) < 20) return "They don't trust you enough for that.";
      return true;
    },
    minutes: 5,
    perform(ctx) {
      // Face to face: it's a talk (B-003).
      noteTalk(ctx.game, ctx.target!.id, ctx.actor.id);
      const g = ctx.game;
      const a = ctx.actor.id;
      const t = ctx.target!;
      const v = { ...g.vars(t.id), name: name(ctx), amount: money(LOAN, { compact: true }) };
      g.setRelFlag(t.id, a, 'loanAsked', g.world.time);
      if (!agrees(ctx, (g.axis(t.id, a, AXES.trust) - 20) / 200)) {
        g.relate(t.id, a, { [AXES.tension]: 2 });
        g.narrate(g.text('social.borrow.no', v), 'warn');
        return;
      }
      pay(g, a, LOAN, { with: t.name, category: 'gifts and favours', note: 'Borrowed' });
      const due = g.world.time + 7 * MINUTES_PER_DAY;
      makePledge(g, { kind: 'repay', by: a, to: t.id, amount: LOAN, due });
      g.narrate(g.text('social.borrow.yes', v), 'good');
      g.remember(
        t.id,
        [a],
        `Lent ${ctx.actor.name} ${money(LOAN, { compact: true })}; ${g.vars(a).they} promised to pay it back by ${WEEKDAYS[dayOf(due) % 7]}.`,
        {
          kind: 'plan',
          salience: 4,
        },
      );
      g.remember(a, [t.id], `Borrowed ${money(LOAN, { compact: true })} from ${t.name}; promised to pay it back within a week.`, {
        kind: 'plan',
        salience: 4,
      });
    },
  });

  api.action({
    id: 'social.repay',
    label: (ctx) => `Pay ${name(ctx)} back ${money(openBetween(ctx.game, ctx.actor.id, ctx.target!.id, 'repay')?.amount ?? LOAN, { compact: true })}`,
    category: 'Social',
    target: 'character',
    visible: (ctx) => npcTarget(ctx) && !!openBetween(ctx.game, ctx.actor.id, ctx.target!.id, 'repay'),
    available(ctx) {
      const p = openBetween(ctx.game, ctx.actor.id, ctx.target!.id, 'repay')!;
      return ctx.game.stat(ctx.actor.id, MONEY) >= p.amount! ? true : `You need ${money(p.amount!, { compact: true })}.`;
    },
    minutes: 2,
    perform(ctx) {
      // Face to face: it's a talk (B-003).
      noteTalk(ctx.game, ctx.target!.id, ctx.actor.id);
      const g = ctx.game;
      const p = openBetween(g, ctx.actor.id, ctx.target!.id, 'repay')!;
      pay(g, ctx.actor.id, -p.amount!, { with: ctx.target!.name, category: 'gifts and favours', note: 'Paid back' });
      settle(g, p, 'kept');
      g.narrate(g.text('social.repay', { ...g.vars(ctx.target!.id), name: name(ctx), amount: money(p.amount!, { compact: true }) }), 'good');
    },
  });

  api.action({
    id: 'social.offer-help',
    label: (ctx) => `Offer to help ${name(ctx)} out this week`,
    offer: 'ask for a hand with something this week',
    category: 'Social',
    target: 'character',
    visible: (ctx) => familiar(ctx) && !openBetween(ctx.game, ctx.actor.id, ctx.target!.id, 'help'),
    minutes: 2,
    perform(ctx) {
      // Face to face: it's a talk (B-003).
      noteTalk(ctx.game, ctx.target!.id, ctx.actor.id);
      const g = ctx.game;
      const a = ctx.actor.id;
      const t = ctx.target!;
      const v = { ...g.vars(t.id), name: name(ctx) };
      if (!agrees(ctx, 0.2)) {
        g.narrate(g.text('social.offer-help.no', v), 'info');
        return;
      }
      makePledge(g, { kind: 'help', by: a, to: t.id, due: g.world.time + 3 * MINUTES_PER_DAY });
      g.narrate(g.text('social.offer-help.yes', v), 'good');
      g.remember(t.id, [a], `${ctx.actor.name} offered to help me out this week.`, { kind: 'plan', salience: 3 });
      g.remember(a, [t.id], `Offered to help ${t.name} out this week.`, { kind: 'plan', salience: 3 });
    },
  });

  api.action({
    id: 'social.help',
    label: (ctx) => `Help ${name(ctx)} out`,
    category: 'Social',
    target: 'character',
    visible: (ctx) => npcTarget(ctx) && !!openBetween(ctx.game, ctx.actor.id, ctx.target!.id, 'help'),
    available(ctx) {
      if (isBusy(ctx.target! as Character, ctx.world.time))
        return `${ctx.game.vars(ctx.target!.id).They} ${ctx.game.vars(ctx.target!.id).is} working; not now.`;
      return true;
    },
    minutes: 120,
    start(ctx) {
      // Showing up before the deadline keeps the promise even if the work takes us past it.
      const pledge = openBetween(ctx.game, ctx.actor.id, ctx.target!.id, 'help');
      if (pledge) settle(ctx.game, pledge, 'kept');
    },
    perform(ctx) {
      // Face to face: it's a talk (B-003).
      noteTalk(ctx.game, ctx.target!.id, ctx.actor.id);
      const g = ctx.game;
      const t = ctx.target!;
      g.relate(t.id, ctx.actor.id, { [AXES.familiarity]: 3 });
      g.narrate(g.text('social.help', { ...g.vars(t.id), name: name(ctx) }), 'good');
    },
  });

  api.text('social.promise.meet.yes', [
    '"{When}? Sure. See you here."',
    '{Name} nods. "{When}, here. Don\'t forget."',
    '"Deal. {When}."',
    '{Name} smiles. "{When}, then. I\'ll be here."',
    '"Good. {When}. I\'ll hold you to it."',
  ]);
  api.text('social.promise.meet.no', [
    '"I can\'t promise that, sorry."',
    '{Name} hesitates. "Let\'s see how the week goes."',
    '"I\'m not sure I\'ll be free."',
    '{Name} shakes {their} head. "Probably not, sorry."',
    '"Let\'s not make plans just yet."',
  ]);
  api.text('social.promise.met', [
    '{Name} is here, as agreed.',
    'There is {name}, right on time.',
    '{Name} waves you over. "You came!"',
    '{Name} is already waiting.',
    'You spot {name} straight away.',
  ]);
  api.text('social.promise.broken.meet', [
    'You were supposed to meet {name} at {place}. Too late now.',
    'You never made it to {place} to meet {name}.',
    "{Name} waited at {place}. You weren't there.",
    'The time to meet {name} at {place} has come and gone.',
    'You missed {name} at {place}.',
  ]);
  api.text('social.promise.broken.repay', [
    "You didn't pay {name} back in time.",
    'The money you owe {name} is overdue.',
    'You promised to pay {name} back by now.',
    '{Name} is still waiting for that money.',
    "You haven't paid {name} back.",
  ]);
  api.text('social.promise.broken.help', [
    'You never helped {name} out, as you offered.',
    "You offered to help {name} and didn't.",
    '{Name} had to manage without the help you promised.',
    'The help you promised {name} never came.',
    "You let {name} down: no help, as you'd offered.",
  ]);
  api.text('social.borrow.yes', [
    '{Name} hands you {amount}. "Pay me back next week, okay?"',
    '"Fine. {amount}. Next week."',
    '{Name} counts out {amount}. "Don\'t make me ask for it."',
    '"Okay, {amount}. Just this once."',
    '{Name} hands it over: {amount}. "Next week?"',
  ]);
  api.text('social.borrow.no', [
    '"Sorry, I\'m a bit short myself."',
    '{Name} winces. "I\'d rather not lend money."',
    '"I can\'t, sorry. Money\'s tight."',
    '{Name} shakes {their} head. "Not money. Anything else."',
    '"I don\'t lend. Nothing personal."',
  ]);
  api.text('social.repay', [
    'You hand {name} {amount}. "Thanks. I appreciate it."',
    '{Name} pockets the {amount}. "We\'re square."',
    '"Oh, thank you. I\'d nearly forgotten." {Name} takes the {amount}.',
    'You pay {name} the {amount}. {Name} looks relieved.',
    '{amount}, back where it belongs. "Thanks," {name} says.',
  ]);
  api.text('social.offer-help.yes', [
    '"Really? That would be great, actually."',
    '{Name} brightens. "I might take you up on that."',
    '"Could you? I\'d really appreciate it."',
    '{Name} looks surprised, then grateful. "Yes, please."',
    '"You\'d do that? Then yes."',
  ]);
  api.text('social.offer-help.no', [
    '"That\'s kind, but I\'m fine."',
    '"Thanks. I\'ve got it covered."',
    '"I\'ll manage, honestly."',
    '{Name} waves it off. "It\'s fine."',
    '"Kind of you, but no."',
  ]);
  api.text('social.help', [
    'You spend a couple of hours helping {name}: carrying, sorting, holding things steady.',
    'You help {name} out for a couple of hours. {They} {is} visibly relieved.',
    'You give {name} a hand for a couple of hours. It goes faster with two.',
    'A couple of hours helping {name}. {They} keep{s} thanking you.',
    'You and {name} get it done together.',
  ]);
}
