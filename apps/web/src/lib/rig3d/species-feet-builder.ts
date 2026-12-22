import * as THREE from 'three';
import type { RigPalette, SpeciesModelId } from '@lifesim/bundled';
import { buildLoft } from './loft';
import { hasFoot } from './mobility';
import { stageSupport } from './stage-shadow';
import type { BodyPlanDescriptor } from './body-plan';
import type { EvaluatedUniversalHuman } from './universal-human-data';

export interface BuildSpeciesFeetParams {
  pal: RigPalette;
  ev: EvaluatedUniversalHuman;
  bodyPlan: BodyPlanDescriptor;
  activeSpecies: SpeciesModelId;
  footKind: string;
  bonesByName: Record<string, THREE.Bone | undefined>;
  restWorldPositions: THREE.Vector3[];
  skeleton: THREE.Skeleton;
  coatMat: THREE.MeshStandardMaterial;
  skinCol: THREE.Color;
  shadeCol: THREE.Color;
  bellyCol: THREE.Color;
  darkCol: THREE.Color;
  hornCol: THREE.Color;
  hairCol: THREE.Color;
  mountedGroups: THREE.Object3D[];
  supports: ReturnType<typeof stageSupport>[];
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
}

const CLOVEN_SPECIES = new Set<string>(['anthro-bovine', 'satyr', 'deer']);

/**
 * Builds articulated digitigrade paw, cloven/equine hoof, or scuted talon feet mounted on `[lr]Toe`.
 * Preserves `pad.children[0]` as the primary sole mesh and exact `species_digit_*` counts (4 paw, 0 hoof, 3 talon).
 */
