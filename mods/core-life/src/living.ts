// Residents living their day where you can see it: setting off early enough to arrive on time, being out on the street
// while they travel, and doing something believable at each place. Everything here comes from the saved world, so every
// view (and a server with no view at all) agrees on who is where and what they're doing.

import {
  minuteOfDay,
  routineAt,
  TICK,
  type Character,
  type Game,
  type Id,
  type ModApi,
  type Place,
  type RoomDef,
  type RoomSpotDef,
  type RoutineBlock,
  type World,
} from '@lifesim/engine';
import { joined } from './grounds';
import { busMinutes, distanceKm, walkMinutes } from './index';
import { isAsleep, isResident } from './lives';
import { levelOf, roomsOfPlace, spotsOfRoom } from './rooms';

/** Where anyone travelling between places is. Hidden, so nobody can go "to" it or counts as company there. */
export const STREET: Id = 'street';

/** Longer walks than this go by bus. */
const WALK_LIMIT = 30;
/** Nobody spends longer than this getting anywhere. */
const LONGEST = 60;

export interface ResidentTrip {
  from: Id;
  to: Id;
  start: number;
  until: number;
  mode: 'walk' | 'bus';
  /** Stopped by the player for a word: where they're standing, in street metres when known. */
  paused?: { place: Id; until: number; x?: number; z?: number };
}

const savedTrip = (c: Character | undefined) => c?.flags.trip as unknown as ResidentTrip | undefined;

/** The journey a resident is on, or null when they're somewhere. */
export function tripOf(c: Character | undefined): ResidentTrip | null {
  return c?.location === STREET ? (savedTrip(c) ?? null) : null;
}

/** Where a resident stopped to talk on the street, or null. */
export function pausedTripOf(c: Character | undefined, t: number): ResidentTrip | null {
  const trip = savedTrip(c);
  return trip?.paused && trip.paused.until > t && c!.location === trip.paused.place ? trip : null;
}

/** Do residents travel and keep busy, or just appear where they're due? */
export const livingDays = (game: Game) => !game.content.worldOptions.get('core-life.daily-life') || game.option('core-life.daily-life') !== 'simple';

/** How a resident gets from one place to another, and how long that takes, in whole ticks. */
export function residentRoute(game: Game, from: Id, to: Id): { mode: ResidentTrip['mode']; minutes: number } {
  const a = game.world.places[from];
  const b = game.world.places[to];
  const km = a && b ? distanceKm(game, a, b) : 1;
  const walk = walkMinutes(km);
  const mode = walk > WALK_LIMIT ? 'bus' : 'walk';
  const minutes = Math.min(LONGEST, mode === 'bus' ? Math.min(walk, busMinutes(km)) : walk);
  return { mode, minutes: Math.max(TICK, Math.ceil(minutes / TICK) * TICK) };
}

interface Appointment {
  place: Id;
  from: number;
  until: number;
  /** Going there side by side with the player, who does the travelling. */
  together?: boolean;
}
const appointmentAt = (c: Character, t: number) => {
  const a = c.flags.appointment as unknown as Appointment | undefined;
  return a && t >= a.from && t < a.until ? a : null;
};

/** Somewhere they have to stay for a while, whatever else they had in mind: locked up, or sitting with somebody. */
export interface StayPut {
  place: Id;
  until: number;
  /** Which room of it, and what they are doing there: "waiting to be let out". */
  room?: string;
  doing?: string;
}
const putOf = (c: Character, t: number): StayPut | null => {
  const s = c.flags.stayPut as unknown as StayPut | undefined;
  return s && t < s.until ? s : null;
};
export const stayingPut = (c: Character, t: number): Id | null => putOf(c, t)?.place ?? null;
/** They are there from now on, until then. */
export function stayPut(game: Game, who: Id, place: Id, until: number, more: Pick<StayPut, 'room' | 'doing'> = {}): void {
  game.setFlag(who, 'stayPut', { place, until, ...more } as never);
  if (game.char(who).location !== place) game.emit('move', { who, to: place });
}
export function goAgain(game: Game, who: Id): void {
  if (game.world.characters[who]?.flags.stayPut) game.setFlag(who, 'stayPut', null);
}

