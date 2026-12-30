// Era-matched public transit lines, roadside/depot stops, and deterministic looped vehicles.
// Pure TS, zero game.rng mutation, strictly respects WorldKit & techAge rules.

import {
  CHUNK_METRES,
  carriageWidth,
  onRoad,
  roadsOf,
  roadWidth,
  worldKitOf,
  worldMapChunkDb,
  type RoadRun,
  type WorldMapChunk,
} from '@lifesim/bundled';
import type { World } from '@lifesim/engine';
import type { Deck } from './decks';
import { busDeck, hoverShuttleDeck, railCarDeck, stagecoachDeck } from './land-decks';
import { box, cyl, hashText, type PropPart } from './prop-parts';
import type { StreetMover } from './street-traffic';

export type TransitMode = 'bus' | 'solarpunk-bus' | 'stagecoach' | 'tram' | 'aether-tram' | 'hover-shuttle';

export interface TransitStop {
  id: string;
  mode: TransitMode;
  label: string;
  route: string;
  district: string;
  /** Stop shelter/sign coordinates (on pavement, outside carriageway). */
  x: number;
  z: number;
  yaw: number;
  /** Road centre coordinates where the vehicle halts. */
  roadX: number;
  roadZ: number;
  roadAxis: 'x' | 'z';
  roadLine: number;
  roadFrom: number;
  roadTo: number;
  stopS: number;
  laneOff: number;
  /** Vehicle facing yaw when halted at the stop. */
  roadYaw: number;
  fare: number;
}

export interface TransitVehicle {
  id: string;
  mode: TransitMode;
  label: string;
  route: string;
  deck: Deck;
  x: number;
  y: number;
  z: number;
  yawRad: number;
  speed: number;
  w: number;
  d: number;
  fare: number;
  /** Non-null when halted at a physical transit stop. */
  stoppedAt: string | null;
  stopLabel: string | null;
  /** Deterministic seated passenger seat indices occupied by ambient riders. */
  passengers: { id: string; name: string; seatIndex: number }[];
}

/** Return the era-matched road/air public transit mode for a kit & techAge, or `null` when none exists. */
export function transitModeForKit(kit?: string | null, techAge?: string | null): TransitMode | null {
  const age = String(techAge ?? '').toLowerCase();
  if (kit === 'primitive' || kit === 'ruined' || kit === 'lunar' || kit === 'martian' || kit === 'otherworld' || kit === 'fey') {
    return null;
  }
  if (kit === 'medieval') return 'stagecoach';
  if (kit === 'industrial') return age === 'electric' ? 'bus' : 'stagecoach';
  if (kit === 'steampunk') return 'tram';
  if (kit === 'solarpunk') return 'solarpunk-bus';
  if (kit === 'arcane') return 'aether-tram';
  if (kit === 'station' || kit === 'sci-fi') return 'hover-shuttle';
  return 'bus';
}

/** Return the era-matched road/air public transit mode for `world`, or `null` when none exists. */
export function transitModeForWorld(world: World): TransitMode | null {
  return transitModeForKit(worldKitOf(world)?.id, String(world.flags.techAge ?? ''));
}

export function transitLabelForMode(mode: TransitMode): string {
  switch (mode) {
    case 'bus':
      return 'City Bus';
    case 'solarpunk-bus':
      return 'Solar Shuttle Bus';
    case 'stagecoach':
      return 'Horse Omnibus';
    case 'tram':
      return 'Steam Tram';
    case 'aether-tram':
      return 'Ley-Tram';
    case 'hover-shuttle':
      return 'Hover Shuttle';
  }
}

export function transitFareForMode(mode: TransitMode): number {
  switch (mode) {
    case 'stagecoach':
      return 2;
    case 'tram':
    case 'aether-tram':
      return 3;
    case 'solarpunk-bus':
    case 'hover-shuttle':
      return 0;
    default:
      return 2;
  }
}

const DECK_CACHE = new Map<TransitMode, Deck>();
export function transitDeckForMode(mode: TransitMode): Deck {
  let d = DECK_CACHE.get(mode);
  if (d) return d;
  switch (mode) {
    case 'bus':
      d = busDeck('#2563eb', '#f8fafc');
      break;
    case 'solarpunk-bus':
      d = busDeck('#059669', '#ecfdf5');
      break;
    case 'stagecoach':
      d = stagecoachDeck('#5c3a21', true);
      break;
    case 'tram':
      d = railCarDeck('steampunk');
      break;
    case 'aether-tram':
      d = railCarDeck('arcane');
      break;
    case 'hover-shuttle':
      d = hoverShuttleDeck('#0284c7', '#e2e8f0');
      break;
  }
  DECK_CACHE.set(mode, d);
  return d;
}

