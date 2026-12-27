// Procedural 2D/2.5D/3D prop geometry for era-matched barns/paddocks & scheduled trade caravans
// across all 5 era families (>=10 parts per era). Pure TS.
import { BARN_THEMES, CARAVAN_THEMES, type IndustryEra } from '@lifesim/bundled';
import { box, cyl, type PropPart } from './prop-parts';

export function barnPaddockParts(era: IndustryEra, pastureQuality = 80): PropPart[] {
  const pal = BARN_THEMES[era];
  const grass = pastureQuality >= 70 ? '#4d7c0f' : pastureQuality >= 40 ? '#84a92c' : '#a18842';
  return [
    // Paddock grass ground & dirt apron
    box(0, 0, 0.8, 5.4, 0.08, 4.0, grass),
    // Barn shell & roof
    box(-0.9, 0.08, -0.7, 3.2, 2.35, 2.4, pal.wall),
    { s: 'gable', x: -0.9, y: 2.43, z: -0.7, w: 3.55, h: 1.15, d: 2.65, c: pal.roof },
    // Barn double doors
    box(-0.9, 0.08, 0.52, 1.35, 1.75, 0.08, pal.fence),
    box(-0.9, 0.92, 0.57, 1.25, 0.08, 0.06, pal.wall),
    // Fence posts & rails forming paddock
    box(1.1, 0.08, 2.4, 0.14, 1.05, 0.14, pal.fence),
    box(2.5, 0.08, 2.4, 0.14, 1.05, 0.14, pal.fence),
    box(2.5, 0.08, 0.6, 0.14, 1.05, 0.14, pal.fence),
    box(1.8, 0.72, 2.4, 1.5, 0.1, 0.1, pal.fence),
    box(2.5, 0.72, 1.5, 0.1, 0.1, 1.85, pal.fence),
    // Hay bales & water trough
    cyl(1.45, 0.08, 0.35, 0.82, 0.65, '#eab308', 0.98),
    cyl(1.95, 0.08, 1.05, 0.72, 0.56, '#d97706', 0.98),
    box(1.55, 0.08, 1.85, 1.2, 0.44, 0.58, '#475569'),
    box(1.55, 0.46, 1.85, 1.02, 0.1, 0.44, '#38bdf8', era === 'scifi' || era === 'arcane'),
    // Warm barn lantern
    cyl(-0.08, 1.9, 0.56, 0.22, 0.28, pal.glow, 0.85, true),
  ];
}

/** True upright vertical wheel facing along X axis (outer tyre/rim + spokes + hub). */
function caravanWheel(x: number, z: number, diam: number, rimColor: string, spokeColor: string, hubColor: string, width = 0.16): PropPart[] {
  const r = diam / 2;
  return [
    { s: 'ball', x, y: 0, z, w: width, h: diam, d: diam, c: rimColor },
    { s: 'ball', x, y: r * 0.14, z, w: width + 0.02, h: diam * 0.72, d: diam * 0.72, c: spokeColor },
    { s: 'ball', x, y: r * 0.36, z, w: width + 0.04, h: diam * 0.26, d: diam * 0.26, c: hubColor },
  ];
}

