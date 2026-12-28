import {
  brokenThings,
  carriageWidth,
  isStopcockOff,
  lateralBackedAt,
  onRoad,
  roadWidth,
  sanitationAtDistrict,
  sewerId,
  sewerRoomForRoad,
  spotId,
  tapsOf,
  towerNow,
  troublesOf,
  waterNetOf,
  waterNetsOf,
  worksId,
  type RoadRun,
  type Trouble,
  type WaterDef,
  type WaterMap,
} from '@lifesim/bundled';
import type { World } from '@lifesim/engine';
import { CHUNK_METRES } from '@lifesim/bundled';
import type { OpenWorld, OutdoorChunk, OutdoorDoor, OutdoorObject } from './open-world';
import type { Puddle } from './puddles';
import { turnParts, type PropPart } from './prop-parts';
import { roofOver } from './station-movers';
import type { StreetMover } from './street-traffic';
import { buildWaterProp, manhole, WATER_SIZES, type WaterKind } from './water-props';

// The covers, hydrants and towers of a piece of land, and what the streets look like when something under them gives way.

export interface Cover {
  x: number;
  z: number;
  axis: 'x' | 'z';
}
export interface StreetManhole {
  id: string;
  x: number;
  z: number;
  axis: 'x' | 'z';
  roomId: string;
  street: string;
  primary?: boolean;
}
export interface PlumbingSpot {
  id: string;
  x: number;
  z: number;
  district: string;
  placeId: string;
  label: string;
  kind: 'stopcock' | 'cleanout';
}
/** What a street has under it. */
export interface UnderStreet {
  covers: Cover[];
  manholes: StreetManhole[];
  plumbing: PlumbingSpot[];
  /** A place at the kerb where a tanker can stand. */
  bay?: { x: number; z: number; turns: number };
}

export function waterObject(id: string, kind: WaterKind, x: number, y: number, z: number, turns = 0, solid = true, kit?: string): OutdoorObject {
  const [w, d] = WATER_SIZES[kind];
  const parts = turnParts(buildWaterProp(kind, w, d, kit), turns);
  const swap = turns % 2 !== 0;
  return { id, kind, x, y, z, w: swap ? d : w, d: swap ? w : d, h: parts.reduce((m, p) => Math.max(m, p.y + p.h), 0), parts, solid };
}

/** Towers and cisterns that stand on one tile, styled to match the world kit when applicable. */
export const waterStands = (
  key: string,
  map: WaterMap,
  box: { x0: number; z0: number; size: number },
  height: (x: number, z: number) => number,
  kitId?: string,
): OutdoorObject[] =>
  map.things
    .filter((p) => p.x >= box.x0 && p.x < box.x0 + box.size && p.z >= box.z0 && p.z < box.z0 + box.size)
    .map((p) => {
      const kind: WaterKind =
        p.what === 'water-tower'
          ? kitId === 'industrial'
            ? 'brick-water-tower'
            : kitId === 'steampunk'
              ? 'brass-water-tower'
              : kitId === 'solarpunk'
                ? 'timber-water-tower'
                : kitId === 'arcane'
                  ? 'arcane-water-tower'
                  : 'water-tower'
          : p.what;
      return waterObject(`${key}:${p.what}:${p.net.id}`, kind, p.x, height(p.x, p.z), p.z);
    });

