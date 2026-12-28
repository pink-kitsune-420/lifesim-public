import {} from './medieval-props';
import { asBoard, ball, box, cyl, seededRandom, shade, type PropPart } from './prop-parts';

// Houses, walls and towers of a medieval town. All face +Z with their origin in the middle of the footprint.

const OAK = '#5a3f2b';
const PLANK = '#7b5636';
const IRON = '#3d4046';
export const TOWN_STONE = '#a7a196';
const SLATE = '#6d7480';
const TILE = '#a65f45';
const THATCH = '#b89a58';
const PLASTER = ['#efe4cd', '#e8d6b4', '#e6cfb0', '#dcd3bf', '#ecd9c4', '#d9c7a2'];
const LIT = '#ffcf7d';
const DIM = '#5d6b6c';

export type Roofing = 'thatch' | 'tile' | 'slate';
const ROOF: Record<Roofing, string> = { thatch: THATCH, tile: TILE, slate: SLATE };

interface HouseStyle {
  floors: number;
  roof: Roofing;
  /** Ground floor in stone rather than timber and plaster. */
  stone?: boolean;
  /** The gable faces the street. */
  gabled?: boolean;
  /** A counter and a wide shutter in the front. */
  shop?: boolean;
  /** Double doors. */
  wide?: boolean;
  wall?: string;
}

/** What each kind of named place is built like. */
const HOUSES: Record<string, HouseStyle> = {
  home: { floors: 1, roof: 'thatch', wall: '#f0e6d0' },
  pub: { floors: 2, roof: 'tile', stone: true, wall: '#ecd9b2' },
  library: { floors: 2, roof: 'slate', stone: true },
  clinic: { floors: 1, roof: 'thatch', wall: '#e3e0c6' },
  bathhouse: { floors: 1, roof: 'tile', stone: true },
  stable: { floors: 1, roof: 'thatch', wide: true, wall: '#a8815a' },
  barn: { floors: 1, roof: 'thatch', wide: true, wall: '#96714c' },
  shop: { floors: 2, roof: 'tile', shop: true },
};
const STOREY = 2.7;
/** How far an upper floor hangs over the street. */
const JETTY = 0.4;

