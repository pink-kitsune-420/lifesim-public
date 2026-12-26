import {
  bedById,
  bedsAt,
  bedState,
  cropOf,
  crops,
  daysLeft,
  fieldNow,
  growingPlace,
  ownBeds,
  sharesBed,
  spotToken,
  waterIn,
  type Bed,
  type CropKind,
  type FieldNow,
} from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import { turfAt } from './ground-cover';
import type { OpenWorld, OutdoorDoor, OutdoorField } from './open-world';
import { plantPatch } from './plants';
import { box, cyl, hashText, mix, seededRandom, shade, type PropPart } from './prop-parts';
import type { Care } from './street.svelte';
import type { LooseThing } from './street-things';

/** What grows out of doors: where the beds of a place lie, and how beds and whole fields look today. */

export const BED_W = 1.3;
export const BED_D = 2.4;
/** Room to walk between them. */
const GAP = 0.95;

type Spot = { x: number; z: number };
const laid = new WeakMap<OpenWorld, { version: number; spots: Map<string, Spot[]> }>();

/** Where a place's beds lie: the nearest clear ground to its door, or in its own garden. Always the same for a town. */
export function bedSpots(open: OpenWorld, door: OutdoorDoor, n: number): Spot[] {
  let known = laid.get(open);
  if (known?.version !== open.version) laid.set(open, (known = { version: open.version, spots: new Map() }));
  const key = `${door.placeId}:${n}`;
  let spots = known.spots.get(key);
  if (!spots) known.spots.set(key, (spots = layBeds(open, door, n)));
  return spots;
}

function layBeds(open: OpenWorld, door: OutdoorDoor, n: number): Spot[] {
  const cols = Math.min(n, n > 6 ? 4 : n > 4 ? 3 : 2);
  const rows = Math.ceil(n / cols);
  const block = (cx: number, cz: number): Spot[] =>
    Array.from({ length: n }, (_, i) => ({
      x: cx + ((i % cols) - (cols - 1) / 2) * (BED_W + GAP),
      z: cz + (Math.floor(i / cols) - (rows - 1) / 2) * (BED_D + GAP),
    }));
  // In a park they lie off to one side.
  const { area } = door;
  const from = door.garden ?? (area ? { x: area.minX * 0.75 + area.maxX * 0.25, z: area.minZ * 0.7 + area.maxZ * 0.3 } : door);
  for (let r = 0; r <= 34; r += 0.75)
    for (let i = 0; i < (r ? 32 : 1); i++) {
      const a = (i / 32) * Math.PI * 2;
      const spots = block(from.x + Math.sin(a) * r, from.z + Math.cos(a) * r);
      if (spots.every((p) => hasRoom(open, p))) return spots;
    }
  return [];
}

/** Whether a bed could lie there: level, and nothing in the way. */
function hasRoom(open: OpenWorld, p: Spot, clear = 0.5): boolean {
  const y = open.groundAt(p.x, p.z);
  for (const dx of [-0.5, 0, 0.5])
    for (const dz of [-0.5, 0, 0.5]) {
      const [x, z] = [p.x + dx * BED_W, p.z + dz * BED_D];
      if (open.inUse(x, z, clear) || Math.abs(open.groundAt(x, z) - y) > 0.18) return false;
    }
  return true;
}
const apart = (a: Spot, b: Spot) => Math.abs(a.x - b.x) > BED_W + 0.35 || Math.abs(a.z - b.z) > BED_D + 0.35;

