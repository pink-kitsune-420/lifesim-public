// A house as the pieces somebody put there, one by one. Nothing is drawn up beforehand: what holds a piece up, where the rooms
// are and whether it keeps the rain out all follow from what stands. A drawing is only a frame with pieces that aren't up yet.
import type { Id } from '@lifesim/engine';
import { CELL, sideLength, type HousePlan, type Opening, type RoomUse, type Side } from './plan';

/** Metres along one square of the grid: the width of a door with its frame, and as long as any piece is. */
export const UNIT = 1.5;
/** How many squares a flight of stairs is long. */
export const FLIGHT = 2;
/** The most squares a house can reach from the peg it was begun at, and the most storeys. */
export const REACH = 12;
export const STOREYS = 3;

/** Squares lie flat, edges stand between two corners, and posts stand on a corner. */
export type FrameKind = 'footing' | 'floor' | 'post' | 'wall' | 'low' | 'beam' | 'stairs' | 'ladder' | 'roof';
export type Axis = 'x' | 'z';

export interface Placed {
  kind: FrameKind;
  level: number;
  /** The square, or the corner that an edge starts from, counted from the peg: east and south. */
  x: number;
  z: number;
  /** Edges: which way it runs. */
  axis?: Axis;
  /** Which way stairs go up, or a roof rises. */
  to?: Side;
  /** A roof that lies flat has none; one that slopes, how many squares up from the eaves it is. */
  step?: number;
  opening?: Opening;
  /** What it is made of, and its own colour where somebody painted it. */
  part: Id;
  c?: string;
}
export type Frame = Readonly<Record<string, Placed>>;

export const SQUARES: ReadonlySet<FrameKind> = new Set(['footing', 'floor', 'roof', 'stairs']);
const EDGES: ReadonlySet<FrameKind> = new Set(['wall', 'low', 'beam', 'ladder']);
export const isEdge = (k: FrameKind): boolean => EDGES.has(k);

/** Where a piece is, which is also its name: two of a kind can't be in one place. A low wall takes the place of a whole one. */
export const frameId = (p: Pick<Placed, 'kind' | 'level' | 'x' | 'z' | 'axis'>): string =>
  [p.kind === 'low' ? 'wall' : p.kind, p.level, p.x, p.z, ...(isEdge(p.kind) ? [p.axis ?? 'x'] : [])].join(':');
const id = (kind: FrameKind, level: number, x: number, z: number, axis?: Axis) => frameId({ kind, level, x, z, axis });

export const WAY: Record<Side, readonly [number, number]> = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
/** The edge on one side of a square. */
export const edgeOf = (x: number, z: number, side: Side): { x: number; z: number; axis: Axis } =>
  side === 'n' ? { x, z, axis: 'x' } : side === 's' ? { x, z: z + 1, axis: 'x' } : side === 'w' ? { x, z, axis: 'z' } : { x: x + 1, z, axis: 'z' };
/** The two squares an edge runs between. */
export const besideEdge = (x: number, z: number, axis: Axis): [number, number][] => (axis === 'x' ? [[x, z - 1], [x, z]] : [[x - 1, z], [x, z]]); // prettier-ignore
export const endsOf = (x: number, z: number, axis: Axis): [number, number][] => (axis === 'x' ? [[x, z], [x + 1, z]] : [[x, z], [x, z + 1]]); // prettier-ignore
export const aroundCorner = (x: number, z: number): [number, number][] => [[x - 1, z - 1], [x, z - 1], [x - 1, z], [x, z]]; // prettier-ignore
/** The squares a flight of stairs lies over, foot first. */
export const underFlight = (p: Pick<Placed, 'x' | 'z' | 'to'>): [number, number][] =>
  Array.from({ length: FLIGHT }, (_, i) => [p.x + WAY[p.to ?? 'n'][0] * i, p.z + WAY[p.to ?? 'n'][1] * i]);

