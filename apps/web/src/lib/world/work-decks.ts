import type { CargoKind, CartBuild } from '@lifesim/bundled';
import { cartDeck } from './cart-parts';
import { deckParts, type Cabin, type CabinSide, type Deck, type Fixture } from './decks';
import { limb } from './plants';
import { ball, box, cyl, shade, type PropPart } from './prop-parts';
import { wagonWheel } from './wheels';

// What works for its living: wagons and lorries with a cab in front and boards behind to load and to stand on, a digger
// with one seat, and the sealed rovers people live in far from any air. All on the same decks as the buses and the boats.
// The nose points toward +z, and the wheel is on the left, which is +x.

const IRON = '#3b4148';
const IRON_DARK = '#25292e';
const STEEL = '#7e8891';
const BRASS = '#c9a14a';
const TYRE = '#1f2328';
const HUB = '#b6bec6';
const WOOD = '#8a623c';
const WOOD_LIGHT = '#b88f60';
const WOOD_DARK = '#5b3f27';
const YELLOW = '#e2a829';
const YELLOW_DARK = '#b88116';
const ORANGE = '#d96b27';
const ALLOY = '#cfd5da';
const ALLOY_DARK = '#7b8792';
const CYAN_GLOW = '#6ce3f0';
const AMBER_GLOW = '#ffaa38';
const BRICK = '#b45a42';
const STONE = '#949087';
const MORTAR = '#d8d5cc';
const STRAW = '#c9aa58';
const CLOTH = '#4a515c';
const LAMP = '#fff3cf';
const RED = '#d6433c';

const disc = (x: number, r: number, z: number, wide: number, size: number, c: string): PropPart => ({ s: 'ball', x, y: r - size / 2, z, w: wide, h: size, d: size, c }); // prettier-ignore
/** A tyre on its rim, rolling along z. */
const wheel = (x: number, r: number, z: number, wide = 0.26): PropPart[] => {
  const out = x + (Math.sign(x) * wide) / 2;
  return [disc(x, r, z, wide, r * 2, TYRE), disc(out, r, z, 0.05, r * 1.16, HUB), disc(out + Math.sign(x) * 0.02, r, z, 0.05, r * 0.44, IRON)];
};
const spoked = (x: number, r: number, z: number, rim: string, wood: string): PropPart[] =>
  wagonWheel(x < 0 ? -1 : 1, Math.abs(x), z, r * 2, { tyre: rim, wood, metal: IRON });

/** A wooden/metal flatbed cargo bed with optional headboard and slatted side rails. */
function flatbed(x: number, y: number, z: number, w: number, d: number, bedColor: string, railColor: string, railH = 0.34, headH = 0.52): PropPart[] {
  const parts: PropPart[] = [
    box(x, y, z, w, 0.09, d, bedColor),
    // Side rails (two slats + corner posts).
    ...[-1, 1].flatMap((s) => [
      box(x + s * (w / 2 - 0.04), y + 0.09 + railH * 0.32, z, 0.06, 0.07, d, railColor),
      box(x + s * (w / 2 - 0.04), y + 0.09 + railH * 0.8, z, 0.06, 0.07, d, railColor),
      ...[-0.46, 0, 0.46].map((f) => box(x + s * (w / 2 - 0.04), y + 0.09, z + f * d, 0.07, railH, 0.07, shade(railColor, -0.14))),
    ]),
    // Back tailgate.
    box(x, y + 0.09, z - d / 2 + 0.04, w, railH * 0.9, 0.06, railColor),
  ];
  if (headH > 0) parts.push(box(x, y + 0.09, z + d / 2 - 0.04, w, headH, 0.07, shade(railColor, -0.1)));
  return parts;
}

