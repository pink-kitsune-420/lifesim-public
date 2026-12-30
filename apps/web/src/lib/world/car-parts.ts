import { scaleDeck, type Cabin, type CabinSide, type Deck, type Fixture } from './decks';
import { shade, type PropPart } from './prop-parts';

// Cars, put together from what they are made of: a body, a size, a colour, what the workshop has fitted, and how it has
// been looked after. The same car can be built shut, to stand at the kerb, or as a deck with seats, doors that can be
// left out to look in, and people in it. Laid out in metres round its middle, with the nose toward +z. Traffic keeps to
// the right, so the wheel is on the left, which is +x.

export type CarBody = 'saloon' | 'hatch' | 'estate' | 'van' | 'pickup' | 'roadster' | 'sedan' | 'runabout' | 'pod' | 'buggy';

export interface CarBuild {
  body: CarBody;
  w: number;
  d: number;
  paint: string;
  /** What the workshop has fitted, by the ids of the transport mod. */
  mods?: readonly string[];
  /** 0 looked after, 1 worn, 2 falling apart. */
  wear?: 0 | 1 | 2;
  /** Optional physical scale factor for non-standard world traditions (1 = exact legacy car). */
  scale?: number;
}

interface Shape {
  /** Where the windscreen starts, the roof starts and ends, and the back window ends, against its length. */
  cowl: number;
  brow: number;
  crown: number;
  tail: number;
  /** The top of the roof above the road, in metres. */
  roof: number;
  /** Rows of seats, from the front, against its length. */
  rows: readonly number[];
  /** Panels where the back side windows would be. */
  blind?: true;
  /** No roof at all, or only one on posts. */
  open?: 'top' | 'sides';
  wheel: number;
  spokes?: true;
  hovers?: true;
}

const SHAPES: Readonly<Record<CarBody, Shape>> = {
  saloon: { cowl: 0.22, brow: 0.07, crown: -0.2, tail: -0.33, roof: 1.5, rows: [-0.01, -0.2], wheel: 0.66 },
  hatch: { cowl: 0.24, brow: 0.09, crown: -0.34, tail: -0.45, roof: 1.55, rows: [0, -0.2], wheel: 0.66 },
  estate: { cowl: 0.23, brow: 0.08, crown: -0.4, tail: -0.47, roof: 1.56, rows: [0, -0.19], wheel: 0.66 },
  van: { cowl: 0.35, brow: 0.25, crown: -0.475, tail: -0.485, roof: 1.98, rows: [0.14], blind: true, wheel: 0.68 },
  pickup: { cowl: 0.24, brow: 0.12, crown: -0.06, tail: -0.09, roof: 1.68, rows: [0.03], wheel: 0.68 },
  roadster: { cowl: 0.12, brow: 0.04, crown: -0.2, tail: -0.22, roof: 1.24, rows: [-0.09], open: 'top', wheel: 0.68 },
  sedan: { cowl: 0.15, brow: 0.11, crown: -0.3, tail: -0.38, roof: 1.66, rows: [-0.03, -0.22], wheel: 0.68 },
  runabout: { cowl: 0.1, brow: 0.09, crown: -0.36, tail: -0.38, roof: 1.98, rows: [-0.1], open: 'sides', wheel: 0.86, spokes: true },
  pod: { cowl: 0.36, brow: 0.16, crown: -0.26, tail: -0.42, roof: 1.6, rows: [-0.03], wheel: 0.56 },
  buggy: { cowl: 0.26, brow: 0.08, crown: -0.2, tail: -0.36, roof: 1.6, rows: [-0.02], wheel: 0, hovers: true },
};

const DARK = '#262b33';
const TYRE = '#1f232a';
/** Window glass, how much of it one sees, and what window and dark inside come to from far off. */
const GLASS = '#a9c9d8';
const TINT = 0.36;
const GLASS_FAR = '#5b6c79';
const CLOTH = '#4a515c';
const CHROME = '#c3cad2';
const LAMP = '#fff3cf';
const RED = '#d6433c';
const RUST = '#8a4b2c';
/** Where the doors end and the windows begin. */
const BELT = 0.84;
/** The mat under everyone's feet. */
const FLOOR = 0.2;

