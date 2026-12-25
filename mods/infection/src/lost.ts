// Those who have turned: how they fight, where they go, and what comes of being near them. They are slow and never
// give up, a loud noise brings them, and in between they stand about where people used to be.
import type { Character, Game, Id } from '@lifesim/engine';
import {
  boutOf,
  fallenOf,
  isLost,
  sendOff,
  startFight,
  violenceOf,
  wound,
  type BlowEffect,
  type FightingStyle,
  type Foe,
  type Weapon,
} from '@lifesim/mod-combat';
import { canTurn, casesOf, expose, lostOf, outbreak } from './cases';
import { strainOf, strains, type Way } from './strains';

export const TEETH: Weapon = {
  id: 'teeth-and-nails',
  label: 'Teeth and nails',
  swing: { cut: 23, pierce: 0, blunt: 18 },
  thrust: { cut: 0, pierce: 36, blunt: 6 },
  reach: 0.55,
  heft: 0.75,
  verbs: { thrust: 'bite', high: 'claw', side: 'claw', low: 'claw' },
  look: 'none',
};
export const CLUTCHING: FightingStyle = {
  id: 'clutching',
  label: 'Clutching',
  description: 'No guard, no sense and no end to it.',
  weapons: [TEETH.id],
  practice: 'fists',
  hands: 1,
  guard: 'parry-arms',
  hold: 'clutch',
  strokes: { high: 'Claw', side: 'Grab', low: 'Drag', thrust: 'Bite' },
  guards: ['Arms up', 'Arms low'],
  pace: 1.35,
  // Nobody takes this up.
  unheard: () => true,
};

/** What there is to call them. Someone you knew is still called that. */
export const lostName = (game: Game, who: Id): string => (game.rel(game.player.id, who).flags.knowsName ? game.char(who).name : 'one of the lost');

/** What somebody who has turned is like to face. */
export function lostFoe(game: Game, who: Id): Foe | null {
  const c = game.world.characters[who];
  if (!isLost(c) || !lostOf(c)) return null;
  return {
    id: who,
    called: lostName(game, who),
    skill: 16,
    likes: 'thrust',
    style: CLUTCHING.id,
    weapon: TEETH.id,
    armed: true,
    nerve: 100,
    givesOut: 20,
    purse: 0,
    relentless: true,
    downFor: 4 * 60,
    demand: `${cap(lostName(game, who))} turns towards the sound of you.`,
    says: { start: 'It doesn’t say anything. It only comes.' },
  };
}
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** A wound from one of them may be more than a wound. */
export const BITES: BlowEffect = {
  id: 'infection.bites',
  landed(game, blow, by, on) {
    const l = lostOf(game.world.characters[by]);
    if (l && blow.severity) expose(game, on, l.strain, blow.stroke === 'thrust' ? 'bite' : 'scratch', { from: by, zone: blow.zone });
  },
};

export const lostAt = (game: Game, place: Id): Character[] =>
  Object.values(game.world.characters).filter((c) => c.location === place && isLost(c) && !fallenOf(c));

/** Something that would end them is already in them. */
export const doomed = (game: Game, who: Id): boolean =>
  canTurn(game, who) && Object.keys(casesOf(game, who)).some((id) => strainOf(game, id)?.ends === 'turns');
/** One of them is near, and nothing has happened yet: the moment to keep, for whoever keeps moments. */
export const inDanger = (game: Game, who: Id): boolean =>
  outbreak(game) && canTurn(game, who) && !doomed(game, who) && lostAt(game, game.char(who).location).length > 0;

/** Where a noise came from that they are still going towards. */
export interface Noise {
  place: Id;
  until: number;
}
export const noiseOf = (game: Game): Noise | null => {
  const n = game.world.flags.lostHeard as unknown as Noise | undefined;
  return n && n.until > game.world.time ? n : null;
};
/** Something loud: everyone lost in that part of town comes to see. */
export const makeNoise = (game: Game, place: Id, minutes = 150): void =>
  void game.emit('infection.noise', { place, until: game.world.time + minutes });