/** Visually stack actual carried items inside a cargo vehicle's bed. */
export function cargoLoadParts(
  items: Record<string, number>,
  bed: { x: number; y: number; z: number; w: number; d: number },
  tags: (id: string) => readonly string[] = () => [],
  most = 8,
): PropPart[] {
  const entries = Object.entries(items).filter(([, q]) => q > 0);
  if (!entries.length) return [];
  type Bundle = 'log' | 'wood' | 'brick' | 'stone' | 'mortar' | 'hay' | 'produce' | 'crate';
  const classify = (id: string): Bundle => {
    const t = tags(id);
    if (id === 'log' || t.includes('material:log')) return 'log';
    if (t.includes('material:wood') || t.includes('material:beam') || id === 'planks' || id === 'beam' || id === 'firewood' || id === 'sticks')
      return 'wood';
    if (t.includes('material:brick') || t.includes('material:tile') || id === 'bricks' || id === 'roof-tiles') return 'brick';
    if (t.includes('material:stone') || id === 'building-stone') return 'stone';
    if (t.includes('material:mortar') || id === 'mortar') return 'mortar';
    if (t.includes('material:straw') || id === 'hay' || id === 'straw-bale') return 'hay';
    if (t.includes('produce') || t.includes('food') || t.includes('ingredient')) return 'produce';
    return 'crate';
  };
  const blocks: Bundle[] = [];
  for (const [id, qty] of entries) {
    const kind = classify(id);
    const visualCount = Math.min(4, Math.max(1, Math.ceil(qty / 2)));
    for (let i = 0; i < visualCount && blocks.length < most; i++) blocks.push(kind);
  }
  const cols = bed.w > 1.1 ? 2 : 1;
  const rows = Math.min(2, Math.max(1, Math.ceil(blocks.length / cols)));
  const cellW = (bed.w - 0.16) / cols;
  const cellD = (bed.d - 0.2) / rows;
  const parts: PropPart[] = [];
  blocks.forEach((kind, idx) => {
    const layer = Math.floor(idx / (cols * rows));
    const slot = idx % (cols * rows);
    const col = slot % cols;
    const row = Math.floor(slot / cols);
    const cx = bed.x + (col - (cols - 1) / 2) * cellW;
    const cz = bed.z + (row - (rows - 1) / 2) * cellD;
    const cy = bed.y + layer * 0.36;
    const bw = Math.min(0.68, cellW * 0.9);
    const bd = Math.min(1.05, cellD * 0.88);
    if (kind === 'log') {
      const r = Math.min(0.16, bw * 0.28);
      for (const side of [-r * 0.95, r * 0.95]) {
        parts.push(limb(cx + side, cy + r, cz - bd / 2, 0, 0.02, bd, r * 1.85, WOOD_DARK, 0.96));
      }
      parts.push(limb(cx, cy + r * 2.3, cz - bd / 2, 0, 0.02, bd, r * 1.75, WOOD, 0.96));
    } else if (kind === 'wood') {
      parts.push(box(cx, cy, cz, bw, 0.16, bd, WOOD_LIGHT), box(cx, cy + 0.165, cz, bw * 0.92, 0.14, bd * 0.96, shade(WOOD_LIGHT, -0.1)));
    } else if (kind === 'brick') {
      parts.push(box(cx, cy, cz, bw, 0.32, bd * 0.82, BRICK), box(cx, cy + 0.32, cz, bw, 0.03, bd * 0.82, IRON));
    } else if (kind === 'stone') {
      parts.push(box(cx, cy, cz, bw * 0.9, 0.3, bd * 0.78, STONE), box(cx + 0.04, cy + 0.3, cz - 0.03, bw * 0.6, 0.16, bd * 0.55, shade(STONE, 0.1)));
    } else if (kind === 'mortar') {
      parts.push(box(cx, cy, cz, bw * 0.82, 0.15, bd * 0.72, MORTAR), box(cx, cy + 0.155, cz, bw * 0.78, 0.15, bd * 0.68, shade(MORTAR, -0.06)));
    } else if (kind === 'hay') {
      parts.push(box(cx, cy, cz, bw * 0.94, 0.34, bd * 0.86, STRAW), box(cx, cy + 0.15, cz, bw * 0.95, 0.03, bd * 0.87, WOOD_DARK));
    } else if (kind === 'produce') {
      parts.push(
        box(cx, cy, cz, bw * 0.88, 0.28, bd * 0.78, WOOD_LIGHT),
        box(cx, cy + 0.28, cz, bw * 0.76, 0.09, bd * 0.66, idx % 2 ? '#e08a3c' : '#6fa056'),
      );
    } else {
      parts.push(box(cx, cy, cz, bw * 0.88, 0.32, bd * 0.78, '#a78355'), box(cx, cy + 0.06, cz, bw * 0.9, 0.04, bd * 0.8, WOOD_DARK));
    }
  });
  return parts;
}

type Tags = (id: string) => readonly string[];
const untagged: Tags = () => [];
/** What lies on the boards, walked round. The strip in front of it stays free to stand on. */
function laden(items: Record<string, number>, bed: { y: number; back: number; front: number; w: number }, tags: Tags, most?: number): Fixture[] {
  const d = bed.front - bed.back;
  const parts = cargoLoadParts(items, { x: 0, y: bed.y, z: (bed.back + bed.front) / 2, w: bed.w, d }, tags, most);
  if (!parts.length) return [];
  const [z0, z1] = [Math.min(...parts.map((p) => p.z - p.d / 2)), Math.max(...parts.map((p) => p.z + p.d / 2))];
  return [{ x: 0, z: (z0 + z1) / 2, w: bed.w, d: z1 - z0, y: 0, h: Math.max(...parts.map((p) => p.y + p.h)) - bed.y, solid: true, parts }];
}

