import * as THREE from 'three';
import { refreshHeadNormals, type EvaluatedUniversalHuman } from './universal-human-data';

// The bake orders each loop from upper center (0), past the right corner (12),
// lower center (19) and left corner (26). Deformation falls off on both sides
// of the contact edge, into the surrounding face and the inner lining.
const ringInfluence = [1, 1, 0.98, 0.94, 0.86, 0.72, 0.52, 0.32, 0.14, 0.92, 0.65, 0.4, 0.18];

// One half of the lip has seven lower segments and twelve upper ones.
// Use the same seven chords for the seal. The extra upper samples bisect
// the first five chords. Distances follow the denser corner topology.
const seamFractions = [0, 0.215, 0.39, 0.61, 0.795, 0.92, 0.975, 1];
const upperKnots = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7];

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

  const seam = seamFractions.map(() => new THREE.Vector3());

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
    const forward = hasContact ? 0.0028 + (rx + ry) * 0.34 + insertionBoost : lipRoll * 0.0016 * ev.headSize;
    const projection = (lipPurse * 0.0038 + forward) * ev.scaleXZ;

    for (let i = 0; i < rim.length; i++) {
      const side = i <= 19 ? 1 : -1;
      const corner = edge[side === 1 ? 12 : 26]!;
      const upper = i <= 12 || i >= 26;
      const steps = upper ? Math.min(i, 38 - i) : Math.abs(i - 19);
      const width = Math.abs(corner.x - center.x);
      const t = THREE.MathUtils.clamp(Math.abs(edge[i]!.x - center.x) / Math.max(0.001, width), 0, 1);

      let slope = 0;
      if (hasContact) {
        const arcSteps = rx > 0.008 ? 4 : 3;
        const theta = (Math.min(1, steps / arcSteps) * Math.PI) / 2;
        const maxSteps = upper ? 12 : 7;
        const alongSeam = Math.max(0, steps - arcSteps) / Math.max(1, maxSteps - arcSteps);
        const distance = rx * Math.sin(theta) + (widthSpread - rx) * alongSeam;
        const gapMargin = (1 - THREE.MathUtils.clamp(sealTightness, 0, 1)) * 0.0022;
        const height = ry * Math.cos(theta) + (steps <= arcSteps ? gapMargin * Math.cos(theta) : 0);

        target.copy(center).lerp(corner, Math.min(1, distance / Math.max(0.001, widthSpread)));
        target.x = center.x + side * distance;
        target.y = THREE.MathUtils.lerp(center.y, corner.y, Math.max(0, distance - rx) / Math.max(0.001, widthSpread - rx));
        target.y += (upper ? 1 : -1) * height;
        target.z += projection * (1 - t * t);
        target.z -= side * distance * Math.sin(contactYawRad) * 0.35;
        target.z += (upper ? 1 : -1) * height * Math.sin(contactPitchRad) * 0.35;
      } else {
        if (i === 0 || i === 20) {
          for (let k = 0; k < seam.length; k++) {
            const u = seamFractions[k]!;
            const v = seam[k]!.copy(center).lerp(corner, u);
            const arch = Math.min(u / 0.39, (1 - u) / 0.61);
            v.y += arch * 0.0011 * ev.scaleY;
            // Follow the curvature of the dental arch. A straight line
            // from center to corner folds back through the upper lining.
            v.z = THREE.MathUtils.lerp(center.z + projection, corner.z, u * u);
            // Keep midpoints exactly representable in Float32 at head height.
            v.multiplyScalar(2 ** 21)
              .round()
              .divideScalar(2 ** 21);
          }
        }
        const knot = upper ? upperKnots[steps]! : steps;
        const index = Math.floor(knot);
        target.copy(seam[index]!);
        if (knot !== index) target.lerp(seam[index + 1]!, 0.5);
        const u = (seamFractions[index]! + seamFractions[Math.ceil(knot)]!) * 0.5;
        // Depth change per unit of lateral travel on the dental arch.
        slope = (2 * u * (center.z + projection - corner.z)) / width;
        const aperture = Math.pow(1 - u * u, 0.68);
        const height = lipOpen * (0.006 + jawOpen * 0.012) * ev.scaleY * aperture;
        target.y += (upper ? 1 : -1) * height;
      }

      delta.subVectors(target, edge[i]!);
      // Evert the cross section around the contact edge. The neighbouring
      // surfaces must not translate in opposite directions through the rim.
      const roll = lipRoll * (1 - t * t);
      const direction = upper ? 1 : -1;
      for (let r = 0; r < loops.length; r++) {
        const w = ringInfluence[r]!;
        for (const j of loops[r]![i]!) {
          let x = p.getX(j) + delta.x * w;
          const y = p.getY(j) + delta.y * w;
          let z = p.getZ(j) + delta.z * w;
          if (r === 9) {
            // Thin lips can carry the first lining row in front of the
            // rim. Interpolate toward the next row and maintain clearance
            // along the local arch normal as the corners draw together.
            const next = loops[10]![i]![0]!;
            const innerZ = p.getZ(next) + delta.z * ringInfluence[10]!;
            z = Math.min(z, THREE.MathUtils.lerp(target.z, innerZ, 0.35));
            if (slope > 0) {
              const inward = target.z - z - side * (x - target.x) * slope;
              const correction = Math.max(0, 0.00025 * ev.headSize - inward) / (1 + slope * slope);
              x -= side * slope * correction;
              z -= correction;
            }
          }
          const band = r >= 1 && r <= 6 ? 1 - r / 7 : 0;
          const lift = (y - target.y) * band * roll;
          p.setXYZ(j, x, y + lift * 0.56, z + direction * lift * 0.56);
        }
      }
    }

    contactCenter.z += projection;
    p.needsUpdate = true;
    refreshHeadNormals(ev, geometry);
  };
}