/** How far each thing reaches between two that hold it, in squares. */
export type ReachOf = (p: Placed) => number;

/**
 * What a piece could rest on where it is: it stands as long as everything in any one of these does. None at all means that nothing
 * there would hold it.
 */
export function holdsUp(f: Frame, p: Placed, reach: ReachOf): string[][] {
  const { level: l, x, z } = p;
  const there = (...k: Parameters<typeof id>) => (f[id(...k)] ? id(...k) : null);
  /** Something that carries what lies on the storey above it, along an edge. */
  const bearer = (level: number, ex: number, ez: number, axis: Axis): string | null => {
    const wall = there('wall', level, ex, ez, axis);
    return wall && f[wall]!.kind === 'wall' ? wall : there('beam', level, ex, ez, axis);
  };
  const one = (ids: (string | null)[]) => ids.flatMap((i) => (i ? [[i]] : []));
  switch (p.kind) {
    case 'footing':
      return [[]];
    case 'floor':
    case 'roof': {
      if (p.kind === 'floor' && l === 0) return one([there('footing', 0, x, z)]);
      const out: string[][] = [];
      const far = reach(p);
      if (far <= 0) return out;
      // Joists and rafters lie across from one side to the other.
      for (const [a, b] of [
        ['w', 'e'],
        ['n', 's'],
      ] as const) {
        const find = (side: Side) => {
          for (let k = 0; k < far; k++) {
            const e = edgeOf(x + WAY[side][0] * k, z + WAY[side][1] * k, side);
            const by = bearer(l - 1, e.x, e.z, e.axis);
            if (by) return { by, k };
          }
          return null;
        };
        const [one, two] = [find(a), find(b)];
        if (one && two && one.k + two.k + 1 <= far) out.push([one.by, two.by]);
        // Or they run on past the wall for one square, with the rest of the floor to hold them down: a balcony.
        for (const [near, back] of [
          [one, a],
          [two, b],
        ] as const) {
          const beyond = there(p.kind, l, x + WAY[back][0], z + WAY[back][1]);
          if (near?.k === 0 && beyond && !hangs(f, f[beyond]!, back)) out.push([near.by, beyond]);
        }
      }
      return out;
    }
    case 'wall':
    case 'low':
      return l === 0
        ? one(besideEdge(x, z, p.axis!).map(([a, b]) => there('footing', 0, a, b)))
        : one([bearer(l - 1, x, z, p.axis!), ...besideEdge(x, z, p.axis!).map(([a, b]) => there('floor', l, a, b))]);
    case 'post':
      return l === 0
        ? one(aroundCorner(x, z).map(([a, b]) => there('footing', 0, a, b)))
        : one([there('post', l - 1, x, z), ...edgesAt(x, z).map((e) => bearer(l - 1, e.x, e.z, e.axis)), ...aroundCorner(x, z).map(([a, b]) => there('floor', l, a, b))]); // prettier-ignore
    case 'beam': {
      // From post to post, or into the end of a wall.
      const far = reach(p);
      if (far <= 0) return [];
      const [dx, dz] = p.axis === 'x' ? [1, 0] : [0, 1];
      const held = (cx: number, cz: number) =>
        there('post', l, cx, cz) ?? edgesAt(cx, cz).map((e) => there('wall', l, e.x, e.z, e.axis)).find((w) => w && f[w]!.kind === 'wall') ?? null; // prettier-ignore
      const find = (from: [number, number], way: 1 | -1) => {
        for (let k = 0; k < far; k++) {
          const by = held(from[0] + dx * k * way, from[1] + dz * k * way);
          if (by) return { by, k };
        }
        return null;
      };
      const [start, end] = endsOf(x, z, p.axis!);
      const [a, b] = [find(start!, -1), find(end!, 1)];
      return a && b && a.k + b.k + 1 <= far ? [[...new Set([a.by, b.by])]] : [];
    }
    case 'stairs':
      return l === 0 ? one([there('footing', 0, x, z)]) : one([there('floor', l, x, z)]);
    case 'ladder':
      // It leans on whatever is there, and can stand in the grass.
      return l === 0 ? [[]] : one(besideEdge(x, z, p.axis!).map(([a, b]) => there('floor', l, a, b)));
  }
}
const edgesAt = (x: number, z: number): { x: number; z: number; axis: Axis }[] => [
  { x, z, axis: 'x' },
  { x: x - 1, z, axis: 'x' },
  { x, z, axis: 'z' },
  { x, z: z - 1, axis: 'z' },
];
/** Whether a square of floor has nothing on its far side either, so that it can't hold another down. */
function hangs(f: Frame, p: Placed, side: Side): boolean {
  const e = edgeOf(p.x, p.z, side);
  const further = f[id(p.kind, p.level, p.x + WAY[side][0], p.z + WAY[side][1])];
  return !further && !f[id('wall', p.level - 1, e.x, e.z, e.axis)] && !f[id('beam', p.level - 1, e.x, e.z, e.axis)];
}