const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: string, more?: Partial<PropPart>): PropPart => ({ s: 'box', x, y, z, w, h, d, c, ...more }); // prettier-ignore
/** Small or hidden, and not worth rounding off. */
const bit = (x: number, y: number, z: number, w: number, h: number, d: number, c: string, more?: Partial<PropPart>): PropPart =>
  box(x, y, z, w, h, d, c, { sharp: true, ...more });
const disc = (x: number, mid: number, z: number, size: number, thick: number, c: string, sharp?: true): PropPart => ({ s: 'ball', x, y: mid - size / 2, z, w: thick, h: size, d: size, c, ...(sharp ? { sharp } : {}) }); // prettier-ignore

const fine = (p: PropPart): PropPart => ({ ...p, fine: true });

const has = (b: CarBuild, mod: string) => !!b.mods?.includes(mod);
/** Bigger tyres stand it up higher. */
const liftOf = (b: CarBuild) => (has(b, 'offroad-tires') && !SHAPES[b.body].hovers ? 0.08 : 0);

/** Which body a car at the kerb or in traffic has, from a number of its own. */
export const bodyFor = (roll01: number): CarBody =>
  (['hatch', 'saloon', 'hatch', 'estate', 'saloon', 'van', 'estate', 'pickup'] as const)[Math.floor(roll01 * 8) % 8]!;

function wheels(b: CarBuild): PropPart[] {
  const shape = SHAPES[b.body];
  const [side, along] = [b.w / 2, b.d * 0.31];
  const at = [-1, 1].flatMap((s) => [-1, 1].map((k) => [s, k * along] as const));
  if (shape.hovers)
    return at.flatMap(([s, z]) => [
      bit(s * (side - 0.2), 0.14, z, 0.34, 0.16, 0.74, DARK),
      bit(s * (side - 0.2), 0.08, z, 0.26, 0.05, 0.6, '#6fe3ff', { glow: true }),
    ]);
  const rough = has(b, 'offroad-tires');
  const size = shape.wheel + (rough ? 0.12 : 0);
  const wide = rough ? 0.3 : shape.spokes ? 0.12 : 0.22;
  const x = side - wide / 2 + (rough ? 0.05 : 0);
  const smooth = has(b, 'efficiency-kit');
  const metal = shape.spokes ? '#b08a45' : smooth ? '#e6eaee' : '#aeb5bd';
  return at.flatMap(([s, z]) => [
    // The arch it turns in shows as a dark rim round the tyre.
    ...(shape.spokes ? [] : [fine(disc(s * (side - 0.09), size / 2 + 0.01, z, size + 0.08, 0.17, shade(DARK, -0.1), true))]),
    disc(s * x, size / 2, z, size, wide, TYRE),
    fine(disc(s * (x + wide / 2 - 0.02), size / 2, z, size * (smooth ? 0.78 : 0.64), 0.07, metal, true)),
    // Seen between the spokes, or a plain cap.
    ...(has(b, 'heavy-brakes') ? [fine(disc(s * (x + wide / 2 - 0.02), size / 2, z, size * 0.4, 0.085, '#d8362c', true))] : []),
    fine(bit(s * (x + wide / 2 - 0.02), size / 2 - 0.06, z, 0.1, 0.12, 0.12, '#6c747d')),
  ]);
}

/** The windows all round, under the roof: a shell of glass that whoever sits inside shows through. */
function windows(b: CarBuild): PropPart {
  const shape = SHAPES[b.body];
  const { w, d } = b;
  const [cowl, brow, crown, tail] = [shape.cowl * d, shape.brow * d, shape.crown * d, shape.tail * d];
  const z = (cowl + tail) / 2;
  return bit(0, BELT + liftOf(b), z, w - 0.18, shape.roof - 0.06 - BELT, cowl - tail - 0.06, GLASS, {
    top: [w - (shape.blind ? 0.26 : 0.42), brow - crown],
    lean: [0, (brow + crown) / 2 - z],
    glass: TINT,
  });
}

