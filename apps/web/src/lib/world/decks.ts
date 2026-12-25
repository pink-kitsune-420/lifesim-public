import type { PropPart } from './prop-parts';

// Something that moves and has a floor to walk on. A deck is laid out round the middle of what it belongs to, with the
// front toward +z, and whoever stands on it has a place there that goes along wherever the thing itself goes.

export interface Spot {
  x: number;
  z: number;
}
/** Something standing on a deck. `solid` things are walked round. */
export interface Fixture extends Spot {
  w: number;
  d: number;
  /** From the deck up. */
  y: number;
  h: number;
  solid?: true;
  parts: PropPart[];
}
export interface Deck {
  /** How high the boards are above the ride's own zero. */
  y: number;
  /** Half as wide as there is to walk on, at so many metres from the middle, from the stern to the bow. */
  sides: readonly (readonly [z: number, half: number])[];
  fixtures: readonly Fixture[];
  /** Where to stand to steer. */
  helm: Spot;
  /** Places to sit, and which way they face. */
  seats: readonly (Spot & { yaw: number })[];
  /** Everything below and round the floor. */
  hull: PropPart[];
}
interface Placed extends Spot {
  yawRad: number;
}

/** Shoulders, for somebody on deck. */
const BODY = 0.26;

export function onDeckToWorld(ride: Placed, p: Spot): Spot {
  const [s, c] = [Math.sin(ride.yawRad), Math.cos(ride.yawRad)];
  return { x: ride.x + p.x * c + p.z * s, z: ride.z + p.z * c - p.x * s };
}
export function worldToDeck(ride: Placed, p: Spot): Spot {
  const [s, c] = [Math.sin(ride.yawRad), Math.cos(ride.yawRad)];
  const [dx, dz] = [p.x - ride.x, p.z - ride.z];
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

/** Half the width of the floor there; 0 past either end. */
export function halfAt(deck: Deck, z: number): number {
  const { sides } = deck;
  for (let i = 1; i < sides.length; i++) {
    const [[z0, h0], [z1, h1]] = [sides[i - 1]!, sides[i]!];
    if (z >= z0 && z <= z1) return h0 + ((z - z0) / (z1 - z0)) * (h1 - h0);
  }
  return 0;
}
/** The nearest there is to stand to a point on the deck. */
export function keepOnDeck(deck: Deck, p: Spot): Spot {
  const [stern, bow] = [deck.sides[0]![0] + BODY, deck.sides.at(-1)![0] - BODY];
  let z = Math.max(stern, Math.min(bow, p.z));
  // Where it narrows, back to where there is room to stand.
  while (z > 0 && halfAt(deck, z) < BODY) z -= 0.05;
  let x = p.x;
  // Round one thing can be into the next, or to where the rail is nearer.
  for (let turn = 0; turn < 4; turn++) {
    const half = Math.max(0, halfAt(deck, z) - BODY);
    x = Math.max(-half, Math.min(half, x));
    const f = deck.fixtures.find((q) => q.solid && Math.abs(x - q.x) < q.w / 2 + BODY - 1e-6 && Math.abs(z - q.z) < q.d / 2 + BODY - 1e-6);
    if (!f) break;
    const [ox, oz] = [f.w / 2 + BODY - Math.abs(x - f.x), f.d / 2 + BODY - Math.abs(z - f.z)];
    // Out by the shorter way, unless that is over the side.
    const beside = f.x + Math.sign(x - f.x || 1) * (f.w / 2 + BODY);
    if (ox < oz && Math.abs(beside) <= half) x = beside;
    else z = f.z + Math.sign(z - f.z || 1) * (f.d / 2 + BODY);
  }
  return { x, z };
}
/** From one point toward another, as far as there is floor, sliding along whatever is in the way. */
export function walkDeck(deck: Deck, from: Spot, to: Spot): Spot {
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.1));
  let at = from;
  for (let i = 0; i < steps; i++) at = keepOnDeck(deck, { x: at.x + (to.x - from.x) / steps, z: at.z + (to.z - from.z) / steps });
  return at;
}
export const deckParts = (deck: Deck): PropPart[] => [...deck.hull, ...deck.fixtures.flatMap((f) => f.parts)];

/** Somebody on the deck of what they ride, and not at the wheel. */
export interface Aboard extends Spot {
  /** Which way they face, against the way the deck points. */
  yaw: number;
  vx: number;
  vz: number;
  sits?: boolean;
  /** Where they are walking to by themselves. */
  to?: Spot | null;
}