const COVERS_APART = 44;
const HYDRANTS_APART = 58;
/** What is let into the streets of a district: covers down the middle of a lane, hydrants on the pavement, one way down. */
export function streetWater(
  key: string,
  net: WaterDef,
  district: string,
  runs: readonly RoadRun[],
  objects: readonly OutdoorObject[],
  doors: readonly OutdoorDoor[],
  meta: { cx?: number; cy?: number; aveName?: string; northName?: string; southName?: string; crossName?: string; kitId?: string } = {},
): { under: UnderStreet; objects: OutdoorObject[]; ground: PropPart[]; door: OutdoorDoor | null } {
  const covers: Cover[] = [];
  const manholes: StreetManhole[] = [];
  const plumbing: PlumbingSpot[] = [];
  const out: OutdoorObject[] = [];
  const ground: PropPart[] = [];
  let bay: UnderStreet['bay'];
  let door: OutdoorDoor | null = null;
  const free = (x: number, z: number, w = 0.3, d = w) =>
    !objects.some((o) => o.solid && Math.abs(o.x - x) < o.w / 2 + w && Math.abs(o.z - z) < o.d / 2 + d) &&
    !doors.some((q) => Math.abs(q.x - x) < 1.4 + w && Math.abs(q.z - z) < 1.8 + d);
  const cx = meta.cx ?? Math.floor((runs[0]?.from ?? 0) / CHUNK_METRES);
  const cy = meta.cy ?? Math.floor((runs[0]?.line ?? 0) / CHUNK_METRES);
  const mid = { x: (cx + 0.5) * CHUNK_METRES, z: 0 };
  const ways: { x: number; z: number; far: number; axis: 'x' | 'z' }[] = [];
  const mappedRooms = new Set<string>();
  const roadNames = {
    aveName: meta.aveName ?? 'Main Avenue',
    northName: meta.northName ?? 'North Street',
    southName: meta.southName ?? 'South Street',
    crossName: meta.crossName ?? 'Cross Avenue',
  };
  for (const r of runs) {
    if (!r.kind.city) continue;
    const half = carriageWidth(r.kind) / 2;
    const mapped = sewerRoomForRoad(r, cx, cy, roadNames);
    for (const span of r.spans) {
      const long = span.to - span.from;
      if (long < 14) continue;
      const n = Math.max(1, Math.round(long / COVERS_APART));
      if (net.sewage)
        for (let i = 0; i < n; i++) {
          const p = onRoad(r, span.from + ((i + 0.5) * long) / n, half * 0.42);
          covers.push({ ...p, axis: r.axis });
          ground.push(...manhole(p.x, p.z));
        }
      // Openable street-mapped manhole per distinct sewer tunnel room, close to the kerb for safe entry.
      if (net.sewage && !mappedRooms.has(mapped.roomId)) {
        const candidates = [0.48, 0.3, 0.7].flatMap((f) => [1, -1].map((side) => onRoad(r, span.from + long * f, side * (half - 0.95))));
        const spot = candidates.find((p) => free(p.x, p.z, 0.65));
        if (spot) {
          mappedRooms.add(mapped.roomId);
          ground.push(...manhole(spot.x, spot.z, true));
          manholes.push({
            id: `${key}:manhole:${mapped.roomId}`,
            x: spot.x,
            z: spot.z,
            axis: r.axis,
            roomId: mapped.roomId,
            street: mapped.street,
          });
        }
      }
      // Off the main road, close in to the kerb, where somebody can lift a cover without being run over.
      if (net.sewage && !r.kind.main)
        for (const at of [span.from + long * 0.32, span.from + long * 0.68])
          for (const side of [-1, 1]) {
            const p = onRoad(r, at, side * (half - 0.95));
            if (free(p.x, p.z, 0.7)) ways.push({ ...p, axis: r.axis, far: Math.abs(p.x - mid.x) + Math.abs(p.z - r.line) * 0.01 });
          }
      const kitId = meta.kitId;
      const standpipeKind: WaterKind =
        kitId === 'industrial' || kitId === 'steampunk'
          ? 'hand-pump'
          : kitId === 'solarpunk'
            ? 'eco-standpipe'
            : kitId === 'arcane'
              ? 'arcane-cistern'
              : 'hydrant';
      const m = Math.floor(long / HYDRANTS_APART + 0.6);
      for (let i = 0; i < m; i++) {
        const at = [0, 2, -2, 4, -4, 6].map((o) => onRoad(r, span.from + ((i + 0.5) * long) / m + o, -(roadWidth(r.kind) / 2 - 0.4)));
        const p = at.find((q) => free(q.x, q.z, 0.35));
        if (p) out.push(waterObject(`${key}:hydrant:${out.length}`, standpipeKind, p.x, 0, p.z, r.axis === 'x' ? 0 : 1));
      }
      if (!bay && r.kind.main && long > 24)
        for (const k of [0.5, 0.35, 0.65, 0.25, 0.75]) {
          const p = onRoad(r, span.from + long * k, half - 1.5);
          const turns = r.axis === 'x' ? 0 : 1;
          const [w, d] = turns ? [1.3, 4.2] : [4.2, 1.3];
          if (bay || !free(p.x, p.z, w, d)) continue;
          bay = { ...p, turns };
        }
    }
  }
  const way = ways.sort((a, b) => a.far - b.far)[0];
  if (way) {
    ground.push(...manhole(way.x, way.z, true));
    manholes.push({
      id: `${key}:manhole:shaft`,
      x: way.x,
      z: way.z,
      axis: way.axis,
      roomId: 'shaft',
      street: roadNames.northName,
      primary: true,
    });
    door = { placeId: sewerId(district), label: 'Way down to the sewers', x: way.x, z: way.z, openAir: false, wild: true };
  }
  // Exterior building water stopcock kerb boxes placed flush off the nearest wall face (clear of doors).
  const ptSegDist = (px: number, pz: number, x1: number, z1: number, x2: number, z2: number) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / len2));
    return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
  };
  for (const b of objects) {
    if (b.kind !== 'building' || !b.placeId || b.h < 2.6) continue;
    const hw = b.w / 2;
    const hd = b.d / 2;
    const bDoor = doors.find((d) => d.placeId === b.placeId);
    const rx = bDoor ? bDoor.x : b.x;
    const rz = bDoor ? bDoor.z : b.z + hd + 1;
    const faces = [
      {
        d: ptSegDist(rx, rz, b.x - hw, b.z - hd, b.x - hw, b.z + hd),
        sx: b.x - hw - 0.55,
        sz: b.z + Math.max(-hd + 0.6, Math.min(hd - 0.6, rz - b.z + 1.6)),
      },
      {
        d: ptSegDist(rx, rz, b.x + hw, b.z - hd, b.x + hw, b.z + hd),
        sx: b.x + hw + 0.55,
        sz: b.z + Math.max(-hd + 0.6, Math.min(hd - 0.6, rz - b.z + 1.6)),
      },
      {
        d: ptSegDist(rx, rz, b.x - hw, b.z - hd, b.x + hw, b.z - hd),
        sx: b.x + Math.max(-hw + 0.6, Math.min(hw - 0.6, rx - b.x + 1.9)),
        sz: b.z - hd - 0.55,
      },
      {
        d: ptSegDist(rx, rz, b.x - hw, b.z + hd, b.x + hw, b.z + hd),
        sx: b.x + Math.max(-hw + 0.6, Math.min(hw - 0.6, rx - b.x + 1.9)),
        sz: b.z + hd + 0.55,
      },
    ];
    const best = faces.reduce((a, c) => (c.d < a.d ? c : a));
    if (bDoor && Math.hypot(best.sx - bDoor.x, best.sz - bDoor.z) < 0.9) continue;
    if (!free(best.sx, best.sz, 0.28)) continue;
    out.push(waterObject(`${key}:stopcock:${b.placeId}`, 'water-stopcock', best.sx, 0, best.sz, 0, false, meta.kitId));
    plumbing.push({
      id: `${key}:stopcock:${b.placeId}`,
      x: best.sx,
      z: best.sz,
      district,
      placeId: b.placeId,
      label: b.label ?? b.placeId,
      kind: 'stopcock',
    });
  }
  return { under: { covers, manholes, plumbing, ...(bay ? { bay } : {}) }, objects: out, ground, door };
}

