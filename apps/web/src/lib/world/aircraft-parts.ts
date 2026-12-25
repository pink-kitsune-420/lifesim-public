import type { Cabin, CabinSide, Deck, Fixture } from './decks';
import { DEFAULT_PROP_COLORS, shade, type PropPart } from './prop-parts';

// Aircraft, drawn once in metres with the nose toward +Z and the wheels or skids on the ground. The cabin has real
// openings for windows, so whoever is inside can be seen, and can see out.

const WHITE = '#eef0ee';
const DARK = '#3b4148';
const METAL = '#aab2b9';
const SEAT = '#54657a';
const FLOOR = '#7d8790';

const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: string): PropPart => ({ s: 'box', x, y, z, w, h, d, c });
const ball = (x: number, y: number, z: number, w: number, h: number, d: number, c: string): PropPart => ({ s: 'ball', x, y, z, w, h, d, c });
/** The same outline, going round the way that faces outward. */
const wound = (pts: [number, number][]): [number, number][] => {
  const area = pts.reduce((sum, [x, z], i) => sum + x * pts[(i + 1) % pts.length]![1] - pts[(i + 1) % pts.length]![0] * z, 0);
  return area > 0 ? pts : [...pts].reverse();
};
/** A block seen from above as an outline, narrowing toward the top or the bottom. */
const block = (pts: [number, number][], y: number, z: number, h: number, c: string, taper: number, lean?: [number, number]): PropPart => {
  const reach = (i: 0 | 1) => Math.max(...pts.map((p) => Math.abs(p[i]))) * 2;
  return { s: 'rock', x: 0, y, z, w: reach(0), h, d: reach(1), c, taper, pts: wound(pts), ...(lean ? { lean } : {}) };
};
const stand = (y0: number, x: number, z: number, w: number, d: number, h: number, parts: PropPart[], solid = true, y = 0): Fixture => ({
  x, z, w, d, h, y, ...(solid ? { solid: true as const } : {}), parts: parts.map((p) => ({ ...p, x: p.x + x, y: p.y + y0 + y, z: p.z + z })),
}); // prettier-ignore

/** A seat facing forward. */
const chair = (y: number, x: number, z: number, w: number): Fixture =>
  stand(y, x, z, w, 0.42, 1.05, [
    box(0, 0, 0, w * 0.5, 0.32, 0.26, DARK),
    box(0, 0.32, 0, w, 0.12, 0.42, SEAT),
    box(0, 0.42, -0.19, w, 0.6, 0.1, SEAT),
    box(0, 0.9, -0.19, w * 0.6, 0.16, 0.11, shade(SEAT, 0.18)),
  ]);
/** Where to sit on one. */
const onChair = (x: number, z: number) => ({ x, z: z + 0.38, yaw: 0 });

interface Hull {
  /** Of the boards above the ground. */
  y: number;
  half: number;
  front: number;
  back: number;
  ceiling: number;
  /** Where the windows are, between the posts. */
  posts: readonly number[];
  accent: string;
}
const SILL = 0.82;
const HEAD = 1.52;
/** Panels below the windows, posts between them, and a strip above. */
function cabinOf({ y, half, front, back, ceiling, posts, accent }: Hull, onRoof: PropPart[], above: number): Cabin {
  const long = front - back;
  const mid = (front + back) / 2;
  const x = half + 0.05;
  const side = (s: 1 | -1): CabinSide => ({
    nx: s, nz: 0, x: s * x, z: mid, w: 0.1, d: long, h: ceiling,
    parts: [
      box(s * x, y - 0.02, mid, 0.08, SILL * 0.55, long, accent),
      box(s * x, y + SILL * 0.55 - 0.02, mid, 0.08, SILL * 0.45 + 0.02, long, WHITE),
      ...posts.map((z) => box(s * x, y + SILL, z, 0.08, HEAD - SILL, 0.12, WHITE)),
      box(s * x, y + HEAD, mid, 0.08, ceiling - HEAD, long, WHITE),
    ],
  }); // prettier-ignore
  const wide = half * 2 + 0.18;
  return {
    h: ceiling,
    above,
    roof: [box(0, y + ceiling, mid, wide, 0.09, long + 0.1, WHITE), ...onRoof],
    sides: [
      side(1),
      side(-1),
      {
        nx: 0, nz: -1, x: 0, z: back, w: wide, d: 0.1, h: ceiling,
        parts: [box(0, y - 0.02, back, wide, SILL * 0.55, 0.08, accent), box(0, y + SILL * 0.55 - 0.02, back, wide, ceiling - SILL * 0.55 + 0.02, 0.08, WHITE)],
      },
      {
        nx: 0, nz: 1, x: 0, z: front, w: wide, d: 0.1, h: ceiling,
        parts: [
          box(0, y - 0.02, front, wide, SILL * 0.9, 0.08, accent),
          ...[-1, 0, 1].map((s) => box(s * x, y + SILL * 0.88, front, s ? 0.1 : 0.05, HEAD + 0.1 - SILL * 0.88, 0.08, WHITE)),
          box(0, y + HEAD + 0.1, front, wide, ceiling - HEAD - 0.1, 0.08, WHITE),
        ],
      },
    ],
  }; // prettier-ignore
}
/** The dials in front of the pilots. */
const panel = (y: number, z: number, w: number): Fixture =>
  stand(y, 0, z, w, 0.2, 0.8, [
    box(0, 0.42, 0, w, 0.34, 0.2, DARK),
    ...[-0.62, -0.44, 0.44, 0.62].map((x) => ball(x, 0.52, -0.1, 0.14, 0.14, 0.03, '#dfe6ea')),
    box(0, 0.5, -0.1, 0.34, 0.18, 0.02, '#6fa8bd'),
  ]);
