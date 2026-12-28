import {
  civicStreetOf,
  cutIn,
  faultsOf,
  lampLit,
  lampsByHand,
  lightsWork,
  mainsOf,
  mastWorks,
  powerOf,
  spotId,
  type Fault,
  type PowerMap,
  type Pylon,
} from '@lifesim/bundled';
import type { World } from '@lifesim/engine';
import type { OutdoorChunk, OutdoorObject } from './open-world';
import {
  COMM_WIRES,
  fallenWire,
  PYLON_WIRES,
  POLE_WIRES,
  TELEGRAPH_WIRES,
  buildPowerProp,
  POWER_SIZES,
  wire,
  YARD_WIRES,
  type PowerKind,
  type WirePoint,
} from './power-props';
import { buildProp, DEFAULT_PROP_COLORS, turnParts, type PropPart } from './prop-parts';
import { tipped } from './tipping';

// The lines across a piece of land, and what the streets look like with and without electricity.

/** A stretch of wire: which line it is part of, and how far along that it goes. */
export interface Strung {
  line: string;
  from: number;
  to: number;
  a: { x: number; z: number; y: number; alongX: boolean; kind: Pylon['kind'] | 'pole' | 'telegraph' };
  b: { x: number; z: number; y: number; alongX: boolean; kind: Pylon['kind'] | 'pole' | 'telegraph' };
}

const fixings = (kind: Strung['a']['kind']) =>
  kind === 'pylon' ? PYLON_WIRES : kind === 'pole' ? POLE_WIRES : kind === 'telegraph' ? TELEGRAPH_WIRES : YARD_WIRES;
/** Where the wires are held at one end, in the world. */
function heldAt(p: Strung['a'], i: number, flip: boolean, list = fixings(p.kind)): WirePoint {
  const f = list[i]!;
  // Going round a corner they keep to the same side.
  const out = f.out * (flip ? -1 : 1);
  return p.alongX ? { x: p.x, y: p.y + f.y, z: p.z + out } : { x: p.x + out, y: p.y + f.y, z: p.z };
}
export function strungParts(s: Strung, down = false, seed = 0): PropPart[] {
  const isTele = s.a.kind === 'telegraph' || s.b.kind === 'telegraph';
  const isPole = s.a.kind === 'pole' && s.b.kind === 'pole';
  const n = Math.min(fixings(s.a.kind).length, fixings(s.b.kind).length);
  const high = !isTele && !isPole && n > POLE_WIRES.length;
  const [dx, dz] = [s.b.x - s.a.x, s.b.z - s.a.z];
  // At a turn, the outside wire stays the outside wire.
  const flip = s.a.alongX !== s.b.alongX && dx * dz < 0;
  const long = Math.hypot(dx, dz);
  const sag = high ? long * 0.045 : isTele ? long * 0.03 : long * 0.028;
  const color = isTele ? '#3b3f44' : undefined;
  const thick = high ? 0.06 : isTele ? 0.028 : 0.045;
  const main = Array.from({ length: n }, (_, i) => {
    const [a, b] = [heldAt(s.a, i, false), heldAt(s.b, i, flip)];
    return down ? fallenWire(a, b, Math.min(s.a.y, s.b.y), i * 1.3 + seed) : wire(a, b, sag, thick, high ? 6 : 4, color);
  }).flat();
  if (!isPole) return main;
  // Lower-rack insulated cable/fibre communications bundle on modern street poles.
  const comm = COMM_WIRES.flatMap((_, i) => {
    const [a, b] = [heldAt(s.a, i, false, COMM_WIRES), heldAt(s.b, i, flip, COMM_WIRES)];
    return down ? fallenWire(a, b, Math.min(s.a.y, s.b.y), 4 + i * 1.3 + seed) : wire(a, b, long * 0.034, 0.034, 4, '#1f242a');
  });
  return [...main, ...comm];
}

export function strungObject(id: string, s: Strung, down = false): OutdoorObject {
  const y = Math.min(s.a.y, s.b.y);
  const [x, z] = [(s.a.x + s.b.x) / 2, (s.a.z + s.b.z) / 2];
  const parts = strungParts(s, down).map((p) => ({ ...p, x: p.x - x, y: p.y - y, z: p.z - z }));
  return {
    id,
    kind: 'wire',
    x,
    y,
    z,
    w: Math.abs(s.b.x - s.a.x) + 0.4,
    d: Math.abs(s.b.z - s.a.z) + 0.4,
    h: parts.reduce((m, p) => Math.max(m, p.y + p.h), 0),
    parts,
    solid: false,
    afloat: true,
    strung: s,
  };
}
export function powerObject(id: string, kind: PowerKind, x: number, y: number, z: number, turns = 0): OutdoorObject {
  const [w, d] = POWER_SIZES[kind];
  const parts = turnParts(buildPowerProp(kind, w, d), turns);
  const swap = turns % 2 !== 0;
  return { id, kind, x, y, z, w: swap ? d : w, d: swap ? w : d, h: parts.reduce((m, p) => Math.max(m, p.y + p.h), 0), parts, solid: true };
}

