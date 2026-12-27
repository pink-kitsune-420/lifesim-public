// Procedural Era Railways, Station Depots, and Articulated Multi-Car Trains.
// Pure TS, deterministic, zero game.rng mutation. Uses true upright `{ s: 'ball' }` spoked wheels facing +X.

import { CHUNK_METRES } from '@lifesim/bundled';
import { box, cyl, type PropPart } from './prop-parts';

export type RailEra = 'industrial' | 'steampunk' | 'vintage' | 'modern' | 'solarpunk' | 'arcane';

/** East-west rail corridor offset inside a curated chunk (clear of main central avenue at z = oz + 96). */
export const RAIL_CORRIDOR_Z_OFFSET = 18;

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
  return [
    { s: 'ball', x, y: 0, z, w: diam, h: diam, d: 0.14, c: rimColor },
    { s: 'ball', x, y: r * 0.16, z, w: diam * 0.72, h: diam * 0.72, d: 0.16, c: spokeColor },
    { s: 'ball', x, y: r * 0.36, z, w: diam * 0.26, h: diam * 0.26, d: 0.18, c: hubColor },
  ];
}

/** East-west gravel (or green sedum) ballast bed, timber/stone sleepers, and twin parallel rails. */
export function buildRailTrackSlabs(ox: number, oz: number, era: RailEra): PropPart[] {
  const railZ = oz + RAIL_CORRIDOR_Z_OFFSET;
  const cx = ox + CHUNK_METRES / 2;
  const bedColor = era === 'solarpunk' ? '#4d8c4a' : era === 'arcane' ? '#a6a0b4' : '#736d65';
  const tieColor = era === 'arcane' ? '#d9d4c7' : era === 'solarpunk' ? '#8c6239' : '#4a3525';
  const railColor = era === 'steampunk' ? '#d97706' : era === 'arcane' ? '#38bdf8' : era === 'industrial' ? '#71717a' : '#cbd5e1';
  const parts: PropPart[] = [
    box(cx, 0.008, railZ, CHUNK_METRES, 0.025, 3.8, bedColor),
    box(cx, 0.06, railZ - 0.78, CHUNK_METRES, 0.09, 0.12, railColor, era === 'arcane'),
    box(cx, 0.06, railZ + 0.78, CHUNK_METRES, 0.09, 0.12, railColor, era === 'arcane'),
  ];
  for (let x = ox + 1.2; x < ox + CHUNK_METRES; x += 2.2) {
    parts.push(box(x, 0.024, railZ, 0.28, 0.04, 2.35, tieColor));
  }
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

/** Articulated multi-car train consist facing +X along the rails. */
export function buildTrainConsistParts(era: RailEra): PropPart[] {
  const parts: PropPart[] = [];
  if (era === 'industrial' || era === 'steampunk') {
    const steampunk = era === 'steampunk';
    const boiler = steampunk ? '#b45309' : '#18181b';
    const trim = steampunk ? '#f59e0b' : '#b91c1c';
    const coach = steampunk ? '#7c3f2c' : '#5c3a21';
    // Locomotive (x: +6.5 .. +12.5)
    for (const wx of [7.6, 9.4, 11.2]) {
      for (const wz of [-0.82, 0.82]) parts.push(...railWheelX(wx, wz, wx === 11.2 ? 0.82 : 1.12, '#1f232a', trim, '#d97706'));
    }
    parts.push(
      box(9.5, 0.65, 0, 5.8, 0.32, 2.1, '#27272a'),
      box(10.2, 0.97, 0, 3.8, 1.45, 1.55, boiler),
      box(12.25, 0.5, 0, 0.65, 0.72, 1.9, trim), // cowcatcher
      cyl(11.35, 2.38, 0, 0.28, 1.15, trim, 1.25), // tall flared chimney
      cyl(9.7, 2.4, 0, 0.36, 0.58, steampunk ? '#f59e0b' : '#d97706', 0.4), // steam dome
      box(7.4, 0.97, 0, 1.95, 2.15, 2.05, coach), // engineer cab
      box(7.4, 3.1, 0, 2.18, 0.16, 2.24, '#27272a'),
      box(12.15, 1.65, 0, 0.16, 0.36, 0.36, '#fde68a', true), // headlamp
    );
    // Coal tender (x: +2.0 .. +5.8)
    for (const wx of [2.9, 4.9]) {
      for (const wz of [-0.82, 0.82]) parts.push(...railWheelX(wx, wz, 0.78, '#1f232a', '#44403c', trim));
    }
    parts.push(
      box(3.9, 0.55, 0, 3.6, 0.28, 2.0, '#27272a'),
      box(3.9, 0.83, 0, 3.4, 1.15, 1.92, '#27272a'),
      box(3.9, 1.98, 0, 2.9, 0.32, 1.6, '#09090b'),
    );
    // Two passenger coaches (x: -12.5 .. +1.0)
    for (const cx of [-2.4, -9.2]) {
      for (const wx of [cx - 1.9, cx + 1.9]) {
        for (const wz of [-0.82, 0.82]) parts.push(...railWheelX(wx, wz, 0.76, '#1f232a', '#44403c', '#d97706'));
      }
      parts.push(
        box(cx, 0.55, 0, 5.8, 0.26, 2.05, '#27272a'),
        box(cx, 0.81, 0, 5.6, 1.85, 2.02, coach),
        box(cx, 1.48, 0, 4.8, 0.58, 2.08, '#fde68a', true), // glowing windows band
        box(cx, 2.66, 0, 5.8, 0.22, 2.16, '#27272a'),
      );
    }
    return parts;
  }

  if (era === 'solarpunk') {
    // Sleek 3-car white-and-emerald light rail with rooftop PV solar panels on every car
    for (const cx of [-6.8, 0, 6.8]) {
      for (const wx of [cx - 1.8, cx + 1.8]) {
        for (const wz of [-0.82, 0.82]) parts.push(...railWheelX(wx, wz, 0.62, '#1e293b', '#94a3b8', '#10b981'));
      }
      parts.push(
        box(cx, 0.42, 0, 6.2, 0.24, 2.1, '#064e3b'),
        box(cx, 0.66, 0, 6.0, 1.82, 2.14, '#f0fdf4'),
        box(cx, 0.72, 0, 6.04, 0.28, 2.18, '#10b981'),
        box(cx, 1.25, 0, 5.2, 0.82, 2.2, '#99f6e4'),
        box(cx, 2.48, 0, 5.9, 0.14, 2.0, '#e2e8f0'),
        box(cx, 2.62, 0, 5.4, 0.08, 1.72, '#1e3a5f'), // rooftop PV solar panel
      );
    }
    parts.push(box(9.85, 1.25, 0, 0.22, 0.45, 1.65, '#34d399', true));
    return parts;
  }

  if (era === 'arcane') {
    // Gilded dressed-ashlar & royal-indigo ley-rail train with glowing cyan crystal prow
    for (const cx of [-6.8, 0, 6.8]) {
      parts.push(
        box(cx, 0.34, 0, 6.0, 0.26, 1.9, '#38bdf8', true),
        box(cx, 0.6, 0, 5.9, 1.85, 2.08, cx === 6.8 ? '#312e81' : '#d9d4c7'),
        box(cx, 0.65, 0, 5.96, 0.22, 2.14, '#ca8a04'),
        box(cx, 1.32, 0, 4.9, 0.66, 2.12, '#67e8f9', true),
        box(cx, 2.45, 0, 5.8, 0.2, 2.12, '#ca8a04'),
      );
    }
    parts.push(cyl(10.0, 1.1, 0, 0.52, 0.9, '#38bdf8', 0.2));
    return parts;
  }

  // vintage & modern commuter rail consist
  const body = era === 'vintage' ? '#7f1d1d' : '#e2e8f0';
  const stripe = era === 'vintage' ? '#eab308' : '#0284c7';
  for (const cx of [-6.8, 0, 6.8]) {
    for (const wx of [cx - 1.8, cx + 1.8]) {
      for (const wz of [-0.82, 0.82]) parts.push(...railWheelX(wx, wz, 0.72, '#1e293b', '#64748b', '#cbd5e1'));
    }
    parts.push(
      box(cx, 0.5, 0, 6.1, 0.26, 2.1, '#1e293b'),
      box(cx, 0.76, 0, 5.95, 1.92, 2.12, body),
      box(cx, 0.88, 0, 6.0, 0.26, 2.16, stripe),
      box(cx, 1.45, 0, 5.1, 0.64, 2.16, '#fde68a', true),
      box(cx, 2.68, 0, 6.0, 0.18, 2.1, '#334155'),
    );
  }
  parts.push(box(9.88, 1.4, 0, 0.18, 0.36, 0.8, '#fef08a', true));
  return parts;
}
