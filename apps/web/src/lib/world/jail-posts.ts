// Who is where in a place with cells: those who are locked up, whoever comes to see them, whoever has the keys, whoever
// decides, and those who look on. The same in a building that stands in the streets and in a room of its own.
import { bailOf, courtNow, courtOf, courtPlace, heldAt, heldOf, jailer, judge, offDuty, stayingPut, visitorOf, isKeeper } from '@lifesim/bundled';
import { minuteOfDay, type Game, type Id } from '@lifesim/engine';
import type { Bench, Cell } from './cells';
import { benchIn, benchOf, cellsOf, inCellOf, tableOf, type Table } from './held-here';
import { JUDGE_STEP } from './modular-building';
import type { OpenWorld } from './open-world';
import type { ScenePlan } from './scene-plan';

interface Point {
  x: number;
  z: number;
}
interface Box {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}
export interface JailSpace {
  cells(room: string | undefined): readonly (Cell & { floorY?: number })[];
  bench(room: string): (Bench & { floorY?: number; stands?: true }) | null;
  /** What those who look on sit on. */
  pews(room: string): readonly (Box & { floorY?: number })[];
  yard: (Box & { floorY: number }) | null;
  /** The table where visitors sit, and the two chairs at it. */
  table(room: string | undefined): Table | null;
  free(x: number, z: number, floorY: number): boolean;
}
export interface Post {
  at: Point & { y: number; yaw: number };
  posture: 'stand' | 'sit';
  key: string;
  motion: string;
  doing: string;
}
/** Somebody who belongs in there and isn't anywhere that can be seen from here. */
export const NOWHERE = 'nowhere';

const SEAT_W = 0.66;

/** The jail as it stands in the streets, or nothing where it is only rooms. */
export function jailOutdoors(open: OpenWorld, place: Id): JailSpace | null {
  const inner = open.buildingOf(place)?.lod?.interiorBuilder?.();
  if (!inner) return null;
  const floorOf = (room: string) => inner.rooms.find((r) => r.roomId === room)?.floorY ?? 0;
  return {
    cells: (room) => cellsOf(open, place, room),
    bench: (room) => benchOf(open, place, room),
    pews: (room) => inner.pews.filter((p) => p.roomId === room).map((p) => ({ ...p, floorY: floorOf(room) })),
    yard: inner.yard,
    table: (room) => tableOf(open, place, room),
    free: (x, z, floorY) => !open.blocked(x, z, 0.3, floorY),
  };
}
export function jailIndoors(plan: ScenePlan, roomId: string, floor: Box): JailSpace {
  return {
    cells: (room) => (room === roomId ? (plan.cells ?? []) : []),
    bench: (room) => (room === roomId ? benchIn(plan) : null),
    pews: (room) =>
      room !== roomId
        ? []
        : plan.props
            .filter((p) => p.kind === 'bench')
            .map((p) => ({ minX: p.x - p.w / 2, maxX: p.x + p.w / 2, minZ: p.z - p.d / 2, maxZ: p.z + p.d / 2 })),
    yard: null,
    table: () => null,
    free: (x, z) =>
      x > floor.minX + 0.35 &&
      x < floor.maxX - 0.35 &&
      z > floor.minZ + 0.35 &&
      z < floor.maxZ - 0.25 &&
      !plan.colliders.some((c) => x > c.minX - 0.3 && x < c.maxX + 0.3 && z > c.minZ - 0.3 && z < c.maxZ + 0.3),
  };
}