/** Pylons, substations and the wires that start on one tile. */
export function highLines(key: string, map: PowerMap, box: { x0: number; z0: number; size: number }, height: (x: number, z: number) => number, masts = false): OutdoorObject[] {
  const here = (p: { x: number; z: number }) => p.x >= box.x0 && p.x < box.x0 + box.size && p.z >= box.z0 && p.z < box.z0 + box.size;
  const out: OutdoorObject[] = [];
  map.pylons.filter(here).forEach((p, i) => out.push(powerObject(`${key}:pylon:${i}`, p.kind === 'end' ? 'line-end' : 'pylon', p.x, height(p.x, p.z), p.z, p.alongX ? 0 : 1)));
  map.substations.filter(here).forEach((s) => out.push(powerObject(`${key}:substation:${s.district}`, 'switchyard', s.x, height(s.x, s.z), s.z)));
  // The telephone people put theirs next door: the power is already there.
  if (masts) map.substations.filter(here).forEach((s) => out.push(powerObject(`${key}:mast:${s.district}`, 'cell-mast', s.x + 12, height(s.x + 12, s.z + 2), s.z + 2)));
  map.spans.filter((s) => here(s.a)).forEach((s, i) => {
    const end = (p: Pylon) => ({ x: p.x, z: p.z, y: height(p.x, p.z), alongX: p.alongX, kind: p.kind });
    out.push(strungObject(`${key}:wire:${i}`, { line: s.line, from: s.from, to: s.to, a: end(s.a), b: end(s.b) }));
  });
  return out;
}; // prettier-ignore

/** Whether something growing at a point would reach the wires over it. */
export const underLine = (wires: readonly OutdoorObject[], x: number, z: number, by: number): boolean =>
  wires.some((o) => {
    const { a, b } = o.strung!;
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const long = dx * dx + dz * dz || 1;
    const k = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / long));
    return Math.hypot(x - a.x - dx * k, z - a.z - dz * k) < by;
  });

/** Which district a mast stands for. */
const mastOf = (o: OutdoorObject): string => o.id.split(':mast:')[1]!.split('!')[0]!;
/** What of the electricity a tile looks different for. Tiles only change when this does. */
export function powerLook(world: World, c: OutdoorChunk): string {
  const silent = c.objects.some((o) => o.kind === 'cell-mast' && !mastWorks(world, mastOf(o))) ? 'silent' : '';
  const allFaults = faultsOf(world);
  const faults = c.objects.some((o) => o.strung) ? allFaults.filter((f) => downHere(c, f)).map((f) => `${f.id}@${f.at}`) : [];
  if (!c.district) return [silent, ...faults].join('|');
  const commFaults = allFaults.filter((f) => f.id === `cable:${c.district}` || f.id === `telegraph:${c.district}`).map((f) => `${f.id}@${f.at}`);
  const cut = cutIn(world, c.district);
  const own = cut ? c.objects.filter((o) => o.placeId && lightsWork(world, o.placeId)).map((o) => o.placeId) : [];
  const hand = lampsByHand(world, c.district);
  const lit = hand ? (lampLit(world, c.district) ? 'all' : (mainsOf(world).lamps?.[c.district]?.some ?? []).join()) : '';
  const neglect = civicStreetOf(world, c.district)?.works === 'none' ? 'neglect' : '';
  return [cut ? (cut.gone ? 'gone' : 'cut') : '', own.join(), hand ? `hand${lit}` : '', silent, neglect, ...faults, ...commFaults].join('|');
}
/** Which stretch of wire is on the ground for a fault: where it happened, or as far along as nobody saw. */
function downHere(c: OutdoorChunk, f: Fault): OutdoorObject | undefined {
  if (f.cause === 'trip') return undefined;
  const mine = c.objects.filter((o) => o.strung?.line === f.id);
  if (!mine.length) return undefined;
  if (f.x !== undefined && f.z !== undefined) {
    const near = (o: OutdoorObject) => Math.hypot(o.x - f.x!, o.z - f.z!);
    const best = mine.reduce((a, b) => (near(b) < near(a) ? b : a));
    return near(best) < 30 ? best : undefined;
  }
  // The street lines of a district are all on its own tile; a high line runs over many.
  if (f.id.startsWith('mains:')) return mine[Math.min(mine.length - 1, Math.floor(f.along * mine.length))];
  return mine.find((o) => f.along >= o.strung!.from && f.along < o.strung!.to);
}

