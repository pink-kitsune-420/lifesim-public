// NPCs come over (T-902): a resident with a reason walks up to the player and opens the conversation, speaking first.
// The reason comes from the records (a visit they came for, a broken promise, a want, a friend not seen today, a
// stranger who keeps seeing you around). The system only marks the approach; an `auto` action opens the dialog as
// soon as the player is free, so the model (if any) can voice the first line in `prepare`, and the written line is
// the fallback.

import { isResident, nobodyComesUpTo } from '@lifesim/mod-core-life';
import {
  AXES,
  diceFor,
  isBusy,
  knows,
  line,
  noteBeat,
  noteTalk,
  unsettled,
  wantsOf,
  wantText,
  watchingFrom,
  type WantDef,
} from '@lifesim/mod-social';
import { MINUTES_PER_DAY, SLOTS, type ActionCtx, type Game, type Id, type Json, type ModApi, type World } from '@lifesim/engine';
import { activeTalk, asVoiced, npcLine, sayLine, settleOffer, voice, writtenSuggestions } from './talk';

export type ApproachReason = 'visit' | 'unsettled' | 'want' | 'friend' | 'hello' | 'stranger';

export interface Approach {
  who: Id;
  reason: ApproachReason;
  at: number;
  /** The want they come about (reason 'want'). */
  want?: string;
}

/** The `tag` on the narrated "comes over" line. */
export const APPROACH = 'approach';
/** An approach the player doesn't get to (busy, or they leave) lapses after this long. */
const STAYS = 60;
/** At most one approach in this long, by anyone. */
const GAP = 2 * 60;
/** The same person comes over at most this often. */
const PERSON_GAP = 8 * 60;
/** A want is brought up at most this often. */
const WANT_GAP = 3 * MINUTES_PER_DAY;

const stateOf = (world: World) => world.flags.approach as unknown as Approach | undefined;
export const approachOf = (game: Game): Approach | undefined => stateOf(game.world);
const lastApproach = (world: World) => (world.flags['approach.last'] as number | undefined) ?? -Infinity;

/** Why `npc` would come over to the player right now, with how likely that is this quarter hour. */
export function reasonFor(game: Game, npc: Id): { reason: ApproachReason; p: number; want?: WantDef } | null {
  const player = game.world.playerId;
  const c = game.char(npc);
  const now = game.world.time;
  const rel = game.rel(npc, player).flags;
  if (now - ((rel.lastApproach as number | undefined) ?? -Infinity) < PERSON_GAP) return null;
  const appt = c.flags.appointment as { place: Id; from: number; until: number } | undefined;
  // They knocked and came in (social's reach-out): of course they talk.
  if (appt && appt.place === game.player.homeId && c.location === appt.place && now - appt.from < STAYS) return { reason: 'visit', p: 1 };
  if (unsettled(game, npc, player).length) return { reason: 'unsettled', p: 0.5 };
  const busy = isBusy(c, now);
  if (knows(game, npc, player)) {
    const want = wantsOf(game, npc, player).find((w) => w.how.kind === 'ask');
    const asked = (rel.wantAsked as number | undefined) ?? -Infinity;
    if (want && now - asked >= WANT_GAP && game.axis(npc, player, AXES.affection) >= 5) return { reason: 'want', p: busy ? 0.1 : 0.2, want };
    const last = (rel.lastTalk as number | undefined) ?? -Infinity;
    const aff = game.axis(npc, player, AXES.affection);
    // Friends come over to say hi; acquaintances now and then, the chatty ones more often.
    if (aff >= 25 && now - last >= 12 * 60) return { reason: 'friend', p: 0.25 * (busy ? 0.5 : 1) };
    if (aff >= -5 && game.axis(npc, player, AXES.familiarity) >= 5 && now - last >= 8 * 60)
      return { reason: 'hello', p: 0.12 * chattiness(c.traits) * (busy ? 0.5 : 1) };
    return null;
  }
  // Someone who keeps seeing you around, if they're the sort to say hello (less so while working).
  const place = game.world.places[c.location];
  if (!place?.public) return null;
  const p = 0.08 * chattiness(c.traits);
  return { reason: 'stranger', p: busy ? p / 2 : p };
}

/** How readily someone starts a conversation. */
function chattiness(traits: string[]): number {
  let x = 1;
  if (traits.includes('outgoing') || traits.includes('nosy')) x *= 2.5;
  if (traits.includes('friendly')) x *= 1.7;
  if (traits.includes('shy')) x *= 0.2;
  if (traits.includes('grumpy')) x *= 0.3;
  return x;
}