/** Where the `n`th bed somebody had put outside this door lies, clear of the ones before it and of the place's own. */
function yardSpot(game: Game, open: OpenWorld, door: OutdoorDoor, n: number): Spot | null {
  bedSpots(open, door, 0);
  const { spots } = laid.get(open)!;
  const key = `yard:${door.placeId}`;
  let yard = spots.get(key);
  if (!yard) spots.set(key, (yard = []));
  const others = bedSpots(open, door, growingPlace(game, door.placeId)?.beds ?? 0);
  for (let r = 2; r <= 24 && yard.length <= n; r += 0.75)
    for (let i = 0; i < 32 && yard.length <= n; i++) {
      const a = (i / 32) * Math.PI * 2;
      const p = { x: door.x + Math.sin(a) * r, z: door.z + Math.cos(a) * r };
      if ([...others, ...yard].every((q) => apart(p, q)) && hasRoom(open, p)) yard.push(p);
    }
  return yard[n] ?? null;
}

/** Metres from your own front door that are your garden. */
const GARDEN_M = 26;
/** Where someone could make a bed from where they stand, a step ahead of them; or null. */
export function plotAhead(
  game: Game,
  open: OpenWorld,
  me: Spot & { yawRad: number },
  beds: readonly Spot[],
): { token: string; x: number; z: number } | null {
  const tidy = (n: number) => Math.round(n * 10) / 10;
  const at = { x: tidy(me.x + Math.sin(me.yawRad) * 1.8), z: tidy(me.z + Math.cos(me.yawRad) * 1.8) };
  if (open.isVoid(at.x, at.z) || !beds.every((b) => apart(at, b)) || !hasRoom(open, at, 0.25)) return null;
  const doors = open.doorsNear(at.x, at.z, GARDEN_M);
  const mine = doors.find((d) => d.placeId === game.player.homeId);
  // Not in other people's gardens, nor in the middle of town.
  if (!mine && (open.chunkAt(at.x, at.z).town || doors.length)) return null;
  const soft = turfAt(open, at.x, at.z);
  return { ...at, token: spotToken({ ...at, soft, home: !!mine }) };
}

/** The beds around a point, as things standing in the world. */
export function bedsAround(game: Game, open: OpenWorld, x: number, z: number): LooseThing[] {
  if (!crops(game)) return [];
  const lie = (bed: Bed, at: Spot): LooseThing => {
    const crop = cropOf(game, bed);
    const wet = Math.round(waterIn(game, bed) / 20);
    const look = [bed.crop, Math.round(bed.growth * 12), wet, Math.round(bed.weeds / 12), bed.dead, Math.round(bed.health / 34)].join('/');
    return {
      key: `${bed.id}:${look}`,
      kind: 'bed',
      id: bed.id,
      label: crop?.label ?? 'Empty bed',
      x: at.x,
      z: at.z,
      y: open.groundAt(at.x, at.z),
      yawRad: 0,
      w: BED_W,
      d: BED_D,
      h: Math.max(0.25, crop ? 0.15 + crop.look.tall * bed.growth : 0),
      parts: bedParts(bed, crop, wet / 5),
    };
  };
  const own = ownBeds(game.world).flatMap((bed): LooseThing[] => {
    const door = bed.at || !bed.home ? null : open.doorOf(bed.home);
    const at = bed.at ?? (door && yardSpot(game, open, door, Number(bed.id.split('#')[1])));
    return at && Math.hypot(at.x - x, at.z - z) < 120 ? [lie(bed, at)] : [];
  });
  const placed = open.doorsNear(x, z, 120).flatMap((door) => {
    const n = growingPlace(game, door.placeId)?.beds ?? 0;
    if (!n || open.isVoid(door.x, door.z)) return [];
    const spots = bedSpots(open, door, n);
    return bedsAt(game, door.placeId).flatMap((bed, i): LooseThing[] => {
      const at = spots[i];
      return at ? [lie(bed, at)] : [];
    });
  });
  return [...placed, ...own];
}

const blob = (x: number, y: number, z: number, w: number, h: number, d: number, c: string): PropPart => ({ s: 'ball', x, y, z, w, h, d, c });

const BOARD = '#8a6844';
const DRY = '#a8845b';
const WET = '#5d432f';
const WITHERED = '#9a8258';
const WEED = '#7c9a3f';

