// The others in there: people of the town who are locked up as well, those who come to see somebody, and those who sit
// on the benches when somebody is heard. Everybody has a cell of their own, and nobody under 18 is ever in one.
import { minuteOfDay, MINUTES_PER_DAY, money, routineAt, type ActionCtx, type Character, type Game, type Id, type ModApi } from '@lifesim/engine';
import { isDead } from '@lifesim/mod-combat';
import {
  diceFor,
  enterRoom,
  goAgain,
  isAsleep,
  isResident,
  MONEY,
  pay,
  roomsOfPlace,
  say,
  stayPut,
  stayingPut,
  tripOf,
} from '@lifesim/mod-core-life';
import { AXES } from '@lifesim/mod-social';
import { cellsTaken, forHours, freeCell, heldAt, heldOf, JAILED, keepWell, outOfCell, type Held } from './held';
import { cellsHere, jailOf, jailPlace } from './jails';
import { isStaff } from './people';

export const OTHERS = 'jail.others';
/** So many of the town at once, at most: a few more where there is a jail of its own. */
const most = (game: Game): number => (jailOf(game).courthouse ? 3 : 2);
/** When they are let in to see somebody, in minutes of the day. */
const VISITS = [9 * 60, 19 * 60] as const;
const SITS = 45;
const WAITS = 'waiting to be let out';

const first = (c: Character) => c.name.split(' ')[0]!;
const fond = (game: Game, id: Id, who: Id) => game.axis(id, who, AXES.affection);
/** Nobody who is on duty on the streets themselves. */
const grownUp = (c: Character) => !c.isPlayer && (c.age ?? 0) >= 18 && !isDead(c) && !isStaff(c.id) && !c.flags.patrolGuard;
/** With nothing better to do, and able to come. */
const free = (game: Game, c: Character): boolean =>
  grownUp(c) &&
  isResident(c) &&
  !heldOf(game.world, c.id) &&
  !tripOf(c) &&
  !c.activity &&
  !stayingPut(c, game.world.time) &&
  !c.flags.fallen &&
  !c.flags.lost &&
  !!game.world.places[c.location];

/** Townspeople who are locked up there. */
export const inmatesAt = (game: Game, place: Id): Character[] =>
  heldAt(game.world, place)
    .map((id) => game.char(id))
    .filter((c) => !c.isPlayer);

/** What somebody of the town ends up in there for. Nothing that anybody would be afraid of them for. */
const DEEDS: readonly { what: string; hours: number; fine: number }[] = [
  { what: 'a brawl', hours: 30, fine: 60 },
  { what: 'singing in the street at three in the morning', hours: 14, fine: 30 },
  { what: 'a bill that was never paid', hours: 40, fine: 80 },
  { what: 'painting on somebody’s wall', hours: 20, fine: 45 },
  { what: 'saying what they thought to the wrong person', hours: 18, fine: 40 },
  { what: 'sleeping where they shouldn’t have', hours: 14, fine: 25 },
  { what: 'a bet that got out of hand', hours: 26, fine: 55 },
  { what: 'borrowing something without asking', hours: 34, fine: 65 },
];
/** How much sooner than others somebody gets into trouble. */
const wild = (c: Character): number =>
  c.traits.reduce(
    (n, t) => n * (/grumpy|outgoing|creative|night-owl|nosy/.test(t) ? 1.7 : /shy|hardworking|duty|patient|loyal/.test(t) ? 0.4 : 1),
    1,
  );

