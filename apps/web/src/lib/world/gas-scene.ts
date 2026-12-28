// Street gas valves, exterior building gas meters, coal-gas Victorian street lamps, and leak hazard markers.
import {
  carriageWidth,
  gasCutIn,
  gasLampLit,
  gasLeakIn,
  isGasShutOff,
  onRoad,
  type GasDef,
  type GasEra,
  type GasMap,
  type RoadRun,
} from '@lifesim/bundled';
import type { World } from '@lifesim/engine';
import { buildGasProp, GAS_SIZES, gasLeakMarkerParts, type GasKind } from './gas-props';
import type { OutdoorChunk, OutdoorDoor, OutdoorObject } from './open-world';
import { turnParts } from './prop-parts';

export interface GasValveSpot {
  id: string;
  kind: 'street' | 'building';
  x: number;
  z: number;
  district: string;
  placeId?: string;
  label: string;
}

export function gasObject(id: string, kind: GasKind, x: number, y: number, z: number, turns = 0, solid = true, old = false): OutdoorObject {
  const [w, d] = GAS_SIZES[kind];
  const parts = turnParts(buildGasProp(kind, w, d, old), turns);
  const swap = turns % 2 !== 0;
  return {
    id,
    kind,
    x,
    y,
    z,
    w: swap ? d : w,
    d: swap ? w : d,
    h: parts.reduce((m, p) => Math.max(m, p.y + p.h), 0),
    parts,
    solid,
  };
}

/** District gas-governor kiosks standing at the edge of town. */
export const gasStands = (
  key: string,
  map: GasMap,
  box: { x0: number; z0: number; size: number },
  height: (x: number, z: number) => number,
): OutdoorObject[] =>
  map.things
    .filter((p) => p.x >= box.x0 && p.x < box.x0 + box.size && p.z >= box.z0 && p.z < box.z0 + box.size)
    .map((p) => gasObject(`${key}:${p.what}:${p.net.id}`, p.what, p.x, height(p.x, p.z), p.z));

const VALVES_APART = 54;
const LAMPS_APART = 22;

/**
 * Place kerb gas valve boxes, exterior wall-mounted gas meters (flush against the nearest facing wall using exact
 * point-to-segment distance, clear of doors), and ornate gas street lamps in coal-gas industrial ages.
 */