/** Four of them, resting across the body rather than along it. */
const blades = (reach: number, broad: number, c: string): PropPart[] =>
  [0.62, 0.62 + Math.PI / 2].map((turn, i) => {
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]): [number, number] => {
      const [x, z] = [a! * reach, (b! * broad) / 2];
      return [x * cos - z * sin, x * sin + z * cos];
    }); // prettier-ignore
    return block(pts, i * 0.002, 0, 0.03, c, 1);
  });
/** The body narrowing toward the tail, `long` metres back from `from`, its belly sweeping up to meet its back. */
const tail = (from: number, long: number, wide: number, slim: number, y: number, h: number, c: string, keel = 0.5): PropPart => {
  const half = (long * keel) / 2;
  const [w, s] = [(wide * keel) / 2, (slim * keel) / 2];
  const pts: [number, number][] = [[w, half], [s, -half], [-s, -half], [-w, half]]; // prettier-ignore
  return block(pts, y, from - half, h, c, 1 / keel, [0, -(long * (1 - keel)) / 2]);
};

function helicopter(accent: string): Deck {
  const hull: Hull = { y: 0.78, half: 1.08, front: 2.05, back: -2.1, ceiling: 1.95, posts: [-2.03, -0.85, 0.35, 1.98], accent };
  const { y, half, front, back, ceiling } = hull;
  const roof = y + ceiling;
  const seats = [-0.62, 0, 0.62].map((x) => [x, back + 0.4] as const);
  return {
    y,
    sides: [[back + 0.05, half], [front - 0.05, half]],
    helm: { x: -0.62, z: onChair(0, 1.0).z },
    helmSits: true,
    aisle: true,
    seats: [onChair(0.62, 1.0), ...seats.map(([x, z]) => onChair(x, z))],
    hull: [
      block([[-0.98, 1.9], [-1.1, -1.2], [-0.8, -2.2], [0.8, -2.2], [1.1, -1.2], [0.98, 1.9]], y - 0.4, 0, 0.4, accent, 1.04),
      box(0, y - 0.01, (front + back) / 2, half * 2, 0.012, front - back, FLOOR),
      // Skids.
      ...[-1, 1].flatMap((s) => [
        box(s * 1.15, 0.02, 0.1, 0.09, 0.09, 4.2, DARK),
        box(s * 1.15, 0.06, 2.28, 0.09, 0.09, 0.3, DARK),
        ...[-1.1, 1.1].map((z) => box(s * 1.02, 0.08, z, 0.07, 0.36, 0.07, DARK)),
      ]),
    ],
    fixtures: [
      ...[-0.62, 0.62].map((x) => chair(y, x, 1.0, 0.5)),
      ...seats.map(([x, z]) => chair(y, x, z, 0.56)),
      panel(y, front - 0.16, 1.7),
      // The nose, below where they look out.
      stand(y, 0, front + 0.45, 1.9, 0.9, 0.72, [
        { ...block([[-1.02, -0.45], [-0.78, 0.2], [-0.4, 0.5], [0.4, 0.5], [0.78, 0.2], [1.02, -0.45]], -0.4, 0, 1.08, accent, 0.72, [0, -0.12]) },
        ball(0, -0.3, 0.42, 0.24, 0.16, 0.16, '#f6e7b8'),
      ], false), // prettier-ignore
      // The tail.
      stand(y, 0, -4.35, 0.5, 4.5, 0.6, [
        tail(2.25, 4.5, 1.1, 0.26, 0.72, 0.72, WHITE, 0.62),
        box(0, 1.2, -1.75, 0.3, 0.26, 0.9, accent),
      ], false), // prettier-ignore
      stand(y, 0, -6.45, 0.14, 0.7, 1.5, [box(0, 0.75, 0, 0.1, 1.5, 0.62, accent), box(0, 1.2, 0.35, 1.7, 0.07, 0.42, accent)], false),
    ],
    cabin: cabinOf(
      hull,
      [box(0, roof + 0.09, -0.35, 1.15, 0.42, 2.5, WHITE), box(0, roof + 0.16, 0.92, 0.8, 0.26, 0.1, DARK), { s: 'cyl', x: 0, y: roof + 0.5, z: -0.2, w: 0.2, h: 0.46, d: 0.2, c: METAL }],
      0.96,
    ), // prettier-ignore
    rotors: [
      { x: 0, y: roof + 0.94, z: -0.2, about: 'up', reach: 4.7, over: true, parts: [...blades(4.7, 0.26, DARK), ball(0, -0.06, 0, 0.42, 0.16, 0.42, METAL)] },
      { x: 0.14, y: y + 1.95, z: -6.45, about: 'side', reach: 0.72, parts: [box(0, -0.72, 0, 0.03, 1.44, 0.12, DARK), box(0, -0.06, 0, 0.032, 0.12, 1.44, DARK)] },
    ],
  }; // prettier-ignore
}