/** Everything of a car but its cabin. `hollow` leaves the middle out, for people to sit in. */
function bodywork(b: CarBuild, hollow: boolean): PropPart[] {
  const { w, d, paint } = b;
  const shape = SHAPES[b.body];
  const up = liftOf(b);
  const [cowl, tail] = [shape.cowl * d, shape.tail * d];
  const [nose, rump] = [d / 2, -d / 2];
  const low = shade(paint, -0.12);
  // Its underside. With the middle left out it lies there only, or it would seem to stand before both ends.
  const [under, about] = hollow ? [cowl - tail, (cowl + tail) / 2] : [d - 0.3, 0];
  const out: PropPart[] = [bit(0, 0.18 + up, about, w - 0.26, 0.08, under, DARK), ...wheels(b)];
  /** A stretch of the body from one point along it to another. */
  const stretch = (z0: number, z1: number, wide: number, y: number, h: number, c: string, more?: Partial<PropPart>) =>
    box(0, y + up, (z0 + z1) / 2, wide, h, z1 - z0, c, more);
  const ends: [number, number][] = hollow ? [[rump, tail], [cowl, nose]] : [[rump, nose]]; // prettier-ignore
  for (const [z0, z1] of ends) {
    if (z1 - z0 < 0.06) continue;
    const [a, c] = [z0 === rump ? z0 + 0.03 : z0, z1 === nose ? z1 - 0.03 : z1];
    out.push(stretch(a, c, w - 0.08, 0.26, 0.28, low), stretch(a, c, w - 0.02, 0.54, 0.2, paint));
  }
  // The bonnet falls away toward the nose, and so does whatever is behind the back window.
  const bonnet = nose - 0.05 - cowl;
  const cap = shade(paint, 0.05);
  const steam = b.body === 'runabout';
  if (steam)
    out.push(
      // A boiler lying in front of the driver, and its chimney.
      box(0, 0.74 + up, cowl + bonnet * 0.5, w * 0.36, 0.17, bonnet * 0.9, '#3a3f47', { top: [w * 0.56, bonnet * 0.9] }),
      box(0, 0.91 + up, cowl + bonnet * 0.5, w * 0.56, 0.12, bonnet * 0.9, '#3a3f47'),
      box(0, 1.03 + up, cowl + bonnet * 0.5, w * 0.56, 0.17, bonnet * 0.9, '#444a53', { top: [w * 0.32, bonnet * 0.9] }),
      ...[0.16, 0.84].map((k) => box(0, 0.88 + up, cowl + bonnet * k, w * 0.6, 0.18, 0.07, '#c08a3e')),
      { s: 'cyl', x: 0, y: 1.18 + up, z: cowl + bonnet * 0.72, w: 0.2, h: 0.76, d: 0.2, c: '#2c3036', taper: 1.2 },
      bit(0, 1.9 + up, cowl + bonnet * 0.72, 0.28, 0.06, 0.28, '#c08a3e'),
    );
  else
    out.push(
      stretch(cowl, nose - 0.05, w - 0.1, 0.74, b.body === 'sedan' ? 0.26 : 0.1, cap, {
        top: [w * (b.body === 'sedan' ? 0.44 : 0.8), bonnet * 0.8],
        lean: [0, -bonnet * 0.1],
      }),
    );
  if (b.body === 'pickup') {
    // A bed with sides, and a floor to load things on.
    const bed = tail - 0.04 - (rump + 0.04);
    const mid = (tail + rump) / 2;
    out.push(
      bit(0, 0.74 + up, mid, w - 0.2, 0.02, bed, '#3b4049'),
      ...[-1, 1].map((s) => box(s * (w / 2 - 0.06), 0.74 + up, mid, 0.1, 0.3, bed, paint)),
      box(0, 0.74 + up, rump + 0.08, w - 0.02, 0.3, 0.08, paint),
    );
  } else if (tail - rump > 0.3) {
    const boot = tail - rump - 0.05;
    out.push(stretch(rump + 0.05, tail, w - 0.1, 0.74, 0.1, cap, { top: [w * 0.82, boot * 0.86], lean: [0, boot * 0.05] }));
  } else if (tail - rump > 0.06 && hollow) out.push(stretch(rump + 0.03, tail, w - 0.1, 0.74, 0.1, paint));
  // Bumpers, lamps, a grille and plates.
  const bumper = b.body === 'sedan' ? CHROME : DARK;
  const lampY = 0.57 + up;
  const slim = shape.hovers || b.body === 'pod';
  out.push(
    box(0, 0.28 + up, nose - 0.02, w - 0.04, 0.17, 0.1, bumper),
    box(0, 0.28 + up, rump + 0.02, w - 0.04, 0.17, 0.1, bumper),
    bit(0, 0.47 + up, nose - 0.01, w * 0.42, b.body === 'sedan' ? 0.4 : 0.13, 0.03, b.body === 'sedan' ? CHROME : DARK),
    fine(bit(0, 0.33 + up, nose + 0.035, 0.44, 0.1, 0.02, '#f4f4ee')),
    fine(bit(0, 0.48 + up, rump, 0.44, 0.1, 0.03, '#f4f4ee')),
    ...[-1, 1].flatMap((s) => [
      bit(s * w * 0.36, lampY, nose - 0.02, slim ? 0.44 : 0.3, slim ? 0.06 : 0.13, 0.05, LAMP, { glow: true }),
      bit(s * w * 0.38, lampY, rump + 0.02, slim ? 0.44 : 0.24, slim ? 0.06 : 0.15, 0.05, RED, { glow: true }),
    ]),
  );
  if (b.wear)
    // It starts along the sills and round the wheels.
    out.push(
      ...[-1, 1].flatMap((s) => [
        bit(s * (w / 2 - 0.04), 0.25 + up, d * 0.31 - 0.52, 0.03, 0.17, 0.26, RUST),
        bit(s * (w / 2 - 0.04), 0.25 + up, -d * 0.31 + 0.5, 0.03, 0.12, 0.34, shade(RUST, -0.12)),
      ]),
      ...(b.wear > 1
        ? [
            bit(w * 0.2, 0.845 + up, cowl + bonnet * 0.45, 0.36, 0.012, 0.3, RUST),
            bit(w / 2 - 0.01, 0.56 + up, d * 0.4, 0.03, 0.15, 0.32, '#8b9097'),
            bit(-w / 2 + 0.01, 0.55 + up, -d * 0.42, 0.03, 0.14, 0.24, RUST),
          ]
        : []),
    );
  return [...out, ...fitted(b)];
}

