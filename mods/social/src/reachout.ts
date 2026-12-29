// Residents reach out (T-404): friends with your number text you and invite you to where they'll be anyway;
// neighbours knock on the door. Accepting an invitation is a promise (T-301), so missing it counts, and someone you
// stood up stops inviting you for a while.

import {
  dayOf,
  fmtClock,
  minuteOfDay,
  MINUTES_PER_DAY,
  Rng,
  routineAt,
  WEEKDAYS,
  type Character,
  type Game,
  type Id,
  type Json,
  type ModApi,
  type World,
} from '@lifesim/engine';
import { stayingPut } from '@lifesim/mod-core-life';
import { contactOf, phoneText } from '@lifesim/mod-phone';
import { AXES, isAsleepHours, noteTalk } from './index';
import { allPromises, makePledge } from './promises';

export interface Invite {
  id: string;
  from: Id;
  place: Id;
  at: number;
  made: number;
  status: 'pending' | 'accepted' | 'declined' | 'expired';
}

const PAUSE = 14 * MINUTES_PER_DAY;
const GAP = 4 * MINUTES_PER_DAY;
const KNOCK_STAY = 45;
const KNOCK_GAP = 3 * MINUTES_PER_DAY;

const listOf = (world: World) => (world.flags.invites as unknown as Invite[] | undefined) ?? [];
export const invitesOf = (game: Game, which: 'pending' | 'all' = 'pending'): Invite[] =>
  listOf(game.world).filter((i) => which === 'all' || i.status === 'pending');

