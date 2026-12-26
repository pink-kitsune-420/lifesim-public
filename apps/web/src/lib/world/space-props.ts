import type { GroundLand } from '@lifesim/bundled';
import { blades, grassTuft, leaves as clump } from './plants';
import { ball, box, cyl, shade, type PropColors, type PropKind, type PropPart } from './prop-parts';

// What stands about on a space station and a landing field, and what grows on a planet where nothing is related to
// anything on Earth.

const SHELL = '#dbe3ea';
const STEEL = '#5a6778';
const INK = '#232b38';
const CYAN = '#46d3ff';
const AMBER = '#ffb14a';

const KINDS = [
  'field-post',
  'cargo-stack',
  'dish',
  'shuttle',
  'spire',
  'glow-pod',
  'console',
  'space-rock',
  'crater',
  'floodlight',
  'antenna-tower',
  'solar-array',
  'basalt-mesa',
  'standing-crystal',
  'ley-stone',
  'ice-vent',
  'derelict-probe',
  'ruin-monolith',
  'surface-rover',
  'ley-carriage',
  'isru-refinery',
  'aether-crucible',
  'hydro-bay',
  'ley-garden',
] as const;
export type SpaceKind = (typeof KINDS)[number];
export const isSpaceKind = (kind: string): kind is SpaceKind => (KINDS as readonly string[]).includes(kind);

/** Teal, copper and gold: what leaves are made of there. */
const LEAVES = ['#3f8f8c', '#4c9c8a', '#38808f'];
const COPPER_LEAF = '#c98352';
const LIGHTS = ['#8ff0d8', '#ffd58a', '#c5a8ff'];

