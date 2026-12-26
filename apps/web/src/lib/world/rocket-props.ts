// Procedural 2.5D / 3D prop geometry for all five staged rocket vehicles and the Arcane Aether-Barque.
// Pure PropPart[] builders so 2D, 2.5D, and 3D render the exact same launch stack, gantry/mooring masts,
// cryogenic venting / arcane sigil rings, ignition plumes, and destination touchdown landers.
import { groundOfDistrict, missionOf, type MissionPhase } from '@lifesim/bundled';
import type { Id, World } from '@lifesim/engine';
import { limb } from './plants';
import { ball, box, cyl, shade, type PropPart } from './prop-parts';

export type PadVisualPhase = 'standby' | 'empty' | MissionPhase;

export interface RocketPadSpec {
  vehicleId: Id;
  phase: PadVisualPhase;
  role: 'origin' | 'destination';
  withGantry: boolean;
}

const WHITE = '#eceff3';
const DARK = '#242933';
const STEEL = '#64707d';
const ORANGE = '#d96b27';
const RED_TOWER = '#c44c33';
const GOLD = '#d9aa42';
const BRASS = '#c69a42';
const WOOD = '#7a5233';
const WOOD_DARK = '#4d331f';
const CYAN = '#6be6ff';
const VIOLET = '#b88cff';
const FROST = '#e6f6ff';
const FLAME_CORE = '#fff5b8';
const FLAME_OUT = '#ff7b29';
const SMOKE = '#cfd4db';

function shiftY(parts: PropPart[], dy: number): PropPart[] {
  if (!dy) return parts;
  return parts.map((p) => ({ ...p, y: p.y + dy }));
}

function landerLegs(r: number, height: number, footColor = GOLD): PropPart[] {
  const out: PropPart[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const fx = Math.cos(a) * r;
    const fz = Math.sin(a) * r;
    out.push(limb(fx * 0.45, height, fz * 0.45, fx * 0.55, -height + 0.08, fz * 0.55, 0.1, STEEL, 0.9), cyl(fx, 0.02, fz, 0.56, 0.12, footColor, 1));
  }
  return out;
}