const UNLIT = '#6f6a5c';
/** A room with the lights off, seen from the street. */
const DARK_PANE = '#39424d';
const CANDLE = '#d99a4e';
/** The street as it is with the power there is: lamps and windows that are out, and wires that are down. */
export function asPowered(world: World, c: OutdoorChunk): OutdoorChunk {
  if (!powerLook(world, c).replace(/\|/g, '')) return c;
  const cut = c.district ? cutIn(world, c.district) : null;
  const hand = !!c.district && lampsByHand(world, c.district);
  const down = new Set(faultsOf(world).flatMap((f) => downHere(c, f) ?? []));
  const poles = new Set([...down].flatMap(({ strung: s }) => (s!.a.kind === 'pole' || s!.a.kind === 'telegraph' ? [spotId(s!.b.x, s!.b.z)] : [])));
  const downSpanLines = new Set([...down].map((o) => o.strung!.line));
  let seen = 0;
  const objects = c.objects.map((o): OutdoorObject => {
    if (down.has(o)) return strungObject(`${o.id}!down`, o.strung!, true);
    if ((o.kind === 'power-pole' || o.kind === 'telegraph-pole') && poles.has(spotId(o.x, o.z))) {
      const parts = tipped(o.parts, 0.9, 1.15, 0.27);
      return { ...o, id: `${o.id}!down`, parts, solid: false };
    }
    if (o.kind === 'cell-mast' && !mastWorks(world, mastOf(o)))
      return { ...o, id: `${o.id}!out`, parts: o.parts.map((p) => (p.glow ? { ...p, glow: false, c: '#6b4340' } : p)) };
    if (o.kind === 'street-lamp') {
      const neglectDim = civicStreetOf(world, c.district)?.works === 'none' && Math.abs(Math.round(o.x * 7 + o.z * 13)) % 5 < 3;
      const lit = !neglectDim && (hand ? lampLit(world, c.district!, spotId(o.x, o.z)) : !cut);
      return lit ? o : { ...o, id: `${o.id}!out`, unlit: true, parts: o.parts.map((p) => (p.glow ? { ...p, glow: false, c: UNLIT } : p)) };
    }
    if (!cut || o.kind !== 'building' || (o.placeId && lightsWork(world, o.placeId))) return o;
    // A candle here and there.
    const out = (list: PropPart[]) =>
      list.map((p) => {
        if (p.pane) return p.pane < (cut.gone ? 0.34 : 0.2) ? p : { ...p, pane: undefined };
        if (!p.glow) return p;
        return seen++ % (cut.gone ? 3 : 6) ? { ...p, glow: false, c: DARK_PANE } : { ...p, c: CANDLE };
      });
    const near = o.lod?.nearBuilder;
    const lod = o.lod && { ...o.lod, far: out(o.lod.far), mid: out(o.lod.mid), ...(near ? { nearBuilder: () => out(near()) } : {}) };
    return { ...o, id: `${o.id}!${cut.gone ? 'dark' : 'cut'}`, parts: out(o.parts), ...(lod ? { lod } : {}) };
  });
  return {
    ...c,
    objects,
    ...(c.poles ? { poles: c.poles.map((p) => (poles.has(spotId(p.x, p.z)) ? { ...p, down: true } : p)) } : {}),
    ...(c.wireSpans
      ? {
          wireSpans: c.wireSpans.map((ws) => (downSpanLines.has(ws.line) || poles.has(spotId(ws.b.x, ws.b.z)) ? { ...ws, down: true } : ws)),
        }
      : {}),
  };
}
/** Lamps that nobody has had power for in months come back on with it. */
export const relit = (c: OutdoorChunk, world: World): OutdoorChunk => {
  if (!c.district || !c.objects.some((o) => o.kind === 'dead-lamp') || cutIn(world, c.district) || !powerOf(world).grids) return c;
  if (!Object.keys(powerOf(world).grids).length) return c;
  return {
    ...c,
    objects: c.objects.map((o) => (o.kind === 'dead-lamp' ? { ...o, id: `${o.id}!lit`, kind: 'street-lamp', parts: buildProp('street-lamp', o.w, o.d, DEFAULT_PROP_COLORS, 1) } : o)),
  };
}; // prettier-ignore
