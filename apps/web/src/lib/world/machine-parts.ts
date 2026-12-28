import { wagonWheel } from './wheels';
import { limb } from './plants';
import { cargoVehicleParts } from './work-decks';
import { ball, box, cyl, shade, type PropPart } from './prop-parts';

// Crisp, unmistakable PropPart[] models for construction machines across all ages.
// Front faces +Z; Y is up; (0, 0, 0) sits on the ground at the footprint centre.

const IRON = '#3b4148';
const IRON_DARK = '#25292e';
const STEEL = '#7e8891';
const BRASS = '#c9a14a';
const TYRE = '#1f2328';
const HUB = '#b6bec6';
const WOOD = '#8a623c';
const WOOD_LIGHT = '#b88f60';
const WOOD_DARK = '#5b3f27';
const YELLOW = '#e2a829';
const YELLOW_DARK = '#b88116';
const ORANGE = '#d96b27';
const GLASS = '#3d5a73';
const ALLOY = '#cfd5da';
const ALLOY_DARK = '#7b8792';
const CYAN_GLOW = '#6ce3f0';
const AMBER_GLOW = '#ffaa38';
const ROPE = '#c8b38a';
const WHITE = '#ebe9e3';

/** A wheel standing in the YZ plane (rolling along Z), centred at `(x, r, z)`. */
function wheel(x: number, r: number, z: number, thick = 0.22, tyre = TYRE, hub = HUB): PropPart[] {
  return [
    { s: 'ball', x, y: 0, z, w: thick, h: r * 2, d: r * 2, c: tyre },
    { s: 'ball', x: x + Math.sign(x || 1) * 0.015, y: r * 0.42, z, w: thick, h: r * 1.16, d: r * 1.16, c: hub },
    { s: 'ball', x: x + Math.sign(x || 1) * 0.025, y: r * 0.78, z, w: thick, h: r * 0.44, d: r * 0.44, c: IRON },
  ];
}

/** A spoked wooden cart wheel standing in the YZ plane. */
function spokedWheel(x: number, r: number, z: number, rim = '#2b2a2c', spoke = WOOD): PropPart[] {
  return wagonWheel(x < 0 ? -1 : 1, Math.abs(x), z, r * 2, { tyre: rim, wood: spoke, metal: IRON });
}

