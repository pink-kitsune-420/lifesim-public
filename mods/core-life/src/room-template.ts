// A room somebody arranged, kept to be used again: in another home, another life or by somebody else. The same data as
// an arranged room, with the designs in it, and without what belongs to the building.

import type { Content } from '@lifesim/engine';
import { BUILTIN_FURNITURE, readFurnitureDesign, type FurnitureBook, type FurnitureDesign } from './furniture-design';
import { readArrangement, type RoomArrangement, type RoomPiece } from './room-arrangement';

export const ROOM_FORMAT = 'lifesim-room';
const MAX_ROOM_DESIGNS = 40;

export interface RoomTemplate {
  format: typeof ROOM_FORMAT;
  version: 1;
  id: string;
  name: string;
  description?: string;
  /** What kind of room it was: 'living', 'bedroom'. Only so that it is found again. */
  use?: string;
  /** The worlds it was made for. It works in any. */
  kits?: string[];
  layout: RoomArrangement;
  /** What each bought thing in it is, for a world whose shops have something else. */
  shapes?: Record<string, string>;
  designs?: FurnitureDesign[];
}

const text = (v: unknown, most: number): string =>
  typeof v === 'string'
    ? v
        .replace(/[\u0000-\u001f\u007f]/g, ' ')
        .trim()
        .slice(0, most)
    : '';
const ID = /^[a-z0-9][a-z0-9._-]{0,79}$/i;

/** What a template keeps of a room: nothing of the building, and nothing that was put away. */
export const keepable = (pieces: readonly RoomPiece[]): RoomPiece[] => pieces.filter((p) => !p.fixed && !p.hidden).map((p) => ({ ...p }));

export function roomTemplate(
  id: string,
  name: string,
  layout: RoomArrangement,
  more: Pick<RoomTemplate, 'description' | 'use' | 'kits' | 'shapes'> & { designs?: readonly FurnitureDesign[] } = {},
): RoomTemplate {
  const pieces = keepable(layout.pieces);
  const used = new Set(pieces.flatMap((p) => (p.own ? [p.of] : [])));
  const shapes = Object.fromEntries(Object.entries(more.shapes ?? {}).filter(([of]) => used.has(of)));
  const designs = (more.designs ?? []).filter((d) => used.has(d.id)).map((d) => structuredClone(d));
  return {
    format: ROOM_FORMAT,
    version: 1,
    id,
    name: text(name, 80) || 'Room',
    ...(more.description ? { description: text(more.description, 280) } : {}),
    ...(more.use ? { use: more.use } : {}),
    ...(more.kits?.length ? { kits: [...more.kits] } : {}),
    layout: { w: layout.w, d: layout.d, pieces },
    ...(Object.keys(shapes).length ? { shapes } : {}),
    ...(designs.length ? { designs } : {}),
  };
}

/** A room from a file or a pack, made safe. `notes` says in words what had to be changed or left out. */
export function readRoomTemplate(raw: unknown, book: FurnitureBook = BUILTIN_FURNITURE): { template: RoomTemplate | null; notes: string[] } {
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!o || (o.format !== undefined && o.format !== ROOM_FORMAT)) return { template: null, notes: ['This is not a room file.'] };
  if (typeof o.version === 'number' && o.version > 1) return { template: null, notes: ['This room was made with a newer LifeSim.'] };
  const { arrangement, notes } = readArrangement(o.layout);
  if (!arrangement) return { template: null, notes };
  const designs: FurnitureDesign[] = [];
  for (const d of Array.isArray(o.designs) ? o.designs.slice(0, MAX_ROOM_DESIGNS) : []) {
    const read = readFurnitureDesign(d, book);
    if (read.design && !designs.some((q) => q.id === read.design!.id)) designs.push(read.design);
    else if (!read.design) notes.push('A design in it could not be read.');
  }
  const shapes: Record<string, string> = {};
  if (o.shapes && typeof o.shapes === 'object' && !Array.isArray(o.shapes))
    for (const [of, shape] of Object.entries(o.shapes).slice(0, 200))
      if (ID.test(of) && typeof shape === 'string' && ID.test(shape)) shapes[of] = shape;
  const kits = Array.isArray(o.kits) ? o.kits.filter((k): k is string => typeof k === 'string' && ID.test(k)).slice(0, 20) : [];
  const name = text(o.name, 80) || 'Room';
  const id = typeof o.id === 'string' && ID.test(o.id) ? o.id : 'room';
  return {
    template: roomTemplate(id, name, arrangement, {
      description: text(o.description, 280),
      ...(typeof o.use === 'string' && ID.test(o.use) ? { use: o.use } : {}),
      kits,
      shapes,
      designs,
    }),
    notes: [...new Set(notes)],
  };
}