export interface FrameLimits {
  reach?: number;
  storeys?: number;
}

/** Why a piece can't go there, in words, or null. */
export function cantPlace(f: Frame, p: Placed, reach: ReachOf, limits?: FrameLimits): string | null {
  const roof = p.kind === 'roof';
  const maxReach = limits?.reach ?? REACH;
  const maxStoreys = limits?.storeys ?? STOREYS;
  if (Math.max(Math.abs(p.x), Math.abs(p.z)) > maxReach || p.level < 0 || p.level >= maxStoreys + (roof ? 1 : 0)) return 'That is too far out.';
  if (p.kind === 'footing' && p.level) return 'A foundation goes in the ground.';
  if (roof && !p.level) return 'A roof needs something under it.';
  if (f[frameId(p)]) return 'There is something there already.';
  const at = (kind: FrameKind, level: number, x: number, z: number) => f[id(kind, level, x, z)];
  if (p.kind === 'floor' && p.level && Object.values(f).some((s) => s.kind === 'stairs' && s.level === p.level - 1 && underFlight(s).some(([x, z]) => x === p.x && z === p.z))) return 'The stairs come up there.'; // prettier-ignore
  if (p.kind === 'stairs') {
    if (underFlight(p).some(([x, z]) => at('floor', p.level + 1, x, z))) return 'You would hit your head: leave the floor above it open.';
    const [a, b] = underFlight(p) as [[number, number], [number, number]];
    const e = edgeOf(a[0], a[1], p.to ?? 'n');
    if (f[id('wall', p.level, e.x, e.z, e.axis)]) return 'There is a wall in the way.';
    if (at('stairs', p.level, b[0], b[1])) return 'There are stairs there already.';
  }
  if (p.kind === 'floor' && at('roof', p.level, p.x, p.z)) return 'There is a roof there.';
  if (roof && at('floor', p.level, p.x, p.z)) return 'There is a floor there. Put walls on it first, or take it out.';
  if (holdsUp(f, p, reach).length) return null;
  const why: Record<FrameKind, string> = {
    footing: '',
    floor: p.level ? 'Nothing would hold it. It needs a wall or a beam on two sides.' : 'It needs a foundation under it.',
    roof: 'Nothing would hold it. It needs a wall or a beam on two sides.',
    wall: p.level ? 'It needs a wall, a beam or a floor under it.' : 'It needs a foundation under it.',
    low: p.level ? 'It needs a wall, a beam or a floor under it.' : 'It needs a foundation under it.',
    post: 'It needs something solid under it.',
    beam: 'It needs a post or a wall at both ends.',
    stairs: 'They need a floor to start from.',
    ladder: 'It needs something to stand on.',
  };
  return why[p.kind];
}

