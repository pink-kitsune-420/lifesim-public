// Being held: what is kept about it, and how it begins and ends. Setting-free.
import type { Game, Id, Json, World } from '@lifesim/engine';
import { MINUTES_PER_DAY, minuteOfDay } from '@lifesim/engine';
import { layCharge, type Charge } from '@lifesim/mod-combat';
import { enterRoom, goAgain, say } from '@lifesim/mod-core-life';
import { jailOf, jailPlace, type JailDef, type Sentence } from './jails';
import { makeRoom } from './others';

export const JAILED = 'jail.on';
export const LENGTH = 'jail.length';
/** How much longer or shorter than usual. */
export const LENGTHS = { short: 0.5, usual: 1, long: 2, severe: 4 } as const;
/** When somebody comes with something to eat, in minutes of the day. */
export const MEALS = [7 * 60 + 30, 12 * 60 + 30, 18 * 60 + 30] as const;
/** How long somebody has for work they owe. */
const TO_DO_IT = 3 * MINUTES_PER_DAY;

/** Somebody who can't go where they like. */
export interface Held {
  as: 'cell' | 'stocks' | 'stay';
  place: Id;
  room?: string;
  /** Which cell of the room, counted from 0: nobody shares one. */
  nr?: number;
  what: string;
  since: number;
  until: number;
  /** Their things, looked after until they come out. */
  kept: Record<Id, number>;
  /** What has been brought and not eaten yet. */
  plate?: string;
  /** Scratches on the wall. */
  marks: number;
  washed?: number;
  /** What it would have cost to be let off. */
  fine?: number;
  /** Hours worked off. */
  worked?: number;
  /** When they will be heard, whether they have been, and since when they have stood there. */
  hearing?: number;
  heard?: boolean;
  court?: number;
  /** Their cell, while they are up in court or have a visitor, and the place it is in if that is another. */
  cell?: string;
  jail?: Id;
  /** Across a table from whoever has come to see them, since then. */
  table?: number;
  /** Who will say something for them, and who has been told: `at` is when they get here. */
  speaks?: Id;
  asked?: { id: Id; at?: number }[];
  /** Who is at the bars, and until when. `visited`: the last day somebody came; `seen`: those who have been. */
  visitor?: { id: Id; until: number };
  visited?: number;
  seen?: Id[];
  /** Who sits on the benches while they are heard. */
  benches?: Id[];
  /** Out in the yard since then, and the last day they were. */
  yard?: number;
  aired?: number;
  /** The last day they asked for a favour. */
  asks?: number;
  /** Until then, whoever has the keys is looking the other way. */
  unseen?: number;
  /** How far the door has come loose, and whether that has been noticed. */
  loose?: number;
  ran?: boolean;
}
/** Let go on a promise to come and be heard, with money left behind. */
export interface Bailed {
  what: string;
  place: Id;
  sum: number;
  /** Between these two they are expected. */
  from: number;
  to: number;
  hours: number;
  fine: number;
  /** Whose money it is, if not theirs. */
  by?: Id;
  speaks?: Id;
  worked?: number;
  told?: boolean;
  benches?: Id[];
}
/** Got out by themselves: what they left behind. */
export interface Run {
  place: Id;
  at: number;
  kept: Record<Id, number>;
}
/** Hours of work somebody owes. */
export interface Owed {
  what: string;
  task: string;
  hours: number;
  by: number;
}
/** What somebody has been held for, oldest first. */
export interface Stay {
  what: string;
  at: number;
  hours: number;
}

const flag = <T>(world: World, who: Id, key: string): T | null => (world.characters[who]?.flags[key] as unknown as T | undefined) ?? null;
export const heldOf = (world: World, who: Id): Held | null => flag<Held>(world, who, 'held');
export const owedOf = (world: World, who: Id): Owed | null => flag<Owed>(world, who, 'owesWork');
export const staysOf = (world: World, who: Id): readonly Stay[] => flag<Stay[]>(world, who, 'stays') ?? [];
export const runOf = (world: World, who: Id): Run | null => flag<Run>(world, who, 'run');
/** Everybody held at a place, and those out in front of it. */
export const heldAt = (world: World, place: Id): Id[] =>
  Object.values(world.characters)
    .filter((c) => heldOf(world, c.id)?.place === place)
    .map((c) => c.id);

