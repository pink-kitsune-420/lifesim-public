// The phone (T-605): a record of the texts and calls the player sends and gets, and of what people post. Other mods
// write to it through `phoneText`, `phoneCall` and `phonePost` (no-ops when this mod is off), so the phone shows what
// actually happened. The feed itself, which needs to know who the player knows, is drawn by the social mod into the
// same `phone` slot.

import {
  fmtClock,
  minuteOfDay,
  MINUTES_PER_DAY,
  SLOTS,
  WEEKDAYS_SHORT,
  weekdayOf,
  type Game,
  type Id,
  type Json,
  type ModDefinition,
  type PanelBlock,
  flagsOf,
  playerIds,
} from '@lifesim/engine';
import { stayingPut } from '@lifesim/mod-core-life';
import { batteryOf, phoneStatus, registerService, usePhone, waitingFor } from './service';
export { barsFor, batteryOf, mastWorks, phoneStatus, type PhoneStatus } from './service';
export { allWebsitesOf, DEFAULT_WEBSITES, internet, isInternetAvailable } from './internet';

export interface Contact {
  /** A character id, or a stable key for a business ("place:oldtown.cafe"). */
  key: string;
  name: string;
}
export interface Message {
  t: number;
  /** Sent by the phone's owner. */
  me: boolean;
  text: string;
}
export interface Call {
  t: number;
  key: string;
  name: string;
  dir: 'in' | 'out';
  note: string;
}
export interface Post {
  t: number;
  /** Who posted it; absent for public notices (a festival poster, the council). */
  by?: Id;
  text: string;
  about: Id[];
}
export interface PhoneState {
  threads: Record<string, { name: string; msgs: Message[] }>;
  calls: Call[];
  posts: Post[];
  /** Sent to you while your phone was dead or out of reach. */
  waiting?: { contact: Contact; msg: Message }[];
}

const PER_THREAD = 40;
const CALLS = 60;
const POSTS = 150;

export const phoneOf = (game: Game): PhoneState => {
  const p = game.world.flags.phone as unknown as Partial<PhoneState> | undefined;
  return { threads: p?.threads ?? {}, calls: p?.calls ?? [], posts: p?.posts ?? [] };
};
const on = (game: Game) => game.world.mods.some((m) => m.id === 'phone');
type Add = { thread?: { contact: Contact; msg: Message; late?: true }; call?: Call; post?: Post; arrived?: true };

/** A text in the thread with `contact`; `me`: the player sent it. */
export function phoneText(game: Game, contact: Contact, me: boolean, text: string): void {
  if (!on(game)) return;
  const late = !me && !!phoneStatus(game, game.player.id).why;
  game.emit('phone.add', { thread: { contact, msg: { t: game.world.time, me, text }, ...(late ? { late } : {}) } } satisfies Add as unknown as Json);
  if (me) usePhone(game, game.player.id, 0.2);
  if (late) return;
  // A text ends a "wait until something happens" (T-1203).
  if (!me) game.interrupt(`A text from ${contact.name}.`);
}
/** A call in the log. */
export function phoneCall(game: Game, contact: Contact, dir: 'in' | 'out', note: string): void {
  if (on(game) && dir === 'out') usePhone(game, game.player.id, 1);
  if (on(game))
    game.emit('phone.add', { call: { t: game.world.time, key: contact.key, name: contact.name, dir, note } } satisfies Add as unknown as Json);
}
/** Something posted for whoever follows `by` to see (or, without `by`, for everyone). */
export function phonePost(game: Game, by: Id | undefined, text: string, about: Id[] = []): void {
  if (on(game)) game.emit('phone.add', { post: { t: game.world.time, ...(by ? { by } : {}), text, about } } satisfies Add as unknown as Json);
}
/** A character as a contact. */
export const contactOf = (game: Game, id: Id): Contact => ({ key: id, name: game.char(id).name });

const TEXT_REPLIES_WARM = [
  'Hey! So good hearing from you — I was actually just thinking about catching up.',
  "Doing well! How's your day treating you so far?",
  'Hi!! Definitely free to grab a coffee or hang out soon if you want.',
  'Good timing, just taking a breather. Everything alright on your end?',
];
const TEXT_REPLIES_CASUAL = [
  'Hey! Pretty busy over here, how are you holding up?',
  "Not bad at all — just getting through the day. What's new with you?",
  "Oh hey! All good here. Let me know if you're around later.",
  "Just finished up a bit of work. Hope your day's going smoothly!",
];
const TEXT_REPLIES_GUARDED = ['Busy right now — talk later.', 'Got my hands full today, sorry.', 'Hey. Pretty swamped at the moment.'];