export function buildSpaceProp(kind: SpaceKind, w: number, d: number, colors: PropColors, rnd: () => number): PropPart[] {
  switch (kind) {
    case 'field-post':
      // One of the posts that hold the air in.
      return [
        cyl(0, 0, 0, 1.1, 0.5, STEEL, 0.8),
        cyl(0, 0.5, 0, 0.5, 5.4, SHELL, 0.7),
        ...[1.4, 2.8, 4.2].map((y) => cyl(0, y, 0, 0.62, 0.14, CYAN, undefined, true)),
        ball(0, 5.7, 0, 0.8, '#bff1ff', 1, true),
      ];
    case 'cargo-stack': {
      const paint = ['#c2693f', '#4f7f9c', '#8a9a4c', '#b9a04b'];
      const crate = (x: number, y: number, z: number, cw: number, cd: number): PropPart[] => {
        const c = paint[Math.floor(rnd() * 4)]!;
        return [
          box(x, y, z, cw, 1.15, cd, c),
          box(x, y + 0.46, z, cw + 0.04, 0.16, cd + 0.04, shade(c, 0.3)),
          box(x, y + 1.15, z, cw - 0.2, 0.05, cd - 0.2, shade(c, -0.25)),
        ];
      };
      const long = Math.max(w, d);
      return [
        ...crate(-long * 0.24, 0, 0, long * 0.46, 1.7),
        ...crate(long * 0.25, 0, 0.05, long * 0.44, 1.6),
        ...crate(-long * 0.1, 1.2, -0.05, long * 0.42, 1.4),
      ];
    }
    case 'dish':
      return [
        cyl(0, 0, 0, 1.8, 0.4, STEEL, 0.85),
        cyl(0, 0.4, 0, 0.5, 2.6, SHELL, 0.7),
        cyl(0, 2.9, 0, 0.8, 0.9, SHELL, 4),
        cyl(0, 3.8, 0, 3.2, 0.12, '#c4cfd8'),
        cyl(0, 3.9, 0, 0.12, 1.1, INK),
        ball(0, 4.95, 0, 0.26, '#ff5a4a', 1, true),
      ];
    case 'console': {
      // A sloping desk of lights with three screens standing at the back of it.
      const lamp = (i: number) => ['#ffb14a', CYAN, '#7fe08a', '#ff7a6a'][Math.floor(rnd() * 4 + i) % 4]!;
      return [
        box(0, 0, -d * 0.08, w * 0.92, 0.66, d * 0.7, STEEL),
        box(0, 0.66, 0, w, 0.08, d, SHELL),
        box(0, 0.74, d * 0.1, w * 0.94, 0.03, d * 0.6, INK),
        ...Array.from({ length: 10 }, (_, i) => box(((i + 0.5) / 10 - 0.5) * w * 0.84, 0.77, d * 0.24, 0.07, 0.03, 0.07, lamp(i), true)),
        ...[-0.32, 0, 0.32].flatMap((f) => [
          box(w * f, 0.74, -d * 0.36, w * 0.27, 0.34, 0.05, INK),
          box(w * f, 0.77, -d * 0.36 + 0.03, w * 0.24, 0.28, 0.01, f ? '#2f7f9c' : '#5fd0e6', true),
        ]),
        cyl(w * 0.12, 0.77, d * 0.02, 0.05, 0.2, STEEL),
        ball(w * 0.12, 0.93, d * 0.02, 0.1, AMBER),
      ];
    }
    case 'shuttle':
      return buildCraft(w, d, { hull: '#b9a07a', trim: '#7c4f3a', light: AMBER });
    case 'spire': {
      // Stone that was grown rather than carved: a leaning stack, narrower as it goes up.
      const c = shade('#8d7f9e', rnd() * 0.12 - 0.06);
      const tall = 1.4 + rnd() * 0.8;
      return [0, 1, 2, 3].map((i) =>
        cyl(i * 0.16 * (rnd() - 0.3), i * tall * 0.92, 0, w * (1 - i * 0.22), tall, shade(c, i * 0.05), i === 3 ? 0.12 : 0.78),
      );
    }
    case 'space-rock': {
      // Lumps run together, and no way up.
      const c = shade('#6f6a72', rnd() * 0.2 - 0.12);
      const lump = (k: number, off: number) =>
        ball(
          (rnd() - 0.5) * w * off,
          w * (0.5 - k / 2 + (rnd() - 0.5) * off * 0.6),
          (rnd() - 0.5) * w * off,
          w * k,
          shade(c, rnd() * 0.16 - 0.08),
          0.86,
        );
      return [lump(0.8, 0.1), lump(0.55, 0.5), lump(0.46, 0.6), lump(0.36, 0.7)];
    }
    case 'glow-pod': {
      const lights = colors.land?.lights ?? LIGHTS;
      const light = lights[Math.floor(rnd() * lights.length)]!;
      const h = 1.5 + rnd() * 0.8;
      return [
        cyl(0, 0, 0, 0.5, 0.3, '#4c7d7e', 0.5),
        cyl(0, 0.25, 0, 0.14, h, '#4c7d7e', 0.7),
        ball(0, h + 0.05, 0, 0.62, light, 1.15, true),
        cyl(0, h + 0.62, 0, 0.5, 0.22, shade(colors.accent, -0.2), 0.2),
      ];
    }
    case 'crater': {
      const base = colors.land?.grass ?? '#7c818a';
      const rim = shade(base, 0.16);
      const pit = shade(base, -0.32);
      const wide = Math.max(2.8, w);
      return [
        cyl(0, 0, 0, wide, 0.18, rim, 0.94),
        cyl(0, 0.14, 0, wide * 0.74, 0.12, shade(base, -0.14), 0.9),
        cyl(0, 0.18, 0, wide * 0.56, 0.08, pit, 1),
        ball(-wide * 0.36, 0.18, wide * 0.18, 0.45, shade(base, -0.1), 0.75),
        ball(wide * 0.32, 0.18, -wide * 0.22, 0.38, rim, 0.72),
      ];
    }
    case 'floodlight':
      return [
        cyl(0, 0, 0, 0.62, 0.35, STEEL, 0.85),
        cyl(0, 0.35, 0, 0.18, 4.4, SHELL, 0.78),
        box(0, 4.7, 0, 0.95, 0.22, 0.32, STEEL),
        box(-0.28, 4.68, 0.18, 0.32, 0.24, 0.08, '#fff7dc', true),
        box(0.28, 4.68, 0.18, 0.32, 0.24, 0.08, '#fff7dc', true),
      ];
    case 'antenna-tower':
      return [
        box(0, 0, 0, 1.8, 0.36, 1.8, STEEL),
        box(-0.55, 0.36, -0.55, 0.14, 7.2, 0.14, SHELL),
        box(0.55, 0.36, -0.55, 0.14, 7.2, 0.14, SHELL),
        box(-0.55, 0.36, 0.55, 0.14, 7.2, 0.14, SHELL),
        box(0.55, 0.36, 0.55, 0.14, 7.2, 0.14, SHELL),
        ...[2.2, 4.4, 6.4].map((y) => box(0, y, 0, 1.25, 0.12, 1.25, '#8c99a6')),
        cyl(0, 7.55, 0, 0.14, 2.2, SHELL, 0.4),
        ball(0, 9.75, 0, 0.28, '#ff5a4a', 1, true),
        cyl(0.75, 5.1, 0, 1.4, 0.12, '#cfd8e0', 0.65),
      ];
    case 'solar-array':
      return [
        box(0, 0, 0, 0.42, 1.0, 0.42, STEEL),
        box(0, 0.95, 0, Math.max(2.6, w), 0.12, Math.max(1.8, d), '#1e3556'),
        box(-0.65, 1.02, 0, 0.06, 0.08, Math.max(1.8, d) - 0.1, '#a9c7df'),
        box(0.65, 1.02, 0, 0.06, 0.08, Math.max(1.8, d) - 0.1, '#a9c7df'),
        box(0, 1.02, 0, Math.max(2.6, w) - 0.1, 0.08, 0.06, '#a9c7df'),
      ];
    case 'basalt-mesa': {
      const rock = colors.land?.grass ? shade(colors.land.grass, -0.22) : '#6d4332';
      const top = colors.land?.grass ? shade(colors.land.grass, 0.06) : '#a86446';
      const mw = Math.max(2.6, w);
      const md = Math.max(2.2, d);
      return [
        cyl(0, 0, 0, mw, 1.6, rock, 0.84),
        cyl(0.25, 1.6, -0.1, mw * 0.82, 1.4, shade(rock, 0.08), 0.86),
        cyl(0.3, 3.0, -0.15, mw * 0.68, 0.45, top, 0.96),
        ball(-mw * 0.42, 0.25, md * 0.3, 0.95, shade(rock, -0.06), 0.65),
        ball(mw * 0.38, 0.2, -md * 0.26, 0.72, top, 0.68),
      ];
    }
    case 'standing-crystal': {
      const lights = colors.land?.lights ?? ['#7ef0dc', '#b89cff'];
      const main = lights[Math.floor(rnd() * lights.length)]!;
      const alt = lights[(Math.floor(rnd() * lights.length) + 1) % lights.length]!;
      return [
        cyl(0, 0, 0, 1.45, 0.42, '#49526b', 0.82),
        cyl(0, 0.4, 0, 0.68, 3.2 + rnd() * 1.1, main, 0.22, true),
        cyl(-0.46, 0.35, 0.18, 0.42, 1.85 + rnd() * 0.6, alt, 0.25, true),
        cyl(0.42, 0.35, -0.16, 0.36, 1.45 + rnd() * 0.5, shade(main, 0.14), 0.24, true),
      ];
    }
    case 'ley-stone': {
      const stone = colors.land?.walls?.[0] ?? '#6e768f';
      const glow = colors.land?.lights?.[0] ?? '#7ef0dc';
      return [
        cyl(0, 0, 0, 1.8, 0.24, shade(stone, -0.2), 0.9),
        box(0, 0.24, 0, 0.95, 2.55, 0.48, stone),
        box(0, 1.45, 0.25, 0.52, 0.68, 0.06, glow, true),
        cyl(0, 2.75, 0, 0.95, 0.42, shade(stone, 0.08), 0.45),
        ball(0, 3.15, 0, 0.28, glow, 1, true),
      ];
    }
    case 'ice-vent': {
      const base = colors.land?.grass ? shade(colors.land.grass, -0.15) : '#6b7280';
      return [
        cyl(0, 0, 0, 2.2, 0.42, base, 0.72),
        cyl(0, 0.38, 0, 1.25, 0.32, '#a7d9ec', 0.8),
        cyl(0, 0.68, 0, 0.58, 0.12, '#dff6ff', 1, true),
        ball(0.12, 1.35, -0.05, 0.72, '#e2f4ff', 0.85),
        ball(-0.18, 2.05, 0.08, 0.54, '#eaf8ff', 0.78),
      ];
    }
    case 'derelict-probe':
      return [
        // Gold-foil scout body tilted slightly on splayed legs
        cyl(0, 0.65, 0, 1.3, 0.85, '#c99c3c', 0.92),
        box(-0.72, 0.02, 0.55, 0.12, 0.95, 0.12, STEEL),
        box(0.72, 0.02, 0.55, 0.12, 0.95, 0.12, STEEL),
        box(-0.72, 0.02, -0.55, 0.12, 0.95, 0.12, STEEL),
        box(0.72, 0.02, -0.55, 0.12, 0.95, 0.12, STEEL),
        cyl(0, 1.5, 0, 1.15, 0.16, '#cfd6de', 0.5),
        cyl(0.28, 1.62, -0.1, 0.1, 1.25, SHELL, 0.6),
        ball(0.28, 2.86, -0.1, 0.22, '#ffae42', 1, true),
      ];
    case 'ruin-monolith': {
      const stone = '#968773';
      return [
        box(0, 0, 0, 2.4, 0.32, 1.9, shade(stone, -0.18)),
        box(-0.72, 0.32, -0.2, 0.62, 2.25, 0.58, stone),
        box(0.68, 0.32, 0.1, 0.58, 1.55, 0.56, shade(stone, 0.08)),
        box(-0.08, 2.45, -0.2, 1.55, 0.38, 0.54, shade(stone, -0.06)),
        box(0.18, 0.32, 0.45, 0.85, 0.46, 0.42, shade(stone, -0.12)),
      ];
    }
    case 'surface-rover': {
      // Six-wheeled pressurized exploration rover with gold-foil chassis, tinted canopy, LED headlights, solar roof & sample rack.
      const wheel = (x: number, z: number): PropPart[] => [
        box(x > 0 ? x - 0.18 : x + 0.18, 0.32, z, 0.24, 0.12, 0.12, STEEL),
        box(x, 0.0, z, 0.28, 0.62, 0.62, INK),
        box(x, 0.14, z, 0.32, 0.32, 0.32, '#697482'),
      ];
      return [
        ...wheel(-1.0, -1.15),
        ...wheel(1.0, -1.15),
        ...wheel(-1.0, 0),
        ...wheel(1.0, 0),
        ...wheel(-1.0, 1.15),
        ...wheel(1.0, 1.15),
        // Chassis & gold foil thermal belly
        box(0, 0.44, 0, 1.66, 0.24, 3.25, '#c99c3c'),
        // Pressurized main cabin
        box(0, 0.68, 0.08, 1.62, 0.96, 2.35, SHELL),
        box(0, 1.64, 0.08, 1.48, 0.1, 2.1, '#bcc7d2'),
        // Accent band
        box(0, 0.88, 0.08, 1.66, 0.16, 2.38, '#d97832'),
        // Front visor canopy + subtle cyan console glow
        box(0, 1.0, 1.24, 1.38, 0.56, 0.14, '#182430'),
        box(0, 1.06, 1.29, 1.24, 0.42, 0.06, '#3b647d'),
        box(-0.34, 1.08, 1.32, 0.36, 0.14, 0.03, CYAN, true),
        // Twin nose headlights
        box(-0.56, 0.72, 1.64, 0.28, 0.16, 0.1, '#fff6d8', true),
        box(0.56, 0.72, 1.64, 0.28, 0.16, 0.1, '#fff6d8', true),
        // Roof solar array & comms mast
        box(0, 1.78, -0.32, 1.56, 0.08, 1.25, '#1e3556'),
        box(0, 1.84, -0.32, 1.44, 0.04, 0.06, '#a9c7df'),
        cyl(0.54, 1.72, 0.68, 0.08, 0.68, STEEL),
        ball(0.54, 2.4, 0.68, 0.14, '#ffae42', 1, true),
        // Rear sample rack & O2 tank
        box(0, 0.7, -1.36, 1.4, 0.56, 0.52, STEEL),
        cyl(-0.36, 0.76, -1.36, 0.28, 0.62, '#c8d6e2'),
        cyl(0.36, 0.76, -1.36, 0.28, 0.62, '#4a8ea8'),
      ];
    }
    case 'ley-carriage': {
      // Carved timber-and-brass carriage buoyed by crystal air-ward rings and a glowing prow lantern.
      const brass = '#c9a04c';
      const timber = '#5c4130';
      const ward = colors.land?.lights?.[0] ?? '#7ef0dc';
      const alt = colors.land?.lights?.[1] ?? '#b89cff';
      return [
        // Levitation runners / crystal pads
        box(-0.88, 0.1, 0, 0.2, 0.14, 2.9, brass),
        box(0.88, 0.1, 0, 0.2, 0.14, 2.9, brass),
        box(-0.88, 0.02, -0.9, 0.26, 0.12, 0.52, ward, true),
        box(0.88, 0.02, -0.9, 0.26, 0.12, 0.52, ward, true),
        box(-0.88, 0.02, 0.9, 0.26, 0.12, 0.52, ward, true),
        box(0.88, 0.02, 0.9, 0.26, 0.12, 0.52, ward, true),
        // Timber hull & brass trim
        box(0, 0.34, 0, 1.66, 0.68, 3.0, timber),
        box(0, 0.98, 0, 1.74, 0.1, 3.08, brass),
        // Side specimen panniers
        box(-0.96, 0.44, -0.45, 0.26, 0.5, 0.92, '#4b362b'),
        box(0.96, 0.44, -0.45, 0.26, 0.5, 0.92, '#4b362b'),
        // Arched crystal air-ward canopy ribs
        box(-0.74, 1.04, 0.42, 0.1, 0.78, 0.1, brass),
        box(0.74, 1.04, 0.42, 0.1, 0.78, 0.1, brass),
        box(-0.74, 1.04, -0.62, 0.1, 0.78, 0.1, brass),
        box(0.74, 1.04, -0.62, 0.1, 0.78, 0.1, brass),
        cyl(0, 1.72, -0.1, 1.54, 0.14, brass, 0.96),
        cyl(0, 1.78, -0.1, 1.38, 0.16, ward, 0.9, true),
        // Rear resonance crystal spire
        cyl(0, 1.02, -1.25, 0.42, 1.05, alt, 0.24, true),
        // Glowing prow rune lantern
        cyl(0, 0.66, 1.58, 0.1, 0.52, brass),
        ball(0, 1.24, 1.58, 0.26, ward, 1, true),
      ];
    }
    case 'isru-refinery': {
      // Twin electrolysis LOX/CH4 tanks, central Sabatier column, manifold piping, solar wings & green status beacon.
      return [
        box(0, 0, 0, 3.0, 0.26, 2.3, STEEL),
        // Twin vertical insulated tanks
        cyl(-0.85, 0.26, 0, 1.05, 2.25, SHELL, 0.96),
        cyl(-0.85, 1.4, 0, 1.1, 0.18, CYAN, 1, true),
        ball(-0.85, 2.38, 0, 0.98, '#cfd8e0', 0.55),
        cyl(0.85, 0.26, 0, 1.05, 2.25, SHELL, 0.96),
        cyl(0.85, 1.4, 0, 1.1, 0.18, AMBER, 1, true),
        ball(0.85, 2.38, 0, 0.98, '#cfd8e0', 0.55),
        // Central Sabatier reactor column & manifold bar
        cyl(0, 0.26, 0.12, 0.56, 2.75, '#4c5968', 0.88),
        box(0, 1.12, 0.22, 1.9, 0.16, 0.2, '#8b99a8'),
        box(0, 0.68, 0.55, 1.35, 0.34, 0.42, '#2d3744'),
        box(0, 0.78, 0.78, 0.86, 0.14, 0.06, '#5fe38e', true),
        // Solar condenser wings behind tanks
        box(-0.92, 0.85, -1.2, 1.25, 0.95, 0.1, '#1e3556'),
        box(0.92, 0.85, -1.2, 1.25, 0.95, 0.1, '#1e3556'),
        // Status mast
        cyl(0, 3.0, 0.12, 0.08, 0.8, STEEL),
        ball(0, 3.82, 0.12, 0.18, '#5fe38e', 1, true),
      ];
    }
    case 'aether-crucible': {
      // Stone dais, burnished brass alembic rings, luminous crystal distillation vat & floating resonance shard.
      const brass = '#c9a04c';
      const stone = colors.land?.walls?.[0] ?? '#6e6a8f';
      const teal = colors.land?.lights?.[0] ?? '#7ef0dc';
      const violet = colors.land?.lights?.[1] ?? '#c5a8ff';
      return [
        cyl(0, 0, 0, 2.55, 0.34, shade(stone, -0.18), 0.92),
        cyl(0, 0.34, 0, 2.05, 0.2, brass, 0.95),
        // Crystal distillation vat
        cyl(0, 0.54, 0, 1.24, 1.48, teal, 0.88, true),
        cyl(0, 1.15, 0, 1.42, 0.16, brass, 1),
        cyl(0, 1.98, 0, 1.38, 0.18, brass, 1),
        // Twin arcane conduit pillars
        cyl(-1.05, 0.34, 0, 0.28, 2.25, stone, 0.8),
        cyl(1.05, 0.34, 0, 0.28, 2.25, stone, 0.8),
        ball(-1.05, 2.66, 0, 0.26, violet, 1, true),
        ball(1.05, 2.66, 0, 0.26, violet, 1, true),
        // Overhead alembic ring & hovering shard
        cyl(0, 2.48, 0, 1.95, 0.14, brass, 1),
        cyl(0, 2.82, 0, 0.52, 0.88, violet, 0.22, true),
      ];
    }
    case 'hydro-bay': {
      // Brushed steel tiered LED grow bay with 3 lush hydroponic trays and reservoir tank.
      const tray = (y: number): PropPart[] => [
        box(0, y, 0, 1.88, 0.12, 0.96, '#394652'),
        box(0, y + 0.12, 0, 1.72, 0.16, 0.82, '#44a85a'),
        box(-0.48, y + 0.24, 0.08, 0.56, 0.16, 0.56, '#62c96f'),
        box(0.24, y + 0.24, -0.06, 0.72, 0.18, 0.62, '#53ba64'),
        // Overhead LED grow bar
        box(0, y + 0.52, 0, 1.76, 0.06, 0.22, '#e4f6ff', true),
        box(0, y + 0.56, 0.08, 1.66, 0.03, 0.06, '#f0c4ff', true),
      ];
      return [
        // Base nutrient reservoir
        box(0, 0, 0, 1.92, 0.34, 1.0, STEEL),
        box(0, 0.08, 0.44, 1.5, 0.18, 0.08, CYAN, true),
        // Vertical frame uprights
        box(-0.92, 0, -0.44, 0.1, 2.12, 0.1, STEEL),
        box(0.92, 0, -0.44, 0.1, 2.12, 0.1, STEEL),
        box(-0.92, 0, 0.44, 0.1, 2.12, 0.1, STEEL),
        box(0.92, 0, 0.44, 0.1, 2.12, 0.1, STEEL),
        box(0, 2.04, 0, 1.94, 0.1, 1.0, '#4c5968'),
        ...tray(0.36),
        ...tray(0.96),
        ...tray(1.48),
      ];
    }
    case 'ley-garden': {
      // Carved stone-and-brass moonlit terrarium with glowing moss, starlight herbs, and floating crystal orbs.
      const brass = '#c9a04c';
      const stone = colors.land?.walls?.[0] ?? '#5c5875';
      const teal = colors.land?.lights?.[0] ?? '#7ef0dc';
      const violet = colors.land?.lights?.[1] ?? '#c5a8ff';
      return [
        box(0, 0, 0, 1.96, 0.46, 1.12, shade(stone, -0.18)),
        box(0, 0.46, 0, 2.04, 0.1, 1.2, brass),
        // Luminous moss & starlight herb bed
        box(0, 0.56, 0, 1.76, 0.14, 0.92, '#3a8f85'),
        ball(-0.48, 0.78, 0.06, 0.42, '#57c9b6', 0.8),
        ball(0.18, 0.82, -0.08, 0.48, '#47b8a8', 0.85),
        ball(0.58, 0.74, 0.12, 0.36, '#7ef0dc', 0.75, true),
        // Arched brass trellis & glowing crystal orbs
        cyl(-0.82, 0.56, -0.34, 0.1, 1.38, brass),
        cyl(0.82, 0.56, -0.34, 0.1, 1.38, brass),
        box(0, 1.9, -0.34, 1.76, 0.1, 0.12, brass),
        ball(-0.42, 1.56, -0.22, 0.22, teal, 1, true),
        ball(0.02, 1.68, -0.2, 0.26, violet, 1, true),
        ball(0.46, 1.54, -0.22, 0.22, teal, 1, true),
      ];
    }
  }
}