export function buildSpeciesFeet(params: BuildSpeciesFeetParams): void {
  const {
    pal,
    ev,
    bodyPlan,
    activeSpecies,
    footKind,
    bonesByName,
    restWorldPositions,
    skeleton,
    coatMat,
    skinCol,
    shadeCol,
    bellyCol,
    darkCol,
    hornCol,
    hairCol,
    mountedGroups,
    supports,
    trackGeo,
  } = params;

  const hoof = footKind === 'hoof';
  const talons = footKind === 'talon';
  const cloven = hoof && (CLOVEN_SPECIES.has(activeSpecies) || bodyPlan.headMorph === 'bovine' || bodyPlan.headMorph === 'deer');
  const equineHoof = hoof && !cloven && (activeSpecies === 'anthro-equine' || bodyPlan.headMorph === 'muzzle-equine');

  for (const side of ['l', 'r'] as const) {
    if (!hasFoot(pal, side === 'l' ? 'left' : 'right', bodyPlan.lowerBody)) continue;
    const toe = bonesByName[side + 'Toe'];
    const foot = bonesByName[side + 'Foot'];
    if (!foot || !toe) continue;

    const width = ev.scaleXZ;
    const height = ev.scaleY;
    const reach = toe.position.z;
    const sole = -restWorldPositions[skeleton.bones.indexOf(toe)]!.y;
    const pad = new THREE.Group();
    pad.name = hoof ? 'species_hoof_accent' : talons ? 'species_talon_foot' : 'species_paw_accent';
    pad.position.x = -toe.position.x;
    toe.add(pad);
    mountedGroups.push(pad);

    const base = hoof ? hornCol.clone().multiplyScalar(0.4) : shadeCol;
    const plantarDark = darkCol.clone().lerp(new THREE.Color('#20191e'), 0.45);
    const footGeo = trackGeo(
      buildLoft(
        16,
        24,
        (t, u) => {
          const a = u * Math.PI * 2;
          const radius = Math.sin(Math.PI * t) ** 0.64;
          if (hoof) {
            const wall = THREE.MathUtils.smoothstep(t, 0.06, 0.94);
            const bevel = Math.sin(Math.min(1, t * 8, (1 - t) * 6) * Math.PI * 0.5);
            const rim = Math.exp(-(((t - 0.83) / 0.07) ** 2));
            const forward = Math.sin(a);
            const rear = Math.max(0, -forward);
            // Midline cloven cleft for bovine / deer / satyr hooves.
            const cleft = cloven ? Math.exp(-((Math.cos(a) / 0.16) ** 2)) * THREE.MathUtils.smoothstep(forward, 0.05, 0.85) * (1 - wall * 0.72) : 0;
            const r = bevel * (1.1 - 0.29 * wall + 0.034 * rim) * (1 - 0.34 * cleft);
            return [
              Math.cos(a) * width * 0.054 * r,
              sole + height * wall * (0.085 + 0.012 * forward * r),
              reach * (forward * 0.47 * r - 0.405 * wall - rear * r * (0.09 + 0.085 * wall)),
            ];
          }
          return [
            Math.cos(a) * width * (talons ? 0.043 : 0.054) * radius,
            sole + 0.068 * height * t,
            reach * (Math.sin(a) * 0.39 * radius - 0.03 - 0.22 * t),
          ];
        },
        (t, u, out) => {
          const a = u * Math.PI * 2;
          if (!hoof) {
            if (talons) {
              // Subtle reptilian/avian scute bands over the dorsal tarsus.
              const scute = 0.5 + 0.5 * Math.sin(t * Math.PI * 10);
              return out
                .copy(base)
                .lerp(skinCol, 0.45 * t)
                .lerp(darkCol, scute * 0.12 * Math.max(0, Math.sin(a)));
            }
            // Dark fleshy plantar pad on the ventral underside of paws.
            const ventral = THREE.MathUtils.smoothstep(-Math.sin(a), 0.18, 0.88) * (1 - THREE.MathUtils.smoothstep(t, 0.22, 0.62));
            return out
              .copy(base)
              .lerp(skinCol, 0.5 * t)
              .lerp(plantarDark, ventral * 0.72);
          }
          const forward = Math.sin(a);
          const cleftShade = cloven ? Math.exp(-((Math.cos(a) / 0.14) ** 2)) * THREE.MathUtils.smoothstep(forward, 0.1, 0.85) : 0;
          const wall = out.copy(base).lerp(darkCol, 0.38 * t + 0.45 * cleftShade);
          return wall.lerp(shadeCol, 0.42 * THREE.MathUtils.smoothstep(t, 0.78, 0.96));
        },
      ),
    );
    const soleMesh = new THREE.Mesh(footGeo, coatMat);
    soleMesh.name = 'species_' + (hoof ? 'hoof' : 'pad') + '_' + side;
    pad.add(soleMesh);
    const soleParts: THREE.Mesh[] = [soleMesh];

    const count = hoof ? 0 : talons ? 3 : 4;
    for (let i = 0; i < count; i++) {
      const f = (i - (count - 1) / 2) / ((count - 1) / 2);
      const length = reach * (talons ? 0.34 : 0.2) * (1 - 0.22 * f * f);
      const digitGeo = trackGeo(
        buildLoft(
          12,
          12,
          (t, u) => {
            const a = u * Math.PI * 2;
            const clawStart = talons ? 0.64 : 0.74;
            const claw = THREE.MathUtils.smoothstep(t, clawStart, 1);
            const r = Math.sin(t * Math.PI) ** 0.7 * (1 - (talons ? 0.54 : 0.44) * claw);
            const y = sole + height * (0.02 - (talons ? 0.015 : 0.01) * claw ** 2 + (talons ? 0.014 : 0.019) * r * Math.sin(a));
            return [width * (f * 0.038 + Math.cos(a) * r * (talons ? 0.012 : 0.014)), y, reach * 0.016 + t * length * 2];
          },
          (t, u, out) => {
            if (talons) {
              const scute = 0.5 + 0.5 * Math.sin(t * Math.PI * 14);
              const tip = THREE.MathUtils.smoothstep(t, 0.58, 0.8);
              return out
                .copy(base)
                .lerp(darkCol, scute * 0.16 * (1 - tip))
                .lerp(hornCol, tip);
            }
            const a = u * Math.PI * 2;
            const clawTip = THREE.MathUtils.smoothstep(t, 0.74, 0.9);
            const toePad = Math.max(0, -Math.sin(a)) * THREE.MathUtils.smoothstep(t, 0.15, 0.65) * (1 - clawTip);
            return out
              .copy(base)
              .lerp(bellyCol, t * 0.62)
              .lerp(plantarDark, toePad * 0.58)
              .lerp(hornCol, clawTip * 0.85);
          },
        ),
      );
      const digit = new THREE.Mesh(digitGeo, coatMat);
      digit.name = 'species_digit_' + side + i;
      pad.add(digit);
      soleParts.push(digit);
    }

    // Rear hallux spur for avian / draconic talons (added after species_digit_* to preserve exact digit counts).
    if (talons) {
      const halluxLen = reach * 0.28;
      const halluxGeo = trackGeo(
        buildLoft(
          10,
          10,
          (t, u) => {
            const a = u * Math.PI * 2;
            const claw = THREE.MathUtils.smoothstep(t, 0.58, 1);
            const r = Math.sin(t * Math.PI) ** 0.72 * (1 - 0.52 * claw);
            const y = sole + height * (0.024 - 0.012 * claw ** 2 + 0.011 * r * Math.sin(a));
            return [width * Math.cos(a) * r * 0.011, y, -reach * 0.03 - t * halluxLen];
          },
          (t, _u, out) => out.copy(base).lerp(hornCol, THREE.MathUtils.smoothstep(t, 0.52, 0.78)),
        ),
      );
      const hallux = new THREE.Mesh(halluxGeo, coatMat);
      hallux.name = 'species_hallux_' + side;
      pad.add(hallux);
      soleParts.push(hallux);
    }

    // Furred fetlock / coronet tuft above equine hooves (added after species_hoof_*).
    if (equineHoof) {
      const tuftGeo = trackGeo(
        buildLoft(
          10,
          14,
          (t, u) => {
            const a = u * Math.PI * 2;
            const env = Math.sin(t * Math.PI) ** 0.72;
            const rearFlare = Math.max(0, -Math.sin(a));
            const r = width * (0.044 + 0.018 * rearFlare * (1 - t)) * env;
            const y = sole + height * (0.072 + t * 0.056);
            const z = -reach * 0.4 + Math.sin(a) * r * 0.85 - rearFlare * env * 0.02 * (1 - t) * width;
            return [Math.cos(a) * r, y, z];
          },
          (t, _u, out) => out.copy(hairCol).lerp(shadeCol, t * 0.45),
        ),
      );
      const tuft = new THREE.Mesh(tuftGeo, coatMat);
      tuft.name = 'species_fetlock_tuft_' + side;
      pad.add(tuft);
    }

    supports.push(stageSupport(soleParts));
  }
}
