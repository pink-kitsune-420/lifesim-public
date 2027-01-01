import {
  fitArrangement,
  freeKey,
  depthBetween,
  takesFloor,
  type FurnitureBook,
  type FurnitureDesign,
  type RoomPiece,
  type RoomTemplate,
  type WorldKitId,
} from '@lifesim/bundled';
import { ownThing, plainShape, shapeLabel, type Belongings, type OwnThing, type StandingPiece } from './arranged-room';
import { copyOf, inBuilding, keepInside, type ArrangeSpace } from './room-arrange';

// Putting a saved room into another one: what is here already goes to its place in it, what isn't is looked for in this
// world, and what finds no room or has no like here is said by name.

/** What there is in this world to stand in for a piece of a template. */
export interface RoomSupply {
  /** One's own thing or a design by its id, with how it is called and how big it is here. */
  thing(id: string): { label: string; shape: string; w: number; d: number; h: number } | undefined;
  /** Things of a shape, the likeliest first: what is at hand, then what costs least. */
  like(shape: string): readonly { id: string; label: string; w: number; d: number; h: number; hand: number }[];
  /** How high a usual piece of a shape is. */
  tall(shape: string, w: number, d: number): number;
  /** What this world has nothing of. */
  strange?(shape: string): boolean;
  /** Everything is free here, so a usual piece may simply be there. */
  free: boolean;
}
export interface UsedRoom {
  pieces: StandingPiece[];
  /** What didn't go in, and why. */
  left: { name: string; why: 'room' | 'world' }[];
  designs: FurnitureDesign[];
}

const shapeIn = (t: RoomTemplate, p: RoomPiece): string => (p.own ? (t.shapes?.[p.of] ?? '') : p.of);

export function useRoomTemplate(t: RoomTemplate, now: readonly StandingPiece[], space: ArrangeSpace, supply: RoomSupply): UsedRoom {
  const left: UsedRoom['left'] = [];
  const { arrangement: fitted, left: tight } = fitArrangement(t.layout, space.w, space.d);
  const nameOf = (p: RoomPiece) => t.designs?.find((d) => d.id === p.of)?.name ?? supply.thing(p.of)?.label ?? shapeLabel(shapeIn(t, p) || p.of);
  for (const p of tight) left.push({ name: nameOf(p), why: 'room' });

  // What belongs to the building stays as it is.
  const fixed = now.filter((p) => p.fixed);
  const arrangement = { ...fitted, pieces: besideWhatIsBuilt(fitted.pieces, fixed, space) };
  const rest = now.filter((p) => !p.fixed);
  const keys = new Set(now.map((p) => p.key));
  const inHand = new Map<string, number>();
  const take = (test: (p: StandingPiece) => boolean) => {
    const i = rest.findIndex(test);
    return i < 0 ? undefined : rest.splice(i, 1)[0];
  };
  const shapeOf = (p: StandingPiece) => plainShape(p.own ? (supply.thing(p.of)?.shape ?? '') : p.of);
  const designs = new Map((t.designs ?? []).map((d) => [d.id, d]));

  const put: StandingPiece[] = [];
  /** One of this room's own pieces, or something new, where the template has one. */
  const stand = (p: RoomPiece, as: Pick<StandingPiece, 'of' | 'own' | 'w' | 'd' | 'h' | 'label' | 'look'>, key?: string) => {
    const name = key ?? freeKey(as.of, keys);
    keys.add(name);
    const { own: _own, look: _look, ...where } = p;
    // Only what it is comes from `as`; where it stands comes from the template.
    const { of, own, w, d, h, label, look } = as;
    const next: StandingPiece = { ...where, of, ...(own ? { own } : {}), w, d, h, label, ...(look ? { look } : {}), key: name };
    const at = keepInside(next, space);
    const it = { ...next, ...at };
    // A chimney or a stair is in the way here.
    if (it.h > 0.12 && inTheBuilding(it, fixed, space, 'in')) return void left.push({ name: as.label, why: 'room' });
    put.push(it);
  };
  const wanted = [...arrangement.pieces].sort((a, b) => Number(!!b.own) - Number(!!a.own));
  for (const p of wanted) {
    const shape = plainShape(shapeIn(t, p));
    if (p.own) {
      const here = take((q) => !!q.own && q.of === p.of);
      const thing = supply.thing(p.of);
      const design = designs.get(p.of);
      if (here || thing || design) {
        const size = thing ?? { label: design!.name, w: p.w, d: p.d, h: 1 };
        stand(p, { of: p.of, own: true, w: size.w, d: size.d, h: size.h, label: size.label }, here?.key);
        continue;
      }
    }
    if (!shape || supply.strange?.(shape)) {
      left.push({ name: nameOf(p), why: 'world' });
      continue;
    }
    // The same sort of thing that is in the room already, usual or one's own.
    const here = take((q) => !q.own && q.of === shapeIn(t, p)) ?? take((q) => shapeOf(q) === shape);
    if (here) {
      stand(p, here, here.key);
      continue;
    }
    const usual = {
      of: shapeIn(t, p),
      own: undefined,
      w: p.w,
      d: p.d,
      h: supply.tall(shape, p.w, p.d),
      label: shapeLabel(shapeIn(t, p)),
      look: p.look,
    };
    const shop = supply.like(shape);
    const handy = shop.find((s) => s.hand > (inHand.get(s.id) ?? 0));
    if (handy) inHand.set(handy.id, (inHand.get(handy.id) ?? 0) + 1);
    const it = handy ?? (supply.free ? undefined : shop[0]);
    // Nobody sells rugs here: then it is simply there, like the usual ones.
    stand(p, it ? { of: it.id, own: true, w: it.w, d: it.d, h: it.h, label: it.label } : usual);
  }
  // What was here and isn't in the template is put away.
  const away = rest.map((p): StandingPiece => ({ ...p, hidden: true }));
  return { pieces: [...fixed, ...put, ...away], left, designs: [...designs.values()].filter((d) => put.some((p) => p.of === d.id)) };
}