/** Pressurized lunar/Martian habitat dome with airlock vestibule and viewport ring. */
export function buildOutpostDome(w: number, d: number, rnd: () => number, named = false, land?: GroundLand): PropPart[] {
  const hull = shade(land?.walls?.[0] ?? '#cfd6de', rnd() * 0.06 - 0.03);
  const rim = shade(land?.walls?.[1] ?? '#5e6b78', -0.14);
  const dia = Math.min(w, d);
  const parts: PropPart[] = [
    cyl(0, 0, 0, dia * 0.96, 0.55, rim, 0.96),
    cyl(0, 0.55, 0, dia * 0.9, 1.4, hull, 0.94),
    ball(0, 1.25, 0, dia * 0.9, shade(hull, 0.08), 0.62),
    // Ribbed structural dome bands & amber/cyan habitat glow
    cyl(0, 1.75, 0, dia * 0.92, 0.18, rim, 1),
    cyl(0, 1.95, 0, dia * 0.88, 0.22, '#9cecff', 1, true),
    // Front airlock vestibule
    box(0, 0, d * 0.34, Math.min(3.4, w * 0.42), 2.3, d * 0.34, shade(hull, -0.06)),
    box(0, 2.3, d * 0.34, Math.min(3.6, w * 0.45), 0.18, d * 0.36, rim),
    box(0, 0.05, d * 0.51, 1.5, 2.05, 0.12, '#2d3744'),
    box(0, 0.35, d * 0.53, 0.95, 1.4, 0.08, '#9cecff', true),
  ];
  if (named) parts.push(box(0, 2.55, d * 0.5, Math.min(w - 0.8, 5.2), 0.58, 0.18, '#26303d'));
  return parts;
}