/** Where they mean to be at time t. */
export function dueAt(c: Character, t: number): Id | undefined {
  return stayingPut(c, t) ?? appointmentAt(c, t)?.place ?? routineAt(c, t)?.at ?? c.homeId;
}

/** Someone setting off or turning up, for whoever is watching. */
type Seen = (c: Character, from: Id, to: Id, how: 'leaves' | 'arrives') => void;

/** Move everyone along their day. Runs once a tick. */
export function moveResidents(game: Game, seen: Seen): void {
  const t = game.world.time;
  const living = livingDays(game);
  for (const c of Object.values(game.world.characters)) {
    if (c.isPlayer || c.activity || !c.routine || c.flags.fallen || c.flags.lost) continue;
    if (pausedTripOf(c, t) || stayingPut(c, t) === c.location) continue;
    const want = dueAt(c, t);
    const trip = tripOf(c);
    if (trip) {
      if (living && t < trip.until) continue;
      const to = living || !want ? trip.to : want;
      if (!game.world.places[to]) continue;
      game.emit('move', { who: c.id, to });
      seen(c, trip.from, to, 'arrives');
      // Just passing through (home between work and the park): they may have to be off again already.
    }
    const from = c.location;
    const go = (to: Id | undefined): to is Id =>
      // Nobody can walk to another piece of ground, or to a ship that has left it.
      !!to &&
      to !== from &&
      !!game.world.places[to] &&
      (from === STREET || !game.world.places[from] || joined(game.world, game.world.places[from], game.world.places[to]));
    let to = go(want) ? want : undefined;
    // Time to themselves: leave early enough to be where they're due next. Going home can wait until they're done.
    if (!to && living && !routineAt(c, t) && !appointmentAt(c, t)) {
      for (let ahead = TICK; ahead <= LONGEST; ahead += TICK) {
        const next = (appointmentAt(c, t + ahead) ?? { place: routineAt(c, t + ahead)?.at }).place;
        if (!go(next)) continue;
        if (residentRoute(game, from, next).minutes >= ahead) to = next;
        break;
      }
    }
    if (!to) continue;
    if (living && from !== STREET && game.world.places[from] && !appointmentAt(c, t)?.together) {
      const { mode, minutes } = residentRoute(game, from, to);
      game.emit('resident.depart', { who: c.id, to, until: t + minutes, mode });
      game.emit('move', { who: c.id, to: STREET });
      seen(c, from, to, 'leaves');
      continue;
    }
    game.emit('move', { who: c.id, to });
    seen(c, from, to, 'leaves');
    seen(c, from, to, 'arrives');
  }
}

/** Ask someone passing by to stop for a word. They wait with you a while, then carry on. */
export function stopResident(game: Game, who: Id, at?: { x: number; z: number }): boolean {
  const c = game.world.characters[who];
  const trip = tripOf(c);
  if (!trip || trip.mode !== 'walk') return false;
  const place = game.player.location;
  game.emit('resident.stop', { who, place, until: game.world.time + STOP_FOR, ...(at ?? {}) });
  game.emit('move', { who, to: place });
  return true;
}
const STOP_FOR = 2 * TICK;

// ---- what they're doing there ------------------------------------------------------------------

export interface LivingActCtx {
  game: Game;
  who: Character;
  place: Place;
  /** In their own home. */
  home: boolean;
  minute: number;
  block: RoutineBlock | null;
  need(id: string): number;
}

/** Something residents do with their time. Mods add more with `api.registry<LivingActDef>('living-acts')`. */
export interface LivingActDef {
  id: Id;
  /** As in "Mara is ...": "making something to eat". */
  label: string;
  /** Spot or room tags it can be done at; the first that exists wins. */
  tags: string[];
  /** Body animation in the visual modes. */
  motion: string;
  /** How likely, against the others that fit; 0 = not now. */
  weight(ctx: LivingActCtx): number;
  /** Nobody gets up from this to lend a hand. */
  absorbed?: boolean;
}

export interface ResidentDoing {
  act: Id;
  label: string;
  motion: string;
  room: RoomDef;
  spot: RoomSpotDef;
  busy: boolean;
}

