import * as THREE from 'three';
import { refreshHeadNormals, type EvaluatedUniversalHuman } from './universal-human-data';

// The bake orders each loop from upper center (0), past the right corner (12),
// lower center (19) and left corner (26). Deformation falls off on both sides
// of the contact edge, into the surrounding face and the inner lining.
const ringInfluence = [1, 1, 0.98, 0.94, 0.86, 0.72, 0.52, 0.32, 0.14, 0.92, 0.65, 0.4, 0.18];

export interface LipPoseParams {
  lipOpen: number;
  jawOpen: number;
  lipPurse: number;
  lipRoll?: number;
  contactRx?: number;
  contactRy?: number;
  insertionDepthM?: number;
  contactPitchRad?: number;
  contactYawRad?: number;
  sealTightness?: number;
  contactCenter: THREE.Vector3;
}

export function createLipPose(ev: EvaluatedUniversalHuman, geometry: THREE.BufferGeometry) {
  const bySource = new Map<number, number[]>();
  ev.asset.headSrc.forEach((source, local) => {
    const indices = bySource.get(source);
    if (indices) indices.push(local);
    else bySource.set(source, [local]);
  });
  const loops = ev.asset.lipRings.map((ring) => ring.map((source) => bySource.get(source)!));
  const rim = loops[0]!;
  const p = geometry.getAttribute('position') as THREE.BufferAttribute;
  const edge = rim.map(() => new THREE.Vector3());
  const center = new THREE.Vector3();
  const target = new THREE.Vector3();
  const delta = new THREE.Vector3();

  return (arg0: number | LipPoseParams, jawOpenArg = 0, lipPurseArg = 0, radiusArg = 0, contactCenterArg?: THREE.Vector3) => {
    const params: LipPoseParams =
      typeof arg0 === 'number'
        ? {
            lipOpen: arg0,
            jawOpen: jawOpenArg,
            lipPurse: lipPurseArg,
            contactRx: radiusArg,
            contactRy: radiusArg,
            contactCenter: contactCenterArg ?? new THREE.Vector3(),
          }
        : arg0;

    const {
      lipOpen,
      jawOpen,
      lipPurse,
      lipRoll = 0,
      contactRx: rawRx = 0,
      contactRy: rawRy = 0,
      insertionDepthM = 0,
      contactPitchRad = 0,
      contactYawRad = 0,
      sealTightness = 1,
      contactCenter,
    } = params;

    for (let i = 0; i < rim.length; i++) edge[i]!.fromBufferAttribute(p, rim[i]![0]!);
    center.copy(edge[0]!).lerp(edge[19]!, 0.5);
    center.z = Math.max(edge[0]!.z, edge[19]!.z);
    contactCenter.copy(center);

    const hasContact = rawRx > 0.0001 && rawRy > 0.0001;
    const baseCornerDist = Math.abs(edge[12]!.x - center.x);
    const rx = hasContact ? Math.min(rawRx, baseCornerDist * 0.92) : 0;
    const ry = hasContact ? Math.min(rawRy, 0.022 * ev.scaleY) : 0;
    const widthSpread = hasContact ? Math.max(baseCornerDist, rx * 1.15) : baseCornerDist;
    const insertionBoost = hasContact ? Math.min(0.006, insertionDepthM * 0.14) : 0;
    const projection = (lipPurse * 0.0038 + (hasContact ? 0.0028 + (rx + ry) * 0.34 + insertionBoost : 0)) * ev.scaleXZ;

    for (let i = 0; i < rim.length; i++) {
      const side = i <= 19 ? 1 : -1;
      const corner = edge[side === 1 ? 12 : 26]!;
      const upper = i <= 12 || i >= 26;
      const steps = upper ? Math.min(i, 38 - i) : Math.abs(i - 19);
      const width = Math.abs(corner.x - center.x);
      const t = THREE.MathUtils.clamp(Math.abs(edge[i]!.x - center.x) / Math.max(0.001, width), 0, 1);
      let distance = t * width;
      let height = lipOpen * (0.006 + jawOpen * 0.012) * ev.scaleY * (1 - t * t);

      if (hasContact) {
        const arcSteps = rx > 0.008 ? 4 : 3;
        const theta = (Math.min(1, steps / arcSteps) * Math.PI) / 2;
        const maxSteps = upper ? 12 : 7;
        const alongSeam = Math.max(0, steps - arcSteps) / Math.max(1, maxSteps - arcSteps);
        distance = rx * Math.sin(theta) + (widthSpread - rx) * alongSeam;
        const gapMargin = (1 - THREE.MathUtils.clamp(sealTightness, 0, 1)) * 0.0022;
        height = ry * Math.cos(theta) + (steps <= arcSteps ? gapMargin * Math.cos(theta) : 0);
      }

      target.copy(center).lerp(corner, Math.min(1, distance / Math.max(0.001, widthSpread)));
      target.x = center.x + side * distance;
      if (hasContact) {
        target.y = THREE.MathUtils.lerp(center.y, corner.y, Math.max(0, distance - rx) / Math.max(0.001, widthSpread - rx));
      } else {
        const knotStep = upper ? 3 : 2;
        const knot = width * 0.37;
        if (steps === knotStep) target.copy(center).lerp(corner, 0.37);
        const x = Math.abs(target.x - center.x);
        const arch = Math.max(0, Math.min(x / Math.max(0.001, knot), (width - x) / Math.max(0.001, width - knot)));
        target.y += arch * 0.0011 * ev.scaleY;
        target.z += arch * 0.0014;
      }

      target.y += (upper ? 1 : -1) * height;
      target.z += projection * (1 - t * t);

      if (hasContact) {
        target.z -= side * distance * Math.sin(contactYawRad) * 0.35;
        target.z += (upper ? 1 : -1) * height * Math.sin(contactPitchRad) * 0.35;
      }

      delta.subVectors(target, edge[i]!);
      const rollZ = lipRoll * 0.0032 * (1 - t * 0.7);
      const rollY = (upper ? 1 : -1) * lipRoll * 0.0016 * (1 - t * 0.6);

      for (let r = 0; r < loops.length; r++) {
        const w = ringInfluence[r]!;
        const isOuterLip = r >= 1 && r <= 6;
        const isInnerSleeve = r >= 9;
        const extraZ = isOuterLip ? rollZ * (1 - r / 7) : isInnerSleeve ? -lipRoll * 0.0012 : 0;
        const extraY = isOuterLip ? rollY * (1 - r / 7) : 0;
        for (const j of loops[r]![i]!) {
          p.setXYZ(j, p.getX(j) + delta.x * w, p.getY(j) + delta.y * w + extraY, p.getZ(j) + delta.z * w + extraZ);
        }
      }
    }

    contactCenter.z += projection;
    p.needsUpdate = true;
    refreshHeadNormals(ev, geometry);
  };
}