/** The room for the next one, with a cell left where the long sentences are served. */
function roomFor(game: Game, except?: string): string | null {
  const [j, place] = [jailOf(game), jailPlace(game)];
  if (!place || j.long.as !== 'cell') return null;
  // Unless whoever plays is in there already, and has theirs.
  const settled = cellsHere(j).some((r) => cellsTaken(game.world, place.id, r.room).some((id) => game.char(id).isPlayer));
  const spare = (r: { room: string; n: number }) =>
    r.n - cellsTaken(game.world, place.id, r.room).length - (r.room === j.long.room && !settled ? 1 : 0);
  return cellsHere(j).find((r) => r.room !== except && spare(r) > 0)?.room ?? null;
}
/** There is always a cell for whoever is brought in: somebody of the town is moved to another, or goes home early. */
export function makeRoom(game: Game, place: Id, room: string | undefined): void {
  const n = cellsHere(jailOf(game)).find((r) => r.room === room)?.n;
  if (!room || !n) return;
  const inside = cellsTaken(game.world, place, room);
  const last = inside.filter((id) => !game.char(id).isPlayer).at(-1);
  if (inside.length < n || !last) return;
  const to = roomFor(game, room);
  if (!to) return letGo(game, last);
  const h = heldOf(game.world, last)!;
  game.setFlag(last, 'held', { ...h, room: to, nr: freeCell(game.world, place, to) } as never);
  stayPut(game, last, place, h.until, { room: to, doing: WAITS });
}

/** One of the town goes in. `since`: they have been in there for a while. */
export function lockUp(game: Game, id: Id, deed: { what: string; hours: number; fine: number }, since = game.world.time): boolean {
  const place = jailPlace(game);
  const room = roomFor(game);
  const until = since + deed.hours * 60;
  if (!place || !room || !grownUp(game.char(id)) || until <= game.world.time) return false;
  const held: Held = {
    as: 'cell',
    place: place.id,
    room,
    nr: freeCell(game.world, place.id, room),
    what: deed.what,
    since,
    until,
    kept: {},
    marks: 0,
    fine: deed.fine,
  };
  game.setFlag(id, 'held', held as never);
  stayPut(game, id, place.id, until, { room, doing: WAITS });
  return true;
}
/** And comes out again. */
export function letGo(game: Game, id: Id): void {
  if (!heldOf(game.world, id)) return;
  game.setFlag(id, 'held', null);
  goAgain(game, id);
}
/** Somebody who might have done something, by the dice. */
function somebody(game: Game, salt: string): Character | undefined {
  const all = Object.values(game.world.characters)
    .filter((c) => free(game, c))
    .sort((a, b) => a.id.localeCompare(b.id));
  const dice = diceFor(game, salt);
  let pick = dice.next() * all.reduce((n, c) => n + wild(c), 0);
  return all.find((c) => (pick -= wild(c)) <= 0);
}
const on = (game: Game) => game.option<boolean>(JAILED) !== false && game.option<boolean>(OTHERS) !== false && jailOf(game).long.as === 'cell';

/** Once an hour: who has done their time, and now and then a new one. */
export function stepOthers(game: Game): void {
  const place = jailPlace(game);
  if (!place) return;
  // Wherever they are: before there was a jail of its own, some were held at the courthouse.
  const inside = Object.values(game.world.characters).filter((c) => !c.isPlayer && heldOf(game.world, c.id)?.as === 'cell');
  for (const c of inside) {
    const h = heldOf(game.world, c.id)!;
    if (!on(game) || isDead(c) || game.world.time >= h.until) letGo(game, c.id);
    else {
      if (c.location !== h.place || !stayingPut(c, game.world.time)) stayPut(game, c.id, h.place, h.until, { ...(h.room ? { room: h.room } : {}), doing: WAITS }); // prettier-ignore
      keepWell(game, c.id);
    }
  }
  // It happens at night, and about once in ten days.
  if (!on(game) || inside.length >= most(game) || Math.floor(game.world.time / 60) % 24 !== 23) return;
  if (diceFor(game, 'jail.trouble').next() >= 0.1) return;
  const c = somebody(game, 'jail.who');
  if (!c) return;
  const deed = DEEDS[diceFor(game, 'jail.deed').int(0, DEEDS.length - 1)]!;
  if (!lockUp(game, c.id, deed)) return;
  const me = game.player;
  if (me.location === place.id && heldOf(game.world, me.id))
    game.narrate(say(game, 'jail.next.new', { name: first(c), what: deed.what }, { who: c.id }), 'info');
  else if (fond(game, me.id, c.id) >= 20 || fond(game, c.id, me.id) >= 25)
    game.narrate(`Word gets round: ${c.name} is locked up at ${place.name}, for ${deed.what}. You could go and see them.`, 'warn');
}