/** A timber-framed house. */
function house(w: number, d: number, style: HouseStyle, seed: number, named: boolean): PropPart[] {
  const rnd = seededRandom(seed);
  const wall = style.wall ?? PLASTER[Math.floor(rnd() * PLASTER.length)]!;
  const h = style.floors * STOREY;
  const parts: PropPart[] = [];
  const front = (f: number) => d / 2 + (f > 0 ? JETTY : 0);
  const face = (f: number, x: number, y: number, ww: number, hh: number, out: number, c: string, glow = false) =>
    box(x, y, front(f) + out / 2, ww, hh, out, c, glow || undefined);
  const sides = (y: number, z: number, hh: number, dd: number, c: string, out = 0.07) => {
    for (const s of [-1, 1]) parts.push(box(s * (w / 2 + out / 2), y, z, out, hh, dd, c));
  };
  const ground = style.stone ? shade(TOWN_STONE, rnd() * 0.1 - 0.04) : wall;
  parts.push(box(0, 0, 0, w, STOREY, d, ground));
  if (style.floors > 1) parts.push(box(0, STOREY, JETTY / 2, w, h - STOREY, d + JETTY, wall));
  // A stone foot keeps the damp out of the timber.
  parts.push(box(0, 0, d / 2 + 0.05, w + 0.2, 0.42, 0.1, shade(TOWN_STONE, -0.12)));
  sides(0, 0, 0.42, d, shade(TOWN_STONE, -0.12), 0.1);

  const door = style.wide ? 2.4 : 1.06;
  const bays = Math.max(2, Math.round(w / 2.2));
  const post = 0.2;
  for (let f = 0; f < style.floors; f++) {
    const y = f * STOREY;
    if (f === 0 && style.stone) {
      for (let i = 0; i < 9; i++) {
        const x = (rnd() - 0.5) * (w - 1);
        if (Math.abs(x) > door / 2 + 0.6)
          parts.push(face(0, x, 0.6 + rnd() * 1.7, 0.36 + rnd() * 0.34, 0.2, 0.02, shade(ground, rnd() * 0.2 - 0.12)));
      }
    } else {
      // Posts between the bays, a rail at the sill and beams top and bottom.
      const low = f ? y : 0.42;
      for (let i = 0; i <= bays; i++) {
        const x = (i / bays - 0.5) * (w - post);
        if (f === 0 && Math.abs(x) < door / 2 + 0.1) continue;
        parts.push(face(f, x, low, post, y + STOREY - low, 0.08, OAK));
      }
      parts.push(face(f, 0, y + STOREY - 0.2, w, 0.2, 0.09, OAK));
      if (f) parts.push(face(f, 0, y, w, 0.24, 0.12, OAK));
      for (const s of [-1, 1]) {
        const half = f ? w / 2 : w / 2 - door / 2 - 0.1;
        parts.push(face(f, s * (w / 2 - half / 2), y + 1, half, 0.13, 0.07, OAK));
      }
      for (const z of [-0.5, -0.17, 0.17, 0.5]) sides(low, z * (d - 0.2) + (f ? JETTY / 2 : 0), y + STOREY - low, 0.18, OAK);
      sides(y + STOREY - 0.2, f ? JETTY / 2 : 0, 0.2, d, OAK);
      sides(y + 1.2, f ? JETTY / 2 : 0, 0.12, d, OAK);
    }
    // Small leaded windows, some with their shutters open.
    for (let i = 0; i < bays; i++) {
      const x = ((i + 0.5) / bays - 0.5) * (w - post);
      if (f === 0 && (Math.abs(x) < door / 2 + 0.75 || style.shop || style.wide)) continue;
      if (f > 0 && rnd() < 0.12) continue;
      const lit = rnd() > 0.4;
      parts.push(face(f, x, y + 1.13, 0.96, 1.06, 0.1, OAK), face(f, x, y + 1.21, 0.8, 0.9, 0.12, lit ? LIT : DIM, lit));
      parts.push(face(f, x, y + 1.21, 0.05, 0.9, 0.14, IRON), face(f, x, y + 1.62, 0.8, 0.05, 0.14, IRON));
      if (w / bays > 1.9 && rnd() > 0.3) for (const s of [-1, 1]) parts.push(face(f, x + s * 0.68, y + 1.15, 0.38, 1.02, 0.13, PLANK));
    }
    for (const s of [-1, 1]) {
      const lit = rnd() > 0.5;
      parts.push(box(s * (w / 2 + 0.05), y + 1.36, -d * 0.02, 0.1, 0.8, 0.74, lit ? LIT : DIM, lit || undefined));
    }
    const lit = rnd() > 0.5;
    parts.push(box(-w * 0.24, y + 1.3, -d / 2 - 0.04, 0.8, 0.9, 0.08, lit ? LIT : DIM, lit || undefined));
  }

  if (style.shop)
    for (const s of [-1, 1]) {
      const sw = w / 2 - door / 2 - 0.7;
      const x = s * (door / 2 + 0.3 + sw / 2);
      parts.push(face(0, x, 0.94, sw, 1.2, 0.1, '#3b2c22'), face(0, x, 1.02, sw - 0.2, 0.96, 0.12, LIT, true));
      // The lower shutter lets down into a counter.
      parts.push(box(x, 0.86, d / 2 + 0.34, sw, 0.08, 0.6, PLANK), box(x, 2.12, d / 2 + 0.26, sw + 0.1, 0.07, 0.5, PLANK));
      for (const k of [-0.28, 0, 0.28])
        parts.push(ball(x + k * sw, 0.92, d / 2 + 0.36, 0.22, ['#c99355', '#b4473d', '#7d9a4e'][Math.floor(rnd() * 3)]!, 0.8));
    }

  // Plank door with iron straps, and a worn step
  parts.push(face(0, 0, 0, door + 0.3, 2.3, 0.11, OAK), face(0, 0, 0.04, door, 2.1, 0.14, named ? '#8a4a30' : PLANK));
  for (const y of [0.46, 1.56]) parts.push(face(0, 0, y, door - 0.1, 0.09, 0.16, IRON));
  if (style.wide) parts.push(face(0, 0, 0.04, 0.06, 2.1, 0.17, OAK));
  parts.push(box(0, 0, d / 2 + 0.42, door + 0.5, 0.09, 0.7, shade(TOWN_STONE, -0.05)));

  const roof = ROOF[style.roof];
  const thick = style.roof === 'thatch' ? 0.75 : 0.45;
  const deep = d + (style.floors > 1 ? JETTY : 0);
  const back = style.floors > 1 ? JETTY / 2 : 0;
  if (style.gabled) {
    const up = Math.min(4.4, w * 0.56);
    parts.push({ s: 'gable', x: 0, y: h, z: back, w: w + thick, h: up, d: deep, c: roof, across: true });
    // The gable end: plaster and timber under the roof's edge.
    parts.push({ s: 'gable', x: 0, y: h, z: back + deep / 2 + 0.04, w: w - 0.1, h: up - 0.42, d: 0.08, c: wall, across: true });
    parts.push(
      box(0, h, back + deep / 2 + 0.1, w, 0.18, 0.08, OAK),
      box(0, h, back + deep / 2 + 0.1, 0.18, up - 0.5, 0.06, OAK),
      box(0, h + up * 0.4, back + deep / 2 + 0.1, w * 0.5, 0.14, 0.06, OAK),
    );
  } else {
    const up = Math.min(3.5, deep * 0.42);
    parts.push({ s: 'gable', x: 0, y: h - 0.05, z: back, w: w + 0.16, h: up, d: deep + thick * 1.4, c: roof });
    if (style.roof === 'thatch') parts.push(box(0, h - 0.05 + up - 0.16, back, w + 0.3, 0.24, 0.6, shade(roof, -0.22)));
    // The ends of the house go up to the roof: plaster and timber, with the edge of the roof showing round them.
    for (const s of [-1, 1])
      parts.push(
        { s: 'gable', x: s * (w / 2 + 0.13), y: h - 0.05, z: back, w: 0.08, h: up - 0.4, d: deep - 0.1, c: wall },
        box(s * (w / 2 + 0.21), h - 0.05, back, 0.06, 0.18, deep, OAK),
        box(s * (w / 2 + 0.21), h - 0.05, back, 0.05, up - 0.5, 0.18, OAK),
      );
  }
  const side = rnd() < 0.5 ? -1 : 1;
  const top = h + (style.gabled ? w * 0.56 : deep * 0.5) + 0.5;
  // It comes out of the roof where the slope is, not from the eaves up.
  const rise = style.gabled ? Math.min(4.4, w * 0.56) : Math.min(3.5, deep * 0.42);
  const off = style.gabled ? (w * 0.36 + 0.45) / ((w + thick) / 2) : (d * 0.12 + back + 0.4) / ((deep + thick * 1.4) / 2);
  const foot = h - 0.15 + rise * Math.max(0, 1 - off);
  parts.push(
    box(side * w * 0.36, foot, -d * 0.12, 0.9, top - 0.2 - foot, 0.8, shade(TOWN_STONE, -0.1)),
    box(side * w * 0.36, top - 0.2, -d * 0.12, 1.06, 0.18, 0.96, shade(TOWN_STONE, 0.05)),
  );
  if (named) {
    // `y` marks it as the board its name is painted on.
    parts.push(asBoard(box(0, 2.78, d / 2 + 0.66, Math.min(w - 0.8, 4.8), 0.56, 0.1, '#3b2a1d')));
    for (const s of [-1, 1]) parts.push(box((s * Math.min(w - 1.2, 4.4)) / 2, 3.3, d / 2 + 0.44, 0.06, 0.06, 0.52, IRON));
    parts.push(box(door / 2 + 0.42, 1.7, d / 2 + 0.2, 0.2, 0.3, 0.2, '#ffb84d', true));
  }
  return parts;
}

