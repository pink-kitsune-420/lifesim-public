// The phone (T-605): a record of the texts and calls the player sends and gets, and of what people post. Other mods
// write to it through `phoneText`, `phoneCall` and `phonePost` (no-ops when this mod is off), so the phone shows what
// actually happened. The feed itself, which needs to know who the player knows, is drawn by the social mod into the
// same `phone` slot.

import {
  fmtClock,
  MINUTES_PER_DAY,
  SLOTS,
  WEEKDAYS_SHORT,
  weekdayOf,
  type Game,
  type Id,
  type Json,
  type ModDefinition,
  type PanelBlock,
} from '@lifesim/engine';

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
}

const PER_THREAD = 40;
const CALLS = 60;
const POSTS = 150;

export const phoneOf = (game: Game): PhoneState => {
  const p = game.world.flags.phone as unknown as Partial<PhoneState> | undefined;
  return { threads: p?.threads ?? {}, calls: p?.calls ?? [], posts: p?.posts ?? [] };
};
const on = (game: Game) => game.world.mods.some((m) => m.id === 'phone');
type Add = { thread?: { contact: Contact; msg: Message }; call?: Call; post?: Post };

/** A text in the thread with `contact`; `me`: the player sent it. */
export function phoneText(game: Game, contact: Contact, me: boolean, text: string): void {
  if (!on(game)) return;
  game.emit('phone.add', { thread: { contact, msg: { t: game.world.time, me, text } } } satisfies Add as unknown as Json);
  // A text ends a "wait until something happens" (T-1203).
  if (!me) game.interrupt(`A text from ${contact.name}.`);
}
/** A call in the log. */
export function phoneCall(game: Game, contact: Contact, dir: 'in' | 'out', note: string): void {
  if (on(game))
    game.emit('phone.add', { call: { t: game.world.time, key: contact.key, name: contact.name, dir, note } } satisfies Add as unknown as Json);
}
/** Something posted for whoever follows `by` to see (or, without `by`, for everyone). */
export function phonePost(game: Game, by: Id | undefined, text: string, about: Id[] = []): void {
  if (on(game)) game.emit('phone.add', { post: { t: game.world.time, ...(by ? { by } : {}), text, about } } satisfies Add as unknown as Json);
}
/** A character as a contact. */
export const contactOf = (game: Game, id: Id): Contact => ({ key: id, name: game.char(id).name });

/** "Mon 14:05", or "14:05" today. */
export function stamp(now: number, t: number): string {
  return Math.floor(now / MINUTES_PER_DAY) === Math.floor(t / MINUTES_PER_DAY) ? fmtClock(t) : `${WEEKDAYS_SHORT[weekdayOf(t)]} ${fmtClock(t)}`;
}

export const phone: ModDefinition = {
  id: 'phone',
  name: 'Phone',
  version: '0.1.0',
  description: 'Your phone: message threads, a call log, and (with the social mod) a feed of what people you know post.',
  setup(api) {
    api.event<Add>({
      id: 'phone.add',
      reduce(world, d) {
        const p = structuredClone((world.flags.phone as unknown as Partial<PhoneState> | undefined) ?? {});
        const s: PhoneState = { threads: p.threads ?? {}, calls: p.calls ?? [], posts: p.posts ?? [] };
        if (d.thread) {
          const th = s.threads[d.thread.contact.key] ?? { name: d.thread.contact.name, msgs: [] };
          th.name = d.thread.contact.name;
          th.msgs = [...th.msgs, d.thread.msg].slice(-PER_THREAD);
          s.threads[d.thread.contact.key] = th;
        }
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
