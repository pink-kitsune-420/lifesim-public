import type { Deck, Fixture } from './decks';
import { DEFAULT_PROP_COLORS, shade, type PropPart } from './prop-parts';

// Boats, drawn once in metres with the bow toward +Z. The hull sits a little below the surface, so the water closes
// round it in every view.

const TAR = '#6d4527';
const OAK = '#b98a57';
const DARK = '#4b3322';
const CANVAS = '#efe6d2';

/** The outline of a hull seen from above, from the middle: square-ish at the stern, coming to a point at the bow. */
function outline(w: number, d: number, bluff = 0.16): [number, number][] {
  const side = [0.62, 0.86, 1, 1, 0.94, 0.76, 0.44, bluff];
  const right = side.map((k, i): [number, number] => [(k * w) / 2, (i / (side.length - 1) - 0.5) * d]);
  return [...right, ...right.map(([x, z]): [number, number] => [-x, z]).reverse()];
}

const block = (y: number, h: number, w: number, d: number, c: string, taper: number, cap?: string): PropPart => ({
  s: 'rock',
  x: 0,
  y,
  z: 0,
  w,
  h,
  d,
  c,
  taper,
  pts: outline(w, d),
  ...(cap ? { cap } : {}),
});
const flat = (y: number, w: number, d: number, c: string): PropPart => ({ s: 'poly', x: 0, y, z: 0, w: 0, h: 0, d: 0, c, pts: outline(w, d) });
const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: string): PropPart => ({ s: 'box', x, y, z, w, h, d, c });

/** How high the seat of a small boat is above the water. */
export const THWART = 0.36;

export function buildBoat(kind: 'rowboat' | 'sail', w: number, d: number, accent = DEFAULT_PROP_COLORS.accent, resting = true): PropPart[] {
  const rim = 0.4;
  const hull: PropPart[] = [
    block(-0.12, rim + 0.12, w * 0.92, d * 0.95, kind === 'sail' ? accent : TAR, 1.08, OAK),
    flat(rim + 0.004, w * 0.86, d * 0.89, DARK),
    box(0, rim - 0.02, -d * 0.08, w * 0.88, 0.05, 0.26, OAK),
    box(0, rim - 0.02, -d * 0.34, w * 0.74, 0.05, 0.3, OAK),
  ];
  if (kind === 'rowboat') return resting ? [...hull, ...[-1, 1].map((s) => box(s * w * 0.2, rim + 0.03, 0.05, 0.06, 0.05, d * 0.74, OAK))] : hull;
  const mast = d * 0.16;
  return [
    ...hull,
    { s: 'cyl', x: 0, y: rim, z: mast, w: 0.09, h: 3.9, d: 0.09, c: OAK },
    box(0, rim + 0.62, mast - d * 0.27, 0.06, 0.06, d * 0.54, OAK),
    // The sail, narrowing to the masthead.
    ...Array.from({ length: 8 }, (_, i): PropPart => {
      const len = d * 0.52 * (1 - i / 8.6);
      return box(0, rim + 0.7 + i * 0.37, mast - 0.04 - len / 2, 0.035, 0.375, len, i === 5 ? accent : CANVAS);
    }),
  ];
}

/** How hard they pull, from how fast the boat is going. */
export const rowingPull = (speed: number) => Math.min(1, Math.abs(speed) / 0.6);

/** The two oars of someone rowing, `t` seconds in; `pull` is 0 with the blades still. */
export function oars(w: number, t: number, pull: number): PropPart[] {
  const phase = t * 3.1;
  const reach = Math.cos(phase) * 0.62 * pull;
  const dip = Math.max(-0.12, Math.sin(phase) * 0.34 * pull);
  const n = 16;
  return [-1, 1].flatMap((s) =>
    Array.from({ length: n }, (_, i): PropPart => {
      const k = i / (n - 1);
      const blade = i >= n - 3;
      const out = w * 0.18 + k * 1.75;
      return box(s * out, 0.5 - k * 0.36 + dip * k, 0.16 + reach * k, 0.13, 0.05, blade ? 0.17 : 0.06, blade ? OAK : shade(OAK, -0.12));
    }),
  );
}

/** A fishing boat riding at anchor. */
export function fishingBoat(): PropPart[] {
  const [w, d] = [3.2, 9];
  return [
    block(-0.3, 1.5, w * 0.9, d * 0.94, '#3f6f8f', 1.1, OAK),
    flat(1.205, w * 0.86, d * 0.88, '#8d6a48'),
    box(0, 1.2, -d * 0.18, w * 0.55, 1.7, 2.2, '#efe6d2'),
    box(0, 2.9, -d * 0.18, w * 0.65, 0.14, 2.5, '#b5563f'),
    { s: 'cyl', x: 0, y: 1.2, z: d * 0.12, w: 0.16, h: 4.6, d: 0.16, c: OAK },
    box(0, 3.6, d * 0.12 - 1, 0.1, 0.1, 2.2, OAK),
    box(w * 0.18, 1.2, d * 0.28, 0.9, 0.55, 0.8, '#c9a86a'),
  ];
}

