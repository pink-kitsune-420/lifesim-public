// Being held, where you stand: which cell is yours, what there is within reach in it, and what shows that you are there.
import { courtNow, courtOf, heldAt, heldOf, jailOf, jailPlace, outOfCell, TO_LOOSEN, type Held } from '@lifesim/bundled';
import type { Game, Id } from '@lifesim/engine';
import { within, type Bench, type Cell } from './cells';
import type { OpenWorld } from './open-world';
import { box, cyl, type PropPart } from './prop-parts';
import type { ScenePlan } from './scene-plan';
import type { LooseThing } from './street-things';

interface Point {
  x: number;
  z: number;
}
/** The cells of a room of a building that stands in the streets, those that look towards you first. */
export function cellsOf(open: OpenWorld, place: Id, room?: string): (Cell & { floorY: number })[] {
  const inner = open.buildingOf(place)?.lod?.interiorBuilder?.();
  if (!inner) return [];
  return inner.cells
    .filter((c) => !room || c.roomId === room)
    .map((c) => ({ ...c, floorY: inner.rooms.find((r) => r.roomId === c.roomId)?.floorY ?? 0 }))
    .sort((a, b) => b.out.z - a.out.z || a.minX - b.minX);
}
/** Where people are heard there, if it is a building that stands in the streets. */
export function benchOf(open: OpenWorld, place: Id, room?: string): (Bench & { floorY: number; stands?: true }) | null {
  const inner = open.buildingOf(place)?.lod?.interiorBuilder?.();
  const at = inner?.benches.find((b) => !room || b.roomId === room);
  if (at) return { ...at, floorY: inner!.rooms.find((r) => r.roomId === at.roomId)?.floorY ?? 0 };
  // Nobody sits higher than anybody else there: two people, face to face where there is room for them.
  const hall = room && inner?.rooms.find((r) => r.roomId === room);
  if (!hall) return null;
  const [cx, cz] = [(hall.minX + hall.maxX) / 2, (hall.minZ + hall.maxZ) / 2];
  const free = (x: number, z: number) => x > hall.minX + 0.5 && x < hall.maxX - 0.5 && z > hall.minZ + 0.5 && z < hall.maxZ - 0.5 && !open.blocked(x, z, 0.32, hall.floorY); // prettier-ignore
  let best: (Bench & { off: number }) | null = null;
  for (let x = hall.minX + 0.6; x < hall.maxX - 0.6; x += 0.3)
    for (let z = hall.minZ + 0.6; z < hall.maxZ - 0.6; z += 0.3) {
      const off = Math.hypot(x - cx, z - cz);
      if ((best && off >= best.off) || !free(x - 0.8, z) || !free(x + 0.8, z) || !free(x, z)) continue;
      best = { seat: { x: x + 0.8, z }, dock: { x: x - 0.8, z }, off };
    }
  return best && { seat: best.seat, dock: best.dock, floorY: hall.floorY, stands: true };
}
export interface Table {
  mine: Point & { y: number };
  theirs: Point & { y: number };
}
/** The table where somebody sits across from whoever comes to see them: the one nearest to the cells. */
export function tableOf(open: OpenWorld, place: Id, room?: string): Table | null {
  const inner = open.buildingOf(place)?.lod?.interiorBuilder?.();
  const y = inner?.rooms.find((r) => r.roomId === room)?.floorY;
  if (!inner || y === undefined) return null;
  const at = (id: string) => {
    const b = inner.visiting.find((q) => q.roomId === room && q.id === id);
    return b && { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2, y };
  };
  const all = ['', '-2', '-3'].flatMap((n) => {
    const [mine, theirs] = [at(`visiting-chair-w${n}`), at(`visiting-chair-e${n}`)];
    return mine && theirs ? [{ mine, theirs }] : [];
  });
  return all.sort((a, b) => b.mine.z - a.mine.z)[0] ?? null;
}
/** The same in a room of its own: the best seat at the back of it, or the middle of the back wall. */
export function benchIn(plan: ScenePlan): Bench {
  const seats = plan.props.filter((p) => p.kind === 'high-seat' || p.kind === 'armchair').sort((a, b) => a.z - b.z);
  const back = Math.min(0, ...plan.props.map((p) => p.z - p.d / 2));
  const seat = seats[0] ? { x: seats[0].x, z: seats[0].z } : { x: 0, z: back + 0.7 };
  return { seat, dock: { x: seat.x - 1.05, z: seat.z + 2.3 } };
}
/** Everybody gets one of their own, as long as there are any. */
function pick<T>(game: Game, h: Held, who: Id, cells: readonly T[]): T | undefined {
  // Those from before cells had numbers are counted.
  const inIt = () => heldAt(game.world, h.place).filter((id) => heldOf(game.world, id)?.room === h.room);
  return cells[(h.nr ?? Math.max(0, inIt().sort().indexOf(who))) % Math.max(1, cells.length)];
}
/** Which of the cells of their room is theirs. */
export function inCellOf<T>(game: Game, who: Id, cells: readonly T[]): T | null {
  const h = heldOf(game.world, who);
  return (h?.as === 'cell' && !outOfCell(h) && pick(game, h, who, cells)) || null;
}
export function cellFor(game: Game, who: Id, open: OpenWorld, plan: ScenePlan | null, outside: boolean): (Cell & { floorY?: number }) | null {
  const h = heldOf(game.world, who);
  if (h?.as !== 'cell' || outOfCell(h)) return null;
  return inCellOf<Cell & { floorY?: number }>(game, who, outside ? cellsOf(open, h.place, h.room) : (plan?.cells ?? []));
}
/** Out of a cell somebody was put in by chance. */
export const besideCells = (cells: readonly Cell[], p: Point): Point => cells.find((c) => within(c, p))?.before ?? p;

