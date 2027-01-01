// A house plan from a file, made safe, and the furniture that comes with it: it waits until the house stands, and is
// then set up where it stood.
import { type Game, type Id } from '@lifesim/engine';
import { fitArrangement, furnitureLabel, MONEY, roomsOfPlace, type FurnitureDesign, type RoomArrangement } from '@lifesim/mod-core-life';
import { arrangeBill, arrangeRoom, type DesignsAlong } from '@lifesim/mod-home';
import { BUILDING_CLASSES, type BuildingClass } from './classes';
import { frameId, isEdge, SQUARES, WAY, type Frame, type FrameKind, type Placed } from './frame';
import { housesOf, patchHouse, roomsOfHouse, usualParts, type House, type HouseDraft } from './house';
import { partBook } from './parts';
import { EXTRAS, type ExtraSlot, type Opening, type RoomUse, type Side, type Slot } from './plan';

/** How one room was furnished. */
export interface RoomFurnishing {
  /** A square of the room, so that it is found again when rooms were added or renamed. */
  level: number;
  x: number;
  z: number;
  layout: RoomArrangement;
}
export interface Furnishing {
  rooms: RoomFurnishing[];
  designs?: FurnitureDesign[];
  /** Pay for what costs something. Otherwise it is left out. */
  buy?: boolean;
}

