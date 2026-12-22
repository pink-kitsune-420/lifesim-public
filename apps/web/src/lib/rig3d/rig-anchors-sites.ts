import * as THREE from 'three';
import { compressedChestSites } from './chest-compression';
import type { Rig3DAnatomicalAnchors } from './mod-hooks';
import type { Rig3DSkinSite } from './rig3d-types';
import { CHEST_SIZE_MORPH, chestApex, clamp } from './rig-surface-math';
import type { SkinContactSystem } from './skin-contacts';
import type { Rig3DSurfaceAnchorName } from './surface-regions';
import type { EvaluatedUniversalHuman } from './universal-human-data';

export interface SampledAnatomicalAnchors {
  hipBase: THREE.Vector3;
  chestLSurf: THREE.Vector3;
  chestRSurf: THREE.Vector3;
  pelvisInfSurf: THREE.Vector3;
  pelvisPostSurf: THREE.Vector3;
  anatomicalAnchors: Rig3DAnatomicalAnchors;
  surfaceAnchorFrames: Record<Rig3DSurfaceAnchorName, { origin: THREE.Vector3; normal: THREE.Vector3 }>;
  pelvisPosteriorLocal: THREE.Vector3;
}

/** Exact surface-fitted anatomical anchor sockets sampled from evaluated bodyPos. */
export function sampleAnatomicalAnchors(
  ev: EvaluatedUniversalHuman,
  restWorldPositions: readonly THREE.Vector3[],
  builtWeights: Record<string, number>,
): SampledAnatomicalAnchors {
  const chestRefY = restWorldPositions[2]!.y;
  const hipBase = restWorldPositions[0]!;
  const bpArr = ev.bodyPos;
  let bestChestLZ = -Infinity;
  const chestLSurf = new THREE.Vector3(0.078 * (ev.scaleXZ ?? 1), chestRefY - 0.03, 0.14 * (ev.scaleXZ ?? 1));
  let bestChestRZ = -Infinity;
  const chestRSurf = new THREE.Vector3(-0.078 * (ev.scaleXZ ?? 1), chestRefY - 0.03, 0.14 * (ev.scaleXZ ?? 1));
  let bestPelvisZ = -Infinity;
  const pelvisAntSurf = new THREE.Vector3(0, hipBase.y - 0.072 * ev.scaleY, 0.088 * (ev.scaleXZ ?? 1));
  let bestInferiorScore = Infinity;
  const pelvisInfSurf = new THREE.Vector3(0, hipBase.y - 0.092 * ev.scaleY, 0.028 * ev.scaleXZ);
  let bestPosteriorScore = Infinity;
  const pelvisPostSurf = new THREE.Vector3(0, hipBase.y - 0.075 * ev.scaleY, -0.025 * ev.scaleXZ);
  let bestPerinealScore = Infinity;
  const perinealSurf = new THREE.Vector3(0, hipBase.y - 0.09 * ev.scaleY, 0.008 * ev.scaleXZ);
  let bestAbdomenScore = Infinity;
  const abdomenMidSurf = new THREE.Vector3(0, hipBase.y + 0.068 * ev.scaleY, 0.095 * (ev.scaleXZ ?? 1));
  let bestPelvisUpperScore = Infinity;
  const pelvisUpperSurf = new THREE.Vector3(0, hipBase.y - 0.032 * ev.scaleY, 0.09 * (ev.scaleXZ ?? 1));
  const chestCandL: number[] = [];
  const chestCandR: number[] = [];

  for (let vi = 0; vi < bpArr.length; vi += 3) {
    const bx = bpArr[vi]!;
    const by = bpArr[vi + 1]!;
    const bz = bpArr[vi + 2]!;
    if (bx > 0.045 && bx < 0.145 && by > chestRefY - 0.13 && by < chestRefY + 0.04 && bz > 0) {
      chestCandL.push(bx, by, bz);
      if (bz > bestChestLZ) {
        bestChestLZ = bz;
        chestLSurf.set(bx, by, bz);
      }
    }
    if (bx < -0.045 && bx > -0.145 && by > chestRefY - 0.13 && by < chestRefY + 0.04 && bz > 0) {
      chestCandR.push(bx, by, bz);
      if (bz > bestChestRZ) {
        bestChestRZ = bz;
        chestRSurf.set(bx, by, bz);
      }
    }
    // Sample pelvic landmarks strictly on the true sagittal midline (|x| < 5 mm scaled):
    // wider windows grab inner-thigh or inner-glute overhang vertices 18–35 mm below the
    // real midline skin, floating anchors in mid-air once x is zeroed.
    const drop = (hipBase.y - by) / ev.scaleY;
    const depth = bz / ev.scaleXZ;
    const onMidline = Math.abs(bx) < 0.005 * ev.scaleXZ;
    if (onMidline && drop < 0.115 && drop > 0.05 && depth < -0.012 && depth > -0.048) {
      const score = Math.abs(drop - 0.075) + Math.abs(depth + 0.0254) * 1.1;
      if (score < bestPosteriorScore) {
        bestPosteriorScore = score;
        pelvisPostSurf.set(0, by, bz);
      }
    }
    // Inferior pelvic floor (anterior/mid crotch vestibule, true midline skin).
    if (onMidline && drop > 0.065 && drop < 0.12 && depth > 0.012 && depth < 0.055) {
      const score = Math.abs(drop - 0.0915) + Math.abs(depth - 0.028) * 1.1;
      if (score < bestInferiorScore) {
        bestInferiorScore = score;
        pelvisInfSurf.set(0, by, bz);
      }
    }
    if (onMidline && drop > 0.065 && drop < 0.12 && depth > -0.008 && depth < 0.022) {
      const perinealScore = Math.abs(drop - 0.0895) + Math.abs(depth - 0.0086) * 1.1;
      if (perinealScore < bestPerinealScore) {
        bestPerinealScore = perinealScore;
        perinealSurf.set(0, by, bz);
      }
    }
    if (Math.abs(bx) < 0.018 * ev.scaleXZ) {
      if (drop > 0.042 && drop < 0.098 && depth > 0.04 && bz > bestPelvisZ) {
        bestPelvisZ = bz;
        pelvisAntSurf.set(0, by, bz);
      }
      const abdDy = Math.abs((by - hipBase.y) / ev.scaleY - 0.068);
      if (abdDy < 0.025 && depth > 0.045) {
        const abdScore = abdDy * 2.0 + Math.abs(bx) - depth * 0.25;
        if (abdScore < bestAbdomenScore) {
          bestAbdomenScore = abdScore;
          abdomenMidSurf.set(0, by, bz);
        }
      }
      if (drop >= 0.015 && drop <= 0.048 && depth > 0.045) {
        const puScore = Math.abs(drop - 0.032) * 2.0 + Math.abs(bx) - depth * 0.25;
        if (puScore < bestPelvisUpperScore) {
          bestPelvisUpperScore = puScore;
          pelvisUpperSurf.set(0, by, bz);
        }
      }
    }
  }

  // The chest apex is the local summit of the breast or pectoral mound, not the most forward vertex.
  // Follow the source landmark as the contour compresses, keeping the usual peak fit for fuller forms.
  const sites = compressedChestSites(ev.asset);
  const follow = sites ? THREE.MathUtils.smoothstep(-(builtWeights[CHEST_SIZE_MORPH] ?? 0), 0.1, 0.42) : 0;
  if (follow < 1) {
    chestApex(chestCandL, bestChestLZ, chestLSurf);
    chestApex(chestCandR, bestChestRZ, chestRSurf);
  }
  if (sites && follow) {
    chestLSurf.lerp(new THREE.Vector3().fromArray(ev.bodyPos, sites.left), follow);
    chestRSurf.lerp(new THREE.Vector3().fromArray(ev.bodyPos, sites.right), follow);
  }

  const anatomicalAnchors: Rig3DAnatomicalAnchors = {
    chestL: chestLSurf,
    chestR: chestRSurf,
    chestNormalL: new THREE.Vector3(0.22, -0.06, 0.97).normalize(),
    chestNormalR: new THREE.Vector3(-0.22, -0.06, 0.97).normalize(),
    sternum: new THREE.Vector3(0, (chestLSurf.y + chestRSurf.y) * 0.5 + 0.01, Math.min(chestLSurf.z, chestRSurf.z) - 0.018),
    pelvisAnterior: pelvisAntSurf,
    pelvisInferior: pelvisInfSurf,
    pelvisNormal: new THREE.Vector3(0, -0.32, 0.94).normalize(),
    pelvisPosterior: pelvisPostSurf,
    pelvisPosteriorNormal: new THREE.Vector3(0, -0.78, -0.62).normalize(),
    perinealBridge: perinealSurf,
    pelvisUpper: pelvisUpperSurf,
    abdomenMid: abdomenMidSurf,
    hipsCenter: hipBase.clone(),
    mouthCenter: new THREE.Vector3(0, ev.eyeCenterL.y - 0.056, 0.105),
    lHand: restWorldPositions[8]!.clone(),
    rHand: restWorldPositions[12]!.clone(),
  };

  // Surface regions: anchors resolve to rest-pose skin points with outward normals.
  const surfaceAnchorFrames: Record<Rig3DSurfaceAnchorName, { origin: THREE.Vector3; normal: THREE.Vector3 }> = {
    pelvisAnterior: { origin: anatomicalAnchors.pelvisAnterior, normal: anatomicalAnchors.pelvisNormal },
    pelvisInferior: { origin: anatomicalAnchors.pelvisInferior, normal: new THREE.Vector3(0, -0.97, 0.24).normalize() },
    pelvisPosterior: { origin: anatomicalAnchors.pelvisPosterior, normal: anatomicalAnchors.pelvisPosteriorNormal },
    perinealBridge: { origin: anatomicalAnchors.perinealBridge, normal: new THREE.Vector3(0, -0.96, -0.28).normalize() },
    pelvisUpper: { origin: anatomicalAnchors.pelvisUpper!, normal: new THREE.Vector3(0, 0.12, 0.99).normalize() },
    abdomenMid: { origin: anatomicalAnchors.abdomenMid!, normal: new THREE.Vector3(0, 0.04, 1.0).normalize() },
    chestL: { origin: anatomicalAnchors.chestL, normal: anatomicalAnchors.chestNormalL },
    chestR: { origin: anatomicalAnchors.chestR, normal: anatomicalAnchors.chestNormalR },
  };
  const pelvisPosteriorLocal = anatomicalAnchors.pelvisPosterior.clone().sub(restWorldPositions[0]!);

  return {
    hipBase,
    chestLSurf,
    chestRSurf,
    pelvisInfSurf,
    pelvisPostSurf,
    anatomicalAnchors,
    surfaceAnchorFrames,
    pelvisPosteriorLocal,
  };
}