const inTheBuilding = (p: RoomPiece, fixed: readonly RoomPiece[], space: ArrangeSpace, which: 'in' | 'way' | 'door'): boolean =>
  takesFloor(p) && (inBuilding(p, space, which) || fixed.some((f) => takesFloor(f) && depthBetween(p, f) > 0.08));

/** What would stand in the stairs or against the chimney goes to the nearest free spot, rather along its wall than away from it. */
function besideWhatIsBuilt(pieces: readonly RoomPiece[], fixed: readonly RoomPiece[], space: ArrangeSpace): RoomPiece[] {
  const out = [...pieces];
  // Nothing has to make way for a mat.
  const counts = (p: RoomPiece) => takesFloor(p) && p.of !== 'rug' && p.of !== 'mat';
  for (const [i, p] of out.entries()) {
    if (!counts(p) || !inTheBuilding(p, fixed, space, 'way')) continue;
    const sideways = Math.round(p.turn / 90) % 2 !== 0;
    let best: { p: RoomPiece; cost: number } | null = null;
    for (let dx = -space.w; dx <= space.w; dx += 0.1)
      for (let dz = -space.d; dz <= space.d; dz += 0.1) {
        const cost = Math.hypot(dx * (sideways ? 2 : 1), dz * (sideways ? 1 : 2));
        if (best && cost >= best.cost) continue;
        const to = { ...p, x: p.x + dx, z: p.z + dz };
        const at = keepInside(to, space);
        if (Math.abs(at.x - to.x) + Math.abs(at.z - to.z) > 0.01 || inTheBuilding(to, fixed, space, 'door')) continue;
        if (out.some((q) => q !== p && counts(q) && depthBetween(to, q) > 0.02)) continue;
        best = { p: to, cost };
      }
    if (!best) continue;
    // What stands on it comes along.
    const on = { x: best.p.x - p.x, z: best.p.z - p.z };
    for (const [j, q] of out.entries())
      if (q.y && !q.wall && depthBetween(q, { ...p, w: p.w + 0.02, d: p.d + 0.02 }) > 0) out[j] = { ...q, x: q.x + on.x, z: q.z + on.z };
    out[i] = best.p;
  }
  return out;
}

/** Another one of a piece: of a usual one it is one from the shop, where things cost something. */
export function anotherOne(p: StandingPiece, pieces: readonly StandingPiece[], space: ArrangeSpace, supply: RoomSupply): StandingPiece {
  const shop = p.own || supply.free ? undefined : supply.like(plainShape(p.of))[0];
  if (!shop) return copyOf(p, pieces, space);
  const { look: _, ...plain } = p;
  return copyOf({ ...plain, of: shop.id, own: true, w: shop.w, d: shop.d, h: shop.h, label: shop.label }, pieces, space);
}

/** A saved room as the set of a scene: nobody has to own or buy anything for it. */
export function setBelongings(t: RoomTemplate, book?: FurnitureBook, kit?: WorldKitId | null): Belongings {
  const made = new Map<string, OwnThing | undefined>();
  for (const d of t.designs ?? [])
    made.set(
      d.id,
      ownThing({ id: d.id, label: d.name, roomId: '', def: { id: d.id, slot: 'design', name: d.name, design: d } }, book, kit) ?? undefined,
    );
  const pieces = t.layout.pieces.flatMap((p): RoomPiece[] => {
    if (!p.own || made.has(p.of)) return [p];
    // Something bought is only its shape here.
    const shape = shapeIn(t, p);
    const { own: _, ...rest } = p;
    return shape ? [{ ...rest, of: shape }] : [];
  });
  return { things: [], thing: (id) => made.get(id), layout: () => ({ arrangement: { ...t.layout, pieces }, lifted: new Map() }) };
}