/** Where on a tile a pipe has gone, or null when it is somewhere else. */
function burstOn(world: World, c: OutdoorChunk, t: Trouble): Cover | null {
  const [what, of] = [t.id.slice(0, t.id.indexOf(':')), t.id.slice(t.id.indexOf(':') + 1)];
  if (what === 'trunk')
    return c.works === worksId(of) ? { x: (c.cx + 0.5) * CHUNK_METRES + 30, z: (c.cy + 0.5) * CHUNK_METRES + 1.4, axis: 'x' } : null;
  if (what !== 'main' || of !== c.district) return null;
  const covers = c.under?.covers ?? [];
  if (!covers.length) return null;
  const best =
    t.x !== undefined && t.z !== undefined
      ? covers.reduce((a, b) => (Math.hypot(b.x - t.x!, b.z - t.z!) < Math.hypot(a.x - t.x!, a.z - t.z!) ? b : a))
      : covers[Math.min(covers.length - 1, Math.floor(t.along * covers.length))]!;
  // The main runs beside the sewer.
  return best.axis === 'x' ? { ...best, x: best.x + 4 } : { ...best, z: best.z + 4 };
}
/** What of the water a tile looks different for. */
export function waterLook(world: World, c: OutdoorChunk): string {
  if (!c.under && !c.works) return '';
  const troubles = troublesOf(world).filter((t) => t.id === `main:${c.district}` || (t.id.startsWith('trunk:') && c.works === worksId(t.id.slice(6)))); // prettier-ignore
  const { dry, backed } = tapsOf(world);
  const local = (c.under?.plumbing ?? []).flatMap((p) => {
    const lat = lateralBackedAt(world, p.placeId);
    const off = isStopcockOff(world, p.placeId);
    return [...(lat ? [`lat:${p.placeId}@${lat.since}`] : []), ...(off ? [`off:${p.placeId}`] : [])];
  });
  const san = sanitationAtDistrict(world, c.district);
  const sanKey = san ? `san:${san.kind}:${Math.floor(san.fill / 10)}:${san.stage}:${san.overflowing ? 1 : 0}` : '';
  return [
    ...troubles.map((t) => `${t.id}@${t.at}`),
    c.district && backed[c.district] ? `backed${backed[c.district]!.since}` : '',
    c.district && tankerIn(world, c.district) ? `tanker${dry[c.district]!.since}` : '',
    ...local,
    sanKey,
  ].join('|');
}
/** They send a tanker round once a district has been dry for a couple of hours. */
export const tankerIn = (world: World, district: string): boolean => {
  const cut = tapsOf(world).dry[district];
  return !!cut && world.time - cut.since >= 120;
};