function plane(accent: string): Deck {
  const hull: Hull = { y: 1.12, half: 1.04, front: 2.75, back: -3.3, ceiling: 1.92, posts: [-3.23, -2.2, -1.05, 0.12, 1.3, 2.68], accent };
  const { y, half, front, back, ceiling } = hull;
  const rows = [0.5, -0.7, -1.9];
  const wing = (s: 1 | -1): Fixture =>
    stand(y, s * 3.55, 0.25, 5.1, 1.7, 0.2, [
      { s: 'rock', x: 0, y: 0, z: 0, w: 5.1, h: 0.17, d: 1.7, c: WHITE, taper: 0.96, pts: wound(([[-2.55, 0.85], [2.3, 0.6], [2.55, 0.3], [2.55, -0.4], [2.3, -0.55], [-2.55, -0.85]] as const).map(([a, b]) => [a * s, b])) },
      box(s * 2.1, 0.172, 0, 0.5, 0.012, 1.0, accent),
    ], false, -0.42); // prettier-ignore
  return {
    y,
    sides: [[back + 0.05, half * 0.92], [-1.5, half], [front - 0.05, half]],
    helm: { x: -0.62, z: onChair(0, 1.72).z },
    helmSits: true,
    aisle: true,
    seats: [onChair(0.62, 1.72), ...rows.flatMap((z) => [-0.72, 0.72].map((x) => onChair(x, z)))],
    hull: [
      block([[-0.95, 2.75], [-1.05, -1.6], [-0.8, -3.3], [0.8, -3.3], [1.05, -1.6], [0.95, 2.75]], y - 0.42, 0, 0.42, accent, 1.04),
      box(0, y - 0.01, (front + back) / 2, half * 2, 0.012, front - back, FLOOR),
      // Wheels.
      ...[-1, 1].flatMap((s) => [box(s * 1.35, 0.3, 0.1, 0.1, 0.5, 0.14, METAL), ball(s * 1.35, 0, 0.1, 0.22, 0.56, 0.56, DARK)]),
      box(0, 0.3, 3.3, 0.1, 0.5, 0.12, METAL),
      ball(0, 0, 3.3, 0.2, 0.48, 0.48, DARK),
    ],
    fixtures: [
      ...[-0.62, 0.62].map((x) => chair(y, x, 1.72, 0.5)),
      ...rows.flatMap((z) => [-0.72, 0.72].map((x) => chair(y, x, z, 0.46))),
      panel(y, front - 0.16, 1.7),
      wing(-1),
      wing(1),
      stand(y, 0, front + 0.8, 1.7, 1.6, 0.8, [
        { ...block([[-1, -0.8], [-0.86, 0.3], [-0.5, 0.8], [0.5, 0.8], [0.86, 0.3], [1, -0.8]], -0.42, 0, 1.16, WHITE, 0.82, [0, -0.06]) },
        box(0, 0.05, 0.62, 0.8, 0.2, 0.3, DARK),
      ], false), // prettier-ignore
      // Behind the cabin the body tapers into the tail.
      stand(y, 0, -4.7, 1.2, 2.9, 1.5, [
        tail(1.4, 3.1, 1.95, 0.42, -0.3, 1.7, WHITE, 0.6),
      ], false), // prettier-ignore
      stand(y, 0, -5.95, 0.16, 1.1, 2.6, [
        { s: 'rock', x: 0, y: 1.1, z: 0, w: 0.14, h: 1.65, d: 1.2, c: accent, taper: 0.62, lean: [0, -0.28], pts: wound([[0.07, -0.6], [0.07, 0.6], [-0.07, 0.6], [-0.07, -0.6]]) },
      ], false), // prettier-ignore
      stand(y, 0, -5.95, 3.9, 0.9, 0.12, [box(0, 0, 0, 3.9, 0.1, 0.85, WHITE), ...[-1, 1].map((s) => box(s * 1.7, 0.102, 0, 0.4, 0.012, 0.85, accent))], false, 1.0),
    ],
    cabin: cabinOf(hull, [box(0, y + ceiling + 0.09, -0.3, 1.5, 0.12, 5.3, WHITE), box(0, y + ceiling + 0.2, -0.6, 0.16, 0.1, 3.6, accent)], 0.3),
    rotors: [
      {
        x: 0, y: y + 0.12, z: front + 1.68, about: 'ahead', reach: 1.02,
        parts: [box(0, -1.02, 0, 0.16, 2.04, 0.04, DARK), ball(0, -0.17, 0.04, 0.34, 0.34, 0.4, accent)],
      },
    ],
  }; // prettier-ignore
}

