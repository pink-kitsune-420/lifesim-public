import { readRoomTemplate, type FurnitureBook, type RoomTemplate } from '@lifesim/bundled';
import { slugifyExportName } from '../export/scene-exporter';
import { creatorLibrary, type CreatorAssetRecord } from './creator-library';

// Rooms somebody kept: in My Library, and as `.lifesim-room.json`.

/** The room a library entry holds, checked; null when it holds something else. */
export const roomOfRecord = (rec: Pick<CreatorAssetRecord, 'kind' | 'payload'>, book?: FurnitureBook): RoomTemplate | null =>
  rec.kind === 'room' ? readRoomTemplate(rec.payload, book).template : null;

export const newRoomId = (name: string): string => `${slugifyExportName(name).slice(0, 40)}-${Date.now().toString(36)}`;

export function keepRoom(t: RoomTemplate): CreatorAssetRecord {
  // Somebody else's room must not take the place of one's own that happens to have the same id.
  const id = `room-${t.id}`;
  const own = creatorLibrary.get(id);
  const same = !own || JSON.stringify(own.payload) === JSON.stringify(t) || own.name === t.name;
  const n = t.layout.pieces.length;
  return creatorLibrary.save({
    id: same ? id : `room-${newRoomId(t.name)}`,
    kind: 'room',
    name: t.name,
    description: t.description || `${t.layout.w.toFixed(1)} × ${t.layout.d.toFixed(1)} m, ${n} ${n === 1 ? 'piece' : 'pieces'}`,
    tags: ['room', ...(t.use ? [t.use] : [])],
    era: t.kits?.length === 1 ? t.kits[0]! : 'any',
    payload: t as unknown as Record<string, unknown>,
  });
}

export const roomFile = (t: RoomTemplate): { blob: Blob; filename: string } => ({
  blob: new Blob([JSON.stringify(t, null, 2)], { type: 'application/json' }),
  filename: `${slugifyExportName(t.name)}.lifesim-room.json`,
});