export function transitDimsForMode(mode: TransitMode): { w: number; d: number; h: number } {
  switch (mode) {
    case 'stagecoach':
      return { w: 2.12, d: 5.2, h: 2.9 };
    case 'tram':
    case 'aether-tram':
      return { w: 2.4, d: 10.2, h: 3.1 };
    case 'hover-shuttle':
      return { w: 2.5, d: 8.3, h: 3.0 };
    default:
      return { w: 2.55, d: 9.4, h: 3.1 };
  }
}

/** Era-matched physical roadside transit stop geometry (shelter/bench/sign/post). */
export function buildTransitStopParts(mode: TransitMode): PropPart[] {
  if (mode === 'stagecoach') {
    return [
      cyl(-1.0, 0, 0, 0.08, 2.5, '#5c3a21'),
      box(-0.65, 2.05, 0, 0.72, 0.36, 0.08, '#7c4d2d'),
      cyl(-1.0, 2.5, 0, 0.14, 0.24, '#fde68a', 0.9),
      box(0.4, 0, 0, 1.5, 0.44, 0.46, '#6b4730'),
    ];
  }
  if (mode === 'hover-shuttle') {
    return [
      box(0, 0, 0, 3.6, 0.14, 2.2, '#334155'),
      box(-1.5, 0.14, -0.7, 0.14, 2.35, 0.14, '#0284c7'),
      box(1.5, 0.14, -0.7, 0.14, 2.35, 0.14, '#0284c7'),
      box(0, 2.48, -0.1, 3.5, 0.16, 1.75, '#e2e8f0'),
      box(0, 2.64, 0.7, 2.8, 0.14, 0.08, '#38bdf8', true),
      box(0, 0.14, -0.4, 2.1, 0.42, 0.46, '#475569'),
    ];
  }
  const post = mode === 'solarpunk-bus' ? '#92623a' : mode === 'aether-tram' ? '#ca8a04' : mode === 'tram' ? '#92400e' : '#334155';
  const roof = mode === 'solarpunk-bus' ? '#1e3a5f' : mode === 'aether-tram' ? '#312e81' : mode === 'tram' ? '#4d8b7b' : '#1d4ed8';
  const sign = mode === 'solarpunk-bus' ? '#34d399' : mode === 'aether-tram' ? '#38bdf8' : mode === 'tram' ? '#f59e0b' : '#60a5fa';
  return [
    box(0, 0, 0, 3.4, 0.08, 1.9, '#94a3b8'),
    box(-1.45, 0.08, -0.65, 0.14, 2.35, 0.14, post),
    box(1.45, 0.08, -0.65, 0.14, 2.35, 0.14, post),
    box(0, 0.9, -0.72, 2.8, 1.1, 0.06, '#cbd5e1'),
    box(0, 2.43, -0.12, 3.3, 0.16, 1.55, roof),
    box(0, 0.08, -0.35, 1.95, 0.44, 0.44, mode === 'solarpunk-bus' ? '#b48352' : '#475569'),
    // Route sign pole on right edge
    cyl(1.9, 0, 0.35, 0.06, 2.65, post),
    box(1.9, 2.25, 0.35, 0.46, 0.46, 0.08, sign, true),
  ];
}

/** Generate deterministic roadside transit stops directly from a `WorldMapChunk` and resolved `TransitMode`. */
export function buildTransitStopsForMapChunk(chunk: WorldMapChunk, mode: TransitMode | null, districtName: string): TransitStop[] {
  if (!mode) return [];
  const { runs: allRuns } = roadsOf(chunk);
  const runs = allRuns.filter((r) => r.kind.speed > 0 && r.to - r.from >= 48 && r.spans.some((sp) => sp.to - sp.from >= 30));
  if (!runs.length) return [];
  const sorted = [...runs].sort((a, b) => Number(!!b.kind.main) - Number(!!a.kind.main) || b.to - b.from - (a.to - a.from));
  const run = sorted[0]!;
  const span = [...run.spans].sort((a, b) => b.to - b.from - (a.to - a.from))[0];
  if (!span || span.to - span.from < 26) return [];

  const stopS = (span.from + span.to) / 2;
  const sideOffset = Math.max(carriageWidth(run.kind) / 2 + 1.45, roadWidth(run.kind) / 2 + 0.15);
  const laneOff = Math.max(1.4, carriageWidth(run.kind) / 4);
  const shelterPt = onRoad(run, stopS, sideOffset);
  const roadPt = onRoad(run, stopS, laneOff);
  const roadYaw = run.axis === 'x' ? Math.PI / 2 : 0;
  const stopYaw = run.axis === 'x' ? Math.PI : Math.PI / 2;
  const routeCode = `Line ${1 + (Math.abs(hashText(`${chunk.cx}:${chunk.cy}`)) % 4)}`;
  const kindWord =
    mode === 'stagecoach'
      ? 'Coach Post'
      : mode === 'hover-shuttle'
        ? 'Shuttle Pad'
        : mode === 'tram' || mode === 'aether-tram'
          ? 'Tram Stop'
          : 'Bus Stop';
  return [
    {
      id: `transit-stop:${chunk.cx}:${chunk.cy}`,
      mode,
      label: `${districtName} ${kindWord}`,
      route: routeCode,
      district: districtName,
      x: shelterPt.x,
      z: shelterPt.z,
      yaw: stopYaw,
      roadX: roadPt.x,
      roadZ: roadPt.z,
      roadAxis: run.axis,
      roadLine: run.line,
      roadFrom: run.from,
      roadTo: run.to,
      stopS,
      laneOff,
      roadYaw,
      fare: transitFareForMode(mode),
    },
  ];
}