interface CabSpec {
  /** The floor, the windowsill and the roof, above the road. */
  floor: number;
  sill: number;
  roof: number;
  back: number;
  front: number;
  half: number;
  x?: number;
  paint: string;
  /** How far the windscreen leans back. */
  rake?: number;
  /** Only posts and a roof. */
  open?: true;
  above?: number;
  onRoof?: PropPart[];
}
/** Somewhere to sit out of the rain and drive. */
function cabOf(c: CabSpec): Cabin {
  const { floor, sill, roof, back, front, half, paint, rake = 0, x = 0 } = c;
  const [mid, long, tall] = [(front + back) / 2, front - back, roof - sill];
  const dark = shade(paint, -0.12);
  const post = (px: number, z: number, lean = 0): PropPart => ({ ...box(x + px, sill, z, 0.09, tall, 0.1, c.open ? IRON : paint), lean: [0, lean] });
  const side = (s: 1 | -1): CabinSide => ({
    nx: s,
    nz: 0,
    x: x + s * half,
    z: mid,
    w: 0.1,
    d: long,
    h: roof - floor,
    parts: [
      ...(c.open
        ? [box(x + s * half, floor, mid, 0.07, sill - floor, long, paint)]
        : [
            box(x + s * half, floor, mid, 0.08, (sill - floor) * 0.45, long, dark),
            box(x + s * (half + 0.01), floor + (sill - floor) * 0.45, mid, 0.1, (sill - floor) * 0.55, long, paint),
            box(x + s * (half + 0.065), sill - 0.16, mid - long * 0.24, 0.03, 0.05, 0.16, IRON_DARK),
            // A mirror on its arm.
            box(x + s * (half + 0.16), sill + 0.1, front - rake * 0.4 - 0.04, 0.13, 0.32, 0.07, IRON_DARK),
          ]),
      post(s * (half - 0.03), back + 0.06),
      post(s * (half - 0.03), front - 0.06, -rake),
    ],
  });
  const end = (nz: 1 | -1, parts: PropPart[]): CabinSide => ({ nx: 0, nz, x, z: nz > 0 ? front : back, w: half * 2, d: 0.1, h: roof - floor, parts });
  return {
    h: roof - floor,
    above: c.above ?? 0.12,
    roof: [
      { ...box(x, roof, mid - rake / 2, half * 2 + 0.06, 0.1, long - rake + 0.06, shade(paint, 0.1)), top: [half * 2 - 0.1, long - rake - 0.1] },
      ...(c.onRoof ?? []),
    ],
    sides: [
      side(1),
      side(-1),
      end(-1, [box(x, floor, back, half * 2, c.open ? sill - floor : roof - floor, 0.07, dark)]),
      end(1, [box(x, floor, front, half * 2, sill - floor, 0.08, paint)]),
    ],
  };
}
/** A seat, and the wheel before it. */
const chair = (x: number, y: number, z: number, c = CLOTH, h = 0.4): Fixture => ({
  x,
  z,
  w: 0.5,
  d: 0.55,
  y: 0,
  h: h + 0.6,
  parts: [
    box(x, y, z, 0.42, h - 0.1, 0.42, IRON_DARK),
    box(x, y + h - 0.1, z, 0.5, 0.11, 0.48, c),
    { ...box(x, y + h, z - 0.24, 0.48, 0.56, 0.1, c), lean: [0, -0.08] },
  ],
});
const steering = (x: number, y: number, z: number, front: number): PropPart[] => [
  { s: 'ball', x, y: y + 0.62, z, w: 0.4, h: 0.4, d: 0.05, c: '#15181d' },
  box(x, y + 0.76, (z + front) / 2, 0.05, 0.05, Math.max(0.06, front - z), IRON_DARK),
];
/** Seats side by side, a dashboard, and a wheel on the left. */
const front = (off: number, y: number, z: number, ahead: number, wide: number, cloth?: string): Fixture[] => [
  chair(off, y, z, cloth),
  chair(-off, y, z, cloth),
  { x: 0, z: ahead - 0.14, w: wide, d: 0.26, y: 0, h: 0.8, parts: [box(0, y + 0.42, ahead - 0.14, wide, 0.32, 0.24, IRON_DARK), ...steering(off, y, z + 0.44, ahead - 0.2)] },
]; // prettier-ignore

/** The boards behind a cab, and whoever is in it. */
const loader = (y: number, back: number, edge: number, half: number, off: number, z: number): Omit<Deck, 'hull' | 'fixtures'> => ({
  y,
  sides: [
    [back + 0.05, half - 0.1],
    [edge, half - 0.1],
  ],
  helm: { x: off, z },
  helmSits: true,
  cab: true,
  seats: [{ x: -off, z, yaw: 0 }],
});

