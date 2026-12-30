import { chimneySmokeActive, gridsOf, outputOf, powerOf, windOver, type StationDef } from '@lifesim/bundled';
import type { World } from '@lifesim/engine';
import { BRIGADE_SPRAY_COLOR } from './hazard-props';
import { WORKSHOP_SPARK_COLOR } from './garage-props';
import { launchAnim } from './launch-anim.svelte';
import type { OpenWorld, OutdoorObject } from './open-world';
import { TURBINE, turbineBlades } from './power-props';
import type { PropPart } from './prop-parts';
import { rocketFlightPlumeParts, rocketVehicleParts } from './rocket-props';
import { buildTrainCarSpecs, type TrainCarSpec } from './rail-props';
import type { StreetMover } from './street-traffic';

// What moves at a power station: the blades of the turbines, and what comes out of the chimneys and the cooling towers.
// It goes by what the station gives at the moment, so one that has stopped stands still.

const SEEN = 230;
const PUFFS = 7;
/** Seconds from the top of a chimney until the last of it is gone. */
const LASTS = 26;
const STILL = turbineBlades(0).map((p) => ({ ...p, y: p.y - TURBINE.hub }));
const FROM: Partial<Record<string, { up: number; out: number; c: string; model: string }>> = {
  chimney: { up: 40.5, out: 2.4, c: '#a9a7a4', model: 'smoke' },
  'cooling-tower': { up: 30.6, out: 9, c: '#f1f4f5', model: 'steam' },
};
const puff = (r: number, c: string): PropPart => ({ s: 'ball', x: 0, y: -r / 2, z: 0, w: r, h: r, d: r, c, smoke: true });
/** One puff as it billows: a few round lumps in one another. */
const billow = (c: string): PropPart[] =>
  (
    [
      [0, 0, 0, 1.15],
      [-0.27, 0.12, 0.08, 0.8],
      [0.25, -0.1, 0.14, 0.86],
      [0.1, 0.24, -0.1, 0.74],
    ] as const
  ).map(([x, y, z, r]) => ({ ...puff(r, c), x, y: y - r / 2, z }));
/** Thin at the mouth of the chimney for a moment, and thinning out all the way after that. */
const left = (k: number): number => Math.min(1, k * 12 + 0.4) * (1 - k) ** 0.8;

const TRAIN_CAR_CACHE = new Map<string, TrainCarSpec[]>();
const RAIL_CYCLE_S = 42;
const RAIL_STOP_S = 5;

function railMovers(open: OpenWorld, x: number, z: number, seconds: number): StreetMover[] {
  const out: StreetMover[] = [];
  for (const c of open.built()) {
    const rc = c.railCorridor;
    if (!rc) continue;
    const t = seconds % RAIL_CYCLE_S;
    const startX = rc.ox - 24;
    const endX = rc.ox + 192 + 24;
    const midX = rc.depotX;
    const legS = (RAIL_CYCLE_S - RAIL_STOP_S) / 2;
    let tx = midX;
    if (t < legS) {
      const u = t / legS;
      tx = startX + (midX - startX) * (1 - (1 - u) * (1 - u));
    } else if (t < legS + RAIL_STOP_S) {
      tx = midX;
    } else {
      const u = (t - legS - RAIL_STOP_S) / legS;
      tx = midX + (endX - midX) * (u * u);
    }
    if (Math.hypot(tx - x, rc.z - z) > SEEN) continue;
    let cars = TRAIN_CAR_CACHE.get(rc.era);
    if (!cars) TRAIN_CAR_CACHE.set(rc.era, (cars = buildTrainCarSpecs(rc.era)));
    for (const car of cars) {
      const cx = tx + car.offsetX;
      out.push({
        id: `train:${c.key}:${car.carId}`,
        model: `train:${rc.era}:${car.carId}`,
        x: cx,
        y: open.groundAt(cx, rc.z),
        z: rc.z,
        yawRad: 0,
        w: car.w,
        d: car.d,
        h: car.h,
        parts: car.parts,
      });
    }
    // Rising white steam puffs above the locomotive chimney for industrial & steampunk trains
    if (rc.era === 'industrial' || rc.era === 'steampunk') {
      const stackX = tx + 11.35;
      const baseY = open.groundAt(stackX, rc.z);
      for (let i = 0; i < 4; i++) {
        const k = (seconds * 0.55 + i / 4) % 1;
        const whole = 0.42 + k * 1.45;
        const size = whole * Math.min(1, k * 6 + 0.35) * Math.min(1, (1 - k) / 0.25);
        out.push({
          id: `train-steam:${c.key}:${i}`,
          model: 'puff:steam',
          x: stackX - k * 4.5,
          y: baseY + 3.6 + k * 4.8,
          z: rc.z + Math.sin(i * 2.1 + seconds) * k * 0.45,
          yawRad: 0,
          w: size,
          d: size,
          h: size,
          parts: [puff(size, '#f1f4f5')],
          roll: { turn: 0, up: 0, still: billow('#f1f4f5'), size: whole, fade: left(k) },
        });
      }
    }
  }
  return out;
}