const pool = (n: number, x: number, z: number, r: number, axis: 'x' | 'z', extra: Partial<Puddle> = {}): Puddle => ({ n, x, z, r, long: 1.9, dir: axis === 'x' ? 0 : Math.PI / 2, from: 0, always: true, ...extra }); // prettier-ignore
/** The street as it is with what is wrong under it. */
export function asPiped(world: World, c: OutdoorChunk): OutdoorChunk {
  if (!waterLook(world, c).replace(/\|/g, '')) return c;
  const puddles = [...c.puddles];
  const objects = [...c.objects];
  for (const t of troublesOf(world)) {
    const at = burstOn(world, c, t);
    if (!at) continue;
    const on = (along: number, across: number) => (at.axis === 'x' ? { x: at.x + along, z: at.z + across } : { x: at.x + across, z: at.z + along });
    const lay = (n: number, along: number, across: number, r: number, muddy = false) => {
      const p = on(along, across);
      puddles.push(pool(4001 + n, p.x, p.z, r, at.axis, muddy ? { muddy: true } : {}));
    };
    lay(1, 0, 0, 1.7, true);
    lay(2, 4.6, 0.5, 1.5);
    lay(3, -4.4, -0.3, 1.25);
    lay(4, 9.4, 0.8, 1);
    const turns = at.axis === 'x' ? 1 : 0;
    for (const [i, k] of [-3.1, 3.1].entries()) {
      const p = on(k, 0);
      objects.push(waterObject(`${c.key}:barrier:${t.at}:${i}`, 'street-barrier', p.x, 0, p.z, turns, false));
    }
  }
  if (c.district && tapsOf(world).backed[c.district])
    for (const [i, m] of (c.under?.covers ?? []).entries())
      if (i % 3 === 0) puddles.push(pool(4100 + i, m.x, m.z, 0.95 + (i % 2) * 0.3, m.axis, { foul: true, long: 1.4 }));
  for (const [i, p] of (c.under?.plumbing ?? []).entries()) {
    if (lateralBackedAt(world, p.placeId)) puddles.push(pool(4200 + i, p.x, p.z, 0.72, 'x', { foul: true, long: 1.25 }));
  }
  if (c.district && c.under?.bay && tankerIn(world, c.district)) {
    const { x, z, turns } = c.under.bay;
    objects.push(waterObject(`${c.key}:tanker`, 'water-tanker', x, 0, z, turns));
  }
  return { ...c, objects, puddles };
}