export function caravanVehicleParts(era: IndustryEra): PropPart[] {
  const pal = CARAVAN_THEMES[era];
  if (era === 'arcane') {
    return [
      // Ley-Barge Wagon hull & crystal runners
      box(0, 0.42, 0, 2.2, 0.55, 4.1, pal.body),
      box(-0.92, 0.12, 0, 0.28, 0.3, 3.6, pal.glow, true),
      box(0.92, 0.12, 0, 0.28, 0.3, 3.6, pal.glow, true),
      // Gilded canopy ribs & arch
      box(0, 0.97, -0.35, 2.0, 1.25, 2.75, '#4c1d95'),
      box(0, 2.22, -0.35, 2.15, 0.18, 2.9, pal.trim),
      // Floating arcane lantern & prow crystal
      { s: 'ball', x: 0, y: 1.55, z: 1.65, w: 0.48, h: 0.62, d: 0.48, c: pal.glow, glow: true },
      box(0, 0.97, 1.25, 1.6, 0.42, 0.85, pal.trim),
      // Cargo crates & shimmering wards
      box(-0.52, 0.97, 1.25, 0.58, 0.5, 0.58, '#d97706'),
      box(0.52, 0.97, 1.25, 0.58, 0.44, 0.58, '#0f766e'),
      box(-0.98, 1.45, -1.5, 0.12, 0.65, 0.32, pal.glow, true),
      box(0.98, 1.45, -1.5, 0.12, 0.65, 0.32, pal.glow, true),
    ];
  }
  if (era === 'scifi') {
    return [
      // Hover-Skiff chassis & thruster pods
      box(0, 0.55, 0, 2.4, 0.52, 4.4, pal.body),
      cyl(-1.05, 0.25, -1.3, 0.68, 0.3, pal.glow, 0.95, true),
      cyl(1.05, 0.25, -1.3, 0.68, 0.3, pal.glow, 0.95, true),
      cyl(-1.05, 0.25, 1.3, 0.68, 0.3, pal.glow, 0.95, true),
      cyl(1.05, 0.25, 1.3, 0.68, 0.3, pal.glow, 0.95, true),
      // Cockpit canopy & cargo container
      box(0, 1.07, 1.25, 1.9, 0.92, 1.3, '#0f172a'),
      box(0, 1.45, 1.88, 1.55, 0.36, 0.1, pal.glow, true),
      box(0, 1.07, -0.65, 2.15, 1.38, 2.45, pal.body),
      box(0, 1.15, -0.65, 2.22, 0.26, 2.5, pal.trim),
      // Running beacons
      { s: 'ball', x: -0.95, y: 2.52, z: -1.7, w: 0.24, h: 0.24, d: 0.24, c: '#22d3ee', glow: true },
      { s: 'ball', x: 0.95, y: 2.52, z: -1.7, w: 0.24, h: 0.24, d: 0.24, c: '#f97316', glow: true },
    ];
  }
  const axleColor = era === 'modern' ? '#334155' : '#27272a';
  const spokeColor = era === 'modern' ? '#94a3b8' : '#6b472d';
  const hubColor = era === 'industrial' ? '#d97706' : era === 'modern' ? '#475569' : '#27272a';
  const wheelDiam = era === 'industrial' ? 0.94 : era === 'medieval' ? 0.96 : 0.72;
  const frontDiam = era === 'industrial' ? 0.76 : era === 'medieval' ? 0.78 : 0.72;
  const out: PropPart[] = [
    // True upright spoked wheels + horizontal steel/iron axles
    ...[-1.02, 1.02].flatMap((wx) => caravanWheel(wx, -1.25, wheelDiam, '#1f232a', spokeColor, hubColor)),
    ...[-1.02, 1.02].flatMap((wx) => caravanWheel(wx, 1.15, frontDiam, '#1f232a', spokeColor, hubColor)),
    box(0, wheelDiam * 0.48, -1.25, 2.04, 0.1, 0.1, axleColor),
    box(0, frontDiam * 0.48, 1.15, 2.04, 0.1, 0.1, axleColor),
    // Chassis deck
    box(0, 0.5, -0.1, 1.9, 0.28, 3.65, axleColor),
    // Main cargo box / covered wagon canvas
    box(0, 0.78, -0.65, 1.88, 1.55, 2.5, pal.body),
    box(0, 2.33, -0.65, 1.96, 0.16, 2.58, pal.trim),
    // Side stripe / emblem
    box(-0.98, 1.35, -0.65, 0.06, 0.34, 2.15, pal.trim),
    box(0.98, 1.35, -0.65, 0.06, 0.34, 2.15, pal.trim),
  ];
  if (era === 'medieval') {
    // Driver seat + twin wooden shafts + sculpted 4-legged draft ox & wooden yoke
    out.push(
      box(0, 0.78, 0.92, 1.55, 0.52, 0.62, '#5c4028'),
      box(-0.36, 0.68, 1.75, 0.08, 0.08, 1.55, '#4a3220'),
      box(0.36, 0.68, 1.75, 0.08, 0.08, 1.55, '#4a3220'),
      // Ox legs & hooves
      box(-0.22, 0.0, 2.0, 0.16, 0.68, 0.16, '#6b4730'),
      box(0.22, 0.0, 2.0, 0.16, 0.68, 0.16, '#6b4730'),
      box(-0.22, 0.0, 2.75, 0.16, 0.68, 0.16, '#6b4730'),
      box(0.22, 0.0, 2.75, 0.16, 0.68, 0.16, '#6b4730'),
      // Broad ox body, yoke & horned head
      { s: 'ball', x: 0, y: 0.62, z: 2.38, w: 0.74, h: 0.66, d: 1.24, c: '#7c5336' },
      box(0, 1.18, 2.55, 0.92, 0.12, 0.12, '#4a3220'),
      { s: 'ball', x: 0, y: 0.92, z: 3.02, w: 0.36, h: 0.36, d: 0.44, c: '#7c5336' },
      box(-0.26, 1.24, 3.02, 0.24, 0.07, 0.07, '#e7e5e4'),
      box(0.26, 1.24, 3.02, 0.24, 0.07, 0.07, '#e7e5e4'),
      // Wagon lanterns
      cyl(-0.68, 1.18, 0.62, 0.18, 0.22, pal.glow, 0.9, true),
      cyl(0.68, 1.18, 0.62, 0.18, 0.22, pal.glow, 0.9, true),
    );
  } else if (era === 'industrial') {
    // Steam Freight Wagon riveted boiler, brass smokestack & glowing headlamp
    out.push(
      box(0, 0.78, 0.92, 1.65, 0.92, 0.72, '#3f3f46'),
      cyl(0, 0.82, 1.55, 0.56, 1.05, '#18181b', 0.94),
      cyl(0, 1.86, 1.65, 0.18, 1.08, '#d97706', 1.2),
      cyl(-0.58, 0.95, 1.85, 0.2, 0.12, pal.glow, 0.95, true),
      cyl(0.58, 0.95, 1.85, 0.2, 0.12, pal.glow, 0.95, true),
    );
  } else {
    // Modern Delivery Box-Truck cab, windshield, mirrors & headlights
    out.push(
      box(0, 0.78, 1.18, 1.72, 1.28, 1.08, pal.trim),
      box(0, 1.44, 1.73, 1.48, 0.44, 0.06, '#bae6fd'),
      box(-0.92, 1.38, 1.48, 0.12, 0.16, 0.1, '#1e293b'),
      box(0.92, 1.38, 1.48, 0.12, 0.16, 0.1, '#1e293b'),
      cyl(-0.62, 0.92, 1.74, 0.22, 0.08, pal.glow, 0.95, true),
      cyl(0.62, 0.92, 1.74, 0.22, 0.08, pal.glow, 0.95, true),
    );
  }
  return out;
}