/** What the workshop bolts on, but for what sits on the roof or on the wheels. */
function fitted(b: CarBuild): PropPart[] {
  const { w, d } = b;
  const up = liftOf(b);
  const cowl = SHAPES[b.body].cowl * d;
  const out: PropPart[] = [];
  if (has(b, 'reinforced-chassis')) {
    const steel = '#646e7a';
    out.push(
      box(0, 0.3 + up, d / 2 + 0.12, w * 0.9, 0.12, 0.1, steel),
      box(0, 0.66 + up, d / 2 + 0.12, w * 0.7, 0.07, 0.07, steel),
      ...[-1, 1].flatMap((s) => [
        box(s * w * 0.28, 0.3 + up, d / 2 + 0.12, 0.08, 0.42, 0.09, steel),
        box(s * (w / 2 + 0.01), 0.2 + up, 0, 0.09, 0.09, d * 0.4, steel),
      ]),
    );
  }
  if (has(b, 'turbo-tune')) {
    const long = d / 2 - cowl;
    out.push(
      box(0, 0.82 + up, cowl + long * 0.45, w * 0.3, 0.1, long * 0.42, DARK, { top: [w * 0.24, long * 0.3], lean: [0, long * 0.05] }),
      ...[-1, 1].map((s) => bit(s * w * 0.3, 0.22 + up, -d / 2 - 0.05, 0.12, 0.1, 0.16, CHROME)),
      ...(b.body === 'saloon' || b.body === 'roadster'
        ? [
            box(0, 1.0 + up, -d / 2 + 0.2, w * 0.8, 0.04, 0.24, shade(b.paint, -0.2)),
            ...[-1, 1].map((s) => bit(s * w * 0.28, 0.84 + up, -d / 2 + 0.2, 0.05, 0.17, 0.12, DARK)),
          ]
        : []),
    );
  }
  return out;
}

