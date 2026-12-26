// Procedural 2D/2.5D/3D prop geometry for scheduled town gatherings (Sunday Market Day stalls
// and Thursday Town Council Debate podiums). Pure TS with zero external asset dependencies.
import { box, cyl, type PropPart } from './prop-parts';

export function gatheringParts(kind: 'market-day' | 'council-debate'): PropPart[] {
  if (kind === 'market-day') {
    return [
      // Timber & cobble stall apron
      box(0, 0, 0, 4.4, 0.14, 3.4, '#8b7e6b'),
      // Four corner timber awning posts
      box(-1.85, 0.14, -1.2, 0.16, 2.55, 0.16, '#6b4226'),
      box(1.85, 0.14, -1.2, 0.16, 2.55, 0.16, '#6b4226'),
      box(-1.85, 0.14, 1.05, 0.16, 2.25, 0.16, '#6b4226'),
      box(1.85, 0.14, 1.05, 0.16, 2.25, 0.16, '#6b4226'),
      // Striped crimson & cream canvas canopy
      box(-1.35, 2.48, -0.08, 0.9, 0.18, 2.75, '#b91c1c'),
      box(-0.45, 2.48, -0.08, 0.9, 0.18, 2.75, '#fef3c7'),
      box(0.45, 2.48, -0.08, 0.9, 0.18, 2.75, '#b91c1c'),
      box(1.35, 2.48, -0.08, 0.9, 0.18, 2.75, '#fef3c7'),
      // Front counter & apron board
      box(0, 0.14, 0.45, 3.4, 0.88, 0.95, '#9a6b3d'),
      box(0, 1.02, 0.45, 3.65, 0.1, 1.12, '#c08e52'),
      // Berry basket, bread basket & honey jars
      cyl(-1.05, 1.12, 0.42, 0.62, 0.28, '#854d0e', 0.9),
      cyl(-1.05, 1.38, 0.42, 0.52, 0.14, '#be123c', 0.85),
      cyl(0, 1.12, 0.42, 0.66, 0.26, '#92400e', 0.92),
      cyl(0, 1.36, 0.42, 0.52, 0.16, '#d97706', 0.8),
      cyl(1.02, 1.12, 0.42, 0.5, 0.34, '#f59e0b', 0.85, true),
      // Glowing hanging market lanterns
      cyl(-1.55, 2.08, 0.96, 0.24, 0.34, '#fde68a', 0.9, true),
      cyl(1.55, 2.08, 0.96, 0.24, 0.34, '#fde68a', 0.9, true),
      // A-frame chalkboard sign
      box(2.35, 0.14, 0.55, 0.72, 1.05, 0.14, '#a16207'),
      box(2.35, 0.28, 0.62, 0.58, 0.74, 0.06, '#1e293b'),
    ];
  }

  return [
    // Raised stone & timber forum dais
    box(0, 0, 0, 4.6, 0.18, 3.8, '#64748b'),
    box(0, 0.18, -0.35, 3.4, 0.22, 2.4, '#7c6548'),
    // Speaker's carved podium & brass lamp
    box(0, 0.4, -0.45, 0.88, 1.08, 0.68, '#5c3a21'),
    box(0, 1.48, -0.45, 1.08, 0.12, 0.84, '#7c4d2b'),
    box(-0.18, 1.6, -0.45, 0.38, 0.08, 0.28, '#fef3c7'),
    cyl(0.32, 1.6, -0.45, 0.22, 0.32, '#fcd34d', 0.75, true),
    // Twin civic banner poles & blue-gold banners
    cyl(-1.85, 0.18, -1.25, 0.12, 3.15, '#475569'),
    box(-1.85, 1.85, -1.16, 0.68, 1.15, 0.08, '#1d4ed8'),
    box(-1.85, 2.95, -1.16, 0.74, 0.12, 0.1, '#facc15'),
    cyl(1.85, 0.18, -1.25, 0.12, 3.15, '#475569'),
    box(1.85, 1.85, -1.16, 0.68, 1.15, 0.08, '#1d4ed8'),
    box(1.85, 2.95, -1.16, 0.74, 0.12, 0.1, '#facc15'),
    // Two timber audience benches
    box(-1.15, 0.18, 1.15, 1.55, 0.46, 0.48, '#6b4226'),
    box(1.15, 0.18, 1.15, 1.55, 0.46, 0.48, '#6b4226'),
    // Glowing brass corner lantern bollard
    cyl(2.05, 0.18, 1.55, 0.24, 0.88, '#334155'),
    cyl(2.05, 1.06, 1.55, 0.26, 0.32, '#fde68a', 0.8, true),
  ];
}