// ---- the stocks

const WOOD = '#6e4c33';
/** A plank bench, and a board with holes for the ankles in front of it. Whoever is in it looks towards +z. */
function stocksParts(): PropPart[] {
  const board = 0.52;
  return [
    ...[-0.75, 0.75].map((x) => box(x, 0, -0.42, 0.1, 0.44, 0.3, '#4f3625')),
    box(0, 0.44, -0.42, 1.75, 0.07, 0.36, WOOD),
    ...[-0.86, 0.86].map((x) => box(x, 0, board - 0.42, 0.14, 0.86, 0.16, '#4f3625')),
    box(0, 0.1, board - 0.42, 1.6, 0.21, 0.09, WOOD),
    box(0, 0.325, board - 0.42, 1.6, 0.23, 0.09, '#7c573b'),
    ...[-0.52, -0.2, 0.2, 0.52].map((x): PropPart => ({ ...box(x, 0.25, board - 0.37, 0.13, 0.14, 0.012, '#2b1f17') })),
    ...[-0.7, 0.7].map((x) => box(x, 0.28, board - 0.365, 0.1, 0.07, 0.03, '#3d4046')),
    cyl(0.86, 0.3, board - 0.31, 0.11, 0.13, '#8a7a4d'),
  ];
}
const kept = new WeakMap<OpenWorld, { key: string; at: Point | null }>();
/** Beside the door of the place that has them, where everybody goes by. */
export function stocksSpot(game: Game, open: OpenWorld): Point | null {
  if (jailOf(game).small?.as !== 'stocks') return null;
  const place = jailPlace(game)?.id;
  const door = place ? open.doorOf(place) : null;
  if (!door) return null;
  const key = `${place}|${open.version}`;
  let known = kept.get(open);
  if (known?.key !== key) {
    const own = open.buildingOf(place!);
    const out = own && door.z < own.z ? -1 : 1;
    const clear = (x: number, z: number) => [-0.8, 0, 0.8].every((o) => !open.blocked(x + o, z, 0.4)) && !open.houseAt(x, z, open.groundAt(x, z));
    const at = [3.2, -3.2, 4.4, -4.4, 6, -6]
      .flatMap((x) => [2.2, 3.4, 5].map((z) => ({ x: door.x + x, z: door.z + z * out })))
      .find((p) => clear(p.x, p.z));
    kept.set(open, (known = { key, at: at ?? null }));
  }
  return known.at;
}

// ---- what shows