/** Build a distinct construction machine model for the building yard. */
export function siteMachineParts(kind: string): PropPart[] {
  switch (kind) {
    case 'hand-crane':
      return [
        // Heavy timber base sled.
        box(0, 0, 0, 2.1, 0.18, 2.7, WOOD_DARK),
        // Timber A-frame tower.
        limb(-0.85, 0.18, -0.95, 0.45, 3.6, 0.6, 0.16, WOOD, 0.9),
        limb(0.85, 0.18, -0.95, -0.45, 3.6, 0.6, 0.16, WOOD, 0.9),
        limb(-0.85, 0.18, 0.8, 0.45, 3.6, -1.15, 0.16, WOOD, 0.9),
        limb(0.85, 0.18, 0.8, -0.45, 3.6, -1.15, 0.16, WOOD, 0.9),
        box(0, 3.72, -0.35, 1.15, 0.22, 0.32, WOOD_DARK),
        // Spoked wooden treadwheel hoist.
        ...spokedWheel(-0.56, 0.95, -0.35, WOOD_DARK, WOOD_LIGHT),
        ...spokedWheel(0.56, 0.95, -0.35, WOOD_DARK, WOOD_LIGHT),
        limb(-0.56, 0.95, -0.35, 1.12, 0, 0, 0.18, WOOD_DARK, 1),
        // Angled jib boom, hemp rope & iron hook.
        limb(0, 1.6, -0.3, 0, 3.1, 2.55, 0.18, WOOD, 0.85),
        limb(0, 3.72, -0.35, 0, 0.95, 2.58, 0.055, ROPE, 1),
        limb(0, 4.65, 2.24, 0, -2.15, 0, 0.05, ROPE, 1),
        box(0, 2.38, 2.24, 0.16, 0.22, 0.12, IRON),
      ];
    case 'steam-shovel':
      return [
        // Heavy iron tracks.
        ...[-0.85, 0.85].map((sx) => box(sx, 0, 0, 0.42, 0.56, 3.1, IRON_DARK)),
        // Riveted boiler house & coal bunker.
        box(0, 0.56, -0.15, 2.05, 1.85, 2.55, '#3b4a43'),
        box(0, 2.41, -0.15, 2.25, 0.14, 2.75, IRON_DARK),
        cyl(0, 2.55, -0.65, 0.34, 1.25, IRON_DARK, 0.92),
        cyl(0, 3.75, -0.65, 0.42, 0.12, BRASS, 1.15),
        // Timber-and-iron boom, dipper stick & scoop bucket.
        limb(0, 1.2, 1.05, 0, 2.4, 2.1, 0.28, WOOD_DARK, 0.88),
        limb(0, 2.75, 2.3, 0, -1.65, 0.9, 0.18, IRON, 0.9),
        limb(0, 3.55, 3.12, 0, -2.25, 0.06, 0.05, IRON, 1),
        box(0, 0.88, 3.12, 0.92, 0.72, 0.82, IRON_DARK),
        box(0, 0.84, 3.56, 0.94, 0.12, 0.18, STEEL),
      ];
    case 'steam-crane':
      return [
        box(0, 0, 0, 2.2, 0.52, 3.1, IRON_DARK),
        ...[-0.96, 0.96].flatMap((sx) => [-0.95, 0.95].flatMap((sz) => wheel(sx, 0.34, sz, 0.22, IRON_DARK, IRON))),
        // Vertical boiler, brass band & cab.
        box(0, 0.52, -0.2, 1.75, 1.65, 1.9, '#483a34'),
        cyl(0, 0.65, -0.82, 0.78, 2.05, IRON, 1),
        cyl(0, 1.62, -0.82, 0.82, 0.1, BRASS, 1),
        cyl(0, 2.7, -0.82, 0.26, 0.95, IRON_DARK, 0.9),
        // Tall dark lattice jib & hoist chain.
        limb(-0.32, 1.4, 0.7, 0.2, 4.7, 3.1, 0.12, IRON_DARK, 0.8),
        limb(0.32, 1.4, 0.7, -0.2, 4.7, 3.1, 0.12, IRON_DARK, 0.8),
        limb(0, 2.7, -0.6, 0, 3.4, 4.35, 0.055, STEEL, 1),
        limb(0, 6.08, 3.76, 0, -2.6, 0, 0.05, STEEL, 1),
        box(0, 3.3, 3.76, 0.24, 0.3, 0.18, BRASS),
      ];
    case 'digger':
      return cargoVehicleParts('digger');
    case 'crane':
      return [
        // Heavy 6-wheel carrier chassis & extended outriggers.
        box(0, 0.44, -0.1, 1.9, 0.36, 4.85, IRON_DARK),
        ...[-1, 1].flatMap((s) => [-1.7, -0.4, 1.65].flatMap((sz) => wheel(s * 0.98, 0.46, sz, 0.26))),
        ...[-1, 1].flatMap((s) =>
          [-1.25, 1.15].flatMap((sz) => [box(s * 1.48, 0.42, sz, 1.15, 0.14, 0.18, YELLOW_DARK), box(s * 2.02, 0, sz, 0.26, 0.56, 0.26, IRON)]),
        ),
        // Driving cab.
        box(0, 0.8, 1.72, 2.05, 0.95, 1.32, YELLOW),
        box(0, 1.15, 2.36, 1.72, 0.48, 0.06, GLASS),
        // Upper slewing cab & counterweight.
        box(0, 0.82, -0.45, 2.15, 1.18, 2.35, YELLOW),
        box(-0.68, 0.98, 0.38, 0.68, 0.86, 0.92, GLASS),
        box(0, 0.92, -1.78, 2.08, 0.92, 0.62, IRON_DARK),
        box(0, 2.02, -0.25, 0.24, 0.16, 0.24, AMBER_GLOW, true),
        // Long telescoping boom reaching high over the house.
        limb(0, 1.82, -0.45, 0, 5.2, 4.35, 0.38, YELLOW, 0.62),
        limb(0, 5.2, 2.4, 0, 3.0, 2.65, 0.24, IRON, 0.72),
        // Hoist cable & yellow/black hook block.
        limb(0, 8.15, 5.02, 0, -3.45, 0, 0.055, IRON_DARK, 1),
        box(0, 4.36, 5.02, 0.34, 0.38, 0.26, YELLOW),
        box(0, 4.5, 5.02, 0.36, 0.08, 0.28, IRON_DARK),
        box(0, 4.2, 5.02, 0.14, 0.18, 0.1, STEEL),
      ];
    case 'tower-crane': {
      // High-rise lattice tower crane with concrete ballast base, operator cab, counter-jib, trolley & hook.
      const out: PropPart[] = [box(0, 0, 0, 3.0, 0.55, 3.0, '#8f9296'), box(0, 0.55, 0, 2.2, 0.4, 2.2, IRON_DARK)];
      // Four vertical lattice corner legs up to 19.6 m.
      for (const sx of [-0.62, 0.62]) {
        for (const sz of [-0.62, 0.62]) {
          out.push(box(sx, 0.95, sz, 0.16, 18.65, 0.16, YELLOW));
        }
      }
      // Cross-bracing rings & diagonals every 2.8 m.
      for (let y = 1.6; y < 19.2; y += 2.8) {
        out.push(
          box(0, y, -0.62, 1.4, 0.12, 0.12, YELLOW_DARK),
          box(0, y, 0.62, 1.4, 0.12, 0.12, YELLOW_DARK),
          box(-0.62, y, 0, 0.12, 0.12, 1.4, YELLOW_DARK),
          box(0.62, y, 0, 0.12, 0.12, 1.4, YELLOW_DARK),
          limb(-0.6, y, 0.6, 1.2, 2.6, 0, 0.08, YELLOW_DARK, 1),
          limb(0.6, y, -0.6, -1.2, 2.6, 0, 0.08, YELLOW_DARK, 1),
        );
      }
      // Slewing ring, operator cab & aviation beacon.
      out.push(
        box(0, 19.55, 0, 1.65, 0.45, 1.65, IRON_DARK),
        box(1.05, 19.4, 0.45, 0.95, 1.6, 1.25, YELLOW),
        box(1.08, 19.75, 1.06, 0.82, 0.95, 0.06, GLASS),
        // Apex A-frame spire & warning beacon.
        limb(-0.55, 20.0, 0, 0.55, 2.9, 0, 0.14, YELLOW, 0.85),
        limb(0.55, 20.0, 0, -0.55, 2.9, 0, 0.14, YELLOW, 0.85),
        box(0, 22.9, 0, 0.24, 0.24, 0.24, AMBER_GLOW, true),
        // Counter-jib & concrete counterweight blocks (-z side).
        box(0, 20.05, -2.9, 1.15, 0.42, 5.4, YELLOW),
        box(0, 20.47, -4.65, 1.55, 1.25, 1.85, '#9d9fa2'),
        limb(0, 22.8, 0, 0, -2.4, -4.9, 0.065, STEEL, 1),
        // Main horizontal lattice jib reaching over building (+z side).
        box(-0.52, 20.05, 6.4, 0.14, 0.95, 13.0, YELLOW),
        box(0.52, 20.05, 6.4, 0.14, 0.95, 13.0, YELLOW),
        box(0, 20.92, 6.4, 1.16, 0.14, 13.0, YELLOW_DARK),
        limb(0, 22.8, 0, 0, -1.9, 9.6, 0.065, STEEL, 1),
        // Trolley, wire cable & hook block suspended above the site.
        box(0, 19.72, 9.2, 0.92, 0.34, 0.85, IRON_DARK),
        limb(0, 19.72, 9.2, 0, -7.8, 0, 0.06, IRON_DARK, 1),
        box(0, 11.4, 9.2, 0.44, 0.56, 0.34, YELLOW),
        box(0, 11.62, 9.2, 0.46, 0.1, 0.36, IRON_DARK),
        box(0, 11.15, 9.2, 0.18, 0.25, 0.12, STEEL),
      );
      return out;
    }
    case 'concrete-lorry':
      return [
        box(0, 0.46, -0.1, 1.72, 0.3, 5.1, IRON_DARK),
        ...[-1, 1].flatMap((s) => [-1.72, -0.75, 1.82].flatMap((sz) => wheel(s * 0.96, 0.44, sz, 0.26))),
        // White & orange mixer cab.
        box(0, 0.76, 1.72, 2.04, 0.86, 1.44, WHITE),
        box(0, 1.62, 1.66, 1.92, 0.68, 1.28, WHITE),
        box(0, 1.66, 2.28, 1.68, 0.5, 0.06, GLASS),
        box(0, 0.86, 2.43, 0.98, 0.3, 0.06, IRON_DARK),
        box(0, 2.3, 1.7, 0.24, 0.14, 0.24, AMBER_GLOW, true),
        // Sloped rotating striped mixer drum on steel cradle.
        box(0, 0.76, -1.95, 1.4, 0.95, 0.22, IRON),
        box(0, 0.76, 0.55, 1.4, 0.72, 0.22, IRON),
        limb(0, 1.38, 0.45, 0, 0.86, -2.15, 1.42, WHITE, 0.86),
        limb(0, 1.56, -0.05, 0, 0.18, -0.45, 1.46, ORANGE, 0.98),
        limb(0, 1.86, -0.78, 0, 0.18, -0.45, 1.38, ORANGE, 0.98),
        // Rear pour hopper & angled chute.
        box(0, 1.98, -2.2, 0.82, 0.48, 0.56, IRON),
        limb(0, 1.42, -2.15, 0, -0.58, -1.15, 0.26, STEEL, 0.9),
      ];
    case 'builder-bot': {
      const bot = (bx: number, bz: number, tilt: number): PropPart[] => [
        // Twin tracked/footed base.
        box(bx - 0.18, 0, bz, 0.18, 0.16, 0.42, ALLOY_DARK),
        box(bx + 0.18, 0, bz, 0.18, 0.16, 0.42, ALLOY_DARK),
        // Articulated legs & torso.
        box(bx - 0.16, 0.16, bz, 0.12, 0.42, 0.14, ALLOY),
        box(bx + 0.16, 0.16, bz, 0.12, 0.42, 0.14, ALLOY),
        box(bx, 0.56, bz, 0.46, 0.44, 0.3, ALLOY),
        box(bx, 0.72, bz + 0.14, 0.32, 0.16, 0.06, ORANGE),
        // Head with glowing cyan optic visor.
        box(bx, 1.02, bz, 0.3, 0.24, 0.26, ALLOY),
        box(bx, 1.1, bz + 0.13, 0.24, 0.08, 0.04, CYAN_GLOW, true),
        // Twin manipulator arms + holo-emitter.
        limb(bx - 0.26, 0.9, bz, -0.06, -0.22 + tilt, 0.36, 0.09, ALLOY_DARK, 0.9),
        limb(bx + 0.26, 0.9, bz, 0.06, -0.18 - tilt, 0.34, 0.09, ALLOY_DARK, 0.9),
        ball(bx + 0.32, 0.68 - tilt, bz + 0.38, 0.12, CYAN_GLOW, 1, true),
      ];
      return [...bot(-0.46, 0.06, 0.05), ...bot(0.48, -0.14, -0.05)];
    }
    default:
      return [box(0, 0, 0, 1, 1, 1, YELLOW)];
  }
}