const near = (minute: number, ...hours: number[]) => hours.some((h) => Math.abs(minute - h * 60) <= 75);

const ACTS: LivingActDef[] = [
  { id: 'cook', label: 'cooking', tags: ['cook'], motion: 'cooking', weight: (c) => (c.home && near(c.minute, 7.5, 12.5, 18.5) ? 5 : 0) },
  {
    id: 'eat',
    label: 'having something to eat',
    tags: ['eat'],
    motion: 'eating-drinking',
    weight: (c) => (near(c.minute, 8, 13, 19) ? 3 : c.home ? 0.5 : 1),
  },
  { id: 'dishes', label: 'doing the dishes', tags: ['dishes'], motion: 'cooking', weight: (c) => (c.home && near(c.minute, 9, 14, 20.5) ? 2 : 0) },
  {
    id: 'groom',
    label: 'freshening up',
    tags: ['groom'],
    motion: 'reaching',
    absorbed: true,
    weight: (c) => (c.home && near(c.minute, 7, 22) ? 2 : 0),
  },
  { id: 'drink', label: 'having a drink', tags: ['order'], motion: 'eating-drinking', weight: () => 3 },
  { id: 'read', label: 'reading', tags: ['books', 'study'], motion: 'reading', weight: (c) => (c.place.tags.includes('library') ? 5 : 1) },
  { id: 'exercise', label: 'working out', tags: ['workout'], motion: 'exercise', weight: () => 5 },
  { id: 'stretch', label: 'stretching', tags: ['studio', 'workout'], motion: 'stretching', weight: () => 1.5 },
  { id: 'browse', label: 'looking around', tags: ['shop', 'clothes'], motion: 'reaching', weight: (c) => (c.home ? 0 : 3) },
  { id: 'laundry', label: 'doing laundry', tags: ['laundry'], motion: 'reaching', weight: () => 3 },
  { id: 'wardrobe', label: 'picking out clothes', tags: ['clothes'], motion: 'reaching', weight: (c) => (c.home && near(c.minute, 7.5, 18) ? 2 : 0) },
  {
    id: 'tidy',
    label: 'tidying up',
    tags: ['relax', 'laundry', 'cook'],
    motion: 'folding',
    weight: (c) => (c.home && near(c.minute, 10, 17) ? 1.5 : 0),
  },
  {
    id: 'shower',
    label: 'taking a shower',
    tags: ['shower'],
    motion: 'reaching',
    absorbed: true,
    weight: (c) => (c.home && near(c.minute, 7, 21.5) ? 2 : 0),
  },
  { id: 'relax', label: 'taking it easy', tags: ['relax', 'tv'], motion: 'lounging', weight: () => 2 },
  { id: 'hang-out', label: 'hanging out', tags: ['social', 'games'], motion: 'talking', weight: (c) => (c.home ? 0.5 : 2) },
];
export const BUILTIN_LIVING_ACTS: readonly LivingActDef[] = ACTS;
const WORK: Omit<LivingActDef, 'weight'> = { id: 'work', label: 'working', tags: ['work'], motion: 'working' };
const SLEEP: Omit<LivingActDef, 'weight'> = { id: 'sleep', label: 'asleep', tags: ['bed'], motion: 'sleeping' };
/** Someone who isn't themselves uses nothing they find. */
const KEPT: Omit<LivingActDef, 'weight'> = { id: 'kept', label: 'staying where they are', tags: [], motion: 'idle' };
const ADRIFT: Omit<LivingActDef, 'weight'> = { id: 'adrift', label: 'swaying on their feet', tags: [], motion: 'adrift' };
const IDLE: Omit<LivingActDef, 'weight'> = { id: 'idle', label: 'about', tags: [], motion: 'idle' };

/** Rooms a guest has no business in. */
const PRIVATE_ROOMS = new Set(['bathroom', 'bedroom', 'locker']);
/** Liking the player this much, they help. */
const HELPS_FROM = 30;
/** How long someone sticks with one thing. */
const SPELL = 45;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

type Seat = { room: RoomDef; spot: RoomSpotDef };