export function rocketVehicleParts(vehicleId: Id, phase: PadVisualPhase, role: 'origin' | 'destination'): PropPart[] {
  if (phase === 'empty') return [];
  const landedDest = phase === 'landed' && role === 'destination';

  switch (vehicleId) {
    case 'orbital-capsule': {
      if (landedDest) {
        return [
          ...landerLegs(1.4, 0.65, STEEL),
          cyl(0, 0.6, 0, 1.85, 1.25, '#d8dde3', 0.58),
          cyl(0, 1.85, 0, 1.08, 0.28, DARK, 0.85),
          ball(0, 1.4, 0.72, 0.3, CYAN, 1, true),
        ];
      }
      return [
        // Flared engine skirt & 1st stage kerolox booster
        cyl(0, 0.05, 0, 1.95, 0.75, DARK, 0.84),
        cyl(0, 0.8, 0, 1.65, 5.2, WHITE, 1),
        cyl(0, 3.0, 0, 1.68, 0.55, DARK, 1),
        cyl(0, 5.85, 0, 1.68, 0.35, DARK, 1),
        // Upper stage
        cyl(0, 6.2, 0, 1.56, 3.2, WHITE, 1),
        cyl(0, 8.95, 0, 1.58, 0.3, ORANGE, 1),
        // Crew capsule + red/white launch escape tower
        cyl(0, 9.25, 0, 1.62, 1.65, '#cfd6de', 0.52),
        cyl(0, 10.9, 0, 0.26, 1.8, WHITE, 0.85),
        cyl(0, 12.15, 0, 0.34, 0.65, RED_TOWER, 0.35),
      ];
    }

    case 'lunar-lander': {
      if (landedDest) {
        return [
          ...landerLegs(2.1, 1.05, GOLD),
          // Gold-foil octagonal descent stage
          cyl(0, 0.95, 0, 2.35, 1.25, GOLD, 1),
          box(0, 1.25, 1.12, 0.9, 0.65, 0.28, shade(GOLD, -0.2)),
          // Grey ascent cabin, hatch & comms dish
          box(0, 2.2, 0, 1.65, 1.35, 1.45, '#cfd6dd'),
          box(0, 2.55, 0.75, 0.6, 0.68, 0.08, DARK),
          ball(0.45, 2.95, 0.62, 0.22, '#9cecff', 1, true),
          cyl(0.65, 3.55, -0.25, 0.1, 0.85, STEEL),
          cyl(0.65, 4.35, -0.25, 0.85, 0.14, WHITE, 0.5),
        ];
      }
      return [
        // Heavy Saturn-style 5-engine base & tail fins
        cyl(0, 0.05, 0, 2.75, 1.15, DARK, 0.9),
        ...[-1, 1].flatMap((s) => [box(s * 1.45, 0.1, 0, 0.95, 1.45, 0.16, DARK), box(0, 0.1, s * 1.45, 0.16, 1.45, 0.95, DARK)]),
        // Checkered S-IC first stage
        cyl(0, 1.2, 0, 2.5, 5.4, WHITE, 1),
        cyl(0, 1.2, 0, 2.54, 1.05, DARK, 1),
        cyl(0, 5.9, 0, 2.52, 0.75, DARK, 1),
        // S-II / S-IVB upper stages
        cyl(0, 6.65, 0, 2.38, 3.8, WHITE, 1),
        cyl(0, 10.45, 0, 2.38, 0.55, DARK, 0.82),
        // Gold-foil lunar module adapter + silver CSM + escape spire
        cyl(0, 11.0, 0, 1.92, 1.9, GOLD, 0.92),
        cyl(0, 12.9, 0, 1.72, 1.85, '#cfd6de', 0.48),
        cyl(0, 14.75, 0, 0.24, 1.85, RED_TOWER, 0.35),
      ];
    }

    case 'reusable-shuttle': {
      if (landedDest) {
        return [
          ...[-0.95, 0.95].map((sx) => cyl(sx, 0, -0.4, 0.42, 0.45, DARK)),
          cyl(0, 0, 1.4, 0.34, 0.45, DARK),
          box(0, 0.45, 0, 2.1, 1.35, 5.2, WHITE),
          box(0, 0.42, 0, 2.16, 0.22, 5.0, DARK),
          // Delta wings + vertical tail
          box(0, 0.55, -0.75, 5.6, 0.2, 2.4, WHITE),
          box(0, 0.52, 0.45, 5.65, 0.18, 0.35, DARK),
          box(0, 1.8, -2.05, 0.22, 2.1, 1.35, WHITE),
          box(0, 1.25, 2.55, 1.35, 0.65, 0.6, DARK),
        ];
      }
      return [
        // Orange external tank
        cyl(0, 0.4, -0.65, 2.05, 9.4, '#c45b2d', 1),
        cyl(0, 9.8, -0.65, 2.05, 1.7, '#d46c3b', 0.18),
        // Twin solid rocket boosters
        ...[-1.55, 1.55].flatMap((sx) => [
          cyl(sx, 0.05, -0.65, 0.88, 7.9, WHITE, 1),
          cyl(sx, 7.95, -0.65, 0.88, 1.2, WHITE, 0.18),
          cyl(sx, 0.05, -0.65, 1.0, 0.5, DARK, 0.86),
        ]),
        // Mounted winged orbiter on +Z face of external tank
        box(0, 1.15, 0.78, 1.65, 7.6, 1.18, WHITE),
        box(0, 1.15, 1.38, 1.55, 7.2, 0.14, DARK),
        box(0, 2.1, 1.02, 4.9, 2.4, 0.24, WHITE),
        box(0, 1.55, 1.12, 4.96, 0.38, 0.26, DARK),
        cyl(0, 8.75, 0.78, 1.55, 1.65, WHITE, 0.24),
        box(0, 7.6, 0.42, 0.92, 0.55, 0.3, DARK),
        // Vertical tail fin
        box(0, 1.35, 1.75, 0.22, 1.85, 1.15, WHITE),
      ];
    }

    case 'deep-cruiser': {
      if (landedDest) {
        return [
          ...landerLegs(2.2, 1.15, STEEL),
          cyl(0, 1.05, 0, 2.45, 1.6, '#d9dfe5', 0.9),
          cyl(0, 2.65, 0, 2.2, 1.35, '#4b5563', 0.55),
          box(0, 2.15, 1.2, 1.15, 0.55, 0.16, CYAN, true),
          cyl(0, 3.95, 0, 0.8, 0.55, '#c45b2d', 0.45),
        ];
      }
      return [
        // Heavy ascent booster base
        cyl(0, 0.05, 0, 2.25, 4.6, '#dce2e8', 1),
        cyl(0, 0.05, 0, 2.4, 0.65, DARK, 0.9),
        // Open graphite truss spine
        ...[-0.55, 0.55].flatMap((sx) => [-0.55, 0.55].map((sz) => box(sx, 4.65, sz, 0.16, 4.9, 0.16, '#4a5360'))),
        cyl(0, 4.85, 0, 0.95, 1.45, '#596370', 0.72),
        // Spherical LH2 tanks + glowing radiator fins
        ball(0, 6.95, 0, 1.75, WHITE, 1),
        ball(0, 8.75, 0, 1.65, '#d9dfe6', 1),
        box(2.15, 5.4, 0, 2.3, 3.1, 0.14, '#364d63'),
        box(-2.15, 5.4, 0, 2.3, 3.1, 0.14, '#364d63'),
        box(2.15, 5.55, 0.08, 2.0, 2.7, 0.06, '#f29f46', true),
        box(-2.15, 5.55, 0.08, 2.0, 2.7, 0.06, '#f29f46', true),
        // Aerocapture lander nose
        cyl(0, 9.85, 0, 2.0, 1.85, '#cfd6de', 0.85),
        cyl(0, 11.7, 0, 1.75, 1.8, '#c45b2d', 0.25),
      ];
    }

    case 'aether-vessel':
    default: {
      const baseLift = landedDest ? 0.2 : 0.75;
      return [
        // Landing skids when resting at destination, otherwise floating crystal air-ward ring
        ...(landedDest
          ? [-1.25, 1.25].map((sx) => box(sx, 0, 0, 0.22, 0.4, 3.6, BRASS))
          : [cyl(0, 0.25, 0, 4.6, 0.14, CYAN, 1, true), cyl(0, 0.55, 0, 3.9, 0.1, VIOLET, 1, true)]),
        // Carved timber-and-brass skyship hull
        box(0, baseLift, 0, 2.3, 1.15, 4.4, WOOD),
        box(0, baseLift + 1.05, 0, 2.55, 0.28, 4.65, BRASS),
        box(0, baseLift + 0.15, 2.35, 1.65, 0.95, 1.1, shade(WOOD, 0.08)),
        box(0, baseLift + 0.35, -2.2, 2.45, 1.45, 1.15, WOOD_DARK),
        // Brass-rimmed glowing air-ward hull rings
        cyl(0, baseLift + 1.45, 0, 3.6, 0.16, BRASS, 1),
        cyl(0, baseLift + 1.6, 0, 3.4, 0.12, CYAN, 1, true),
        // Stern lantern & glowing prow figurehead crystal
        ball(0, baseLift + 1.1, 2.95, 0.48, CYAN, 1, true),
        ball(0, baseLift + 2.05, -2.65, 0.42, '#ffd98a', 1, true),
        // Tall brass mast & billowing iridescent ley-sails
        cyl(0, baseLift + 1.2, 0.25, 0.28, 6.2, BRASS, 0.72),
        box(0, baseLift + 6.8, 0.25, 4.4, 0.14, 0.14, BRASS),
        box(0, baseLift + 3.1, 0.25, 4.9, 0.14, 0.14, BRASS),
        box(0, baseLift + 3.3, 0.6, 4.5, 3.4, 0.12, '#7ce8f2', true),
        box(0, baseLift + 3.45, 0.72, 3.6, 2.9, 0.08, '#cba6ff', true),
        ball(0, baseLift + 7.55, 0.25, 0.42, '#fff0b8', 1, true),
      ];
    }
  }
}

