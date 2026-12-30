import type { OccupantProfile } from '@lifesim/bundled';
import { scalePropParts, type PropPart } from './prop-parts';
import type { Team } from './teams';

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
  /** Where it is closed in. Without this it is open to the sky. */
  cabin?: Cabin;
  rotors?: readonly Rotor[];
  /** Whoever steers it sits. */
  helmSits?: true;
  /** How much higher up than the floor they do. */
  helmUp?: number;
  /** What pulls it. */
  team?: Team;
  /** There is a way through down the middle, between the seats. */
  aisle?: true;
  /** Too low to stand up in: whoever is aboard sits, and climbs from seat to seat. */
  low?: true;
  /** Whoever drives sits in front in a cab of their own, and the rest of it is boards to stand on. */
  cab?: true;
  /** It has nothing to get onto: whoever has the helm walks there, and it comes along. */
  afoot?: true;
  /** Physical seat height above deck floor when scaled for a non-standard tradition. */
  seatHeightM?: number;
  /** Physical interior cabin headroom when scaled for a non-standard tradition. */
  headroomM?: number;
  /** Scale multiplier relative to standard vehicle dimensions (1 when unscaled). */
  scale?: number;
}

/** Scale a vehicle deck and its hull, fixtures, cabin, seats, and rotors by `(sx, sy, sz)`. */
export function scaleDeck(deck: Deck, sx: number, sy: number, sz = sx): Deck {
  if (Math.abs(sx - 1) < 1e-4 && Math.abs(sy - 1) < 1e-4 && Math.abs(sz - 1) < 1e-4) return deck;
  const sParts = (ps: readonly PropPart[]) => scalePropParts(ps, sx, sy, sz);
  return {
    ...deck,
    y: deck.y * sy,
    sides: deck.sides.map(([z, half]) => [z * sz, half * sx] as const),
    helm: { x: deck.helm.x * sx, z: deck.helm.z * sz },
    ...(deck.helmUp !== undefined ? { helmUp: deck.helmUp * sy } : {}),
    seats: deck.seats.map((st) => ({ x: st.x * sx, z: st.z * sz, yaw: st.yaw })),
    hull: sParts(deck.hull),
    fixtures: deck.fixtures.map((f) => ({
      ...f,
      x: f.x * sx,
      z: f.z * sz,
      w: f.w * sx,
      d: f.d * sz,
      y: f.y * sy,
      h: f.h * sy,
      parts: sParts(f.parts),
    })),
    ...(deck.cabin
      ? {
          cabin: {
            h: deck.cabin.h * sy,
            above: deck.cabin.above * sy,
            roof: sParts(deck.cabin.roof),
            sides: deck.cabin.sides.map((side) => ({
              ...side,
              x: side.x * sx,
              z: side.z * sz,
              w: side.w * sx,
              d: side.d * sz,
              h: side.h * sy,
              parts: sParts(side.parts),
            })),
          },
        }
      : {}),
    ...(deck.rotors
      ? {
          rotors: deck.rotors.map((r) => ({
            ...r,
            x: r.x * sx,
            y: r.y * sy,
            z: r.z * sz,
            reach: r.reach * Math.max(sx, sz),
            parts: sParts(r.parts),
          })),
        }
      : {}),
  };
}

/** True when an occupant physically fits inside this vehicle deck's cabin (open decks always fit). */
export function canFitInDeck(deck: Deck, occupant: OccupantProfile): boolean {
  if (!deck.cabin || deck.afoot) return true;
  const cabW = deck.sides.length ? Math.max(...deck.sides.map(([, half]) => half * 2)) : 1.6;
  const head = deck.headroomM ?? deck.cabin.h;
  return occupant.widthM <= cabW * 0.92 && occupant.heightM <= head * 1.65;
}
/** Whether there is anywhere on it for somebody who comes along. */
export const takesGuests = (deck: Deck): boolean => !deck.afoot && !(deck.low && !deck.seats.length);
/** Whether the drawn views leave out what stands before the inside: while somebody is about in there, and always in a car or a cab, where the roof would hide its driver. */
export const lookedInto = (ride: { spec: { deck?: Deck }; aboard?: unknown }): boolean =>
  !!ride.aboard || !!ride.spec.deck?.low || !!ride.spec.deck?.cab;
