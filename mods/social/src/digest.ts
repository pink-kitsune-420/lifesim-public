// "How things stand" between two people (T-305), in a few plain sentences built only from the records the events
// produced: feelings, the trend against a week ago, shared history, open promises, what's unsettled, a lie that came
// out, and what they've heard about you second-hand. No model involved; it's the same in every save and replay.

import { dayOf, MINUTES_PER_DAY, money, WEEKDAYS, type Game, type Id, type Json, type ModApi, type World } from '@lifesim/engine';
import { wantsOf, wantText } from './agendas';
import { allFacts } from './gossip';
import { threadOf } from './history';
import { AXES, feeling, knows } from './index';
import { allPromises, unsettled } from './promises';

interface Snapshot {
  t: number;
  /** How they feel about the player. */
  aff: number;
  trust: number;
}

const KEEP = 8;
const WEEK = 7 * MINUTES_PER_DAY;
const trends = (world: World) => (world.flags.trends as unknown as Record<Id, Snapshot[]> | undefined) ?? {};

/** Their affection now minus the oldest snapshot from the last week (undefined without one). */
function trendOf(game: Game, npc: Id, player: Id): number | undefined {
  const old = (trends(game.world)[npc] ?? []).find((s) => game.world.time - s.t <= WEEK);
  return old ? game.axis(npc, player, AXES.affection) - old.aff : undefined;
}

