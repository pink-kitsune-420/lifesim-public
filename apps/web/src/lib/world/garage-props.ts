// Procedural 2D/2.5D/3D prop geometry for era-matched vehicle workshops (Auto Garage, Steam Coachworks,
// Wainwright Forge, Artificer Bay, Rover Hangar) and visible vehicle modification overlays. Pure TS, rune-free.
import type { VehicleEra, VehicleModId } from '@lifesim/bundled';
import { box, cyl, type PropPart } from './prop-parts';

export const WORKSHOP_SPARK_COLOR: Readonly<Record<VehicleEra, string>> = {
  medieval: '#fb923c',
  industrial: '#fde047',
  modern: '#7dd3fc',
  arcane: '#67e8f9',
  scifi: '#38bdf8',
};

/** Era-matched vehicle maintenance, tuning, and manufacturing workshop bay assembly. */
export function vehicleWorkshopParts(era: VehicleEra): PropPart[] {
  switch (era) {
    case 'medieval':
      return [
        // Flagstone courtyard apron
        box(0, 0, 0, 5.4, 0.2, 4.4, '#78716c'),
        // Timber wainwright shed posts & pitched roof
        box(-2.1, 0.2, -1.6, 0.24, 2.75, 0.24, '#6b4226'),
        box(1.9, 0.2, -1.6, 0.24, 2.75, 0.24, '#6b4226'),
        box(-2.1, 0.2, 1.0, 0.24, 2.75, 0.24, '#6b4226'),
        box(1.9, 0.2, 1.0, 0.24, 2.75, 0.24, '#6b4226'),
        { s: 'gable', x: -0.1, y: 2.95, z: -0.3, w: 4.8, h: 1.05, d: 3.4, c: '#7c4f2b' },
        // Stone hearth forge with glowing coals
        box(-1.2, 0.2, -0.8, 1.5, 0.95, 1.15, '#57534e'),
        box(-1.2, 1.15, -0.8, 1.05, 0.16, 0.72, '#ea580c', true),
        cyl(-1.2, 1.31, -1.05, 0.45, 2.0, '#44403c', 0.75),
        // Heavy iron anvil on oak stump
        cyl(0.25, 0.2, 0.15, 0.56, 0.52, '#78350f'),
        box(0.25, 0.72, 0.15, 0.68, 0.28, 0.3, '#334155'),
        // Stacked oak wagon wheels
        cyl(1.45, 0.2, 0.4, 1.05, 0.16, '#8b5e34'),
        cyl(1.45, 0.36, 0.4, 0.96, 0.16, '#78350f'),
        // Timber workbench sawhorse
        box(0.8, 0.2, -0.85, 1.8, 0.78, 0.72, '#a16207'),
      ];
    case 'industrial':
      return [
        box(0, 0, 0, 5.6, 0.22, 4.6, '#57534e'),
        // Brick & iron coachworks bay
        box(-0.2, 0.22, -0.85, 4.6, 2.9, 2.5, '#8c4a3c'),
        box(-0.2, 3.12, -0.85, 4.9, 0.24, 2.8, '#3f3f46'),
        // Overhead iron hoist gantry
        box(-1.95, 0.22, 0.85, 0.22, 2.95, 0.22, '#334155'),
        box(1.55, 0.22, 0.85, 0.22, 2.95, 0.22, '#334155'),
        box(-0.2, 3.05, 0.85, 3.75, 0.22, 0.24, '#ca8a04'),
        // Coal forge & brass oil tank
        box(-1.25, 0.22, 0.65, 1.15, 0.92, 0.9, '#334155'),
        box(-1.25, 1.14, 0.65, 0.65, 0.16, 0.45, '#fb923c', true),
        cyl(1.55, 0.22, 0.95, 0.72, 1.65, '#ca8a04', 0.95),
        // Stacked spoked iron-rimmed wheels
        cyl(0.2, 0.22, 1.25, 0.95, 0.18, '#4b3621'),
        cyl(0.2, 0.4, 1.25, 0.88, 0.18, '#334155'),
      ];
    case 'arcane':
      return [
        // Indigo-and-brass glyph platform
        box(0, 0, 0, 5.4, 0.22, 4.4, '#312e81'),
        cyl(0, 0.22, 0.25, 3.2, 0.08, '#67e8f9', 1, true),
        // Four brass rune pylons framing the bay
        cyl(-1.9, 0.22, -1.3, 0.34, 2.8, '#ca8a04', 0.75),
        cyl(1.9, 0.22, -1.3, 0.34, 2.8, '#ca8a04', 0.75),
        cyl(-1.9, 0.22, 1.3, 0.34, 2.8, '#ca8a04', 0.75),
        cyl(1.9, 0.22, 1.3, 0.34, 2.8, '#ca8a04', 0.75),
        // Levitating cyan crystal hoist ring
        cyl(0, 2.55, 0.15, 2.2, 0.14, '#a5f3fc', 1, true),
        { s: 'ball', x: -1.9, y: 3.12, z: -1.3, w: 0.42, h: 0.56, d: 0.42, c: '#67e8f9', glow: true },
        { s: 'ball', x: 1.9, y: 3.12, z: -1.3, w: 0.42, h: 0.56, d: 0.42, c: '#67e8f9', glow: true },
        // Brass artificer workbench & aether flasks
        box(0, 0.22, -1.15, 2.3, 0.85, 0.78, '#7c3aed'),
        cyl(-0.6, 1.07, -1.15, 0.26, 0.52, '#67e8f9', 0.8, true),
        cyl(0.6, 1.07, -1.15, 0.26, 0.52, '#c4b5fd', 0.8, true),
      ];
    case 'scifi':
      return [
        box(0, 0, 0, 5.8, 0.22, 4.6, '#1e293b'),
        // White-and-cyan pressurized rover hangar gantry
        box(-2.2, 0.22, -1.2, 0.45, 3.2, 2.2, '#e2e8f0'),
        box(2.2, 0.22, -1.2, 0.45, 3.2, 2.2, '#e2e8f0'),
        box(0, 3.18, -1.2, 4.85, 0.34, 2.4, '#cbd5e1'),
        box(0, 3.12, -0.05, 3.6, 0.1, 0.16, '#38bdf8', true),
        // Twin yellow robotic weld arms
        box(-1.55, 1.65, -0.1, 0.24, 1.2, 0.24, '#eab308'),
        box(-1.1, 1.65, 0.35, 0.9, 0.22, 0.22, '#f59e0b'),
        box(1.55, 1.65, -0.1, 0.24, 1.2, 0.24, '#eab308'),
        box(1.1, 1.65, 0.35, 0.9, 0.22, 0.22, '#f59e0b'),
        // Diagnostic holographic console & power cells
        box(0, 0.22, -1.55, 1.5, 1.15, 0.6, '#334155'),
        box(0, 1.37, -1.55, 1.2, 0.52, 0.08, '#38bdf8', true),
        cyl(-1.6, 0.22, 1.25, 0.55, 1.1, '#0284c7', 0.95),
        cyl(1.6, 0.22, 1.25, 0.55, 1.1, '#0284c7', 0.95),
      ];
    case 'modern':
      return [
        // Concrete service apron
        box(0, 0, 0, 5.8, 0.2, 4.8, '#64748b'),
        // Twin-post red hydraulic lift
        box(-1.65, 0.2, -0.4, 0.34, 3.15, 0.34, '#dc2626'),
        box(0.85, 0.2, -0.4, 0.34, 3.15, 0.34, '#dc2626'),
        box(-0.4, 3.22, -0.4, 2.9, 0.22, 0.28, '#991b1b'),
        // Lift arms
        box(-0.4, 0.55, -0.4, 2.4, 0.14, 0.9, '#334155'),
        // Red rolling tool cabinet
        box(1.95, 0.2, -1.1, 1.15, 1.08, 0.68, '#b91c1c'),
        box(1.95, 1.28, -1.1, 1.18, 0.08, 0.7, '#e2e8f0'),
        // Stacked spare tires
        cyl(-1.95, 0.2, 1.25, 0.78, 0.24, '#1e293b'),
        cyl(-1.95, 0.44, 1.25, 0.78, 0.24, '#0f172a'),
        cyl(-1.95, 0.68, 1.25, 0.78, 0.24, '#1e293b'),
        // Blue lubricant drum & overhead LED work-bar
        cyl(2.05, 0.2, 0.75, 0.62, 0.98, '#1d4ed8', 0.98),
        box(-0.4, 3.12, -0.25, 2.1, 0.1, 0.16, '#e0f2fe', true),
        // Fuel dispenser pump on curb
        box(2.05, 0.2, 1.65, 0.72, 1.62, 0.52, '#f8fafc'),
        box(2.05, 1.15, 1.92, 0.56, 0.36, 0.06, '#38bdf8', true),
        box(2.05, 1.82, 1.65, 0.78, 0.2, 0.58, '#dc2626'),
      ];
  }
}