/** Arcane crystal-spired sanctum or fey twilight dwelling. */
export function buildCrystalSpire(w: number, d: number, floors: number, rnd: () => number, named = false, land?: GroundLand): PropPart[] {
  const stone = shade(land?.walls?.[0] ?? '#6e6a8f', rnd() * 0.06 - 0.03);
  const dark = shade(land?.walls?.[1] ?? '#43405c', -0.1);
  const glow = (land?.lights ?? ['#7ae8ff', '#d4a6ff'])[Math.floor(rnd() * (land?.lights?.length ?? 2))]!;
  const dia = Math.min(w, d);
  const h = 2.8 + floors * 1.4;
  const parts: PropPart[] = [
    cyl(0, 0, 0, dia * 0.92, 0.55, dark, 0.94),
    cyl(0, 0.55, 0, dia * 0.8, h, stone, 0.72),
    cyl(0, h + 0.5, 0, dia * 0.64, 2.2, shade(dark, 0.08), 0.2),
    ball(0, h + 2.65, 0, 0.65, glow, 1.1, true),
    // Glowing rune bands
    cyl(0, h * 0.45, 0, dia * 0.74, 0.18, glow, 1, true),
    cyl(0, h * 0.85, 0, dia * 0.62, 0.16, glow, 1, true),
    // Arched doorway
    box(0, 0, d * 0.36, 1.75, 2.35, 0.36, dark),
    box(0, 0.1, d * 0.55, 1.25, 2.05, 0.08, glow, true),
  ];
  if (named) parts.push(box(0, 2.65, d * 0.48, Math.min(w - 0.6, 5.2), 0.58, 0.18, '#2d2842'));
  return parts;
}