/** What every resident at a place is doing and where, worked out together so two people don't take one seat. */
function planPlace(game: Game, place: Place): Map<Id, ResidentDoing> {
  const out = new Map<Id, ResidentDoing>();
  const rooms = roomsOfPlace(place);
  if (!rooms.length) return out;
  const t = game.world.time;
  const minute = minuteOfDay(t);
  const seats: Seat[] = rooms.flatMap((room) => spotsOfRoom(room).map((spot) => ({ room, spot })));
  const used = new Map<RoomSpotDef, number>();
  const pinned = (game.world.flags.npcSpots as Record<Id, Record<Id, { room: string; spot: string; until?: number }>> | undefined)?.[place.id];
  const acts = [...ACTS, ...(game.content.customRegistry<LivingActDef>('living-acts')?.all() ?? [])];

  const here = Object.values(game.world.characters)
    .filter((c) => !c.isPlayer && c.location === place.id && !pausedTripOf(c, t))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const who of here) {
    const block = routineAt(who, t);
    const atWork = !!who.activity || (!!block?.busy && block.at === place.id);
    const home = who.homeId === place.id;
    const spell = `${who.id}:${place.id}:${Math.floor((t + Math.floor(hash(who.id) * SPELL)) / SPELL)}`;

    const fits = (s: Seat, tag: string) => s.spot.tags?.includes(tag) && !s.spot.tags.includes('entry');
    const open = (s: Seat) => (used.get(s.spot) ?? 0) < (s.spot.capacity ?? 1);
    // Nor do visitors wander into bedrooms, or down to the cellar.
    const allowed = (s: Seat) => home || (!PRIVATE_ROOMS.has(s.room.id) && !s.room.tags?.includes('private') && levelOf(s.room) >= 0);
    // The place's own work spots are for staff.
    const forGuests = (s: Seat) => atWork || !s.spot.tags?.includes('work') || (s.spot.tags?.includes('study') ?? false);
    const seatFor = (tags: readonly string[]): Seat | undefined => {
      for (const tag of tags) {
        const free = seats.filter((s) => fits(s, tag) && open(s) && allowed(s) && forGuests(s));
        if (free.length) return free[Math.floor(hash(`${spell}:${tag}`) * free.length)];
      }
      return undefined;
    };
    const anySeat = () => {
      const ok = seats.filter((s) => allowed(s) && forGuests(s) && !s.spot.tags?.includes('entry'));
      const pool = ok.filter(open).length ? ok.filter(open) : ok.length ? ok : seats;
      return pool[Math.floor(hash(`${spell}:any`) * pool.length)]!;
    };
    const settle = (act: Omit<LivingActDef, 'weight'>, seat: Seat, label = act.label) => {
      used.set(seat.spot, (used.get(seat.spot) ?? 0) + 1);
      out.set(who.id, { act: act.id, label, motion: act.motion, room: seat.room, spot: seat.spot, busy: atWork });
    };

    const put = putOf(who, t);
    const kept = put?.room ? seats.filter((s) => s.room.id === put.room) : [];
    if (kept.length) {
      settle(KEPT, kept.find(open) ?? kept[0]!, put!.doing);
      continue;
    }
    if (who.flags.lost) {
      const stands = seats.filter((s) => s.spot.posture === 'stand' && open(s));
      settle(ADRIFT, stands[Math.floor(hash(`${spell}:adrift`) * stands.length)] ?? anySeat());
      continue;
    }
    if (atWork) {
      const spots = seats.filter((s) => fits(s, 'work'));
      // Nowhere set aside for staff: they do what the place is for, like an instructor joining the class.
      const act = acts.find((a) => a.id === block?.act) ?? (spots.length ? undefined : acts.find((a) => a.id !== 'relax' && seatFor(a.tags)));
      settle(act ?? WORK, (act && seatFor(act.tags)) ?? spots.find(open) ?? spots[0] ?? anySeat(), block?.doing || WORK.label);
      continue;
    }
    if (home && isResident(who) && isAsleep(game, who, t)) {
      const mine = who.homeId !== game.player.homeId;
      const bed = mine ? seatFor(SLEEP.tags) : undefined;
      settle(SLEEP, bed ?? seatFor(['relax', 'tv']) ?? anySeat());
      continue;
    }
    const pin = pinned?.[who.id];
    const held = pin && (pin.until ?? 0) > t ? seats.find((s) => s.room.id === pin.room && s.spot.id === pin.spot) : undefined;
    const ctx: LivingActCtx = { game, who, place, home, minute, block, need: (id) => game.stat(who.id, id) };
    const options = acts
      .map((act) => ({ act, seat: held && act.tags.some((tag) => fits(held, tag)) ? held : held ? undefined : seatFor(act.tags) }))
      .filter((o): o is { act: LivingActDef; seat: Seat } => !!o.seat)
      .map((o) => ({ ...o, w: o.act.id === block?.act && block.at === place.id ? 40 : Math.max(0, o.act.weight(ctx)) }))
      .filter((o) => o.w > 0);
    let roll = hash(spell) * options.reduce((n, o) => n + o.w, 0);
    const pick = options.find((o) => (roll -= o.w) < 0) ?? options.at(-1);
    if (pick) settle(pick.act, pick.seat);
    else settle(IDLE, held ?? anySeat());
  }
  return out;
}