/** Squared teeth along the top of a wall that runs along x. */
function merlons(w: number, y: number, z: number, c: string, d = 0.4): PropPart[] {
  const n = Math.max(2, Math.round(w / 1.7));
  return Array.from({ length: n }, (_, i) => box(((i + 0.5) / n - 0.5) * w, y, z, (w / n) * 0.56, 0.7, d, c));
}

const stoneMarks = (w: number, h: number, z: number, c: string, rnd: () => number, n: number): PropPart[] =>
  Array.from({ length: n }, () =>
    box((rnd() - 0.5) * (w - 0.8), 0.5 + rnd() * (h - 1.2), z, 0.5 + rnd() * 0.5, 0.26, 0.03, shade(c, rnd() * 0.2 - 0.13)),
  );

/** A round tower. `roof` puts a cap on it, otherwise it has teeth. */
export function buildTower(dia: number, h: number, roof: boolean, sink = 0): PropPart[] {
  const parts = [
    cyl(0, -sink, 0, dia * 1.08, 0.9 + sink, shade(TOWN_STONE, -0.12), 0.96),
    cyl(0, 0.9, 0, dia, h - 0.9, TOWN_STONE, 0.95),
    cyl(0, h, 0, dia * 1.1, 0.4, shade(TOWN_STONE, 0.08)),
  ];
  for (const y of [h * 0.4, h * 0.72]) parts.push(box(0, y, dia * 0.49, 0.2, 0.9, 0.12, '#2c2a2b'));
  if (roof)
    parts.push(
      cyl(0, h + 0.4, 0, dia * 1.22, dia * 0.86, SLATE, 0.04),
      cyl(0, h + dia * 0.86, 0, 0.07, 1.2, IRON),
      box(0.36, h + dia * 0.86 + 0.66, 0, 0.7, 0.42, 0.03, '#8c2f35'),
    );
  else
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2;
      parts.push(box(Math.cos(a) * dia * 0.48, h + 0.4, Math.sin(a) * dia * 0.48, dia * 0.2, 0.7, dia * 0.2, shade(TOWN_STONE, 0.05)));
    }
  return parts;
}