/** Barren lunar/Martian props — suppresses Earth foliage completely. */
export function barrenVersion(kind: PropKind, w: number, _d: number, { land }: PropColors, rnd: () => number): PropPart[] | null {
  switch (kind) {
    case 'tree':
    case 'oak':
    case 'pine':
    case 'birch':
    case 'dead-tree':
      return buildSpaceProp(
        'space-rock',
        Math.max(0.9, w),
        Math.max(0.9, w),
        { wood: '', woodDark: '', fabric: '', accent: '', trim: '', land },
        rnd,
      );
    case 'bush':
    case 'fern':
    case 'grass':
    case 'flowers':
    case 'reeds':
      return [ball(0, 0, 0, 0.45 + rnd() * 0.35, shade(land?.grass ?? '#8b909a', -0.14), 0.65)];
    default:
      return null;
  }
}

/** Fey twilight grove flora — glowing teal/violet canopies & mossy rune stones. */
export function feyVersion(kind: PropKind, w: number, d: number, colors: PropColors, rnd: () => number): PropPart[] | null {
  const leaves = colors.land?.leaves ?? ['#47b8a8', '#83c2ff', '#a88cf0'];
  const lights = colors.land?.lights ?? ['#7ef0dc', '#b89cff'];
  const leaf = shade(leaves[Math.floor(rnd() * leaves.length)]!, rnd() * 0.14 - 0.07);
  const glow = lights[Math.floor(rnd() * lights.length)]!;
  switch (kind) {
    case 'tree':
    case 'oak':
    case 'pine':
    case 'birch':
      return [
        cyl(0, 0, 0, 0.5, 3.8 + rnd() * 1.4, colors.land?.stem ?? '#2f3d4f', 0.45),
        clump(0, 3.6, 0, 2.5 + rnd() * 0.8, 1.8, leaf, Math.floor(rnd() * 999), 'small'),
        ball(0.45, 3.3, 0.4, 0.36, glow, 1, true),
        ball(-0.5, 4.1, -0.25, 0.28, glow, 1, true),
      ];
    case 'street-lamp':
      return buildSpaceProp('glow-pod', w, d, colors, rnd);
    case 'flowers':
      return [
        [-0.25, 0.08],
        [0.05, -0.12],
        [0.28, 0.1],
      ].flatMap(([x, z]) => [cyl(x!, 0, z!, 0.04, 0.32, '#3a6b68'), ball(x!, 0.38, z!, 0.14, glow, 1, true)]);
    case 'grass':
      return grassTuft(rnd, 0.85, '#3b736f', '#6fd8c6');
    default:
      return null;
  }
}