/** Not in their cell just now: being heard, with a visitor, or out in the yard. */
export const outOfCell = (h: Held): boolean => h.court !== undefined || h.table !== undefined || h.yard !== undefined;
/** Everybody with a cell in that room, whether they are in it just now or not. */
export const cellsTaken = (world: World, place: Id, room: string | undefined): Id[] =>
  Object.values(world.characters)
    .filter((c) => {
      const h = heldOf(world, c.id);
      return !!h && (h.jail ?? h.place) === place && (h.cell ?? h.room) === room;
    })
    .map((c) => c.id);

/** The first cell in there that nobody has. */
export function freeCell(world: World, place: Id, room: string | undefined): number {
  const taken = new Set(cellsTaken(world, place, room).map((id) => heldOf(world, id)!.nr ?? 0));
  let n = 0;
  while (taken.has(n)) n++;
  return n;
}
/** Whoever was there because of them has no reason to stay. */
export function sendHome(game: Game, h: Pick<Held, 'visitor' | 'benches'> | null): void {
  for (const id of [h?.visitor?.id, ...(h?.benches ?? [])]) if (id && game.world.characters[id] && !heldOf(game.world, id)) goAgain(game, id);
}

/** Clothes stay on, and nobody takes away what somebody needs to be well. */
const LEFT = /^(clothes|garment|sold:clothes|medicine|medical|health|aid|worn|jewellery)$/;
export function handedIn(game: Game, who: Id): Record<Id, number> {
  const out: Record<Id, number> = {};
  for (const [id, n] of Object.entries(game.char(who).inventory)) {
    if (n > 0 && !game.content.items.get(id)?.tags.some((t) => LEFT.test(t))) out[id] = n;
  }
  return out;
}

export const lengthOf = (game: Game): number => LENGTHS[game.option<string>(LENGTH) as keyof typeof LENGTHS] ?? 1;
/** What a charge comes to here, in this world and with these options. */
export function sentenceFor(game: Game, who: Id, c: Pick<Charge, 'hours'>): { jail: JailDef; by: Sentence; hours: number } {
  const jail = jailOf(game);
  const hours = Math.max(1, Math.round(c.hours * lengthOf(game)));
  let by: Sentence = jail.small && c.hours <= jail.small.upTo ? jail.small : jail.long;
  // Nowhere to be kept to.
  if (by.as === 'stay' && !game.world.places[game.char(who).homeId ?? '']) by = jail.long.as === 'cell' ? jail.long : by;
  return { jail, by, hours: by.as === 'work' ? Math.max(1, Math.min(12, Math.ceil(hours / 2))) : hours };
}
export const forHours = (h: number): string => (h >= 48 ? `${Math.round(h / 24)} days` : h === 1 ? 'an hour' : `${h} hours`);

/** Nobody under 18 is ever held. */
const grown = (game: Game, who: Id): boolean => (game.char(who).age ?? 0) >= 18;
export const jailsOn = (game: Game, who: Id): boolean => game.option<boolean>(JAILED) !== false && grown(game, who);

/** They go along. `cell`: to the cells, however short it is, since that has been decided. */
export function take(game: Game, who: Id, c: Charge, cell = false): void {
  const usual = sentenceFor(game, who, c);
  const { jail } = usual;
  const by = cell ? jail.long : usual.by;
  const hours = cell ? Math.max(1, Math.round(c.hours * lengthOf(game))) : usual.hours;
  const now = () => game.world.time;
  if (by.as === 'work') {
    const before = owedOf(game.world, who);
    game.setFlag(who, 'owesWork', { what: c.what, task: by.task ?? 'Help out', hours: hours + (before?.hours ?? 0), by: now() + TO_DO_IT } as never);
    game.narrate(`${by.taken} ${forHours(hours)[0]!.toUpperCase()}${forHours(hours).slice(1)} of it, within three days.`, 'info');
    return;
  }
  const home = game.char(who).homeId;
  const place = by.as === 'stay' ? home! : jailPlace(game, jail)?.id;
  if (!place) return;
  // A walk there, with somebody on either side.
  if (game.char(who).location !== place) {
    game.emit('move', { who, to: place });
    game.advance(15);
  }
  if (by.as === 'cell') makeRoom(game, place, by.room);
  const held: Held = {
    as: by.as,
    place,
    ...(by.as === 'cell' && by.room ? { room: by.room, nr: freeCell(game.world, place, by.room) } : {}),
    what: c.what,
    since: now(),
    until: now() + hours * 60,
    kept: by.as === 'cell' ? handedIn(game, who) : {},
    marks: 0,
    fine: c.fine,
    ...(cell ? { heard: true } : {}),
    // It is known here how the last time ended.
    ...(runOf(game.world, who) ? { ran: true } : {}),
  };
  game.emit('jail.in', { who, held });
  if (held.room && who === game.world.playerId) enterRoom(game, place, held.room);
  game.narrate(by.taken, 'warn');
  if (Object.keys(held.kept).length) game.narrate(`Your things go into ${jail.kept}. You get a receipt.`, 'info');
  game.remember(who, [], `Was held for ${c.what}.`, { kind: 'life', salience: 8 });
  // Those who would lie awake over it hear of it first.
  for (const other of Object.values(game.world.characters)) {
    if (other.isPlayer || other.id === who || game.axis(other.id, who, 'rel.affection') < 40) continue;
    game.remember(other.id, [who], `${game.char(who).name} was locked up for ${c.what}.`, { kind: 'life', salience: 7 });
  }
}

