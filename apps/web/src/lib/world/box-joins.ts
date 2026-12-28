import type { PropPart } from './prop-parts';

// Things are put together from boxes. Where two of them meet, a face may be buried in its neighbour and an edge may run
// across what is one flat wall. Neither is worth drawing.

export interface BoxJoin {
  /** Faces nobody can see, one bit each: `1 << (axis + (max side ? 3 : 0))` with x, y, z as 0, 1, 2. */
  buried: number;
  /** The outline that is left, as pairs of points measured from the thing's own middle. Null: all twelve edges. */
  outline: number[] | null;
}

type Box = { min: number[]; max: number[]; c: string; finish: string | undefined; solid: boolean };

/** Beyond this many parts looking at every pair takes longer than drawing the odd hidden face. */
const MOST = 700;
const NEAR = 0.002;
const cache = new WeakMap<readonly PropPart[], (BoxJoin | null)[]>();

const square = (p: PropPart): boolean => p.s === 'box' && !p.yaw && !p.top && !p.lean;

/** For every part what its neighbours hide of it, or null where it is drawn whole. */
export function boxJoins(parts: readonly PropPart[]): readonly (BoxJoin | null)[] | null {
  if (parts.length < 2 || parts.length > MOST) return null;
  let made = cache.get(parts);
  if (!made) cache.set(parts, (made = joinsOf(parts)));
  return made;
}

function joinsOf(parts: readonly PropPart[]): (BoxJoin | null)[] {
  const boxes = parts.map((p): Box | null =>
    square(p)
      ? {
          min: [p.x - p.w / 2, p.y, p.z - p.d / 2],
          max: [p.x + p.w / 2, p.y + p.h, p.z + p.d / 2],
          c: p.c,
          finish: p.finish,
          solid: !p.glass,
        }
      : null,
  );
  return boxes.map((a, i) => {
    if (!a) return null;
    const touching: Box[] = [];
    for (let j = 0; j < boxes.length; j++) {
      const b = boxes[j];
      if (!b || j === i || !b.solid) continue;
      if (
        b.min[0]! > a.max[0]! + NEAR ||
        b.max[0]! < a.min[0]! - NEAR ||
        b.min[1]! > a.max[1]! + NEAR ||
        b.max[1]! < a.min[1]! - NEAR ||
        b.min[2]! > a.max[2]! + NEAR ||
        b.max[2]! < a.min[2]! - NEAR
      )
        continue;
      touching.push(b);
    }
    if (!touching.length) return null;
    let buried = 0;
    for (let axis = 0; axis < 3; axis++)
      for (const side of [0, 1]) {
        const at = side ? a.max[axis]! + NEAR : a.min[axis]! - NEAR;
        const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
        const under = touching.some(
          (b) =>
            b.min[axis]! < at &&
            b.max[axis]! > at &&
            b.min[u]! <= a.min[u]! + NEAR / 2 &&
            b.max[u]! >= a.max[u]! - NEAR / 2 &&
            b.min[v]! <= a.min[v]! + NEAR / 2 &&
            b.max[v]! >= a.max[v]! - NEAR / 2,
        );
        if (under) buried |= 1 << (axis + (side ? 3 : 0));
      }
    const same = a.solid ? touching.filter((b) => b.c === a.c && b.finish === a.finish) : [];
    return { buried, outline: same.length ? outlineOf(a, same) : null };
  });
}

/** The edges of a box without the stretches where one of its faces simply goes on in a neighbour of the same colour. */
function outlineOf(a: Box, same: readonly Box[]): number[] {
  const out: number[] = [];
  const inside = (p: readonly number[]) =>
    same.some((b) => p[0]! > b.min[0]! && p[0]! < b.max[0]! && p[1]! > b.min[1]! && p[1]! < b.max[1]! && p[2]! > b.min[2]! && p[2]! < b.max[2]!);
  for (let along = 0; along < 3; along++) {
    const [u, v] = [(along + 1) % 3, (along + 2) % 3];
    for (const su of [-1, 1])
      for (const sv of [-1, 1]) {
        const [eu, ev] = [su > 0 ? a.max[u]! : a.min[u]!, sv > 0 ? a.max[v]! : a.min[v]!];
        const stops = [a.min[along]!, a.max[along]!];
        for (const b of same) for (const s of [b.min[along]!, b.max[along]!]) if (s > a.min[along]! + NEAR && s < a.max[along]! - NEAR) stops.push(s);
        stops.sort((p, q) => p - q);
        let from: number | null = null;
        const end = (to: number) => {
          if (from === null) return;
          for (const t of [from, to]) {
            const p = [0, 0, 0];
            p[along] = t;
            p[u] = eu;
            p[v] = ev;
            out.push(p[0]!, p[1]!, p[2]!);
          }
          from = null;
        };
        for (let k = 0; k + 1 < stops.length; k++) {
          const [s0, s1] = [stops[k]!, stops[k + 1]!];
          if (s1 - s0 < 1e-6) continue;
          const at = (du: number, dv: number) => {
            const p = [0, 0, 0];
            p[along] = (s0 + s1) / 2;
            p[u] = eu + du * NEAR;
            p[v] = ev + dv * NEAR;
            return p;
          };
          if (inside(at(su, -sv)) || inside(at(-su, sv))) end(s0);
          else from ??= s0;
        }
        end(a.max[along]!);
      }
  }
  return out;
}