/** A length of town wall along x. */
export function buildTownWall(w: number, d: number, rnd: () => number, sink = 0): PropPart[] {
  const h = 4.6;
  return [
    box(0, -sink, 0, w, h + sink, d, TOWN_STONE),
    box(0, -sink, 0, w, 0.7 + sink, d + 0.24, shade(TOWN_STONE, -0.12)),
    ...stoneMarks(w, h, d / 2 + 0.01, TOWN_STONE, rnd, 7),
    ...stoneMarks(w, h, -d / 2 - 0.01, TOWN_STONE, rnd, 4),
    box(0, h, 0, w, 0.16, d + 0.2, shade(TOWN_STONE, 0.1)),
    ...merlons(w, h + 0.16, d / 2 - 0.16, shade(TOWN_STONE, 0.05)),
    ...merlons(w, h + 0.16, -d / 2 + 0.16, shade(TOWN_STONE, 0.05)),
  ];
}

export const GATE_OPENING = 6.8;
/** The part of a gate that goes over the road, along x. */
export function buildGateArch(d: number): PropPart[] {
  const w = GATE_OPENING + 0.4;
  const y = 4.5;
  return [
    box(0, y, 0, w, 2.3, d * 0.74, TOWN_STONE),
    box(0, y, d * 0.37 + 0.04, w, 0.3, 0.08, shade(TOWN_STONE, -0.16)),
    box(0, y, -d * 0.37 - 0.04, w, 0.3, 0.08, shade(TOWN_STONE, -0.16)),
    // The points of the portcullis, drawn up
    ...Array.from({ length: 9 }, (_, i) => box((i / 8 - 0.5) * (GATE_OPENING - 0.4), y - 0.4, 0, 0.1, 0.4, 0.1, IRON)),
    ...[-1, 1].flatMap((s) => [
      box(0, y + 0.6, s * (d * 0.37 + 0.05), 1.1, 1.3, 0.05, '#8c2f35'),
      box(0, y + 1, s * (d * 0.37 + 0.08), 0.44, 0.5, 0.03, '#e0b64e'),
    ]),
    ...merlons(w, y + 2.3, d * 0.37 - 0.2, shade(TOWN_STONE, 0.05)),
    ...merlons(w, y + 2.3, -d * 0.37 + 0.2, shade(TOWN_STONE, 0.05)),
  ];
}