/** Whoever is put in a cell may find somebody in the next one. */
export function findNeighbour(game: Game, who: Id): void {
  const h = heldOf(game.world, who);
  if (!h || h.as !== 'cell' || !on(game)) return;
  if (!inmatesAt(game, h.place).length && diceFor(game, `jail.next|${who}`).next() < 0.65) {
    const c = somebody(game, `jail.next.who|${who}`);
    const deed = DEEDS[diceFor(game, 'jail.next.deed').int(0, DEEDS.length - 1)]!;
    // Been in there since last night, with a while to go.
    if (c) lockUp(game, c.id, { ...deed, hours: deed.hours + 10 }, game.world.time - 8 * 60);
  }
  const next = neighbourOf(game, who);
  if (next) game.narrate(say(game, 'jail.next', { name: next.name, what: heldOf(game.world, next.id)!.what }, { who: next.id }), 'info');
}
/** Whoever is in there with them, close enough to talk to. */
export function neighbourOf(game: Game, who: Id): Character | undefined {
  const h = heldOf(game.world, who);
  if (!h || h.as !== 'cell' || h.court || h.table !== undefined) return undefined;
  const all = inmatesAt(game, h.place);
  return all.find((c) => heldOf(game.world, c.id)!.room === h.room) ?? all[0];
}

// ---- somebody comes to see them