/** "just now", "40 minutes ago", "3 hours ago", "yesterday", "20 days ago". */
export function ago(minutes: number): string {
  if (minutes < 15) return 'just now';
  if (minutes < 60) return `${Math.round(minutes / 5) * 5} minutes ago`;
  const h = Math.round(minutes / 60);
  if (minutes < MINUTES_PER_DAY) return h === 1 ? 'an hour ago' : `${h} hours ago`;
  const d = Math.round(minutes / MINUTES_PER_DAY);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const NUM = ['no', 'one', 'two', 'three', 'four', 'five'];
const n = (k: number) => NUM[k] ?? String(k);
const plural = (k: number, word: string) => `${n(k)} ${word}${k === 1 ? '' : 's'}`;
const weekday = (t: number) => WEEKDAYS[dayOf(t) % 7];
const placeName = (game: Game, id?: Id) => (id && game.world.places[id]?.name) || 'the place you agreed';

/** Things `who` heard about `about` from someone else (not first-hand, not from `about`), recent and worth telling. */
function hearsay(game: Game, who: Id, about: Id) {
  const now = game.world.time;
  return allFacts(game)
    .filter((f) => f.about.includes(about) && !f.about.includes(who) && f.juicy >= 2 && now - f.t < 2 * WEEK)
    .flatMap((f) => {
      const k = f.known.find((x) => x.who === who);
      return k && k.how !== 'own' && k.from && k.from !== about && k.believes !== false ? [{ f, from: k.from }] : [];
    })
    .slice(-2);
}

/**
 * The digest. `audience: 'player'` is for the People tab (viewer = the player, other = the person; "you" is the
 * player); `'card'` is for the other person's scene card (viewer = the speaker, other = the player; "you" is the
 * speaker), and only says what the rest of the card doesn't.
 */
export function digest(game: Game, viewer: Id, other: Id, audience: 'player' | 'card'): string[] {
  const out: string[] = [];
  if (audience === 'card') {
    const trend = trendOf(game, viewer, other);
    if (trend !== undefined && Math.abs(trend) >= 5) out.push(`You are ${trend > 0 ? 'warmer' : 'cooler'} toward them than a week ago.`);
    for (const h of hearsay(game, viewer, other)) {
      const teller = game.rel(viewer, h.from).flags.knowsName ? game.char(h.from).name : 'someone';
      out.push(`You heard that ${h.f.text.replace(/\.$/, '')} (from ${teller}).`);
    }
    const last = game.rel(viewer, other).flags.lastTalk as number | undefined;
    if (last !== undefined && game.world.time - last >= 15) out.push(`You last talked ${ago(game.world.time - last)}.`);
    return out;
  }

  if (!knows(game, viewer, other)) return [feeling(game, viewer, other)];
  const v = game.vars(other);
  out.push(feeling(game, viewer, other));
  const trend = trendOf(game, other, viewer);
  if (trend !== undefined && Math.abs(trend) >= 5) out.push(`${v.They} ${v.is} ${trend > 0 ? 'warmer' : 'cooler'} toward you than a week ago.`);

  const th = threadOf(game, viewer, other);
  if (th?.talks) {
    out.push(
      `You have talked ${th.talks === 1 ? 'once' : th.talks === 2 ? 'twice' : `${th.talks} times`}${th.arguments ? `, with ${plural(th.arguments, 'argument')}` : ''}.`,
    );
  }
  if (th?.kept || th?.broken) {
    const parts = [th.kept ? `${plural(th.kept, 'promise')} kept` : '', th.broken ? `${plural(th.broken, 'promise')} broken` : ''].filter(Boolean);
    out.push(`${cap(parts.join(', '))}.`);
  }
  for (const p of allPromises(game).filter((x) => x.status === 'open' && x.by === viewer && x.to === other)) {
    if (p.kind === 'meet') out.push(`You're meeting ${v.them} at ${placeName(game, p.place)} on ${weekday(p.at!)}.`);
    if (p.kind === 'repay') out.push(`You owe ${v.them} ${money(p.amount ?? 0, { compact: true })} (by ${weekday(p.due)}).`);
    if (p.kind === 'help') out.push(`You offered to help ${v.them} out (by ${weekday(p.due)}).`);
  }
  for (const p of unsettled(game, other, viewer)) {
    const what =
      p.kind === 'meet'
        ? `you didn't come to ${placeName(game, p.place)}`
        : p.kind === 'repay'
          ? `you didn't pay ${v.them} back`
          : `you never helped`;
    out.push(`${v.They} ${v.is} still upset that ${what}.`);
  }
  if (th?.beats.some((b) => b.kind === 'lie' && b.by === viewer && game.world.time - b.t < 2 * WEEK))
    out.push(`${v.They} know${v.s} you lied to ${v.them}.`);
  for (const h of hearsay(game, other, viewer)) {
    // As the player knows the teller: by name, or by how they look.
    const teller = game.displayName(viewer, h.from);
    out.push(`${v.They} ${v.has} heard that ${h.f.text.replace(/\.$/, '')} (from ${teller}).`);
  }
  for (const w of wantsOf(game, other, viewer)) out.push(`${v.They} want${v.s} to ${wantText(w, v.their)}.`);
  if (game.rel(viewer, other).flags.hasNumber) out.push(`You have ${v.their} number.`);
  const last = game.rel(viewer, other).flags.lastTalk as number | undefined;
  if (last !== undefined) out.push(`Last talked ${ago(game.world.time - last)}.`);
  return out;
}

export function registerDigest(api: ModApi): void {
  api.event<{ rows: ({ id: Id } & Snapshot)[] }>({
    id: 'social.snapshot',
    noise: true,
    reduce(world, d) {
      const all = { ...trends(world) };
      for (const r of d.rows) all[r.id] = [...(all[r.id] ?? []), { t: r.t, aff: r.aff, trust: r.trust }].slice(-KEEP);
      world.flags.trends = all as unknown as Json;
    },
  });
  // Daily at 04:00: how everyone the player knows feels about them, for "warmer/cooler than a week ago".
  api.system({
    id: 'social.snapshot',
    each: 'player',
    every: MINUTES_PER_DAY,
    offset: 240,
    run(game) {
      const player = game.world.playerId;
      const t = game.world.time;
      const rows = Object.values(game.world.characters)
        .filter((c) => !c.isPlayer && game.rel(player, c.id).flags.knowsName)
        .map((c) => ({ id: c.id, t, aff: game.axis(c.id, player, AXES.affection), trust: game.axis(c.id, player, AXES.trust) }));
      if (rows.length) game.emit('social.snapshot', { rows });
    },
  });
}
