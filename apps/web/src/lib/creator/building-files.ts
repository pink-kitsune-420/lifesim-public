import {
  cleanTurn,
  frameBounds,
  freeKey,
  HOUSE_UNIT,
  furnitureBookOf,
  furnitureDefOf,
  readFurnitureDesign,
  readHouseDraft,
  roomsOfHouse,
  type FurnitureDesign,
  type HouseDraft,
  type RoomFurnishing,
  type RoomPiece,
} from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import { BUILDING_BLUEPRINT_FORMAT } from '../export/asset-catalog-exporter';
import { readLayout, type LayoutPiece } from '../export/building-layout';
import { familyOf, mobility } from '../world/arranged-room';
import type { PropKind } from '../world/prop-parts';

// A building from a file, as something that can be built: the plan, checked, and its furniture room by room.

export interface OpenedBuilding {
  name: string;
  /** With the furniture waiting in it. */
  draft: HouseDraft;
  rooms: number;
  pieces: number;
  notes: string[];
}

function pieceOf(p: LayoutPiece, x: number, z: number, keys: Set<string>): RoomPiece | null {
  const can = mobility({ kind: p.kind as PropKind, y: p.foot?.y ?? 0, ...(p.foot?.wall ? { wall: p.foot.wall } : {}) });
  // What belongs to the building comes with the building.
  if (can === 'fixed' || can === 'passing') return null;
  const of = p.design ?? familyOf(p.kind);
  const key = freeKey(of, keys);
  keys.add(key);
  const size = p.foot ?? (p.turns % 2 ? { w: p.d, d: p.w } : { w: p.w, d: p.d });
  const wall = p.foot?.wall ?? (['picture', 'mirror', 'clock'].includes(of) ? ('back' as const) : undefined);
  return {
    key,
    of,
    ...(p.design ? { own: true as const } : {}),
    x,
    z,
    turn: cleanTurn(p.turns * 90 + (p.spin ?? 0)),
    w: size.w,
    d: size.d,
    ...(p.foot?.y ? { y: p.foot.y } : {}),
    ...(wall ? { wall } : {}),
  };
}

/** What can be built from a building file here, or why not. */
export function openBuilding(game: Game, raw: unknown): OpenedBuilding | string {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  if (!o || o.format !== BUILDING_BLUEPRINT_FORMAT) return 'This is not a building file.';
  if (!o.houseDraft) return 'There is no house plan in this file, only the rooms and furniture of a place.';
  const { draft, notes } = readHouseDraft(game, o.houseDraft);
  if (!draft) return notes.join(' ');

  const book = furnitureBookOf(game.content);
  const designs = new Map<string, FurnitureDesign>();
  for (const d of Array.isArray(o.designs) ? o.designs.slice(0, 60) : []) {
    const { design } = readFurnitureDesign(d, book);
    if (design) designs.set(design.id, design);
  }
  const layout = readLayout(o.layout).filter((p) => p.floor !== undefined);
  const b = frameBounds(draft.frame);
  const mid = { x: ((b.x0 + b.x1) * HOUSE_UNIT) / 2, z: ((b.z0 + b.z1) * HOUSE_UNIT) / 2 };
  const rooms = roomsOfHouse(draft);
  const out: RoomFurnishing[] = [];
  let lost = 0;
  let pieces = 0;
  for (const { def, level, squares } of rooms) {
    const here = layout.filter((p) => {
      if (p.floor !== level) return false;
      const [x, z] = [Math.floor(((p.foot?.x ?? p.x) + mid.x) / HOUSE_UNIT), Math.floor(((p.foot?.z ?? p.z) + mid.z) / HOUSE_UNIT)];
      return squares.some(([sx, sz]) => sx === x && sz === z);
    });
    if (!here.length) continue;
    // From the middle of the building to the middle of the room.
    const [cx, cz] = [def.at.x + def.at.w / 2 - ((b.x1 - b.x0) * HOUSE_UNIT) / 2, def.at.z + def.at.d / 2 - ((b.z1 - b.z0) * HOUSE_UNIT) / 2];
    const keys = new Set<string>();
    const list = here.flatMap((p) => {
      if (p.design && !designs.has(p.design) && !furnitureDefOf(game, p.design)) {
        lost++;
        return [];
      }
      return pieceOf(p, (p.foot?.x ?? p.x) - cx, (p.foot?.z ?? p.z) - cz, keys) ?? [];
    });
    pieces += list.length;
    out.push({ level, x: squares[0]![0], z: squares[0]![1], layout: { w: def.at.w, d: def.at.d, pieces: list } });
  }
  if (lost) notes.push(`${lost} of its designs ${lost === 1 ? 'is' : 'are'} missing from the file.`);
  const used = new Set(out.flatMap((r) => r.layout.pieces.map((p) => p.of)));
  const along = [...designs.values()].filter((d) => used.has(d.id));
  return {
    name: typeof o.name === 'string' && o.name.trim() ? o.name.trim().slice(0, 80) : 'Building',
    draft: { ...draft, ...(out.length ? { furnish: { rooms: out, ...(along.length ? { designs: along } : {}) } } : {}) },
    rooms: rooms.length,
    pieces,
    notes,
  };
}