/** They are at the bars from now on, for a while. */
export function arrive(game: Game, who: Id, id: Id, minutes = SITS): void {
  const h = heldOf(game.world, who);
  if (!h) return;
  if (h.visitor && h.visitor.id !== id) goAgain(game, h.visitor.id);
  const until = game.world.time + minutes;
  // Across a table, where there is a room for it.
  const at = h.table === undefined && !outOfCell(h) && h.room ? visitingRoom(game, h) : undefined;
  const room = at ?? h.room;
  stayPut(game, id, h.place, until, { ...(room ? { room } : {}), doing: 'visiting somebody' });
  game.setFlag(who, 'held', { ...h, visitor: { id, until }, ...(at ? { room: at, cell: h.room, table: game.world.time } : {}) } as never);
  if (!at) return;
  if (game.char(who).isPlayer) enterRoom(game, h.place, at);
  game.narrate(say(game, 'jail.visit.table', { name: first(game.char(id)) }, { who }), 'info');
}
const visitingRoom = (game: Game, h: Held): string | undefined => {
  const { visits } = jailOf(game);
  return h.place === jailPlace(game)?.id && roomsOfPlace(game.world.places[h.place]).some((r) => r.id === visits) ? visits : undefined;
};
/** Back to their cell from the table. */
export function leaveTable(game: Game, who: Id): void {
  const h = heldOf(game.world, who);
  if (h?.table === undefined) return;
  const { table: _, cell, ...rest } = h;
  game.setFlag(who, 'held', { ...rest, ...(cell ? { room: cell } : {}) } as never);
  if (cell && game.char(who).isPlayer) enterRoom(game, h.place, cell);
}
export function visitorOf(game: Game, who: Id): Character | undefined {
  const v = heldOf(game.world, who)?.visitor;
  return v && game.world.time < v.until ? game.world.characters[v.id] : undefined;
}
/** Those who are fond of them come by themselves, one a day at most, in the afternoon. */
export function stepVisits(game: Game, who: Id): void {
  const h = heldOf(game.world, who);
  if (!h || h.as !== 'cell' || h.court) return;
  const t = game.world.time;
  // The hour in the yard is over when it is over.
  if (h.yard !== undefined && t - h.yard >= YARD_FOR) comeIn(game, who);
  if (h.visitor && t >= h.visitor.until) {
    const c = game.world.characters[h.visitor.id];
    goAgain(game, h.visitor.id);
    const { visitor: _, ...rest } = h;
    game.setFlag(who, 'held', rest as never);
    leaveTable(game, who);
    if (c) game.narrate(say(game, `jail.visit.over${h.table === undefined ? '' : '.table'}`, { name: first(c) }, { who: c.id }), 'info');
    return;
  }
  const day = Math.floor(t / MINUTES_PER_DAY);
  const at = minuteOfDay(t);
  if (outOfCell(h) || h.visitor || h.visited === day || at < 14 * 60 || at >= 14 * 60 + 15 || t - h.since < 6 * 60) return;
  game.setFlag(who, 'held', { ...h, visited: day } as never);
  const seen = h.seen ?? [];
  const c = Object.values(game.world.characters)
    .filter((q) => free(game, q) && fond(game, q.id, who) >= 30)
    .sort(
      (a, b) =>
        Number(seen.includes(a.id)) - Number(seen.includes(b.id)) || fond(game, b.id, who) - fond(game, a.id, who) || a.id.localeCompare(b.id),
    )[0];
  if (!c || diceFor(game, `jail.visit|${c.id}`).next() > Math.min(0.9, fond(game, c.id, who) / 80 + 0.2)) return;
  arrive(game, who, c.id);
  const now = heldOf(game.world, who)!;
  const brings = !now.plate && diceFor(game, `jail.brings|${c.id}`).next() < 0.5;
  game.setFlag(who, 'held', {
    ...now,
    seen: [...seen.filter((q) => q !== c.id), c.id],
    ...(brings ? { plate: `Something ${first(c)} cooked` } : {}),
  } as never);
  game.addStats(who, { 'need.social': 14 });
  game.relate(c.id, who, { [AXES.familiarity]: 2 });
  game.remember(c.id, [who], `Went to see ${game.char(who).name} in jail.`, { kind: 'life', salience: 7 });
  game.narrate(
    say(game, `${brings ? 'jail.visit.brings' : 'jail.visit.comes'}${now.table === undefined ? '' : '.table'}`, { name: first(c) }, { who: c.id }),
    'good',
  );
  game.interrupt(`${first(c)} has come to see you.`);
}

// ---- those on the benches

/** When somebody is heard: whoever speaks for them, those who are fond of them, and a few who have nothing better to do. */
export function fillBenches(game: Game, who: Id, place: Id, room: string | undefined, speaks?: Id): Id[] {
  const near = game.world.places[place]?.district;
  const awake = (c: Character) => free(game, c) && !isAsleep(game, c) && !routineAt(c, game.world.time)?.busy;
  const all = Object.values(game.world.characters).filter((c) => (c.id === speaks && !isDead(c)) || awake(c));
  const curious = (c: Character) => Number(game.world.places[c.location]?.district === near) + diceFor(game, `jail.looks-on|${c.id}`).next();
  const friends = all.filter((c) => c.id !== speaks && fond(game, c.id, who) >= 30).sort((a, b) => fond(game, b.id, who) - fond(game, a.id, who) || a.id.localeCompare(b.id)).slice(0, 2); // prettier-ignore
  const others = all.filter((c) => c.id !== speaks && !friends.includes(c)).sort((a, b) => curious(b) - curious(a) || a.id.localeCompare(b.id)).slice(0, 3); // prettier-ignore
  const there = [...all.filter((c) => c.id === speaks), ...friends, ...others].map((c) => c.id);
  for (const id of there) stayPut(game, id, place, game.world.time + 75, { ...(room ? { room } : {}), doing: 'here for the hearing' });
  return there;
}
// ---- the yard

