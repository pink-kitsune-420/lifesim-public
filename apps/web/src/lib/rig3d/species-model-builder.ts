import * as THREE from 'three';
import type { ArtStyleRender, CoatColorId, LegStanceId, RigPalette, SpeciesModelId, TailStyleId } from '@lifesim/bundled';
import type { EvaluatedUniversalHuman } from './universal-human-data';
import { resolveBodyPlanDescriptor, type BodyPlanDescriptor } from './body-plan';

export interface SpeciesModelController {
  readonly group: THREE.Group;
  readonly activeSpecies: SpeciesModelId;
  readonly activeTail: TailStyleId;
  readonly bodyPlan: BodyPlanDescriptor;
  update(dt: number, elapsed: number, hipsVelocity?: THREE.Vector3, loopId?: string): void;
  dispose(): void;
}

const DEFAULT_SPECIES_TAIL: Record<string, TailStyleId> = {
  human: 'none',
  kemonomimi: 'canine-bushy',
  'anthro-canine': 'canine-bushy',
  'anthro-feline': 'feline-slender',
  'anthro-equine': 'equine-flowing',
  'anthro-draconic': 'draconic-ridged',
  'anthro-lagomorph': 'lagomorph-fluffy',
  'anthro-avian': 'avian-fan',
  'synthetic-android': 'none',
  'harpy-avian': 'avian-fan',
  'slime-gelatinous': 'none',
  centaur: 'equine-flowing',
  'lamia-naga': 'serpentine-trunk',
  'arachne-insectoid': 'none',
  'lizardfolk-reptilian': 'reptilian-thick',
  dragonkin: 'draconic-ridged',
  merfolk: 'none',
  cecaelia: 'none',
};