export function stationMovers(world: World, open: OpenWorld, x: number, z: number, seconds: number): StreetMover[] {
  const out: StreetMover[] = [...railMovers(open, x, z, seconds)];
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
        const whole = from.out + k * from.out * (from.out > 5 ? 1.1 : 3.2);
        const size = whole * Math.min(1, k * 9 + 0.35) * Math.min(1, (1 - k) / 0.28);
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
          roll: { turn: 0, up: 0, still: billow(from.c), size: whole, fade: left(k) },
        });
      }
    }
  }
  return out;
}

const CHIMNEY_SEEN = 95;
const CHIMNEY_PUFFS = 7;
const CHIMNEY_LASTS = 14;
/** The building somebody is in: whether a spot belongs to it. Seen from indoors its roof is off, and what smokes up there with it. */
export function roofOver(open: OpenWorld, x: number, z: number): ((at: { x: number; z: number }, slack: number) => boolean) | null {
  const of = (o: OutdoorObject, at: { x: number; z: number }, slack: number) =>
    Math.abs(at.x - o.x) < o.w / 2 + slack && Math.abs(at.z - o.z) < o.d / 2 + slack;
  for (const c of open.near(x, z, 1)) {
    const o = c.objects.find((b) => b.kind === 'building' && of(b, { x, z }, 0));
    if (o) return (at, slack) => of(o, at, slack);
  }
  return null;
}
/** Gentle drifting woodsmoke rising from active residential and modular-house chimneys, bending with the wind. */
export function chimneyMovers(world: World, open: OpenWorld, x: number, z: number, seconds: number): StreetMover[] {
  const out: StreetMover[] = [];
  const wind = Math.min(1.2, windOver(world));
  const mine = roofOver(open, x, z);
  for (const c of open.near(x, z, CHIMNEY_SEEN)) {
    for (const ch of c.chimneys ?? []) {
      if (mine?.(ch, 0.5)) continue;
      if (Math.hypot(ch.x - x, ch.z - z) > CHIMNEY_SEEN) continue;
      if (!chimneySmokeActive(world, ch.placeId)) continue;
      const phase = Math.abs(ch.x * 0.13 + ch.z * 0.07) % 1;
      for (let i = 0; i < CHIMNEY_PUFFS; i++) {
        const k = (seconds / CHIMNEY_LASTS + i / CHIMNEY_PUFFS + phase) % 1;
        const whole = 0.34 + k * 1.15;
        const size = whole * Math.min(1, k * 6 + 0.35) * Math.min(1, (1 - k) / 0.28);
        if (size < 0.12) continue;
        const drift = k ** 1.45 * (1.4 + 4.8 * wind);
        out.push({
          from: { x: ch.x, z: ch.z },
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
          roll: { turn: 0, up: 0, still: billow('#cfd4d8'), size: whole, fade: left(k) },
        });
      }
    }
  }
  return out;
}

const LAUNCH_SEEN = 180;
const glowMote = (r: number, c: string): PropPart => ({ s: 'ball', x: 0, y: -r / 2, z: 0, w: r, h: r, d: r, c, glow: true });