export function rocketGantryParts(vehicleId: Id, phase: PadVisualPhase): PropPart[] {
  const retracted = phase === 'ascent' || phase === 'orbit' || phase === 'transfer' || phase === 'empty';
  if (vehicleId === 'aether-vessel') {
    // Twin burnished brass mooring masts flanking the skyship berth
    return [-3.0, 3.0].flatMap((mx) => [
      cyl(mx, 0, -0.2, 0.85, 0.55, WOOD_DARK, 0.9),
      cyl(mx, 0.55, -0.2, 0.34, 6.9, BRASS, 0.72),
      cyl(mx, 4.1, -0.2, 0.72, 0.18, BRASS, 1),
      ball(mx, 7.6, -0.2, 0.46, CYAN, 1, true),
      ...(!retracted ? [limb(mx, 5.2, -0.2, -mx * 0.55, -0.6, 0.35, 0.055, '#a8f4ff', 1)] : []),
    ]);
  }
  const height = vehicleId === 'lunar-lander' ? 15.2 : 11.8;
  const tx = -3.35;
  const out: PropPart[] = [
    box(tx, 0, 0, 2.1, 0.55, 2.1, STEEL),
    ...[-0.65, 0.65].flatMap((dx) => [-0.65, 0.65].map((dz) => box(tx + dx, 0.55, dz, 0.2, height, 0.2, RED_TOWER))),
  ];
  for (let y = 1.6; y < height; y += 2.2) {
    out.push(
      box(tx, y, -0.65, 1.4, 0.14, 0.14, shade(RED_TOWER, -0.18)),
      box(tx, y, 0.65, 1.4, 0.14, 0.14, shade(RED_TOWER, -0.18)),
      box(tx - 0.65, y, 0, 0.14, 0.14, 1.4, shade(RED_TOWER, -0.18)),
      box(tx + 0.65, y, 0, 0.14, 0.14, 1.4, shade(RED_TOWER, -0.18)),
      limb(tx - 0.65, y, 0.65, 1.3, 2.1, 0, 0.08, STEEL, 1),
    );
  }
  out.push(ball(tx, height + 0.8, 0, 0.3, '#ff4d3b', 1, true));
  // Umbilical swing arms
  const armHeights = vehicleId === 'lunar-lander' ? [4.2, 8.2, 12.2] : [3.8, 7.6];
  for (const ay of armHeights) {
    if (retracted) {
      out.push(box(tx - 0.95, ay, -0.65, 1.25, 0.24, 0.28, STEEL));
    } else {
      out.push(box(tx + 1.55, ay, 0, 2.2, 0.24, 0.28, '#cbd4de'));
    }
  }
  return out;
}