/** Send a message directly from the interactive pocket device overlay and get a grounded reply when awake. */
export function sendInteractiveText(game: Game, targetId: Id, customText?: string): { ok: boolean; message: string; reply?: string } {
  const me = game.player;
  const target = game.world.characters[targetId];
  if (!target || target.isPlayer) return { ok: false, message: 'Select a valid contact first.' };
  const rel = game.rel(me.id, targetId);
  const existingThread = phoneOf(game).threads[targetId];
  if (!rel.flags.hasNumber && !existingThread) {
    return { ok: false, message: `You don't have ${target.name}'s number yet.` };
  }
  const { why } = phoneStatus(game, me.id);
  if (why) return { ok: false, message: why };
  const text = (customText ?? '').trim() || "Hey! How's your day going?";
  phoneText(game, contactOf(game, targetId), true, text);
  game.setRelFlag(me.id, targetId, 'lastTalk', game.world.time);
  game.advance(2);

  const m = minuteOfDay(game.world.time);
  const asleep = m >= 23 * 60 || m < 7 * 60;
  if (asleep) {
    if (game.content.stats.has('need.social')) game.addStats(me.id, { 'need.social': 1 });
    game.narrate(`You text ${target.name}: "${text}". No reply yet — they're likely asleep.`, 'info');
    return { ok: true, message: `Sent to ${target.name}. Probably asleep right now.` };
  }

  const aff = game.content.stats.has('rel.affection') ? game.axis(targetId, me.id, 'rel.affection') : 0;
  const fam = game.content.stats.has('rel.familiarity') ? game.axis(targetId, me.id, 'rel.familiarity') : 0;
  const pool = aff >= 18 || fam >= 35 ? TEXT_REPLIES_WARM : aff < -10 ? TEXT_REPLIES_GUARDED : TEXT_REPLIES_CASUAL;
  const seed = (game.world.time + target.name.length * 13 + text.length * 7) % pool.length;
  const reply = pool[seed]!;
  phoneText(game, contactOf(game, targetId), false, reply);
  const relDeltas: Record<string, number> = {};
  if (game.content.stats.has('rel.familiarity')) relDeltas['rel.familiarity'] = aff < -10 ? 0 : 1;
  if (game.content.stats.has('rel.affection') && aff >= -10) relDeltas['rel.affection'] = 1;
  if (Object.keys(relDeltas).length) game.relate(targetId, me.id, relDeltas);
  if (game.content.stats.has('need.social')) game.addStats(me.id, { 'need.social': aff < -10 ? 1 : 4 });
  game.narrate(`Texted ${target.name}: "${text}"`, 'scene');
  return { ok: true, message: `${target.name} replied.`, reply };
}

/** Place a quick voice call directly from the interactive pocket device overlay. */
export function placeQuickCall(game: Game, targetId: Id): { ok: boolean; message: string } {
  const me = game.player;
  const target = game.world.characters[targetId];
  if (!target || target.isPlayer) return { ok: false, message: 'Select a valid contact first.' };
  const rel = game.rel(me.id, targetId);
  if (!rel.flags.hasNumber && !phoneOf(game).threads[targetId]) {
    return { ok: false, message: `You don't have ${target.name}'s number yet.` };
  }
  const { why } = phoneStatus(game, me.id);
  if (why) return { ok: false, message: why };
  game.advance(5);
  const m = minuteOfDay(game.world.time);
  const asleep = m >= 23 * 60 || m < 7 * 60;
  if (asleep) {
    phoneCall(game, contactOf(game, targetId), 'out', 'Went to voicemail.');
    game.narrate(`You call ${target.name}, but it rings through to voicemail.`, 'info');
    return { ok: true, message: `${target.name} didn't pick up (voicemail).` };
  }
  phoneCall(game, contactOf(game, targetId), 'out', 'Quick catch-up call.');
  game.setRelFlag(me.id, targetId, 'lastTalk', game.world.time);
  const relDeltas: Record<string, number> = {};
  if (game.content.stats.has('rel.familiarity')) relDeltas['rel.familiarity'] = 2;
  if (game.content.stats.has('rel.affection')) relDeltas['rel.affection'] = 1;
  if (Object.keys(relDeltas).length) game.relate(targetId, me.id, relDeltas);
  if (game.content.stats.has('need.social')) game.addStats(me.id, { 'need.social': 6 });
  game.narrate(`Five minutes on the phone catching up with ${target.name}.`, 'good');
  return { ok: true, message: `Spoke with ${target.name} for 5 minutes.` };
}