/** Shared medieval castle merlon ring around a rectangular keep or curtain parapet. */
export function castleMerlonRing(cx: number, cz: number, w: number, d: number, topY: number, color = TOWN_STONE): PropPart[] {
  const out: PropPart[] = [...merlons(w - 0.4, topY, cz + d / 2 - 0.16, shade(color, 0.05), 0.42).map((p) => ({ ...p, x: p.x + cx }))];
  out.push(...merlons(w - 0.4, topY, cz - d / 2 + 0.16, shade(color, 0.05), 0.42).map((p) => ({ ...p, x: p.x + cx })));
  return out;
}

/** Shared medieval windmill sails mounted on the front cap hub facing +Z. */
export function windmillSailParts(cx: number, cz: number, hubY: number, hubZ: number, armLen = 4.6): PropPart[] {
  const cloth = '#e9dfc9';
  const z = cz + hubZ;
  const parts: PropPart[] = [cyl(cx, hubY - 0.22, z - 0.42, 0.46, 0.46, IRON)];
  for (const s of [-1, 1]) {
    const mid = s * (armLen / 2 + 0.35);
    parts.push(
      box(cx, hubY + mid - armLen / 2 - 0.22, z, 0.18, armLen + 0.42, 0.12, OAK),
      box(cx + mid, hubY - 0.09, z, armLen + 0.42, 0.18, 0.12, OAK),
      box(cx + s * 0.5, hubY + mid - armLen / 2 + 0.28, z - 0.04, 0.84, armLen - 0.36, 0.05, cloth),
      box(cx + mid, hubY + (s > 0 ? -0.92 : 0.08), z - 0.04, armLen - 0.36, 0.84, 0.05, cloth),
    );
  }
  return parts;
}

/** Shared medieval smithy forge chimney & glowing hearth anvil accents. */
export function smithyForgeAccents(cx: number, cz: number, w: number, d: number): PropPart[] {
  return [
    box(cx - w * 0.26, 0.25, cz - d * 0.2, 1.4, 4.6, 1.25, shade(TOWN_STONE, -0.14)),
    box(cx - w * 0.26, 4.85, cz - d * 0.2, 1.6, 0.24, 1.45, shade(TOWN_STONE, 0.08)),
    box(cx - w * 0.24, 0.4, cz + d * 0.26, 0.72, 0.68, 0.36, '#ff8a2f', true),
    cyl(cx + w * 0.04, 0.3, cz + d * 0.34, 0.44, 0.46, PLANK),
    box(cx + w * 0.04, 0.76, cz + d * 0.34, 0.62, 0.22, 0.22, '#5a6068'),
  ];
}

/** Shared medieval chapel belltower finial & gilded cross. */
export function chapelBelltowerAccents(cx: number, cz: number, topY: number): PropPart[] {
  return [box(cx, topY, cz, 0.12, 1.25, 0.12, '#c9a24a'), box(cx, topY + 0.68, cz, 0.62, 0.12, 0.12, '#c9a24a')];
}

export const buildBarn = (w: number, d: number, seed: number): PropPart[] => house(w, d, HOUSES.barn!, seed, false);