export function rocketPhaseEffectParts(vehicleId: Id, phase: PadVisualPhase): PropPart[] {
  if (phase === 'fueled') {
    if (vehicleId === 'aether-vessel') {
      return [
        cyl(0, 0.18, 0, 5.4, 0.12, CYAN, 1, true),
        cyl(0, 0.42, 0, 4.4, 0.1, '#ffd98a', 1, true),
        ball(-2.2, 2.4, 1.1, 0.26, CYAN, 1, true),
        ball(2.2, 3.1, -0.9, 0.26, VIOLET, 1, true),
        ball(0.4, 4.2, 1.9, 0.22, '#fff0b8', 1, true),
      ];
    }
    // Venting cryogenic LOX frost / vapor puffs
    return [
      ball(-1.5, 4.4, 0.55, 0.95, FROST, 0.8),
      ball(-2.1, 4.8, 0.65, 1.15, FROST, 0.75),
      ball(1.25, 2.6, 0.3, 0.85, FROST, 0.7),
      ball(1.85, 2.9, 0.2, 1.0, FROST, 0.65),
      ball(0.4, 0.9, 1.35, 1.3, FROST, 0.48),
      ball(-0.85, 0.75, -1.25, 1.25, FROST, 0.45),
    ];
  }
  if (phase === 'ascent' || phase === 'transfer') {
    const liftY = phase === 'ascent' ? 3.2 : 5.6;
    if (vehicleId === 'aether-vessel') {
      return [
        cyl(0, 0.2, 0, 5.8, 0.22, CYAN, 1, true),
        cyl(0, liftY * 0.45, 0, 4.2, 0.18, VIOLET, 1, true),
        ball(0, liftY - 0.1, 0, 2.2, '#b8f7ff', 0.45, true),
        ball(-1.8, 0.5, 0.9, 1.4, '#dff7ff', 0.55),
        ball(1.8, 0.5, -0.8, 1.4, '#e6dcff', 0.55),
      ];
    }
    return [
      // Blazing exhaust plume stretching down from lifted engines
      cyl(0, 0.5, 0, 1.65, liftY, FLAME_CORE, 0.68, true),
      cyl(0, 0.3, 0, 2.65, liftY * 0.78, FLAME_OUT, 0.55, true),
      // Billowing ignition smoke across the flame trench
      ball(0, 0.55, 0, 3.6, SMOKE, 0.45),
      ball(-2.1, 0.6, 0.9, 2.2, '#dfe3e8', 0.55),
      ball(2.2, 0.6, -0.8, 2.3, '#dfe3e8', 0.55),
      ball(0.4, 0.7, 2.0, 1.9, '#b8bfc9', 0.5),
      ball(-0.5, 0.7, -2.0, 1.9, '#b8bfc9', 0.5),
    ];
  }
  return [];
}

