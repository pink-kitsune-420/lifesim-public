import type { WorldAABB } from './world-interfaces';
import type { OutdoorChunk, OutdoorObject } from './open-world';
import { turnDesign } from './furniture-parts';
import { turnParts } from './prop-parts';
import type { PlacedProp, ScenePlan } from './scene-plan';

/**
 * Seeing the world from another side, by quarter turns. The drawn views paint what is far first and near last, always
 * looking along -Z; turning the camera is turning everything the other way before painting, and turning clicks and
 * steps back afterwards. The turn is the same one `turnParts` makes.
 */
export type QuarterTurn = 0 | 1 | 2 | 3;

export const quarter = (n: number): QuarterTurn => (((Math.round(n) % 4) + 4) % 4) as QuarterTurn;

/** From the world into the view. */
export function turnPoint(x: number, z: number, t: QuarterTurn): { x: number; z: number } {
  return t === 0 ? { x, z } : t === 1 ? { x: z, z: -x } : t === 2 ? { x: -x, z: -z } : { x: -z, z: x };
}

/** From the view back into the world. */
export const unturnPoint = (x: number, z: number, t: QuarterTurn) => turnPoint(x, z, quarter(4 - t));

/** Anything with a place and, perhaps, a direction. */
export function turnBody<T extends { x: number; z: number }>(body: T, t: QuarterTurn): T {
  if (t === 0) return body;
  const yaw = (body as { yawRad?: number }).yawRad;
  return { ...body, ...turnPoint(body.x, body.z, t), ...(yaw === undefined ? {} : { yawRad: yaw + (t * Math.PI) / 2 }) };
}

/** A footprint: centre, width and depth. */
export function turnBox<T extends { x: number; z: number; w: number; d: number }>(box: T, t: QuarterTurn): T {
  return t === 0 ? box : { ...box, ...turnPoint(box.x, box.z, t), w: t % 2 ? box.d : box.w, d: t % 2 ? box.w : box.d };
}

export function turnBounds(b: WorldAABB, t: QuarterTurn): WorldAABB {
  if (t === 0) return b;
  const p = turnPoint(b.minX, b.minZ, t);
  const q = turnPoint(b.maxX, b.maxZ, t);
  return { ...b, minX: Math.min(p.x, q.x), maxX: Math.max(p.x, q.x), minZ: Math.min(p.z, q.z), maxZ: Math.max(p.z, q.z) };
}

const WALLS = ['back', 'left', 'front', 'right'] as const;

/** Painting caches by identity, so the same thing seen from the same side must stay the same object. */
function remembered<K extends object>(turn: (thing: K, t: QuarterTurn) => K): (thing: K, t: QuarterTurn) => K {
  const seen = new WeakMap<K, Partial<Record<QuarterTurn, K>>>();
  return (thing, t) => {
    if (t === 0) return thing;
    let sides = seen.get(thing);
    if (!sides) seen.set(thing, (sides = {}));
    return (sides[t] ??= turn(thing, t));
  };
}

const turnProp = (p: PlacedProp, t: QuarterTurn): PlacedProp => ({
  ...turnBox(p, t),
  turns: quarter(p.turns + t),
  parts: turnParts(p.parts, t),
  ...(p.design ? { design: turnDesign(p.design, t) } : {}),
  ...(p.wall ? { wall: WALLS[(WALLS.indexOf(p.wall) + t) % 4]! } : {}),
});

/** A furnished room; what hung on the back wall is now on a side wall, and so on. */
export const turnPlan = remembered<ScenePlan>((plan, t) => ({
  ...plan,
  turned: t,
  props: plan.props.map((p) => turnProp(p, t)),
  stairs: plan.stairs.map((f) => ({ pieces: f.pieces.map((p) => ({ ...p, ...turnProp(p, t) })), hole: f.hole && turnBox(f.hole, t) })),
  rug: plan.rug && turnBox(plan.rug, t),
  colliders: plan.colliders.map((c) => turnBounds(c, t)),
}));

const turnObject = (o: OutdoorObject, t: QuarterTurn): OutdoorObject => ({ ...turnBox(o, t), parts: turnParts(o.parts, t) });

/** What is drawn of a piece of town. Its doors and walls stay as they are in the world. */
export const turnChunk = remembered<OutdoorChunk>((c, t) => ({
  ...c,
  ground: turnParts(c.ground, t),
  objects: c.objects.map((o) => turnObject(o, t)),
}));