/** What goes on the roof. */
function onRoof(b: CarBuild, y: number, mid: number, long: number): PropPart[] {
  const wide = b.w * 0.62;
  const out: PropPart[] = [];
  if (has(b, 'cargo-rack'))
    out.push(
      ...[-1, 1].map((s) => box((s * wide) / 2, y + 0.05, mid, 0.05, 0.05, long, '#39414c')),
      ...[-0.4, 0, 0.4].map((k) => bit(0, y + 0.05, mid + k * long, wide, 0.03, 0.05, '#39414c')),
      box(-wide * 0.2, y + 0.08, mid - long * 0.14, wide * 0.46, 0.24, long * 0.44, '#c98a3c'),
      box(wide * 0.26, y + 0.08, mid + long * 0.06, wide * 0.36, 0.18, long * 0.5, '#3f7a72'),
    );
  else if (has(b, 'efficiency-kit') || b.body === 'pod') out.push(bit(0, y, mid, wide * 1.04, 0.025, long * 0.84, '#1e3a5f'));
  return out;
}

/** The posts, panels and roof round the seats, side by side, so that any of them can be left out to look in. */
function cabinOf(b: CarBuild): Cabin | null {
  const shape = SHAPES[b.body];
  if (shape.open === 'top') return null;
  const { w, d, paint } = b;
  const up = liftOf(b);
  const [cowl, brow, crown, tail] = [shape.cowl * d, shape.brow * d, shape.crown * d, shape.tail * d];
  const [foot, head] = [BELT + up, shape.roof + up - 0.06];
  const tall = head - foot;
  /** Half as wide as it is at the windowsill, and under the roof. */
  const [sill, rail] = [w / 2 - 0.09, w / 2 - (shape.open || shape.blind ? 0.13 : 0.21)];
  const inward = rail - sill;
  const post = shape.open ? '#8a6a3a' : shade(paint, -0.06);
  const deep = b.body === 'van' ? 0.1 : 0.07;
  /** A post from the windowsill at `z0` to the roof at `z1`. */
  const pillar = (s: number, z0: number, z1: number, thick = deep) =>
    bit(s * sill, foot, z0, 0.06, tall, thick, post, { lean: [s * inward, z1 - z0] });
  const [mid, long] = [(brow + crown) / 2, brow - crown];
  const door = shade(paint, -0.02);
  const side = (s: 1 | -1): CabinSide => {
    const x = s * (w / 2 - 0.05);
    const between = shape.rows.length > 1 ? (shape.rows[0]! * d + shape.rows[1]! * d) / 2 + 0.08 : null;
    const parts: PropPart[] = shape.open
      ? [bit(x, 0.54 + up, (cowl + tail) / 2, 0.05, 0.2, cowl - tail, paint)]
      : [
          box(x + s * 0.01, 0.26 + up, (cowl + tail) / 2, 0.06, 0.28, cowl - tail, shade(paint, -0.12)),
          box(x + s * 0.02, 0.54 + up, (cowl + tail) / 2, 0.08, 0.3, cowl - tail, door),
          bit(x + s * 0.065, 0.7 + up, (between ?? tail) + 0.2, 0.02, 0.035, 0.16, DARK),
          ...(between === null ? [] : [bit(x + s * 0.065, 0.7 + up, tail + 0.42, 0.02, 0.035, 0.16, DARK)]),
          bit(s * (w / 2 + 0.06), BELT + up - 0.02, cowl - 0.22, 0.14, 0.12, 0.08, shade(paint, -0.12)),
        ];
    // The posts at its corners go with this side, so that none are left standing when it is taken off.
    parts.push(pillar(s, tail + 0.04, crown), pillar(s, cowl - 0.04, brow));
    if (between !== null) parts.push(pillar(s, between, between, 0.1));
    if (shape.blind) {
      // Panelled from behind the seats to the back doors.
      const from = shape.rows[0]! * d - 0.42;
      parts.push(box(s * sill, foot, (from + tail) / 2, 0.06, tall, from - tail, paint, { lean: [s * inward, 0] }));
    }
    parts.push(bit(s * rail, head - 0.05, mid, 0.07, 0.06, long, post));
    return { nx: s, nz: 0, x, z: (cowl + tail) / 2, w: 0.12, d: cowl - tail, h: head - FLOOR, parts };
  };
  const across = (z: number, nz: 1 | -1, parts: PropPart[]): CabinSide => ({
    nx: 0,
    nz,
    x: 0,
    z,
    w: w - 0.1,
    d: 0.12,
    h: head - FLOOR,
    parts,
  });
  const back: PropPart[] =
    shape.open || b.body === 'pickup'
      ? [box(0, 0.3 + up, tail + 0.02, w - 0.16, b.body === 'pickup' ? 0.62 : 0.44, 0.06, paint)]
      : shape.blind
        ? [
            box(0, 0.74 + up, tail + 0.02, w - 0.16, head - 0.74 - up, 0.05, paint, { top: [rail * 2, 0.05], lean: [0, crown - tail] }),
            bit(0, 0.76 + up, tail - 0.01, 0.02, head - 0.8 - up, 0.02, DARK, { lean: [0, crown - tail] }),
          ]
        : [bit(0, 0.54 + up, tail + 0.03, w - 0.2, 0.3, 0.05, paint)];
  return {
    h: shape.roof + up - FLOOR,
    above: has(b, 'cargo-rack') ? 0.34 : shape.open ? 0.1 : 0.06,
    roof: [
      box(0, head, mid, rail * 2 + 0.1, 0.06, long + 0.12, shape.open ? '#3a3128' : shade(paint, 0.1), { top: [rail * 2 - 0.04, long - 0.04] }),
      ...onRoof(b, head + 0.06, mid, long),
      // The glass comes off with the roof, so that nothing is in the way when one looks in.
      ...(shape.open ? [] : [windows(b)]),
    ],
    sides: [side(1), side(-1), across(tail + 0.04, -1, back), across(cowl - 0.04, 1, [])],
  };
}