/** Ambient fueled venting / sigil motes plus live animated liftoff & retro-touchdown rocket/barque movers. */
export function launchMovers(_world: World, open: OpenWorld, x: number, z: number, seconds: number): StreetMover[] {
  const out: StreetMover[] = [];
  const active = launchAnim.current();
  for (const pad of open.launchPadsNear(x, z, LAUNCH_SEEN)) {
    const { spec } = pad;
    const arcane = spec.vehicleId === 'aether-vessel';
    const isThisAnim = !!active && active.vehicleId === spec.vehicleId;
    const isStaticAscent = !isThisAnim && (spec.phase === 'ascent' || spec.phase === 'transfer');

    if (isThisAnim || isStaticAscent) {
      const mode = isThisAnim ? active!.mode : 'liftoff';
      const altitudeM = isThisAnim ? active!.altitudeM : 3.2 + (spec.phase === 'transfer' ? 2.4 : 0) + Math.sin(seconds * 1.8) * 0.25;
      const shudderX = isThisAnim ? active!.shudderX : 0;
      const shudderZ = isThisAnim ? active!.shudderZ : 0;
      const plumeScale = isThisAnim ? active!.plumeScale : 0.95;
      const smokeIntensity = isThisAnim ? active!.smokeIntensity : 0.85;
      const vParts = rocketVehicleParts(spec.vehicleId, mode === 'touchdown' ? 'landed' : 'ascent', mode === 'touchdown' ? 'destination' : 'origin');
      const pParts = rocketFlightPlumeParts(spec.vehicleId, plumeScale);
      const allParts = [...vParts, ...pParts];
      const tall = allParts.reduce((m, p) => Math.max(m, p.y + p.h), 6);
      out.push({
        id: `launch-veh:${pad.id}`,
        model: `launch:${spec.vehicleId}:${mode}:${plumeScale > 0.1 ? 'burn' : 'idle'}`,
        x: pad.x + shudderX,
        y: pad.y + 0.16 + altitudeM,
        z: pad.z + shudderZ,
        yawRad: 0,
        w: 5.0,
        d: 5.0,
        h: tall,
        parts: allParts,
      });

      // Rolling flame-trench smoke ring (or luminous arcane mist) around the pad apron.
      const puffs = 7;
      for (let i = 0; i < puffs; i++) {
        const a = (i / puffs) * Math.PI * 2 + seconds * 0.45;
        const k = (seconds * 0.55 + i / puffs) % 1;
        const rad = 1.6 + k * 4.4;
        const size = (1.1 + k * 1.45) * smokeIntensity * (1 - k * 0.35);
        if (size < 0.25) continue;
        const col = arcane ? (i % 2 === 0 ? '#7ae8ff' : '#d2b4ff') : i % 2 === 0 ? '#dfe3e8' : '#b8bfc9';
        const part = arcane ? glowMote(size, col) : puff(size, col);
        out.push({
          id: `launch-smoke:${pad.id}:${i}`,
          model: `puff:${arcane ? 'sigil' : 'launch'}:${i % 2}`,
          x: pad.x + Math.cos(a) * rad,
          y: pad.y + 0.35 + k * (arcane ? 2.6 : 1.4),
          z: pad.z + Math.sin(a) * rad,
          yawRad: 0,
          w: size,
          d: size,
          h: size,
          parts: [part],
          roll: { turn: 0, up: 0, still: arcane ? [glowMote(1, col)] : billow(col), size, fade: arcane ? 1 : left(k) },
        });
      }
      continue;
    }

    if (spec.phase === 'fueled') {
      const puffs = 5;
      for (let i = 0; i < puffs; i++) {
        const k = (seconds / (arcane ? 4.2 : 5.0) + i / puffs) % 1;
        const a = seconds * 0.8 + (i / puffs) * Math.PI * 2;
        const size = arcane ? 0.3 + Math.sin(k * Math.PI) * 0.22 : (0.55 + k * 0.9) * Math.min(1, (1 - k) * 3);
        if (size < 0.14) continue;
        const col = arcane ? (i % 2 === 0 ? '#6be6ff' : '#c5a8ff') : '#e6f6ff';
        const part = arcane ? glowMote(size, col) : puff(size, col);
        out.push({
          id: `vent:${pad.id}:${i}`,
          model: `puff:${arcane ? 'mote' : 'cryo'}:${i % 2}`,
          x: pad.x + (arcane ? Math.cos(a) * 2.5 : -1.2 - k * 2.2),
          y: pad.y + (arcane ? 1.0 + k * 5.2 : 2.8 + k * 3.0),
          z: pad.z + (arcane ? Math.sin(a) * 2.5 : 0.4 + Math.sin(i * 2.0) * 0.5),
          yawRad: 0,
          w: size,
          d: size,
          h: size,
          parts: [part],
          roll: { turn: 0, up: 0, still: arcane ? [glowMote(1, col)] : billow(col), size, fade: arcane ? 1 : left(k) },
        });
      }
    }
  }
  return out;
}

const HAZARD_SEEN = 110;