/** The same thing there, or null where the usual shape will do. */
export function otherworldVersion(kind: PropKind, w: number, _d: number, { land }: PropColors, rnd: () => number): PropPart[] | null {
  const leaves = land?.leaves ?? LEAVES;
  const leaf = shade(leaves[Math.floor(rnd() * leaves.length)]!, rnd() * 0.16 - 0.08);
  if (land?.grows === 'caps') return cappedVersion(kind, w, leaf, land, rnd);
  const COPPER = land?.copper ?? COPPER_LEAF;
  switch (kind) {
    case 'tree':
    case 'oak': {
      // Shelves of leaf, one over the other.
      const h = 3 + rnd() * 1.6;
      const r = 3.2 + rnd() * 1.4;
      return [
        cyl(0, 0, 0, 0.6, h + 1.3, '#7a5a72', 0.4),
        cyl(0.2, h - 1, 0.1, r * 0.8, 0.5, shade(leaf, -0.12), 1.25),
        cyl(-0.25, h, -0.1, r * 1.05, 0.6, leaf, 1.15),
        cyl(0.1, h + 1.1, 0, r * 0.7, 0.55, shade(leaf, 0.14), 0.7),
      ];
    }
    case 'pine': {
      // Tall fronds that curl open at the top.
      const h = 5 + rnd() * 3;
      return [
        cyl(0, 0, 0, 0.36, h, '#6d6f92', 0.5),
        ...[0.45, 0.68, 0.88].map((k, i) => cyl(0, h * k, 0, 0.7, 0.7, shade(leaf, i * 0.09 - 0.05), 3.2 - i * 0.7)),
        ball(0, h - 0.1, 0, 0.7, '#f0c36a', 1, true),
      ];
    }
    case 'birch':
      return [
        cyl(0, 0, 0, 0.22, 2.6 + rnd(), '#d8cfe2', 0.8),
        clump(0, 2.3, 0, 1.5, 1.2, shade(COPPER, rnd() * 0.14 - 0.07), 1, 'small'),
        clump(-0.45, 3.1, -0.1, 0.95, 0.76, shade(COPPER, -0.08), 2, 'small'),
        clump(0.45, 2.95, 0.1, 1.1, 0.88, shade(COPPER, 0.14), 3, 'small'),
      ];
    case 'bush':
      return [-0.3, 0.02, 0.32].map((x, i) => cyl(x * w, 0, i % 2 ? 0.1 : -0.06, 0.22, 0.5 + rnd() * 0.4, shade(leaf, i * 0.08), 3));
    case 'fern':
      return [
        blades(0, 0, 1, 0.55, shade(leaf, -0.2), leaf, 8, Math.floor(rnd() * 999), true),
        ...[-0.2, 0.05, 0.26].map((x) => cyl(x, 0, 0.1, 0.05, 0.55 + rnd() * 0.3, COPPER, 0.6)),
      ];
    case 'grass':
      return grassTuft(rnd, 0.9, '#7f5f96', '#b689bd');
    case 'flowers': {
      const c = ['#ffd58a', '#8ff0d8', '#f29a7e', '#e8e2ff'][Math.floor(rnd() * 4)]!;
      return [
        [-0.3, 0.1],
        [0.02, -0.14],
        [0.28, 0.12],
      ].flatMap(([x, z]) => [cyl(x!, 0, z!, 0.04, 0.3, '#4c8d85'), cyl(x!, 0.28, z!, 0.07, 0.13, c, 2.6)]);
    }
    case 'reeds':
      return [-0.5, -0.05, 0.4].map((x, i) => blades(x, (i % 2) * 0.16, 0.45, 1 + rnd() * 0.7, '#4c9c8a', COPPER, 7, Math.floor(rnd() * 999)));
    case 'dead-tree':
      return [cyl(0, 0, 0, 0.5, 2.6, '#8d7f9e', 0.35), cyl(0.3, 1.2, 0, 0.18, 1.5, '#8d7f9e', 0.3)];
    default:
      return null;
  }
}

/** A small ship on its legs, nose toward +X and its way in at +Z. */
export function buildCraft(
  w: number,
  d: number,
  { hull, trim, light }: { hull: string; trim: string; light: string },
  { named = false, flying = false } = {},
): PropPart[] {
  const parts: PropPart[] = [];
  const b = (x: number, y: number, z: number, bw: number, h: number, bd: number, c: string, glow = false) =>
    parts.push({ s: 'box', x, y, z, w: bw, h, d: bd, c, ...(glow ? { glow } : {}) });
  const [L, D] = [w * 0.66, d * 0.5];
  // Belly, body and spine, each a little shorter than the last.
  b(-w * 0.04, 0.75, 0, L * 0.92, 0.5, D * 0.8, shade(trim, -0.15));
  b(-w * 0.04, 1.15, 0, L, 1.7, D, hull);
  b(-w * 0.07, 2.85, 0, L * 0.8, 0.75, D * 0.74, shade(hull, 0.1));
  b(-w * 0.13, 3.6, 0, L * 0.46, 0.45, D * 0.44, shade(hull, -0.08));
  b(-w * 0.04, 1.9, 0, L + 0.06, 0.16, D + 0.06, trim);
  // The nose steps down to a point, with the bridge's window over it.
  const nose = L / 2 - w * 0.04;
  b(nose + w * 0.045, 1.2, 0, w * 0.09, 1.35, D * 0.8, shade(hull, 0.04));
  b(nose + w * 0.115, 1.3, 0, w * 0.06, 0.95, D * 0.55, shade(hull, 0.08));
  b(nose + w * 0.155, 1.42, 0, w * 0.03, 0.6, D * 0.32, trim);
  b(nose - w * 0.02, 2.55, 0, w * 0.07, 0.75, D * 0.62, '#22364a');
  b(nose + w * 0.018, 2.6, 0, w * 0.02, 0.5, D * 0.5, '#8fdcf5', true);
  // Windows along the side.
  for (const side of [1, -1])
    for (let i = 0; i < 5; i++)
      if (side < 0 || i !== 2) b(-w * 0.26 + i * w * 0.1, 2.2, side * (D / 2 + 0.03), w * 0.045, 0.42, 0.06, '#ffe6b8', true);
  // Stub wings, each with an engine on its end.
  for (const side of [1, -1]) {
    const z = side * (D / 2 + d * 0.1);
    b(-w * 0.2, 1.45, z, w * 0.22, 0.24, d * 0.2, trim);
    const at = side * (d / 2 - d * 0.085);
    b(-w * 0.22, 1, at, w * 0.26, 1.15, d * 0.15, shade(hull, -0.05));
    b(-w * 0.22 + w * 0.14, 1.15, at, w * 0.03, 0.85, d * 0.12, INK);
    b(-w * 0.22 - w * 0.135, 1.15, at, w * 0.02, 0.85, d * 0.12, light, true);
    b(-w * 0.28, 2.15, at, w * 0.1, 0.9, 0.16, trim);
  }
  b(-w * 0.04 - L / 2 - 0.12, 1.35, 0, 0.3, 1.2, D * 0.5, INK);
  b(-w * 0.04 - L / 2 - 0.28, 1.5, 0, 0.12, 0.9, D * 0.4, light, true);
  // Legs, folded away in flight.
  for (const [x, z] of flying
    ? []
    : ([
        [w * 0.2, 0],
        [-w * 0.2, D * 0.36],
        [-w * 0.2, -D * 0.36],
      ] as const)) {
    parts.push({ s: 'cyl', x, y: 0.12, z, w: 0.3, h: 0.7, d: 0.3, c: STEEL });
    parts.push({ s: 'cyl', x, y: 0, z, w: 0.9, h: 0.14, d: 0.9, c: INK });
  }
  // The lock you go in by, down at the ground.
  const lock = d / 2 - D / 2;
  b(0, 0, D / 2 + lock / 2, 3.4, 2.75, lock, shade(hull, -0.03));
  b(0, 2.75, D / 2 + lock / 2, 3.6, 0.2, lock + 0.1, trim);
  b(0, 0, d / 2 + 0.04, 1.7, 2.4, 0.1, light, true);
  b(0, 0, d / 2 + 0.06, 1.4, 2.25, 0.14, shade(trim, -0.35));
  b(0, 0.25, d / 2 + 0.08, 0.9, 1.7, 0.16, '#9fd6ea', true);
  b(0, 0, d / 2 + 0.5, 2.2, 0.07, 1, STEEL);
  if (named) b(0, 2.78, d / 2 + 0.09, 3.2, 0.62, 0.18, '#1b2330');
  return parts;
}