/** One bed of soil in its boards, with what stands in it. */
export function bedParts(bed: Bed, crop: CropKind | undefined, wet: number): PropPart[] {
  const rnd = seededRandom(hashText(bed.id));
  const [w, d] = [BED_W, BED_D];
  const soil = mix(DRY, WET, Math.min(1, wet));
  const dug = !!bed.own && !bed.raised;
  const Y = dug ? 0.05 : 0.13;
  // Dug out of the grass it is bare earth with ragged edges, and nothing round it.
  const earth = (k: number, y: number, c: string): PropPart => ({
    s: 'poly',
    x: 0,
    y,
    z: 0,
    w: (w + 0.16) * k,
    h: 0.01,
    d: (d + 0.16) * k,
    c,
    pts: Array.from({ length: 26 }, (_, i): [number, number] => {
      // Along a rectangle with its corners worn off.
      const a = (i / 26) * Math.PI * 2;
      const [cx, cz] = [Math.cos(a), Math.sin(a)];
      const r = (Math.abs(cx) ** 5 + Math.abs(cz) ** 5) ** -0.2 * (0.95 + rnd() * 0.1) * k;
      return [cx * r * (w / 2 + 0.08), cz * r * (d / 2 + 0.08)];
    }),
  });
  const out: PropPart[] = dug
    ? [earth(1.05, 0.02, shade(soil, -0.16)), earth(0.95, 0.04, soil)]
    : [
        box(0, 0, 0, w - 0.08, 0.13, d - 0.08, soil),
        box(-w / 2 + 0.03, 0, 0, 0.06, 0.18, d, BOARD),
        box(w / 2 - 0.03, 0, 0, 0.06, 0.18, d, BOARD),
        box(0, 0, -d / 2 + 0.03, w - 0.12, 0.18, 0.06, shade(BOARD, -0.08)),
        box(0, 0, d / 2 - 0.03, w - 0.12, 0.18, 0.06, shade(BOARD, 0.06)),
      ];
  // Drills, where nothing covers them yet.
  if (!crop || bed.growth < 0.4)
    for (const x of [-0.35, 0, 0.35]) out.push(box(x, Y - (dug ? 0.01 : 0), 0, 0.13, 0.035, d - 0.24, shade(soil, crop || dug ? -0.12 : 0.08)));
  if (crop) out.push(...plants(bed, crop, rnd, Y));
  const weeds = Math.round(bed.weeds / 12);
  for (let i = 0; i < weeds * 2; i++) {
    const h = 0.1 + rnd() * 0.05 * weeds;
    out.push(cyl((rnd() - 0.5) * (w - 0.3), Y - 0.01, (rnd() - 0.5) * (d - 0.3), 0.06, h, shade(WEED, (rnd() - 0.5) * 0.3), 2.2));
  }
  return out;
}