const HULL_SIDES = [0.62, 0.86, 1, 1, 0.94, 0.76, 0.44, 0.16];
/** A strip along both sides of the hull, `from` to `to` metres above the boards, in lengths that each have their own place. */
function bulwark(w: number, d: number, deckY: number, from: number, to: number, c: string, posts: boolean): Fixture[] {
  const at = (i: number): [number, number] => [(HULL_SIDES[i]! * w * 0.93) / 2, (i / 7 - 0.5) * d * 0.95];
  const out: Fixture[] = [];
  const length = (x0: number, z0: number, x1: number, z1: number) => {
    const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2];
    const run = Math.hypot(x1 - x0, z1 - z0);
    const [nx, nz] = [((z1 - z0) / run) * 0.03, (-(x1 - x0) / run) * 0.03];
    const pts: [number, number][] = [
      [x0 - x - nx, z0 - z - nz],
      [x1 - x - nx, z1 - z - nz],
      [x1 - x + nx, z1 - z + nz],
      [x0 - x + nx, z0 - z + nz],
    ];
    // The same way round whichever side it is on, so that it faces outwards.
    const area = pts.reduce((sum, p, i) => sum + p[0] * pts[(i + 1) % 4]![1] - pts[(i + 1) % 4]![0] * p[1], 0);
    const strip: PropPart = { s: 'rock', x, y: deckY + from, z, w: Math.abs(x1 - x0) + 0.06, h: to - from, d: Math.abs(z1 - z0) + 0.06, c, taper: 1, pts: area > 0 ? pts : pts.reverse() }; // prettier-ignore
    out.push({
      x, z, w: Math.abs(x1 - x0) + 0.06, d: Math.abs(z1 - z0) + 0.06, y: 0, h: to,
      parts: posts ? [strip, { s: 'cyl', x: x0, y: deckY, z: z0, w: 0.05, h: to, d: 0.05, c }] : [strip],
    }); // prettier-ignore
  };
  for (const side of [-1, 1])
    for (let i = 0; i < 7; i++) {
      const [[x0, z0], [x1, z1]] = [at(i), at(i + 1)];
      length(side * x0, z0, side * x1, z1);
    }
  // Across the stern and the very tip of the bow.
  length(-at(0)[0], at(0)[1], at(0)[0], at(0)[1]);
  length(-at(7)[0], at(7)[1], at(7)[0], at(7)[1]);
  return out;
}
const floorOf = (w: number, d: number): Deck['sides'] => HULL_SIDES.map((k, i) => [(i / 7 - 0.5) * d * 0.95, (k * w * 0.9) / 2 - 0.05] as const);
const stand = (y0: number, x: number, z: number, w: number, d: number, h: number, parts: PropPart[], solid = true): Fixture => ({
  x, z, w, d, h, y: 0, ...(solid ? { solid: true as const } : {}), parts: parts.map((p) => ({ ...p, x: p.x + x, y: p.y + y0, z: p.z + z })),
}); // prettier-ignore

/** A motor boat with a cabin forward, a wheel behind it, and room to walk all the way round. */
function cabinBoat(w: number, d: number, accent: string): Deck {
  const y = 0.62;
  const [white, wood, glass, metal] = ['#eef0ee', '#c79a63', '#3d5a6c', '#c3cad0'];
  const [cz, cw, cd, ch] = [0, w * 0.37, d * 0.25, 1.45];
  const aft = -cd / 2;
  return {
    y,
    sides: floorOf(w, d),
    helm: { x: 0, z: cz + aft - 0.62 },
    seats: [-0.55, 0.55].map((x) => ({ x, z: -d * 0.38 + 0.06, yaw: 0 })),
    hull: [
      block(-0.3, y + 0.3, w * 0.9, d * 0.94, white, 1.1, wood),
      block(-0.02, 0.2, w * 0.945, d * 0.975, accent, 1.02),
      flat(y + 0.004, w * 0.93, d * 0.93, wood),
      // Planks.
      ...Array.from({ length: 5 }, (_, i) => box((i - 2) * w * 0.14, y + 0.004, -d * 0.12, 0.015, 0.008, d * 0.58, shade(wood, -0.2))),
    ],
    fixtures: [
      stand(y, 0, cz, cw, cd, ch, [
        box(0, 0, 0, cw, ch, cd, white),
        ...[-1, 1].flatMap((s) => [-0.26, 0.26].map((k) => box((s * cw) / 2, 0.72, cd * k, 0.03, 0.42, cd * 0.36, glass))),
        box(0, 0.72, cd / 2, cw * 0.78, 0.42, 0.03, glass),
        box(0, ch, 0, cw + 0.2, 0.09, cd + 0.3, accent),
        // The wheel, on the back of it.
        box(0, 0.62, aft - 0.07, 0.7, 0.36, 0.14, wood),
        { s: 'ball', x: 0, y: 0.78, z: aft - 0.17, w: 0.44, h: 0.44, d: 0.05, c: DARK },
        { s: 'ball', x: 0, y: 0.93, z: aft - 0.2, w: 0.14, h: 0.14, d: 0.05, c: metal },
      ]),
      stand(y, 0, -d * 0.415, w * 0.5, 0.42, 0.45, [box(0, 0, 0, w * 0.5, 0.36, 0.42, white), box(0, 0.36, 0, w * 0.5, 0.08, 0.44, accent)]),
      ...bulwark(w, d, y, 0.72, 0.77, metal, true),
    ],
  };
}

