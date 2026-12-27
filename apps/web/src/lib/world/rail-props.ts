// Procedural Era Railways, Station Depots, and Articulated Multi-Car Trains.
// Pure TS, deterministic, zero game.rng mutation. Uses true upright `{ s: 'ball' }` spoked wheels facing +X.

import { CHUNK_METRES } from '@lifesim/bundled';
import { box, cyl, type PropPart } from './prop-parts';

export type RailEra = 'industrial' | 'steampunk' | 'vintage' | 'modern' | 'solarpunk' | 'arcane';

/** East-west rail corridor offset inside a curated chunk (clear of main central avenue at z = oz + 96). */
export const RAIL_CORRIDOR_Z_OFFSET = 18;

/** How far north of the track the middle of the depot stands, so its canopy, sign and platform clear a passing train. */
export const RAIL_DEPOT_SETBACK = 5.4;

/** Return the railway era matching a chunk's WorldKit and techAge, or null when no railway belongs there. */
export function railEraForKit(kit?: string | null, techAge?: string | null): RailEra | null {
  if (!kit) return techAge === 'digital' ? 'vintage' : 'modern';
  if (
    kit === 'primitive' ||
    kit === 'medieval' ||
    kit === 'ruined' ||
    kit === 'station' ||
    kit === 'otherworld' ||
    kit === 'lunar' ||
    kit === 'martian' ||
    kit === 'fey'
  ) {
    return null;
  }
  if (kit === 'industrial') return techAge === 'electric' ? 'vintage' : 'industrial';
  if (kit === 'steampunk') return 'steampunk';
  if (kit === 'solarpunk') return 'solarpunk';
  if (kit === 'arcane') return 'arcane';
  return 'modern';
}

/** True upright rail wheel aligned along the X axis (rolls along rails running east-west). */
function railWheelX(x: number, z: number, diam: number, rimColor: string, spokeColor: string, hubColor: string): PropPart[] {
  const r = diam / 2;
  const side = Math.sign(z) || 1;
  return [
    { s: 'ball', x, y: 0, z, w: diam, h: diam, d: 0.12, c: rimColor },
    { s: 'ball', x, y: r * 0.16, z: z + side * 0.02, w: diam * 0.72, h: diam * 0.72, d: 0.09, c: spokeColor },
    { s: 'ball', x, y: r * 0.36, z: z + side * 0.04, w: diam * 0.26, h: diam * 0.26, d: 0.06, c: hubColor },
  ];
}

/** Flush twin exterior side strips (stripe or window band) clear of body box faces to prevent Z-fighting. */
function twinSideBand(x: number, y: number, bodyD: number, w: number, h: number, c: string, glow?: boolean, out = 0.02): PropPart[] {
  const zOff = bodyD / 2 + out / 2 + 0.005;
  return [box(x, y, zOff, w, h, out, c, glow), box(x, y, -zOff, w, h, out, c, glow)];
}

/** East-west gravel (or green sedum) ballast bed, timber/stone sleepers, and twin parallel rails (rails emitted last, strictly on top). */
export function buildRailTrackSlabs(ox: number, oz: number, era: RailEra): PropPart[] {
  const railZ = oz + RAIL_CORRIDOR_Z_OFFSET;
  const cx = ox + CHUNK_METRES / 2;
  const bedColor = era === 'solarpunk' ? '#4d8c4a' : era === 'arcane' ? '#a6a0b4' : '#736d65';
  const tieColor = era === 'arcane' ? '#d9d4c7' : era === 'solarpunk' ? '#8c6239' : '#4a3525';
  const railColor = era === 'steampunk' ? '#d97706' : era === 'arcane' ? '#38bdf8' : era === 'industrial' ? '#71717a' : '#cbd5e1';
  const parts: PropPart[] = [box(cx, 0.006, railZ, CHUNK_METRES, 0.02, 3.8, bedColor)];
  for (let x = ox + 1.2; x < ox + CHUNK_METRES; x += 2.2) {
    parts.push(box(x, 0.022, railZ, 0.28, 0.038, 2.35, tieColor));
  }
  parts.push(box(cx, 0.062, railZ - 0.78, CHUNK_METRES, 0.09, 0.12, railColor, era === 'arcane'));
  parts.push(box(cx, 0.062, railZ + 0.78, CHUNK_METRES, 0.09, 0.12, railColor, era === 'arcane'));
  return parts;
}