function insides(b: CarBuild): { fixtures: Fixture[]; seats: Deck['seats']; helm: { x: number; z: number } } {
  const shape = SHAPES[b.body];
  const { w, d } = b;
  const up = liftOf(b);
  const cowl = shape.cowl * d;
  const cloth = b.body === 'sedan' || b.body === 'runabout' ? '#7a4f33' : b.body === 'roadster' ? '#8c3b2f' : CLOTH;
  const off = w * 0.215;
  const places = shape.rows.flatMap((k) => [1, -1].map((s) => ({ x: s * off, z: k * d })));
  const seat = ({ x, z }: { x: number; z: number }): Fixture => ({
    x,
    z,
    w: 0.5,
    d: 0.6,
    y: 0,
    h: 0.86,
    parts: [
      bit(x, FLOOR + up, z, 0.46, 0.2, 0.48, shade(cloth, -0.1)),
      box(x, FLOOR + up + 0.2, z - 0.24, 0.46, 0.5, 0.12, cloth, { lean: [0, -0.12] }),
      bit(x, FLOOR + up + 0.72, z - 0.37, 0.24, 0.16, 0.08, cloth),
    ],
  });
  const wheelZ = Math.min(cowl - 0.2, places[0]!.z + 0.42);
  const dash: Fixture = {
    x: 0,
    z: cowl - 0.1,
    w: w - 0.24,
    d: 0.24,
    y: 0,
    h: 0.62,
    parts: [
      box(0, 0.56 + up, cowl - 0.1, w - 0.24, 0.26, 0.26, DARK),
      ...(b.body === 'sedan' || b.body === 'runabout' ? [] : [bit(off, 0.82 + up, cowl - 0.14, 0.2, 0.03, 0.05, '#7fd6ff', { glow: true })]),
      { s: 'ball', x: off, y: 0.6 + up, z: wheelZ, w: 0.36, h: 0.36, d: 0.04, c: '#15181d' },
      bit(off, 0.72 + up, (wheelZ + cowl) / 2 - 0.05, 0.05, 0.05, cowl - wheelZ, DARK),
    ],
  };
  const [helm, ...rest] = places;
  return { fixtures: [...places.map(seat), dash], seats: rest.map((p) => ({ ...p, yaw: 0 })), helm: helm! };
}