function plants(bed: Bed, crop: CropKind, rnd: () => number, Y: number): PropPart[] {
  const { form, tall } = crop.look;
  const g = Math.max(0.12, bed.growth) * (bed.dead ? 0.6 : 1);
  const ripe = !bed.dead && bed.growth >= 1;
  // Neglect shows before it kills.
  const pale = bed.dead ? 0.9 : bed.health < 67 ? 0.35 : 0;
  const leaf = mix(crop.look.leaf, WITHERED, pale);
  const out: PropPart[] = [];
  const grid = (cols: number, rows: number, plant: (x: number, z: number, c: string) => void) => {
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const x = ((c + 0.5) / cols - 0.5) * (BED_W - 0.2) + (rnd() - 0.5) * 0.06;
        const z = ((r + 0.5) / rows - 0.5) * (BED_D - 0.2) + (rnd() - 0.5) * 0.08;
        plant(x, z, shade(leaf, (rnd() - 0.5) * 0.22));
      }
  };
  /** Blades of grass, corn or leaf tops: pointed, and never quite in line. */
  const tuft = (x: number, z: number, n: number, spread: number, wide: number, h: number, c: string) => {
    for (let i = 0; i < n; i++) {
      const [dx, dz] = [(rnd() - 0.5) * spread, (rnd() - 0.5) * spread];
      out.push(cyl(x + dx, Y, z + dz, wide, h * (0.72 + rnd() * 0.36), shade(c, (rnd() - 0.5) * 0.24), 0.15));
    }
  };
  if (form === 'grain') {
    const turned = bed.dead ? leaf : mix(leaf, crop.look.ripe, Math.max(0, Math.min(1, (bed.growth - 0.65) / 0.35)));
    grid(4, 8, (x, z, c) => {
      const h = tall * g * (0.88 + rnd() * 0.2);
      const straw = mix(c, turned, 0.8);
      tuft(x, z, 2, 0.16, 0.06, h * 0.8, straw);
      out.push(cyl(x, Y, z, 0.035, h, shade(straw, -0.12), 0.8));
      if (bed.growth > 0.7 && !bed.dead) out.push(blob(x, Y + h - 0.08, z, 0.075, 0.2, 0.075, shade(turned, 0.12)));
    });
  } else if (form === 'flower' && crop.look.flower) {
    const f = crop.look.flower;
    // In bud until it is nearly there, then out all at once.
    const open = !bed.dead && bed.growth > 0.8;
    const n = Math.max(3, Math.min(8, Math.round(f.n * 0.7)));
    grid(2, f.h > 1 ? 4 : 5, (x, z) => {
      const petals = [f.petals[Math.floor(rnd() * f.petals.length)]!];
      const patch = plantPatch({ ...f, h: Math.max(0.1, f.h * g), n, petals }, 0.6, 0.5, Math.floor(rnd() * 1e6), open ? 1 : 0);
      for (const p of patch) out.push({ ...p, x: p.x + x, y: p.y + Y, z: p.z + z, ...(p.s === 'blades' && pale ? { c: mix(p.c, WITHERED, pale), cap: mix(p.cap!, WITHERED, pale) } : {}) }); // prettier-ignore
    });
  } else if (form === 'leafy')
    grid(2, 4, (x, z, c) => {
      const size = 0.1 + 0.4 * g;
      out.push(blob(x, Y - 0.03, z, size, tall * g + 0.05, size, c));
      if (g > 0.5) out.push(blob(x, Y + 0.02, z, size * 0.62, tall * g * 1.05, size * 0.62, mix(c, crop.look.ripe, ripe ? 1 : 0.4)));
    });
  else if (form === 'root')
    grid(3, 6, (x, z, c) => {
      tuft(x, z, 4, 0.05 + 0.09 * g, 0.07, tall * g + 0.04, c);
      if (bed.growth > 0.8) out.push(blob(x, Y - 0.03, z, 0.13, 0.09, 0.13, crop.look.ripe));
    });
  else if (form === 'bush')
    grid(2, 4, (x, z, c) => {
      const size = 0.12 + 0.42 * g;
      out.push(blob(x, Y - 0.03, z, size, tall * g + 0.05, size, c));
      if (bed.growth > 0.8 && !bed.dead)
        for (let i = 0; i < 3; i++)
          out.push(blob(x + (rnd() - 0.5) * size * 0.7, Y + tall * g * 0.86, z + (rnd() - 0.5) * size * 0.7, 0.09, 0.08, 0.09, crop.look.ripe));
    });
  else if (form === 'climber') {
    // Two rows of canes, and leaves all over them as far up as they have got.
    const top = Math.max(0.08, tall * g);
    for (const x of [-0.3, 0.3]) {
      for (let i = 0; i < 4; i++) out.push(cyl(x, Y, ((i + 0.5) / 4 - 0.5) * (BED_D - 0.3), 0.035, tall + 0.14, '#a58a5c'));
      out.push(box(x, Y + tall, 0, 0.03, 0.03, BED_D - 0.4, '#97794c'));
      const n = Math.round(10 + 22 * g);
      for (let i = 0; i < n; i++) {
        const size = 0.13 + rnd() * 0.17 + 0.06 * g;
        const [y, z] = [rnd() ** 1.25 * top, ((i + rnd()) / n - 0.5) * (BED_D - 0.35)];
        const dx = (rnd() - 0.5) * 0.2;
        out.push(blob(x + dx, Y + y, z, size, size * 0.9, size, shade(leaf, (rnd() - 0.45) * 0.3)));
        if (ripe && i % 2) out.push(blob(x + dx + (rnd() - 0.5) * 0.16, Y + y + 0.03, z + size * 0.5, 0.075, 0.11, 0.075, crop.look.ripe));
      }
    }
  } else {
    const fruit = tall > 0.3 ? 0.42 : 0.1;
    grid(2, 4, (x, z, c) => {
      const size = 0.16 + 0.44 * g;
      out.push(blob(x, Y - 0.02, z, size, tall * 0.7 * g + 0.04, size, c));
    });
    if (bed.growth > 0.75 && !bed.dead)
      for (let i = 0; i < (fruit > 0.3 ? 4 : 14); i++) {
        const [x, z] = [(rnd() - 0.5) * (BED_W - 0.5), ((i + 0.5) / (fruit > 0.3 ? 4 : 14) - 0.5) * (BED_D - 0.4)];
        const size = fruit * (ripe ? 1 : 0.6);
        out.push(blob(x, Y + (fruit > 0.3 ? 0 : 0.1), z, size, size * 0.8, size, ripe ? crop.look.ripe : mix(crop.look.ripe, '#7ea34f', 0.6)));
        if (fruit > 0.3) out.push(cyl(x, Y + size * 0.74, z, 0.05, 0.08, '#6d7d3c'));
      }
  }
  return out;
}