const KINDS: ReadonlySet<string> = new Set<FrameKind>(['footing', 'floor', 'post', 'wall', 'low', 'beam', 'stairs', 'ladder', 'roof']);
const OPENINGS: ReadonlySet<string> = new Set<Opening>(['door', 'window', 'wide']);
const USES: ReadonlySet<string> = new Set<RoomUse>(['living', 'kitchen', 'bedroom', 'bathroom', 'study', 'workshop', 'hall']);
const MOST = 6000;
const FAR = 60;
const plainObject = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** A house plan from a file, as far as it makes sense. What this world doesn't build with becomes what is usual here. */
export function readHouseDraft(game: Game, raw: unknown): { draft: HouseDraft | null; notes: string[] } {
  const o = plainObject(raw);
  const pieces = plainObject(o?.frame);
  if (!o || !pieces) return { draft: null, notes: ['There is no house plan in it.'] };
  const notes = new Set<string>();
  const book = partBook(game);
  const usual = usualParts(game);
  const cls =
    typeof o.buildingClass === 'string' && Object.hasOwn(BUILDING_CLASSES, o.buildingClass) ? (o.buildingClass as BuildingClass) : undefined;
  const storeys = BUILDING_CLASSES[cls ?? 'house'].maxStoreys;
  const whole = (v: unknown, least: number, most: number) => (typeof v === 'number' && Number.isInteger(v) && v >= least && v <= most ? v : null);

  const partFor = (id: unknown, slots: readonly Slot[]): Id | undefined => {
    const known = typeof id === 'string' ? book(id) : undefined;
    if (known && slots.includes(known.slot)) return known.id;
    const other = slots.map((s) => usual[s]).find((p) => !!p);
    if (other) notes.add('Some of its materials aren’t known here. It is built of what is usual.');
    return other;
  };
  const frame: Record<string, Placed> = {};
  const rows = Object.values(pieces);
  if (rows.length > MOST) return { draft: null, notes: ['The house plan is too big.'] };
  let bad = 0;
  for (const row of rows) {
    const p = plainObject(row);
    const kind = p && typeof p.kind === 'string' && KINDS.has(p.kind) ? (p.kind as FrameKind) : null;
    const [level, x, z] = [whole(p?.level, 0, storeys), whole(p?.x, -FAR, FAR), whole(p?.z, -FAR, FAR)];
    const slots: readonly Slot[] = kind === 'wall' || kind === 'low' ? ['wall', 'inner'] : kind ? [kind] : [];
    const part = kind && partFor(p!.part, slots);
    if (!p || !kind || level === null || x === null || z === null || !part) {
      bad++;
      continue;
    }
    const edge = isEdge(kind);
    const opening = (kind === 'wall' || kind === 'low') && typeof p.opening === 'string' && OPENINGS.has(p.opening) ? (p.opening as Opening) : null;
    const to = typeof p.to === 'string' && Object.hasOwn(WAY, p.to) ? (p.to as Side) : null;
    const step = whole(p.step, 0, FAR);
    const it: Placed = {
      kind,
      level,
      x,
      z,
      ...(edge ? { axis: p.axis === 'z' ? ('z' as const) : ('x' as const) } : {}),
      ...(to && (SQUARES.has(kind) || kind === 'ladder') ? { to } : {}),
      ...(step !== null && kind === 'roof' ? { step } : {}),
      ...(opening ? { opening } : {}),
      part,
      ...(typeof p.c === 'string' && /^#[0-9a-f]{6}$/i.test(p.c) ? { c: p.c } : {}),
    };
    frame[frameId(it)] = it;
  }
  if (bad) notes.add(`${bad} ${bad === 1 ? 'piece' : 'pieces'} of the plan could not be read.`);
  if (!Object.keys(frame).length) return { draft: null, notes: ['There is no house plan in it.'] };

  const fittings: Partial<Record<ExtraSlot, Id>> = {};
  const fits = plainObject(o.fittings);
  for (const slot of EXTRAS) {
    const part = fits && Object.hasOwn(fits, slot) ? partFor(fits[slot], [slot]) : undefined;
    if (part) fittings[slot] = part;
  }
  const uses: Record<string, RoomUse> = {};
  for (const [key, use] of Object.entries(plainObject(o.uses) ?? {}).slice(0, MOST))
    if (/^\d{1,2}:-?\d{1,2}:-?\d{1,2}$/.test(key) && typeof use === 'string' && USES.has(use)) uses[key] = use as RoomUse;
  return {
    draft: {
      frame: frame as Frame,
      ...(Object.keys(fittings).length ? { fittings } : {}),
      ...(Object.keys(uses).length ? { uses } : {}),
      ...(cls ? { buildingClass: cls } : {}),
      ...(typeof o.scaleTradition === 'string' && /^[a-z0-9-]{1,40}$/i.test(o.scaleTradition) ? { scaleTradition: o.scaleTradition } : {}),
    },
    notes: [...notes],
  };
}

/** What a house's furniture would cost by itself, and what of it. */
export function furnishingCost(game: Game, who: Id, f: Furnishing): number {
  const along = alongOf(f);
  // Nothing of it stands anywhere yet, so that a place that isn't there is as good as any.
  return f.rooms.reduce((sum, r) => sum + arrangeBill(game, who, '', '', r.layout, along).total, 0);
}
const alongOf = (f: Furnishing): DesignsAlong => Object.fromEntries((f.designs ?? []).map((d) => [d.id, d]));

/** Set up the furniture that waits for a house, once all of the house stands. */
export function furnishHouse(game: Game, id: string): void {
  const h: House | undefined = housesOf(game.world)[id];
  if (!h?.furnish || !h.place || !game.world.places[h.place] || Object.keys(h.draft).length) return;
  const { furnish } = h;
  const along = alongOf(furnish);
  const rooms = roomsOfHouse(h);
  const known = new Set(roomsOfPlace(game.world.places[h.place]).map((r) => r.id));
  const tight = new Set<string>();
  const unpaid = new Set<string>();
  const nameOf = (of: string) => furnish.designs?.find((d) => d.id === of)?.name ?? furnitureLabel(game, of, of.replaceAll('-', ' '));
  patchHouse(game, id, {}, ['furnish']);
  for (const r of furnish.rooms) {
    const def = rooms.find((q) => q.level === r.level && q.squares.some(([x, z]) => x === r.x && z === r.z))?.def;
    if (!def || !known.has(def.id)) continue;
    // The drawing may have been changed since.
    const { arrangement, left } = fitArrangement(r.layout, def.at.w, def.at.d);
    for (const p of left) tight.add(nameOf(p.of));
    const bill = arrangeBill(game, h.own, h.place, def.id, arrangement, along);
    const affords = furnish.buy && (!game.content.stats.has(MONEY) || game.stat(h.own, MONEY) >= bill.total);
    const gaps = new Map(bill.total && !affords ? bill.lines.filter((l) => l.each).map((l) => [l.id, l.more - l.fetched]) : []);
    for (const what of bill.unknown) gaps.set(what, Infinity);
    const pieces = arrangement.pieces.filter((p) => {
      const n = p.own && !p.hidden ? (gaps.get(p.of) ?? 0) : 0;
      if (n <= 0) return true;
      gaps.set(p.of, n - 1);
      unpaid.add(nameOf(p.of));
      return false;
    });
    arrangeRoom(game, h.own, h.place, def.id, { ...arrangement, pieces }, [], along);
  }
  if (!game.char(h.own).isPlayer) return;
  const say = [
    'The furniture is in place.',
    unpaid.size ? `Left out, because it has to be bought: ${[...unpaid].join(', ')}.` : '',
    tight.size ? `No room for: ${[...tight].join(', ')}.` : '',
  ];
  game.narrate(say.filter(Boolean).join(' '), 'good');
}