/** Generate deterministic roadside transit stops for a chunk (max 1 stop on main/best drivable span). */
export function buildTransitStopsForChunk(world: World, cx: number, cy: number, districtName: string): TransitStop[] {
  const mode = transitModeForWorld(world);
  if (!mode) return [];
  const chunk = worldMapChunkDb.getChunk(world, cx, cy);
  return buildTransitStopsForMapChunk(chunk, mode, districtName);
}

const TRANSIT_CYCLE_S = 38;
const TRANSIT_DWELL_S = 7;
const PASSENGER_NAMES = ['Rowan', 'Bram', 'Tessa', 'Kip', 'Nadia', 'Otis', 'Mina', 'Fenn'];

/** Compute deterministic transit vehicles operating around the given stops at elapsed `seconds`. */
export function transitVehiclesForStops(
  stops: readonly TransitStop[],
  seconds: number,
  groundAt: (x: number, z: number) => number,
  secondsFor?: (stopId: string) => number,
): TransitVehicle[] {
  const out: TransitVehicle[] = [];
  for (const stop of stops) {
    const mode = stop.mode;
    const deck = transitDeckForMode(mode);
    const dims = transitDimsForMode(mode);
    const phase = (Math.abs(hashText(stop.id)) % TRANSIT_CYCLE_S) * 0.65;
    const clock = secondsFor ? secondsFor(stop.id) : seconds;
    const t = (clock + phase) % TRANSIT_CYCLE_S;
    const travel = TRANSIT_CYCLE_S - TRANSIT_DWELL_S;
    const half = travel / 2;
    const margin = dims.d * 0.6 + 6;
    const minS = stop.roadFrom + margin;
    const maxS = stop.roadTo - margin;
    if (maxS <= minS + 10) continue;

    // Clamped approach and departure relative to stopS along the road segment
    const startS = minS;
    const endS = maxS;
    let s = stop.stopS;
    let speed = 0;
    let stoppedAt: string | null = null;
    if (t < half) {
      const u = t / half;
      const ease = 1 - (1 - u) * (1 - u);
      s = startS + (stop.stopS - startS) * ease;
      speed = (Math.abs(stop.stopS - startS) / half) * (2 * (1 - u));
    } else if (t < half + TRANSIT_DWELL_S) {
      s = stop.stopS;
      speed = 0;
      stoppedAt = stop.id;
    } else {
      const u = (t - half - TRANSIT_DWELL_S) / half;
      const ease = u * u;
      s = stop.stopS + (endS - stop.stopS) * ease;
      speed = (Math.abs(endS - stop.stopS) / half) * (2 * u);
    }
    const pt = onRoad({ axis: stop.roadAxis, line: stop.roadLine }, s, stop.laneOff);
    const seed = hashText(`${stop.id}:riders`);
    const riderCount = Math.min(3, Math.max(1, deck.seats.length >= 4 ? 2 : 1));
    const passengers = Array.from({ length: riderCount }, (_, i) => {
      const seatIndex = (i * 2 + (seed % 2)) % deck.seats.length;
      return {
        id: `transit-rider:${stop.id}:${i}`,
        name: PASSENGER_NAMES[(seed + i) % PASSENGER_NAMES.length]!,
        seatIndex,
      };
    });
    out.push({
      id: `transit:${stop.id}`,
      mode,
      label: transitLabelForMode(mode),
      route: stop.route,
      deck,
      x: pt.x,
      y: groundAt(pt.x, pt.z),
      z: pt.z,
      yawRad: stop.roadYaw,
      speed,
      w: dims.w,
      d: dims.d,
      fare: stop.fare,
      stoppedAt,
      stopLabel: stoppedAt ? stop.label : null,
      passengers,
    });
  }
  return out;
}

/** Convert active transit vehicles into renderable `StreetMover` entries carrying their walkable `Deck`. */
export function transitMoversFromVehicles(vehicles: readonly TransitVehicle[]): StreetMover[] {
  return vehicles.map((v) => {
    const dims = transitDimsForMode(v.mode);
    return {
      id: v.id,
      model: `transit:${v.mode}`,
      x: v.x,
      y: v.y,
      z: v.z,
      yawRad: v.yawRad,
      w: dims.w,
      d: dims.d,
      h: dims.h,
      parts: [],
      deck: v.deck,
    };
  });
}

/** Ensure unused CHUNK_METRES import stays purposeful for callers referencing transit bounds. */
export const TRANSIT_CHUNK_SPAN = CHUNK_METRES;