/** Shared era palette for rail depot canopies, aprons, and waiting benches. */
export function railDepotPalette(era: RailEra): { platC: string; roofC: string; postC: string; glowC: string; benchC: string } {
  return {
    platC:
      era === 'industrial' ? '#695f56' : era === 'steampunk' ? '#6b4735' : era === 'solarpunk' ? '#cbd5c0' : era === 'arcane' ? '#d9d4c7' : '#94a3b8',
    roofC:
      era === 'industrial' ? '#2f2926' : era === 'steampunk' ? '#4d8b7b' : era === 'solarpunk' ? '#1e3a5f' : era === 'arcane' ? '#312e81' : '#334155',
    postC: era === 'steampunk' ? '#b45309' : era === 'solarpunk' ? '#92623a' : era === 'arcane' ? '#ca8a04' : '#3f3f46',
    glowC: era === 'solarpunk' ? '#34d399' : era === 'arcane' ? '#38bdf8' : '#fde68a',
    benchC: era === 'solarpunk' ? '#b48352' : '#5c4028',
  };
}

/** Shared platform apron, lantern beacon, and era roof trim paired with the composable `rail-depot` canopy. */
export function buildRailDepotCanopyAccents(era: RailEra, w = 11.2, d = 5.4): PropPart[] {
  const { platC, postC, glowC } = railDepotPalette(era);
  const apronZ = d / 2 + 0.6;
  const parts: PropPart[] = [
    box(0, 0, apronZ, w + 0.6, 0.24, 1.3, platC),
    cyl(w * 0.44, 0.24, apronZ + 0.25, 0.14, 2.4, postC, 0.8),
    cyl(w * 0.44, 2.6, apronZ + 0.25, 0.24, 0.34, glowC, 0.9, true),
  ];
  if (era === 'solarpunk') {
    parts.push(box(0, 3.62, 0.9, w * 0.8, 0.08, 1.6, '#1e3a5f'));
  } else if (era === 'arcane') {
    parts.push(cyl(0, 3.65, 0.9, 0.35, 1.35, '#38bdf8', 0.2, true));
  } else if (era === 'steampunk') {
    parts.push(cyl(0, 3.65, 0.9, 0.88, 0.95, '#d97706', 0.35));
  }
  return parts;
}

/** Era-matched railway station platform & shelter canopy standing beside the north rail edge. */
export function buildRailDepotParts(era: RailEra): PropPart[] {
  const { platC, roofC, postC, glowC, benchC } = railDepotPalette(era);
  const parts: PropPart[] = [
    // Raised platform
    box(0, 0, 0, 10.6, 0.56, 3.0, platC),
    // Back awning posts & canopy roof
    box(-4.2, 0.56, -0.95, 0.22, 2.55, 0.22, postC),
    box(0, 0.56, -0.95, 0.22, 2.55, 0.22, postC),
    box(4.2, 0.56, -0.95, 0.22, 2.55, 0.22, postC),
    box(0, 3.1, -0.25, 10.2, 0.22, 2.65, roofC),
    // Waiting bench + glowing station lantern / clock beacon
    box(-1.6, 0.56, -0.55, 2.2, 0.45, 0.55, benchC),
    box(2.2, 0.56, -0.55, 2.2, 0.45, 0.55, benchC),
    cyl(4.6, 0.56, 0.85, 0.14, 2.5, postC, 0.8),
    cyl(4.6, 3.0, 0.85, 0.24, 0.36, glowC, 0.9),
  ];
  if (era === 'solarpunk') {
    // Solar panel trim along depot shelter roof
    parts.push(box(0, 3.32, -0.25, 9.4, 0.08, 2.2, '#1e3a5f'));
    parts.push(box(-4.2, 0.56, -1.08, 0.7, 2.3, 0.16, '#2d7a42'));
  } else if (era === 'arcane') {
    parts.push(cyl(0, 3.32, -0.25, 0.35, 1.35, '#38bdf8', 0.2));
  } else if (era === 'steampunk') {
    parts.push(cyl(0, 3.32, -0.25, 0.9, 0.95, '#d97706', 0.35));
  }
  return parts;
}