/** So long, once a day, while it is light. */
export const YARD_FOR = 60;
const LIGHT = [8 * 60, 17 * 60] as const;
/** Out into the yard, and whoever is in the other cells with them. */
export function goOut(game: Game, who: Id): void {
  const h = heldOf(game.world, who);
  if (!h) return;
  const day = Math.floor(game.world.time / MINUTES_PER_DAY);
  for (const id of [who, ...inmatesAt(game, h.place).map((c) => c.id)])
    game.setFlag(id, 'held', { ...heldOf(game.world, id)!, yard: game.world.time, aired: day } as never);
}
/** And in again. */
export function comeIn(game: Game, who: Id): void {
  const h = heldOf(game.world, who);
  if (h?.yard === undefined) return;
  for (const id of [who, ...inmatesAt(game, h.place).map((c) => c.id)]) {
    const { yard: _, ...rest } = heldOf(game.world, id)!;
    game.setFlag(id, 'held', rest as never);
  }
  game.narrate(say(game, 'jail.yard.in', {}, { who }), 'info');
}

// ---- what there is to do about it

/** What it takes for them to be let go: what it cost them, and a little for the paper. */
export const priceOf = (h: Held): number => Math.max(15, Math.round((h.fine ?? 40) / 5) * 5);
/** Out, on somebody else's money. */
export function buyOut(game: Game, who: Id, id: Id): boolean {
  const h = heldOf(game.world, id);
  const c = game.world.characters[id];
  if (!h || !c || c.isPlayer || game.stat(who, MONEY) < priceOf(h)) return false;
  pay(game, who, -priceOf(h), { with: game.world.places[h.place]?.name ?? 'The court', category: 'fines', note: `For ${c.name}` });
  letGo(game, id);
  game.relate(id, who, { [AXES.affection]: 14, [AXES.trust]: 16, [AXES.familiarity]: 5 });
  game.remember(id, [who], `${game.char(who).name} paid so that I could get out. I won’t forget that.`, { kind: 'life', salience: 9 });
  game.narrate(say(game, 'jail.bought', { name: first(c), sum: money(priceOf(h)) }, { who: id }), 'good');
  return true;
}

