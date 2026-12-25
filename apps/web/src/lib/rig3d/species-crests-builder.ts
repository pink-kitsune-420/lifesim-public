import * as THREE from 'three';
import type { SpeciesModelId } from '@lifesim/bundled';
import { buildLoft } from './loft';
import type { BodyPlanDescriptor } from './body-plan';
import type { EvaluatedUniversalHuman } from './universal-human-data';

export interface BuildSpeciesCrestsParams {
  headParent: THREE.Object3D;
  neckBone?: THREE.Bone;
  ev: EvaluatedUniversalHuman;
  bodyPlan: BodyPlanDescriptor;
  activeSpecies: SpeciesModelId;
  eyeMid: THREE.Vector3;
  coatMat: THREE.MeshStandardMaterial;
  skinCol: THREE.Color;
  /** The colour the head's own fur is painted. */
  coatCol: THREE.Color;
  bellyCol: THREE.Color;
  darkCol: THREE.Color;
  hornCol: THREE.Color;
  hairCol: THREE.Color;
  /** Their own hair hangs over the brow already. */
  hasFringe: boolean;
  mountedGroups: THREE.Object3D[];
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
}

/** The part of a mane that falls over the forehead. It gives way to a fringe. */
export const FORELOCK = 'species_equine_forelock';
export const fringeCovers = (bangs: string): boolean => bangs !== 'none' && bangs !== 'pushed-back';

/**
 * Builds sculpted, closed, outward-normal species hair/mane/cheek-ruff/head-crest lofts.
 * Sized compactly so they stay cleanly inside face-camera framing (`extent < 1`).
 */
export function buildSpeciesCrests(params: BuildSpeciesCrestsParams): void {
  const {
    headParent,
    neckBone,
    ev,
    bodyPlan,
    activeSpecies,
    eyeMid,
    coatMat,
    skinCol,
    coatCol,
    bellyCol,
    darkCol,
    hornCol,
    hairCol,
    hasFringe,
    mountedGroups,
    trackGeo,
  } = params;
  const { headMorph } = bodyPlan;
  const s = ev.headSize;

  // Equine / Centaur neck-crest mane & forelock tuft
  if (headMorph === 'muzzle-equine' || activeSpecies === 'centaur') {
    // Out of the parting between the ears and down the forehead to a point above the eyes.
    const forelockGeo = trackGeo(
      buildLoft(
        18,
        12,
        (t, u) => {
          const ang = u * Math.PI * 2;
          const wide = Math.sin(Math.min(1, t * 3.2 + 0.08) * Math.PI * 0.5) * (1 - t) ** 0.62;
          return [
            0.005 * Math.sin(t * 2.6) * s + Math.cos(ang) * 0.0155 * s * wide,
            eyeMid.y + (0.118 - 0.082 * t) * s + Math.sin(ang) * 0.002 * s * wide,
            eyeMid.z + (-0.03 + 0.056 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.5)) * s + Math.sin(ang) * 0.0055 * s * wide,
          ];
        },
        (t, u, out) => out.copy(hairCol).multiplyScalar(0.86 + 0.2 * Math.sin(t * Math.PI) * Math.max(0, Math.cos((u - 0.25) * Math.PI * 2))),
      ),
    );
    const forelock = new THREE.Mesh(forelockGeo, coatMat);
    forelock.name = FORELOCK;
    forelock.visible = !hasFringe;
    headParent.add(forelock);
    if (headParent instanceof THREE.Bone) mountedGroups.push(forelock);

    if (neckBone) {
      const maneGeo = trackGeo(
        buildLoft(
          16,
          12,
          (t, u) => {
            const ang = u * Math.PI * 2;
            const env = Math.sin(t * Math.PI) ** 0.62;
            const ridge = Math.max(0, -Math.sin(ang));
            const rx = 0.016 * s * env;
            const rz = (0.024 + 0.026 * ridge) * s * env;
            const y = (-0.015 + t * 0.145) * s;
            const z = (-0.056 - 0.022 * Math.sin(t * Math.PI)) * s;
            return [Math.cos(ang) * rx, y, z + Math.sin(ang) * rz];
          },
          (t, u, out) => out.copy(hairCol).lerp(darkCol, 0.25 * (1 - Math.abs(Math.sin(u * Math.PI * 2))) + 0.15 * t),
        ),
      );
      const mane = new THREE.Mesh(maneGeo, coatMat);
      mane.name = 'species_equine_mane';
      neckBone.add(mane);
      mountedGroups.push(mane);
    }
  }

  // Feline / Canine subtle cheek-fur ruffs framing the lower jaw
  if (headMorph === 'muzzle-feline' || headMorph === 'muzzle-canine' || headMorph === 'werewolf') {
    const feline = headMorph === 'muzzle-feline';
    for (const side of [-1, 1] as const) {
      const ruffGeo = trackGeo(
        buildLoft(
          10,
          10,
          (t, u) => {
            // A flat lock of fur lying back along the jaw, wide where it grows and pointed at the tip.
            const ang = u * Math.PI * 2;
            const env = Math.min(1, Math.sin(Math.min(1, t * 2.4) * Math.PI * 0.5) ** 0.7) * Math.cos(t * Math.PI * 0.5) ** 0.8;
            const spread = feline ? 0.008 : 0.012;
            const drop = feline ? 0.03 : 0.04;
            const rx = 0.0045 * s * env;
            const ry = 0.012 * s * env;
            return [
              side * (0.041 + t * t * spread) * s + Math.cos(ang) * rx,
              eyeMid.y + (-0.03 - t * drop) * s + Math.sin(ang) * ry,
              eyeMid.z + (-0.02 - t * 0.05) * s - Math.sin(ang) * ry * 0.5,
            ];
          },
          (t, _u, out) => out.copy(coatCol).lerp(bellyCol, Math.max(0, t - 0.55) * 0.6),
        ),
      );
      const ruff = new THREE.Mesh(ruffGeo, coatMat);
      ruff.name = `species_cheek_ruff_${side < 0 ? 'R' : 'L'}`;
      headParent.add(ruff);
      if (headParent instanceof THREE.Bone) mountedGroups.push(ruff);
    }
  }

  // Draconic / Reptilian dorsal head crest swept back along the crown
  if (headMorph === 'snout-draconic' || headMorph === 'snout-reptilian') {
    const draconic = headMorph === 'snout-draconic';
    const crestGeo = trackGeo(
      buildLoft(
        16,
        12,
        (t, u) => {
          const ang = u * Math.PI * 2;
          const env = Math.sin(t * Math.PI) ** 0.62;
          const ridge = Math.max(0, Math.sin(ang));
          const fin = draconic ? 1 + 0.25 * Math.cos(t * Math.PI * 6) : 1;
          const rx = (draconic ? 0.01 : 0.008) * s * env;
          const ry = ((draconic ? 0.018 : 0.012) + ridge * (draconic ? 0.028 : 0.018) * fin) * s * env;
          const y = eyeMid.y + (0.072 + 0.026 * Math.sin(t * Math.PI * 0.9) - t * 0.052) * s;
          const z = eyeMid.z + (0.008 - t * 0.118) * s;
          return [Math.cos(ang) * rx, y + Math.sin(ang) * ry, z];
        },
        (t, u, out) => out.copy(hornCol).lerp(darkCol, 0.22 + 0.42 * t + 0.18 * Math.max(0, Math.sin(u * Math.PI * 2))),
      ),
    );
    const crest = new THREE.Mesh(crestGeo, coatMat);
    crest.name = 'species_draconic_crest';
    headParent.add(crest);
    if (headParent instanceof THREE.Bone) mountedGroups.push(crest);
  }
}