/** Every piece in an order in which each one finds what it rests on already there. */
const ORDER: readonly FrameKind[] = ['footing', 'floor', 'post', 'wall', 'low', 'beam', 'stairs', 'ladder', 'roof'];
export function inOrder(f: Frame): [string, Placed][] {
  // A roof belongs with the storey under it: whatever is built above comes later.
  const rank = (p: Placed) => p.level * 10 + ORDER.indexOf(p.kind) - (p.kind === 'roof' ? 9.5 : 0);
  return Object.entries(f).sort(([a, p], [b, q]) => rank(p) - rank(q) || p.z - q.z || p.x - q.x || (a < b ? -1 : 1));
}

/** What still stands, once everything that has nothing left to rest on has come down. */
export function stillUp(f: Frame, reach: ReachOf): Set<string> {
  let now: Record<string, Placed> = { ...f };
  for (;;) {
    const loose = Object.entries(now).filter(([, p]) => !holdsUp(now, p, reach).length);
    if (!loose.length) return new Set(Object.keys(now));
    now = { ...now };
    for (const [k] of loose) delete now[k];
  }
}
/** What would come down along with a piece that is taken out. */
export const fallsWith = (f: Frame, gone: string, reach: ReachOf): string[] => {
  const { [gone]: _out, ...rest } = f;
  const up = stillUp(rest, reach);
  return Object.keys(rest).filter((k) => !up.has(k));
};

export interface FoundRoom {
  level: number;
  squares: [number, number][];
  /** Walls all the way round it. */
  closed: boolean;
  /** Something over every square of it. */
  covered: boolean;
  doors: number;
  windows: number;
}
/** The rooms there are: floor with walls round it. Where there is a gap in them, it is all one with what lies beyond. */
export function roomsIn(f: Frame): FoundRoom[] {
  const seen = new Set<string>();
  const out: FoundRoom[] = [];
  for (const [, start] of inOrder(f)) {
    if (start.kind !== 'floor' || seen.has(`${start.level}:${start.x}:${start.z}`)) continue;
    const { level } = start;
    const room: FoundRoom = { level, squares: [], closed: true, covered: true, doors: 0, windows: 0 };
    const todo: [number, number][] = [[start.x, start.z]];
    seen.add(`${level}:${start.x}:${start.z}`);
    while (todo.length) {
      const [x, z] = todo.pop()!;
      room.squares.push([x, z]);
      const over = f[id('floor', level + 1, x, z)] ?? f[id('roof', level + 1, x, z)];
      // Stairs leave the floor above them open, and the storey they lead to covers them.
      const flight = Object.values(f).some((s) => s.kind === 'stairs' && s.level === level && underFlight(s).some(([a, b]) => a === x && b === z));
      if (!over && !(flight && (f[id('floor', level + 2, x, z)] ?? f[id('roof', level + 2, x, z)]))) room.covered = false;
      for (const side of ['n', 'e', 's', 'w'] as const) {
        const e = edgeOf(x, z, side);
        const wall = f[id('wall', level, e.x, e.z, e.axis)];
        if (wall?.kind === 'wall') {
          if (wall.opening === 'door') room.doors++;
          else if (wall.opening) room.windows++;
          continue;
        }
        const [nx, nz] = [x + WAY[side][0], z + WAY[side][1]];
        const key = `${level}:${nx}:${nz}`;
        // Over open stairs there is no floor, and that is no hole in the wall.
        const well = Object.values(f).some(
          (s) => s.kind === 'stairs' && s.level === level - 1 && underFlight(s).some(([a, b]) => a === nx && b === nz),
        );
        if (!f[id('floor', level, nx, nz)]) {
          if (!well) room.closed = false;
        } else if (!seen.has(key)) {
          seen.add(key);
          todo.push([nx, nz]);
        }
      }
    }
    out.push(room);
  }
  return out;
}
/** Somewhere to live: a room that is shut, dry and can be got into. */
export const homely = (f: Frame): boolean => roomsIn(f).some((r) => r.closed && r.covered && r.doors > 0);