const LIT = '#7fe3ff';
const lamp = (x: number, y: number, z: number, w: number, h: number, d: number, c: string): PropPart => ({ ...box(x, y, z, w, h, d, c), glow: true });

/** A small ship: a room with an engine on each side of it. */
function skiff(accent: string): Deck {
  const hull: Hull = { y: 0.86, half: 1.2, front: 2.15, back: -2.3, ceiling: 2.0, posts: [-2.23, -1.1, 0.2, 2.08], accent };
  const { y, half, front, back, ceiling } = hull;
  const roof = y + ceiling;
  const engine = (s: 1 | -1): Fixture =>
    stand(y, s * 2.02, -1.25, 0.95, 3.6, 1.3, [
      { ...block([[-0.46, -1.6], [-0.46, 1.0], [-0.24, 1.7], [0.24, 1.7], [0.46, 1.0], [0.46, -1.6]], 0, 0, 0.92, WHITE, 0.86) },
      box(0, 0.3, 0.1, 0.98, 0.2, 2.2, accent),
      box(0, 0.12, -1.66, 0.74, 0.68, 0.16, DARK),
      lamp(0, 0.2, -1.76, 0.56, 0.52, 0.06, LIT),
      // What holds it on, and the fin on top.
      box(-s * 0.6, 0.24, 0, 0.5, 0.3, 1.5, METAL),
      { s: 'rock', x: 0, y: 0.88, z: -0.85, w: 0.12, h: 0.8, d: 1.1, c: accent, taper: 0.55, lean: [0, -0.3], pts: wound([[0.06, -0.55], [0.06, 0.55], [-0.06, 0.55], [-0.06, -0.55]]) },
    ], false, -0.1); // prettier-ignore
  const rear = [-0.74, 0.74];
  return {
    y,
    sides: [[back + 0.05, half], [front - 0.05, half * 0.94]],
    helm: { x: -0.62, z: onChair(0, 1.05).z },
    helmSits: true,
    aisle: true,
    seats: [onChair(0.62, 1.05), ...rear.map((x) => onChair(x, -0.75))],
    hull: [
      block([[-1.02, 2.1], [-1.2, 0.6], [-1.2, -2.0], [-0.95, -2.35], [0.95, -2.35], [1.2, -2.0], [1.2, 0.6], [1.02, 2.1]], y - 0.42, 0, 0.42, accent, 1.05),
      box(0, y - 0.01, (front + back) / 2, half * 2, 0.012, front - back, FLOOR),
      // Four feet.
      ...[-1, 1].flatMap((s) => [1.35, -1.6].flatMap((z) => [box(s * 0.92, 0.1, z, 0.12, 0.42, 0.12, METAL), box(s * 0.98, 0, z, 0.42, 0.1, 0.5, DARK)])),
      lamp(0, y - 0.46, -0.4, 0.7, 0.05, 0.7, LIT),
    ],
    fixtures: [
      ...[-0.62, 0.62].map((x) => chair(y, x, 1.05, 0.52)),
      ...rear.map((x) => chair(y, x, -0.75, 0.56)),
      panel(y, front - 0.16, 1.8),
      // A locker, with the kettle on it.
      stand(y, 0.78, back + 0.42, 0.7, 0.5, 1.12, [
        box(0, 0, 0, 0.7, 0.86, 0.46, METAL), box(0, 0.86, 0, 0.74, 0.05, 0.5, WHITE), box(-0.16, 0.4, 0.235, 0.2, 0.05, 0.02, DARK),
        ball(0.1, 0.9, 0, 0.24, 0.2, 0.24, accent), box(0.1, 1.08, 0, 0.14, 0.03, 0.03, DARK),
      ]), // prettier-ignore
      stand(y, -0.78, back + 0.42, 0.7, 0.5, 1.7, [box(0, 0, 0, 0.7, 1.66, 0.46, shade(WHITE, -0.08)), box(0, 0.1, 0.235, 0.6, 1.4, 0.02, shade(accent, 0.2)), box(0.2, 0.8, 0.25, 0.04, 0.2, 0.03, DARK)]),
      // The nose, below where they look out.
      stand(y, 0, front + 0.6, 2.0, 1.2, 0.8, [
        { ...block([[-1.08, -0.6], [-0.9, 0.2], [-0.42, 0.68], [0.42, 0.68], [0.9, 0.2], [1.08, -0.6]], -0.42, 0, 1.12, WHITE, 0.66, [0, -0.2]) },
        box(0, -0.12, 0.62, 0.9, 0.16, 0.1, accent),
        ...[-0.62, 0.62].map((x) => lamp(x, 0.02, 0.38, 0.2, 0.14, 0.16, '#fff0c4')),
      ], false), // prettier-ignore
      engine(-1),
      engine(1),
      stand(y, 0, back - 0.22, 1.5, 0.5, 1.1, [box(0, 0.1, 0, 1.3, 0.8, 0.36, DARK), lamp(0, 0.24, -0.2, 0.96, 0.5, 0.06, LIT)], false),
    ],
    cabin: cabinOf(
      hull,
      [
        block([[-0.85, 1.5], [-1.0, -1.6], [1.0, -1.6], [0.85, 1.5]], roof + 0.09, 0, 0.26, WHITE, 0.82),
        box(0, roof + 0.35, -0.3, 0.3, 0.05, 2.2, accent),
        { s: 'cyl', x: 0.5, y: roof + 0.3, z: -1.0, w: 0.09, h: 0.34, d: 0.09, c: METAL }, { s: 'cyl', x: 0.5, y: roof + 0.62, z: -1.0, w: 0.56, h: 0.08, d: 0.56, c: WHITE, taper: 1.3 },
        lamp(0, roof + 0.4, 0.7, 0.14, 0.1, 0.14, '#ff8a5a'),
      ],
      0.7,
    ), // prettier-ignore
    rotors: [],
  }; // prettier-ignore
}

const decks = new Map<string, Deck>();
/** What each comes in when nobody has painted it. */
const usual = { helicopter: DEFAULT_PROP_COLORS.accent, plane: DEFAULT_PROP_COLORS.accent, skiff: '#e08a3c' };
export function aircraftDeck(kind: 'helicopter' | 'plane' | 'skiff', accent = usual[kind]): Deck {
  const key = `${kind}:${accent}`;
  let deck = decks.get(key);
  if (!deck) decks.set(key, (deck = { plane, helicopter, skiff }[kind](accent)));
  return deck;
}