function lorry(paint: string, items: Record<string, number>, tags: Tags): Deck {
  const [y, back, edge, half] = [0.85, -2.52, 0.6, 1.06];
  const cab = { floor: y, sill: 1.5, roof: 2.36, back: 0.74, front: 2.36, half: 1.02, rake: 0.16 };
  return {
    ...loader(y, back, edge, half, 0.48, 1.24),
    hull: [
      box(0, 0.48, -0.1, 0.9, 0.24, 4.7, IRON_DARK),
      ...[-1, 1].flatMap((s) => [...wheel(s * 0.94, 0.4, -1.72), ...wheel(s * 0.94, 0.4, -0.78), ...wheel(s * 0.92, 0.4, 1.62)]),
      ...flatbed(0, y - 0.09, (back + edge) / 2, half * 2, edge - back, '#9f825b', STEEL, 0.36, 0.95),
      // Under the cab: arches, a step, the bumper and the lamps in it.
      box(0, 0.6, 1.62, 2.02, 0.25, 1.5, shade(paint, -0.2)),
      ...[-1, 1].map((s) => box(s * 0.98, 0.42, 1.04, 0.22, 0.06, 0.34, STEEL)),
      box(0, 0.44, 2.4, 2.12, 0.3, 0.18, IRON),
      box(0, 0.92, 2.405, 1.1, 0.4, 0.04, IRON_DARK),
      ...[0.98, 1.1, 1.22].map((h) => box(0, h, 2.43, 1.0, 0.04, 0.03, STEEL)),
      ...[-1, 1].flatMap((s) => [
        box(s * 0.78, 0.94, 2.41, 0.32, 0.2, 0.05, LAMP, true),
        box(s * 0.78, 0.52, 2.5, 0.24, 0.08, 0.03, AMBER_GLOW, true),
        box(s * 0.86, 0.56, back - 0.01, 0.28, 0.14, 0.05, RED, true),
      ]),
    ],
    fixtures: [...front(0.48, y, 1.24, 2.3, 1.9), ...laden(items, { y, back: back + 0.08, front: edge - 0.66, w: half * 2 - 0.2 }, tags)],
    cabin: cabOf({ ...cab, paint, above: 0.28, onRoof: [box(0, 2.46, 1.5, 0.26, 0.14, 0.26, AMBER_GLOW, true)] }),
  };
}

function hauler(hull: string, items: Record<string, number>, tags: Tags): Deck {
  const [y, back, edge, half] = [0.86, -2.24, 0.52, 1.02];
  return {
    ...loader(y, back, edge, half, 0.42, 1.14),
    hull: [
      ...[-0.86, 0.86].flatMap((x) =>
        [-1.55, 1.42].flatMap((z) => [cyl(x, 0.26, z, 0.52, 0.18, ALLOY_DARK, 1.2), cyl(x, 0.18, z, 0.36, 0.08, CYAN_GLOW, 0.85, true)]),
      ),
      box(0, 0.44, -0.04, 2.18, 0.34, 4.4, hull),
      box(0, 0.58, -0.04, 2.24, 0.1, 4.25, ORANGE),
      box(0, y - 0.08, (back + edge) / 2, half * 2, 0.08, edge - back, ALLOY_DARK),
      ...[-1, 1].flatMap((s) => [
        box(s * (half - 0.05), y, (back + edge) / 2, 0.08, 0.34, edge - back, hull),
        box(s * (half - 0.05), y + 0.3, (back + edge) / 2, 0.1, 0.06, edge - back - 0.12, CYAN_GLOW, true),
      ]),
      box(0, y, edge - 0.02, half * 2, 0.46, 0.08, hull),
      // A nose that slopes down to the lights.
      { ...box(0, 0.78, 2.1, 1.7, 0.4, 0.5, hull), top: [1.4, 0.16], lean: [0, -0.14] },
      ...[-1, 1].map((s) => box(s * 0.6, 0.7, 2.18, 0.5, 0.06, 0.05, CYAN_GLOW, true)),
      ...[-1, 1].map((s) => box(s * 0.8, 0.62, -2.25, 0.4, 0.07, 0.05, RED, true)),
    ],
    fixtures: [...front(0.42, y, 1.14, 1.98, 1.5, '#5d7484'), ...laden(items, { y, back: back + 0.06, front: edge - 0.62, w: half * 2 - 0.2 }, tags)],
    cabin: cabOf({ floor: y, sill: 1.4, roof: 2.3, back: 0.6, front: 2.02, half: 0.86, rake: 0.34, paint: hull }),
  };
}

