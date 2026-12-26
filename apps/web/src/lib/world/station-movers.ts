import { chimneySmokeActive, gridsOf, outputOf, powerOf, windOver, type StationDef } from '@lifesim/bundled';
import type { World } from '@lifesim/engine';
import type { OpenWorld } from './open-world';
import { TURBINE, turbineBlades } from './power-props';
import type { PropPart } from './prop-parts';
import type { StreetMover } from './street-traffic';

// What moves at a power station: the blades of the turbines, and what comes out of the chimneys and the cooling towers.
// It goes by what the station gives at the moment, so one that has stopped stands still.

const SEEN = 230;
const PUFFS = 7;
/** Seconds from the top of a chimney until the last of it is gone. */
const LASTS = 26;
const STILL = turbineBlades(0).map((p) => ({ ...p, y: p.y - TURBINE.hub }));
const FROM: Partial<Record<string, { up: number; out: number; c: string; model: string }>> = {
  chimney: { up: 40, out: 2.4, c: '#a9a7a4', model: 'smoke' },
  'cooling-tower': { up: 30, out: 9, c: '#f1f4f5', model: 'steam' },
};
const puff = (r: number, c: string): PropPart => ({ s: 'ball', x: 0, y: -r / 2, z: 0, w: r, h: r, d: r, c });

export function stationMovers(world: World, open: OpenWorld, x: number, z: number, seconds: number): StreetMover[] {
  const out: StreetMover[] = [];
  let stations: Map<string, StationDef> | null = null;
  const wind = Math.min(1.2, windOver(world));
  for (const c of open.built()) {
    if (!c.works) continue;
    stations ??= new Map(gridsOf(world).flatMap((g) => (g.dead ? [] : g.stations.map((s) => [s.id, s] as const))));
    const station = stations.get(c.works);
    const gives = station && !powerOf(world).faults[station.id] ? outputOf(world, station) / station.mw : 0;
    for (const o of c.objects) {
      const from = FROM[o.kind];
      if ((o.kind !== 'wind-turbine' && !from) || Math.abs(o.x - x) > SEEN || Math.abs(o.z - z) > SEEN) continue;
      if (!from) {
        // Each a little out of step with the next.
        const roll = (gives > 0.02 ? seconds * (0.5 + 1.1 * Math.min(1, gives)) : 0) + o.x * 0.7 + o.z * 0.31;
        out.push({
          id: `blades:${o.id}`,
          model: 'turbine-blades',
          x: o.x,
          y: o.y,
          z: o.z,
          yawRad: 0,
          w: TURBINE.blade * 2,
          d: 4,
          h: TURBINE.hub + TURBINE.blade,
          parts: turbineBlades(roll),
          roll: { turn: roll, up: TURBINE.hub, still: STILL },
        });
        continue;
      }
      if (gives <= 0.02) continue;
      for (let i = 0; i < PUFFS; i++) {
        const k = (seconds / LASTS + i / PUFFS + (Math.abs(o.x) % 1)) % 1;
        const size = (from.out + k * from.out * (from.out > 5 ? 1.1 : 3.2)) * Math.min(1, k * 9 + 0.35) * Math.min(1, (1 - k) / 0.28);
        if (size < 0.2) continue;
        const drift = k ** 1.6 * (7 + 26 * wind);
        out.push({
          id: `puff:${o.id}:${i}`,
          model: `puff:${from.model}`,
          x: o.x + drift,
          y: o.y + from.up + k * (24 - 9 * wind),
          z: o.z + Math.sin(i * 2.1) * k * 2,
          yawRad: 0,
          w: size,
          d: size,
          h: size,
          parts: [puff(size, from.c)],
          roll: { turn: 0, up: 0, still: [puff(1, from.c)], size },
        });
      }
    }
  }
  return out;
}

const CHIMNEY_SEEN = 95;
const CHIMNEY_PUFFS = 4;
const CHIMNEY_LASTS = 14;
/** Gentle drifting woodsmoke rising from active residential and modular-house chimneys, bending with the wind. */
export function chimneyMovers(world: World, open: OpenWorld, x: number, z: number, seconds: number): StreetMover[] {
  const out: StreetMover[] = [];
  const wind = Math.min(1.2, windOver(world));
  for (const c of open.near(x, z, CHIMNEY_SEEN)) {
    for (const ch of c.chimneys ?? []) {
      if (Math.hypot(ch.x - x, ch.z - z) > CHIMNEY_SEEN) continue;
      if (!chimneySmokeActive(world, ch.placeId)) continue;
      const phase = Math.abs(ch.x * 0.13 + ch.z * 0.07) % 1;
      for (let i = 0; i < CHIMNEY_PUFFS; i++) {
        const k = (seconds / CHIMNEY_LASTS + i / CHIMNEY_PUFFS + phase) % 1;
        const size = (0.34 + k * 1.15) * Math.min(1, k * 6 + 0.35) * Math.min(1, (1 - k) / 0.28);
        if (size < 0.12) continue;
        const drift = k ** 1.45 * (1.4 + 4.8 * wind);
        out.push({
          id: `chsmoke:${Math.round(ch.x * 10)}:${Math.round(ch.z * 10)}:${i}`,
          model: 'puff:smoke',
          x: ch.x + drift,
          y: ch.y + k * (5.2 - 1.4 * wind),
          z: ch.z + Math.sin(i * 1.9 + phase * 6) * k * 0.55,
          yawRad: 0,
          w: size,
          d: size,
          h: size,
          parts: [puff(size, '#cfd4d8')],
          roll: { turn: 0, up: 0, still: [puff(1, '#cfd4d8')], size },
        });
      }
    }
  }
  return out;
}