/** Named skin sites (soft-body ids, chest/pelvis anchors, belly, sternum) plus a tangent offset, snapped to the skin. */
export function resolveRigSkinSite(params: {
  site: string;
  offsetMm: { u?: number; v?: number };
  skinSites: Map<string, { point: THREE.Vector3; normal: THREE.Vector3 }>;
  skinContacts: SkinContactSystem | null;
  torsoMesh: THREE.SkinnedMesh;
  torsoGeo: THREE.BufferGeometry;
  skeleton: THREE.Skeleton;
  ensureMatrixWorld: () => void;
}): Rig3DSkinSite | null {
  const { site, offsetMm, skinSites, skinContacts, torsoMesh, torsoGeo, skeleton, ensureMatrixWorld } = params;
  const base = skinSites.get(site);
  if (!base || !skinContacts) return null;
  const n = base.normal.clone().normalize();
  const up = Math.abs(n.y) > 0.92 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  const u = new THREE.Vector3().crossVectors(up, n).normalize();
  const v = new THREE.Vector3().crossVectors(n, u).normalize();
  const target = base.point
    .clone()
    .addScaledVector(u, clamp(offsetMm.u ?? 0, -120, 120) * 0.001)
    .addScaledVector(v, clamp(offsetMm.v ?? 0, -120, 120) * 0.001);
  const snap = skinContacts.snapToSkin(target, 0.05);
  if (!snap) return null;
  // World position through the vertex's own skinning at the current pose.
  ensureMatrixWorld();
  const worldPoint = snap.point.clone();
  torsoMesh.applyBoneTransform(snap.index, worldPoint);
  worldPoint.applyMatrix4(torsoMesh.matrixWorld);
  const tip = snap.point.clone().addScaledVector(snap.normal, 0.01).applyMatrix4(torsoMesh.bindMatrix);
  const si = torsoGeo.getAttribute('skinIndex') as THREE.BufferAttribute;
  const sw = torsoGeo.getAttribute('skinWeight') as THREE.BufferAttribute;
  const m = new THREE.Matrix4();
  const acc = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  for (let k = 0; k < 4; k++) {
    const w = sw.getComponent(snap.index, k);
    if (w <= 0) continue;
    const bi = si.getComponent(snap.index, k);
    const bone = skeleton.bones[bi];
    if (!bone) continue;
    m.multiplyMatrices(bone.matrixWorld, skeleton.boneInverses[bi]!);
    acc.addScaledVector(tmp.copy(tip).applyMatrix4(m), w);
  }
  const worldNormal = acc.sub(worldPoint).normalize();
  return { modelPoint: snap.point, modelNormal: snap.normal, worldPoint, worldNormal };
}