function steamWagon(body: string, items: Record<string, number>, tags: Tags): Deck {
  const [y, back, edge, half] = [0.82, -2.06, 0.12, 0.94];
  const boiler = 1.42;
  return {
    ...loader(y, back, edge, half, 0.42, 0.62),
    hull: [
      box(0, 0.5, -0.1, 1.5, 0.24, 3.9, IRON_DARK),
      ...[-1, 1].flatMap((s) => [...spoked(s * 1.03, 0.5, -1.2, IRON_DARK, IRON), ...spoked(s * 1.0, 0.42, 1.28, IRON_DARK, IRON)]),
      box(0, 0.5, -1.2, 2.06, 0.09, 0.09, IRON),
      box(0, 0.4, 1.28, 2.0, 0.09, 0.09, IRON),
      box(0, y - 0.1, 0.62, 1.78, 0.1, 1.0, WOOD_DARK),
      // The boiler stands up in front, with its fire door toward whoever stokes it.
      cyl(0, 0.74, boiler, 0.74, 1.12, IRON),
      ...[0.86, 1.3, 1.76].map((h) => cyl(0, h, boiler, 0.78, 0.07, BRASS)),
      cyl(0, 1.86, boiler, 0.5, 0.12, IRON_DARK, 0.7),
      cyl(0, 1.96, boiler + 0.04, 0.22, 0.98, IRON_DARK, 0.92),
      cyl(0, 2.92, boiler + 0.04, 0.32, 0.1, BRASS, 1.15),
      box(-0.12, 1.0, boiler - 0.38, 0.28, 0.24, 0.04, '#d9682c', true),
      ...[-1, 1].map((s) => cyl(s * 0.62, 0.92, boiler + 0.26, 0.2, 0.24, BRASS)),
      ...[-1, 1].map((s) => ball(s * 0.62, 0.98, boiler + 0.34, 0.14, LAMP, 1, true)),
      ...flatbed(0, y - 0.09, (back + edge) / 2, half * 2, edge - back, WOOD, WOOD_DARK, 0.38, 0.4),
    ],
    fixtures: [
      chair(0.42, y, 0.62, '#6b4730'),
      chair(-0.42, y, 0.62, '#6b4730'),
      { x: 0.42, z: 1.0, w: 0.4, d: 0.1, y: 0, h: 0.9, parts: steering(0.42, y, 0.98, 1.06) },
      ...laden(items, { y, back: back + 0.06, front: edge - 0.56, w: half * 2 - 0.2 }, tags),
    ],
    cabin: cabOf({ floor: y, sill: 1.22, roof: 2.5, back: 0.16, front: 1.08, half: 0.86, paint: body, open: true, above: 0.55 }),
  };
}

/** What it carries lies in its bucket. */
function digger(items: Record<string, number>, tags: Tags): Deck {
  const x = 0.2;
  const y = 0.62;
  return {
    y,
    sides: [
      [-0.8, 0.5],
      [0.5, 0.5],
    ],
    helm: { x, z: -0.22 },
    helmSits: true,
    low: true,
    seats: [],
    hull: [
      ...[-0.6, 0.6].flatMap((sx) => [
        box(sx, 0, -0.15, 0.32, 0.42, 2.15, TYRE),
        disc(sx, 0.21, -1.2, 0.32, 0.42, TYRE),
        disc(sx, 0.21, 0.9, 0.32, 0.42, TYRE),
        box(sx, 0.12, -0.15, 0.34, 0.18, 1.8, IRON),
      ]),
      box(0, 0.04, 1.24, 1.56, 0.34, 0.12, IRON),
      ...[-0.4, 0.4].map((sx) => limb(sx, 0.2, 0.72, 0, 0, 0.5, 0.09, STEEL, 1)),
      box(0, 0.44, -0.25, 1.38, 0.18, 1.65, YELLOW_DARK),
      // The engine, behind and beside the seat, and a weight at the very back.
      box(0, 0.62, -0.94, 1.38, 0.62, 0.42, YELLOW),
      box(-0.5, 0.62, -0.3, 0.38, 0.5, 0.9, YELLOW),
      box(0, 0.48, -1.18, 1.3, 0.6, 0.14, IRON),
      limb(-0.42, 0.72, 0.4, 0, 1.65, 0.75, 0.24, YELLOW, 0.88),
      limb(-0.42, 2.34, 1.1, 0, -1.35, 0.7, 0.18, YELLOW_DARK, 0.85),
      limb(-0.42, 1.02, 0.7, 0, 0.72, 0.58, 0.08, STEEL, 1),
      box(-0.42, 0.64, 1.78, 0.62, 0.4, 0.52, IRON),
      box(-0.42, 0.6, 2.06, 0.6, 0.08, 0.14, STEEL),
    ],
    fixtures: [
      chair(x, y, -0.24, '#2f3640'),
      { x, z: 0.34, w: 0.7, d: 0.1, y: 0, h: 0.7, parts: [-0.2, 0.2].flatMap((s) => [box(x + s, y, 0.3, 0.05, 0.62, 0.05, IRON), ball(x + s, y + 0.6, 0.3, 0.09, '#15181d')]) },
          ...laden(items, { y: 0.92, back: 1.54, front: 2.0, w: 0.56 }, tags, 1),
    ], // prettier-ignore
    cabin: cabOf({ floor: y, sill: 1.12, roof: 2.12, back: -0.72, front: 0.46, half: 0.46, x, paint: YELLOW, above: 0.26, onRoof: [box(x, 2.22, -0.2, 0.2, 0.14, 0.2, AMBER_GLOW, true)] }), // prettier-ignore
  };
}

const OX_CART: CartBuild = { wheels: 2, team: 'cow', load: null, wood: WOOD };
function oxCart(items: Record<string, number>, tags: Tags): Deck {
  const deck = cartDeck(OX_CART);
  const load = laden(items, { y: deck.y + 0.02, back: -1.27, front: -0.36, w: 1.24 }, tags);
  // With something on it, there is no sitting on the boards.
  return load.length ? { ...deck, seats: [], fixtures: [...deck.fixtures, ...load] } : deck;
}