const situation = (game: Game, a: Approach): string => {
  switch (a.reason) {
    case 'visit':
      return 'You dropped in on the player at home. Say hello and why you came by.';
    case 'unsettled':
      return 'You go over to the player. Something is unsettled between you (see "Unsettled"): bring it up in this line, in your own words and in character.';
    case 'want': {
      const w = game.content.customRegistry<WantDef>('agendas')?.get(a.want ?? '');
      return `You go over to the player to ask for their help: you want to ${w ? wantText(w, 'your') : 'sort something out'}. Ask in your own words.`;
    }
    case 'friend':
      return 'You spot the player and come over to say hi.';
    case 'hello':
      return 'You recognise the player and come over to say hello again.';
    case 'stranger':
      return "You've seen the player around and go over to introduce yourself. Say hello and give your first name.";
  }
};

/** The approach is over (they talked, or it lapsed). */
const clear = (game: Game) => game.emit('approach.clear', {});

/** The written first line for an approach. */
function written(game: Game, a: Approach): string {
  const c = game.char(a.who);
  const v: Record<string, string> = { ...game.vars(a.who), real: c.name.split(' ')[0]! };
  if (a.reason === 'unsettled') {
    const p = unsettled(game, a.who, game.world.playerId).at(-1);
    return line(game, `talk.greet.unsettled.${p?.kind ?? 'meet'}`, v, '', { who: a.who });
  }
  if (a.reason === 'want') {
    const w = game.content.customRegistry<WantDef>('agendas')?.get(a.want ?? '');
    v.want = w ? wantText(w, 'my') : 'sort something out';
  }
  return line(game, `talk.open.${a.reason}`, v, '', { who: a.who });
}