/** A house that was grown on a frame: drums of pale shell under a wide leaf roof, light coming through the seams. */
export function buildGrownHouse(w: number, d: number, floors: number, rnd: () => number, named = false, shop = false, land?: GroundLand): PropPart[] {
  if (land?.builds === 'shells') return buildShellHouse(w, d, floors, rnd, named, shop, land);
  const wall = shade(['#e6d6c4', '#d9c6d6', '#cfd8cf', '#e3cdb4'][Math.floor(rnd() * 4)]!, rnd() * 0.08 - 0.04);
  const roof = [...LEAVES, COPPER_LEAF][Math.floor(rnd() * 4)]!;
  const light = ['#ffd58a', '#8ff0d8'][Math.floor(rnd() * 2)]!;
  const parts: PropPart[] = [];
  const b = (x: number, y: number, z: number, bw: number, h: number, bd: number, c: string, glow = false) =>
    parts.push({ s: 'box', x, y, z, w: bw, h, d: bd, c, ...(glow ? { glow } : {}) });
  const r = Math.min(w, d);
  const H = 2.7;
  // A low hall in front of the drum it grew out of.
  b(0, 0, d * 0.12, w, H, d * 0.76, wall);
  b(0, 0, d * 0.12, w + 0.16, 0.35, d * 0.76 + 0.16, shade(wall, -0.3));
  b(0, H, d * 0.12, w + 0.7, 0.24, d * 0.76 + 0.7, roof);
  b(0, H + 0.24, d * 0.12, w * 0.86, 0.22, d * 0.62, shade(roof, 0.12));
  const tall = H + 0.6 + floors * 1.5;
  parts.push({ s: 'cyl', x: -w * 0.14, y: 0, z: -d * 0.12, w: r * 0.74, h: tall, d: r * 0.74, c: shade(wall, 0.05), taper: 0.86 });
  parts.push({ s: 'cyl', x: -w * 0.14, y: tall - 0.55, z: -d * 0.12, w: r * 0.655, h: 0.24, d: r * 0.655, c: light, glow: true });
  parts.push({ s: 'cyl', x: -w * 0.14, y: tall, z: -d * 0.12, w: r * 0.95, h: 0.3, d: r * 0.95, c: roof });
  parts.push({ s: 'cyl', x: -w * 0.14, y: tall + 0.3, z: -d * 0.12, w: r * 0.8, h: 1.1, d: r * 0.8, c: shade(roof, 0.1), taper: 0.25 });
  parts.push({ s: 'ball', x: -w * 0.14, y: tall + 1.25, z: -d * 0.12, w: 0.42, h: 0.42, d: 0.42, c: light, glow: true });
  // Round windows and a door with a lit rim.
  const front = d * 0.5;
  const each = w / 2 - 1.2;
  for (const side of [1, -1]) {
    const x = side * (1 + each / 2);
    b(x, 0.75, front + 0.03, each * (shop ? 0.9 : 0.56), shop ? 1.45 : 1.05, 0.08, shade(wall, -0.36));
    b(x, 0.85, front + 0.05, each * (shop ? 0.9 : 0.56) - 0.2, shop ? 1.25 : 0.85, 0.1, light, true);
    b(side * (w / 2 + 0.03), 0.9, d * 0.1, 0.08, 0.95, d * 0.26, light, true);
  }
  b(0, 0, front + 0.04, 1.6, 2.35, 0.1, light, true);
  b(0, 0, front + 0.06, 1.3, 2.2, 0.14, '#6b4f66');
  b(0, 0, front + 0.45, 2, 0.08, 0.9, '#a596a8');
  if (named) b(0, 2.78, front + 0.4, Math.min(w - 0.6, 5.4), 0.62, 0.18, '#4a3b52');
  return parts;
}