export function registerOthers(api: ModApi): void {
  const me = (ctx: ActionCtx) => ctx.actor.id;
  const held = (ctx: ActionCtx) => (ctx.actor.isPlayer ? heldOf(ctx.world, me(ctx)) : null);
  const inCell = (ctx: ActionCtx) => held(ctx)?.as === 'cell' && !held(ctx)!.court;
  const next = (ctx: ActionCtx) => (inCell(ctx) ? neighbourOf(ctx.game, me(ctx)) : undefined);
  const base = { category: 'Jail' } as const;
  const tell = (ctx: ActionCtx, key: string, who: Character, vars: Record<string, string> = {}, tone: 'info' | 'good' = 'info') =>
    ctx.game.narrate(say(ctx.game, key, { name: first(who), ...vars }, { who: who.id }), tone);

  api.action({
    ...base,
    id: 'jail.neighbour',
    label: (ctx) => `Talk to ${next(ctx)?.name ?? 'whoever is next door'}`,
    visible: (ctx) => !!next(ctx),
    available: (ctx) => {
      const at = minuteOfDay(ctx.world.time);
      return (at >= 7 * 60 && at < 23 * 60) || 'They are asleep.';
    },
    minutes: 20,
    perform(ctx) {
      const c = next(ctx);
      if (!c) return;
      const { game } = ctx;
      const close = fond(game, c.id, me(ctx)) >= 15;
      game.addStats(me(ctx), { 'need.social': 10, 'need.fun': 4 });
      game.relate(c.id, me(ctx), { [AXES.familiarity]: 4, [AXES.affection]: 2.5, [AXES.trust]: 1 });
      game.relate(me(ctx), c.id, { [AXES.familiarity]: 4, [AXES.affection]: 1.5 });
      tell(ctx, close ? 'jail.wall.close' : 'jail.wall', c, { what: heldOf(ctx.world, c.id)!.what });
    },
  });
  api.action({
    ...base,
    id: 'jail.share',
    label: (ctx) => `Give ${first(next(ctx)!)} half of it`,
    visible: (ctx) => !!next(ctx) && !!held(ctx)!.plate,
    minutes: 15,
    perform(ctx) {
      const c = next(ctx);
      if (!c || !held(ctx)?.plate) return;
      const { game } = ctx;
      game.emit('jail.meal', { who: me(ctx), plate: null });
      game.addStats(me(ctx), { 'need.food': 20, 'need.social': 5 });
      game.addStats(c.id, { 'need.food': 20 });
      game.relate(c.id, me(ctx), { [AXES.affection]: 5, [AXES.trust]: 3, [AXES.familiarity]: 2 });
      game.remember(c.id, [me(ctx)], `${game.char(me(ctx)).name} shared what there was to eat, in jail.`, { kind: 'life', salience: 6 });
      tell(ctx, 'jail.shared', c, {}, 'good');
    },
  });
  api.action({
    ...base,
    id: 'jail.visitor',
    label: (ctx) => `Talk to ${visitorOf(ctx.game, me(ctx))?.name ?? 'your visitor'}`,
    visible: (ctx) => inCell(ctx) && !!visitorOf(ctx.game, me(ctx)),
    urgency: () => 0.7,
    minutes: 20,
    perform(ctx) {
      const c = visitorOf(ctx.game, me(ctx));
      if (!c) return;
      ctx.game.addStats(me(ctx), { 'need.social': 16, 'need.fun': 5 });
      ctx.game.relate(c.id, me(ctx), { [AXES.affection]: 2, [AXES.trust]: 1, [AXES.familiarity]: 2 });
      tell(ctx, 'jail.visit.talk', c);
    },
  });

  api.action({
    ...base,
    id: 'jail.yard',
    label: 'Go out into the yard',
    description: 'An hour a day, while it is light.',
    visible: (ctx) => inCell(ctx) && !outOfCell(held(ctx)!) && !!jailOf(ctx.game).yard,
    available(ctx) {
      const at = minuteOfDay(ctx.world.time);
      if (at < LIGHT[0] || at >= LIGHT[1]) return 'The yard is shut until the morning.';
      if (held(ctx)!.aired === Math.floor(ctx.world.time / MINUTES_PER_DAY)) return 'You have had your hour today.';
      return true;
    },
    minutes: 5,
    perform(ctx) {
      goOut(ctx.game, me(ctx));
      ctx.game.addStats(me(ctx), { 'need.fun': 6 });
      ctx.game.narrate(say(ctx.game, 'jail.yard.out', {}, { who: me(ctx) }), 'good');
    },
  });
  api.action({
    ...base,
    id: 'jail.yard.walk',
    label: 'Walk round and round',
    visible: (ctx) => inCell(ctx) && held(ctx)!.yard !== undefined,
    minutes: 20,
    perform(ctx) {
      const lines = jailOf(ctx.game).yard ?? [];
      ctx.game.addStats(me(ctx), { 'need.fun': 9, 'need.energy': -3, 'need.social': 3, 'skill.fitness': 0.3 });
      if (lines.length) ctx.game.narrate(lines[diceFor(ctx.game, `jail.yard|${me(ctx)}`).int(0, lines.length - 1)]!, 'info');
    },
  });
  api.action({
    ...base,
    id: 'jail.yard.in',
    label: 'Ask to go back in',
    visible: (ctx) => inCell(ctx) && held(ctx)!.yard !== undefined,
    minutes: 2,
    perform: (ctx) => comeIn(ctx.game, me(ctx)),
  });

  // From the other side of the bars.
  const there = (ctx: ActionCtx) => (ctx.actor.isPlayer && !held(ctx) ? inmatesAt(ctx.game, ctx.place.id) : []);
  const each = (label: (c: Character) => string) => (ctx: ActionCtx) => there(ctx).map((c) => ({ key: c.id, label: label(c) }));
  const chosen = (ctx: ActionCtx) => there(ctx).find((c) => c.id === ctx.variant?.key);
  const openNow = (ctx: ActionCtx) => {
    const at = minuteOfDay(ctx.world.time);
    return (at >= VISITS[0] && at < VISITS[1]) || 'Visitors are let in between nine and seven.';
  };
  api.action({
    ...base,
    id: 'jail.see',
    label: 'Visit',
    visible: (ctx) => there(ctx).length > 0,
    variants: each((c) => `Talk to ${c.name} through the bars`),
    available: openNow,
    minutes: 20,
    perform(ctx) {
      const c = chosen(ctx);
      if (!c) return;
      const { game } = ctx;
      const day = Math.floor(ctx.world.time / MINUTES_PER_DAY);
      const h = heldOf(ctx.world, c.id)!;
      const again = h.visited === day;
      game.addStats(me(ctx), { 'need.social': 8 });
      game.relate(c.id, me(ctx), { [AXES.affection]: again ? 1 : 6, [AXES.trust]: again ? 0.5 : 4, [AXES.familiarity]: 3 });
      if (!again) game.remember(c.id, [me(ctx)], `${game.char(me(ctx)).name} came to see me in jail.`, { kind: 'life', salience: 7 });
      game.setFlag(c.id, 'held', { ...h, visited: day } as never);
      tell(ctx, 'jail.see', c, { what: h.what, left: forHours(Math.max(1, Math.ceil((h.until - ctx.world.time) / 60))) });
    },
  });
  api.action({
    ...base,
    id: 'jail.feed',
    label: 'Bring something',
    visible: (ctx) => there(ctx).length > 0 && food(ctx).length > 0,
    variants: (ctx) =>
      there(ctx).flatMap((c) =>
        food(ctx)
          .slice(0, 2)
          .map((id) => ({ key: c.id, label: `Give ${first(c)} ${ctx.game.content.items.get(id)!.label.toLowerCase()}`, data: id })),
      ),
    available: openNow,
    minutes: 5,
    perform(ctx) {
      const c = chosen(ctx);
      const id = String(ctx.variant?.data ?? '');
      if (!c || !ctx.game.has(me(ctx), id)) return;
      ctx.game.give(me(ctx), id, -1);
      ctx.game.addStats(c.id, { 'need.food': 25 });
      ctx.game.relate(c.id, me(ctx), { [AXES.affection]: 4, [AXES.trust]: 2 });
      tell(ctx, 'jail.fed.them', c, {}, 'good');
    },
  });
  api.action({
    ...base,
    id: 'jail.redeem',
    label: 'Pay for somebody',
    visible: (ctx) => there(ctx).length > 0 && ctx.game.content.stats.has(MONEY),
    variants: each((c) => `Pay so that ${first(c)} can go home`),
    available(ctx) {
      const c = chosen(ctx);
      if (!c) return true;
      const sum = priceOf(heldOf(ctx.world, c.id)!);
      return ctx.game.stat(me(ctx), MONEY) >= sum ? openNow(ctx) : `That would be ${money(sum)}, and you don’t have it.`;
    },
    description: 'What they owe, and then they are out.',
    minutes: 15,
    perform(ctx) {
      const c = chosen(ctx);
      if (c) buyOut(ctx.game, me(ctx), c.id);
    },
  });
  const food = (ctx: ActionCtx): Id[] =>
    Object.keys(ctx.actor.inventory).filter((id) => ctx.actor.inventory[id]! > 0 && ctx.game.content.items.get(id)?.tags.includes('food'));
}