function buildLoft(
  rings: number,
  radial: number,
  sample: (t: number, u: number) => [number, number, number],
  colorAt?: (t: number, u: number, out: THREE.Color) => THREE.Color,
  caps: { start?: boolean; end?: boolean } = { start: true, end: true },
): THREE.BufferGeometry {
  const stride = radial + 1;
  const ringVerts = (rings + 1) * stride;
  const extraStart = caps.start ? 1 : 0;
  const extraEnd = caps.end ? 1 : 0;
  const totalVerts = ringVerts + extraStart + extraEnd;
  const pos = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  const col = colorAt ? new Float32Array(totalVerts * 3) : null;
  const cTmp = new THREE.Color('#ffffff');

  for (let r = 0; r <= rings; r++) {
    const t = r / rings;
    for (let j = 0; j <= radial; j++) {
      const u = j / radial;
      const idx = r * stride + j;
      const [x, y, z] = sample(t, u);
      pos[idx * 3] = x;
      pos[idx * 3 + 1] = y;
      pos[idx * 3 + 2] = z;
      uv[idx * 2] = u;
      uv[idx * 2 + 1] = t;
      if (col && colorAt) {
        colorAt(t, u, cTmp);
        col[idx * 3] = cTmp.r;
        col[idx * 3 + 1] = cTmp.g;
        col[idx * 3 + 2] = cTmp.b;
      }
    }
  }

  const indices: number[] = [];
  for (let r = 0; r < rings; r++) {
    for (let j = 0; j < radial; j++) {
      const a = r * stride + j;
      const b = a + 1;
      const c = (r + 1) * stride + j;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  let nextVert = ringVerts;
  if (caps.start) {
    const capIdx = nextVert++;
    let sx = 0,
      sy = 0,
      sz = 0;
    for (let j = 0; j < radial; j++) {
      sx += pos[j * 3]!;
      sy += pos[j * 3 + 1]!;
      sz += pos[j * 3 + 2]!;
    }
    pos[capIdx * 3] = sx / radial;
    pos[capIdx * 3 + 1] = sy / radial;
    pos[capIdx * 3 + 2] = sz / radial;
    uv[capIdx * 2] = 0.5;
    uv[capIdx * 2 + 1] = 0;
    if (col && colorAt) {
      colorAt(0, 0.5, cTmp);
      col[capIdx * 3] = cTmp.r;
      col[capIdx * 3 + 1] = cTmp.g;
      col[capIdx * 3 + 2] = cTmp.b;
    }
    for (let j = 0; j < radial; j++) indices.push(capIdx, j, j + 1);
  }
  if (caps.end) {
    const capIdx = nextVert;
    const base = rings * stride;
    let ex = 0,
      ey = 0,
      ez = 0;
    for (let j = 0; j < radial; j++) {
      ex += pos[(base + j) * 3]!;
      ey += pos[(base + j) * 3 + 1]!;
      ez += pos[(base + j) * 3 + 2]!;
    }
    pos[capIdx * 3] = ex / radial;
    pos[capIdx * 3 + 1] = ey / radial;
    pos[capIdx * 3 + 2] = ez / radial;
    uv[capIdx * 2] = 0.5;
    uv[capIdx * 2 + 1] = 1;
    if (col && colorAt) {
      colorAt(1, 0.5, cTmp);
      col[capIdx * 3] = cTmp.r;
      col[capIdx * 3 + 1] = cTmp.g;
      col[capIdx * 3 + 2] = cTmp.b;
    }
    for (let j = 0; j < radial; j++) indices.push(capIdx, base + j + 1, base + j);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function setUniformGeoColor(geo: THREE.BufferGeometry, c: THREE.Color): void {
  const count = geo.getAttribute('position').count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
}

export function createSpeciesModelController(opts: {
  pal: RigPalette;
  render?: ArtStyleRender;
  ev: EvaluatedUniversalHuman;
  bonesByName: Record<string, THREE.Bone | undefined>;
  restWorldPositions: THREE.Vector3[];
  skeleton: THREE.Skeleton;
  pelvisPosteriorLocal: THREE.Vector3;
  shoesOn: boolean;
  bodyPlan?: BodyPlanDescriptor;
}): SpeciesModelController {
  const { pal, ev, bonesByName, restWorldPositions, pelvisPosteriorLocal, shoesOn } = opts;
  const bodyPlan = opts.bodyPlan ?? resolveBodyPlanDescriptor(pal);
  const activeSpecies = (pal.speciesModel as SpeciesModelId | undefined) ?? 'human';
  const requestedTail = (pal.tailStyle as TailStyleId | undefined) ?? 'auto';
  const activeTail = requestedTail === 'auto' ? (DEFAULT_SPECIES_TAIL[activeSpecies] ?? 'none') : requestedTail;
  const legStance = (pal.legStance as LegStanceId | undefined) ?? (bodyPlan.lowerBody === 'digitigrade' ? 'digitigrade' : 'plantigrade');
  const coatId = (pal.coatColor as CoatColorId | undefined) ?? 'match-skin';

  const group = new THREE.Group();
  group.name = 'species_model_extensions';
  const mountedGroups: THREE.Object3D[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const isPlainHuman =
    activeSpecies === 'human' &&
    activeTail === 'none' &&
    legStance === 'plantigrade' &&
    bodyPlan.lowerBody === 'biped' &&
    bodyPlan.armPairs === 1 &&
    bodyPlan.wingPairs === 0 &&
    bodyPlan.surfaceMedium === 'skin' &&
    bodyPlan.headMorph === 'human';

  if (isPlainHuman) {
    return {
      group,
      activeSpecies,
      activeTail,
      bodyPlan,
      update() {},
      dispose() {},
    };
  }

  const headBone = bonesByName.head;
  const hipsBone = bonesByName.hips;
  const chestBone = bonesByName.chest;
  const headJoint = restWorldPositions[4] ?? new THREE.Vector3(0, 1.48, 0);
  const eyeMid = ev.eyeCenterL.clone().add(ev.eyeCenterR).multiplyScalar(0.5).sub(headJoint);
  const palateLocal = ev.oralLandmarks.palateApex.clone().sub(headJoint);
  const snoutOrigin = new THREE.Vector3(0, eyeMid.y - 0.024 * ev.headSize, Math.max(palateLocal.z, eyeMid.z) - 0.016);

  const skinCol = new THREE.Color(pal.skin || '#efc0a1');
  const shadeCol = new THREE.Color(pal.skinShade || '#c99375');
  const bellyCol = skinCol.clone().lerp(new THREE.Color('#f7f2ec'), coatId === 'obsidian' ? 0.25 : 0.48);
  const darkCol = skinCol.clone().lerp(new THREE.Color('#19171c'), 0.72);
  const pinkInnerCol = new THREE.Color('#d88c99').lerp(skinCol, 0.28);
  const hornCol = new THREE.Color('#2d2930').lerp(shadeCol, 0.22);
  const hairCol = new THREE.Color(pal.hair || '#3a2a30');

  const isScaly = bodyPlan.surfaceMedium === 'scales';
  const isChitin = bodyPlan.surfaceMedium === 'chitin';
  const isMech = bodyPlan.surfaceMedium === 'synth-metal';
  const isGel = bodyPlan.surfaceMedium === 'translucent-gel';

  // Pooled <= 4-attrib MeshStandardMaterial across all species parts
  const coatMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: isGel ? 0.12 : isChitin ? 0.16 : isMech ? 0.24 : isScaly ? 0.34 : 0.68,
      metalness: isMech ? 0.82 : isChitin ? 0.14 : isScaly ? 0.08 : 0.0,
      transparent: isGel,
      opacity: isGel ? 0.68 : 1.0,
      side: THREE.DoubleSide,
    }),
  );
  coatMat.customProgramCacheKey = () => `species_coat_${isGel ? 'gel' : 'solid'}_v1`;

  const earGroupL = new THREE.Group();
  const earGroupR = new THREE.Group();
  let hasEars = false;
  let baseEarTiltL = -0.3;

  // ── 1. Head / Muzzle / Ears / Horns / Mandibles / Crest ──
  if (headBone && bodyPlan.headMorph !== 'human') {
    const headMod = new THREE.Group();
    headMod.name = `species_head_${bodyPlan.headMorph}`;
    headBone.add(headMod);
    mountedGroups.push(headMod);

    const buildCanineOrFelineEars = (tall: number, width: number, tiltOut: number, tipPoint: number) => {
      hasEars = true;
      baseEarTiltL = -tiltOut;
      for (const side of [-1, 1]) {
        const earPivot = side < 0 ? earGroupR : earGroupL;
        earPivot.name = `species_ear_${side < 0 ? 'R' : 'L'}`;
        earPivot.position.set(side * 0.068, eyeMid.y + 0.072, eyeMid.z - 0.052);
        earPivot.rotation.set(-0.14, side * 0.22, -side * tiltOut);
        const earGeo = trackGeo(
          buildLoft(
            12,
            14,
            (t, u) => {
              const ang = u * Math.PI * 2;
              const env = Math.pow(1 - t, tipPoint) * Math.sin(Math.min(1, t * 2.2) * Math.PI * 0.5);
              const rx = Math.cos(ang) * width * env;
              const rz = Math.sin(ang) * width * 0.52 * env - (t > 0.15 ? 0.004 * Math.sin(u * Math.PI * 2) : 0);
              const scoop = Math.sin(ang) > 0 && t > 0.12 && t < 0.88 ? -0.0045 * Math.sin(ang) * Math.sin(t * Math.PI) : 0;
              return [rx, t * tall, rz + scoop];
            },
            (t, u, out) => {
              const ang = u * Math.PI * 2;
              const inner = Math.max(0, Math.sin(ang)) * Math.sin(t * Math.PI);
              return out
                .copy(skinCol)
                .lerp(darkCol, Math.max(0, t - 0.65) * 0.7)
                .lerp(pinkInnerCol, inner * 0.78);
            },
          ),
        );
        earPivot.add(new THREE.Mesh(earGeo, coatMat));
        headMod.add(earPivot);
      }
    };

    const headMorph = bodyPlan.headMorph;
    if (headMorph === 'kemonomimi') {
      buildCanineOrFelineEars(activeSpecies === 'anthro-lagomorph' ? 0.145 : 0.088, 0.028, 0.34, activeSpecies === 'anthro-lagomorph' ? 0.42 : 0.82);
    } else if (headMorph === 'muzzle-canine') {
      buildCanineOrFelineEars(0.095, 0.03, 0.3, 0.88);
      const snoutGeo = trackGeo(
        buildLoft(
          16,
          18,
          (t, u) => {
            const ang = u * Math.PI * 2;
            const len = 0.072 * ev.headSize;
            const width = (0.042 - 0.025 * Math.pow(t, 0.85)) * ev.headSize;
            const height = (0.032 - 0.017 * Math.pow(t, 0.88)) * ev.headSize;
            return [Math.cos(ang) * width * (Math.sin(ang) < 0 ? 0.86 : 1.0), Math.sin(ang) * height - 0.009 * Math.pow(t, 1.3), t * len];
          },
          (t, u, out) => {
            const dorsal = 0.5 + 0.5 * Math.sin(u * Math.PI * 2);
            return out
              .copy(skinCol)
              .lerp(bellyCol, (1 - dorsal) * 0.55 * Math.sin(t * Math.PI))
              .lerp(darkCol, Math.max(0, (t - 0.84) / 0.16) * 0.92);
          },
        ),
      );
      const snout = new THREE.Mesh(snoutGeo, coatMat);
      snout.name = 'species_muzzle_canine';
      snout.position.copy(snoutOrigin).add(new THREE.Vector3(0, 0.006, -0.008));
      headMod.add(snout);

      const noseGeo = trackGeo(new THREE.SphereGeometry(0.011 * ev.headSize, 14, 12));
      const nose = new THREE.Mesh(noseGeo, trackMat(new THREE.MeshStandardMaterial({ color: '#1b181d', roughness: 0.22 })));
      nose.scale.set(1.15, 0.78, 0.72);
      nose.position.copy(snoutOrigin).add(new THREE.Vector3(0, 0.003, 0.062 * ev.headSize));
      headMod.add(nose);
    } else if (headMorph === 'muzzle-feline') {
      buildCanineOrFelineEars(0.072, 0.027, 0.42, 0.84);
      const snoutGeo = trackGeo(
        buildLoft(
          14,
          18,
          (t, u) => {
            const ang = u * Math.PI * 2;
            const len = 0.044 * ev.headSize;
            const pad = 1 + 0.12 * Math.sin(t * Math.PI) * Math.abs(Math.cos(ang));
            return [Math.cos(ang) * (0.04 - 0.022 * t) * pad * ev.headSize, Math.sin(ang) * (0.028 - 0.013 * t) * ev.headSize - 0.004 * t, t * len];
          },
          (t, u, out) => {
            const ventral = Math.max(0, -Math.sin(u * Math.PI * 2));
            return out
              .copy(skinCol)
              .lerp(bellyCol, ventral * 0.45)
              .lerp(pinkInnerCol, Math.max(0, (t - 0.86) / 0.14) * 0.82);
          },
        ),
      );
      const snout = new THREE.Mesh(snoutGeo, coatMat);
      snout.name = 'species_muzzle_feline';
      snout.position.copy(snoutOrigin).add(new THREE.Vector3(0, 0.005, -0.004));
      headMod.add(snout);
    } else if (headMorph === 'muzzle-equine') {
      buildCanineOrFelineEars(0.098, 0.022, 0.18, 0.78);
      const snoutGeo = trackGeo(
        buildLoft(
          18,
          20,
          (t, u) => {
            const ang = u * Math.PI * 2;
            const nostrilFlare = t > 0.72 && t < 0.94 ? 0.0045 * Math.sin(((t - 0.72) / 0.22) * Math.PI) : 0;
            const width = (0.042 - 0.016 * Math.pow(t, 0.9) + nostrilFlare) * ev.headSize;
            const height = (0.036 - 0.011 * Math.pow(t, 0.85)) * ev.headSize;
            return [Math.cos(ang) * width, Math.sin(ang) * height - 0.016 * Math.pow(t, 1.25), t * 0.098 * ev.headSize];
          },
          (t, _u, out) => out.copy(skinCol).lerp(darkCol, Math.max(0, (t - 0.68) / 0.32) * 0.62),
        ),
      );
      const snout = new THREE.Mesh(snoutGeo, coatMat);
      snout.name = 'species_muzzle_equine';
      snout.position.copy(snoutOrigin).add(new THREE.Vector3(0, 0.008, -0.01));
      headMod.add(snout);
    } else if (headMorph === 'snout-draconic' || headMorph === 'snout-reptilian') {
      if (headMorph === 'snout-draconic') {
        for (const side of [-1, 1]) {
          const hornGeo = trackGeo(
            buildLoft(
              14,
              12,
              (t, u) => {
                const ang = u * Math.PI * 2;
                const r = (0.014 * (1 - 0.82 * t) + 0.0012 * Math.sin(t * 28)) * ev.headSize;
                return [
                  side * 0.028 * Math.pow(t, 1.1) + Math.cos(ang) * r,
                  (0.048 * Math.sin(t * 1.35) + 0.012 * t * t) * ev.headSize + Math.sin(ang) * r,
                  -t * 0.115 * ev.headSize,
                ];
              },
              (t, _u, out) => out.copy(hornCol).lerp(darkCol, t * 0.55),
            ),
          );
          const horn = new THREE.Mesh(hornGeo, coatMat);
          horn.name = `species_draconic_horn_${side < 0 ? 'R' : 'L'}`;
          horn.position.set(side * 0.044, eyeMid.y + 0.068, eyeMid.z - 0.036);
          headMod.add(horn);
        }
      }
      // Cheek frills / crests for lizardfolk & dragonkin
      for (const side of [-1, 1]) {
        const frillGeo = trackGeo(
          buildLoft(
            8,
            8,
            (t, u) => {
              const ang = u * Math.PI * 2;
              const r = 0.014 * Math.sin(Math.min(1, t * 1.5) * Math.PI * 0.7);
              return [side * t * 0.026 + Math.cos(ang) * r * 0.4, (u - 0.5) * 0.036 * (1 - 0.4 * t), -t * 0.048];
            },
            (t, _u, out) => out.copy(skinCol).lerp(hornCol, t * 0.65),
          ),
        );
        const frill = new THREE.Mesh(frillGeo, coatMat);
        frill.name = `species_reptilian_frill_${side < 0 ? 'R' : 'L'}`;
        frill.position.set(side * 0.068, eyeMid.y - 0.01, eyeMid.z - 0.042);
        headMod.add(frill);
      }
      const snoutGeo = trackGeo(
        buildLoft(
          16,
          16,
          (t, u) => {
            const ang = u * Math.PI * 2;
            const len = (headMorph === 'snout-draconic' ? 0.074 : 0.056) * ev.headSize;
            const ridge = Math.max(0, Math.sin(ang)) > 0.78 ? 1.12 : 1.0;
            return [
              Math.cos(ang) * (0.042 - 0.024 * Math.pow(t, 0.85)) * ev.headSize,
              Math.sin(ang) * (0.03 - 0.015 * Math.pow(t, 0.9)) * ridge * ev.headSize - 0.006 * t,
              t * len,
            ];
          },
          (t, u, out) => {
            const ventral = Math.max(0, -Math.sin(u * Math.PI * 2));
            return out
              .copy(skinCol)
              .lerp(bellyCol, ventral * 0.65)
              .lerp(hornCol, Math.max(0, t - 0.82) * 2.2);
          },
        ),
      );
      const snout = new THREE.Mesh(snoutGeo, coatMat);
      snout.name = `species_muzzle_${headMorph}`;
      snout.position.copy(snoutOrigin).add(new THREE.Vector3(0, 0.006, -0.008));
      headMod.add(snout);
    } else if (headMorph === 'beak-avian') {
      const beakGeo = trackGeo(
        buildLoft(
          14,
          14,
          (t, u) => {
            const ang = u * Math.PI * 2;
            const len = 0.056 * ev.headSize;
            const w = 0.024 * Math.pow(1 - t, 0.72) * ev.headSize;
            const h = 0.022 * Math.pow(1 - t, 0.68) * ev.headSize;
            const hook = -0.016 * Math.pow(t, 2.2) * ev.headSize;
            return [Math.cos(ang) * w, Math.sin(ang) * h + hook, t * len];
          },
          (t, _u, out) => out.copy(new THREE.Color('#c88d36')).lerp(darkCol, Math.pow(t, 2.0) * 0.72),
        ),
      );
      const beak = new THREE.Mesh(beakGeo, coatMat);
      beak.name = 'species_beak_avian';
      beak.position.copy(snoutOrigin).add(new THREE.Vector3(0, 0.005, -0.004));
      headMod.add(beak);
      // Feathered ear-plume crests for Harpy / Avian
      for (const side of [-1, 1]) {
        const crestGeo = trackGeo(
          buildLoft(
            10,
            10,
            (t, u) => {
              const ang = u * Math.PI * 2;
              const r = 0.016 * (1 - 0.55 * t);
              return [side * t * 0.024 + Math.cos(ang) * r * 0.35, t * 0.052 + Math.sin(ang) * r, -t * 0.068];
            },
            (t, _u, out) => out.copy(hairCol).lerp(bellyCol, t * 0.35),
          ),
        );
        const crest = new THREE.Mesh(crestGeo, coatMat);
        crest.name = `species_avian_crest_${side < 0 ? 'R' : 'L'}`;
        crest.position.set(side * 0.068, eyeMid.y + 0.018, eyeMid.z - 0.052);
        crest.rotation.set(-0.42, side * 0.36, side * -0.45);
        headMod.add(crest);
      }
    } else if (headMorph === 'insectoid-mandible') {
      for (const side of [-1, 1]) {
        const mandGeo = trackGeo(
          buildLoft(
            10,
            10,
            (t, u) => {
              const ang = u * Math.PI * 2;
              const r = 0.008 * (1 - 0.75 * t);
              const curveX = -side * 0.012 * Math.sin(t * Math.PI * 0.85);
              return [curveX + Math.cos(ang) * r, -t * 0.018 + Math.sin(ang) * r * 0.65, t * 0.038];
            },
            (t, _u, out) => out.copy(hornCol).lerp(darkCol, t * 0.6),
          ),
        );
        const mand = new THREE.Mesh(mandGeo, coatMat);
        mand.name = `species_insectoid_mandible_${side < 0 ? 'R' : 'L'}`;
        mand.position.set(side * 0.024, snoutOrigin.y - 0.012, snoutOrigin.z + 0.008);
        headMod.add(mand);

        const antGeo = trackGeo(
          buildLoft(
            10,
            8,
            (t, u) => {
              const ang = u * Math.PI * 2;
              const r = 0.0035 * (1 - 0.65 * t);
              return [side * t * 0.036 + Math.cos(ang) * r, t * 0.075 + Math.sin(ang) * r, t * 0.045 - t * t * 0.02];
            },
            (t, _u, out) => out.copy(darkCol).lerp(hairCol, t * 0.5),
          ),
        );
        const ant = new THREE.Mesh(antGeo, coatMat);
        ant.name = `species_insectoid_antenna_${side < 0 ? 'R' : 'L'}`;
        ant.position.set(side * 0.032, eyeMid.y + 0.078, eyeMid.z - 0.022);
        headMod.add(ant);
      }
    } else if (headMorph === 'slime-smooth') {
      for (const side of [-1, 1]) {
        const dropGeo = trackGeo(new THREE.SphereGeometry(0.014, 12, 10));
        setUniformGeoColor(dropGeo, skinCol);
        const drop = new THREE.Mesh(dropGeo, coatMat);
        drop.name = `species_slime_ear_drop_${side < 0 ? 'R' : 'L'}`;
        drop.scale.set(0.65, 1.45, 0.85);
        drop.position.set(side * 0.074, eyeMid.y + 0.024, eyeMid.z - 0.034);
        headMod.add(drop);
      }
    }
  }

  if (headBone && isMech) {
    for (const side of [-1, 1]) {
      const pod = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.016, 0.012, 0.036, 14)),
        trackMat(new THREE.MeshStandardMaterial({ color: '#8d9bb0', metalness: 0.88, roughness: 0.18 })),
      );
      pod.name = `species_mech_pod_${side < 0 ? 'R' : 'L'}`;
      pod.rotation.z = side * 0.25;
      pod.position.set(side * 0.078, eyeMid.y + 0.008, eyeMid.z - 0.038);
      headBone.add(pod);
      mountedGroups.push(pod);
    }
  }

  // ── 2. Articulated Tail (bound to adaptive `tail0..tailN` bones when present) ──
  const tailSegments: THREE.Object3D[] = [];
  if (hipsBone && activeTail !== 'none' && bodyPlan.lowerBody !== 'serpentine') {
    const hasTailBones = !!bonesByName.tail0;
    if (activeTail === 'lagomorph-fluffy') {
      const pomParent = bonesByName.tail0 ?? hipsBone;
      const pom = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.044, 16, 14)), coatMat);
      setUniformGeoColor(pom.geometry, bellyCol);
      pom.name = 'species_tail_lagomorph';
      if (!hasTailBones) pom.position.copy(pelvisPosteriorLocal).add(new THREE.Vector3(0, 0.084, -0.044));
      else pom.position.set(0, 0, -0.02);
      pomParent.add(pom);
      mountedGroups.push(pom);
      tailSegments.push(pomParent);
    } else {
      const spec =
        activeTail === 'canine-bushy'
          ? { segs: 4, len: 0.11, rBase: 0.022, rMid: 0.048, rTip: 0.012 }
          : activeTail === 'equine-flowing'
            ? { segs: 4, len: 0.14, rBase: 0.018, rMid: 0.036, rTip: 0.02 }
            : activeTail === 'draconic-ridged' || activeTail === 'reptilian-thick'
              ? { segs: 5, len: 0.135, rBase: 0.044, rMid: 0.026, rTip: 0.006 }
              : activeTail === 'avian-fan'
                ? { segs: 2, len: 0.11, rBase: 0.024, rMid: 0.058, rTip: 0.046 }
                : { segs: 4, len: 0.115, rBase: 0.014, rMid: 0.012, rTip: 0.007 };

      let fallbackParent: THREE.Object3D = hipsBone;
      for (let s = 0; s < spec.segs; s++) {
        const boneNode = bonesByName[`tail${s}`];
        let segPivot: THREE.Object3D;
        if (boneNode) {
          segPivot = boneNode;
        } else {
          const g = new THREE.Group();
          g.name = `species_tail_seg_${s}`;
          if (s === 0) g.position.copy(pelvisPosteriorLocal).add(new THREE.Vector3(0, 0.072, -0.012));
          else g.position.set(0, 0, -spec.len * 0.92);
          fallbackParent.add(g);
          mountedGroups.push(g);
          segPivot = g;
        }
        tailSegments.push(segPivot);

        const segGeo = trackGeo(
          buildLoft(
            10,
            14,
            (t, u) => {
              const gT = (s + t) / spec.segs;
              const ang = u * Math.PI * 2;
              const baseR =
                gT < 0.45 ? THREE.MathUtils.lerp(spec.rBase, spec.rMid, gT / 0.45) : THREE.MathUtils.lerp(spec.rMid, spec.rTip, (gT - 0.45) / 0.55);
              const flatX = activeTail === 'avian-fan' ? 1.85 : 1.0;
              const flatY = activeTail === 'avian-fan' ? 0.3 : 1.0;
              const ridge = (activeTail === 'draconic-ridged' || activeTail === 'reptilian-thick') && Math.sin(ang) > 0.72 ? 1.28 : 1.0;
              return [Math.cos(ang) * baseR * flatX, Math.sin(ang) * baseR * flatY * ridge, -t * spec.len];
            },
            (t, u, out) => {
              const gT = (s + t) / spec.segs;
              if (activeTail === 'equine-flowing') return out.copy(hairCol).lerp(darkCol, gT * 0.25);
              if (activeTail === 'canine-bushy' && gT > 0.72) return out.copy(skinCol).lerp(bellyCol, (gT - 0.72) / 0.28);
              const dorsal = 0.5 + 0.5 * Math.sin(u * Math.PI * 2);
              return out.copy(skinCol).lerp(bellyCol, (1 - dorsal) * 0.45);
            },
          ),
        );
        const segMesh = new THREE.Mesh(segGeo, coatMat);
        segMesh.name = `species_tail_mesh_${s}`;
        segPivot.add(segMesh);
        mountedGroups.push(segMesh);
        fallbackParent = segPivot;
      }
    }
  }

  // One skin per chain. Adjacent rings share vertices even at full flexion.
  // Centers and weights use the same bone parameter, independent of segment length.
  function mountChain(
    name: string,
    chain: THREE.Bone[],
    tip: THREE.Vector3 | null,
    section: (t: number, angle: number, tangent: THREE.Vector3) => THREE.Vector3,
    tint: (t: number, u: number, out: THREE.Color) => THREE.Color,
  ) {
    const first = chain[0]!;
    const points = [new THREE.Vector3()];
    for (const bone of chain.slice(1)) points.push(points.at(-1)!.clone().add(bone.position));
    if (tip) points.push(points.at(-1)!.clone().add(tip));
    const curve = new THREE.CatmullRomCurve3(points);
    const segments = points.length - 1;
    const geometry = trackGeo(
      buildLoft(
        segments * 12,
        16,
        (t, u) => {
          const center = curve.getPoint(t);
          center.add(section(t, u * Math.PI * 2, curve.getTangent(t)));
          return [center.x, center.y, center.z];
        },
        tint,
      ),
    );
    const ids = chain.map((bone) => opts.skeleton.bones.indexOf(bone));
    const uv = geometry.getAttribute('uv');
    const indices = new THREE.Uint16BufferAttribute(new Uint16Array(uv.count * 4), 4);
    const weights = new THREE.Float32BufferAttribute(new Float32Array(uv.count * 4), 4);
    for (let i = 0; i < uv.count; i++) {
      const pos = THREE.MathUtils.clamp(uv.getY(i) * segments - 0.5, 0, chain.length - 1);
      const lo = Math.floor(pos);
      const f = THREE.MathUtils.smoothstep(pos - lo, 0, 1);
      indices.setXY(i, ids[lo]!, ids[Math.ceil(pos)]!);
      weights.setXY(i, 1 - f, f);
    }
    geometry.setAttribute('skinIndex', indices);
    geometry.setAttribute('skinWeight', weights);
    const mesh = new THREE.SkinnedMesh(geometry, coatMat);
    mesh.name = name;
    first.add(mesh);
    mesh.bind(opts.skeleton, first.matrixWorld);
    mesh.frustumCulled = false;
    mountedGroups.push(mesh);
  }

  // ── 3. Articulated Wings (Harpy wing-arms OR Dragonkin/Avian dorsal wings) ──
  const wingBonesL: THREE.Bone[] = [];
  const wingBonesR: THREE.Bone[] = [];
  if (bodyPlan.wingPairs > 0) {
    const isFeatherWing = bodyPlan.surfaceMedium === 'feathers' || activeSpecies === 'harpy-avian' || activeSpecies === 'anthro-avian';
    for (let p = 0; p < bodyPlan.wingPairs; p++) {
      const suffix = p === 0 ? '' : `${p + 1}`;
      for (const side of ['L', 'R'] as const) {
        const chain = [0, 1, 2, 3].map((i) => bonesByName[`wing${side}${suffix}_${i}`]!);
        (side === 'L' ? wingBonesL : wingBonesR).push(...chain.slice(0, 3));
        mountChain(
          `species_wing_${side}${suffix}_0`,
          chain,
          null,
          (t, ang) => {
            const thickness = 0.022 * (1 - 0.94 * t);
            const trail = Math.max(0, -Math.sin(ang));
            const scallop = isFeatherWing ? 0.93 + 0.07 * Math.sin(t * Math.PI * 24) : 1 - 0.24 * Math.abs(Math.sin(t * Math.PI * 4));
            const chord = (0.17 + 0.16 * Math.sin(t * Math.PI)) * Math.sqrt(1 - t);
            return new THREE.Vector3(0, Math.sin(ang) * thickness - trail * chord * scallop, Math.cos(ang) * thickness - trail * 0.035 * (1 - t));
          },
          (t, u, out) => {
            const edge = Math.max(0, -Math.sin(u * Math.PI * 2));
            if (isFeatherWing) return out.copy(hairCol).lerp(bellyCol, edge * 0.58 + t * 0.16);
            return out.copy(darkCol).lerp(shadeCol, edge * 0.55 + 0.16 * Math.abs(Math.sin(t * Math.PI * 4)));
          },
        );
      }
    }
    if (isFeatherWing && chestBone) {
      const ruffGeo = trackGeo(
        buildLoft(
          8,
          16,
          (t, u) => {
            // Dorsal feathered mantle crescent tucked cleanly behind shoulders (never protrudes into front sternum)
            const arcAng = (u - 0.5) * Math.PI * 1.35 + Math.PI;
            const r = 0.095 + 0.045 * Math.sin(t * Math.PI);
            return [Math.sin(arcAng) * r * 1.25, 0.095 - t * 0.11, -0.035 + Math.cos(arcAng) * r * 0.72];
          },
          (_t, u, out) => out.copy(hairCol).lerp(bellyCol, 0.35 * (0.5 + 0.5 * Math.sin(u * Math.PI * 4))),
        ),
      );
      const ruff = new THREE.Mesh(ruffGeo, coatMat);
      ruff.name = 'species_harpy_plumage_ruff';
      chestBone.add(ruff);
      mountedGroups.push(ruff);
    }
  }

  // ── 4. Extra Arms (`armPairs >= 2` -> Arachne / Multi-limb) ──
  const animatedLimbBones: { bone: THREE.Bone; role: string; index: number; side?: number }[] = [];
  if (bodyPlan.armPairs >= 2) {
    for (let p = 1; p < bodyPlan.armPairs; p++) {
      const idx = p + 1;
      for (const side of ['L', 'R'] as const) {
        const sgn = side === 'L' ? 1 : -1;
        for (const [seg, len, rTop, rBot] of [
          ['upper', 0.22, 0.036, 0.028],
          ['fore', 0.2, 0.027, 0.02],
          ['hand', 0.09, 0.022, 0.01],
        ] as const) {
          const b = bonesByName[`extraArm${side}${idx}_${seg}`];
          if (!b) continue;
          if (seg === 'upper') animatedLimbBones.push({ bone: b, role: 'extraArmUpper', index: idx, side: sgn });
          if (seg === 'fore') animatedLimbBones.push({ bone: b, role: 'extraArmFore', index: idx, side: sgn });
          const armGeo = trackGeo(
            buildLoft(
              8,
              12,
              (t, u) => {
                const ang = u * Math.PI * 2;
                const r = THREE.MathUtils.lerp(rTop, rBot, t);
                return [Math.cos(ang) * r, -t * len, Math.sin(ang) * r];
              },
              (_t, _u, out) => out.copy(skinCol),
            ),
          );
          const mesh = new THREE.Mesh(armGeo, coatMat);
          mesh.name = `species_extra_arm_${side}${idx}_${seg}`;
          b.add(mesh);
          mountedGroups.push(mesh);
        }
      }
    }
  }

  // ── 5. Lower-Body Monster Topologies ──
  if (bodyPlan.lowerBody === 'quadruped' && hipsBone) {
    // Centaur equine barrel + croup + 4 articulated legs
    const barrelGeo = trackGeo(
      buildLoft(
        20,
        22,
        (t, u) => {
          const ang = u * Math.PI * 2;
          const swell = Math.pow(Math.max(0, Math.sin(t * Math.PI)), 0.36) * (1.18 - 0.15 * Math.cos(t * Math.PI * 4));
          const rx = 0.16 * swell;
          const ry = 0.185 * swell;
          const yOff = -0.105 + 0.055 * Math.sin(t * Math.PI) - 0.025 * Math.pow(t, 2);
          return [Math.cos(ang) * rx, yOff + Math.sin(ang) * ry, 0.19 - t * 0.94];
        },
        (t, u, out) => {
          const ventral = Math.max(0, -Math.sin(u * Math.PI * 2));
          return out
            .copy(skinCol)
            .lerp(bellyCol, ventral * 0.38)
            .lerp(shadeCol, t * 0.25);
        },
      ),
    );
    const barrel = new THREE.Mesh(barrelGeo, coatMat);
    barrel.name = 'species_centaur_equine_barrel';
    hipsBone.add(barrel);
    mountedGroups.push(barrel);

    // Smooth hip-to-equine junction collar
    const collarGeo = trackGeo(
      buildLoft(
        10,
        20,
        (t, u) => {
          const ang = u * Math.PI * 2;
          const rx = THREE.MathUtils.lerp(0.132, 0.168, t);
          const rz = THREE.MathUtils.lerp(0.105, 0.15, t);
          return [Math.cos(ang) * rx, 0.065 - t * 0.14, -0.01 + Math.sin(ang) * rz];
        },
        (t, _u, out) => out.copy(skinCol).lerp(shadeCol, t * 0.18),
      ),
    );
    const collar = new THREE.Mesh(collarGeo, coatMat);
    collar.name = 'species_centaur_waist_collar';
    hipsBone.add(collar);
    mountedGroups.push(collar);

    const hoofMat = trackMat(new THREE.MeshStandardMaterial({ color: '#262226', roughness: 0.28 }));
    for (const [idx, tag] of ['FL', 'FR', 'BL', 'BR'].entries()) {
      for (const [seg, next, rA, rB] of [
        ['upper', 'lower', 0.084, 0.044],
        ['lower', 'fetlock', 0.044, 0.028],
        ['fetlock', 'hoof', 0.028, 0.032],
      ] as const) {
        const b = bonesByName[`taur${tag}_${seg}`];
        if (!b) continue;
        if (seg === 'upper') animatedLimbBones.push({ bone: b, role: 'taurUpper', index: idx });
        const delta = bonesByName[`taur${tag}_${next}`]!.position;
        const legGeo = trackGeo(
          buildLoft(
            12,
            16,
            (t, u) => {
              const ang = u * Math.PI * 2;
              const muscle = seg === 'upper' ? 0.024 * Math.sin(Math.PI * t) : -0.006 * Math.sin(Math.PI * t);
              const r = THREE.MathUtils.lerp(rA, rB, t) + muscle;
              return [delta.x * t + Math.cos(ang) * r, t * delta.y, delta.z * t + Math.sin(ang) * r * 1.13];
            },
            (t, _u, out) => out.copy(skinCol).lerp(darkCol, seg === 'upper' ? 0 : seg === 'lower' ? t * 0.5 : 0.5),
          ),
        );
        const legMesh = new THREE.Mesh(legGeo, coatMat);
        legMesh.name = `species_centaur_leg_${tag}_${seg}`;
        b.add(legMesh);
        mountedGroups.push(legMesh);
      }
      const hoofBone = bonesByName[`taur${tag}_hoof`];
      if (hoofBone) {
        const hoofMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.034, 0.044, 0.064, 14)), hoofMat);
        hoofMesh.name = `species_centaur_hoof_${tag}`;
        hoofMesh.position.set(0, -0.025, 0.01);
        hoofBone.add(hoofMesh);
        mountedGroups.push(hoofMesh);
      }
    }
  } else if (bodyPlan.lowerBody === 'serpentine' && hipsBone) {
    const chain = Array.from({ length: 8 }, (_, i) => bonesByName[`coil${i}`]!);
    chain.forEach((bone, index) => animatedLimbBones.push({ bone, role: 'serpentineCoil', index }));
    mountChain(
      'species_lamia_coil_0',
      chain,
      new THREE.Vector3(0, -0.01, -0.26),
      (t, ang, tangent) => {
        const r = 0.17 * (1 - 0.98 * Math.pow(t, 1.45));
        return new THREE.Vector3(Math.cos(ang) * r, -tangent.z * Math.sin(ang) * r, tangent.y * Math.sin(ang) * r);
      },
      (t, u, out) => {
        const ventral = Math.max(0, -Math.sin(u * Math.PI * 2));
        return out
          .copy(shadeCol)
          .lerp(darkCol, 0.35 + 0.15 * Math.cos(t * Math.PI * 36))
          .lerp(bellyCol, ventral ** 3);
      },
    );
  } else if (bodyPlan.lowerBody === 'arachnid' && hipsBone) {
    // Arachne glossy chitinous abdomen + waist carapace bridge + 8 3-segment spider legs
    const ab0 = bonesByName.abdomen0 ?? hipsBone;
    const bridgeGeo = trackGeo(
      buildLoft(
        8,
        16,
        (t, u) => {
          const ang = u * Math.PI * 2;
          const r = THREE.MathUtils.lerp(0.205, 0.16, t);
          return [Math.cos(ang) * r, -0.065 + Math.sin(ang) * r * 0.73, 0.105 - t * 0.3];
        },
        (t, _u, out) => out.copy(skinCol).lerp(darkCol, t * 0.65),
      ),
    );
    const bridgeMesh = new THREE.Mesh(bridgeGeo, coatMat);
    bridgeMesh.name = 'species_arachne_waist_bridge';
    hipsBone.add(bridgeMesh);
    mountedGroups.push(bridgeMesh);

    const abGeo = trackGeo(
      buildLoft(
        18,
        20,
        (t, u) => {
          const ang = u * Math.PI * 2;
          const profile = Math.sin(t * Math.PI);
          const rx = 0.21 * Math.pow(profile, 0.72);
          const ry = 0.19 * Math.pow(profile, 0.72);
          return [Math.cos(ang) * rx, 0.04 + Math.sin(ang) * ry, 0.08 - t * 0.56];
        },
        (t, u, out) => {
          const band = 0.5 + 0.5 * Math.sin(t * Math.PI * 8);
          const dorsal = Math.max(0, Math.sin(u * Math.PI * 2));
          return out.copy(darkCol).lerp(skinCol, dorsal * 0.42 + band * 0.18);
        },
      ),
    );
    const abMesh = new THREE.Mesh(abGeo, coatMat);
    abMesh.name = 'species_arachne_abdomen';
    ab0.add(abMesh);
    mountedGroups.push(abMesh);

    for (let leg = 0; leg < 8; leg++) {
      const side = leg % 2 === 0 ? 1 : -1;
      const pair = Math.floor(leg / 2);
      const fanYaw = (1.5 - pair) * 0.63;
      for (const [seg, dx, dy, dz, rA, rB] of [
        ['coxa', side * 0.28 * Math.cos(fanYaw), 0.22, 0.24 * Math.sin(fanYaw), 0.028, 0.022],
        ['femur', side * 0.22 * Math.cos(fanYaw), -0.68, 0.16 * Math.sin(fanYaw), 0.022, 0.014],
        ['tibia', side * 0.06 * Math.cos(fanYaw), -0.34, 0.05 * Math.sin(fanYaw), 0.013, 0.004],
      ] as const) {
        const b = bonesByName[`spiderLeg${leg}_${seg}`];
        if (!b) continue;
        if (seg === 'coxa') animatedLimbBones.push({ bone: b, role: 'spiderCoxa', index: leg });
        const axis = new THREE.Vector3(dx, dy, dz).normalize();
        const xAxis = new THREE.Vector3().crossVectors(axis, new THREE.Vector3(0, 0, 1)).normalize();
        const yAxis = new THREE.Vector3().crossVectors(xAxis, axis);
        const segGeo = trackGeo(
          buildLoft(
            6,
            10,
            (t, u) => {
              const ang = u * Math.PI * 2;
              const r = THREE.MathUtils.lerp(rA, rB, t);
              const v = new THREE.Vector3(dx, dy, dz)
                .multiplyScalar(t * 1.04 - 0.02)
                .addScaledVector(xAxis, Math.cos(ang) * r)
                .addScaledVector(yAxis, Math.sin(ang) * r);
              return [v.x, v.y, v.z];
            },
            (t, _u, out) => out.copy(darkCol).lerp(skinCol, (1 - t) * 0.35),
          ),
        );
        const lMesh = new THREE.Mesh(segGeo, coatMat);
        lMesh.name = `species_arachne_leg_${leg}_${seg}`;
        b.add(lMesh);
        mountedGroups.push(lMesh);
      }
    }
  } else if (bodyPlan.lowerBody === 'aquatic-fin' && hipsBone) {
    const chain = Array.from({ length: 5 }, (_, i) => bonesByName[`fin${i}`]!);
    chain.forEach((bone, index) => animatedLimbBones.push({ bone, role: 'aquaticFin', index }));
    mountChain(
      'species_merfolk_fin_0',
      chain,
      new THREE.Vector3(0, -0.13, -0.16),
      (t, ang) => {
        const r = 0.18 * (1 - 0.94 * t);
        const fluke = THREE.MathUtils.smoothstep(t, 0.73, 1);
        const lobe = fluke * Math.abs(Math.cos(ang));
        return new THREE.Vector3(Math.cos(ang) * (r + 0.19 * lobe), -0.06 * lobe, Math.sin(ang) * r * 0.84);
      },
      (t, u, out) =>
        out
          .copy(shadeCol)
          .lerp(bellyCol, 0.35 * (1 - Math.sin(u * Math.PI)))
          .lerp(pinkInnerCol, t ** 6),
    );
  } else if (bodyPlan.lowerBody === 'cecaelia-tentacles' && hipsBone) {
    // Sculpted pelvic mantle collar wrapping hips smoothly into 6 tentacles
    const mantleGeo = trackGeo(
      buildLoft(
        10,
        20,
        (t, u) => {
          const ang = u * Math.PI * 2;
          const flare = 1 + 0.16 * Math.sin(ang * 6) * t;
          const rx = THREE.MathUtils.lerp(0.16, 0.185, t) * flare;
          const rz = THREE.MathUtils.lerp(0.115, 0.156, t) * flare;
          return [Math.cos(ang) * rx, 0.01 - t * 0.19, Math.sin(ang) * rz];
        },
        (t, u, out) => out.copy(skinCol).lerp(bellyCol, t * 0.35 + 0.15 * Math.sin(u * Math.PI * 6)),
      ),
    );
    const mantleMesh = new THREE.Mesh(mantleGeo, coatMat);
    mantleMesh.name = 'species_cecaelia_pelvic_mantle';
    hipsBone.add(mantleMesh);
    mountedGroups.push(mantleMesh);

    // Cecaelia 6 procedural multi-tentacle lower body
    for (let tc = 0; tc < 6; tc++) {
      const angT = (tc / 6) * Math.PI * 2;
      const chain = [0, 1, 2].map((i) => bonesByName[`tentacle${tc}_${i}`]!);
      chain.forEach((bone, i) => animatedLimbBones.push({ bone, role: 'tentacle', index: tc * 3 + i }));
      const tip = new THREE.Vector3(Math.cos(angT + 0.8) * 0.22, -0.2, Math.sin(angT + 0.8) * 0.22);
      mountChain(
        `species_cecaelia_tentacle_${tc}_0`,
        chain,
        tip,
        (t, ang) => {
          const r = 0.079 * (1 - 0.96 * Math.pow(t, 1.1));
          return new THREE.Vector3(Math.cos(ang) * r, 0, Math.sin(ang) * r);
        },
        (t, u, out) =>
          out
            .copy(shadeCol)
            .lerp(darkCol, t * 0.65)
            .lerp(bellyCol, Math.max(0, -Math.sin(u * Math.PI * 2)) * 0.65),
      );
    }
  }

  // ── 6. Digitigrade / Hooved / Taloned Lower-Leg Silhouette ──
  if (
    legStance === 'digitigrade' &&
    !shoesOn &&
    !['quadruped', 'serpentine', 'arachnid', 'aquatic-fin', 'cecaelia-tentacles'].includes(bodyPlan.lowerBody)
  ) {
    const lFoot = bonesByName.lFoot;
    const rFoot = bonesByName.rFoot;
    const lShin = bonesByName.lShin;
    const rShin = bonesByName.rShin;
    const isHooved = activeSpecies === 'anthro-equine';
    const isTaloned =
      activeSpecies === 'harpy-avian' ||
      activeSpecies === 'anthro-avian' ||
      activeSpecies === 'dragonkin' ||
      activeSpecies === 'lizardfolk-reptilian';
    const footMat = isHooved || isTaloned ? trackMat(new THREE.MeshStandardMaterial({ color: '#262226', roughness: 0.28 })) : coatMat;

    for (const shin of [lShin, rShin]) {
      if (!shin) continue;
      const hockGeo = trackGeo(
        buildLoft(
          8,
          12,
          (t, u) => {
            const ang = u * Math.PI * 2;
            const r = 0.022 * Math.sin(t * Math.PI);
            return [Math.cos(ang) * r * 0.75, -0.34 + t * 0.09, -0.022 - t * 0.018 + Math.sin(ang) * r];
          },
          (_t, _u, out) => out.copy(skinCol),
        ),
      );
      const hockMesh = new THREE.Mesh(hockGeo, coatMat);
      hockMesh.name = 'species_digitigrade_hock';
      shin.add(hockMesh);
      mountedGroups.push(hockMesh);
    }
    for (const foot of [lFoot, rFoot]) {
      if (!foot) continue;
      const pawGeo = trackGeo(isHooved ? new THREE.CylinderGeometry(0.036, 0.044, 0.068, 16) : new THREE.SphereGeometry(0.044, 14, 12));
      if (!isHooved) setUniformGeoColor(pawGeo, isTaloned ? hornCol : skinCol);
      const footMesh = new THREE.Mesh(pawGeo, footMat);
      footMesh.name = isHooved ? 'species_hoof_accent' : isTaloned ? 'species_talon_foot' : 'species_paw_accent';
      footMesh.position.set(0, -0.018, isHooved ? 0.012 : 0.034);
      if (!isHooved) footMesh.scale.set(0.95, 0.62, 1.38);
      foot.add(footMesh);
      mountedGroups.push(footMesh);
      if (isTaloned) {
        for (const toeX of [-0.02, 0, 0.02]) {
          const clawGeo = trackGeo(new THREE.ConeGeometry(0.007, 0.032, 8));
          clawGeo.rotateX(Math.PI * 0.48);
          const claw = new THREE.Mesh(clawGeo, footMat);
          claw.position.set(toeX, -0.02, 0.075);
          foot.add(claw);
          mountedGroups.push(claw);
        }
      }
    }
  }

  let disposed = false;
  return {
    group,
    activeSpecies,
    activeTail,
    bodyPlan,
    update(_dt, elapsed, hipsVelocity, loopId) {
      if (disposed) return;
      const speed = hipsVelocity ? Math.hypot(hipsVelocity.x, hipsVelocity.z) : 0;
      const wagSpeed = 1.8 + Math.min(3.5, speed * 1.4);
      for (let i = 0; i < tailSegments.length; i++) {
        const seg = tailSegments[i]!;
        const phase = elapsed * wagSpeed - i * 0.65;
        seg.rotation.y = Math.sin(phase) * (0.14 + 0.05 * i);
        if (tailSegments.length > 1) {
          seg.rotation.x = THREE.MathUtils.clamp(
            (i === 0 ? (bodyPlan.lowerBody === 'quadruped' ? -1.05 : -0.25) : 0.08) + Math.cos(phase * 0.5) * 0.06,
            -1.2,
            0.65,
          );
        }
      }
      if (hasEars) {
        const twitch = Math.pow(Math.max(0, Math.sin(elapsed * 2.7)), 14) * 0.09;
        earGroupL.rotation.z = baseEarTiltL - twitch;
      }
      // Subtle topology secondary motion for wings, serpentine coils, spider legs, fins & tentacles
      const wingFlap = loopId === 'avian-wing-flap' ? 0.48 * Math.sin(elapsed * 5.2) : 0.08 * Math.sin(elapsed * 1.6);
      for (let i = 0; i < wingBonesL.length; i++) {
        wingBonesL[i]!.rotation.z = 0.14 + wingFlap * (1 + i * 0.25);
        wingBonesL[i]!.rotation.y = -0.24 - wingFlap * 0.18;
      }
      for (let i = 0; i < wingBonesR.length; i++) {
        wingBonesR[i]!.rotation.z = -0.14 - wingFlap * (1 + i * 0.25);
        wingBonesR[i]!.rotation.y = 0.24 + wingFlap * 0.18;
      }
      for (const entry of animatedLimbBones) {
        if (entry.role === 'serpentineCoil') {
          const coilAmp = loopId === 'serpentine-slither' ? 0.28 : 0.12;
          const curl = entry.index < 3 ? 0 : loopId === 'serpentine-coil' ? 0.96 : 0.68;
          entry.bone.rotation.y = curl + Math.sin(elapsed * 2.4 - entry.index * 0.8) * coilAmp;
        } else if (entry.role === 'aquaticFin') {
          entry.bone.rotation.x = Math.sin(elapsed * 2.6 - entry.index * 0.7) * 0.16;
        } else if (entry.role === 'tentacle') {
          entry.bone.rotation.x = Math.sin(elapsed * 2.1 + entry.index * 0.9) * 0.18;
          entry.bone.rotation.z = Math.cos(elapsed * 1.7 + entry.index * 1.1) * 0.14;
        } else if (entry.role === 'spiderCoxa') {
          const stride = loopId === 'arachnid-skitter' || speed > 0.1 ? 0.24 : 0.05;
          const phase = elapsed * 5.5 + (entry.index % 2 === 0 ? 0 : Math.PI) + Math.floor(entry.index / 2) * 1.1;
          entry.bone.rotation.y = Math.sin(phase) * stride;
        } else if (entry.role === 'taurUpper') {
          const trot = loopId === 'quadruped-trot' || speed > 0.1 ? 0.28 : 0.03;
          const diag = entry.index === 0 || entry.index === 3 ? 0 : Math.PI;
          entry.bone.rotation.x = Math.sin(elapsed * 4.8 + diag) * trot;
        } else if (entry.role === 'extraArmUpper') {
          const sgn = entry.side ?? 1;
          entry.bone.rotation.z = sgn * (0.48 + 0.04 * Math.sin(elapsed * 1.9 + sgn));
          entry.bone.rotation.x = -0.22;
        } else if (entry.role === 'extraArmFore') {
          entry.bone.rotation.x = -0.58 + 0.06 * Math.sin(elapsed * 2.2);
        }
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const obj of mountedGroups) obj.removeFromParent();
      mountedGroups.length = 0;
      for (const g of geometries) g.dispose();
      geometries.length = 0;
      for (const m of materials) m.dispose();
      materials.length = 0;
    },
  };
}