/** A roof with two slopes over a block of squares, its ridge along the longer side. */
export function gableOver(x: number, z: number, w: number, d: number, level: number, part: Id): Placed[] {
  const out: Placed[] = [];
  const along: Axis = w >= d ? 'x' : 'z';
  const deep = along === 'x' ? d : w;
  for (let i = 0; i < w; i++)
    for (let j = 0; j < d; j++) {
      const k = along === 'x' ? j : i;
      const first = k < deep / 2;
      const to: Side = along === 'x' ? (first ? 's' : 'n') : first ? 'e' : 'w';
      out.push({ kind: 'roof', level, x: x + i, z: z + j, to, step: Math.min(k, deep - 1 - k), part });
    }
  return out;
}

/** Where stairs fit in a drawing: in one room below and one above, with a square free before the first step and after the last. */
function flightIn(p: HousePlan, level: number): { x: number; z: number; to: Side } | null {
  const per = CELL / UNIT;
  const [W, D] = [p.w * per, p.d * per];
  const room = (l: number, x: number, z: number) => (x < 0 || z < 0 ? undefined : p.floors[l]?.[Math.floor(z / per)]?.[Math.floor(x / per)]);
  const door = (x: number, z: number) =>
    (['n', 'e', 's', 'w'] as const).some((side) => {
      const out = side === 'n' ? z === 0 : side === 's' ? z === D - 1 : side === 'w' ? x === 0 : x === W - 1;
      const i = side === 'n' || side === 's' ? x : z;
      return out && i % per === 0 && p.open[`${level}:${side}:${i / per}`] === 'door';
    });
  let best: { x: number; z: number; to: Side; good: number } | null = null;
  for (let z = 0; z < D; z++)
    for (let x = 0; x < W; x++)
      for (const to of ['n', 'e', 's', 'w'] as const) {
        const [dx, dz] = WAY[to];
        const run = Array.from({ length: FLIGHT + 2 }, (_, i) => [x + dx * (i - 1), z + dz * (i - 1)] as const);
        const under = room(level, x, z);
        const over = room(level + 1, x, z);
        if (!under || !over || !run.slice(0, -1).every(([a, b]) => room(level, a, b) === under)) continue;
        if (!run.slice(1).every(([a, b]) => room(level + 1, a, b) === over) || run.slice(1, -1).some(([a, b]) => door(a, b))) continue;
        // Best along a wall, out of the way.
        const beside = (a: number, b: number) => [1, -1].some((s) => room(level, a + dz * s, b + dx * s) !== under);
        const good = run.slice(1, -1).filter(([a, b]) => beside(a, b)).length;
        if (!best || good > best.good) best = { x, z, to, good };
      }
  return best && { x: best.x, z: best.z, to: best.to };
}

/** Bounds of a frame in `UNIT` squares, or null when it is empty. */
export function frameBox(f: Frame): { x0: number; x1: number; z0: number; z1: number; storeys: number } | null {
  const pieces = Object.values(f);
  if (!pieces.length) return null;
  let [x0, x1, z0, z1, top] = [Infinity, -Infinity, Infinity, -Infinity, 0];
  const take = (ax: number, bx: number, az: number, bz: number) => {
    x0 = Math.min(x0, ax);
    x1 = Math.max(x1, bx);
    z0 = Math.min(z0, az);
    z1 = Math.max(z1, bz);
  };
  for (const p of pieces) {
    if (p.kind !== 'roof') top = Math.max(top, p.level);
    if (p.kind === 'stairs') for (const [sx, sz] of underFlight(p)) take(sx, sx + 1, sz, sz + 1);
    else if (SQUARES.has(p.kind)) take(p.x, p.x + 1, p.z, p.z + 1);
    else if (isEdge(p.kind)) take(p.x, p.x + (p.axis === 'x' ? 1 : 0), p.z, p.z + (p.axis === 'z' ? 1 : 0));
    else take(p.x, p.x, p.z, p.z);
  }
  return { x0, x1, z0, z1, storeys: Math.max(1, top + 1) };
}
export const frameBounds = (f: Frame): { x0: number; x1: number; z0: number; z1: number; storeys: number } =>
  frameBox(f) ?? { x0: 0, x1: 4, z0: 0, z1: 4, storeys: 1 };