const decks = new Map<string, Deck>();
const hasCustomScale = (b: CarBuild): boolean => b.scale !== undefined && Math.abs(b.scale - 1) >= 1e-4;
export const carKey = (b: CarBuild): string =>
  `${b.body}|${b.w}|${b.d}|${b.paint}|${[...(b.mods ?? [])].sort().join()}|${b.wear ?? 0}${hasCustomScale(b) ? `|s${b.scale!.toFixed(3)}` : ''}`;

/** A car with its inside: where to sit, and sides and a roof that come off to look at whoever is in there. */
export function carDeck(b: CarBuild): Deck {
  const key = carKey(b);
  let deck = decks.get(key);
  if (deck) return deck;
  const shape = SHAPES[b.body];
  const { w, d } = b;
  const up = liftOf(b);
  const { fixtures, seats, helm } = insides(b);
  const cabin = cabinOf(b);
  const [cowl, tail] = [shape.cowl * d, shape.tail * d];
  const mid = (cowl + tail) / 2;
  const hull = [...bodywork(b, true), bit(0, FLOOR + up - 0.02, mid, w - 0.14, 0.03, cowl - tail, '#3a3f48')];
  if (!cabin)
    // Open to the sky: low doors, and a windscreen to look over.
    hull.push(
      ...[-1, 1].flatMap((s) => [
        box(s * (w / 2 - 0.05), 0.26 + up, mid, 0.07, 0.28, cowl - tail, shade(b.paint, -0.12)),
        box(s * (w / 2 - 0.04), 0.54 + up, mid, 0.08, 0.24, cowl - tail, b.paint),
        bit(s * (w / 2 - 0.16), BELT + up - 0.02, cowl - 0.04, 0.05, 0.36, 0.05, CHROME, { lean: [-s * 0.06, -0.18] }),
      ]),
      bit(0, shape.roof + up - 0.06, cowl - 0.22, w - 0.4, 0.04, 0.05, CHROME),
      bit(0, BELT + up, cowl - 0.04, w - 0.36, shape.roof - 0.06 - BELT, 0.02, GLASS, { lean: [0, -0.18], glass: TINT }),
      box(0, 0.54 + up, tail + 0.02, w - 0.14, 0.32, 0.08, b.paint),
    );
  deck = {
    y: FLOOR + up,
    sides: [
      [tail, w / 2 - 0.12],
      [cowl, w / 2 - 0.12],
    ],
    helm,
    helmSits: true,
    low: true,
    seats,
    hull,
    fixtures,
    ...(cabin ? { cabin } : {}),
  };
  if (hasCustomScale(b)) {
    const s = Math.max(0.76, Math.min(1.38, b.scale!));
    const sy = Math.max(0.84, Math.min(1.32, 0.56 + 0.44 * s));
    const scaled = scaleDeck(deck, s, sy, s);
    deck = {
      ...scaled,
      seatHeightM: Math.round(0.44 * s * 1000) / 1000,
      headroomM: Math.round((deck.cabin?.h ?? 1.15) * sy * 1000) / 1000,
      scale: s,
    };
  }
  if (decks.size > 240) decks.clear();
  decks.set(key, deck);
  return deck;
}

