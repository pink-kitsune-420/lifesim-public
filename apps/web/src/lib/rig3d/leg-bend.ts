import { Vector3 } from 'three';
import type { RigPalette } from '@lifesim/bundled';
import type { Rig3DSurfaceRegionSpec } from './surface-regions';

function ramp(value: number, start: number, end: number) {
  const t = Math.min(1, Math.max(0, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

// Estimate how much skin sits behind each pivot on both sides of the
// joint. A normal width-to-length ratio alone can miss calf contact.
function kneeFit(positions: ArrayLike<number>, shin: Vector3, scaleXZ: number, length: number) {
  let above = 0,
    below = 0,
    frontAbove = 0,
    frontBelow = 0;
  for (let i = 0; i < positions.length; i += 3) {
    const dy = positions[i + 1]! - shin.y;
    if (Math.abs(dy) > length * 0.16 || Math.abs(positions[i]! - shin.x) > 0.06 * scaleXZ) continue;
    const depth = (shin.z - positions[i + 2]!) / scaleXZ;
    if (depth < 0 && depth > -0.2) {
      if (dy > 0) frontAbove = Math.max(frontAbove, -depth);
      else frontBelow = Math.max(frontBelow, -depth);
    }
    if (!(depth > 0 && depth < 0.2)) continue;
    if (dy > 0) above = Math.max(above, depth);
    else below = Math.max(below, depth);
  }
  return {
    compression: 0.85 * ramp(Math.min(above, below), 0.02, 0.05),
    supportsCap: Math.min(frontAbove, frontBelow) > 0.012,
  };
}

/** Ease the inside of a bend when a short segment or fuller thigh leaves
 * less room for soft tissue. Work in the fitted bind frame. This reuses the
 * mesh's existing corrective and normal budgets without changing bone lengths. */
export function legBendRegions(
  pal: RigPalette,
  joints: readonly Vector3[],
  scaleXZ: number,
  scaleY: number,
  positions?: ArrayLike<number>,
): Rig3DSurfaceRegionSpec[] {
  const regions: Rig3DSurfaceRegionSpec[] = [];
  const upperLength = scaleY * (pal.legLenScale ?? 1) * ((pal.upperLegLenPct ?? 100) / 100);
  const fullness = (pal.thighScale ?? 1) * scaleXZ;
  const knee = ramp(fullness / upperLength, 1.02, 1.26);
  const hip = ramp(Math.max(fullness, (pal.hipScale ?? 1) * scaleXZ) / scaleY, 1.02, 1.3);
  for (const left of [true, false]) {
    const side = left ? 1 : -1;
    const thigh = joints[left ? 13 : 16]!;
    const shin = joints[left ? 14 : 17]!;
    const length = thigh.distanceTo(shin);
    const fitted = positions ? kneeFit(positions, shin, scaleXZ, length) : undefined;
    const suffix = left ? 'left' : 'right';
    for (const atKnee of [true, false]) {
      const strength = atKnee ? Math.max(knee, fitted?.compression ?? 0) : hip;
      if (!strength) continue;
      const wholeKnee = atKnee && !!fitted?.supportsCap;
      const center = atKnee ? shin : thigh;
      const facing = atKnee ? -1 : 1;
      const span = Math.min(length * 0.43, atKnee ? 0.15 : 0.13);
      regions.push({
        id: 'core.' + suffix + (atKnee ? '-knee' : '-hip'),
        anchor: center.clone(),
        normal: new Vector3(0, 0, facing),
        radiusMm: { u: 220 * scaleXZ, v: span * 2100, depth: 200 * scaleXZ },
        refineLevels: 0,
        includeBackfaces: wholeKnee,
        correctives: [
          {
            id: 'compression',
            priority: -1,
            driver(signals) {
              const bend = atKnee ? (left ? signals.kneeFlexL : signals.kneeFlexR) : left ? signals.hipFlexL : signals.hipFlexR;
              // A fitted cap follows the arc into deep flexion. On a one-sided
              // patch, keep the earlier compression-only response.
              return strength * (wholeKnee ? ramp(bend ?? 0, 0.45, 1.9) : ramp(bend ?? 0, 0.5, 1.2));
            },
            delta(p) {
              const depth = Math.max(0, (p.z - center.z) * facing);
              const across = ramp((p.x * side) / scaleXZ, 0.012, 0.07);
              const along = Math.exp(-(((p.y - center.y) / span) ** 2));
              // Bound displacement in millimetres before tapering to the edge.
              const mm = Math.min(atKnee ? 60 : 42, depth * (atKnee ? 850 : 360));
              if (wholeKnee) {
                // Linear skinning shortens the radius at the hinge. Preserve
                // more of the rear wall there, compress the converging masses
                // above and below, and carry the cap around the outside arc.
                const offset = (p.y - center.y) / scaleY;
                const support = 0.36 + 0.64 * ramp(Math.abs(offset), 0.013, 0.11);
                const z = (p.z - center.z) / scaleXZ;
                const reach = Math.min(0.078, Math.max(0, z) * 1.52);
                const dome = 0.048 * 1.52 * ramp(z, -0.008, 0.048);
                const capMm = (reach + (dome - reach) * 0.65) * scaleXZ * 1000;
                const gate = Math.exp(-((offset / 0.115) ** 2));
                return new Vector3(0, 0, across * (along * mm * support + capMm * gate));
              }
              // A narrow pelvis with full thighs pinches the short midline edges
              // during flexion. Spread each side slightly, fading out before the leg.
              const pinch = atKnee ? 0 : ramp(fullness / (pal.hipScale ?? 1), 1.25, 1.6);
              const x = (p.x * side) / scaleXZ;
              const spread = pinch * ramp(x, 0, 0.004) * (1 - ramp(x, 0.004, 0.018)) * along;
              return new Vector3(side * spread * 0.32, 0, -facing * across * along * mm);
            },
          },
        ],
      });
    }
  }
  return regions;
}