// ------------------------------------------------------------------------------------------------ rooms to start from

/** What it is, where its middle is, which way it faces, and how wide and deep it is. */
type Row = readonly [of: string, x: number, z: number, turn: number, w: number, d: number, more?: Partial<RoomPiece>];
const starter = (
  id: string,
  name: string,
  use: string,
  kits: string[],
  w: number,
  d: number,
  description: string,
  rows: readonly Row[],
): RoomTemplate => {
  const n = new Map<string, number>();
  const pieces = rows.map(([of, x, z, turn, pw, pd, more]): RoomPiece => {
    const nth = (n.get(of) ?? 0) + 1;
    n.set(of, nth);
    return { key: nth > 1 ? `${of}-${nth}` : of, of, x, z, turn, w: pw, d: pd, ...more };
  });
  return roomTemplate(id, name, { w, d, pieces }, { description, use, kits });
};
const MODERN = ['modern'];
const OLD = ['medieval', 'fey'];
const SPACE = ['station', 'lunar', 'martian'];

export const ROOM_STARTERS: readonly RoomTemplate[] = [
  starter('cosy-living', 'Cosy living room', 'living', MODERN, 5, 4.4, 'A sofa facing the television, with a corner to read in.', [
    ['rug', -0.4, -0.3, 0, 2.6, 1.9],
    ['tv', -0.4, -1.97, 0, 1.4, 0.42],
    ['sofa', -0.4, 1.05, 180, 2, 0.9],
    ['coffee-table', -0.4, -0.15, 0, 1.1, 0.6],
    ['armchair', 1.55, -0.35, 270, 0.9, 0.85],
    ['floor-lamp', 1.95, -1.75, 0, 0.4, 0.4],
    ['bookcase', -2.28, 0.4, 90, 1.1, 0.35],
    ['plant', -2.15, -1.85, 0, 0.5, 0.5],
  ]),
  starter('quiet-bedroom', 'Quiet bedroom', 'bedroom', MODERN, 4, 4, 'A bed you can reach from both sides, and a desk by the wall.', [
    ['rug', 0, 0.2, 0, 2.4, 1.6],
    ['bed', 0, -0.95, 0, 1.6, 2.05],
    ['nightstand', -1.1, -1.75, 0, 0.45, 0.4],
    ['nightstand', 1.1, -1.75, 0, 0.45, 0.4],
    ['wardrobe', -1.68, 0.5, 90, 1.2, 0.6],
    ['desk', 1.64, 0.7, 270, 1.2, 0.6],
    ['chair', 1.0, 0.7, 90, 0.48, 0.5],
  ]),
  starter('home-office', 'Home office', 'study', MODERN, 3.6, 3.4, 'A desk with the door in sight, and books within reach.', [
    ['rug', 0, -0.1, 0, 2, 1.4],
    ['desk', 0.15, -0.35, 0, 1.4, 0.7],
    ['chair', 0.15, -1, 0, 0.5, 0.52],
    ['bookcase', -1.58, -0.6, 90, 1.2, 0.35],
    ['cabinet', 1.52, -0.7, 270, 1, 0.45],
    ['armchair', -1.15, 1.2, 180, 0.85, 0.8],
    ['plant', 1.45, 1.35, 0, 0.45, 0.45],
  ]),
  starter('hall-of-the-manor', 'Hall with a long table', 'living', OLD, 6, 5, 'Room for the whole household at one table.', [
    ['long-table', 0, -0.2, 0, 3, 0.95],
    ['bench', 0, -1.05, 0, 2.4, 0.42],
    ['bench', 0, 0.65, 180, 2.4, 0.42],
    ['armchair', -2.15, -0.2, 90, 0.8, 0.75],
    ['cabinet', 1.9, -2.24, 0, 1.3, 0.48],
    ['bookcase', -1.9, -2.3, 0, 1.1, 0.36],
    ['floor-lamp', 2.7, 1.9, 0, 0.4, 0.4],
  ]),
  starter('bedchamber', 'Bedchamber', 'bedroom', OLD, 4.4, 4, 'A great bed, a place for clothes and a seat by the light.', [
    ['rug', 0.2, 0.35, 0, 2.2, 1.5],
    ['bed', 0.2, -0.95, 0, 1.7, 2.05],
    ['nightstand', -0.95, -1.75, 0, 0.45, 0.4],
    ['wardrobe', -1.88, 0.2, 90, 1.3, 0.6],
    ['side-table', 1.8, 0.45, 270, 0.55, 0.55],
    ['armchair', 1.65, 1.35, 250, 0.8, 0.75],
  ]),
  starter('crew-quarters', 'Crew quarters', 'bedroom', SPACE, 3.6, 3.2, 'Everything one person needs, along the walls.', [
    ['bed', -1.2, -0.55, 0, 1, 2],
    ['locker', 0, -1.35, 0, 0.9, 0.45],
    ['desk', 1.47, -0.5, 270, 1.2, 0.6],
    ['chair', 0.85, -0.5, 90, 0.48, 0.5],
    ['cabinet', 1.52, 0.8, 270, 0.9, 0.45],
  ]),
  starter('mess-table', 'Mess and lounge', 'living', SPACE, 5, 4, 'One half to eat in, the other to sit.', [
    ['table', -1.3, 0, 0, 1.5, 0.9],
    ['chair', -1.65, -0.75, 0, 0.48, 0.5],
    ['chair', -0.95, -0.75, 0, 0.48, 0.5],
    ['chair', -1.65, 0.75, 180, 0.48, 0.5],
    ['chair', -0.95, 0.75, 180, 0.48, 0.5],
    ['tv', 1.3, -1.78, 0, 1.3, 0.42],
    ['coffee-table', 1.3, -0.35, 0, 1, 0.55],
    ['sofa', 1.3, 0.75, 180, 1.9, 0.9],
    ['plant', 2.2, -1.7, 0, 0.45, 0.45],
  ]),
  starter('reading-corner', 'Reading room', 'study', [], 4, 3.6, 'Shelves along one wall and two good chairs.', [
    ['rug', 0, 0.1, 0, 2.2, 1.6],
    ['bookcase', -1.15, -1.62, 0, 1.1, 0.35],
    ['bookcase', 0, -1.62, 0, 1.1, 0.35],
    ['bookcase', 1.15, -1.62, 0, 1.1, 0.35],
    ['armchair', -0.95, 0.35, 60, 0.9, 0.85],
    ['armchair', 0.95, 0.35, 300, 0.9, 0.85],
    ['side-table', 0, 0.45, 0, 0.5, 0.5],
    ['floor-lamp', 1.65, -0.9, 0, 0.4, 0.4],
  ]),
];

/** The rooms there are to start from: the game's own, and any a pack brought. */
export const roomStartersOf = (content: Content): readonly RoomTemplate[] =>
  (content.customRegistry<RoomTemplate>('room-templates')?.all() as readonly RoomTemplate[] | undefined) ?? ROOM_STARTERS;