/** Visible aftermarket modifications attached directly to parked/driven vehicles. */
export function vehicleModOverlayParts(mods: readonly VehicleModId[] | undefined, w: number, d: number, h: number): PropPart[] {
  if (!mods?.length) return [];
  const out: PropPart[] = [];
  const set = new Set(mods);
  const hw = w / 2;
  const hd = d / 2;

  if (set.has('cargo-rack')) {
    out.push(
      box(-hw * 0.68, h - 0.02, -0.1, 0.08, 0.14, d * 0.55, '#334155'),
      box(hw * 0.68, h - 0.02, -0.1, 0.08, 0.14, d * 0.55, '#334155'),
      box(0, h + 0.08, -0.1, w * 0.72, 0.06, d * 0.55, '#475569'),
      box(-0.18, h + 0.14, -0.12, w * 0.36, 0.28, d * 0.26, '#d97706'),
      box(0.2, h + 0.14, -0.1, w * 0.3, 0.22, d * 0.22, '#0f766e'),
    );
  }
  if (set.has('reinforced-chassis')) {
    out.push(
      // Front heavy steel bullbar
      box(0, 0.38, hd + 0.08, w * 0.92, 0.5, 0.14, '#1e293b'),
      box(-hw * 0.75, 0.38, hd + 0.14, 0.12, 0.58, 0.14, '#64748b'),
      box(hw * 0.75, 0.38, hd + 0.14, 0.12, 0.58, 0.14, '#64748b'),
      // Side rock sliders
      box(-hw - 0.05, 0.28, 0, 0.1, 0.14, d * 0.68, '#334155'),
      box(hw + 0.05, 0.28, 0, 0.1, 0.14, d * 0.68, '#334155'),
    );
  }
  if (set.has('turbo-tune')) {
    out.push(
      // Hood intake scoop & twin rear chrome exhausts
      box(0, h * 0.62, hd * 0.45, w * 0.32, 0.14, d * 0.18, '#e2e8f0'),
      cyl(-hw * 0.45, 0.22, -hd - 0.08, 0.14, 0.26, '#cbd5e1'),
      cyl(hw * 0.45, 0.22, -hd - 0.08, 0.14, 0.26, '#cbd5e1'),
    );
  }
  if (set.has('offroad-tires')) {
    out.push(
      box(-hw - 0.06, 0.22, hd * 0.52, 0.14, 0.36, 0.68, '#1e293b'),
      box(hw + 0.06, 0.22, hd * 0.52, 0.14, 0.36, 0.68, '#1e293b'),
      box(-hw - 0.06, 0.22, -hd * 0.52, 0.14, 0.36, 0.68, '#1e293b'),
      box(hw + 0.06, 0.22, -hd * 0.52, 0.14, 0.36, 0.68, '#1e293b'),
    );
  }
  return out;
}