/** What stands about where nothing has leaves: pale caps on stalks, lit from underneath, and blades of glass between. */
function cappedVersion(kind: PropKind, w: number, cap: string, land: GroundLand, rnd: () => number): PropPart[] | null {
  const stem = land.stem ?? '#e6dccf';
  const lights = land.lights ?? LIGHTS;
  const light = lights[Math.floor(rnd() * lights.length)]!;
  const glass = land.copper ?? '#a9d3e4';
  const one = (x: number, z: number, h: number, dia: number, thick = 0.4): PropPart[] => [
    cyl(x, 0, z, thick * 1.35, h * 0.2, shade(stem, -0.1), 0.72),
    cyl(x, h * 0.2, z, thick, h * 0.8, stem, 0.8),
    cyl(x, h - 0.14, z, dia * 0.8, 0.16, light, 1.12, true),
    ball(x, h - dia * 0.04, z, dia, cap, 0.36),
    ball(x, h + dia * 0.14, z, dia * 0.52, shade(cap, 0.16), 0.34),
  ];
  const blade = (x: number, z: number, h: number, c = glass) => cyl(x, 0, z, 0.13, h, c, 0.15);
  switch (kind) {
    case 'tree':
    case 'oak':
      return one(0, 0, 3.4 + rnd() * 2, 3.4 + rnd() * 1.6, 0.62);
    case 'pine':
      return [...one(0, 0, 6 + rnd() * 3, 2.6 + rnd(), 0.44), ...one(0.75, 0.2, 2.6 + rnd(), 1.4, 0.26)];
    case 'birch':
      return [...one(0, 0, 2.6 + rnd(), 1.7, 0.26), ...one(0.8, -0.1, 1.6 + rnd() * 0.6, 1.2, 0.2), ...one(-0.6, 0.15, 1.1 + rnd() * 0.5, 0.9, 0.18)];
    case 'bush':
      return [-0.4, -0.16, 0.08, 0.34].map((x, i) => blade(x * w, i % 2 ? 0.14 : -0.1, 0.8 + rnd() * 0.9, shade(glass, i * 0.07 - 0.08)));
    case 'fern':
      return [ball(-0.2, 0, 0, 0.5, shade(cap, 0.1), 0.8), ball(0.2, 0, 0.1, 0.34, cap, 0.85), ball(0.02, 0.32, 0.06, 0.12, light, 1, true)];
    case 'grass':
      return [-0.3, -0.06, 0.2].map((x, i) =>
        cyl(x, 0, ((i * 5) % 3) * 0.12 - 0.12, 0.05, 0.2 + rnd() * 0.24, i % 2 ? shade(stem, -0.12) : glass, 0.2),
      );
    case 'flowers':
      return [[-0.28, 0.08], [0.04, -0.12], [0.3, 0.1]].flatMap(([x, z]) => [cyl(x!, 0, z!, 0.03, 0.32 + rnd() * 0.2, stem), ball(x!, 0.4, z!, 0.11, light, 1, true)]); // prettier-ignore
    case 'reeds':
      return [-0.5, -0.2, 0.1, 0.42].map((x, i) => blade(x, (i % 2) * 0.16, 1.1 + rnd(), shade(glass, i * 0.05)));
    case 'dead-tree':
      return [cyl(0, 0, 0, 0.5, 2.2, shade(stem, -0.2), 0.7), cyl(0.5, 0, 0.2, 1.4, 0.3, shade(cap, -0.25), 0.5)];
    default:
      return null;
  }
}

/** A house in a coil of shells, each a little smaller than the last, with light in the seams. */
function buildShellHouse(w: number, d: number, floors: number, rnd: () => number, named: boolean, shop: boolean, land: GroundLand): PropPart[] {
  const walls = land.walls ?? ['#efe4da', '#e4d3dc', '#d9e0e6'];
  const wall = shade(walls[Math.floor(rnd() * walls.length)]!, rnd() * 0.06 - 0.03);
  const lights = land.lights ?? LIGHTS;
  const light = lights[Math.floor(rnd() * lights.length)]!;
  const rim = shade(wall, -0.34);
  const parts: PropPart[] = [];
  const b = (x: number, y: number, z: number, bw: number, h: number, bd: number, c: string, glow = false) =>
    parts.push({ s: 'box', x, y, z, w: bw, h, d: bd, c, ...(glow ? { glow } : {}) });
  const H = 2.6;
  // A low front to go in by, and the coil standing on it.
  b(0, 0, d * 0.1, w * 0.96, H, d * 0.8, wall);
  b(0, 0, d * 0.1, w * 0.96 + 0.14, 0.3, d * 0.8 + 0.14, rim);
  b(0, H, d * 0.1, w * 0.96 + 0.3, 0.16, d * 0.8 + 0.3, rim);
  const side = rnd() > 0.5 ? 1 : -1;
  const wide = Math.min(w, d);
  let [x, y, size] = [-side * w * 0.12, H - wide * 0.2, wide * 0.98];
  for (let i = 0; i < 3 + floors; i++) {
    parts.push({ s: 'ball', x, y, z: -d * 0.04, w: size, h: size * 0.66, d: size, c: shade(wall, 0.05 * (i % 2) + i * 0.02) });
    // Round panes along each turn of it.
    if (i)
      for (const k of [-0.62, 0, 0.62])
        parts.push({
          s: 'ball',
          x: x + Math.sin(k) * size * 0.47,
          y: y + size * 0.26,
          z: -d * 0.04 + Math.cos(k) * size * 0.47,
          w: 0.46,
          h: 0.46,
          d: 0.3,
          c: light,
          glow: true,
        });
    y += size * 0.42;
    x += side * size * 0.16;
    size *= 0.68;
  }
  const front = d * 0.5;
  const each = w / 2 - 1.3;
  for (const s of [1, -1]) {
    const at = s * (1 + each / 2);
    b(at, 0.75, front + 0.03, each * (shop ? 0.86 : 0.5), shop ? 1.4 : 1, 0.08, rim);
    b(at, 0.85, front + 0.05, each * (shop ? 0.86 : 0.5) - 0.2, shop ? 1.2 : 0.8, 0.1, light, true);
  }
  // Two doors, one behind the other, to keep the air in.
  // Kept nearly flush, or a camera across a narrow street ends up inside the doorway.
  b(0, 0, front + 0.01, 2.1, 2.45, 0.14, shade(wall, -0.1));
  b(0, 0, front + 0.05, 1.5, 2.2, 0.1, light, true);
  b(0, 0, front + 0.06, 1.24, 2.08, 0.14, '#4f5a78');
  b(0, 0, front + 0.9, 2, 0.08, 0.8, '#c9c1c4');
  if (named) b(0, H + 0.2, front + 0.4, Math.min(w - 0.6, 5.4), 0.62, 0.18, '#3d4560');
  return parts;
}
