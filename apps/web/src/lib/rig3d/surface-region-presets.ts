import * as THREE from 'three';
import { smoothstep, type Rig3DPoseSignals } from './surface-region-math';
import type { Rig3DSurfaceRegionSpec } from './surface-regions';

const _q = new THREE.Quaternion();
const _d = new THREE.Vector3();
const _f = new THREE.Vector3();

function legAngles(bone: THREE.Bone | undefined, side: 1 | -1): { flex: number; abduct: number } {
  const child = bone?.children.find((c) => (c as THREE.Bone).isBone) as THREE.Bone | undefined;
  if (!bone || !child || child.position.lengthSq() < 1e-10) return { flex: 0, abduct: 0 };
  // Bones are built with identity rest rotations, so the child's local offset is the rest direction in the parent frame.
  const rest = child.position;
  _d.copy(rest).applyQuaternion(_q.copy(bone.quaternion));
  const flexOf = (x: THREE.Vector3) => Math.atan2(x.z, -x.y);
  const abdOf = (x: THREE.Vector3) => Math.atan2(x.x * side, Math.hypot(x.y, x.z));
  return { flex: flexOf(_d) - flexOf(rest), abduct: abdOf(_d) - abdOf(rest) };
}

/** Pose signals from bone rotations relative to the rest pose. All zero at rest. */
export function computePoseSignals(bonesByName: Record<string, THREE.Bone>, opts: { gluteFullness01?: number } = {}): Rig3DPoseSignals {
  const l = legAngles(bonesByName.lThigh, 1);
  const r = legAngles(bonesByName.rThigh, -1);
  let pelvisTilt = 0;
  const hips = bonesByName.hips;
  if (hips) {
    _f.set(0, 0, 1).applyQuaternion(hips.quaternion);
    pelvisTilt = Math.atan2(-_f.y, _f.z);
  }
  const flexAvg = Math.max(0, (l.flex + r.flex) * 0.5);
  const abdAvg = Math.max(0, (l.abduct + r.abduct) * 0.5);
  const fullness = Math.min(1, Math.max(0, opts.gluteFullness01 ?? 0.5));
  // Fuller glutes stay closed longer when standing but open further once flexed.
  const spread = (flexAvg / 1.9) * (0.85 + fullness * 0.3) + (abdAvg / 0.8) * 0.45;
  return {
    hipFlexL: l.flex,
    hipFlexR: r.flex,
    kneeFlexL: Math.max(0, -legAngles(bonesByName.lShin, 1).flex),
    kneeFlexR: Math.max(0, -legAngles(bonesByName.rShin, -1).flex),
    hipAbductL: l.abduct,
    hipAbductR: r.abduct,
    pelvisTilt,
    cleftSpread01: Math.min(1, Math.max(0, spread)),
    thighGap01: Math.min(1, Math.max(0, abdAvg / 0.7 + flexAvg * 0.08)),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The core gluteal-cleft corrective: ordinary body shape every character needs (anatomy-neutral).

export const CORE_GLUTEAL_CLEFT_REGION_ID = 'core.gluteal-cleft';
export const CORE_NAVEL_REGION_ID = 'core.navel';

/**
 * Natural umbilical dimple on the anterior abdominal midline: subtle teardrop cup with a soft superior
 * hood lip and shaded interior tint so it reads cleanly in both 3D PBR lighting and 2D flat shaders.
 */
export function navelRegionSpec(opts: {
  anchor: THREE.Vector3;
  normal?: THREE.Vector3;
  shadeHex: string;
  scaleXZ?: number;
  scaleY?: number;
}): Rig3DSurfaceRegionSpec {
  const s = opts.scaleXZ ?? 1;
  const sy = opts.scaleY ?? 1;
  return {
    id: CORE_NAVEL_REGION_ID,
    anchor: opts.anchor.clone(),
    normal: (opts.normal ?? new THREE.Vector3(0, 0, 1)).clone().normalize(),
    radiusMm: { u: 18 * s, v: 22 * sy, depth: 24 * s },
    refineLevels: 0,
    height: (u, v) => {
      const cup = -3.4 * Math.exp(-((u / 4.8) ** 2) - ((v + 0.4) / 6.2) ** 2);
      const hood = 0.9 * Math.exp(-((u / 5.8) ** 2) - ((v - 5.8) / 3.6) ** 2);
      const linea = -0.35 * Math.exp(-((u / 3.2) ** 2) - ((v - 13.5) / 10.0) ** 2);
      return cup + hood + linea;
    },
    tint: [
      {
        colorHex: opts.shadeHex,
        weight: (u, v) => 0.88 * Math.exp(-((u / 4.2) ** 2) - ((v + 0.4) / 5.5) ** 2),
      },
    ],
  };
}

export function glutealCleftRegionSpec(opts: { gluteFullness01?: number; scaleXZ?: number } = {}): Rig3DSurfaceRegionSpec {
  const fullness = Math.min(1, Math.max(0, opts.gluteFullness01 ?? 0.5));
  const s = opts.scaleXZ ?? 1;
  const spreadMm = (7 + fullness * 6) * s;
  return {
    id: CORE_GLUTEAL_CLEFT_REGION_ID,
    anchor: 'pelvisPosterior',
    centerOffsetMm: { v: 28 },
    radiusMm: { u: 95 * s, v: 105, depth: 70 * s },
    refineLevels: 0,
    correctives: [
      {
        id: 'cleft-spread',
        delta: (_p, u, v) => {
          // Cheeks part sideways, most at the middle of the cleft and fading toward the hips and the lower back.
          const g = Math.exp(-((u / (48 * s)) ** 2) - ((v + 10) / 62) ** 2);
          const side = Math.sign(u) * smoothstep(0, 16 * s, Math.abs(u));
          return new THREE.Vector3(side * spreadMm * g, 0, 0);
        },
        driver: (sig) => sig.cleftSpread01,
      },
    ],
  };
}