/** What a bed wants, said in a few words. */
export function bedSays(game: Game, bed: Bed): string {
  const state = bedState(game, bed);
  if (state === 'empty') return 'Nothing in it';
  if (state === 'dead') return 'Dead';
  if (state === 'ripe') return 'Ready to pick';
  const left = daysLeft(game, bed);
  const when = `${left} ${left === 1 ? 'day' : 'days'} to go`;
  return state === 'dry' ? `Thirsty, ${when}` : state === 'weedy' ? `Full of weeds, ${when}` : when;
}

/** What E does at a bed: the thing it most wants. Null opens the list of everything you can do. */
export function bedWants(game: Game, bed: Bed): { verb: string; key: string | null } {
  const state = bedState(game, bed);
  if (state === 'ripe') return { verb: 'Pick', key: `farming.harvest||${bed.id}` };
  if (state === 'dry') return { verb: 'Water', key: `farming.water||${bed.id}` };
  if (state === 'weedy') return { verb: 'Weed', key: `farming.weed||${bed.id}` };
  return { verb: state === 'empty' ? 'Sow' : state === 'dead' ? 'Clear' : 'Look', key: null };
}

export const savedBed = (game: Game, id: string): Bed | undefined => bedById(game, id);

/** How the rows of a field look today. The drawn views and 3D make the same rows from this. */
export interface FieldLook {
  key: string;
  /** Metres from row to row, and how wide a row is. */
  step: number;
  wide: number;
  tall: number;
  side: string;
  top: string;
  /** Blades in the shade of others, and the ears once there are any. */
  back: string;
  ears?: string;
  /** Bare earth thrown up, with nothing growing on it. */
  bare?: true;
}

const looks = new Map<string, FieldLook>();
export function fieldLook(game: Game, field: Pick<OutdoorField, 'id'>): FieldLook | null {
  const kinds = crops(game);
  if (!kinds) return null;
  const now: FieldNow = fieldNow(game, field.id);
  const crop = kinds.get(now.crop);
  const key = `${now.crop}/${now.stage}/${now.growth}`;
  let look = looks.get(key);
  if (!look) looks.set(key, (look = { key, ...rowsOf(now, crop) }));
  return look;
}