/** Dice that depend only on the world seed, the hour and the person: the shared stream is left alone. */
function roll(game: Game, who: Id, salt: string): number {
  const s = `${game.world.seed}|${game.world.time}|${who}|${salt}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return Rng.fromSeed(h >>> 0).next();
}

/** Their next free time somewhere they like to be (a non-busy routine block away from home), 20 h to 7 days out. */
function nextLeisure(game: Game, c: Character): { place: Id; at: number } | null {
  const now = game.world.time;
  const first = Math.ceil((now + 20 * 60) / 60) * 60;
  for (let t = first; t <= now + 7 * MINUTES_PER_DAY; t += 60) {
    const b = routineAt(c, t);
    // The whole meeting hour must be theirs.
    const after = routineAt(c, t + 59);
    if (!b || b.busy || b.at === c.homeId || game.world.places[b.at]?.hidden || after?.at !== b.at) continue;
    return { place: b.at, at: t };
  }
  return null;
}

const when = (t: number) => `${WEEKDAYS[dayOf(t) % 7]} at ${fmtClock(minuteOfDay(t))}`;
function inviteLine(game: Game, place: Id, at: number): string {
  const p = game.world.places[place]!;
  const tags = p.tags;
  const key = tags.includes('bar') ? 'bar' : tags.includes('park') ? 'park' : tags.includes('cafe') ? 'cafe' : 'any';
  return game.text(`social.invite.${key}`, { place: p.name, when: when(at) });
}

export function registerReachOut(api: ModApi): void {
  api.event<{ invite: Invite }>({
    id: 'invite.add',
    reduce(world, d) {
      world.flags.invites = [...listOf(world), d.invite].slice(-40) as unknown as Json;
    },
  });
  api.event<{ id: string; status: Invite['status'] }>({
    id: 'invite.answer',
    reduce(world, d) {
      world.flags.invites = listOf(world).map((i) => (i.id === d.id ? { ...i, status: d.status } : i)) as unknown as Json;
    },
  });

  // A broken promise that came from an invitation: they stop inviting you for two weeks.
  api.on('promise.settle', (ev, game) => {
    if (ev.data.status !== 'broken') return;
    const p = allPromises(game).find((x) => x.id === ev.data.id);
    if (!p?.invite) return;
    game.setRelFlag(p.to, p.by, 'invitePause', game.world.time + PAUSE);
  });

  api.system({
    id: 'social.reach-out',
    each: 'player',
    every: 60,
    run(game) {
      const now = game.world.time;
      const player = game.player;
      const hour = Math.floor(minuteOfDay(now) / 60);
      // Unanswered invitations lapse when the time comes.
      for (const i of invitesOf(game, 'pending')) {
        if (i.at > now) continue;
        game.emit('invite.answer', { id: i.id, status: 'expired' });
        game.relate(i.from, player.id, { [AXES.affection]: -2 });
        game.remember(i.from, [player.id], `${player.name} never answered when I invited them to ${game.world.places[i.place]?.name ?? 'meet'}.`, {
          kind: 'invite',
          salience: 3,
        });
      }
      if (hour < 9 || hour >= 21) return;
      for (const c of Object.values(game.world.characters)) {
        if (c.isPlayer || !c.routine || c.activity || stayingPut(c, now)) continue;
        const rel = game.rel(c.id, player.id);
        const aff = game.axis(c.id, player.id, AXES.affection);
        if (!rel.flags.knowsName || game.axis(c.id, player.id, AXES.familiarity) < 25 || aff < 20) continue;
        if (c.location === player.location) continue;
        const pauseUntil = (rel.flags.invitePause as number | undefined) ?? 0;
        const last = (rel.flags.lastInvite as number | undefined) ?? -Infinity;
        const pending = invitesOf(game, 'pending').some((i) => i.from === c.id);

        // A knock on the door: neighbours, in the evening, while the player is home.
        const home = game.world.places[player.homeId ?? ''];
        const theirHome = game.world.places[c.homeId ?? ''];
        if (
          home &&
          player.location === home.id &&
          theirHome?.district === home.district &&
          hour >= 17 &&
          aff >= 30 &&
          c.location === c.homeId &&
          !routineAt(c, now)?.busy &&
          now - ((rel.flags.lastKnock as number | undefined) ?? -Infinity) >= KNOCK_GAP &&
          roll(game, c.id, 'knock') < 0.04
        ) {
          game.setRelFlag(c.id, player.id, 'lastKnock', now);
          game.setFlag(c.id, 'appointment', { place: home.id, from: now, until: now + KNOCK_STAY });
          game.emit('move', { who: c.id, to: home.id });
          game.narrate(game.text('social.knock', { ...game.vars(c.id), name: game.displayName(player.id, c.id) }), 'scene');
          game.remember(c.id, [player.id], `Dropped in on ${player.name} at home.`, { kind: 'visit', salience: 3 });
          noteTalk(game, c.id, player.id);
          continue;
        }
        if (!rel.flags.hasNumber || isAsleepHours(now)) continue;

        // An invitation to somewhere they'll be anyway.
        if (!pending && now >= pauseUntil && now - last >= GAP && roll(game, c.id, 'invite') < 0.02 * (aff / 40)) {
          const spot = nextLeisure(game, c);
          if (spot) {
            const invite: Invite = { id: `invite:${c.id}:${now}`, from: c.id, place: spot.place, at: spot.at, made: now, status: 'pending' };
            game.emit('invite.add', { invite });
            game.setRelFlag(c.id, player.id, 'lastInvite', now);
            const line = inviteLine(game, spot.place, spot.at);
            game.narrate(`${game.displayName(player.id, c.id)} texts: “${line}”`, 'scene');
            phoneText(game, contactOf(game, c.id), false, line);
            continue;
          }
        }
        // Or just a text.
        if (roll(game, c.id, 'text') < 0.012 * (aff / 40)) {
          const line = game.text('social.reach-out.text', game.vars(c.id));
          game.narrate(`${game.displayName(player.id, c.id)} texts: “${line}”`, 'scene');
          phoneText(game, contactOf(game, c.id), false, line);
          game.relate(c.id, player.id, { [AXES.familiarity]: 1 });
          game.setRelFlag(c.id, player.id, 'lastTalk', now);
          game.setRelFlag(player.id, c.id, 'lastTalk', now);
        }
      }
    },
  });

  const label = (game: Game, i: Invite) =>
    `${game.displayName(game.world.playerId, i.from)}'s invitation: ${game.world.places[i.place]?.name ?? '?'}, ${when(i.at)}`;
  api.action({
    id: 'social.invite-accept',
    label: 'Accept',
    category: 'Phone',
    variants: (ctx) => invitesOf(ctx.game, 'pending').map((i) => ({ key: i.id, label: `Accept ${label(ctx.game, i)}` })),
    minutes: 2,
    perform(ctx) {
      const g = ctx.game;
      const i = invitesOf(g, 'pending').find((x) => x.id === ctx.variant!.key)!;
      g.emit('invite.answer', { id: i.id, status: 'accepted' });
      makePledge(g, { kind: 'meet', by: ctx.actor.id, to: i.from, place: i.place, at: i.at, due: i.at + 60, invite: i.id });
      g.relate(i.from, ctx.actor.id, { [AXES.affection]: 1 });
      g.narrate(g.text('social.invite.accepted', { ...g.vars(i.from), name: g.displayName(ctx.actor.id, i.from) }), 'good');
    },
  });
  api.action({
    id: 'social.invite-decline',
    label: 'Decline',
    category: 'Phone',
    variants: (ctx) => invitesOf(ctx.game, 'pending').map((i) => ({ key: i.id, label: `Decline ${label(ctx.game, i)}` })),
    minutes: 2,
    perform(ctx) {
      const g = ctx.game;
      const i = invitesOf(g, 'pending').find((x) => x.id === ctx.variant!.key)!;
      g.emit('invite.answer', { id: i.id, status: 'declined' });
      g.relate(i.from, ctx.actor.id, { [AXES.affection]: -1 });
      g.narrate(g.text('social.invite.declined', { ...g.vars(i.from), name: g.displayName(ctx.actor.id, i.from) }), 'info');
    },
  });

  api.text('social.invite.bar', [
    'Drinks at {place} on {when}? A few of us will be there.',
    '{place}, {when}? First round is on me.',
    'Pint at {place}, {when}? Go on.',
    '{place}, {when}. Come and have a drink.',
    'A few of us are at {place} on {when}. You in?',
  ]);
  api.text('social.invite.park', [
    "I'll be in {place} on {when}. Come by?",
    '{place} on {when}, if the weather holds. Join me?',
    'Walk in {place} on {when}? Fresh air for both of us.',
    "Fancy {place} on {when}? I'll bring snacks.",
    "{place}, {when}. Let's sit in the sun if there is any.",
  ]);
  api.text('social.invite.cafe', [
    'Coffee at {place}, {when}?',
    'Meet me at {place} on {when}? I need the company.',
    '{place} on {when}? My treat.',
    'Fancy a coffee? {place}, {when}.',
    "I'll be at {place} on {when}, if you want company.",
  ]);
  api.text('social.invite.any', [
    "I'll be at {place} on {when}. Want to meet there?",
    'Meet me at {place}, {when}?',
    '{place}, {when}. Come say hi.',
    "I'm going to {place} on {when}. Join me?",
    'Want to meet at {place} on {when}?',
  ]);
  api.text('social.invite.accepted', [
    "{Name} sends back a row of exclamation marks. It's a date, of the friendly kind.",
    '"Great! See you there," {name} replies.',
    '"Yes! Wouldn\'t miss it," {name} replies.',
    '{Name} replies with a thumbs-up and a smiley.',
    '"Count me in."',
  ]);
  api.text('social.invite.declined', [
    '"No worries, next time!" {name} replies.',
    '{Name} sends a sad face, then: "Next time."',
    '"Can\'t this time, sorry!" {name} replies.',
    '{Name} replies: "Busy then. Another day?"',
    '"Ah, I\'d love to, but no."',
  ]);
  api.text('social.reach-out.text', [
    'How are you settling in?',
    'Saw a dog in a raincoat today and thought you should know.',
    "What's the best thing that happened to you this week?",
    'Long day. Tell me something good.',
    'Is it just me or has this week been about a year long?',
  ]);
  api.text('social.knock', [
    'There\'s a knock at the door. It\'s {name}, holding a plate of something homemade. "I was passing. Well, I live here. Can I come in?"',
    'A knock at the door: {name}, with two mugs of tea. "I made too much."',
    'Knock knock. {Name} is at the door. "Bored. Fancy company?"',
    'It\'s {name} at the door, with biscuits. "Thought you might want these."',
    '{Name} knocks and leans in the doorway. "Am I interrupting?"',
  ]);
}
