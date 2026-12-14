import { handlingProfile, CHARACTER_VISUAL_OPTIONS, type FloorplanRoom, type garmentPieces, type garmentSurfaces } from '@lifesim/bundled';
import type { RoomDef } from '@lifesim/engine';

type Piece = ReturnType<typeof garmentPieces>[number];
export function garmentColor(piece: Pick<Piece, 'item' | 'look'>, defaultColor?: string) {
  return (
    handlingProfile(piece.item)?.color ??
    CHARACTER_VISUAL_OPTIONS.outfitColor.find((c) => c.id === (piece.look?.outfitColor ?? defaultColor))?.swatch ??
    (piece.item === 'wool-coat' ? '#885f51' : piece.item === 'waterproof-parka' ? '#527467' : '#4372a7')
  );
}

// These are display anchors only. The game resolves occupancy and move
// permissions from the room and stable surface id, never from pixels.
export function garmentTargets(surfaces: ReturnType<typeof garmentSurfaces>, pieces: Piece[], room?: RoomDef, plan?: FloorplanRoom) {
  // Match drawRoomArchitecture in bundled/map-svg. A marked spot always wins.
  const fixtures = new Map<string, { x: number; y: number }>();
  if (plan) {
    const { w, h } = plan;
    if (room?.kind === 'living' || room?.kind === 'cottage') fixtures.set('console', { x: 1 - 15 / w, y: 13.5 / h });
    if (room?.kind === 'kitchen') fixtures.set('counter', { x: 0.37, y: 10 / h });
    if (room?.kind === 'bedroom') fixtures.set('dresser', { x: 15 / w, y: 21 / h });
  }
  const targets = [...surfaces, { id: '', label: 'Floor', height: 0 }];
  return targets.map(({ id, label, height }) => {
    const explicit = room?.spots?.find((s) => s.id === id && s.tags?.includes('garment-surface'));
    const spot = plan?.spots.find((s) => s.spot.id === id);
    const anchor = (!explicit && fixtures.get(id)) || (plan && spot ? { x: (spot.x - plan.x) / plan.w, y: (spot.y - plan.y) / plan.h } : undefined);
    const placed = surfaces.find((s) => s.id === id)?.furniture;
    const furniture = placed && plan ? { x: (20.5 + 14 * placed.index) / plan.w, y: 1 - 10 / plan.h } : undefined;
    const x = furniture?.x ?? anchor?.x ?? explicit?.rx ?? (id ? 0.25 : 0.65);
    const y = furniture?.y ?? anchor?.y ?? explicit?.ry ?? (id ? 0.31 : 0.69);
    const copies = pieces.filter((p) => p.here && (p.support?.id ?? '') === id);
    return { id, label, height, x, y, copies, ...(placed ? { slot: placed.slot } : {}) };
  });
}

/** Keep tap targets apart, including coincident mod spots. The coordinate
 * stays visible via a leader. Dense plans retain the full text selector. */
export function garmentPins(targets: { x: number; y: number }[], width: number, height: number, lift = 0) {
  const placed: { x: number; y: number }[] = [];
  return targets.map(({ x, y }) => {
    const px = Number.isFinite(x) ? Math.max(0, Math.min(1, x)) * width : width / 2;
    const py = Number.isFinite(y) ? Math.max(0, Math.min(1, y)) * height : height / 2;
    let best = Infinity,
      pin: { x: number; y: number } | undefined;
    for (let u = 28; u <= width - 28; u += 6)
      for (let v = 28; v <= height - 28; v += 6) {
        const d = (u - px) ** 2 + (v - py + lift) ** 2;
        if (d < best && placed.every((p) => (u - p.x) ** 2 + (v - p.y) ** 2 >= 56 ** 2)) {
          pin = { x: u, y: v };
          best = d;
        }
      }
    if (pin) placed.push(pin);
    return { pin, px, py };
  });
}