/** Pulled along by whoever stands between its handles. */
function handcart(items: Record<string, number>, tags: Tags): Deck {
  const bed = { x: 0, y: 0.42, z: -0.12, w: 0.94, d: 1.24 };
  return {
    y: 0,
    sides: [
      [-0.7, 0.4],
      [1.4, 0.4],
    ],
    helm: { x: 0, z: 1.02 },
    afoot: true,
    seats: [],
    hull: [
      ...flatbed(bed.x, bed.y, bed.z, bed.w, bed.d, WOOD_LIGHT, WOOD, 0.28, 0.28),
      box(0, 0.33, -0.12, 1.12, 0.06, 0.08, IRON),
      ...[-0.56, 0.56].flatMap((x) => spoked(x, 0.36, -0.12, '#2b2a2c', WOOD)),
      // Two handles to walk between, with a bar across to lean on, and legs to rest on.
      ...[-0.34, 0.34].map((x) => limb(x, 0.46, 0.46, 0, 0.44, 0.86, 0.055, WOOD_DARK, 0.9)),
      box(0, 0.88, 1.29, 0.74, 0.055, 0.055, WOOD),
      ...[-0.32, 0.32].map((x) => box(x, 0, 0.34, 0.06, 0.42, 0.06, WOOD_DARK)),
    ],
    fixtures: laden(items, { y: bed.y + 0.095, back: -0.66, front: 0.42, w: 0.8 }, tags, 6),
  };
}

const made = new Map<string, Deck>();
/** What a working vehicle is, to drive and to stand on, with what is on it now. */
export function workDeck(kind: CargoKind, items: Record<string, number> = {}, tags: Tags = untagged, paint = ''): Deck {
  const held = Object.entries(items).filter(([, n]) => n > 0);
  const key = `${kind}|${paint}|${held.map(([id, n]) => `${id}=${n}`).sort().join()}`; // prettier-ignore
  const had = made.get(key);
  if (had) return had;
  const make: Record<CargoKind, () => Deck> = {
    handcart: () => handcart(items, tags),
    'ox-cart': () => oxCart(items, tags),
    'steam-wagon': () => steamWagon(paint || '#3e5347', items, tags),
    lorry: () => lorry(paint || '#c65f5f', items, tags),
    hauler: () => hauler(paint || ALLOY, items, tags),
    digger: () => digger(items, tags),
  };
  const deck = make[kind]();
  if (made.size > 120) made.clear();
  made.set(key, deck);
  return deck;
}
/** All of it standing still, with its load. */
export const cargoVehicleParts = (kind: CargoKind, items?: Record<string, number>, tags?: Tags, paint?: string): PropPart[] =>
  deckParts(workDeck(kind, items, tags, paint));

// Rovers.

