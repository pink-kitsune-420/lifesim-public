// What holds what up. Weight goes from the roof down through whatever stands under it; a piece with nothing left to rest on
// comes down, and one that carries more than it can bear gives way.
import type { HousePlan, Piece } from './plan';
import { piecesOf } from './plan';
import { partOf, spansOf, type PartBook } from './parts';

/** How a piece is, 0 to 100; one that isn't listed is as good as new. A piece that has come down is at 0. */
export type Health = Readonly<Record<string, number>>;

export interface Standing {
  pieces: readonly Piece[];
  up: ReadonlySet<string>;
  /** Kilograms on each piece, its own weight left out. */
  load: ReadonlyMap<string, number>;
  /** How much of what it can bear that is: more than 1 and it will not hold for long. */
  strain: ReadonlyMap<string, number>;
}

/** People and furniture on a square of floor. */
const LIVED_IN = 700;
/** Weakened things bear less, and the last of it goes quickly. */
const strength = (h: number): number => Math.max(0.02, Math.min(1, 0.15 + (h / 100) * 1.1));

/** `made` is what has been put up so far; everything, when left out. `extra` is snow on a square of roof, in kilograms. */
export function standing(plan: HousePlan, book: PartBook, health: Health = {}, made?: ReadonlySet<string>, extra = 0): Standing {
  const pieces = piecesOf(plan, spansOf(plan, book));
  const up = new Set(pieces.filter((p) => (!made || made.has(p.id)) && (health[p.id] ?? 100) > 0).map((p) => p.id));
  // Whatever has lost its footing takes what stood on it along.
  for (let again = true; again;) {
    again = false;
    for (const p of pieces)
      if (up.has(p.id) && !p.on.some((way) => way.every((id) => up.has(id)))) {
        up.delete(p.id);
        again = true;
      }
  }
  const load = new Map<string, number>();
  const strain = new Map<string, number>();
  // From the top down: nothing rests on a piece that comes before it.
  for (const p of [...pieces].reverse()) {
    if (!up.has(p.id)) continue;
    const part = partOf(plan, p, book);
    const on = (load.get(p.id) ?? 0) + (p.kind === 'floor' && p.level > 0 ? LIVED_IN : p.kind === 'roof' ? extra : 0);
    load.set(p.id, on);
    strain.set(p.id, on / Math.max(1, (part?.bears ?? 1) * strength(health[p.id] ?? 100)));
    const ways = p.on.filter((way) => way.length && way.every((id) => up.has(id)));
    const under = new Set(ways.flat());
    for (const id of under) load.set(id, (load.get(id) ?? 0) + (on + (part?.weighs ?? 0)) / under.size);
  }
  return { pieces, up, load, strain };
}

/** Everything that comes down: what gave way, and what went with it. */
export function comesDown(
  plan: HousePlan,
  book: PartBook,
  health: Health,
  made?: ReadonlySet<string>,
  extra = 0,
): { fell: string[]; gave: string[] } {
  const before = new Set(
    piecesOf(plan, spansOf(plan, book))
      .map((p) => p.id)
      .filter((id) => (!made || made.has(id)) && (health[id] ?? 100) > 0),
  );
  const now: Record<string, number> = { ...health };
  const gave: string[] = [];
  let last: Standing;
  for (;;) {
    last = standing(plan, book, now, made, extra);
    const over = [...last.strain].filter(([, s]) => s > 1.5).sort((a, b) => b[1] - a[1])[0];
    if (!over) break;
    now[over[0]] = 0;
    gave.push(over[0]);
  }
  return { fell: [...before].filter((id) => !last.up.has(id)), gave };
}

/** Why a plan would not stand if it were built, in words, or null. */
export function wontStand(plan: HousePlan, book: PartBook): string | null {
  const s = standing(plan, book);
  const bad = s.pieces.find((p) => !p.on.length);
  if (bad)
    return bad.kind === 'roof'
      ? 'The roof can’t reach that far. Put a wall in between, or choose a roof that spans more.'
      : 'The upper floor can’t reach that far. It needs a wall under it, or a stronger floor.';
  const loose = s.pieces.find((p) => !s.up.has(p.id));
  if (loose) return 'Part of it has nothing to stand on.';
  const over = [...s.strain].filter(([, k]) => k > 1).sort((a, b) => b[1] - a[1])[0];
  if (!over) return null;
  const kind = s.pieces.find((p) => p.id === over[0])!.kind;
  const names: Partial<Record<Piece['kind'], string>> = { wall: 'walls', inner: 'inner walls', footing: 'foundation', floor: 'floor', roof: 'roof' };
  return `It is too heavy for the ${names[kind] ?? 'frame'}. Choose something stronger there, or something lighter on top.`;
}