export interface TrainCarSpec {
  carId: string;
  offsetX: number;
  w: number;
  d: number;
  h: number;
  parts: PropPart[];
}

/** Articulated per-car train definitions centered at local x = 0 with flush non-intersecting wheels, chassis, stripes, and windows. */
export function buildTrainCarSpecs(era: RailEra): TrainCarSpec[] {
  const wheelZ = 0.88;
  const frameD = 1.64;
  if (era === 'industrial' || era === 'steampunk') {
    const steampunk = era === 'steampunk';
    const boiler = steampunk ? '#b45309' : '#18181b';
    const trim = steampunk ? '#f59e0b' : '#b91c1c';
    const coach = steampunk ? '#7c3f2c' : '#5c3a21';
    const loco: PropPart[] = [];
    for (const wx of [-1.9, -0.1, 1.7]) {
      for (const wz of [-wheelZ, wheelZ]) loco.push(...railWheelX(wx, wz, wx === 1.7 ? 0.82 : 1.06, '#1f232a', trim, '#d97706'));
    }
    loco.push(
      box(0, 0.68, 0, 5.8, 0.26, frameD, '#27272a'),
      box(0.7, 0.94, 0, 3.8, 1.44, 1.55, boiler),
      box(2.75, 0.5, 0, 0.65, 0.66, 1.82, trim),
      cyl(1.85, 2.36, 0, 0.28, 1.15, trim, 1.25),
      cyl(0.2, 2.38, 0, 0.36, 0.56, steampunk ? '#f59e0b' : '#d97706', 0.4),
      box(-2.1, 0.94, 0, 1.95, 2.15, 2.04, coach),
      box(-2.1, 3.09, 0, 2.18, 0.16, 2.22, '#27272a'),
      box(2.65, 1.62, 0, 0.14, 0.36, 0.36, '#fde68a', true),
    );
    const tender: PropPart[] = [];
    for (const wx of [-1.0, 1.0]) {
      for (const wz of [-wheelZ, wheelZ]) tender.push(...railWheelX(wx, wz, 0.72, '#1f232a', '#44403c', trim));
    }
    tender.push(
      box(0, 0.52, 0, 3.6, 0.24, frameD, '#27272a'),
      box(0, 0.76, 0, 3.4, 1.2, 1.96, '#27272a'),
      box(0, 1.96, 0, 2.9, 0.32, 1.6, '#09090b'),
    );
    const makeCoach = (carId: string, offsetX: number): TrainCarSpec => {
      const parts: PropPart[] = [];
      for (const wx of [-1.9, 1.9]) {
        for (const wz of [-wheelZ, wheelZ]) parts.push(...railWheelX(wx, wz, 0.7, '#1f232a', '#44403c', '#d97706'));
      }
      parts.push(
        box(0, 0.52, 0, 5.8, 0.24, frameD, '#27272a'),
        box(0, 0.76, 0, 5.6, 1.88, 2.04, coach),
        ...twinSideBand(0, 1.46, 2.04, 4.8, 0.58, '#fde68a', true, 0.03),
        box(0, 2.64, 0, 5.8, 0.22, 2.16, '#27272a'),
      );
      return { carId, offsetX, w: 5.8, d: 2.2, h: 2.9, parts };
    };
    return [
      { carId: 'loco', offsetX: 9.5, w: 6.2, d: 2.24, h: 3.55, parts: loco },
      { carId: 'tender', offsetX: 3.9, w: 3.6, d: 2.04, h: 2.3, parts: tender },
      makeCoach('coach-1', -2.4),
      makeCoach('coach-2', -9.2),
    ];
  }

  if (era === 'solarpunk') {
    const makeSolar = (carId: string, offsetX: number, lead: boolean): TrainCarSpec => {
      const parts: PropPart[] = [];
      for (const wx of [-1.8, 1.8]) {
        for (const wz of [-wheelZ, wheelZ]) parts.push(...railWheelX(wx, wz, 0.6, '#1e293b', '#94a3b8', '#10b981'));
      }
      parts.push(
        box(0, 0.44, 0, 6.2, 0.22, frameD, '#064e3b'),
        box(0, 0.66, 0, 6.0, 1.82, 2.04, '#f0fdf4'),
        ...twinSideBand(0, 0.74, 2.04, 5.96, 0.26, '#10b981', false, 0.03),
        ...twinSideBand(0, 1.25, 2.04, 5.2, 0.82, '#99f6e4', false, 0.03),
        box(0, 2.48, 0, 5.9, 0.14, 2.0, '#e2e8f0'),
        box(0, 2.62, 0, 5.4, 0.08, 1.72, '#1e3a5f'),
      );
      if (lead) parts.push(box(3.04, 1.25, 0, 0.16, 0.45, 1.65, '#34d399', true));
      return { carId, offsetX, w: 6.2, d: 2.16, h: 2.75, parts };
    };
    return [makeSolar('car-rear', -6.8, false), makeSolar('car-mid', 0, false), makeSolar('car-front', 6.8, true)];
  }

  if (era === 'arcane') {
    const makeArcane = (carId: string, offsetX: number, lead: boolean): TrainCarSpec => {
      const parts: PropPart[] = [
        box(0, 0.34, 0, 6.0, 0.26, frameD, '#38bdf8', true),
        box(0, 0.6, 0, 5.9, 1.85, 2.04, lead ? '#312e81' : '#d9d4c7'),
        ...twinSideBand(0, 0.65, 2.04, 5.86, 0.22, '#ca8a04', false, 0.03),
        ...twinSideBand(0, 1.32, 2.04, 4.9, 0.66, '#67e8f9', true, 0.03),
        box(0, 2.45, 0, 5.8, 0.2, 2.12, '#ca8a04'),
      ];
      if (lead) parts.push(cyl(3.2, 1.1, 0, 0.52, 0.9, '#38bdf8', 0.2));
      return { carId, offsetX, w: 6.2, d: 2.16, h: 2.7, parts };
    };
    return [makeArcane('car-rear', -6.8, false), makeArcane('car-mid', 0, false), makeArcane('car-front', 6.8, true)];
  }

  // vintage & modern commuter rail consist
  const body = era === 'vintage' ? '#7f1d1d' : '#e2e8f0';
  const stripe = era === 'vintage' ? '#eab308' : '#0284c7';
  const makeCommuter = (carId: string, offsetX: number, lead: boolean): TrainCarSpec => {
    const parts: PropPart[] = [];
    for (const wx of [-1.8, 1.8]) {
      for (const wz of [-wheelZ, wheelZ]) parts.push(...railWheelX(wx, wz, 0.68, '#1e293b', '#64748b', '#cbd5e1'));
    }
    parts.push(
      box(0, 0.48, 0, 6.1, 0.24, frameD, '#1e293b'),
      box(0, 0.72, 0, 5.95, 1.94, 2.04, body),
      ...twinSideBand(0, 0.86, 2.04, 5.9, 0.24, stripe, false, 0.03),
      ...twinSideBand(0, 1.46, 2.04, 5.1, 0.64, '#fde68a', true, 0.03),
      box(0, 2.66, 0, 6.0, 0.18, 2.1, '#334155'),
    );
    if (lead) parts.push(box(3.04, 1.4, 0, 0.16, 0.36, 0.8, '#fef08a', true));
    return { carId, offsetX, w: 6.1, d: 2.16, h: 2.9, parts };
  };
  return [makeCommuter('car-rear', -6.8, false), makeCommuter('car-mid', 0, false), makeCommuter('car-front', 6.8, true)];
}

/** Articulated multi-car train consist facing +X along the rails (flattened backward-compatible wrapper). */
export function buildTrainConsistParts(era: RailEra): PropPart[] {
  return buildTrainCarSpecs(era).flatMap((car) => car.parts.map((p) => ({ ...p, x: p.x + car.offsetX })));
}