function rowsOf({ stage, growth }: FieldNow, crop: CropKind | undefined): Omit<FieldLook, 'key'> {
  const { leaf, ripe, tall } = crop?.look ?? { leaf: '#8fae52', ripe: '#dcc06a', tall: 0.9 };
  if (stage === 'ploughed') return { step: 0.8, wide: 0.5, tall: 0.12, side: '#6f4f34', top: '#8d6a47', back: '#8d6a47', bare: true };
  if (stage === 'stubble') return { step: 0.5, wide: 0.24, tall: 0.13, side: '#b99f63', top: '#dcc78b', back: '#cbb374' };
  if (stage === 'ripe')
    return { step: 0.62, wide: 0.56, tall, side: shade(ripe, -0.34), back: shade(ripe, -0.15), top: ripe, ears: shade(ripe, 0.24) };
  const c = mix(leaf, ripe, Math.max(0, (growth - 0.75) * 2));
  return {
    step: 0.62,
    wide: 0.12 + 0.44 * growth,
    tall: Math.max(0.06, tall * growth),
    side: shade(c, -0.36),
    back: shade(c, -0.17),
    top: c,
    ...(growth > 0.7 ? { ears: shade(c, 0.28) } : {}),
  };
}

/** Metres between one ear-high point of a row and the next. */
export const TUFT = 0.17;
/** How high a row stands at one of those points: 0.7 to 1.1 of its height, alternating so its top looks bristly. */
export function tuftAt(row: number, i: number): number {
  const n = Math.sin(row * 127.1 + i * 311.7) * 43758.5453;
  return (i % 2 ? 0.7 : 0.96) + (n - Math.floor(n)) * 0.14;
}

/** Everything that can be done with a wild plant, or with ground somebody could dig. */
export function groundCare(game: Game, id: string, t: { label: string; detail?: string } | null): Care {
  const [what, x, z] = id.split(':');
  const wild = what === 'wild';
  const choices = game
    .options(game.player.id, { action: wild ? 'foraging.pick' : 'farming.make' })
    .filter((o) => !wild || o.variant?.startsWith(`${x}:${z}/`))
    .map((o) => ({ key: o.key, label: o.label, reason: o.enabled ? null : (o.reason ?? 'Not now.') }));
  return { id, name: t?.label ?? 'Open ground', feeling: t?.detail ?? '', needs: [], choices, none: 'There is nothing to be done here.' };
}

/** How a bed is doing and everything that can be done with it, or with all of them here. */
export function bedCare(game: Game, id: string): Care | null {
  const bed = savedBed(game, id);
  const all = game.options(game.player.id).filter((o) => /^farming\.(sow|water|weed|harvest|seed|clear|unmake)$/.test(o.actionId));
  const mine = all.filter((o) => (o.actionId === 'farming.sow' ? !bed?.crop : !bed || o.variant === id || o.variant === 'all'));
  const choices = mine.map((o) => ({ key: o.key, label: o.label, reason: o.enabled ? null : (o.reason ?? 'Not now.') }));
  const seedless = !choices.some((c) => c.key.startsWith('farming.sow')) && !bed?.crop;
  const none = 'You have no seed. Grocers and farms sell it.';
  if (!bed) return { id, name: 'The beds', feeling: seedless ? none : '', needs: [], choices, none };
  const crop = cropOf(game, bed);
  return {
    id,
    name: crop?.label ?? 'Empty bed',
    feeling: bedSays(game, bed),
    needs: crop
      ? [
          { label: 'Grown', value: bed.growth * 100 },
          { label: 'Water', value: waterIn(game, bed) },
          { label: 'Clear of weeds', value: 100 - bed.weeds },
          { label: 'Health', value: bed.health },
        ]
      : [],
    choices,
    none,
  };
}

/** How far along a row its first blade stands, in blades, so that no two rows line up. */
export const tuftFrom = (row: number): number => {
  const n = Math.sin(row * 91.7) * 9631.13;
  return n - Math.floor(n);
};