/** One side of a cabin, with openings for windows. `nx` and `nz` point outward. */
export interface CabinSide extends Spot {
  nx: number;
  nz: number;
  w: number;
  d: number;
  h: number;
  parts: PropPart[];
}
export interface Cabin {
  roof: PropPart[];
  /** How high the ceiling is above the boards, and how much there is on top of it. */
  h: number;
  above: number;
  sides: readonly CabinSide[];
}
/** Blades, drawn from their own middle, that go round while the engine runs: flat overhead, or upright on the nose. */
export interface Rotor {
  x: number;
  y: number;
  z: number;
  about: 'up' | 'ahead' | 'side';
  reach: number;
  parts: PropPart[];
  /** On top of the cabin, so it goes when the roof is taken off to look in. */
  over?: true;
}
/** Whether one side of a cabin stands between whoever looks and the inside; `towards` points from the deck to them. */
export const sideInTheWay = (side: Pick<CabinSide, 'nx' | 'nz'>, yawRad: number, towards: Spot): boolean => {
  const [s, c] = [Math.sin(yawRad), Math.cos(yawRad)];
  return (side.nx * c + side.nz * s) * towards.x + (side.nz * c - side.nx * s) * towards.z > 0.2;
};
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
/** The seat nearest to a point, but for the one at the wheel. */
export const nearestSeat = (deck: Deck, p: Spot): Deck['seats'][number] | undefined =>
  [...deck.seats].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
/** The seat to climb to from here, going this way over the deck. */
export function seatToward(deck: Deck, from: Spot, way: Spot): Deck['seats'][number] | null {
  let best: { seat: Deck['seats'][number]; far: number } | null = null;
  for (const seat of deck.seats) {
    const [dx, dz] = [seat.x - from.x, seat.z - from.z];
    const far = Math.hypot(dx, dz);
    if (far < 0.1 || (dx * way.x + dz * way.z) / (far * (Math.hypot(way.x, way.z) || 1)) < 0.6) continue;
    if (!best || far < best.far) best = { seat, far };
  }
  return best && best.seat;
}
/** The nearest there is to stand to a point on the deck. */
export function keepOnDeck(deck: Deck, p: Spot): Spot {
  if (deck.low) {
    const { x, z } = nearestSeat(deck, p) ?? deck.helm;
    return { x, z };
  }
  const [stern, bow] = [deck.sides[0]![0] + BODY, deck.sides.at(-1)![0] - BODY];
  let z = Math.max(stern, Math.min(bow, p.z));
  // Where it narrows, back to where there is room to stand.
  while (z > 0 && halfAt(deck, z) < BODY) z -= 0.05;
  const stands = (q: Spot) =>
    deck.fixtures.find((f) => f.solid && Math.abs(q.x - f.x) < f.w / 2 + BODY - 1e-6 && Math.abs(q.z - f.z) < f.d / 2 + BODY - 1e-6);
  /** Round one thing can be into the next, or to where the rail is nearer. */
  const settle = (from: Spot): Spot => {
    let { x, z } = from;
    for (let turn = 0; turn < 8; turn++) {
      const half = Math.max(0, halfAt(deck, z) - BODY);
      x = Math.max(-half, Math.min(half, x));
      const f = stands({ x, z });
      if (!f) break;
      // Out by the shortest way that has room: past its ends, or beside it, which also leads out from between two of them.
      const [past, by] = [f.d / 2 + BODY, f.w / 2 + BODY];
      const ends = [f.z - past, f.z + past].filter((q) => q >= stern && q <= bow).sort((a, b) => Math.abs(a - z) - Math.abs(b - z));
      const next = [f.x - by, f.x + by].filter((q) => Math.abs(q) <= half).sort((a, b) => Math.abs(a - x) - Math.abs(b - x));
      if (next.length && (!ends.length || turn > 2 || Math.abs(next[0]! - x) < Math.abs(ends[0]! - z))) x = next[0]!;
      else if (ends.length) z = ends[0]!;
      else break;
    }
    return { x, z };
  };
  const at = settle({ x: p.x, z });
  // Hemmed in there: by way of the middle.
  return stands(at) ? settle({ x: 0, z }) : at;
}
/** From one point toward another, as far as there is floor, sliding along whatever is in the way. */
export function walkDeck(deck: Deck, from: Spot, to: Spot): Spot {
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.1));
  let at = from;
  const [dx, dz] = [(to.x - from.x) / steps, (to.z - from.z) / steps];
  for (let i = 0; i < steps; i++) {
    const was = at;
    at = keepOnDeck(deck, { x: at.x + dx, z: at.z + dz });
    // Up against a seat, round it by way of the aisle.
    if (deck.aisle && Math.abs(dz) > Math.abs(dx) && Math.abs(at.z - was.z) < Math.abs(dz) * 0.3)
      at = keepOnDeck(deck, { x: at.x - Math.sign(at.x) * Math.min(Math.abs(at.x), Math.abs(dz)), z: was.z });
  }
  return at;
}
/** All of it but what goes round. */
export const deckBody = (deck: Deck): PropPart[] => [
  ...deck.hull,
  ...deck.fixtures.flatMap((f) => f.parts),
  ...(deck.cabin ? [...deck.cabin.sides.flatMap((q) => q.parts), ...deck.cabin.roof] : []),
];
/** The whole of it, standing still. */
export const deckParts = (deck: Deck): PropPart[] => [
  ...deckBody(deck),
  ...(deck.rotors ?? []).flatMap((r) => r.parts.map((p) => ({ ...p, x: p.x + r.x, y: p.y + r.y, z: p.z + r.z }))),
];
/** How tall it stands, to walk past or to fly over. */
export const deckTop = (deck: Deck): number => deck.y + (deck.cabin ? deck.cabin.h + deck.cabin.above : 1.6);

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