/** Scratches in fives, on the wall at the back. */
function tally(n: number): PropPart[] {
  return Array.from({ length: n }, (_, i): PropPart => {
    const group = Math.floor(i / 5);
    const [col, row] = [group % 6, Math.floor(group / 6)];
    const [x, y] = [(col - 2.5) * 0.34, 1.5 - row * 0.28];
    if (i % 5 < 4) return box(x + ((i % 5) - 1.5) * 0.055, y + ((i * 7) % 3) * 0.01, 0, 0.018, 0.2, 0.01, '#4a4540');
    // The fifth goes across the other four.
    return box(x, y + 0.09, 0.004, 0.26, 0.02, 0.01, '#4a4540');
  });
}
const plate = (): PropPart[] => [
  box(0, 0, 0, 0.4, 0.02, 0.28, '#8b98a8'),
  cyl(-0.05, 0.02, 0, 0.22, 0.02, '#f1ede4'),
  cyl(-0.05, 0.04, 0, 0.15, 0.03, '#c98f4e', 0.8),
  cyl(0.13, 0.02, 0.02, 0.07, 0.09, '#dfe6ec'),
];
/** Grit under the door, more of it every night. */
const grit = (n: number): PropPart[] => [
  cyl(0, 0, 0, 0.12 + n * 0.035, 0.012 + n * 0.006, '#a59c8c', 0.3),
  ...Array.from({ length: n * 2 }, (_, i): PropPart =>
    box(((i * 37) % 11) * 0.035 - 0.18, 0, ((i * 23) % 7) * 0.03 - 0.09, 0.025, 0.018, 0.02, '#8d8577'),
  ),
];
export const heldLook = (game: Game): string => {
  const h = heldOf(game.world, game.player.id);
  return h ? `${h.nr ?? 0}${h.yard === undefined ? '' : 'y'}|${h.as}|${h.since}|${h.marks}|${h.plate ? 1 : 0}|${h.loose ?? 0}` : '';
};
/** Your scratches and your plate, and the stocks, which always stand there. */
export function heldThings(game: Game, open: OpenWorld, plan: ScenePlan | null, outside: boolean, me: Point): LooseThing[] {
  const out: LooseThing[] = [];
  const put = (id: string, label: string, at: Point & { y: number }, parts: PropPart[], size: [number, number, number], yawRad = 0) =>
    out.push({ key: `${id}:${parts.length}:${at.x.toFixed(2)}:${at.z.toFixed(2)}`, kind: 'fixture', id, label, ...at, yawRad, w: size[0], d: size[1], h: size[2], parts }); // prettier-ignore
  const stocks = outside ? stocksSpot(game, open) : null;
  if (stocks && Math.hypot(stocks.x - me.x, stocks.z - me.z) < 70)
    put('stocks', 'The stocks', { ...stocks, y: open.groundAt(stocks.x, stocks.z) }, stocksParts(), [1.9, 0.9, 0.9]);
  const h = heldOf(game.world, game.player.id);
  const cell = h && cellFor(game, game.player.id, open, plan, outside);
  if (!h || !cell) return out;
  const y = cell.floorY ?? 0;
  const way = cell.out;
  const yaw = Math.atan2(way.x, way.z);
  if (h.marks) {
    const back = { x: way.x ? (way.x > 0 ? cell.minX : cell.maxX) : cell.wall.x, z: way.z ? (way.z > 0 ? cell.minZ : cell.maxZ) : cell.wall.z };
    // Bare wall, just clear of it: its own, or that of the room.
    const off = cell.floorY === undefined ? -0.03 : 0.08;
    put('marks', `${h.marks} scratches`, { x: back.x + way.x * off, z: back.z + way.z * off, y }, tally(h.marks), [1.5, 0.05, 1.8], yaw);
  }
  if (h.loose) put('grit', 'Grit on the floor', { x: cell.gate.x - way.x * 0.2 + way.z * 0.34, z: cell.gate.z - way.z * 0.2 - way.x * 0.34, y }, grit(h.loose), [0.4, 0.3, 0.05], yaw); // prettier-ignore
  if (h.plate) put('plate', h.plate, { x: cell.gate.x - way.x * 0.36, z: cell.gate.z - way.z * 0.36, y }, plate(), [0.4, 0.28, 0.12], yaw);
  return out;
}

// ---- what is within reach

export interface HeldThing extends Point {
  id: string;
  label: string;
  verb: string;
  detail?: string;
  blocked: string | null;
  target: string;
}
export function heldReach(game: Game, cell: Cell | null, me: Point, reach: number): HeldThing[] {
  const h = heldOf(game.world, game.player.id);
  if (!h || h.as === 'stay' || h.court || h.table !== undefined) return [];
  const air = h.yard !== undefined;
  const can = game.options(game.player.id).filter((o) => o.actionId.startsWith('jail.'));
  const at = cell ?? { gate: me, bunk: me, basin: me, wall: me };
  const spots: [string, string, string, Point, string?][] =
    h.as === 'stocks'
      ? [
          ['jail.eat', h.plate ?? '', 'Eat', me],
          ['jail.crowd', 'People going by', 'Say something', me],
          ['jail.window', 'What there is to see', 'Look about', me],
        ]
      : air
        ? [
            ['jail.yard.walk', 'The yard', 'Walk round and round', me],
            ['jail.window', 'What there is to see', 'Look about', me],
          ]
        : [
            ['jail.eat', h.plate ?? '', 'Eat', at.gate],
            ['jail.sleep', cell ? 'The bunk' : 'The bed', 'Sleep', at.bunk, 'full'],
            ['jail.mark', 'The wall', 'Scratch a line', at.wall],
            ['jail.window', 'The window', 'Look out', at.wall],
            ['jail.wash', 'Water', 'Wash', at.basin ?? at.wall],
            ['jail.train', 'Three steps each way', 'Keep moving', cell?.stand ?? me],
            ['jail.keeper', 'The bars', 'Call over', at.gate],
            [
              (h.loose ?? 0) >= TO_LOOSEN ? 'jail.escape' : 'jail.loosen',
              cap(courtOf(game).weak),
              (h.loose ?? 0) >= TO_LOOSEN ? 'Get out' : 'Work at it',
              at.gate,
            ],
          ];
  return spots.flatMap(([action, label, verb, p, variant], i) => {
    const o = can.find((q) => q.actionId === action && (!variant || q.key.includes(`|${variant}|`))) ?? can.find((q) => q.actionId === action);
    if (!o || Math.hypot(p.x - me.x, p.z - me.z) > reach) return [];
    const detail =
      action === 'jail.mark' && h.marks ? `${h.marks} ${h.marks === 1 ? 'line' : 'lines'} so far` : action === 'jail.keeper' ? o.label : undefined;
    return [{ id: `held:${action}`, label, verb, x: p.x + i * 0.001, z: p.z, blocked: o.enabled ? null : (o.reason ?? 'Not now.'), target: o.key, ...(detail ? { detail } : {}) }]; // prettier-ignore
  });
}