/** Invite an off-site contact to meet at your current venue directly from Messages. */
export function inviteContactByPhone(game: Game, targetId: Id): { ok: boolean; accepted: boolean; message: string } {
  const me = game.player;
  const target = game.world.characters[targetId];
  if (!target || target.isPlayer) return { ok: false, accepted: false, message: 'Select a valid contact first.' };
  if (target.location === me.location) {
    return { ok: true, accepted: true, message: `${target.name} is already right here with you!` };
  }
  const rel = game.rel(me.id, targetId);
  if (!rel.flags.hasNumber && !phoneOf(game).threads[targetId]) {
    return { ok: false, accepted: false, message: `You don't have ${target.name}'s number yet.` };
  }

  const { why } = phoneStatus(game, me.id);
  if (why) return { ok: false, accepted: false, message: why };
  const place = game.place(me.location);
  phoneText(game, contactOf(game, targetId), true, `Want to meet up at ${place.name}?`);
  game.advance(3);

  const m = minuteOfDay(game.world.time);
  const asleep = m >= 23 * 60 || m < 7 * 60;
  if (asleep) {
    game.narrate(`You text ${target.name} an invite to ${place.name}, but it's late — no reply yet.`, 'info');
    return { ok: true, accepted: false, message: `${target.name} is probably asleep right now.` };
  }

  const aff = game.content.stats.has('rel.affection') ? game.axis(targetId, me.id, 'rel.affection') : 0;
  const fam = game.content.stats.has('rel.familiarity') ? game.axis(targetId, me.id, 'rel.familiarity') : 0;
  const isPrivateHome = !place.public || place.tags.includes('home');

  if (stayingPut(target, game.world.time)) {
    phoneText(game, contactOf(game, targetId), false, 'Can’t get away right now. Another time?');
    return { ok: true, accepted: false, message: `${target.name} can’t come right now.` };
  }
  if (aff < -5) {
    const reply = 'Not really up for hanging out right now, sorry.';
    phoneText(game, contactOf(game, targetId), false, reply);
    return { ok: true, accepted: false, message: `${target.name} passed on the invite.` };
  }
  if (isPrivateHome && aff < 10 && fam < 20) {
    const reply = "Let's meet somewhere public like the café or park first — catch up more soon!";
    phoneText(game, contactOf(game, targetId), false, reply);
    return { ok: true, accepted: false, message: `${target.name} would rather meet at a public venue first.` };
  }

  phoneText(game, contactOf(game, targetId), false, `Sure! Heading over to ${place.name} now — see you in a few.`);
  game.emit('move', { who: targetId, to: me.location });
  game.setRelFlag(me.id, targetId, 'lastTalk', game.world.time);
  if (game.content.stats.has('need.social')) game.addStats(me.id, { 'need.social': 3 });
  game.narrate(`${target.name} texts back “On my way!” and arrives at ${place.name}.`, 'good');
  return { ok: true, accepted: true, message: `${target.name} is heading to ${place.name} now!` };
}

/** Snap a quick candid photo at your current place using a camera-capable pocket device. */
export function snapDevicePhoto(game: Game): { ok: boolean; message: string } {
  const me = game.player;
  if (!batteryOf(game, me.id)) return { ok: false, message: phoneStatus(game, me.id).why! };
  usePhone(game, me.id, 0.5);
  const place = game.place(me.location);
  const weather = (game.world.flags.weather as { label?: string } | undefined)?.label?.toLowerCase();
  const weatherNote = weather ? ` in the ${weather}` : '';
  game.advance(3);
  const deltas: Record<string, number> = {};
  if (game.content.stats.has('need.fun')) deltas['need.fun'] = 4;
  if (game.content.stats.has('attribute.creativity')) deltas['attribute.creativity'] = 0.1;
  if (Object.keys(deltas).length) game.addStats(me.id, deltas);
  game.remember(me.id, [], `Snapped a photo at ${place.name}${weatherNote}.`, { kind: 'life', salience: 3 });
  game.narrate(`You frame a quick shot of ${place.name}${weatherNote} and save it to your gallery.`, 'good');
  return { ok: true, message: `Saved photo of ${place.name}.` };
}