/** Six wheels, a cabin that holds its air, two seats in front, and room to live in behind them. */
let rover: Deck | null = null;
export function roverDeck(): Deck {
  if (rover) return rover;
  const [y, half, back, nose, ceiling] = [0.74, 0.92, -1.86, 1.96, 2.0];
  const [shell, band, foil, glass] = ['#e8ebee', '#d97832', '#c99c3c', '#24384a'];
  const top = y + ceiling;
  const [mid, long] = [(back + nose) / 2, nose - back];
  const stand = (x: number, z: number, w: number, d: number, h: number, parts: PropPart[]): Fixture => ({ x, z, w, d, y: 0, h, solid: true, parts });
  const side = (s: 1 | -1): CabinSide => {
    const x = s * (half + 0.06);
    // Portholes between ribs, and the hatch on the left.
    const holes = [-1.2, -0.1, 1.15];
    return {
      nx: s,
      nz: 0,
      x,
      z: mid,
      w: 0.1,
      d: long,
      h: ceiling,
      parts: [
        box(x, y - 0.06, mid, 0.1, 0.42, long, shell),
        box(x + s * 0.01, y + 0.36, mid, 0.11, 0.2, long, band),
        box(x, y + 0.56, mid, 0.1, 0.44, long, shell),
        box(x, y + 1.56, mid, 0.1, 0.44, long, shell),
        ...[back + 0.2, -0.66, 0.52, nose - 0.18].map((z) => box(x, y + 1.0, z, 0.1, 0.56, z === 0.52 || z === -0.66 ? 0.5 : 0.4, shell)),
        ...holes.map((z) => box(x + s * 0.045, y + 0.98, z, 0.03, 0.04, 0.66, STEEL)),
        ...(s > 0
          ? [box(x + 0.06, y + 0.1, -0.66, 0.03, 1.62, 0.6, shade(shell, -0.12)), box(x + 0.09, y + 0.9, -0.46, 0.04, 0.06, 0.16, band)]
          : []),
      ],
    };
  };
  rover = {
    y,
    sides: [
      [back + 0.05, half],
      [nose - 0.05, half],
    ],
    helm: { x: 0.44, z: 1.18 },
    helmSits: true,
    aisle: true,
    seats: [
      { x: -0.44, z: 1.18, yaw: 0 },
      { x: -0.56, z: -0.35, yaw: Math.PI / 2 },
    ],
    hull: [
      ...[-1, 1].flatMap((s) => [-1.55, 0, 1.55].flatMap((z) => [...wheel(s * 1.04, 0.4, z, 0.3), box(s * 0.76, 0.4, z, 0.36, 0.1, 0.12, STEEL)])),
      box(0, 0.46, mid, 1.5, 0.22, long + 0.3, foil),
      box(0, y - 0.06, mid, half * 2, 0.06, long, '#59626d'),
      // A chin with the lamps in it.
      box(0, y - 0.2, nose + 0.18, 1.6, 0.36, 0.34, shell),
      ...[-1, 1].map((s) => box(s * 0.56, y - 0.1, nose + 0.36, 0.34, 0.16, 0.05, '#fff6d8', true)),
      // What it carries outside: air, and a rack of samples.
      box(0, y - 0.1, back - 0.24, 1.5, 0.08, 0.42, STEEL),
      ...[-0.44, 0, 0.44].map((x, i) => cyl(x, y - 0.02, back - 0.26, 0.3, 0.86, i === 1 ? '#4a8ea8' : '#c8d6e2')),
      box(0, y + 0.5, back - 0.26, 1.4, 0.06, 0.36, STEEL),
    ],
    fixtures: [
      chair(0.44, y, 1.18, '#5b6b7a'),
      chair(-0.44, y, 1.18, '#5b6b7a'),
      { x: 0, z: 1.78, w: 1.7, d: 0.24, y: 0, h: 0.8, parts: [box(0, y + 0.36, 1.78, 1.7, 0.34, 0.26, '#2c3540'), box(-0.2, y + 0.7, 1.72, 0.7, 0.03, 0.1, CYAN_GLOW, true), ...steering(0.44, y, 1.56, 1.7)] },
      // A bench down one side, a workbench down the other, and a bunk across the back.
      stand(-0.68, -0.4, 0.46, 1.1, 0.46, [box(-0.68, y, -0.4, 0.44, 0.36, 1.06, '#59626d'), box(-0.68, y + 0.36, -0.4, 0.46, 0.1, 1.1, '#c96f3b')]),
      stand(0.7, 0.24, 0.42, 0.8, 0.92, [box(0.7, y, 0.24, 0.42, 0.84, 0.8, '#aab4be'), box(0.7, y + 0.84, 0.24, 0.44, 0.05, 0.84, '#e2e8ee'), box(0.74, y + 0.89, 0.36, 0.2, 0.2, 0.26, '#3d5a6e'), ball(0.72, y + 0.89, 0.02, 0.18, '#7ec48a')]),
      stand(0, -1.48, 1.8, 0.66, 0.6, [box(0, y, -1.48, 1.78, 0.4, 0.64, '#59626d'), box(0, y + 0.4, -1.48, 1.76, 0.14, 0.62, '#e6ebf0'), box(-0.66, y + 0.54, -1.48, 0.38, 0.1, 0.5, '#ffffff')]),
    ], // prettier-ignore
    cabin: {
      h: ceiling,
      above: 0.95,
      roof: [
        { ...box(0, top, mid, half * 2 + 0.24, 0.14, long + 0.06, shell), top: [half * 2 - 0.1, long - 0.24] },
        box(0, top + 0.16, -0.7, 1.6, 0.05, 1.7, '#1e3556'),
        ...[-1.1, -0.7, -0.3].map((z) => box(0, top + 0.2, z, 1.58, 0.02, 0.03, '#a9c7df')),
        cyl(0.66, top + 0.1, 1.1, 0.07, 0.7, STEEL),
        ball(0.66, top + 0.78, 1.1, 0.13, '#ffae42', 1, true),
      ],
      sides: [
        side(1),
        side(-1),
        { nx: 0, nz: -1, x: 0, z: back, w: half * 2, d: 0.1, h: ceiling, parts: [box(0, y - 0.06, back, half * 2 + 0.1, ceiling + 0.06, 0.09, shell), box(0, y + 0.36, back - 0.01, half * 2 + 0.1, 0.2, 0.1, band)] },
        {
          nx: 0,
          nz: 1,
          x: 0,
          z: nose,
          w: half * 2,
          d: 0.1,
          h: ceiling,
          // One wide window to look down from.
          parts: [
            box(0, y - 0.06, nose, half * 2 + 0.1, 0.72, 0.1, shell),
            box(0, y + 1.6, nose, half * 2 + 0.1, 0.4, 0.1, shell),
            ...[-1, 1].map((s) => box(s * (half - 0.02), y + 0.66, nose, 0.16, 0.94, 0.1, shell)),
            box(0, y + 0.64, nose + 0.05, half * 2 - 0.2, 0.05, 0.04, glass),
          ],
        },
      ], // prettier-ignore
    },
  };
  return rover;
}