/** What the strip along the bottom says, and the ways to let the time pass. */
export interface HeldNow {
  title: string;
  left: string;
  waits: { key: string; label: string }[];
  /** Behind bars or in the stocks, rather than kept at home. */
  shut: boolean;
  /** What might get you out sooner. */
  ways: { key: string; label: string; reason: string | null }[];
  /** While you are being heard: what you can say. */
  says: { key: string; label: string }[];
}
const MANY = /^the (circle|conclave|tribunal|row)$/i;
const WAYS = [
  'jail.yard.in',
  'jail.visitor',
  'jail.neighbour',
  'jail.yard',
  'jail.share',
  'jail.favour',
  'jail.bail',
  'jail.hearing',
  'jail.send',
  'jail.chore',
  'jail.loosen',
  'jail.escape',
];
const after = (label: string) => label.replace(/^[^:]*: /, '');
/** `near`: whether you stand before whoever decides. Only matters to those who came by themselves. */
export function heldNow(game: Game, near = true): HeldNow | null {
  const h = heldOf(game.world, game.player.id);
  const all = () => game.options(game.player.id).filter((o) => o.category === 'Jail');
  const court = courtNow(game, game.player.id);
  if (court) {
    const { who } = courtOf(game);
    if (court === 'bailed' && !near)
      return { title: `Your hearing is now. ${cap(who)} ${MANY.test(who) ? 'are' : 'is'} waiting inside for you to step up`, left: '', waits: [], ways: [], shut: false, says: [] }; // prettier-ignore
    const says = all().filter((o) => o.actionId === 'jail.plead' && o.enabled);
    return { title: `${cap(who)} ${MANY.test(who) ? 'want' : 'wants'} to hear it from you`, left: '', waits: [], ways: [], shut: true, says: says.map((o) => ({ key: o.key, label: after(o.label) })) }; // prettier-ignore
  }
  if (!h) return null;
  const min = Math.max(0, h.until - game.world.time);
  const [days, hours] = [Math.floor(min / 1440), Math.floor((min % 1440) / 60)];
  const n = (x: number, word: string) => `${x} ${word}${x === 1 ? '' : 's'}`;
  const left = days
    ? `${n(days, 'day')}${hours ? ` ${n(hours, 'hour')}` : ''}`
    : hours
      ? n(hours, 'hour')
      : n(Math.max(1, Math.round(min)), 'minute');
  const by = [jailOf(game).long, jailOf(game).small].find((s) => s?.as === h.as && (!h.room || s.room === h.room));
  const title =
    h.as === 'stay'
      ? 'You have to stay in'
      : h.yard !== undefined
        ? 'You are out in the yard'
        : h.table !== undefined
          ? 'Somebody has come to see you'
          : `You are in ${by?.holds ?? 'a cell'}`;
  const can = all();
  const waits = can
    .filter((o) => o.actionId === 'jail.wait' && o.enabled)
    .map((o) => ({ key: o.key, label: o.label.replace(/^Let the time pass:? ?/, '') || o.label }));
  const ways = WAYS.flatMap((id) => can.filter((o) => o.actionId === id)).map((o) => ({
    key: o.key,
    label: after(o.label),
    reason: o.enabled ? null : (o.reason ?? 'Not now.'),
  }));
  return { title, left: `${left} to go`, waits, shut: h.as !== 'stay', ways, says: [] };
}
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
