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
  // medieval (Ox Caravan), industrial (Steam Freight Wagon), modern (Delivery Box-Truck)
  return [
    // Chassis deck & four wheels
    box(0, 0.42, 0, 2.1, 0.36, 4.2, '#334155'),
    cyl(-0.98, 0, -1.25, 0.64, 0.28, '#1f2937'),
    cyl(0.98, 0, -1.25, 0.64, 0.28, '#1f2937'),
    cyl(-0.98, 0, 1.25, 0.64, 0.28, '#1f2937'),
    cyl(0.98, 0, 1.25, 0.64, 0.28, '#1f2937'),
    // Main cargo box / covered wagon canvas
    box(0, 0.78, -0.55, 2.05, 1.65, 2.7, pal.body),
    box(0, 2.43, -0.55, 2.12, 0.16, 2.78, pal.trim),
    // Cab / driver box / steam boiler
    box(0, 0.78, 1.35, 1.85, era === 'medieval' ? 0.68 : 1.25, 1.15, era === 'modern' ? pal.trim : '#1f2937'),
    box(0, era === 'medieval' ? 1.46 : 1.45, 1.92, 1.45, 0.42, 0.08, era === 'modern' ? '#bae6fd' : pal.glow, era !== 'modern'),
    // Side stripe / emblem
    box(-1.05, 1.35, -0.55, 0.06, 0.36, 2.3, pal.trim),
    box(1.05, 1.35, -0.55, 0.06, 0.36, 2.3, pal.trim),
    // Headlights / wagon lanterns
    cyl(-0.68, 0.88, 1.96, 0.22, 0.12, pal.glow, 0.95, true),
    cyl(0.68, 0.88, 1.96, 0.22, 0.12, pal.glow, 0.95, true),
  ];
}