/** Places to sit on the benches, those nearest to what happens first, and never two people shoulder to shoulder at once. */
function seatsOn(pews: readonly (Box & { floorY?: number })[], to: Bench): (Point & { yaw: number; y: number })[] {
  // Behind whoever is being heard, not up at the front.
  const [bx, bz] = [to.dock.x - to.seat.x, to.dock.z - to.seat.z];
  const behind = pews.filter((p) => ((p.minX + p.maxX) / 2 - to.dock.x) * bx + ((p.minZ + p.maxZ) / 2 - to.dock.z) * bz > 0.5);
  const seats = behind.flatMap((p, k) => {
    const [w, d] = [p.maxX - p.minX, p.maxZ - p.minZ];
    const along = w >= d;
    const long = Math.max(w, d);
    const n = Math.max(1, Math.floor((long - 0.2) / SEAT_W));
    const [cx, cz] = [(p.minX + p.maxX) / 2, (p.minZ + p.maxZ) / 2];
    const yaw = along ? (to.seat.z > cz ? 0 : Math.PI) : Math.sign(to.seat.x - cx) * (Math.PI / 2);
    return Array.from({ length: n }, (_, i) => {
      const o = ((i + 0.5) / n - 0.5) * (long - 0.2);
      return { x: cx + (along ? o : 0), z: cz + (along ? 0 : o), yaw, y: p.floorY ?? 0, turn: (i + k) % 2 };
    });
  });
  const far = (s: Point) => Math.hypot(s.x - to.dock.x, s.z - to.dock.z);
  return seats.sort((a, b) => a.turn - b.turn || far(a) - far(b));
}
/** Without benches they stand, a little way behind whoever is being heard. */
function standsBehind(s: JailSpace, to: Bench & { floorY?: number }): (Point & { yaw: number; y: number })[] {
  const y = to.floorY ?? 0;
  const back = Math.atan2(to.dock.x - to.seat.x, to.dock.z - to.seat.z);
  // Never right behind them, where they would hide them.
  return [0.75, -0.75, 1.15, -1.15, 1.55, -1.55].flatMap((a) =>
    [1.5, 2.3].flatMap((r) => {
      const at = { x: to.dock.x + Math.sin(back + a) * r, z: to.dock.z + Math.cos(back + a) * r };
      return s.free(at.x, at.z, y) ? [{ ...at, y, yaw: Math.atan2(to.seat.x - at.x, to.seat.z - at.z) }] : [];
    }),
  );
}

const facing = (from: Point, to: Point) => Math.atan2(to.x - from.x, to.z - from.z);