/** The room use of every 1.5 m square in a legacy drawing, keyed `level:x:z`. */
export function planUses(p: HousePlan): Record<string, RoomUse> {
  const per = CELL / UNIT;
  const out: Record<string, RoomUse> = {};
  p.floors.forEach((rows, level) =>
    rows.forEach((row, rz) =>
      [...row].forEach((key, rx) => {
        const use = p.rooms[key];
        if (!use) return;
        for (let dz = 0; dz < per; dz++) for (let dx = 0; dx < per; dx++) out[`${level}:${rx * per + dx}:${rz * per + dz}`] = use;
      }),
    ),
  );
  return out;
}

/** A drawing on squares of three metres, as the pieces it takes. */
export function framed(p: HousePlan): Frame {
  const out: Record<string, Placed> = {};
  const add = (q: Placed) => void (out[frameId(q)] ??= q);
  const per = CELL / UNIT;
  const doors = new Set<string>();
  const [W, D] = [p.w * per, p.d * per];
  const part = (slot: keyof HousePlan['parts']) => p.parts[slot];
  const room = (level: number, x: number, z: number) => p.floors[level]?.[Math.floor(z / per)]?.[Math.floor(x / per)];
  const flights = p.floors.slice(1).map((_, level) => (part('stairs') ? flightIn(p, level) : null));
  p.floors.forEach((_, level) => {
    const flight = flights[level];
    const below = level ? flights[level - 1] : null;
    const well = below ? underFlight(below) : [];
    // Nobody wants to come through a door into the side of the stairs.
    const taken = [...(flight ? underFlight(flight) : []), ...well].map(String);
    for (let z = 0; z < D; z++)
      for (let x = 0; x < W; x++) {
        if (!level) add({ kind: 'footing', level, x, z, part: part('footing')! });
        if (!well.some(([a, b]) => a === x && b === z)) add({ kind: 'floor', level, x, z, part: part('floor')! });
        for (const side of ['e', 's'] as const) {
          const [nx, nz] = [x + WAY[side][0], z + WAY[side][1]];
          if (nx >= W || nz >= D || room(level, x, z) === room(level, nx, nz)) continue;
          // Every inner wall has a doorway where two rooms first meet.
          const met = [room(level, x, z), room(level, nx, nz)].sort().join();
          const free = !taken.includes(String([x, z])) && !taken.includes(String([nx, nz]));
          const doorway = free && !doors.has(`${level}${met}`) && !!doors.add(`${level}${met}`);
          add({ kind: 'wall', level, ...edgeOf(x, z, side), part: part('inner') ?? part('wall')!, ...(doorway ? { opening: 'door' as const } : {}) });
        }
      }
    for (const side of ['n', 'e', 's', 'w'] as const)
      for (let i = 0; i < sideLength(p, side) * per; i++) {
        const [x, z] = side === 'n' ? [i, 0] : side === 's' ? [i, D - 1] : side === 'w' ? [0, i] : [W - 1, i];
        const drawn = p.open[`${level}:${side}:${Math.floor(i / per)}`];
        // A wide window fills both halves, anything else the first.
        const opening = drawn === 'wide' ? 'wide' : i % per === 0 ? drawn : undefined;
        add({ kind: 'wall', level, ...edgeOf(x, z, side), part: part('wall')!, ...(opening ? { opening } : {}) });
      }
    if (flight) add({ kind: 'stairs', level, ...flight, part: part('stairs')! });
  });
  for (const r of gableOver(0, 0, W, D, p.floors.length, part('roof')!)) add(r);
  return out;
}