const plans = new WeakMap<World, { key: string; byPlace: Map<Id, Map<Id, ResidentDoing>> }>();

/** What a resident is doing at the place they're at, or null when they're not in any room of it. */
/** Would they drop what they are at to lend the player a hand? Friends do, unless they work, sleep or are in the shower. */
export function lendsAHand(game: Game, who: Id): boolean {
  if (game.axis(who, game.player.id, 'affection') < HELPS_FROM) return false;
  const doing = residentDoing(game, who);
  if (!doing) return true;
  if (doing.busy || [WORK.id, SLEEP.id, KEPT.id, ADRIFT.id].includes(doing.act)) return false;
  const acts = [...ACTS, ...(game.content.customRegistry<LivingActDef>('living-acts')?.all() ?? [])];
  return !acts.find((a) => a.id === doing.act)?.absorbed;
}

export function residentDoing(game: Game, who: Id): ResidentDoing | null {
  const { world } = game;
  const place = world.places[world.characters[who]?.location ?? ''];
  if (!place) return null;
  // Everything the plan reads can only change with the clock or with an event.
  const key = `${world.time}:${game.log.length}:${game.log.at(-1)?.seq ?? 0}`;
  let cached = plans.get(world);
  if (cached?.key !== key) plans.set(world, (cached = { key, byPlace: new Map() }));
  let plan = cached.byPlace.get(place.id);
  if (!plan?.has(who)) cached.byPlace.set(place.id, (plan = planPlace(game, place)));
  return plan.get(who) ?? null;
}

export function registerLiving(api: ModApi): void {
  api.defineRegistry<LivingActDef>('living-acts');
  api.worldOption({
    id: 'core-life.daily-life',
    label: "Residents' days",
    type: 'select',
    default: 'full',
    description: 'Full: people walk or ride between places and you can meet them on the way. Simple: they just turn up where they are due.',
    options: [
      { value: 'full', label: 'Full' },
      { value: 'simple', label: 'Simple' },
    ],
  });
  api.event<{ who: Id; to: Id; until: number; mode: ResidentTrip['mode'] }>({
    id: 'resident.depart',
    noise: true,
    reduce(world, d) {
      const c = world.characters[d.who];
      if (!c) return;
      world.places[STREET] ??= {
        id: STREET,
        name: 'Out on the street',
        district: world.places[c.location]?.district ?? Object.keys(world.districts)[0]!,
        kind: 'street',
        viewpoint: 'exterior',
        tags: [],
        description: 'On the way somewhere.',
        public: false,
        hidden: true,
      };
      c.flags.trip = { from: c.location, to: d.to, start: world.time, until: d.until, mode: d.mode };
    },
  });
  api.event<{ who: Id; place: Id; until: number; x?: number; z?: number }>({
    id: 'resident.stop',
    noise: true,
    reduce(world, { who, ...paused }) {
      const trip = savedTrip(world.characters[who]);
      if (trip) world.characters[who]!.flags.trip = { ...trip, paused };
    },
  });
}