export function registerApproach(api: ModApi): void {
  api.event<Approach>({
    id: 'approach.add',
    reduce(world, d) {
      world.flags.approach = { ...d } as unknown as Json;
      world.flags['approach.last'] = world.time;
    },
    describe: (d, world) => `${world.characters[d.who]?.name ?? d.who} came over (${d.reason}).`,
  });
  api.event<Record<string, never>>({
    id: 'approach.clear',
    reduce(world) {
      delete world.flags.approach;
    },
  });

  // Each player has their own (see seats.ts).
  api.personal('talk', 'talk.past', 'approach', 'approach.last');

  // Every quarter hour: maybe someone in the room comes over.
  api.system({
    id: 'talk.approach',
    each: 'player',
    run(game) {
      const pending = approachOf(game);
      const player = game.player;
      if (pending) {
        const c = game.world.characters[pending.who];
        if (!c || nobodyComesUpTo(game, player.id) || c.location !== player.location || game.world.time - pending.at > STAYS) clear(game);
        return;
      }
      if (activeTalk(game) || game.world.time - lastApproach(game.world) < GAP || nobodyComesUpTo(game, player.id)) return;
      // Not while another dialog is open (a story playing out).
      if (game.panels(SLOTS.dialog, { viewer: game.world.playerId }).length) return;
      const place = watchingFrom(game);
      if (!place) return;
      // Not in the middle of something long: waiting, or nearly done (they wait for you to finish), is fine.
      const busy = player.activity;
      if (busy && busy.action !== 'core-life.wait' && busy.until - game.world.time > 30) return;
      const d = diceFor(game, 'approach');
      const here = game.presentAt(place, player.id).filter((c) => isResident(c) && !c.activity);
      for (const c of d.shuffle(here)) {
        const why = reasonFor(game, c.id);
        if (!why || !d.chance(why.p)) continue;
        game.emit('approach.add', {
          who: c.id,
          reason: why.reason,
          at: game.world.time,
          ...(why.want ? { want: why.want.id } : {}),
        } satisfies Approach);
        game.setRelFlag(c.id, player.id, 'lastApproach', game.world.time);
        if (why.want) game.setRelFlag(c.id, player.id, 'wantAsked', game.world.time);
        const v = { ...game.vars(c.id), name: game.displayName(player.id, c.id), Name: cap(game.displayName(player.id, c.id)) };
        if (why.reason !== 'visit') game.narrate(line(game, 'talk.approach', v, '', { who: c.id }), 'scene', place, { tag: APPROACH, who: [c.id] });
        game.interrupt(`${v.Name} comes over.`);
        return;
      }
    },
  });

  const mine = (ctx: ActionCtx) => {
    const a = approachOf(ctx.game);
    return (
      !!a &&
      !!ctx.target &&
      a.who === ctx.target.id &&
      ctx.actor.isPlayer === true &&
      !activeTalk(ctx.game) &&
      !nobodyComesUpTo(ctx.game, ctx.actor.id)
    );
  };

  // The conversation they open. The UI performs it by itself as soon as it can (and headless players should too).
  api.action({
    id: 'talk.approached',
    label: (ctx) => `${cap(ctx.game.displayName(ctx.actor.id, ctx.target!.id))} comes over`,
    category: 'Talk',
    target: 'character',
    auto: true,
    // Instant: a minute passing could let the approach lapse before it is taken up.
    minutes: 0,
    visible: mine,
    prepare: (ctx) => voice(ctx, null, situation(ctx.game, approachOf(ctx.game)!)),
    perform(ctx) {
      const g = ctx.game;
      const a = approachOf(g);
      if (!a) return;
      const npc = a.who;
      const me = ctx.actor.id;
      clear(g);
      if (a.reason === 'stranger') {
        // They introduce themselves.
        g.setRelFlag(me, npc, 'knowsName', true);
        g.setRelFlag(npc, me, 'knowsName', true);
        noteBeat(g, me, npc, 'met', { place: ctx.place.id });
        g.relate(npc, me, { [AXES.familiarity]: 4, [AXES.affection]: 2 });
        g.relate(me, npc, { [AXES.familiarity]: 4 });
        g.remember(me, [npc], `${g.char(npc).name} came over and introduced ${g.vars(npc).themself} at ${ctx.place.name}.`, {
          kind: 'met',
          salience: 3,
        });
        g.remember(npc, [me], `Introduced myself to ${ctx.actor.name} at ${ctx.place.name}.`, { kind: 'met', salience: 2 });
      }
      g.emit('talk.start', { with: npc, place: ctx.place.id, by: npc, reason: a.reason });
      noteTalk(g, npc, me);
      const voiced = asVoiced(ctx.prepared);
      const offer = settleOffer(g, npc, me, voiced);
      // A want: their way to ask is the player's Help option, if it's possible now.
      if (a.reason === 'want' && !offer.offer) {
        const help = g.options(me).find((o) => o.actionId === 'social.agenda' && o.target === npc && o.variant === a.want && o.enabled);
        if (help) offer.offer = { key: help.key, label: help.label };
      }
      sayLine(g, { ...npcLine(npc, voiced, () => written(g, a)), ...offer }, voiced?.reply ? 'model' : writtenSuggestions(g, npc, me));
    },
  });

  api.text('talk.approach', [
    '{Name} comes over to you.',
    '{Name} catches your eye and wanders over.',
    '{Name} spots you and makes a beeline.',
    '{Name} drifts over with a half-smile.',
    '{Name} heads your way.',
  ]);
  api.text('talk.open.stranger', [
    '"Hi. I keep seeing you around, so: I\'m {real}."',
    "\"Sorry, have we met? No? I'm {real}. You're new, aren't you?\"",
    '"Hello! I\'m {real}. I like to know who\'s who around here."',
    '"You look like you could use a friendly face. {real}. Hi."',
    '"I\'m {real}, by the way. We\'ve nodded at each other enough times."',
  ]);
  api.text('talk.open.friend', [
    '"Hey, you! I was hoping I\'d run into you."',
    '"There you are. How\'s things?"',
    '"Oh good, a face I like. Hi!"',
    '"Hey! Come here, tell me about your day."',
    '"I thought that was you. How are you doing?"',
  ]);
  api.text('talk.open.hello', [
    '"Oh, hello again. Fancy seeing you here."',
    '"Hey, it\'s you. How are you getting on?"',
    '"Back again? Must be the company."',
    '"Hello! I was just thinking I hadn\'t seen you about."',
    '"Hi. Mind if I say hello? Everyone else here is boring."',
  ]);
  api.text('talk.open.want', [
    '"Can I ask you something? I need to {want}, and I could use a hand."',
    '"You got a minute? I\'ve been meaning to {want}. Would you help?"',
    '"I hate asking, but... I want to {want}. Any chance you could help me?"',
    '"Listen, I\'m trying to {want}. I keep putting it off. Help me not put it off?"',
    '"I need a favour. I have to {want}, and you\'re the first person I thought of."',
  ]);
  api.text('talk.open.visit', [
    '"Mind if I come in for a minute? I was passing. Well, I live here."',
    '"I brought something. Don\'t get excited, it\'s just tea."',
    '"Is this a bad time? I just fancied some company."',
    '"I made too much again. Here. How are you getting on?"',
    '"Thought I\'d see how you\'re settling in. Kettle on?"',
  ]);
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