/** Concrete launch ring, flame deflector apron, and gantry/mooring masts without the vehicle stack. */
export function rocketPadBaseParts(spec: RocketPadSpec): PropPart[] {
  const parts: PropPart[] = [cyl(0, 0, 0, 4.8, 0.16, '#6f757e', 1), cyl(0, 0.16, 0, 3.1, 0.1, '#474c54', 1)];
  if (spec.withGantry) parts.push(...rocketGantryParts(spec.vehicleId, spec.phase));
  return parts;
}

/** Dynamic exhaust plume or arcane lift-sigil wake rings anchored beneath y=0 on a moving launch vehicle. */
export function rocketFlightPlumeParts(vehicleId: Id, plumeScale: number): PropPart[] {
  if (plumeScale <= 0.05) return [];
  const len = 3.6 * plumeScale;
  if (vehicleId === 'aether-vessel') {
    return [
      cyl(0, -0.35, 0, 4.4 * Math.min(1.2, 0.7 + plumeScale * 0.4), 0.18, CYAN, 1, true),
      cyl(0, -1.1 * plumeScale, 0, 3.4, 0.14, VIOLET, 1, true),
      ball(0, -0.45 * plumeScale, 0, 1.8 * plumeScale, '#b8f7ff', 0.42, true),
    ];
  }
  return [
    cyl(0, -len, 0, 1.55 * Math.max(0.5, plumeScale), len, FLAME_CORE, 0.72, true),
    cyl(0, -len * 1.15, 0, 2.45 * Math.max(0.5, plumeScale), len * 0.92, FLAME_OUT, 0.56, true),
  ];
}

/** Combined blast apron, gantry/mooring masts, staged vehicle, and live mission FX. */
export function rocketPadAssemblyParts(spec: RocketPadSpec, omitVehicle = false): PropPart[] {
  const parts = rocketPadBaseParts(spec);
  if (omitVehicle) return parts;
  const liftY = spec.phase === 'ascent' ? 3.2 : spec.phase === 'transfer' ? 5.6 : 0;
  if (spec.phase !== 'empty' && spec.phase !== 'orbit') {
    parts.push(...shiftY(rocketVehicleParts(spec.vehicleId, spec.phase, spec.role), liftY + 0.16));
  }
  parts.push(...rocketPhaseEffectParts(spec.vehicleId, spec.phase));
  return parts;
}

function standbyVehicleFor(world: World, districtId: Id | undefined): Id {
  const kit = districtId ? groundOfDistrict(world, districtId)?.kit : undefined;
  const worldKit = String(world.flags.worldKit ?? '');
  const magic = world.flags.magicLevel === 'rare' || world.flags.magicLevel === 'common';
  if (magic && (worldKit === 'medieval' || kit === 'fey' || worldKit === 'fey')) return 'aether-vessel';
  const age = String(world.flags.techAge ?? '');
  if (age === 'starfaring' || age === 'automated') return 'deep-cruiser';
  if (kit === 'lunar' || kit === 'martian') return 'lunar-lander';
  return 'lunar-lander';
}

/** Determine what rocket/barque visual should stand on a pad or static launch-site in this district. */
export function padRocketSpecFor(world: World, districtId: Id | undefined, placeId?: Id, standbyAllowed = false): RocketPadSpec | null {
  const m = missionOf(world);
  const gId = districtId ? groundOfDistrict(world, districtId)?.id : undefined;

  if (m) {
    const matchesOrigin =
      (placeId && m.originPlace === placeId) || (gId && m.originGround === gId) || (!gId && !districtId && m.originGround === 'earth');
    const matchesTarget = (placeId && m.targetPlace === placeId) || (gId && m.targetGround === gId);

    if (matchesTarget && m.phase === 'landed') {
      return { vehicleId: m.vehicleId, phase: 'landed', role: 'destination', withGantry: false };
    }
    if (matchesOrigin) {
      if (m.phase === 'landed') {
        return standbyAllowed ? { vehicleId: m.vehicleId, phase: 'empty', role: 'origin', withGantry: true } : null;
      }
      if (m.phase === 'orbit') {
        return standbyAllowed ? { vehicleId: m.vehicleId, phase: 'empty', role: 'origin', withGantry: true } : null;
      }
      return { vehicleId: m.vehicleId, phase: m.phase, role: 'origin', withGantry: true };
    }
  }

  if (!standbyAllowed) return null;
  return { vehicleId: standbyVehicleFor(world, districtId), phase: 'standby', role: 'origin', withGantry: true };
}