/** Live flames, rising wind-bent smoke plumes, overflowing gutter drips, and brigade spray arcs. */
export function hazardMovers(world: World, open: OpenWorld, x: number, z: number, seconds: number): StreetMover[] {
  const out: StreetMover[] = [];
  const wind = Math.min(1.2, windOver(world));
  for (const hs of open.hazardsNear(x, z, HAZARD_SEEN)) {
    if (hs.fire > 0) {
      // Flickering flame tongues
      for (let i = 0; i < 3; i++) {
        const flicker = 0.8 + 0.32 * Math.sin(seconds * 9 + i * 2.1);
        const col = i === 1 ? '#fde047' : '#f97316';
        const size = (0.55 + (hs.fire / 100) * 0.5) * flicker;
        out.push({
          id: `hz-flame:${hs.id}:${i}`,
          model: `puff:flame:${i % 2}`,
          x: hs.x + (i - 1) * 0.65,
          y: hs.y + hs.h - 0.15 + (i === 1 ? 0.55 : 0.2),
          z: hs.z - 0.4 + (i - 1) * 0.2,
          yawRad: 0,
          w: size,
          d: size,
          h: size * 1.4,
          parts: [glowMote(size, col)],
          roll: { turn: 0, up: 0, still: [glowMote(1, col)], size },
        });
      }
      // Rising dark charcoal smoke plumes
      for (let i = 0; i < 6; i++) {
        const k = (seconds / 7.5 + i / 6) % 1;
        const whole = 0.65 + k * 1.75;
        const size = whole * Math.min(1, k * 6 + 0.3) * Math.min(1, (1 - k) / 0.25);
        if (size < 0.18) continue;
        const col = i % 2 === 0 ? '#3f3e3b' : '#57534e';
        out.push({
          id: `hz-smoke:${hs.id}:${i}`,
          model: `puff:hzsmoke:${i % 2}`,
          x: hs.x + k ** 1.4 * (2.2 + 5.2 * wind),
          y: hs.y + hs.h + 0.9 + k * 6.5,
          z: hs.z - 0.3 + Math.sin(i * 1.8) * k * 0.9,
          yawRad: 0,
          w: size,
          d: size,
          h: size,
          parts: [puff(size, col)],
          roll: { turn: 0, up: 0, still: billow(col), size: whole, fade: left(k) },
        });
      }
    }

    if (hs.gutterBlocked || hs.damp >= 25) {
      for (let i = 0; i < 4; i++) {
        const k = (seconds * 1.4 + i / 4) % 1;
        const col = '#93c5fd';
        out.push({
          id: `hz-drip:${hs.id}:${i}`,
          model: 'puff:drip',
          x: hs.x - 1.2 + i * 0.8,
          y: hs.y + Math.max(2.2, hs.h * 0.68) * (1 - k),
          z: hs.z + 0.15,
          yawRad: 0,
          w: 0.18,
          d: 0.18,
          h: 0.32,
          parts: [glowMote(0.22, col)],
          roll: { turn: 0, up: 0, still: [glowMote(1, col)], size: 0.22 },
        });
      }
    }

    if (hs.brigade?.spraying) {
      const col = BRIGADE_SPRAY_COLOR[hs.brigade.style];
      const tx = hs.x;
      const ty = hs.y + hs.h * 0.72;
      const tz = hs.z - 0.3;
      for (let i = 0; i < 8; i++) {
        const k = (seconds * 1.85 + i / 8) % 1;
        const arcY = (1 - k) * (hs.y + 1.9) + k * ty + Math.sin(k * Math.PI) * 2.4;
        const size = 0.28 + k * 0.22;
        out.push({
          id: `hz-spray:${hs.id}:${i}`,
          model: `puff:spray:${hs.brigade.style}`,
          x: hs.brigade.rx + (tx - hs.brigade.rx) * k,
          y: arcY,
          z: hs.brigade.rz + (tz - hs.brigade.rz) * k,
          yawRad: 0,
          w: size,
          d: size,
          h: size,
          parts: [glowMote(size, col)],
          roll: { turn: 0, up: 0, still: [glowMote(1, col)], size },
        });
      }
    }
  }
  return out;
}

const INDUSTRY_SEEN = 120;