/** Everybody who has a place of their own in there right now, and those who aren't to be seen. */
export function postsAt(game: Game, place: Id, s: JailSpace): Map<Id, Post | typeof NOWHERE> {
  const out = new Map<Id, Post | typeof NOWHERE>();
  const { world } = game;
  const me = game.player.id;
  const here = heldAt(world, place);
  const at = minuteOfDay(world.time);
  const late = at >= 22 * 60 || at < 7 * 60;
  const cellOf = (id: Id) => inCellOf(game, id, s.cells(heldOf(world, id)?.room));

  // Those who are locked up.
  let n = 0;
  for (const id of here) {
    const h = heldOf(world, id)!;
    if (world.characters[id]!.isPlayer || world.characters[id]!.location !== place) continue;
    if (h.yard !== undefined && s.yard) {
      const { minX, maxX, minZ, maxZ, floorY } = s.yard;
      const k = n++;
      const p = { x: minX + (maxX - minX) * (0.3 + 0.38 * (k % 2)), z: minZ + (maxZ - minZ) * (0.62 - 0.2 * (k % 2)) };
      out.set(id, {
        at: { ...p, y: floorY, yaw: k % 2 ? -0.6 : 0.5 },
        posture: 'stand',
        key: `yard${k}`,
        motion: k % 2 ? 'idle' : 'stretching',
        doing: 'getting some air',
      });
      continue;
    }
    const cell = h.as === 'cell' && !h.court ? cellOf(id) : null;
    if (!cell) {
      out.set(id, NOWHERE);
      continue;
    }
    const y = cell.floorY ?? 0;
    const inward = Math.sign(cell.stand.x - cell.bunk.x) || 1;
    out.set(id, {
      // On the edge of the bunk, turned to whoever comes by.
      at: {
        x: cell.bunk.x + (cell.out.x ? 0 : inward * 0.16),
        z: cell.bunk.z + (cell.out.x ? 0.16 : 0),
        y,
        yaw: facing(cell.bunk, { x: cell.gate.x + cell.out.x, z: cell.gate.z + cell.out.z }),
      },
      posture: 'sit',
      key: 'cell',
      motion: 'idle',
      doing: late ? 'dozing on the bunk' : 'waiting to be let out',
    });
  }

  // Whoever has come to see you, and whoever has the keys.
  const mine = here.includes(me) ? cellOf(me) : null;
  const own = here.includes(me) ? heldOf(world, me)! : null;
  const table = own?.table === undefined ? null : s.table(own.room);
  const guest = mine || table ? visitorOf(game, me) : undefined;
  if (guest?.location === place)
    out.set(guest.id, {
      at: table
        ? { ...table.theirs, yaw: facing(table.theirs, table.mine) }
        : { ...mine!.before, y: mine!.floorY ?? 0, yaw: facing(mine!.before, mine!.stand) },
      posture: table ? 'sit' : 'stand',
      key: 'visit',
      motion: 'talking',
      doing: 'here to see you',
    });
  const keys = jailer(game);
  if (keys?.location === place) {
    const air = here.some((id) => heldOf(world, id)?.yard !== undefined) ? s.yard : null;
    const cell = mine ?? here.map((id) => (heldOf(world, id)!.court ? null : cellOf(id))).find((c) => c);
    if (table) {
      // A few steps off, where they can see both of them.
      const [cx, cz] = [(table.mine.x + table.theirs.x) / 2, (table.mine.z + table.theirs.z) / 2];
      const [dx, dz] = [Math.sign(table.theirs.x - table.mine.x), Math.sign(table.theirs.z - table.mine.z)];
      const p = [2.1, 1.7, -2.1, 2.6, -2.6]
        .map((k) => ({ x: cx + dx * k + dz * 0.4, z: cz + dz * k - Math.abs(dx) * 0.7 }))
        .find((q) => s.free(q.x, q.z, table.mine.y));
      out.set(
        keys.id,
        p
          ? {
              at: { ...p, y: table.mine.y, yaw: facing(p, { x: cx, z: cz }) },
              posture: 'stand',
              key: 'table',
              motion: 'idle',
              doing: 'minding the visits',
            }
          : NOWHERE,
      );
    } else if (air) {
      const p = { x: air.maxX - 0.75, z: (air.minZ + air.maxZ) / 2 };
      out.set(keys.id, { at: { ...p, y: air.floorY, yaw: -Math.PI / 2 }, posture: 'stand', key: 'keys', motion: 'idle', doing: 'minding the yard' });
    } else if (cell) {
      // Out of the way of whoever is there to talk.
      const [sx, sz] = [cell.before.x - cell.gate.x - cell.out.x * 0.8, cell.before.z - cell.gate.z - cell.out.z * 0.8];
      const aside = (k: number) => ({ x: cell.before.x + sx * k + cell.out.x * 0.35, z: cell.before.z + sz * k + cell.out.z * 0.35 });
      const p = !guest ? cell.before : ([1.45, -2.6, 1.1].map(aside).find((q) => s.free(q.x, q.z, cell.floorY ?? 0)) ?? aside(1.1));
      out.set(keys.id, {
        at: { ...p, y: cell.floorY ?? 0, yaw: facing(p, cell.stand) },
        posture: 'stand',
        key: guest ? 'keys-back' : 'keys',
        motion: 'idle',
        doing: 'minding the cells',
      });
    }
  }
  for (const c of Object.values(world.characters)) if (isKeeper(c.id) && c.location === place && offDuty(game, c.id)) out.set(c.id, NOWHERE);

  // Whoever decides, and those who look on.
  const { room } = courtOf(game);
  const up = here.map((id) => heldOf(world, id)!).find((h) => h.court);
  const came = courtNow(game, me) === 'bailed';
  const bench = place === courtPlace(game)?.id || up ? s.bench(up?.room ?? room) : null;
  const decides = judge(game);
  if (bench) {
    const y = bench.floorY ?? 0;
    if (keys && up && keys.location === place) {
      // Beside whoever they brought up, on the far side of the bench.
      const side = Math.sign(bench.dock.x - bench.seat.x) || -1;
      const p = { x: bench.dock.x + side * 0.95, z: bench.dock.z + 0.1 };
      out.set(
        keys.id,
        s.free(p.x, p.z, y)
          ? { at: { ...p, y, yaw: facing(p, bench.seat) }, posture: 'stand', key: 'up', motion: 'idle', doing: 'waiting to take you back down' }
          : NOWHERE,
      );
    }
    if (decides)
      out.set(decides.id, {
        at: { ...bench.seat, y: y + (bench.stands || bench.floorY === undefined ? 0 : JUDGE_STEP), yaw: facing(bench.seat, bench.dock) },
        posture: bench.stands ? 'stand' : 'sit',
        key: 'bench',
        motion: bench.stands ? 'idle' : 'reading',
        doing: up || came ? 'hearing a case' : 'reading through what comes next',
      });
    const crowd = (up?.benches ?? (came ? bailOf(game, me)?.benches : undefined) ?? []).filter((id) => {
      const c = world.characters[id];
      return c && c.location === place && stayingPut(c, world.time) === place && !out.has(id);
    });
    const pews = s.pews(up?.room ?? room);
    const sitting = seatsOn(pews, bench);
    const seats = [...sitting, ...standsBehind(s, bench)];
    crowd.forEach((id, i) => {
      const seat = seats[i];
      out.set(
        id,
        seat
          ? { at: seat, posture: i < sitting.length ? 'sit' : 'stand', key: `looks-on${i}`, motion: 'idle', doing: 'here for the hearing' }
          : NOWHERE,
      );
    });
  }
  return out;
}
