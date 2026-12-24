// Animals as the world knows them: one saved record each, with what they need and who they trust. Hunger and the
// rest are worked out from the time that has passed, so a quiet day adds nothing to the save.
import type { Game, Id, World } from '@lifesim/engine';
import { worldPositionOf } from '@lifesim/mod-core-life';
import type { AnimalKind } from './kinds';

export type AnimalNeed = 'food' | 'coat' | 'rest' | 'company';
export const NEEDS: readonly AnimalNeed[] = ['food', 'coat', 'rest', 'company'];

export interface Bond {
  /** 0 to 100. */
  v: number;
  /** The day it last grew, and how much it has grown that day: friendship takes more than one afternoon. */
  day: number;
  today: number;
}

export interface Animal {
  id: Id;
  kind: Id;
  name: string;
  coat: string;
  /** Whoever it belongs to. */
  owner?: Id;
  /** Where it lives. */
  home: Id;
  /** Where it is, unless it is with someone. */
  at: Id;
  /** Walking with this person. */
  follows?: Id;
  /** Being ridden by whoever it follows. */
  ridden?: true;
  /** Pulling its owner's cart. */
  cart?: true;
  /** The exact spot it was left at outdoors. Without one it wanders near the place it is at. */
  spot?: { x: number; z: number; yaw: number };
  /** How it was when `since` was the time, each 0 to 100. */
  needs: Record<AnimalNeed, number>;
  since: number;
  bonds: Record<Id, Bond>;
  /** When it last gave milk or wool. */
  gave?: number;
}

const DAY = 1440;
/** Points lost in an hour, apart from food, which depends on the kind. */
const FADES = { coat: 100 / (24 * 7), company: 100 / (24 * 4) };
/** Points of rest that come back in an hour. */
const RESTS = 9;
/** The most a bond grows in a day. */
const BOND_A_DAY = 14;

export const animalsOf = (world: World) => (world.flags.animals as unknown as Record<Id, Animal> | undefined) ?? {};
export const animalKinds = (game: Game) => game.content.customRegistry<AnimalKind>('animal-kinds');
export const kindOf = (game: Game, a: Pick<Animal, 'kind'>): AnimalKind | undefined => animalKinds(game)?.get(a.kind);

/** The place it is at now. */
export const animalAt = (world: World, a: Animal): Id => (a.follows ? (world.characters[a.follows]?.location ?? a.at) : a.at);

const clamp = (n: number) => Math.max(0, Math.min(100, n));
const round = (n: number) => Math.round(n * 10) / 10;

/** What it needs right now. */
export function needsOf(game: Game, a: Animal): Record<AnimalNeed, number> {
  const kind = kindOf(game, a);
  const hours = Math.max(0, game.world.time - a.since) / 60;
  const { food, coat, rest, company } = a.needs;
  const hungry = food - (hours * 100) / (kind?.lastsHours ?? 30);
  // Grass at home keeps it going, if not contented.
  const grass = kind?.grazes && !a.follows && a.at === a.home ? Math.min(food, 55) : 0;
  return {
    food: clamp(Math.max(grass, hungry)),
    coat: clamp(coat - hours * FADES.coat),
    rest: clamp(rest + hours * RESTS),
    company: a.follows ? clamp(company + hours * 6) : clamp(company - hours * FADES.company),
  };
}

export const bondOf = (a: Animal, who: Id): number => a.bonds[who]?.v ?? 0;

/** How it feels about someone, in a word. */
export function feeling(a: Animal, who: Id): string {
  const v = bondOf(a, who);
  return v >= 75 ? 'devoted to you' : v >= 45 ? 'fond of you' : v >= 20 ? 'used to you' : v > 5 ? 'curious about you' : 'wary of you';
}

/** What is most the matter with it, or that nothing is. */
export function condition(needs: Record<AnimalNeed, number>): string {
  if (needs.food < 8) return 'starving';
  if (needs.food < 35) return 'hungry';
  if (needs.rest < 20) return 'worn out';
  if (needs.coat < 25) return 'muddy and matted';
  if (needs.company < 20) return 'lonely';
  return needs.food > 70 && needs.company > 60 ? 'content' : 'well enough';
}