/** A small old sailing ship: one mast, one broad sail, a hatch amidships and a tiller aft. */
function cog(w: number, d: number, accent: string): Deck {
  const y = 0.85;
  const mast = d * 0.1;
  const long = d * 0.46;
  return {
    y,
    sides: floorOf(w, d),
    helm: { x: 0.36, z: -d * 0.34 },
    seats: [{ x: -0.1, z: -d * 0.12 + 0.1, yaw: 0 }],
    hull: [
      block(-0.35, y + 0.35, w * 0.9, d * 0.92, TAR, 1.045, OAK),
      block(y - 0.3, 0.12, w * 0.965, d * 0.97, shade(TAR, 0.18), 1),
      flat(y + 0.004, w * 0.93, d * 0.93, OAK),
      ...Array.from({ length: 7 }, (_, i) => box((i - 3) * w * 0.12, y + 0.004, -d * 0.08, 0.015, 0.008, d * 0.62, shade(OAK, -0.22))),
    ],
    fixtures: [
      stand(y, 0, mast, 0.24, 0.24, 6.4, [{ s: 'cyl', x: 0, y: 0, z: 0, w: 0.2, h: 6.4, d: 0.2, c: DARK }]),
      // High enough to walk under.
      {
        ...stand(
          y, 0, mast - long / 2 - 0.1, 0.1, long, 6.1,
          [
            box(0, 2.15, 0, 0.09, 0.09, long, OAK),
            // Straight up along the mast, and slanting back from it at the other edge.
            ...([[0, 1.55, CANVAS], [1.55, 2.4, accent], [2.4, 3.8, CANVAS]] as const).map(([from, to, c]): PropPart => {
              const at = (h: number) => long * (1 - h / 5.1);
              const [low, high] = [at(from), at(to)];
              const foot: [number, number][] = [[0.02, -low / 2], [0.02, low / 2], [-0.02, low / 2], [-0.02, -low / 2]];
              return { s: 'rock', x: 0, y: 2.24 + from, z: (long - low) / 2, w: 0.04, h: to - from, d: low, c, pts: foot, taper: high / low, lean: [0, (low - high) / 2] };
            }), // prettier-ignore
          ],
          false,
        ), // prettier-ignore
        y: 2.1,
        h: 4,
      },
      stand(y, 0, -d * 0.12, 1.1, 0.9, 0.42, [box(0, 0, 0, 1.1, 0.34, 0.9, TAR), box(0, 0.34, 0, 1.16, 0.07, 0.96, OAK)]),
      stand(y, 0, d * 0.29, 0.55, 0.55, 0.6, [{ s: 'cyl', x: 0, y: 0, z: 0, w: 0.55, h: 0.6, d: 0.55, c: OAK }]),
      stand(y, 0, -d * 0.41, 0.1, 0.9, 0.85, [box(0, 0.76, 0.1, 0.08, 0.08, 1.3, OAK), box(0, 0, -0.4, 0.14, 0.8, 0.14, DARK)], false),
      ...bulwark(w, d, y, 0, 0.42, shade(TAR, 0.1), false),
    ],
  };
}
const decks = new Map<string, Deck>();
export function boatDeck(kind: 'cabin' | 'cog', w: number, d: number, accent = DEFAULT_PROP_COLORS.accent): Deck {
  const key = `${kind}:${w}:${d}:${accent}`;
  let deck = decks.get(key);
  if (!deck) decks.set(key, (deck = kind === 'cabin' ? cabinBoat(w, d, accent) : cog(w, d, accent)));
  return deck;
}