export function streetGas(
  key: string,
  _net: GasDef,
  district: string,
  runs: readonly RoadRun[],
  objects: readonly OutdoorObject[],
  doors: readonly OutdoorDoor[],
  era: GasEra,
): { objects: OutdoorObject[]; valves: GasValveSpot[] } {
  const out: OutdoorObject[] = [];
  const valves: GasValveSpot[] = [];
  const metered = new Set<string>();
  const free = (x: number, z: number, r = 0.35) =>
    !objects.some((o) => o.solid && Math.abs(o.x - x) < o.w / 2 + r && Math.abs(o.z - z) < o.d / 2 + r) &&
    !doors.some((q) => !q.openAir && Math.abs(q.x - x) < 1.2 + r && Math.abs(q.z - z) < 1.4 + r);

  for (const r of runs) {
    if (!r.kind.city) continue;
    const kerb = carriageWidth(r.kind) / 2 + 0.38;
    for (const span of r.spans) {
      const long = span.to - span.from;
      if (long < 14) continue;

      const nv = Math.max(1, Math.round(long / VALVES_APART));
      for (let i = 0; i < nv; i++) {
        const p = onRoad(r, span.from + ((i + 0.5) * long) / nv, kerb);
        if (!free(p.x, p.z, 0.28)) continue;
        const vid = district;
        out.push(gasObject(`${key}:gas-valve:${out.length}`, 'gas-valve', p.x, 0, p.z, r.axis === 'x' ? 0 : 1, false));
        valves.push({
          id: vid,
          kind: 'street',
          x: p.x,
          z: p.z,
          district,
          label: 'Street gas valve',
        });
      }

      if (era === 'coal-gas' && !r.kind.main) {
        const nl = Math.max(1, Math.floor(long / LAMPS_APART));
        for (let i = 0; i < nl; i++) {
          const base = span.from + ((i + 0.5) * long) / nl;
          const p = [0, 1.5, -1.5, 3, -3].map((off) => onRoad(r, base + off, -kerb)).find((q) => free(q.x, q.z, 0.3));
          if (!p) continue;
          out.push(gasObject(`${key}:gas-lamp:${out.length}`, 'gas-lamp', p.x, 0, p.z, 0, true));
        }
      }
    }
  }

  // Mount exterior gas meters flush on the nearest wall of buildings near streets (offset 0.9 m from centre).
  for (const b of objects) {
    if (b.kind !== 'building' || b.h < 3.0 || metered.has(b.id)) continue;
    const hw = b.w / 2;
    const hd = b.d / 2;
    const door = doors.find((d) => d.placeId && d.placeId === b.placeId);
    const refX = door ? door.x : b.x;
    const refZ = door ? door.z : b.z + hd + 1;
    const faces = [
      { d: Math.hypot(refX - (b.x - hw), refZ - b.z), mx: b.x - hw - 0.14, mz: b.z + Math.min(hd - 0.6, 1.2), turns: 3 },
      { d: Math.hypot(refX - (b.x + hw), refZ - b.z), mx: b.x + hw + 0.14, mz: b.z + Math.min(hd - 0.6, 1.2), turns: 1 },
      { d: Math.hypot(refX - b.x, refZ - (b.z - hd)), mx: b.x - Math.min(hw - 0.6, 1.3), mz: b.z - hd - 0.14, turns: 2 },
      { d: Math.hypot(refX - b.x, refZ - (b.z + hd)), mx: b.x - Math.min(hw - 0.6, 1.3), mz: b.z + hd + 0.14, turns: 0 },
    ];
    const best = faces.reduce((a, c) => (c.d < a.d ? c : a));
    if (door && Math.hypot(best.mx - door.x, best.mz - door.z) < 0.85) continue;
    metered.add(b.id);
    out.push(gasObject(`${key}:gas-meter:${b.id}`, 'gas-meter', best.mx, b.y, best.mz, best.turns, false, era === 'coal-gas'));
    valves.push({
      id: b.placeId ?? district,
      kind: 'building',
      x: best.mx,
      z: best.mz,
      district,
      ...(b.placeId ? { placeId: b.placeId } : {}),
      label: b.label ? `${b.label} gas meter` : 'Building gas meter',
    });
  }

  return { objects: out, valves };
}

/** Digest of gas state visible on a chunk so chunks only rebuild when gas lamps or leaks change. */
export function gasLook(world: World, c: OutdoorChunk): string {
  if (!c.district) return '';
  const cut = gasCutIn(world, c.district);
  const leak = gasLeakIn(world, c.district);
  const shut = isGasShutOff(world, c.district);
  return [cut ? (cut.gone ? 'gone' : 'cut') : '', leak ? `leak:${leak.id}:${leak.shutOff ? 'off' : 'on'}` : '', shut ? 'shut' : ''].join('|');
}

/** Apply active gas leak hazard markers and extinguish gas lamps when district gas is off. */
export function asGassed(world: World, c: OutdoorChunk): OutdoorChunk {
  if (!gasLook(world, c).replace(/\|/g, '')) return c;
  const district = c.district!;
  const lit = gasLampLit(world, district);
  const leak = gasLeakIn(world, district);
  const valve = c.gasValves?.find((v) => v.kind === 'street');

  const objects = c.objects.map((o): OutdoorObject => {
    if (o.kind === 'gas-lamp' && !lit) {
      return {
        ...o,
        id: `${o.id}!out`,
        unlit: true,
        parts: o.parts.map((p) => (p.glow ? { ...p, glow: false, c: '#5b564b' } : p)),
      };
    }
    return o;
  });

  if (leak && valve) {
    const markerParts = gasLeakMarkerParts(!!leak.shutOff || isGasShutOff(world, district));
    objects.push({
      id: `${c.key}:gas-leak:${leak.id}`,
      kind: 'gas-valve',
      x: valve.x,
      y: 0,
      z: valve.z,
      w: 2.2,
      d: 1.4,
      h: 1.4,
      parts: markerParts,
      solid: false,
    });
  }

  return { ...c, objects };
}