/** The seats and the dashboard as one sees them through the windows of a car with nobody in it. */
function seatsIn(b: CarBuild): PropPart[] {
  const deck = carDeck(b);
  const cowl = SHAPES[b.body].cowl * b.d;
  const up = liftOf(b);
  const s = hasCustomScale(b) ? Math.max(0.76, Math.min(1.38, b.scale!)) : 1;
  const sy = hasCustomScale(b) ? Math.max(0.84, Math.min(1.32, 0.56 + 0.44 * s)) : 1;
  return [
    ...deck.fixtures.flatMap((f) => f.parts.filter((p) => p.s === 'box' && !p.glow && Math.min(p.w, p.h) > 0.06)),
    // The wheel, edge on to the seat.
    bit(deck.helm.x, (0.68 + up) * sy, Math.min(cowl * s - 0.2 * s, deck.helm.z + 0.42 * s), 0.32 * s, 0.26 * sy, 0.03 * s, '#15181d'),
    // Behind glass nobody sees whether an edge is rounded.
  ].map((p) => ({ ...p, fine: true, sharp: true }));
}

/** A car with nobody in it, to stand at the kerb or go by: the same one, with less inside it than one can sit in. */
export function carParts(b: CarBuild): PropPart[] {
  const deck = carDeck(b);
  const { cabin } = deck;
  if (!cabin || SHAPES[b.body].open)
    return [...deck.hull, ...deck.fixtures.flatMap((f) => f.parts), ...(cabin ? [...cabin.sides.flatMap((q) => q.parts), ...cabin.roof] : [])];
  return [
    ...deck.hull,
    ...seatsIn(b),
    ...cabin.sides.flatMap((q) => q.parts.map((p) => (Math.max(p.w, p.h, p.d) < 0.2 ? fine(p) : p))),
    ...cabin.roof,
  ];
}

/** Too thin to make out from down the street: a window post, a rail, a sill. */
const thin = (p: PropPart) => p.s === 'box' && [p.w, p.h, p.d].sort((a, b) => b - a)[1]! < 0.1;
/** The same from further off: no inside behind the glass, and nothing too small to make out. */
export const fromAfar = (parts: readonly PropPart[]): PropPart[] =>
  parts.filter((p) => !p.fine && !(thin(p) && !p.glow)).map((p) => (p.glass ? { ...p, glass: undefined, c: GLASS_FAR } : p));

/** A small motorcycle with a step to put both feet on. */
export function mopedParts(paint: string): PropPart[] {
  const [front, back] = [0.62, -0.58];
  return [
    ...[front, back].flatMap((z) => [disc(0, 0.23, z, 0.46, 0.13, TYRE), disc(0, 0.23, z, 0.24, 0.15, '#aeb5bd')]),
    box(0, 0.24, -0.02, 0.32, 0.09, 0.62, DARK),
    // The shield before the knees, and the fork with its lamp.
    box(0, 0.3, 0.32, 0.4, 0.52, 0.06, paint, { lean: [0, 0.1], top: [0.34, 0.06] }),
    bit(0, 0.42, front - 0.04, 0.07, 0.56, 0.07, CHROME, { lean: [0, -0.14] }),
    box(0, 0.44, front, 0.2, 0.05, 0.42, paint),
    box(0, 0.92, 0.42, 0.24, 0.16, 0.16, paint),
    bit(0, 0.95, 0.51, 0.15, 0.1, 0.03, LAMP, { glow: true }),
    bit(0, 1.03, 0.36, 0.6, 0.04, 0.05, DARK),
    ...[-1, 1].flatMap((s) => [bit(s * 0.27, 1.02, 0.35, 0.1, 0.06, 0.06, '#15181d'), bit(s * 0.24, 1.07, 0.4, 0.09, 0.09, 0.02, CHROME)]),
    // The tail with the engine in it, and the seat on top.
    box(0, 0.36, -0.42, 0.34, 0.34, 0.62, paint, { top: [0.27, 0.66], lean: [0, -0.04] }),
    box(0, 0.7, -0.4, 0.28, 0.09, 0.64, '#2f2a2a'),
    bit(0, 0.56, -0.77, 0.16, 0.08, 0.04, RED, { glow: true }),
    bit(0.18, 0.24, -0.62, 0.07, 0.08, 0.36, CHROME),
  ];
}