export function saveAnimal(game: Game, a: Animal): void {
  game.emit('animals.set', { animal: a });
}

/**
 * Change an animal: `needs` are added to what it has now, `bond` to how well `who` is known. Bonds grow by a little
 * each day, more slowly with one that is neglected.
 */
export function tend(
  game: Game,
  a: Animal,
  who: Id,
  by: { needs?: Partial<Record<AnimalNeed, number>>; bond?: number; set?: Partial<Animal> },
): Animal {
  const now = needsOf(game, a);
  const needs = Object.fromEntries(NEEDS.map((n) => [n, round(clamp(now[n] + (by.needs?.[n] ?? 0)))])) as Record<AnimalNeed, number>;
  const bonds = { ...a.bonds };
  if (by.bond) {
    const day = Math.floor(game.world.time / DAY);
    const was = bonds[who] ?? { v: 0, day, today: 0 };
    const today = was.day === day ? was.today : 0;
    const want = by.bond > 0 ? by.bond * (now.food < 8 ? 0.4 : 1) : by.bond;
    const add = want > 0 ? Math.min(want, Math.max(0, BOND_A_DAY - today)) : want;
    bonds[who] = { v: round(clamp(was.v + add)), day, today: round(today + Math.max(0, add)) };
  }
  const { ...next } = { ...a, needs, bonds, since: game.world.time, ...by.set };
  for (const k of Object.keys(next) as (keyof Animal)[]) if (next[k] === undefined) delete next[k];
  saveAnimal(game, next);
  return next;
}

/** The animals someone can reach where they are. */
export function animalsHere(game: Game, who: Id): Animal[] {
  const { world } = game;
  const here = world.characters[who]?.location;
  const place = here ? world.places[here] : undefined;
  const pos = who === world.playerId ? worldPositionOf(world) : null;
  const beside = new Set(pos?.beside ?? []);
  return Object.values(animalsOf(world)).filter((a) => {
    if (a.follows === who || beside.has(a.id)) return true;
    // A passer-by's dog goes where they go.
    if (animalAt(world, a) !== here) return false;
    // Seen from a view that knows where everyone stands, only what is near counts.
    if (pos?.room === null) return false;
    // From inside a house, what grazes outside it is out of reach; a stable is where they live.
    return kindOf(game, a)?.indoors || !pos || !!place?.tags.includes('stable');
  });
}

/** The horse, say, that someone could ride from here, or why they can't. Null when they know of none. */
export function mountFor(game: Game, who: Id): { animal: Animal; kind: AnimalKind } | string | null {
  const mine = Object.values(animalsOf(game.world)).filter((a) => kindOf(game, a)?.ride && (a.owner === who || bondOf(a, who) >= 5));
  if (!mine.length) return null;
  const near = animalsHere(game, who).filter((a) => mine.some((m) => m.id === a.id));
  let why: string | null = null;
  for (const a of near.sort((p, q) => Number(!!q.ridden) - Number(!!p.ridden) || Number(q.owner === who) - Number(p.owner === who))) {
    const reason = rideReason(game, a, who);
    if (!reason) return { animal: a, kind: kindOf(game, a)! };
    why ??= reason;
  }
  if (why) return why;
  const own = mine.find((a) => a.owner === who);
  return own ? `${own.name} is at ${game.world.places[animalAt(game.world, own)]?.name ?? 'home'}.` : null;
}

/** Why someone can't get on this animal, or null when they can. */
export function rideReason(game: Game, a: Animal, who: Id): string | null {
  const kind = kindOf(game, a);
  if (!kind?.ride) return `${a.name} isn't for riding.`;
  if (a.owner && a.owner !== who) return `${a.name} isn't yours to ride.`;
  if (!a.owner) return `${a.name} has no saddle and no owner.`;
  if (a.follows && a.follows !== who) return `${a.name} is with someone.`;
  if (bondOf(a, who) < kind.ride.trustedAt) return `${a.name} won't let you up yet. Feed and brush first.`;
  const needs = needsOf(game, a);
  if (needs.food < 8) return `${a.name} is too hungry to carry you.`;
  if (needs.rest < 8 && !a.ridden) return `${a.name} is worn out and needs a rest.`;
  return null;
}