/** The door opens. Whatever happened, nobody is ever left behind it. `over`: another line than the usual one. */
export function release(game: Game, who: Id, how: { quietly?: boolean; over?: string; vars?: Record<string, string> } = {}): void {
  const h = heldOf(game.world, who);
  if (!h) return;
  const jail = jailOf(game);
  const room = h.cell ?? h.room;
  const by = h.as === jail.small?.as && (!room || room === jail.small.room) ? jail.small : jail.long;
  sendHome(game, h);
  game.emit('jail.out', { who, at: game.world.time });
  if (how.quietly) return;
  game.narrate(how.over ? say(game, how.over, how.vars ?? {}, { who }) : by.over, 'good');
  if (Object.keys(h.kept).length) game.narrate(`Out of ${jail.kept} come your things. You count them. It is all there.`, 'info');
  game.interrupt('You are free to go.');
}

/** When somebody next comes with something to eat. */
export function nextMeal(t: number): number {
  const day = t - minuteOfDay(t);
  return MEALS.map((m) => day + m).find((at) => at > t) ?? day + MINUTES_PER_DAY + MEALS[0];
}
export const nextMorning = (t: number): number => {
  const day = t - minuteOfDay(t);
  return day + 7 * 60 > t ? day + 7 * 60 : day + MINUTES_PER_DAY + 7 * 60;
};

/** Every quarter of an hour, for whoever is held: food, the end of it, and no harm meanwhile. */
export function stepHeld(game: Game, who: Id): void {
  const h = heldOf(game.world, who);
  if (!h) return;
  if (game.char(who).location !== h.place) return release(game, who, { quietly: true });
  if (game.world.time >= h.until) return release(game, who);
  if (h.as === 'stay') return;
  const nth = MEALS.findIndex((m) => {
    const past = minuteOfDay(game.world.time) - m;
    return past >= 0 && past < 15;
  });
  if (nth >= 0) {
    game.emit('jail.meal', { who, plate: jailOf(game).meals[nth] ?? null });
    if (!game.content.actions.get(game.char(who).activity?.action ?? '')?.id.startsWith('jail.'))
      game.narrate(say(game, h.as === 'stocks' ? 'jail.fed' : 'jail.meal', { food: lower(jailOf(game).meals[nth]!) }, { who }), 'info');
  }
  keepWell(game, who);
}
const lower = (s: string) => s[0]!.toLowerCase() + s.slice(1);
/** Nobody comes to harm in there, however long it is. */
export function keepWell(game: Game, who: Id): void {
  for (const [need, least] of [
    ['need.food', 25],
    ['need.energy', 20],
    ['need.hygiene', 20],
    ['need.social', 15],
    ['need.fun', 12],
  ] as const) {
    const now = game.stat(who, need);
    if (now < least) game.addStats(who, { [need]: least - now });
  }
}

/** Work that was owed, and wasn't done. */
export function stepOwed(game: Game, who: Id): void {
  const o = owedOf(game.world, who);
  if (!o || game.world.time < o.by) return;
  game.setFlag(who, 'owesWork', null);
  layCharge(game, who, { what: `${o.what}, and not putting it right`, fine: 20 + o.hours * 15, hours: Math.min(72, 12 + o.hours * 3) });
  game.narrate('You said you would put it right, and you didn’t. That has been noticed.', 'warn');
}

export const asJson = (h: Held): Json => h as unknown as Json;