/** Where water stands up out of the ground: burst mains, and hydrants something has come down on. */
export function spoutsOn(world: World, c: OutdoorChunk): { x: number; z: number; up: number }[] {
  const out: { x: number; z: number; up: number }[] = [];
  for (const t of troublesOf(world)) {
    // Once somebody has rung up, they shut a valve while they look for it.
    const at = t.told ? null : burstOn(world, c, t);
    const net = at && (t.id.startsWith('main:') ? waterNetOf(world, c.district) : waterNetsOf(world).find((n) => t.id === `trunk:${n.id}`));
    if (at && net && towerNow(world, net) > 0) out.push({ x: at.x, z: at.z, up: 4.6 });
  }
  if (c.district && !tapsOf(world).dry[c.district]) {
    const hurt = brokenThings(world);
    for (const o of c.objects) if (o.kind === 'hydrant' && hurt[spotId(o.x, o.z)]) out.push({ x: o.x, z: o.z, up: 5.4 });
  }
  return out;
}
const SEEN = 120;
const DROPS = 34;
const RISES = 1.25;
/** The water as it comes out of the ground, a metre tall. */
const JET: PropPart[] = [
  { s: 'cyl', x: 0, y: 0, z: 0, w: 0.16, h: 0.62, d: 0.16, c: '#cfe5ee', taper: 0.7 },
  { s: 'cyl', x: 0, y: 0.6, z: 0, w: 0.11, h: 0.4, d: 0.11, c: '#eaf5f9', taper: 0.35 },
];
const drop = (r: number): PropPart => ({ s: 'ball', x: 0, y: -r / 2, z: 0, w: r, h: r, d: r, c: '#dcecf2' });
export function waterMovers(world: World, open: OpenWorld, x: number, z: number, seconds: number): StreetMover[] {
  const out: StreetMover[] = [];
  if (!troublesOf(world).length && !Object.keys(brokenThings(world)).length) return out;
  for (const c of open.near(x, z, SEEN))
    for (const [s, p] of spoutsOn(world, c).entries()) {
      if (Math.hypot(p.x - x, p.z - z) > SEEN) continue;
      const y = open.groundAt(p.x, p.z);
      const tall = p.up * (0.8 + 0.05 * Math.sin(seconds * 9) + 0.04 * Math.sin(seconds * 23));
      const jet = JET.map((q) => ({ ...q, y: q.y * tall, w: q.w * tall, d: q.d * tall, h: q.h * tall }));
      out.push({ id: `spray:${c.key}:${s}`, model: 'jet', x: p.x, y, z: p.z, yawRad: 0, w: 0.6, d: 0.6, h: tall, parts: jet, roll: { turn: 0, up: 0, still: JET, size: tall } }); // prettier-ignore
      for (let i = 0; i < DROPS; i++) {
        const k = (seconds / RISES + i / DROPS + ((i * 5) % 3) * 0.013) % 1;
        const a = i * 2.39996;
        // Off the top of the jet, over, and down.
        const far = k * (0.7 + 0.55 * ((i * 7) % 5));
        const size = 0.1 + 0.05 * ((i * 11) % 4);
        const high = p.up * (0.78 + 0.22 * (((i * 3) % 4) / 3)) + 1.1 * k - (p.up + 1.1) * k * k;
        out.push({
          id: `spray:${c.key}:${s}:${i}`,
          model: 'puff:spray',
          x: p.x + Math.cos(a) * far,
          y: y + Math.max(0.05, high),
          z: p.z + Math.sin(a) * far,
          yawRad: 0,
          w: size,
          d: size,
          h: size,
          parts: [drop(size)],
          roll: { turn: 0, up: 0, still: [drop(1)], size },
        });
      }
    }
  return out;
}

const SANITATION_SEEN = 105;
const sanMote = (r: number, c: string, glow = false): PropPart => ({
  s: 'ball',
  x: 0,
  y: -r / 2,
  z: 0,
  w: r,
  h: r,
  d: r,
  c,
  ...(glow ? { glow: true } : {}),
});