/** Doors that are kept shut against them. */
export const SAFE = 'safe-house';
const boardedOf = (game: Game): Record<Id, number> => (game.world.flags.boarded as unknown as Record<Id, number> | undefined) ?? {};
/** Until when the boards over its doors and windows will hold. Null where there are none. */
export const boardedUntil = (game: Game, id: Id): number | null => {
  const until = boardedOf(game)[id];
  return until !== undefined && until > game.world.time ? until : null;
};
export const isSafe = (game: Game, id: Id): boolean => !!game.world.places[id]?.tags.includes(SAFE) || boardedUntil(game, id) !== null;
/** How long fresh boards hold, if nothing leans on them. */
const HOLD = 5 * 1440;
/** Nail it shut. Whoever is lying there out cold is carried outside first. */
export function boardUp(game: Game, id: Id): void {
  const here = game.world.places[id]!;
  const out = Object.values(game.world.places).find(
    (p) => p.id !== id && p.district === here.district && p.tags.includes('outdoors') && openTo(game, p.id),
  );
  for (const c of Object.values(game.world.characters))
    if (out && c.location === id && isLost(c) && fallenOf(c)?.how === 'out') game.emit('move', { who: c.id, to: out.id });
  game.emit('infection.boards', { place: id, until: game.world.time + HOLD });
}
const openTo = (game: Game, id: Id): boolean => {
  const p = game.world.places[id];
  return !!p && !!p.public && !p.hidden && !isSafe(game, id);
};

/** Half an hour of wandering. */
export function wander(game: Game): void {
  const noise = noiseOf(game);
  const bout = boutOf(game.world);
  // They can't get in, but they can lean on it.
  const held = noise && boardedUntil(game, noise.place);
  if (held) {
    const { district } = game.world.places[noise.place]!;
    const at = Object.values(game.world.characters).filter(
      (c) => isLost(c) && !fallenOf(c) && c.location !== noise.place && game.world.places[c.location]?.district === district,
    ).length;
    if (at) {
      game.emit('infection.boards', { place: noise.place, until: held - Math.min(6, at) * 120 });
      if (noise.place === game.player.location) game.narrate('Something leans on the boards, and goes on leaning.', 'warn');
    }
  }
  for (const c of Object.values(game.world.characters)) {
    if (!isLost(c) || fallenOf(c) || bout?.foe === c.id) continue;
    const here = game.world.places[c.location];
    const district = here?.district;
    let to: Id | undefined;
    if (noise && openTo(game, noise.place) && game.world.places[noise.place]!.district === district) to = noise.place;
    else if (game.rng.next() < 0.1) {
      const near = Object.values(game.world.places).filter((p) => p.district === district && openTo(game, p.id));
      to = near[Math.floor(game.rng.next() * near.length)]?.id;
    }
    if (!to || to === c.location) continue;
    game.emit('move', { who: c.id, to });
    if (to === game.player.location) game.narrate(`Something shuffles in: ${lostName(game, c.id)}.`, 'warn');
  }
}

const REACH: Record<string, number> = { few: 0.02, some: 0.05, many: 0.11 };
/** What happens to other people who are where they are. Most see it coming and go. */
export function amongOthers(game: Game): void {
  if (violenceOf(game) === 'training') return;
  const risk = REACH[game.option<string>('infection.spread')] ?? REACH.some!;
  for (const c of Object.values(game.world.characters)) {
    const l = lostOf(c);
    const place = game.world.places[c.location];
    if (!l || fallenOf(c) || !place || place.hidden) continue;
    for (const o of game.presentAt(place.id)) {
      if (o.isPlayer || o.age < 18) continue;
      const roll = game.rng.next();
      if (roll < risk) {
        const bite = game.rng.next() < 0.5;
        const way: Way = bite ? 'bite' : 'scratch';
        const zone = bite ? 'forearms' : 'shoulders';
        wound(game, o.id, bite ? 'pierce' : 'cut', zone, 1, way);
        expose(game, o.id, l.strain, way, { from: c.id, zone });
        if (place.id === game.player.location)
          game.narrate(`${cap(lostName(game, c.id))} has hold of ${game.displayName(game.player.id, o.id)} before anyone can shout.`, 'bad');
      }
      if (roll < 0.6) sendOff(game, o.id, 240);
    }
  }
}

/** The air of a closed room they have been in. */
export function breatheIn(game: Game): void {
  const airborne = strains(game).filter((s) => s.catches.air);
  if (!airborne.length) return;
  for (const c of game.people()) {
    const place = game.world.places[c.location];
    if (isLost(c) || fallenOf(c) || !place || place.hidden || place.tags.includes('outdoors') || !lostAt(game, place.id).length) continue;
    if (game.has(c.id, 'filter-mask') > 0) continue;
    for (const s of airborne) game.as(c.id, () => expose(game, c.id, s.id, 'air'));
  }
}

/** Stay where they are for long enough and one of them finds you. */
export function closeIn(game: Game): void {
  const me = game.player;
  if (violenceOf(game) === 'training' || boutOf(game.world) || fallenOf(me) || me.age < 18) return;
  const near = lostAt(game, me.location);
  if (!near.length || game.rng.next() > 0.2 + near.length * 0.1) return;
  const it = near[Math.floor(game.rng.next() * near.length)]!;
  game.interrupt(`${cap(lostName(game, it.id))} has found you.`);
  startFight(game, me.id, it.id);
}