const footprints = new WeakMap<Deck, [number, number][][]>();
/** How far it reaches each way from its middle when it faces `yaw`, blades and all, in metres. */
export function reachOf(deck: Deck, yaw: number): { left: number; right: number; far: number; near: number; tall: number } {
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
  const out = { left: 0, right: 0, far: 0, near: 0, tall: deck.y + (deck.cabin ? deck.cabin.h + deck.cabin.above : 1.8) };
  const take = (a: number, b: number, r = 0) => {
    const [x, z] = [a * cos + b * sin, b * cos - a * sin];
    out.left = Math.max(out.left, r - x);
    out.right = Math.max(out.right, x + r);
    out.far = Math.max(out.far, r - z);
    out.near = Math.max(out.near, z + r);
  };
  for (const shape of footprint(deck)) for (const [a, b] of shape) take(a, b);
  for (const r of deck.rotors ?? []) if (r.about === 'up') take(r.x, r.z, r.reach);
  return out;
}
/** What all of it covers seen from straight above, piece by piece, for its shadow: every outline goes round the same way. */
export function footprint(deck: Deck): [number, number][][] {
  let out = footprints.get(deck);
  if (out) return out;
  const parts = [...deck.hull, ...deck.fixtures.flatMap((f) => f.parts), ...(deck.cabin?.roof ?? [])].filter((p) => p.w * p.d > 0.12);
  out = parts.map((p) => {
    const [w, d] = [p.w / 2, p.d / 2];
    // Something that widens upward covers what its top does.
    const [k, lean] = (p.taper ?? 1) > 1.2 ? [p.taper!, p.lean ?? [0, 0]] : [1, [0, 0]];
    const pts = (p.pts ?? [[-w, -d], [w, -d], [w, d], [-w, d]]).map(([x, z]): [number, number] => [p.x + x * k + lean[0]!, p.z + z * k + lean[1]!]); // prettier-ignore
    const area = pts.reduce((sum, [x, z], i) => sum + x * pts[(i + 1) % pts.length]![1] - pts[(i + 1) % pts.length]![0] * z, 0);
    return area < 0 ? pts.reverse() : pts;
  });
  footprints.set(deck, out);
  return out;
}
