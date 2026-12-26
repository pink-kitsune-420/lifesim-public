// What holds what up on a house of single pieces. Weight goes from the roof down through whatever stands under it; a piece with
// nothing left to rest on comes down, and one that carries more than it can bear gives way.
import { cantPlace, holdsUp, inOrder, stillUp, type Frame, type FrameKind, type FrameLimits, type Placed } from './frame';
import { pieceScale, reachOf, type PartBook } from './parts';

/** How a piece is, 0 to 100; one that isn't listed is as good as new. A piece that has come down is at 0. */
export type Health = Readonly<Record<string, number>>;

export interface Standing {
  frame: Frame;
  up: ReadonlySet<string>;
  /** Kilograms on each piece, its own weight left out. */
  load: ReadonlyMap<string, number>;
  /** How much of what it can bear that is: more than 1 and it will not hold for long. */
  strain: ReadonlyMap<string, number>;
}

/** People and furniture on a 3 m square of floor (scaled to 0.25 per 1.5 m square). */
const LIVED_IN = 700;
/** Weakened things bear less, and the last of it goes quickly. */
const strength = (h: number): number => Math.max(0.02, Math.min(1, 0.15 + (h / 100) * 1.1));
const ORDER: readonly FrameKind[] = ['footing', 'floor', 'post', 'wall', 'low', 'beam', 'stairs', 'ladder', 'roof'];
const rankOf = (p: Placed) => p.level * 10 + ORDER.indexOf(p.kind) - (p.kind === 'roof' ? 9.5 : 0);

/** `extra` is snow on a 3 m square of roof, in kilograms (scaled per 1.5 m square). */
export function standing(frame: Frame, book: PartBook, health: Health = {}, extra = 0): Standing {
  const reach = reachOf(book);
  const alive: Record<string, Placed> = {};
  for (const [id, p] of Object.entries(frame)) if ((health[id] ?? 100) > 0) alive[id] = p;
  const up = stillUp(alive, reach);
  const upFrame: Record<string, Placed> = {};
  for (const id of up) upFrame[id] = alive[id]!;
  const load = new Map<string, number>();
  const strain = new Map<string, number>();
  // From the top down: roofs and upper storeys push weight onto the bearers below them.
  for (const [id, p] of inOrder(upFrame).reverse()) {
    const part = book(p.part);
    const scale = pieceScale(p.kind, p.part, book);
    const on = (load.get(id) ?? 0) + (p.kind === 'floor' && p.level > 0 ? LIVED_IN * 0.25 : p.kind === 'roof' ? extra * 0.25 : 0);
    load.set(id, on);
    strain.set(id, on / Math.max(1, (part?.bears ?? 1) * scale * strength(health[id] ?? 100)));
    const rank = rankOf(p);
    const ways = holdsUp(upFrame, p, reach).filter((w) => w.length && w.every((k) => up.has(k)));
    if (!ways.length) continue;
    // Prefer bearing members on the storey below (so stacked walls carry weight straight down rather than crushing floorboards).
    const belowWays = ways.filter((w) => w.every((k) => upFrame[k]!.level < p.level));
    const lowerWays = belowWays.length ? belowWays : ways.filter((w) => w.every((k) => rankOf(upFrame[k]!) < rank));
    let under: Set<string>;
    if (lowerWays.length) under = new Set(lowerWays.flat());
    else {
      // Cantilevered floors/roofs lean on a bearer at a lower rank held down by an adjacent square: push the weight onto the bearer.
      const lower = ways.flat().filter((k) => k !== id && rankOf(upFrame[k]!) < rank);
      under = new Set(lower.length ? lower : ways.flat().filter((k) => k !== id));
    }
    if (!under.size) continue;
    const share = (on + (part?.weighs ?? 0) * scale) / under.size;
    for (const k of under) load.set(k, (load.get(k) ?? 0) + share);
  }
  return { frame, up, load, strain };
}

/** Everything that comes down: what gave way, and what went with it. */
export function comesDown(frame: Frame, book: PartBook, health: Health, extra = 0): { fell: string[]; gave: string[] } {
  const before = Object.keys(frame).filter((id) => (health[id] ?? 100) > 0);
  const now: Record<string, number> = { ...health };
  const gave: string[] = [];
  let last: Standing;
  for (;;) {
    last = standing(frame, book, now, extra);
    const over = [...last.strain].filter(([, s]) => s > 1.5).sort((a, b) => b[1] - a[1])[0];
    if (!over) break;
    now[over[0]] = 0;
    gave.push(over[0]);
  }
  return { fell: before.filter((id) => !last.up.has(id)), gave };
}

/** Why a frame would not stand if it were built, in words, or null. */
export function wontStand(frame: Frame, book: PartBook, limits?: FrameLimits): string | null {
  const entries = Object.entries(frame);
  if (!entries.length) return 'There is nothing drawn yet.';
  const reach = reachOf(book);
  for (const [id, p] of entries) {
    if (holdsUp(frame, p, reach).length) continue;
    if (p.kind === 'roof') return 'The roof can’t reach that far. Put a wall in between, or choose a roof that spans more.';
    if (p.kind === 'floor' && p.level > 0) return 'The upper floor can’t reach that far. It needs a wall under it, or a stronger floor.';
    const { [id]: _self, ...rest } = frame;
    return cantPlace(rest, p, reach, limits) ?? 'Part of it has nothing to stand on.';
  }
  const s = standing(frame, book);
  if (s.up.size < entries.length) return 'Part of it has nothing to stand on.';
  const over = [...s.strain].filter(([, k]) => k > 1).sort((a, b) => b[1] - a[1])[0];
  if (!over) return null;
  const kind = frame[over[0]]!.kind;
  const names: Partial<Record<FrameKind, string>> = {
    wall: 'walls',
    low: 'low walls',
    post: 'posts',
    beam: 'beams',
    footing: 'foundation',
    floor: 'floor',
    roof: 'roof',
  };
  return `It is too heavy for the ${names[kind] ?? 'frame'}. Choose something stronger there, or something lighter on top.`;
}