/** Live steam, refinery flare vapor, sawmill kiln puffs, and rocking pumpjack motion for active facilities. */
export function industryMovers(world: World, open: OpenWorld, x: number, z: number, seconds: number): StreetMover[] {
  const out: StreetMover[] = [];
  const wind = Math.min(1.2, windOver(world));
  const mine = roofOver(open, x, z);
  for (const st of open.industrySitesNear(x, z, INDUSTRY_SEEN)) {
    if (st.status !== 'active' || mine?.(st, 2)) continue;
    const arcane = st.era === 'arcane';
    if (st.kind === 'oil-refinery') {
      // Animated pumpjack nodding head marker + rising distillation vapor/aether mist
      const bob = Math.sin(seconds * 2.2) * 0.35;
      const headCol = arcane ? '#67e8f9' : '#eab308';
      out.push({
        id: `ind-pump:${st.id}`,
        model: `ind:pump:${st.era}`,
        x: st.x + 1.15,
        y: st.y + 2.45 + bob,
        z: st.z + 1.8,
        yawRad: 0,
        w: 0.52,
        d: 0.52,
        h: 0.52,
        parts: [arcane ? glowMote(0.52, headCol) : puff(0.52, headCol)],
        roll: { turn: 0, up: 0, still: [arcane ? glowMote(1, headCol) : puff(1, headCol)], size: 0.52 },
      });
      for (let i = 0; i < 4; i++) {
        const k = (seconds / 6.5 + i / 4) % 1;
        const whole = 0.38 + k * 1.1;
        const size = whole * Math.min(1, (1 - k) / 0.25);
        if (size < 0.14) continue;
        const col = arcane ? '#a5f3fc' : '#e2e8f0';
        out.push({
          from: { x: st.x, z: st.z },
          id: `ind-vapor:${st.id}:${i}`,
          model: `puff:ind:${arcane ? 'aether' : 'steam'}`,
          x: st.vent.x + k ** 1.3 * (1.2 + 3.2 * wind),
          y: st.vent.y + k * 4.5,
          z: st.vent.z + Math.sin(i * 1.8) * k * 0.4,
          yawRad: 0,
          w: size,
          d: size,
          h: size,
          parts: [arcane ? glowMote(size, col) : puff(size, col)],
          roll: { turn: 0, up: 0, still: arcane ? [glowMote(1, col)] : billow(col), size, fade: arcane ? 1 : left(k) },
        });
      }
    } else if (st.kind === 'sawmill' || st.kind === 'factory') {
      for (let i = 0; i < 4; i++) {
        const k = (seconds / 7.0 + i / 4) % 1;
        const whole = 0.36 + k * 1.05;
        const size = whole * Math.min(1, (1 - k) / 0.25);
        if (size < 0.14) continue;
        const col = st.kind === 'sawmill' ? '#f1f5f9' : '#cbd5e1';
        out.push({
          from: { x: st.x, z: st.z },
          id: `ind-kiln:${st.id}:${i}`,
          model: 'puff:ind:kiln',
          x: st.vent.x + k ** 1.3 * (1.4 + 3.5 * wind),
          y: st.vent.y + k * 4.2,
          z: st.vent.z + Math.sin(i * 1.7) * k * 0.35,
          yawRad: 0,
          w: size,
          d: size,
          h: size,
          parts: [puff(size, col)],
          roll: { turn: 0, up: 0, still: billow(col), size: whole, fade: left(k) },
        });
      }
    }
  }
  return out;
}

const WORKSHOP_SEEN = 95;

/** Live welding sparks, forge embers, and arcane glyph motes rising at era vehicle workshops. */
export function workshopMovers(_world: World, open: OpenWorld, x: number, z: number, seconds: number): StreetMover[] {
  const out: StreetMover[] = [];
  for (const ws of open.workshopsNear(x, z, WORKSHOP_SEEN)) {
    const col = WORKSHOP_SPARK_COLOR[ws.era];
    for (let i = 0; i < 4; i++) {
      const k = (seconds * 0.9 + i / 4) % 1;
      const a = seconds * 1.4 + i * 1.7;
      const size = 0.18 + Math.sin(k * Math.PI) * 0.14;
      out.push({
        id: `ws-spark:${ws.id}:${i}`,
        model: `puff:ws:${ws.era}`,
        x: ws.x + Math.cos(a) * (0.45 + k * 0.65),
        y: ws.y + 1.15 + k * 1.85,
        z: ws.z + Math.sin(a) * (0.45 + k * 0.65),
        yawRad: 0,
        w: size,
        d: size,
        h: size,
        parts: [glowMote(size, col)],
        roll: { turn: 0, up: 0, still: [glowMote(1, col)], size },
      });
    }
  }
  return out;
}