/** Live aeration bubbles, biogas flare flicker, rune purification motes, and full-cesspit odor wisps. */
export function sanitationMovers(_world: World, open: OpenWorld, x: number, z: number, seconds: number): StreetMover[] {
  const out: StreetMover[] = [];
  const mine = roofOver(open, x, z);
  for (const s of open.sanitationNear(x, z, SANITATION_SEEN)) {
    if (mine?.(s, 2)) continue;
    if (s.kind === 'treatment-works') {
      // Rising aqua-white aeration bubbles over dual basins
      for (let i = 0; i < 4; i++) {
        const k = (seconds * 0.75 + i / 4) % 1;
        const size = 0.16 + Math.sin(k * Math.PI) * 0.12;
        out.push({
          id: `san-bubble:${s.id}:${i}`,
          model: 'puff:san:bubble',
          x: s.vent.x - 0.4 + (i % 2) * 0.8 + Math.sin(seconds * 2.1 + i) * 0.18,
          y: s.y + 2.2 + k * 0.72,
          z: s.vent.z - 0.4 + Math.floor(i / 2) * 0.8,
          yawRad: 0,
          w: size,
          d: size,
          h: size,
          parts: [sanMote(size, '#e0f7fa', true)],
          roll: { turn: 0, up: 0, still: [sanMote(1, '#e0f7fa', true)], size },
        });
      }
      // Flickering amber biogas flare tip
      const fSize = 0.28 + Math.sin(seconds * 11) * 0.08;
      out.push({
        id: `san-flare:${s.id}`,
        model: 'puff:san:flare',
        x: s.vent.x,
        y: s.vent.y + Math.sin(seconds * 8) * 0.04,
        z: s.vent.z,
        yawRad: 0,
        w: fSize,
        d: fSize,
        h: fSize,
        parts: [sanMote(fSize, '#fdba74', true)],
        roll: { turn: 0, up: 0, still: [sanMote(1, '#fdba74', true)], size: fSize },
      });
    } else if (s.kind === 'rune-cistern' || s.kind === 'bio-reclaimer') {
      for (let i = 0; i < 4; i++) {
        const a = seconds * 0.95 + (i / 4) * Math.PI * 2;
        const k = (seconds * 0.45 + i / 4) % 1;
        const col = i % 2 === 0 ? '#67e8f9' : '#34d399';
        const size = 0.2 + Math.sin(k * Math.PI) * 0.1;
        out.push({
          id: `san-rune:${s.id}:${i}`,
          model: `puff:san:rune:${i % 2}`,
          x: s.x + Math.cos(a) * 1.45,
          y: s.y + 1.15 + k * 1.35,
          z: s.z + Math.sin(a) * 1.45,
          yawRad: 0,
          w: size,
          d: size,
          h: size,
          parts: [sanMote(size, col, true)],
          roll: { turn: 0, up: 0, still: [sanMote(1, col, true)], size },
        });
      }
    }
    if (s.kind === 'privy-cesspit' || s.kind === 'septic-tank' || s.fill >= 70 || s.overflowing) {
      const count = s.overflowing ? 5 : s.fill >= 70 ? 4 : 2;
      for (let i = 0; i < count; i++) {
        const k = (seconds * 0.35 + i / count) % 1;
        const size = (0.28 + k * 0.46) * Math.min(1, (1 - k) * 3);
        if (size < 0.1) continue;
        out.push({
          id: `san-odor:${s.id}:${i}`,
          model: 'puff:san:odor',
          x: s.x + (s.kind === 'privy-cesspit' ? 0.85 : 0) + Math.sin(seconds + i * 2.1) * 0.38,
          y: s.y + 0.72 + k * 1.9,
          z: s.z - 0.15 + Math.cos(seconds * 0.8 + i * 1.9) * 0.3,
          yawRad: 0,
          w: size,
          d: size,
          h: size,
          parts: [sanMote(size, s.overflowing ? '#84cc16' : '#8b9d6b')],
          roll: { turn: 0, up: 0, still: [sanMote(1, s.overflowing ? '#84cc16' : '#8b9d6b')], size },
        });
      }
    }
  }
  return out;
}