/** Carved wood and brass over crystals that hold it up, under a canopy that keeps the air in. */
const leys = new Map<string, Deck>();
export function leyDeck(ward = '#7ef0dc', spire = '#b89cff'): Deck {
  const key = ward + spire;
  const had = leys.get(key);
  if (had) return had;
  const [y, half, back, nose, ceiling] = [0.5, 0.9, -1.6, 1.5, 2.05];
  const [brass, timber] = ['#c9a04c', '#5c4130'];
  const [mid, long, top] = [(back + nose) / 2, nose - back, y + ceiling];
  const cushion = '#6a3f63';
  const ribs = [back + 0.1, mid, nose - 0.1];
  const side = (s: 1 | -1): CabinSide => {
    const x = s * (half + 0.05);
    return {
      nx: s,
      nz: 0,
      x,
      z: mid,
      w: 0.1,
      d: long,
      h: ceiling,
      parts: [
        box(x, y - 0.04, mid, 0.1, 0.58, long, timber),
        box(x + s * 0.02, y + 0.54, mid, 0.12, 0.07, long + 0.06, brass),
        // Carved panels, and ribs that bend in to the canopy.
        ...[-0.5, 0.5].map((z) => box(x + s * 0.05, y + 0.1, mid + z * long * 0.56, 0.03, 0.32, 0.9, shade(timber, 0.14))),
        ...ribs.map((z): PropPart => ({ ...box(x, y + 0.6, z, 0.07, ceiling - 0.6, 0.08, brass), lean: [-s * 0.24, 0] })),
      ],
    };
  };
  const bench = (z: number, back1: -1 | 1): Fixture => ({
    x: 0,
    z,
    w: half * 1.9,
    d: 0.46,
    y: 0,
    h: 0.5,
    solid: true,
    parts: [
      box(0, y, z, half * 1.86, 0.34, 0.42, timber),
      box(0, y + 0.34, z, half * 1.88, 0.11, 0.46, cushion),
      box(0, y + 0.45, z + back1 * 0.2, half * 1.88, 0.42, 0.08, cushion),
    ],
  });
  const deck: Deck = {
    y,
    sides: [
      [back + 0.05, half],
      [nose - 0.05, half],
    ],
    helm: { x: 0, z: 0.98 },
    seats: [
      { x: -0.45, z: -1.2, yaw: 0 },
      { x: 0.45, z: -1.2, yaw: 0 },
    ],
    hull: [
      ...[-1, 1].flatMap((s) => [
        box(s * 0.86, 0.14, mid, 0.18, 0.12, 3.4, brass),
        ...[-1.1, 1.0].map((z) => box(s * 0.86, 0.04, z, 0.26, 0.12, 0.56, ward, true)),
        box(s * 1.04, y - 0.06, -0.2, 0.18, 0.44, 0.9, '#4b362b'),
      ]),
      { ...box(0, 0.24, mid, 1.4, 0.24, long, shade(timber, -0.16)), top: [half * 2 + 0.1, long + 0.06] },
      box(0, y - 0.03, mid, half * 2, 0.03, long, '#7a5a3f'),
      // The prow, with its lantern.
      { ...box(0, 0.3, nose + 0.26, 1.3, 0.62, 0.46, timber), top: [0.5, 0.2], lean: [0, 0.12] },
      cyl(0, 0.9, nose + 0.4, 0.08, 0.5, brass),
      ball(0, 1.38, nose + 0.4, 0.24, ward, 1, true),
      // What it sings with, behind.
      box(0, 0.4, back - 0.22, 0.7, 0.16, 0.36, brass),
      cyl(0, 0.56, back - 0.24, 0.36, 1.2, spire, 0.24, true),
    ],
    fixtures: [
      bench(-1.26, -1),
      {
        x: 0,
        z: 1.3,
        w: 0.5,
        d: 0.22,
        y: 0,
        h: 1.05,
        solid: true,
        parts: [box(0, y, 1.3, 0.16, 0.86, 0.14, brass), box(0, y + 0.86, 1.3, 0.5, 0.06, 0.3, timber), ball(0, y + 0.9, 1.3, 0.2, spire, 1, true)],
      },
    ],
    cabin: {
      h: ceiling,
      above: 0.35,
      roof: [
        { ...box(0, top - 0.03, mid, (half - 0.14) * 2, 0.09, long, brass), top: [(half - 0.24) * 2, long - 0.2] },
        { ...box(0, top + 0.06, mid, (half - 0.24) * 2, 0.16, long - 0.26, ward), top: [0.8, long - 1], glow: true },
        ball(0, top + 0.18, mid, 0.18, brass),
      ],
      sides: [
        side(1),
        side(-1),
        { nx: 0, nz: -1, x: 0, z: back, w: half * 2, d: 0.1, h: ceiling, parts: [box(0, y - 0.04, back, half * 2 + 0.1, 0.62, 0.08, timber)] },
        { nx: 0, nz: 1, x: 0, z: nose, w: half * 2, d: 0.1, h: ceiling, parts: [box(0, y - 0.04, nose, half * 2 + 0.1, 0.62, 0.08, timber)] },
      ],
    },
  };
  leys.set(key, deck);
  return deck;
}