/** "Mon 14:05", or "14:05" today. */
export function stamp(now: number, t: number): string {
  return Math.floor(now / MINUTES_PER_DAY) === Math.floor(t / MINUTES_PER_DAY) ? fmtClock(t) : `${WEEKDAYS_SHORT[weekdayOf(t)]} ${fmtClock(t)}`;
}

export const phone: ModDefinition = {
  id: 'phone',
  name: 'Phone',
  version: '0.1.0',
  description: 'Your phone: message threads, a call log, and (with the social mod) a feed of what people you know post.',
  requires: { 'core-life': '^0.3.2' },
  setup(api) {
    // Each player has their own (see seats.ts).
    api.personal('phone');
    registerService(api);
    api.event<Add>({
      id: 'phone.add',
      reduce(world, d) {
        if (d.post)
          for (const id of playerIds(world)) {
            if (id === world.playerId) continue;
            const theirs = flagsOf(world, id);
            const had = theirs.phone as unknown as Partial<PhoneState> | undefined;
            theirs.phone = { ...had, posts: [...(had?.posts ?? []), d.post].slice(-POSTS) } as unknown as Json;
          }
        const p = structuredClone((world.flags.phone as unknown as Partial<PhoneState> | undefined) ?? {});
        const s: PhoneState = { threads: p.threads ?? {}, calls: p.calls ?? [], posts: p.posts ?? [] };
        const waiting = waitingFor(p);
        const read = d.arrived ? waiting : d.thread && !d.thread.late ? [d.thread] : [];
        for (const { contact, msg } of read) {
          const th = s.threads[contact.key] ?? { name: contact.name, msgs: [] };
          th.name = contact.name;
          th.msgs = [...th.msgs, msg].slice(-PER_THREAD);
          s.threads[contact.key] = th;
        }
        if (d.thread?.late) s.waiting = [...waiting, { contact: d.thread.contact, msg: d.thread.msg }].slice(-PER_THREAD);
        else if (!d.arrived && waiting.length) s.waiting = waiting;
        if (d.call) s.calls = [...s.calls, d.call].slice(-CALLS);
        if (d.post) s.posts = [...s.posts, d.post].slice(-POSTS);
        world.flags.phone = s as unknown as Json;
      },
    });

    api.panel({
      id: 'phone.messages',
      slot: SLOTS.phone,
      order: 10,
      render(game, ctx) {
        if (!game.world.characters[ctx.viewer]?.isPlayer) return null;
        const now = game.world.time;
        const threads = Object.values(phoneOf(game).threads)
          .filter((th) => th.msgs.length)
          .sort((a, b) => b.msgs[b.msgs.length - 1]!.t - a.msgs[a.msgs.length - 1]!.t)
          .slice(0, 8);
        const blocks: PanelBlock[] = threads.length
          ? threads.map((th) => ({
              type: 'lines' as const,
              lines: th.msgs.slice(-3).map((m) => ({ speaker: m.me ? 'You' : th.name, text: m.text, me: m.me, note: stamp(now, m.t) })),
            }))
          : [{ type: 'text', text: 'No messages yet.', tone: 'muted' }];
        return { title: 'Messages', blocks };
      },
    });

    api.panel({
      id: 'phone.calls',
      slot: SLOTS.phone,
      order: 30,
      render(game, ctx) {
        if (!game.world.characters[ctx.viewer]?.isPlayer) return null;
        const calls = phoneOf(game).calls.slice(-8).reverse();
        if (!calls.length) return null;
        const now = game.world.time;
        return {
          title: 'Calls',
          blocks: [
            { type: 'list', items: calls.map((c) => ({ text: `${c.dir === 'in' ? '↙' : '↗'} ${c.name}: ${c.note}`, note: stamp(now, c.t) })) },
          ],
        };
      },
    });
  },
};
