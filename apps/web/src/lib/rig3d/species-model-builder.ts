import { buildSpeciesCrests, fringeCovers } from './species-crests-builder';
import { resolveHairSlotIds } from './rig-head-hair';
import { buildSpeciesFeet } from './species-feet-builder';
import { createSpring1D, createSpringChain, SPRING_PRESETS } from './secondary-springs';
import { createExtensionBlend, createFinSupport } from './extension-motion';
import type { LocalCore } from './body-clearance';
import { finishEquineCoat, finishExtension } from './surface-finish';
import { buildLoft } from './loft';
import { clawGeometry, fingerNailFrames, mountClaw } from './hand-claws';
import { animateSecondaryArm, secondaryArmGeometry } from './secondary-arms';
import { fitExtension, registerExtension } from './skin-pick';
import { paintRestSurface } from './skin-ink';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { equineWing, mouthTreatmentOf, muzzleByHead, nasalSurface, nasalTip } from './muzzle-fit';
import { hipRadius, hipRelief } from './hindquarter-profile';
import { hindquarterDriver, sculptCroup, sculptHindThigh } from './centaur-muscles';
import { legDepth, upperLegRadius } from './centaur-contact';
import * as THREE from 'three';
import { createWalkingSupport, type WalkingSupport } from './body-animation';
import { stageSupport } from './stage-shadow';
import { getSpeciesEntry, listSpeciesEntries, SPECIES_PIGMENTS } from '@lifesim/bundled';
import type { ArtStyleRender, CoatColorId, RigPalette, SpeciesModelId, TailStyleId } from '@lifesim/bundled';
import type { EvaluatedUniversalHuman } from './universal-human-data';
import { resolveBodyPlanDescriptor, type BodyPlanDescriptor } from './body-plan';
import { resolveSpeciesCapabilities } from './species-registry';

// Stable save IDs. Keep existing entries in order when new tails arrive.
const tailHosts = [
  'canine-bushy',
  'feline-slender',
  'equine-flowing',
  'draconic-ridged',
  'lagomorph-fluffy',
  'avian-fan',
  'reptilian-thick',
  'serpentine-trunk',
  'barbed',
  'deer-flag',
  'fox-brush',
  'wolf-plume',
  'cat-tabby',
  'dog-feather',
  'bovine-tuft',
  'mouse-thin',
  'raccoon-ringed',
  'rat-taper',
  'shark-fin',
  'spade',
];

export interface SpeciesModelController {
  readonly group: THREE.Group;
  readonly contactCores?: readonly LocalCore[];
  readonly activeSpecies: SpeciesModelId;
  readonly activeTail: TailStyleId;
  readonly bodyPlan: BodyPlanDescriptor;
  stageContacts?: () => readonly THREE.Vector3[];
  mantleHeight?: (toFloor: THREE.Matrix4) => number;
  soleHeight?: (toFloor: THREE.Matrix4) => number;
  externalJaw?: THREE.Group;
  poseLower?: (loop: string, t: number, intensity: number, dt: number, floor?: THREE.Matrix4, finStep?: number) => boolean;
  plantExtensions?: ReturnType<typeof createWalkingSupport>;
  tentacleRadius?: number;
  greet?: (goal: THREE.Vector3, weight: number) => number;
  update(
    dt: number,
    elapsed: number,
    hipsVelocity?: THREE.Vector3,
    loopId?: string,
    intensity?: number,
    tailEnergy?: number,
    wingEnergy?: number,
  ): void;
  dispose(): void;
}

// Derived dynamically via `getSpeciesEntry(id)?.defaults.tailStyle` so mod-registered species resolve cleanly.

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

// Paint in bind space so that cheek markings and eye masks follow both
// expressions and proportion changes without an extra shell or shader input.
export function applySpeciesMarkings(geometry: THREE.BufferGeometry, ev: EvaluatedUniversalHuman, plan: BodyPlanDescriptor, pal: RigPalette) {
  const head = plan.headMorph;
  if (
    ![
      'zombie',
      'ghoul',
      'muzzle-equine',
      'plantfolk',
      'mushroom',
      'frog',
      'shark',
      'kobold',
      'raccoon',
      'werewolf',
      'bovine',
      'bat',
      'mouse',
      'rat',
      'gnome',
      'giant',
      'goblin',
    ].includes(head)
  )
    return;
  const p = geometry.getAttribute('position');
  const mid = ev.eyeCenterL.clone().lerp(ev.eyeCenterR, 0.5);
  const shade = new THREE.Color(pal.skinShade || '#c99375');
  const fur = new THREE.Color(pal.hair || '#3a2a30');
  const accent = new THREE.Color('#25303d').lerp(fur, 0.1);
  const leaf = new THREE.Color('#669669');
  const blushColor = new THREE.Color('#c46462');
  const pale = new THREE.Color('#fff2cf').lerp(shade, 0.12);
  const tint = new THREE.Float32BufferAttribute(new Float32Array(p.count * 4), 4);
  const c = new THREE.Color();
  const { smoothstep } = THREE.MathUtils;
  const scale = 1000 / ev.headSize;
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(p.getX(i) - mid.x) * scale;
    const y = (p.getY(i) - mid.y) * scale;
    const z = (p.getZ(i) - mid.z) * scale;
    const front = smoothstep(z, -66, -14) * smoothstep(y, -100, -58) * (1 - smoothstep(y, 47, 94));
    const orbit = Math.hypot((x - 34) / 33, (y + 3 - (x - 34) * 0.15) / 20);
    const nose = Math.hypot(x / 36, (y + 40) / 31);
    let coverage = 0;
    if (head === 'muzzle-equine') {
      const level = y / ev.scaleY;
      const pad = Math.hypot(x / 31, (level + 51) / 25);
      const wing = Math.hypot((x - 18) / 13, (level + 49) / 17);
      c.copy(shade).lerp(fur, 0.55);
      coverage = smoothstep(z, 31, 57) * (0.46 * (1 - smoothstep(pad, 0.5, 1.3)) + 0.35 * (1 - smoothstep(wing, 0.5, 1.3)));
    } else if (head === 'zombie' || head === 'ghoul') {
      const hollow = Math.exp(-Math.pow((orbit - 0.7) / 0.54, 2));
      const cheek = Math.exp(-Math.pow((y + 28 - 0.51 * (x - 36)) / 9, 2)) * smoothstep(x, 22, 52);
      c.set(head === 'zombie' ? '#50374a' : '#21192f');
      coverage = Math.min(0.9, hollow * 0.69 + cheek * 0.59);
    } else if (head === 'plantfolk' || head === 'mushroom') {
      const cheek = Math.hypot((x - 50) / 20, (y + 24 - 0.37 * (x - 50)) / 13);
      c.copy(head === 'plantfolk' ? leaf : blushColor).lerp(shade, 0.15);
      coverage = 0.57 * (1 - smoothstep(cheek, 0.28, 1.45));
    } else if (head === 'giant') {
      const ridge = Math.hypot((x - 37) / 34, (y - 28 - 0.14 * (x - 37)) / 9);
      const cheek = Math.hypot((x - 55) / 19, (y + 23 - 0.51 * (x - 55)) / 7);
      c.copy(shade).lerp(accent, 0.41);
      coverage = 0.54 * (1 - smoothstep(Math.min(ridge, cheek), 0.45, 1.22));
    } else if (head === 'gnome' || head === 'goblin') {
      const blush = Math.hypot(x / 19, (y / ev.scaleY + 32) / 14);
      c.copy(shade).lerp(blushColor, 0.42);
      coverage = (head === 'gnome' ? 0.58 : 0.32) * (1 - smoothstep(blush, 0.3, 1.35));
    } else if (head === 'raccoon') {
      const coatBase = pal.speciesPigment?.base ? new THREE.Color(pal.speciesPigment.base) : shade;
      const maskColor = pal.speciesPigment?.accent ? new THREE.Color(pal.speciesPigment.accent) : accent;
      const mask = (1 - smoothstep(0.82 * orbit, 0.72, 1.15)) * smoothstep(x, 4, 16);
      const brow = (1 - smoothstep(Math.abs(y - 22), 3, 18)) * smoothstep(x, 10, 30);
      c.copy(coatBase)
        .lerp(pale, Math.max(brow * 0.65, (1 - smoothstep(nose, 0.5, 1.6)) * 0.55))
        .lerp(maskColor, mask * 0.78);
      coverage = Math.max(0.32, mask * 0.72, brow * 0.48);
    } else if (head === 'frog') {
      const frogBase = pal.speciesPigment?.base ? new THREE.Color(pal.speciesPigment.base) : leaf;
      const frogAccent = pal.speciesPigment?.accent ? new THREE.Color(pal.speciesPigment.accent) : pale;
      const edge = smoothstep(y + 0.22 * x, -62, -16);
      const spot = smoothstep(Math.sin(x * 0.35) + Math.cos(y * 0.41), 1.1, 1.7) * smoothstep(x, 22, 58);
      c.copy(frogAccent)
        .lerp(frogBase, edge)
        .lerp(accent, spot * 0.28);
      coverage = 0.55;
    } else if (head === 'shark' || head === 'kobold') {
      const dorsalCol = new THREE.Color(pal.speciesPigment?.base ?? (head === 'shark' ? '#567b94' : '#ae6151'));
      const ventralCol = new THREE.Color(pal.speciesPigment?.accent ?? '#e8eef2');
      const band = smoothstep(y + x * 0.44, -48, 4);
      c.copy(ventralCol).lerp(dorsalCol, band);
      coverage = 0.52;
    } else if (head === 'bovine') {
      const patch = Math.hypot((x - 45) / 28, (y - 9) / 37) + 0.1 * Math.sin(x / 8 + y / 11);
      c.copy(fur);
      coverage = 0.78 * (1 - smoothstep(patch, 0.85, 1.18));
    } else {
      const muzzle = 1 - smoothstep(Math.hypot(x / 33, (y + 58) / 34), 0.6, 1.25);
      const wolf = head === 'werewolf' || head === 'bat';
      const coatBase = pal.speciesPigment?.base ? new THREE.Color(pal.speciesPigment.base) : wolf ? accent : shade;
      const muzzleTint = pal.speciesPigment?.accent ? new THREE.Color(pal.speciesPigment.accent) : pale;
      // A pale muzzle, whatever the coat, so it stands out from the face.
      c.copy(coatBase).lerp(muzzleTint.lerp(pale, 0.6), muzzle * (wolf ? 0.58 : 0.8));
      coverage = wolf ? 0.48 : THREE.MathUtils.lerp(0.28, 0.85, muzzle);
    }
    tint.setXYZW(i, c.r, c.g, c.b, 1 - front * coverage);
  }
  geometry.setAttribute('regionTint', tint);
}

export function centaurCoatColor(pal: RigPalette) {
  return new THREE.Color(pal.coatColor ? pal.skin : SPECIES_PIGMENTS.centaur.base);
}

// Claw sharpness is defined in the canonical species registry (`speciesCaps.clawSharpness`).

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
  /** Bind-pose torso mesh; its nail map places claws on clawed hands. */
  torsoGeometry?: THREE.BufferGeometry;
  /** External actor colliders (used to steer serpentine coils clear of partners). */
  getSceneColliders?: () => readonly import('./soft-tissue').Rig3DSceneCollider[];
  /** Optional anime-cel skin-matching material factory so uncensored serpentine coils shade identically to torso_skin. */
  createSkinCoilMaterial?: () => THREE.MeshStandardMaterial;
}): SpeciesModelController {
  const { pal, ev, bonesByName, restWorldPositions, pelvisPosteriorLocal, shoesOn } = opts;
  const bodyPlan = opts.bodyPlan ?? resolveBodyPlanDescriptor(pal);
  const speciesCaps = resolveSpeciesCapabilities(pal, bodyPlan);
  const activeSpecies = (pal.speciesModel as SpeciesModelId | undefined) ?? 'human';
  const requestedTail = (pal.tailStyle as TailStyleId | undefined) ?? 'auto';
  const activeTail =
    requestedTail === 'auto'
      ? bodyPlan.lowerBody === 'aquatic-fin'
        ? 'none'
        : ((getSpeciesEntry(activeSpecies)?.defaults.tailStyle as TailStyleId | undefined) ?? 'none')
      : requestedTail;
  const digitigrade = bodyPlan.lowerBody === 'digitigrade';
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
    activeTail === 'none' &&
    !digitigrade &&
    bodyPlan.lowerBody === 'biped' &&
    bodyPlan.armPairs === 1 &&
    bodyPlan.wingPairs === 0 &&
    bodyPlan.surfaceMedium === 'skin' &&
    bodyPlan.headMorph === 'human' &&
    !speciesCaps.dorsalFin &&
    !speciesCaps.skeletal &&
    !speciesCaps.spectral &&
    !speciesCaps.gel &&
    !speciesCaps.synthetic;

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

  const supports: ReturnType<typeof stageSupport>[] = [];
  const walking: WalkingSupport[] = [];
  const hindquarters: (() => void)[] = [];
  const contactCores: LocalCore[] = [];
  function chainCores(label: string, chain: THREE.Bone[], tip: THREE.Vector3, radius: (t: number) => number) {
    chain.forEach((bone, i) => {
      contactCores.push({ id: label + ' · ' + (i + 1), bone, end: chain[i + 1]?.position ?? tip, radius: radius((i + 0.5) / chain.length) });
    });
  }
  const wisps: THREE.Group[] = [];
  const foliage: { mesh: THREE.Mesh; rest: number }[] = [];
  let externalJaw: THREE.Group | undefined;
  const headBone = bonesByName.head;
  const neckBone = bonesByName.neck;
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

  const naturalCoat = (id: string) => {
    if (coatId === 'match-skin') return skinCol;
    if (coatId !== 'species-palette' && coatId !== 'species-markings') return skinCol;
    const natural = id === 'fox' ? '#bf562b' : id === 'wolf' ? '#6a7280' : id === 'cat' ? '#755540' : id === 'dog' ? '#9c5a39' : '#ad714e';
    return new THREE.Color(natural).lerp(hairCol, 0.12);
  };
  const isScaly = bodyPlan.surfaceMedium === 'scales';
  const isChitin = bodyPlan.surfaceMedium === 'chitin';
  const isMech = bodyPlan.surfaceMedium === 'synth-metal';
  const isGel = bodyPlan.surfaceMedium === 'translucent-gel';
  if (isGel) {
    if (speciesCaps.gelTint === 'jelly') {
      skinCol.lerp(new THREE.Color('#6e0857'), 0.34);
    } else {
      skinCol.setRGB(skinCol.r * 0.2 + 0.015, skinCol.g * 0.85 + 0.18, skinCol.b * 1.05 + 0.32);
    }
  } else if (pal.speciesPigment?.accent && (coatId === 'species-palette' || coatId === 'species-markings')) {
    shadeCol.lerp(new THREE.Color(pal.speciesPigment.accent), 0.24);
  }

  // Pooled <= 4-attrib MeshStandardMaterial across all species parts
  const coatMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: isGel ? 0.12 : isChitin ? 0.16 : isMech ? 0.24 : isScaly ? 0.34 : 0.68,
      metalness: isMech ? 0.82 : isChitin ? 0.14 : isScaly ? 0.08 : 0.0,
      transparent: isGel,
      opacity: isGel ? speciesCaps.gelOpacity : 1.0,
      depthWrite: !isGel,
      side: THREE.DoubleSide,
    }),
  );
  coatMat.customProgramCacheKey = () => `species_coat_${isGel ? 'gel' : 'solid'}_v2`;

  finishExtension(coatMat, bodyPlan.surfaceMedium);

  function enableMarks(mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>, host: number) {
    if (!host) return;
    registerExtension(mesh, host);
    const local = pal.skinMarks?.flatMap((m) => fitExtension(mesh, m) ?? []) ?? [];
    if (!local.length) return;
    // All other parts continue to share coatMat. Only this one needs uniforms.
    mesh.material = trackMat(coatMat.clone());
    paintRestSurface(mesh.material, local, bodyPlan.surfaceMedium, 'position');
    finishExtension(mesh.material, bodyPlan.surfaceMedium);
  }

  const earGroupL = new THREE.Group();
  const earGroupR = new THREE.Group();
  const arms: Array<{ chain: THREE.Bone[]; tip: THREE.Vector3; azimuth: number }> = [];
  let hasEars = false;
  let baseEarTiltL = -0.3;
  let baseEarTiltR = 0.3;

  let headParent: THREE.Object3D | undefined = headBone;
  // ── 1. Head / Muzzle / Ears / Horns / Mandibles / Crest ──
  if (headBone && bodyPlan.headMorph !== 'human') {
    const headMod = new THREE.Group();
    headMod.name = `species_head_${bodyPlan.headMorph}`;
    headBone.add(headMod);
    mountedGroups.push(headMod);
    headParent = headMod;

    const buildCanineOrFelineEars = (tall: number, width: number, tiltOut: number, tipPoint: number) => {
      hasEars = true;
      baseEarTiltL = -tiltOut;
      baseEarTiltR = tiltOut;
      // Intersect the actual scalp before converting to head-local space.
      // Height and head scale are independent and hair is optional.
      const { headTris, headSrc } = ev.asset;
      const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
      const a = new THREE.Vector3(),
        b = new THREE.Vector3(),
        c = new THREE.Vector3(),
        hit = new THREE.Vector3();
      const vertex = (i: number, v: THREE.Vector3) => v.fromArray(ev.bodyPos, 3 * headSrc[headTris[i]!]!);
      const eye = eyeMid.clone().add(headJoint);
      const concha = pinkInnerCol.clone().lerp(shadeCol, 0.42).multiplyScalar(0.52);
      const hollow = (t: number, angle: number) =>
        Math.max(0, Math.sin(angle)) ** 3 * THREE.MathUtils.smoothstep(t, 0.06, 0.25) * (1 - THREE.MathUtils.smoothstep(t, 0.64, 0.96));
      for (const side of [-1, 1]) {
        const earPivot = side < 0 ? earGroupR : earGroupL;
        earPivot.name = `species_ear_${side < 0 ? 'R' : 'L'}`;
        const lobe = side < 0 ? ev.oralLandmarks.earLobeR : ev.oralLandmarks.earLobeL;
        ray.origin.copy(eye).lerp(lobe, 0.72);
        ray.origin.y = eye.y;
        let scalp = -Infinity;
        for (let i = 0; i < headTris.length; i += 3) {
          vertex(i, a);
          vertex(i + 1, b);
          vertex(i + 2, c);
          if (Math.max(a.y, b.y, c.y) < eye.y) continue;
          if (ray.intersectTriangle(a, b, c, false, hit)) scalp = Math.max(scalp, hit.y);
        }
        earPivot.scale.setScalar(ev.headSize);
        earPivot.position.copy(ray.origin);
        // Embed the base of the cartilage, keeping the flared part free
        // to swivel without pulling the root off the skull.
        earPivot.position.y = Number.isFinite(scalp) ? scalp - width * ev.headSize * 0.44 : eye.y;
        earPivot.position.sub(headJoint);
        earPivot.rotation.set(-0.14, side * 0.22, -side * tiltOut);
        const earGeo = trackGeo(
          buildLoft(
            12,
            14,
            (t, u) => {
              const ang = u * Math.PI * 2;
              const env = Math.pow(1 - t, tipPoint) * Math.sin(Math.min(1, t * 4.1) * Math.PI * 0.5);
              const rx = Math.cos(ang) * width * env;
              const rz = Math.sin(ang) * width * 0.52 * env;
              const scoop = -width * 0.63 * hollow(t, ang) * env;
              return [rx, t * tall, rz + scoop];
            },
            (t, u, out) => {
              const ang = u * Math.PI * 2;
              const inner = hollow(t, ang);
              return out
                .copy(skinCol)
                .lerp(darkCol, Math.max(0, t - 0.65) * 0.7)
                .lerp(concha, inner);
            },
          ),
        );
        earPivot.add(new THREE.Mesh(earGeo, coatMat));
        headMod.add(earPivot);
      }
    };

    const headMorph = bodyPlan.headMorph;
    const profileFit = mouthTreatmentOf(pal, headMorph) === 'human' ? undefined : muzzleByHead[headMorph];
    const fittedNose = profileFit && nasalTip(ev);
    if (profileFit && fittedNose && profileFit.shape !== 'beak') {
      const { shape } = profileFit;
      let geometry: THREE.BufferGeometry;
      if (shape === 'equine') {
        const wings = [-1, 1].map((side) => {
          const { point, pigment } = equineWing(profileFit, ev, side, fittedNose, skinCol.clone().lerp(shadeCol, 0.33).lerp(hairCol, 0.27));
          return buildLoft(22, 32, point, pigment);
        });
        geometry = mergeGeometries(wings)!;
        wings.forEach((wing) => wing.dispose());
      } else {
        const leather =
          shape === 'feline' || shape === 'rodent'
            ? pinkInnerCol.clone().lerp(shadeCol, 0.32).multiplyScalar(0.55)
            : darkCol.clone().lerp(hairCol, 0.4).multiplyScalar(0.18);
        const { point, pigment } = nasalSurface(profileFit, leather);
        geometry = buildLoft(24, 36, point, pigment);
      }
      const nose = new THREE.Mesh(trackGeo(geometry), coatMat);
      nose.name = 'species_muzzle_' + headMorph.replace('muzzle-', '');
      nose.position.copy(fittedNose).sub(headJoint);
      if (shape !== 'equine') {
        nose.scale.set(ev.headSize, ev.headSize * ev.scaleY, ev.headSize);
        nose.position.y -= 0.002 * ev.headSize * ev.scaleY;
        nose.position.z -= 0.002 * ev.headSize;
      }
      headMod.add(nose);
    }
    const infernal = headMorph === 'demon' || headMorph === 'succubus' || headMorph === 'incubus';
    if (headMorph === 'avian-face' || listSpeciesEntries().some((spec) => spec.isFantasy && spec.headMorph === headMorph)) {
      // Use the eye line as the origin for face details. Keep the existing
      // animated eyelids and jaw free. All offsets here are in millimetres.
      const scale = ev.headSize / 1000;
      const face = new THREE.Group();
      face.position.copy(eyeMid);
      face.scale.setScalar(scale);
      headMod.add(face);
      function oval(name: string, centre: number[], size: number[], color: THREE.Color, tilt = 0) {
        const geo = trackGeo(new THREE.SphereGeometry(1, 20, 14));
        setUniformGeoColor(geo, color);
        const mesh = new THREE.Mesh(geo, coatMat);
        mesh.name = name;
        mesh.position.fromArray(centre);
        mesh.scale.fromArray(size);
        mesh.rotation.z = tilt;
        face.add(mesh);
        return mesh;
      }
      function sweep(name: string, path: number[][], root: number, tip: number, from: THREE.Color, to: THREE.Color) {
        const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3().fromArray(p)));
        const steps = path.length * 6;
        const frames = curve.computeFrenetFrames(steps, false);
        const geo = trackGeo(
          buildLoft(
            steps,
            14,
            (t, u) => {
              const i = Math.round(t * steps);
              const a = u * Math.PI * 2;
              const radius = THREE.MathUtils.lerp(root, tip, t) * (1 + 0.035 * Math.sin(t * Math.PI * 24) * (1 - t));
              const p = curve
                .getPointAt(t)
                .addScaledVector(frames.normals[i]!, radius * Math.cos(a))
                .addScaledVector(frames.binormals[i]!, radius * Math.sin(a));
              return [p.x, p.y, p.z];
            },
            (t, _u, out) => out.copy(from).lerp(to, t ** 1.6),
          ),
        );
        const mesh = new THREE.Mesh(geo, coatMat);
        mesh.name = name;
        face.add(mesh);
        return { mesh, curve };
      }
      // Sample the evaluated face on the eye-centred plane. A local support
      // depth accounts for differing nose bridges, cheekbones and jaw widths.
      const surfaceZ = (x: number, y: number) => {
        let depth = -65;
        const point = new THREE.Vector3();
        for (const vertex of ev.asset.headSrc) {
          point
            .fromArray(ev.bodyPos, vertex * 3)
            .sub(headJoint)
            .sub(eyeMid)
            .divideScalar(scale);
          const dx = point.x - x,
            dy = point.y - y;
          if (Math.abs(dx) < 12 && Math.abs(dy) < 12) depth = Math.max(depth, point.z - 0.065 * (dx * dx + dy * dy));
        }
        return depth;
      };
      const ivory = new THREE.Color('#f1d9ad').lerp(bellyCol, 0.22);
      const contrast = hornCol.clone().lerp(hairCol, 0.25);
      const amphibian = new THREE.Color('#6d9870').lerp(skinCol, 0.36);
      const marine = new THREE.Color('#4c7691').lerp(shadeCol, 0.22);
      if (headMorph === 'bubblegum' || headMorph === 'jelly') {
        const jelly = headMorph === 'jelly';
        const syrup = new THREE.Color(jelly ? '#9f2886' : '#ec4387').lerp(skinCol, 0.15);
        const cream = new THREE.Color(jelly ? '#ffc6ec' : '#ffdfb3');
        const shine = new THREE.Color('#fffaf8');
        for (const side of [-1, 1]) {
          const x = side * 79;
          const y = side === 1 ? 42 : 34;
          oval('species_candy_drop', [x, y, -39], [24, 28, 24], syrup);
          if (jelly) {
            sweep(
              'species_jelly_ribbon',
              [
                [x, y, -38],
                [x * 1.18, 8, -31],
                [x * 1.14, -27, -22],
                [x * 1.16, -44, -17],
              ],
              13,
              6,
              syrup,
              cream,
            );
            oval('species_jelly_pearl', [x * 1.16, -44, -17], [8, 11, 8], cream);
          } else {
            // Raised spiral on the candy button, following the rounded face.
            const spiral = Array.from({ length: 28 }, (_, i) => {
              const a = i * 0.43,
                r = 1.5 + i * 0.69;
              return [x + r * Math.cos(a), y + r * 1.16 * Math.sin(a), -39 + Math.sqrt(576 - r * r)];
            });
            sweep('species_sugar_swirl', spiral, 2.3, 2.6, cream, shine);
          }
          oval('species_sugar_glint', [x - 8, y + 14, -20], [3.7, 5.2, 2.8], shine, -0.5);
          oval('species_sugar_bead', [side * 83, y - 32, -21], [7, 7, 7], cream);
        }
      } else if (headMorph === 'mushroom' || headMorph === 'plantfolk') {
        const fungus = headMorph === 'mushroom';
        const pine = new THREE.Color('#165549').lerp(hairCol, 0.12);
        const sage = new THREE.Color('#69ad68');
        const lime = new THREE.Color('#d2e479');
        const honey = new THREE.Color('#ffae39');
        const milk = new THREE.Color('#fff2cb');
        const coral = new THREE.Color('#d74435').lerp(hairCol, 0.08);
        const wine = new THREE.Color('#913049');
        const rose = new THREE.Color('#f78d91');
        const makePart = (name: string, geo: THREE.BufferGeometry, parent: THREE.Object3D = face) => {
          const mesh = new THREE.Mesh(trackGeo(geo), coatMat);
          mesh.name = name;
          parent.add(mesh);
          return mesh;
        };

        // A folded blade has two surfaces and a central vein. The root is
        // always the local origin so wind turns the tip around its stem.
        const blade = (name: string, length: number, width: number, bend: number, base: THREE.Color, tip: THREE.Color) =>
          makePart(
            name,
            buildLoft(
              16,
              14,
              (t, u) => {
                const angle = u * Math.PI * 2;
                const cross = Math.sin(t * Math.PI) ** 0.77;
                const x = Math.cos(angle);
                return [
                  x * width * cross * (1.15 - 0.35 * t),
                  length * t,
                  bend * t * t + cross * width * (0.16 * Math.sin(angle) - 0.29 * x * x + 0.09 * x * Math.sin(5 * t)),
                ];
              },
              (t, u, out) =>
                out
                  .copy(base)
                  .lerp(tip, 0.1 + 0.78 * t)
                  .lerp(milk, 0.32 * Math.abs(Math.sin(2 * Math.PI * u)) ** 20),
            ),
          );

        if (fungus) {
          // One continuous skin from crown to rolled margin and underside.
          // Corrugated gills end inside the stem. Pigment islands are sampled
          // on the same surface as the cap so they cannot lift away.
          const cap = makePart(
            'species_cap_pileus',
            buildLoft(
              44,
              144,
              (t, u) => {
                const a = Math.PI * 2 * u;
                const top = t <= 0.625;
                const phase = top ? t / 0.625 : (t - 0.625) / 0.375;
                const r = top ? Math.sin(phase * Math.PI * 0.5) : Math.cos(phase * Math.PI * 0.5);
                const radius = 157 * r * (1 + 0.03 * Math.sin(5 * a + 0.6) * r);
                const roll = 5 * Math.cos(3 * a + 0.5) + 3 * Math.sin(7 * a);
                const gill = Math.sin(36 * a) * 3.8 * Math.sin(phase * Math.PI);
                const y = top ? 99 * Math.cos(phase * Math.PI * 0.5) : -16 * Math.sin(phase * Math.PI) + 18 * phase + gill;
                return [radius * Math.cos(a), y + roll * r * r, radius * Math.sin(a) * 0.92];
              },
              (t, u, out) => {
                const a = 2 * Math.PI * u;
                if (t > 0.625) return out.copy(ivory).lerp(wine, 0.12 + 0.11 * Math.sin(36 * a) + 0.34 * (t - 0.625));
                const belt = t < 0.265 ? 0.18 : t < 0.43 ? 0.35 : 0.51;
                const count = belt === 0.18 ? 5 : belt === 0.35 ? 8 : 13;
                const angle = a * count + 16 * belt;
                const local = Math.atan2(Math.sin(angle), Math.cos(angle));
                const spot = Math.hypot(local * 0.77, (t - belt - 0.018 * Math.cos(a * 3)) * 14);
                return out
                  .copy(wine)
                  .lerp(coral, 0.3 + 0.7 * Math.sin(t * Math.PI * 1.45))
                  .lerp(milk, Math.max(1 - THREE.MathUtils.smoothstep(spot, 0.43, 0.9), THREE.MathUtils.smoothstep(t, 0.567, 0.634)));
              },
            ),
          );
          cap.position.set(0, 94, -71);
          cap.rotation.z = -0.055;
          oval('species_cap_stem', [0, 88, -73], [58, 41, 56], ivory);
        }
        for (const side of [-1, 1]) {
          const ear = (side > 0 ? ev.oralLandmarks.earLobeL : ev.oralLandmarks.earLobeR).clone().sub(headJoint).sub(eyeMid).divideScalar(scale);
          for (let i = 0; i < 3; i++) {
            const frond = blade(
              'species_leaf_ear_' + side + '_' + i,
              fungus ? 55 - i * 6 : 87 - i * 8,
              15,
              -12,
              fungus ? wine : pine,
              fungus ? rose : lime,
            );
            frond.position.copy(ear).add(new THREE.Vector3(-side * 7, 18 - i * 5, 5));
            frond.rotation.z = -side * (0.79 + i * 0.47);
            frond.rotation.y = side * 0.3;
            foliage.push({ mesh: frond, rest: frond.rotation.z });
          }
          for (let i = 0; i < 3; i++) {
            const x = side * (38 + i * 5),
              y = -21 + i * 2.5;
            oval('species_freckle_' + side + '_' + i, [x, y, surfaceZ(x, y) - 0.8], [1.9, 1.45, 2], fungus ? coral : pine, side * 0.4);
          }
          if (fungus) {
            for (let i = 0; i < 2; i++) {
              const x = side * (114 + i * 15),
                y = 29 - i * 19;
              sweep(
                'species_cap_stalk_' + side + '_' + i,
                [
                  [ear.x, ear.y + 10, ear.z + 6],
                  [side * 101, -7, ear.z + 19],
                  [x, y, ear.z + 28],
                ],
                5,
                3.5,
                ivory,
                milk,
              );
              oval('species_cap_bud_' + side + '_' + i, [x, y, ear.z + 28], [14, 10, 13], i ? honey : coral, -side * 0.42);
            }
          } else {
            for (let i = 0; i < 6; i++) {
              const frond = blade('species_leaf_crown_' + side + '_' + i, 87 + 12 * Math.cos(i * 3), 25, 23 - 8 * i, pine, i % 2 ? sage : lime);
              frond.position.set(side * (12 + i * 10), 82 - i * 6, -80 + 7 * i);
              frond.rotation.set(0.16 - 0.08 * i, side * 0.18, -side * (0.12 + 0.32 * i));
              foliage.push({ mesh: frond, rest: frond.rotation.z });
            }
            // Fill the profile of the crown over the back of the skull.
            for (let i = 0; i < 4; i++) {
              const frond = blade('species_leaf_nape_' + side + '_' + i, 82 - 6 * i, 22, -34, pine, sage);
              frond.position.set(side * (20 + i * 14), 78 - i * 9, -102);
              frond.rotation.set(-0.47 - i * 0.16, -side * 0.21, -side * (0.32 + i * 0.36));
              foliage.push({ mesh: frond, rest: frond.rotation.z });
            }
            const center = new THREE.Vector3(side * 79, 68, 1);
            const size = side > 0 ? 1 : 0.69;
            for (let i = 0; i < 9; i++) {
              const petal = blade('species_petal_' + side + '_' + i, 39 * size, 11 * size, 9 * size, i % 2 ? rose : coral, milk);
              petal.position.copy(center);
              petal.rotation.z = (2 * Math.PI * i) / 9;
            }
            oval('species_flower_' + side, center.toArray(), [12 * size, 12 * size, 9 * size], honey);
            sweep('species_stem_' + side, [[side * 49, 64, -47], [side * 64, 68, -11], center.toArray()], 9, 6, pine, sage);
          }
        }
      } else if (headMorph === 'avian-face') {
        // A bird-featured face without a beak (Harpy). The skin painter lays the brow and cheek plumage and the eye
        // rings; here a crest of raised feathers sweeps back from each temple, following the evaluated face.
        const plume = hairCol.clone().lerp(bellyCol, 0.18);
        const tip = hairCol.clone().lerp(hornCol, 0.35);
        // A flat vane laid on the face: rounded tip, a slight lift off the skin towards the tip, darker shaft.
        const feather = (name: string, x: number, y: number, dx: number, dy: number, width: number, from: THREE.Color, to: THREE.Color) => {
          const len = Math.hypot(dx, dy);
          const px = -dy / len,
            py = dx / len;
          const geo = trackGeo(
            buildLoft(
              10,
              12,
              (t, u) => {
                const a = u * Math.PI * 2;
                const cx = x + dx * t,
                  cy = y + dy * t;
                const half = width * Math.max(0.08, Math.sin(Math.PI * Math.min(0.97, 0.12 + t * 0.92)) ** 0.55 * (1 - 0.25 * t));
                const across = Math.cos(a) * half;
                const ox = cx + px * across,
                  oy = cy + py * across;
                return [ox, oy, surfaceZ(ox, oy) + 0.5 + t * t * width * 0.55 + Math.sin(a) * 0.45];
              },
              (t, u, out) =>
                out
                  .copy(from)
                  .lerp(to, t ** 1.4)
                  .multiplyScalar(1 - 0.22 * Math.max(0, Math.cos(u * Math.PI * 2 - Math.PI)) ** 8),
            ),
          );
          const mesh = new THREE.Mesh(geo, coatMat);
          mesh.name = name;
          face.add(mesh);
        };
        for (const side of [-1, 1]) {
          const s = side < 0 ? 'R' : 'L';
          // Temple crest: longer feathers that sweep up and back.
          for (let i = 0; i < 4; i++) {
            feather(`species_avian_crest_${s}${i}`, side * (60 + i * 3), 26 - i * 8, side * 14, 30 - i * 4, 5.2 - i * 0.4, plume, tip);
          }
        }
      } else if (headMorph === 'angel') {
        const gold = trackMat(new THREE.MeshBasicMaterial({ color: '#ffdf86' }));
        const ring = new THREE.Group();
        ring.name = 'species_angel_halo';
        ring.position.set(0, 159, -63);
        ring.rotation.x = Math.PI / 2 - 0.19;
        for (const [radius, tube] of [
          [101, 5],
          [116, 1.6],
        ] as const) {
          ring.add(new THREE.Mesh(trackGeo(new THREE.TorusGeometry(radius, tube, 10, 72)), gold));
        }
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          const ray = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(1)), gold);
          ray.position.set(116 * Math.cos(a), 116 * Math.sin(a), 0);
          ray.rotation.z = a;
          ray.scale.set(i % 2 ? 6 : 13, 4, 3);
          ring.add(ray);
        }
        face.add(ring);
      } else if (headMorph === 'ghost') {
        // Floating head flame wisps intentionally omitted; ghost identity uses translucent spectral shading.
      } else if (
        ['orc', 'elf', 'pixie', 'dryad', 'moth-fae', 'sylph', 'satyr', 'giant', 'dwarf', 'gnome', 'goblin', 'vampire', 'ghoul'].includes(headMorph)
      ) {
        const bark = new THREE.Color('#754836').lerp(hairCol, 0.31);
        const moss = new THREE.Color('#407353');
        const spring = new THREE.Color('#bdd86c');
        const gold = new THREE.Color('#ffbf5e');
        const frost = new THREE.Color('#77dad9');
        const orc = headMorph === 'orc',
          satyr = headMorph === 'satyr',
          nymph = headMorph === 'dryad';
        const elf = headMorph === 'elf',
          moth = headMorph === 'moth-fae',
          air = headMorph === 'sylph';
        const goblin = headMorph === 'goblin',
          giant = headMorph === 'giant',
          dwarf = headMorph === 'dwarf',
          gnome = headMorph === 'gnome';
        for (const side of [-1, 1]) {
          const lobe = (side > 0 ? ev.oralLandmarks.earLobeL : ev.oralLandmarks.earLobeR).clone().sub(headJoint).sub(eyeMid).divideScalar(scale);
          if (dwarf) {
            // Two interlaced locks terminate in a cuff and a short tassel.
            const base = lobe.clone().add(new THREE.Vector3(-side * 5, 37, 19));
            for (const strand of [-1, 1]) {
              const path = Array.from({ length: 25 }, (_, j) => {
                const f = j / 24;
                return [
                  base.x + side * (6 * f + strand * 4 * Math.sin(f * Math.PI * 6)),
                  base.y - 89 * f,
                  base.z + 28 * f + strand * 4 * Math.cos(f * Math.PI * 6),
                ];
              });
              sweep('species_braid_' + side + '_' + strand, path, 6, 4.5, hairCol, hairCol.clone().lerp(gold, 0.14));
            }
            oval('species_braid_cuff_' + side, [base.x + side * 6, base.y - 87, base.z + 27], [9, 6, 9], gold);
            oval('species_braid_end_' + side, [base.x + side * 6, base.y - 98, base.z + 30], [7, 12, 7], hairCol);
          }
          if (gnome) {
            for (let i = 0; i < 5; i++) {
              const x = side * (22 + i * 6),
                y = -20 + (i % 2) * 4;
              oval('species_freckle_' + side + '_' + i, [x, y, surfaceZ(x, y) - 0.7], [1.6, 1.6, 1.9], shadeCol);
            }
          }
          if (orc) {
            const z = surfaceZ(20 * side, -67);
            const { mesh: tusk } = sweep(
              'species_tusk_' + side,
              [
                [side * 17, -78, z - 4],
                [side * 20, -68, z + 6],
                [side * 24, -57, z + 10],
                [side * 25, -44, z + 9],
              ],
              7.3,
              0,
              ivory,
              bellyCol,
            );
            // Teeth are culled behind closed lips. Keep the protruding
            // tusks on a separate transform driven by the same jaw pivot.
            if (!externalJaw) {
              externalJaw = new THREE.Group();
              externalJaw.name = 'species_jaw';
              externalJaw.position.copy(ev.oralLandmarks.tmjPivot).sub(headJoint);
              headMod.add(externalJaw);
            }
            tusk.position.copy(eyeMid).sub(externalJaw.position);
            tusk.scale.setScalar(scale);
            externalJaw.add(tusk);
          }
          if (satyr) {
            sweep(
              'species_horn_' + side,
              [
                [side * 57, 73, -65],
                [side * 94, 112, -92],
                [side * 132, 92, -108],
                [side * 142, 44, -80],
                [side * 122, 22, -29],
                [side * 102, 46, -14],
                [side * 113, 71, -27],
              ],
              29,
              1,
              contrast,
              ivory,
            );
          }
          if (air) {
            for (let i = 0; i < 3; i++)
              sweep(
                'species_plume_' + side + '_' + i,
                [
                  [side * 62, 32 - i * 11, -47],
                  [side * 96, 70 - i * 18, -71],
                  [side * (93 + i * 22), 151 - 32 * i, -109],
                ],
                14 - i * 2,
                0,
                marine,
                frost,
              );
          }
          if (nymph) {
            const branch = sweep(
              'species_bough_' + side,
              [
                [side * 47, 69, -56],
                [side * 87, 106, -64],
                [side * 122, 123, -77],
                [side * 141, 153, -92],
              ],
              11,
              0.7,
              bark,
              moss,
            );
            const twig = sweep(
              'species_sprig_' + side,
              [
                [side * 84, 104, -63],
                [side * 79, 131, -88],
                [side * 62, 153, -95],
              ],
              5,
              0,
              bark,
              moss,
            );
            for (const [i, [stem, t0, tilt]] of (
              [
                [twig, 0.82, 0.52],
                [twig, 0.35, -0.38],
                [branch, 0.72, -1.4],
                [branch, 0.95, -0.46],
                [branch, 0.28, 0.71],
                [branch, 0.59, -2.24],
              ] as const
            ).entries()) {
              const leaf = trackGeo(
                buildLoft(
                  16,
                  12,
                  (t, u) => {
                    const a = 2 * Math.PI * u;
                    const r = Math.sin(t * Math.PI) ** 0.85;
                    return [14 * r * Math.cos(a), 48 * t, r * (3 * Math.sin(a) + 6 * Math.abs(Math.cos(a))) + 12 * t * t];
                  },
                  (t, u, out) => out.copy(moss).lerp(spring, 0.64 * t + 0.33 * Math.sin(u * 2 * Math.PI) ** 10),
                ),
              );
              const bud = new THREE.Mesh(leaf, coatMat);
              bud.position.copy(stem.curve.getPointAt(t0));
              bud.rotation.z = tilt * side;
              bud.name = 'species_leaf_' + side + '_' + i;
              face.add(bud);
            }
            for (let j = 0; j < 3; j++) {
              const stalk = branch.curve.getPointAt(0.37 + j * 0.07);
              const berry = stalk.clone().add(new THREE.Vector3(side * (2 + j * 4), -7 - Math.sin(j * 2) * 5, 23));
              sweep(
                'species_stalk_' + side + '_' + j,
                [stalk.toArray(), stalk.clone().lerp(berry, 0.52).toArray(), berry.toArray()],
                2,
                1,
                bark,
                moss,
              );
              oval('species_berry_' + side + '_' + j, berry.toArray(), [5.5, 5.5, 5.5], gold);
            }
          }
          if (moth || headMorph === 'pixie') {
            const feeler = sweep(
              'species_feeler_' + side,
              [
                [side * 28, 92, -55],
                [side * 45, 130, -31],
                [side * 82, 167, -22],
                [side * 106, 159, -31],
              ],
              5.2,
              1.5,
              contrast,
              moth ? gold : frost,
            );
            if (moth) {
              for (let j = 0; j < 8; j++) {
                const base = feeler.curve.getPointAt(0.29 + j * 0.091);
                const x = Math.abs(base.x),
                  y = base.y;
                sweep(
                  'species_barb_' + side + '_' + j,
                  [base.toArray(), [side * (x + 1), y + 14, -26], [side * (x + 6), y + 23 - 1.6 * j, -27]],
                  3.5,
                  0,
                  bark,
                  gold,
                );
              }
            } else oval('species_dew_' + side, [side * 106, 159, -31], [5, 6, 5], frost);
          }
          if (elf || nymph || moth || air || headMorph === 'pixie')
            for (let i = 0; i < 4; i++) {
              const x = side * (37 + 5 * i),
                y = -22 + 0.92 * i * i;
              const r = 1.9 + i * 0.42;
              oval(
                'species_mote_' + side + '_' + i,
                [x, y, surfaceZ(x, y) - 1],
                [r, r, r + 1],
                nymph ? spring : air || headMorph === 'pixie' ? frost : gold,
              );
            }
        }
      } else if (['deer', 'dog', 'cat', 'fox', 'wolf'].includes(headMorph)) {
        const fur = naturalCoat(headMorph);
        const stag = headMorph === 'deer';
        const fox = headMorph === 'fox';
        const cat = headMorph === 'cat';
        const dog = headMorph === 'dog';
        const wolf = headMorph === 'wolf';
        for (const s of [-1, 1]) {
          if (stag) {
            sweep(
              'species_antler_' + s,
              [
                [46 * s, 78, -84],
                [75 * s, 132, -82],
                [122 * s, 164, -98],
                [140 * s, 216, -127],
              ],
              12,
              1.8,
              contrast,
              ivory,
            );
            sweep(
              'species_brow_tine_' + s,
              [
                [73 * s, 130, -82],
                [71 * s, 162, -62],
                [54 * s, 188, -40],
              ],
              8,
              1.6,
              contrast,
              ivory,
            );
            sweep(
              'species_beam_tine_' + s,
              [
                [111 * s, 157, -94],
                [99 * s, 194, -89],
                [101 * s, 222, -74],
              ],
              7,
              1.4,
              contrast,
              ivory,
            );
          }
          // Fold the pinna around its long axis, with a recessed inner panel.
          const height = stag ? 97 : dog ? 133 : fox ? 120 : wolf ? 92 : 79;
          const width = stag ? 28 : dog ? 34 : fox ? 37 : wolf ? 42 : 39;
          const pinna = trackGeo(
            buildLoft(
              24,
              24,
              (t, u) => {
                const a = u * Math.PI * 2;
                const w = Math.sin(t * Math.PI) ** (dog ? 0.51 : 0.78) * (dog ? 0.75 + t * 0.46 : 1.35 - t * 0.88);
                const x = Math.cos(a) * w;
                const fold = dog ? Math.sin(Math.PI * t) * 29 : -Math.sin(Math.PI * t) * 10;
                return [x * width, height * t, (Math.sin(a) * 12 + 10 * Math.cos(a) ** 2) * w + fold];
              },
              (t, u, out) => {
                const a = u * Math.PI * 2;
                const outside = dog ? t * 0.32 : THREE.MathUtils.smoothstep(t, 0.64, 0.98) * (fox ? 0.96 : 0.36);
                const lining = dog ? 0 : THREE.MathUtils.smoothstep(Math.sin(a), 0.7, 0.93) * Math.sin(Math.PI * t) ** 0.84;
                return out.copy(fur).lerp(contrast, outside).lerp(pinkInnerCol, lining);
              },
            ),
          );
          const ear = new THREE.Mesh(pinna, coatMat);
          ear.name = 'species_ear_shell_' + s;
          ear.position.set(s * (stag ? 66 : dog ? 82 : 56), stag ? 23 : dog ? 65 : 72, dog ? -44 : -68);
          ear.rotation.z = -s * (stag ? 1.19 : dog ? 2.88 : fox ? 0.47 : cat ? 0.34 : 0.17);
          face.add(ear);
          if (wolf) {
            // A broad cheek fan, swept down and back along the jaw. Flatten the
            // tufts in depth so they read as overlapping fur rather than horns.
            for (let i = 0; i < 2; i++) {
              const tuft = trackGeo(
                buildLoft(
                  16,
                  16,
                  (t, u) => {
                    const a = u * Math.PI * 2;
                    const w = (1 - t) ** 0.75 * (1 + 0.48 * Math.sin(Math.PI * t));
                    const x = 49 + (48 - 8 * i) * t;
                    const y = -22 - 13 * i - (21 + 11 * i) * t + 11 * t * t * t;
                    return [s * x, y + Math.cos(a) * w * 16, -12 + 16 * Math.sin(t * Math.PI * 0.83) - 3 * i + Math.sin(a) * w * 8];
                  },
                  (t, u, out) => out.copy(fur).lerp(bellyCol, 0.06 + 0.34 * t * t + 0.1 * (1 - Math.cos(u * 2 * Math.PI))),
                ),
              );
              const ruff = new THREE.Mesh(tuft, coatMat);
              ruff.name = 'species_ruff_' + s + '_' + i;
              face.add(ruff);
            }
          }
          if (cat || fox || wolf || stag) {
            for (let k = 0; k < 3; k++) {
              const x = 41 + k * 3,
                y = -22 - k * 6;
              const z = surfaceZ(x * s, y);
              if (stag) oval('species_freckle_' + s + '_' + k, [x * s, y, z - 1], [2.8, 2.4, 3], ivory);
              else if (cat)
                sweep(
                  'species_whisker_' + s + '_' + k,
                  [
                    [s * x, y, z - 2],
                    [s * 68, y + 4 - k * 3, z + 3],
                    [s * 97, y + 8 - k * 7, z + 6],
                  ],
                  0.9,
                  0.18,
                  contrast,
                  ivory,
                );
              else oval('species_cheek_' + s + '_' + k, [x * s, y, z - 1], [7 - k, 1.8, 3], fur, s * 0.36);
            }
          }
        }
      } else if (headMorph === 'kraken' || headMorph === 'abyssal') {
        const deep = headMorph === 'abyssal';
        const base = new THREE.Color(deep ? '#362458' : '#116865').lerp(hairCol, 0.18);
        const rim = new THREE.Color(deep ? '#8ef4ed' : '#f6af65').lerp(bellyCol, 0.09);
        for (const sign of [-1, 1]) {
          for (let i = 0; i < 3; i++) {
            const height = 67 - i * 43;
            sweep(
              'species_fin_' + sign + '_' + i,
              [
                [sign * 64, 12 - i * 12, -73],
                [sign * 95, height * 0.48, -72],
                [sign * (148 - i * 12), height, -101],
              ],
              23 - i * 3,
              1,
              base,
              rim,
            );
            oval(
              'species_pearl_' + sign + '_' + i,
              [sign * (42 + 6 * i), -19 + i * 4, surfaceZ(sign * (42 + 6 * i), -19 + i * 4) - 2],
              [2 + i, 2 + i, 3 + i],
              rim,
            );
          }
          if (!deep) {
            sweep(
              'species_crown_' + sign,
              [
                [sign * 42, 83, -76],
                [sign * 76, 143, -69],
                [sign * 50, 171, -31],
                [sign * 29, 151, -7],
                [sign * 39, 131, -5],
              ],
              23,
              5,
              base,
              rim,
            );
          }
        }
        if (deep) {
          sweep(
            'species_lure',
            [
              [0, 88, -65],
              [0, 176, -23],
              [0, 170, 64],
              [0, 109, 85],
            ],
            11,
            4,
            base,
            rim,
          );
          oval('species_lantern', [0, 103, 85], [12, 16, 12], rim);
        }
      } else if (headMorph === 'mouse' || headMorph === 'rat' || headMorph === 'raccoon' || headMorph === 'bat' || headMorph === 'werewolf') {
        const wolf = headMorph === 'werewolf';
        const bat = headMorph === 'bat';
        const mask = headMorph === 'raccoon';
        const mouse = headMorph === 'mouse';
        const rodent = mouse || headMorph === 'rat';
        const coat = wolf || mask || bat ? contrast : shadeCol;
        const tip = fittedNose!.clone().sub(headJoint).sub(eyeMid).divideScalar(scale);
        if (bat || wolf) {
          buildCanineOrFelineEars(bat ? 0.116 : 0.102, bat ? 0.046 : 0.036, bat ? 0.56 : 0.31, 0.91);
          for (const ear of [earGroupL, earGroupR]) {
            const inner = trackGeo(
              buildLoft(
                12,
                12,
                (t, u) => {
                  const radius = Math.sin(t * Math.PI) ** 0.78 * (1.2 - t * 0.55);
                  const a = u * Math.PI * 2;
                  return [
                    Math.cos(a) * radius * (bat ? 0.029 : 0.022),
                    0.009 + t * (bat ? 0.091 : 0.079),
                    0.016 - 0.016 * t + Math.sin(a) * 0.009 * radius,
                  ];
                },
                (t, _u, out) => out.copy(bat ? pinkInnerCol : contrast).lerp(shadeCol, t),
              ),
            );
            const lining = new THREE.Mesh(inner, coatMat);
            lining.name = ear.name + '_lining';
            ear.add(lining);
          }
        }
        for (const s of [-1, 1]) {
          if (rodent || mask) {
            const r = mouse ? 43 : mask ? 30 : 28;
            const x = s * (mouse ? 77 : 72);
            const y = mouse ? 72 : mask ? 67 : 54;
            oval('species_ear_shell_' + s, [x, y, -57], [r, r * 1.12, 12], coat, -s * 0.4);
            oval('species_ear_bowl_' + s, [x, y, -51], [r * 0.79, r * 0.82, 9], mask ? bellyCol : pinkInnerCol, -s * 0.4);
          }
          if (mask) {
            for (let j = 0; j < 3; j++) {
              const y = -12 - 12 * j;
              sweep(
                'species_ruff_' + s + '_' + j,
                [
                  [s * 35, y, -20],
                  [s * 62, y - 3, -22],
                  [s * (91 - 4 * j), y - 8, -35],
                ],
                14,
                0,
                bellyCol,
                shadeCol,
              );
            }
          }
          if (rodent)
            for (let j = 0; j < 3; j++) {
              sweep(
                'species_whisker_' + s + '_' + j,
                [
                  [s * (7 + j), tip.y - 7 + 3 * j, tip.z - 9],
                  [s * (28 + j * 2), tip.y - 3 + (j - 1) * 6, tip.z - 5 - j],
                  [s * (58 - j * 4), tip.y - 6 + (j - 1) * 15, tip.z - 11 - j * 3],
                ],
                0.52,
                0,
                shadeCol,
                contrast,
              );
            }
        }
      }
      if (headMorph === 'zombie') {
        const stitch = new THREE.Color('#40283b');
        const seam = new THREE.Color('#753947');
        const point = (x: number, d: number) => {
          const y = -14 - (x - 38) * 0.65 + d;
          return [x, y, surfaceZ(x, y) + 0.4];
        };
        sweep('species_mended_cheek', [point(30, 0), point(40, 0), point(52, 0), point(61, 0)], 1.55, 0.6, seam, seam);
        for (let i = 0; i < 4; i++) {
          const x = 35 + i * 6;
          sweep('species_stitch_' + i, [point(x - 1, -3), point(x, 0.5), point(x + 1, 3)], 0.94, 0.73, stitch, stitch);
        }
      }
      if (headMorph === 'bovine') {
        // Integrated snout & recessed nostrils come from muzzleByHead.bovine (closed loft at nasalTip);
        // add articulated drooping-outward bovine ears wired to Phase B ear springs.
        buildCanineOrFelineEars(0.078, 0.03, 0.68, 0.55);
      }
      for (const s of [-1, 1]) {
        if (infernal || headMorph === 'bovine' || headMorph === 'kobold') {
          const cow = headMorph === 'bovine';
          const kobold = headMorph === 'kobold';
          const path = cow
            ? [
                [51, 57, -51],
                [88, 70, -56],
                [116, 82, -48],
                [125, 109, -36],
              ]
            : kobold
              ? [
                  [43, 54, -48],
                  [64, 89, -83],
                  [71, 111, -129],
                ]
              : headMorph === 'succubus'
                ? [
                    [48, 54, -39],
                    [87, 83, -48],
                    [100, 113, -67],
                    [78, 139, -58],
                    [57, 141, -30],
                  ]
                : headMorph === 'incubus'
                  ? [
                      [41, 53, -37],
                      [61, 97, -44],
                      [57, 124, -77],
                      [73, 164, -106],
                    ]
                  : [
                      [51, 45, -46],
                      [89, 73, -73],
                      [110, 52, -103],
                      [116, 11, -79],
                      [111, 12, -33],
                      [100, 39, -12],
                    ];
          sweep(
            'species_horn_' + s,
            path.map(([x, y, z]) => [s * x!, y!, z!]),
            cow || kobold ? 15 : 22,
            0,
            cow ? ivory : contrast,
            cow ? hornCol : kobold ? ivory : new THREE.Color('#b64e61'),
          );
        } else if (headMorph === 'frog') {
          // Raised orbital ridges stay above the blinking human eye.
          sweep(
            'species_orbit_' + s,
            [
              [s * 13, 12, 16],
              [s * 25, 25, 19],
              [s * 42, 26, 13],
              [s * 56, 13, -6],
            ],
            8,
            6,
            amphibian,
            bellyCol,
          );
          // Small cheek spots follow the shaped cheek instead of a second cheek surface.
          for (let i = 0; i < 3; i++) {
            const x = s * (37 + i * 7),
              y = -28 + (i === 1 ? -4 : 0);
            oval('species_spot_' + s + '_' + i, [x, y, surfaceZ(x, y)], [2.4, 2.0, 2.4], amphibian);
          }
          oval('species_nares_' + s, [s * 9, -41, surfaceZ(s * 9, -41)], [2.9, 2.1, 2.7], contrast);
        } else if (headMorph === 'shark') {
          for (let i = 0; i < 3; i++) {
            const x = s * (35 + 8 * i);
            const path = [
              [x, -14],
              [x + s * 4, -22],
              [x, -33],
            ].map(([px, py]) => [px!, py!, surfaceZ(px!, py!)]);
            sweep('species_gill_' + s + '_' + i, path, 2.8, 0.4, marine, contrast);
          }
        }
      }
    } else if (headMorph === 'kemonomimi') {
      buildCanineOrFelineEars(0.088, 0.028, 0.34, 0.82);
    } else if (headMorph === 'muzzle-lagomorph') {
      buildCanineOrFelineEars(0.145, 0.028, 0.34, 0.42);
    } else if (headMorph === 'muzzle-canine') {
      buildCanineOrFelineEars(0.095, 0.03, 0.3, 0.88);
    } else if (headMorph === 'muzzle-feline') {
      buildCanineOrFelineEars(0.072, 0.027, 0.42, 0.84);
    } else if (headMorph === 'muzzle-equine') {
      buildCanineOrFelineEars(0.098, 0.022, 0.18, 0.78);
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
      // The snout itself is the head mesh, projected forward (muzzle-fit), so it speaks and emotes with the face.
    } else if (headMorph === 'beak-avian') {
      const cereCol = new THREE.Color('#b57c3a').lerp(shadeCol, 0.25);
      const buildBeakJaw = (upper: boolean) =>
        trackGeo(
          buildLoft(
            18,
            18,
            (t, u) => {
              const ang = u * Math.PI * 2;
              const len = 0.068 * (upper ? 1 : 0.86) * ev.headSize;
              const sy = Math.sin(ang);
              const sx = Math.cos(ang);
              // Overlapping upper tomia edge over the hinged lower mandible.
              const clampedY = upper ? Math.max(-0.18, sy) : Math.min(0.1, sy);
              const cere = upper ? 1 + 0.14 * Math.exp(-(((t - 0.11) / 0.1) ** 2)) : 1;
              const nare = upper ? Math.exp(-(((t - 0.22) / 0.075) ** 2)) * Math.exp(-(((Math.abs(sx) - 0.56) / 0.22) ** 2)) * Math.max(0, sy) : 0;
              const w = 0.027 * Math.pow(1 - t, 0.7) * (upper ? 1 : 0.86) * cere * ev.headSize * (1 - 0.1 * nare);
              const h = (upper ? 0.027 : 0.019) * Math.pow(1 - t, 0.66) * cere * ev.headSize * (1 - 0.16 * nare);
              const hook = upper ? -0.018 * Math.pow(t, 2.15) * ev.headSize : -0.005 * Math.pow(t, 1.8) * ev.headSize;
              return [sx * w, clampedY * h + hook, t * len];
            },
            (t, u, out) => {
              const cereBlend = upper ? 1 - THREE.MathUtils.smoothstep(t, 0.1, 0.26) : 0;
              const sx = Math.cos(u * Math.PI * 2);
              const sy = Math.sin(u * Math.PI * 2);
              const nare = upper ? Math.exp(-(((t - 0.22) / 0.07) ** 2)) * Math.exp(-(((Math.abs(sx) - 0.56) / 0.2) ** 2)) * Math.max(0, sy) : 0;
              return out
                .copy(new THREE.Color('#c88d36'))
                .lerp(cereCol, cereBlend * 0.62)
                .lerp(darkCol, Math.pow(t, 2.0) * 0.72 + nare * 0.65);
            },
          ),
        );
      // Root the beak in the face over the nose and mouth so it stands clear of the skin.
      const beakRoot = (nasalTip(ev) ?? snoutOrigin.clone().add(headJoint)).clone().sub(headJoint);
      beakRoot.z -= 0.022 * ev.headSize;
      const beak = new THREE.Mesh(buildBeakJaw(true), coatMat);
      beak.name = 'species_beak_avian';
      beak.position.copy(beakRoot).add(new THREE.Vector3(0, -0.004 * ev.headSize, 0));
      headMod.add(beak);
      if (!externalJaw) {
        externalJaw = new THREE.Group();
        externalJaw.name = 'species_jaw';
        externalJaw.position.copy(ev.oralLandmarks.tmjPivot).sub(headJoint);
        headMod.add(externalJaw);
      }
      const lowerBeak = new THREE.Mesh(buildBeakJaw(false), coatMat);
      lowerBeak.name = 'species_jaw_mandible_beak';
      lowerBeak.position
        .copy(beakRoot)
        .add(new THREE.Vector3(0, -0.019 * ev.headSize, -0.002))
        .sub(externalJaw.position);
      externalJaw.add(lowerBeak);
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

  if (headParent) {
    buildSpeciesCrests({
      headParent,
      neckBone,
      ev,
      bodyPlan,
      activeSpecies,
      eyeMid,
      coatMat,
      skinCol,
      coatCol: pal.speciesPigment?.base ? new THREE.Color(pal.speciesPigment.base) : skinCol,
      bellyCol,
      darkCol,
      hornCol,
      hairCol,
      hasFringe: fringeCovers(resolveHairSlotIds(pal).bangs),
      mountedGroups,
      trackGeo,
    });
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
  const uprightTail = bodyPlan.lowerBody === 'biped' || digitigrade;
  const hanging = uprightTail && activeTail === 'equine-flowing';
  const plume = activeTail === 'canine-bushy' || activeTail === 'fox-brush' || activeTail === 'wolf-plume' || activeTail === 'dog-feather';
  const restDrape = [0.18, -0.48, -0.38, -0.22];
  const loweredDrape = [0.28, -0.42, -0.36, -0.22];
  if (hipsBone && activeTail !== 'none' && bodyPlan.lowerBody !== 'serpentine') {
    const hasTailBones = !!bonesByName.tail0;
    if (activeTail === 'lagomorph-fluffy') {
      const pomParent = bonesByName.tail0 ?? hipsBone;
      const pom = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.044, 16, 14)), coatMat);
      setUniformGeoColor(pom.geometry, bellyCol);
      pom.name = 'species_tail_lagomorph';
      enableMarks(pom, tailHosts.indexOf(activeTail) + 1);
      if (!hasTailBones) pom.position.copy(pelvisPosteriorLocal).add(new THREE.Vector3(0, 0.084, -0.044));
      else pom.position.set(0, 0, -0.02);
      pomParent.add(pom);
      mountedGroups.push(pom);
      tailSegments.push(pomParent);
    } else {
      const spec =
        activeTail === 'deer-flag'
          ? { segs: 1, len: 0.146, rBase: 0.023, rMid: 0.044, rTip: 0.003 }
          : activeTail === 'fox-brush'
            ? { segs: 4, len: 0.22, rBase: 0.026, rMid: 0.078, rTip: 0.006 }
            : activeTail === 'wolf-plume'
              ? { segs: 4, len: 0.15, rBase: 0.03, rMid: 0.055, rTip: 0.009 }
              : activeTail === 'dog-feather'
                ? { segs: 4, len: 0.09, rBase: 0.023, rMid: 0.034, rTip: 0.008 }
                : activeTail === 'shark-fin'
                  ? { segs: 5, len: 0.16, rBase: 0.07, rMid: 0.048, rTip: 0.012 }
                  : activeTail === 'raccoon-ringed'
                    ? { segs: 4, len: 0.14, rBase: 0.028, rMid: 0.055, rTip: 0.018 }
                    : activeTail === 'mouse-thin'
                      ? { segs: 4, len: 0.075, rBase: 0.008, rMid: 0.005, rTip: 0.002 }
                      : activeTail === 'rat-taper'
                        ? { segs: 4, len: 0.17, rBase: 0.014, rMid: 0.009, rTip: 0.003 }
                        : activeTail === 'canine-bushy'
                          ? { segs: 4, len: 0.13, rBase: 0.024, rMid: 0.058, rTip: 0.01 }
                          : activeTail === 'equine-flowing'
                            ? { segs: 4, len: 0.14, rBase: 0.018, rMid: 0.036, rTip: 0.02 }
                            : activeTail === 'draconic-ridged' || activeTail === 'reptilian-thick'
                              ? { segs: 5, len: 0.135, rBase: 0.044, rMid: 0.026, rTip: 0.006 }
                              : activeTail === 'avian-fan'
                                ? { segs: 2, len: 0.11, rBase: 0.024, rMid: 0.058, rTip: 0.046 }
                                : { segs: 4, len: 0.115, rBase: 0.014, rMid: 0.012, rTip: 0.007 };

      const tailCoat = ['deer-flag', 'fox-brush', 'wolf-plume', 'cat-tabby', 'dog-feather'].includes(activeTail)
        ? naturalCoat(activeTail.split('-')[0]!)
        : null;
      const section = (t: number, ang: number) => {
        // Match derivatives at the fullest ring and round the distal cap.
        const arc = t < 0.45 ? t / 0.45 : (1 - t) / 0.55;
        const r = tailCoat
          ? THREE.MathUtils.lerp(t < 0.45 ? spec.rBase : spec.rTip, spec.rMid, Math.sin(arc * Math.PI * 0.5)) * Math.sqrt(Math.min(1, (1 - t) * 26))
          : THREE.MathUtils.lerp(t < 0.45 ? spec.rBase : spec.rTip, spec.rMid, arc);
        const end = THREE.MathUtils.smoothstep(t, 0.71, 0.88) * (1 - THREE.MathUtils.smoothstep(t, 0.88, 1));
        const x = Math.cos(ang),
          y = Math.sin(ang);
        if (hanging) {
          const spread = Math.sin(Math.PI * t) ** 2;
          const lock = 1 + 0.065 * Math.cos(ang * 8 + t * 2.4);
          const width = (spec.rBase + 0.025 * Math.sin(Math.PI * t * 0.81)) * Math.sqrt(Math.min(1, (1 - t) * 9 + 0.09));
          return new THREE.Vector3(x * width * lock * (1 + 0.2 * spread), y * width * lock * 0.82, 0);
        }
        if (activeTail === 'shark-fin') {
          const lobe = end * y ** 3;
          return new THREE.Vector3(x * r, y * r + lobe * (y > 0 ? 0.155 : 0.098), -Math.abs(lobe) * 0.075);
        }
        if (activeTail === 'bovine-tuft') return new THREE.Vector3(x * (r + end * 0.021), y * (r + end * 0.027), 0);
        if (activeTail === 'spade' || activeTail === 'barbed') {
          const fin = activeTail === 'spade' ? end : Math.max(0, 1 - Math.abs(t - 0.82) * 12);
          const span = x * (r + 0.04 * fin);
          return new THREE.Vector3(span * 0.8 - y * r * 0.6, span * 0.6 + y * r * 0.8, Math.abs(x) * 0.03 * fin);
        }
        const fan = activeTail === 'avian-fan';
        const ridge = (activeTail === 'draconic-ridged' || activeTail === 'reptilian-thick') && Math.sin(ang) > 0.72 ? 1.28 : 1;
        // Furred plumes break into clumps that twist down the tail, so the
        // outline reads as hair rather than a smooth sleeve.
        const clump = plume
          ? 1 + 0.11 * THREE.MathUtils.smoothstep(t, 0.06, 0.3) * (0.5 + 0.5 * Math.cos(ang * 9 + t * 11 + Math.sin(t * 23) * 1.4)) ** 2
          : 1;
        return new THREE.Vector3(Math.cos(ang) * r * clump * (fan ? 1.85 : 1), Math.sin(ang) * r * clump * (fan ? 0.3 : ridge), 0);
      };
      const tint = (t: number, u: number, out: THREE.Color) => {
        if (tailCoat) {
          const under = Math.max(0, -Math.sin(u * 2 * Math.PI));
          const stripe = activeTail === 'cat-tabby' ? THREE.MathUtils.smoothstep(Math.sin(14 * Math.PI * t), -0.05, 0.62) * 0.7 : 0;
          const white = activeTail === 'fox-brush' ? THREE.MathUtils.smoothstep(t, 0.67, 0.74) : activeTail === 'deer-flag' ? under : 0.35 * under;
          return out.copy(tailCoat).lerp(hornCol, stripe).lerp(bellyCol, white);
        }
        if (activeTail === 'raccoon-ringed')
          return out.copy(bellyCol).lerp(hornCol, THREE.MathUtils.smoothstep(Math.cos(t * Math.PI * 10), -0.48, 0.48));
        if (activeTail === 'shark-fin') return out.set('#47738e').lerp(bellyCol, Math.max(0, -Math.sin(u * Math.PI * 2)));
        if (activeTail === 'mouse-thin' || activeTail === 'rat-taper') return out.copy(pinkInnerCol).lerp(shadeCol, 0.45);
        if (activeTail === 'bovine-tuft') return out.copy(skinCol).lerp(hairCol, THREE.MathUtils.smoothstep(t, 0.68, 0.79));
        if (activeTail === 'barbed' || activeTail === 'spade') return out.copy(hornCol).lerp(pinkInnerCol, t ** 6);
        if (activeTail === 'equine-flowing') return out.copy(hairCol).lerp(darkCol, t * 0.25);
        if (activeTail === 'canine-bushy' && t > 0.72) return out.copy(skinCol).lerp(bellyCol, (t - 0.72) / 0.28);
        return out.copy(skinCol).lerp(bellyCol, (1 - Math.sin(u * Math.PI * 2)) * 0.225);
      };
      const chain = Array.from({ length: spec.segs }, (_, i) => bonesByName[`tail${i}`]);
      if (chain.every((bone): bone is THREE.Bone => !!bone && opts.skeleton.bones.includes(bone))) {
        tailSegments.push(...chain);
        // Follow the actual joint spacing. Only the final span extends beyond the last pivot.
        mountChain('species_tail_mesh_0', chain, new THREE.Vector3(0, 0, -spec.len), section, tint, tailHosts.indexOf(activeTail) + 1);
      } else {
        // Imported or partial skeletons can lack extension bones.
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
                const v = section((s + t) / spec.segs, u * Math.PI * 2);
                return [v.x, v.y, -t * spec.len];
              },
              (t, u, out) => tint((s + t) / spec.segs, u, out),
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
  }

  // One skin per chain. Adjacent rings share vertices even at full flexion.
  // Centers and weights use the same bone parameter, independent of segment length.
  function mountChain(
    name: string,
    chain: THREE.Bone[],
    tip: THREE.Vector3 | null,
    section: (t: number, angle: number, tangent: THREE.Vector3) => THREE.Vector3,
    tint: (t: number, u: number, out: THREE.Color) => THREE.Color,
    host: number,
    subdivisions = 12,
    radialSegments = 16,
  ) {
    const first = chain[0]!;
    const points = [new THREE.Vector3()];
    for (const bone of chain.slice(1)) points.push(points.at(-1)!.clone().add(bone.position));
    if (tip) points.push(points.at(-1)!.clone().add(tip));
    const curve = new THREE.CatmullRomCurve3(points);
    const segments = points.length - 1;
    const geometry = trackGeo(
      buildLoft(
        segments * subdivisions,
        radialSegments,
        (t, u) => {
          const center = curve.getPoint(t);
          center.add(section(t, u * Math.PI * 2, curve.getTangent(t)));
          return [center.x, center.y, center.z];
        },
        tint,
      ),
    );
    const ids = chain.map((bone) => opts.skeleton.bones.indexOf(bone));
    const brush = name === 'species_tail_mesh_0' && hanging;
    const uv = geometry.getAttribute('uv');
    const indices = new THREE.Uint16BufferAttribute(new Uint16Array(uv.count * 4), 4);
    const weights = new THREE.Float32BufferAttribute(new Float32Array(uv.count * 4), 4);
    for (let i = 0; i < uv.count; i++) {
      const joint = uv.getY(i) * segments - 0.5;
      if (brush) {
        // A quadratic basis shares a bend across adjacent joints instead
        // of leaving four straight lengths joined by sharp kinks.
        const centre = THREE.MathUtils.clamp(Math.round(joint), 0, ids.length - 1);
        const d = joint - centre;
        const previous = 0.5 * (0.5 - d) ** 2;
        const next = 0.5 * (0.5 + d) ** 2;
        indices.setXYZ(i, ids[Math.max(0, centre - 1)]!, ids[centre]!, ids[Math.min(ids.length - 1, centre + 1)]!);
        weights.setXYZ(i, previous, 1 - previous - next, next);
        continue;
      }
      const pos = THREE.MathUtils.clamp(joint, 0, chain.length - 1);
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
    enableMarks(mesh, host);
    mesh.frustumCulled = false;
    mountedGroups.push(mesh);
    return mesh;
  }

  if (chestBone && speciesCaps.dorsalFin) {
    const fin = trackGeo(
      buildLoft(
        22,
        14,
        (t, u) => {
          const a = u * Math.PI * 2;
          const r = (1 - t) ** 0.84;
          return [
            0.029 * Math.cos(a) * r * ev.scaleXZ,
            (0.025 - 0.09 * t * t + 0.124 * Math.sin(a) * r) * ev.scaleY,
            -(0.036 + 0.225 * t) * ev.scaleXZ,
          ];
        },
        (t, _u, out) => out.set('#47738e').lerp(hornCol, t * 0.62),
      ),
    );
    const dorsal = new THREE.Mesh(fin, coatMat);
    dorsal.name = 'species_shark_dorsal';
    chestBone.add(dorsal);
    mountedGroups.push(dorsal);
  }

  // ── 3. Articulated Wings (Harpy wing-arms OR Dragonkin/Avian dorsal wings) ──
  let mantleHeight: SpeciesModelController['mantleHeight'];
  const wingBonesL: THREE.Bone[] = [];
  const wingBonesR: THREE.Bone[] = [];
  const wingStyle = speciesCaps.wingStyle;
  const faeWing = wingStyle === 'moth' || wingStyle === 'pixie' || wingStyle === 'sylph';
  if (bodyPlan.wingPairs > 0) {
    const ivoryWing = new THREE.Color('#baa080');
    const angel = wingStyle === 'angel';
    const isFeatherWing = angel || bodyPlan.surfaceMedium === 'feathers' || wingStyle === 'feathered';
    for (let p = 0; p < bodyPlan.wingPairs; p++) {
      const suffix = p === 0 ? '' : `${p + 1}`;
      for (const side of ['L', 'R'] as const) {
        const chain = [0, 1, 2, 3].map((i) => bonesByName[`wing${side}${suffix}_${i}`]!);
        (side === 'L' ? wingBonesL : wingBonesR).push(...chain.slice(0, 3));
        if (faeWing && !isFeatherWing) {
          const moth = wingStyle === 'moth',
            air = wingStyle === 'sylph';
          const dark = new THREE.Color(moth ? '#341b49' : air ? '#264878' : '#095663');
          const mid = new THREE.Color(moth ? '#bc5177' : air ? '#a3d5ec' : '#45dbc1');
          const light = new THREE.Color(moth ? '#ffcd7d' : air ? '#f0f5ff' : '#dcffa9');
          const lower = p > 0;
          // Each vane closes around a thin curved membrane. A second pair
          // opens below the first from its own articulated dorsal root.
          mountChain(
            'species_wing_' + side + suffix + '_0',
            chain,
            null,
            (t, a) => {
              const across = Math.sin(a);
              const env = Math.sin(Math.PI * t) ** (moth ? 0.6 : 0.72);
              const lobes = air
                ? 1 - 0.38 * Math.max(0, -across) * Math.abs(Math.cos(6 * Math.PI * t))
                : moth
                  ? 0.93 + 0.07 * Math.cos(10 * Math.PI * t)
                  : 1;
              const width = env * (moth ? 0.18 : air ? 0.135 : 0.072) * lobes;
              const rise = lower ? -0.31 * t : (air ? 0.18 : moth ? 0.14 : 0.21) * t;
              return new THREE.Vector3(0, rise + across * width, env * (Math.cos(a) * 0.006 + 0.019 * across ** 2));
            },
            (t, u, out) => {
              const w = Math.sin(2 * Math.PI * u);
              const vein = Math.max(0, Math.cos((t - 0.18 * w * w) * Math.PI * (moth ? 12 : 18))) ** 12;
              const edge = THREE.MathUtils.smoothstep(Math.abs(w), 0.74, 1);
              const spot = Math.hypot((t - 0.68) * 8, (w - 0.06) * 1.9);
              out
                .copy(dark)
                .lerp(mid, 0.34 + 0.62 * t)
                .lerp(light, 0.32 * vein + 0.48 * edge)
                .lerp(dark, (moth ? 0.15 : 0.42) * Math.exp(-w * w * 60));
              if (moth)
                out
                  .lerp(dark, edge)
                  .lerp(light, 1 - THREE.MathUtils.smoothstep(spot, 0.78, 1.05))
                  .lerp(dark, 1 - THREE.MathUtils.smoothstep(spot, 0.3, 0.6));
              return out;
            },
            (moth ? 100 : air ? 120 : 140) + 2 * p + Number(side === 'R'),
            20,
          );
          continue;
        }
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
            if (angel) return out.set('#fff9e8').lerp(ivoryWing, edge * (0.32 + 0.54 * Math.pow(Math.abs(Math.cos(t * Math.PI * 12)), 6)));
            if (isFeatherWing) return out.copy(hairCol).lerp(bellyCol, edge * 0.58 + t * 0.16);
            if (wingStyle === 'bat') return out.copy(hornCol).lerp(hairCol, edge * 0.64);
            if (['demon', 'succubus', 'incubus'].includes(activeSpecies)) {
              const rib = Math.abs(Math.sin(t * Math.PI * 4));
              return out.copy(hornCol).lerp(pinkInnerCol, (0.24 + edge * 0.48) * rib);
            }
            return out.copy(darkCol).lerp(shadeCol, edge * 0.55 + 0.16 * Math.abs(Math.sin(t * Math.PI * 4)));
          },
          (isFeatherWing ? 160 : 180) + 2 * p + Number(side === 'R'),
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
            if (angel) {
              // Taper the mantle below the shoulder roots into a fan.
              const span = Math.sin(arcAng);
              const fan = Math.cos(arcAng) < 0 ? (1 - span * span) * (0.079 + 0.011 * Math.cos(15 * span)) : 0;
              return [span * r * 1.25, 0.095 - t * (0.095 + fan), -0.035 + Math.cos(arcAng) * r * 0.72];
            }
            return [Math.sin(arcAng) * r * 1.25, 0.095 - t * 0.11, -0.035 + Math.cos(arcAng) * r * 0.72];
          },
          (_t, u, out) => (angel ? out.set('#fff4d4') : out.copy(hairCol).lerp(bellyCol, 0.35 * (0.5 + 0.5 * Math.sin(u * Math.PI * 4)))),
        ),
      );
      const ruff = new THREE.Mesh(ruffGeo, coatMat);
      ruff.name = 'species_harpy_plumage_ruff';
      chestBone.add(ruff);
      mountedGroups.push(ruff);
      mantleHeight = stageSupport([ruff]).lowestY;
    }
  }

  // ── 4. Extra Arms (`armPairs >= 2` -> Arachne / Multi-limb) ──
  let gestureWeight = 0;
  let wingWeight: number | undefined;
  const animatedLimbBones: { bone: THREE.Bone; role: string; index: number; side?: number }[] = [];
  if (bodyPlan.armPairs >= 2) {
    for (let p = 1; p < bodyPlan.armPairs; p++) {
      const idx = p + 1;
      for (const side of ['L', 'R'] as const) {
        const sgn = side === 'L' ? 1 : -1;
        for (const seg of ['upper', 'fore', 'hand'] as const) {
          const b = bonesByName[`extraArm${side}${idx}_${seg}`];
          if (!b) continue;
          const role = seg === 'upper' ? 'extraArmUpper' : seg === 'fore' ? 'extraArmFore' : 'extraArmHand';
          animatedLimbBones.push({ bone: b, role, index: idx, side: sgn });
          const end =
            seg === 'hand'
              ? new THREE.Vector3(0, -0.102 * ev.scaleY, 0.01)
              : bonesByName['extraArm' + side + idx + (seg === 'upper' ? '_fore' : '_hand')]!.position;
          contactCores.push({
            id: (sgn > 0 ? 'left ' : 'right ') + (seg === 'upper' ? 'upper arm' : seg === 'fore' ? 'forearm' : 'palm') + ' ' + idx,
            bone: b,
            end,
            radius: (seg === 'upper' ? 0.032 : 0.022) * ev.scaleXZ,
          });
          const armGeo = trackGeo(secondaryArmGeometry(seg, b, sgn, ev.scaleXZ, ev.scaleY, skinCol));
          const mesh = new THREE.Mesh(armGeo, coatMat);
          mesh.name = `species_extra_arm_${side}${idx}_${seg}`;
          b.add(mesh);
          mountedGroups.push(mesh);
        }
      }
    }
  }

  // ── 5. Lower-Body Monster Topologies ──
  // Start replacement surfaces inside the pelvis, expanding below the fitted
  // waistband. Use hip-local drop so different chain lengths share the same fit.
  const hipSection = (drop: number, rx: number, rz: number) => {
    const blend =
      bodyPlan.lowerBody === 'aquatic-fin' ? THREE.MathUtils.smoothstep(drop, 0.047, 0.136) : THREE.MathUtils.smoothstep(drop, 0.069, 0.167);
    return [THREE.MathUtils.lerp(0.116 * ev.scaleXZ, rx, blend), THREE.MathUtils.lerp(0.061 * ev.scaleXZ, rz, blend)] as const;
  };
  if (bodyPlan.lowerBody === 'quadruped' && hipsBone) {
    // Centaur equine barrel + croup + 4 articulated legs
    // The upper body retains its own skin. Explicit coat choices arrive
    // already resolved in the palette, including Match Skin Tone.
    const horseCoat = centaurCoatColor(pal);
    const points = horseCoat.clone().lerp(new THREE.Color('#251917'), 0.78);
    const undercoat = horseCoat.clone().lerp(new THREE.Color('#f3d5b6'), 0.3);
    const trunkMat = trackMat(coatMat.clone());
    const legMat = trackMat(coatMat.clone());
    if (bodyPlan.surfaceMedium === 'fur') {
      trunkMat.roughness = legMat.roughness = 0.87;
      finishEquineCoat(trunkMat, false);
      finishEquineCoat(legMat, true);
    }
    const barrelStation = (row: number) => {
      const i = row * 36;
      return i <= 14 ? i / 20 : 0.7 + 0.3 * Math.sin((((i - 14) / 22) * Math.PI) / 2);
    };
    const barrelGeo = trackGeo(
      buildLoft(
        36,
        36,
        (row, u) => {
          const ang = u * Math.PI * 2;
          // Keep the original shoulder stations. Sweep the last sections
          // around the croup so the rear face gets enough samples.
          const t = barrelStation(row);
          const swell = Math.pow(Math.max(0, Math.sin(t * Math.PI)), 0.36) * (1.18 - 0.15 * Math.cos(t * Math.PI * 4));
          const rx = 0.16 * swell;
          const ry = 0.185 * swell;
          const yOff = -0.105 + 0.055 * Math.sin(t * Math.PI) - 0.025 * Math.pow(t, 2);
          const shoulder = 1 - THREE.MathUtils.smoothstep(t, 0.11, 0.38);
          const y = yOff + Math.sin(ang) * ry;
          const neck = shoulder * THREE.MathUtils.smoothstep(y, -0.19, 0.03);
          const z = 0.176 - t * 0.926 - 0.051 * neck;
          const blend = THREE.MathUtils.smoothstep(t, 0.61, 0.78);
          const q = Math.max(0, (t - 0.7) / 0.3);
          const arc = Math.sqrt(Math.max(0, 1 - q * q));
          const x = Math.cos(ang) * THREE.MathUtils.lerp(rx * (1 - 0.17 * neck), hipRadius * arc, blend);
          // Paired gluteal masses above, descending hamstrings below.
          // Leave a narrow, shallow midline under the tail.
          const { muscle, seat, tuck } = hipRelief(x);
          const vertical = Math.sin(ang) * arc;
          const hipY =
            -0.077 - 0.035 * q + vertical * (0.222 + 0.019 * muscle) + 0.022 * Math.min(0, vertical) * muscle + 0.014 * Math.max(0, vertical) * q;
          const contour = THREE.MathUtils.smoothstep(t, 0.77, 0.98) * (1 - THREE.MathUtils.smoothstep(vertical, 0.18, 0.86));
          // Roll the underside up between the thighs. Extend each outer
          // mass towards its leg, clear of the central attachment surface.
          const lower = THREE.MathUtils.smoothstep(-hipY, 0.19, 0.32) * THREE.MathUtils.smoothstep(t, 0.7, 0.9);
          return [
            x,
            THREE.MathUtils.lerp(y - shoulder * 0.057, hipY, blend) + lower * (0.056 * tuck - 0.006 * muscle),
            z - seat * contour + lower * (0.022 * tuck - 0.023 * muscle),
          ];
        },
        (row, u, out) => {
          const t = barrelStation(row);
          const ventral = Math.max(0, -Math.sin(u * Math.PI * 2));
          return out
            .copy(horseCoat)
            .lerp(undercoat, ventral ** 3 * 0.46)
            .lerp(points, 0.13 * t + 0.18 * Math.max(0, Math.sin(u * Math.PI * 2)) ** 5);
        },
      ),
    );
    sculptCroup(barrelGeo);
    // Grade the flanks into a darker crease below the tail. Use rest
    // coordinates so both the skinned coat and attached surfaces share it.
    const coatPosition = barrelGeo.getAttribute('position');
    const coatColors = barrelGeo.getAttribute('color');
    const uv = barrelGeo.getAttribute('uv');
    for (let i = 0; i < coatPosition.count; i++) {
      uv.setY(i, barrelStation(uv.getY(i)));
      const x = Math.abs(coatPosition.getX(i));
      const y = coatPosition.getY(i);
      const rear = THREE.MathUtils.smoothstep(-coatPosition.getZ(i), 0.49, 0.69);
      const medial = (1 - THREE.MathUtils.smoothstep(x, 0.012, 0.115)) * (1 - THREE.MathUtils.smoothstep(y, -0.105, 0.035));
      const innerThigh = THREE.MathUtils.smoothstep(-y, 0.17, 0.3) * (1 - THREE.MathUtils.smoothstep(x, 0.015, 0.082));
      const shade = 1 + rear * (0.11 - 0.46 * medial - 0.18 * innerThigh);
      coatColors.setXYZ(i, coatColors.getX(i) * shade, coatColors.getY(i) * shade, coatColors.getZ(i) * shade);
    }
    contactCores.push({
      id: 'equine trunk',
      bone: hipsBone,
      start: new THREE.Vector3(0, -0.106, 0),
      end: new THREE.Vector3(0, -0.1, -0.574),
      radius: 0.18,
    });
    const taurS0 = bonesByName.taurSpine0;
    const taurS1 = bonesByName.taurSpine1;
    let barrel: THREE.Mesh;
    if (taurS0 && taurS1 && opts.skeleton.bones.includes(hipsBone) && opts.skeleton.bones.includes(taurS0) && opts.skeleton.bones.includes(taurS1)) {
      const bIds = [opts.skeleton.bones.indexOf(hipsBone), opts.skeleton.bones.indexOf(taurS0), opts.skeleton.bones.indexOf(taurS1)] as const;
      const uvAttr = barrelGeo.getAttribute('uv');
      const bIdx = new THREE.Uint16BufferAttribute(new Uint16Array(uvAttr.count * 4), 4);
      const bW = new THREE.Float32BufferAttribute(new Float32Array(uvAttr.count * 4), 4);
      for (let i = 0; i < uvAttr.count; i++) {
        const t = uvAttr.getY(i);
        const s = THREE.MathUtils.clamp(t * 2, 0, 2);
        const lo = Math.min(1, Math.floor(s));
        const f = THREE.MathUtils.smoothstep(s - lo, 0, 1);
        bIdx.setXY(i, bIds[lo]!, bIds[lo + 1]!);
        bW.setXY(i, 1 - f, f);
      }
      barrelGeo.setAttribute('skinIndex', bIdx);
      barrelGeo.setAttribute('skinWeight', bW);
      const skinnedBarrel = new THREE.SkinnedMesh(barrelGeo, trunkMat);
      skinnedBarrel.name = 'species_centaur_equine_barrel';
      hipsBone.add(skinnedBarrel);
      skinnedBarrel.bind(opts.skeleton, hipsBone.matrixWorld);
      barrel = skinnedBarrel;
    } else {
      barrel = new THREE.Mesh(barrelGeo, trunkMat);
      barrel.name = 'species_centaur_equine_barrel';
      hipsBone.add(barrel);
    }
    mountedGroups.push(barrel);

    // Smooth hip-to-equine junction collar
    const collarGeo = trackGeo(
      buildLoft(
        10,
        20,
        (t, u) => {
          const ang = u * Math.PI * 2;
          const drop = 0.046 + t * 0.172;
          const [rx, rz] = hipSection(drop, 0.184, 0.142);
          const join = 0.013 * Math.sin(t * Math.PI);
          return [Math.cos(ang) * (rx + join), -drop, -0.04 * t * t + Math.sin(ang) * (rz + join)];
        },
        (t, _u, out) => out.copy(skinCol).lerp(horseCoat, THREE.MathUtils.smoothstep(t, 0, 0.36)),
      ),
    );
    const collar = new THREE.Mesh(collarGeo, legMat);
    collar.name = 'species_centaur_waist_collar';
    hipsBone.add(collar);
    mountedGroups.push(collar);

    const hoofMat = trackMat(new THREE.MeshStandardMaterial({ color: '#262226', roughness: 0.28 }));
    for (const [idx, tag] of ['FL', 'FR', 'BL', 'BR'].entries()) {
      for (const [seg, next, rA, rB] of [
        ['upper', 'lower', upperLegRadius(0), 0.044],
        ['lower', 'fetlock', 0.044, 0.028],
        ['fetlock', 'hoof', 0.028, 0.032],
      ] as const) {
        const b = bonesByName[`taur${tag}_${seg}`];
        if (!b) continue;
        if (seg === 'upper') animatedLimbBones.push({ bone: b, role: 'taurUpper', index: idx });
        const delta = bonesByName[`taur${tag}_${next}`]!.position;
        contactCores.push({ id: 'equine leg ' + (idx + 1) + ' · ' + seg, bone: b, end: delta, radius: (rA + rB) * 0.5 });
        const hindThigh = idx >= 2 && seg === 'upper';
        const legGeo = trackGeo(
          buildLoft(
            18,
            hindThigh ? 36 : 16,
            (row, u) => {
              const ang = u * Math.PI * 2;
              // A folded limb exposes the proximal face of each section.
              // Round that end about its joint, retaining the distal socket.
              const t = (row * 18 - 6) / 12;
              if (hindThigh) {
                // Carry the quarter down to the stifle, tapering back into
                // the original joint so the hock and hoof tracks stay fixed.
                const envelope = t < 0 ? Math.cos(t * Math.PI) : 1 - THREE.MathUtils.smoothstep(t, 0.12, 0.88);
                const r = t < 0 ? rA * envelope : upperLegRadius(t);
                const y = t < 0 ? -Math.sin(t * Math.PI) * 0.15 : t * delta.y;
                const side = Math.cos(ang),
                  fore = Math.sin(ang);
                const outside = side * Math.sign(b.position.x);
                const width = r + (0.005 + 0.007 * outside * (1 - THREE.MathUtils.smoothstep(t, 0.08, 0.45))) * envelope;
                const hamstring = THREE.MathUtils.smoothstep(t, -0.25, 0.38) * Math.max(0, -fore);
                const depth = r * legDepth + (0.047 - 0.025 * fore + 0.028 * hamstring) * envelope;
                // The medial surface flattens against the pelvis. Reserve
                // space between the two thigh roots as the legs swing back.
                const medial = THREE.MathUtils.smoothstep(-outside, 0, 0.64);
                const pelvic = THREE.MathUtils.smoothstep(t, -0.42, -0.08) * (1 - THREE.MathUtils.smoothstep(t, 0.41, 0.74));
                const caudal = THREE.MathUtils.smoothstep(-fore, -0.03, 0.48);
                const innerWidth = width * (1 - (0.05 + 0.335 * caudal) * medial * pelvic);
                return [delta.x * Math.max(0, t) + side * innerWidth, y, delta.z * Math.max(0, t) + fore * depth - 0.012 * envelope];
              }
              if (t < 0) {
                const angle = t * Math.PI;
                const radius = rA * Math.cos(angle);
                return [Math.cos(ang) * radius, -Math.sin(angle) * rA, Math.sin(ang) * radius * legDepth];
              }
              const r = seg === 'upper' ? upperLegRadius(t) : THREE.MathUtils.lerp(rA, rB, t) - 0.006 * Math.sin(Math.PI * t);
              return [delta.x * t + Math.cos(ang) * r, t * delta.y, delta.z * t + Math.sin(ang) * r * legDepth];
            },
            (t, u, out) => {
              const shade = seg === 'upper' ? 0.28 * t : seg === 'lower' ? 0.28 + 0.65 * t : 0.93;
              out.copy(horseCoat).lerp(points, shade);
              if (hindThigh) {
                const inside = Math.max(0, -Math.cos(u * Math.PI * 2) * Math.sign(b.position.x));
                out.multiplyScalar(1 - 0.3 * inside ** 2 * Math.sin(t * Math.PI));
              }
              return out;
            },
          ),
        );
        if (hindThigh) sculptHindThigh(legGeo, Math.sign(b.position.x));
        const legMesh = new THREE.Mesh(legGeo, legMat);
        if (hindThigh) hindquarters.push(hindquarterDriver(barrel, legMesh, b, bonesByName[`taur${tag}_lower`]!));
        legMesh.name = `species_centaur_leg_${tag}_${seg}`;
        b.add(legMesh);
        mountedGroups.push(legMesh);
      }
      const hoofBone = bonesByName[`taur${tag}_hoof`];
      if (hoofBone) {
        const hoofMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.034, 0.044, 0.064, 14)), hoofMat);
        hoofMesh.name = `species_centaur_hoof_${tag}`;
        hoofMesh.position.set(0, -0.025, 0.01);
        contactCores.push({ id: 'hoof ' + (idx + 1), bone: hoofBone, end: hoofMesh.position, radius: 0.038 });
        hoofBone.add(hoofMesh);
        mountedGroups.push(hoofMesh);
        supports.push(stageSupport([hoofMesh]));
        const pastern = bonesByName['taur' + tag + '_fetlock']!;
        walking.push({
          upper: bonesByName['taur' + tag + '_upper']!,
          lower: bonesByName['taur' + tag + '_lower']!,
          end: pastern,
          sole: hoofBone.position
            .clone()
            .add(hoofMesh.position)
            .setY(hoofBone.position.y + hoofMesh.position.y - hoofMesh.geometry.parameters.height / 2),
          phase: idx === 0 || idx === 3 ? 0 : Math.PI,
          pole: new THREE.Vector3(0, 0, idx < 2 ? 1 : -1),
        });
      }
    }
  } else if (bodyPlan.lowerBody === 'serpentine' && hipsBone) {
    const chain = Array.from({ length: 8 }, (_, i) => bonesByName[`coil${i}`]!);
    chain.forEach((bone, index) => animatedLimbBones.push({ bone, role: 'serpentineCoil', index }));
    const isUncensoredSerp = pal.dressState === 'uncensored' && !speciesCaps.skeletal;
    // Sample ONLY hips-bone torso vertices around exact serpCutY (excludes hanging arms/wrists!).
    const waistBins = 32;
    const waistSum = new Float32Array(waistBins);
    const waistR = new Float32Array(waistBins);
    const waistHits = new Uint16Array(waistBins);
    let waistCx = 0;
    let waistCz = 0;
    if (isUncensoredSerp) {
      const hx = restWorldPositions[0]?.x ?? 0;
      const hy = restWorldPositions[0]?.y ?? 0.92;
      const hz = restWorldPositions[0]?.z ?? 0;
      const serpCutY = hy - 0.045 * ev.scaleY;
      const loY = serpCutY - 0.008 * ev.scaleY;
      const hiY = serpCutY + 0.025 * ev.scaleY;
      const hipsIdx = opts.skeleton.bones.indexOf(hipsBone);
      const tPos = opts.torsoGeometry?.getAttribute('position');
      const tIdx = opts.torsoGeometry?.getAttribute('skinIndex');
      const sliceVerts: Array<[number, number]> = [];
      if (tPos && tIdx && hipsIdx >= 0) {
        const seen = new Set<number>();
        const idxArr = opts.torsoGeometry?.getIndex()?.array;
        const count = idxArr ? idxArr.length : tPos.count;
        for (let j = 0; j < count; j++) {
          const vi = idxArr ? idxArr[j]! : j;
          if (seen.has(vi)) continue;
          seen.add(vi);
          const domBone = tIdx.getX(vi);
          if (domBone !== 0 && domBone !== hipsIdx) continue;
          const vy = tPos.getY(vi);
          if (vy < loY || vy > hiY) continue;
          const dx = tPos.getX(vi) - hx;
          const dz = tPos.getZ(vi) - hz;
          if (!Number.isFinite(dx + dz)) continue;
          sliceVerts.push([dx, dz]);
        }
      }
      if (sliceVerts.length >= 6) {
        for (const [dx, dz] of sliceVerts) {
          waistCx += dx;
          waistCz += dz;
        }
        waistCx /= sliceVerts.length;
        waistCz /= sliceVerts.length;
      }
      for (const [dx, dz] of sliceVerts) {
        const cx = dx - waistCx;
        const cz = dz - waistCz;
        const r = Math.hypot(cx, cz);
        if (r < 0.04 * ev.scaleXZ || r > 0.24 * ev.scaleXZ) continue;
        let ang = Math.atan2(cz, cx);
        if (ang < 0) ang += Math.PI * 2;
        const bin = Math.min(waistBins - 1, Math.floor((ang / (Math.PI * 2)) * waistBins));
        waistSum[bin] = waistSum[bin]! + r;
        waistHits[bin]!++;
      }
      for (let i = 0; i < waistBins; i++) {
        if (waistHits[i]!) {
          waistR[i] = waistSum[i]! / waistHits[i]!;
        } else {
          const a = ((i + 0.5) / waistBins) * Math.PI * 2;
          waistR[i] = Math.hypot(0.142 * ev.scaleXZ * Math.cos(a), 0.1 * ev.scaleXZ * Math.sin(a));
        }
      }
      // Two passes of circular smoothing for a silky, spike-free hip collar.
      const tmp = new Float32Array(waistBins);
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < waistBins; i++) {
          tmp[i] = waistR[(i - 1 + waistBins) % waistBins]! * 0.25 + waistR[i]! * 0.5 + waistR[(i + 1) % waistBins]! * 0.25;
        }
        waistR.set(tmp);
      }
    }
    const sampleWaistR = (ang: number) => {
      let a = ang % (Math.PI * 2);
      if (a < 0) a += Math.PI * 2;
      const f = (a / (Math.PI * 2)) * waistBins;
      const i0 = Math.floor(f) % waistBins;
      const i1 = (i0 + 1) % waistBins;
      return THREE.MathUtils.lerp(waistR[i0]!, waistR[i1]!, f - Math.floor(f));
    };
    const coilTip = new THREE.Vector3(0, -0.01 * ev.scaleY, -0.26);
    const coilRadius = (t: number) => 0.17 * (1 - 0.98 * Math.pow(t, 1.45));
    chainCores('coil', chain, coilTip, coilRadius);
    const coil = mountChain(
      'species_lamia_coil_0',
      chain,
      coilTip,
      (t, ang, tangent) => {
        const r = coilRadius(t);
        const drop = -chain[0]!.position.y - chain[1]!.position.y * 8 * t;
        const [rx, rz] = hipSection(drop, r, r);
        const baseX = Math.cos(ang) * rx;
        const baseY = -tangent.z * Math.sin(ang) * rz;
        const baseZ = tangent.y * Math.sin(ang) * rz;
        if (isUncensoredSerp && t < 0.16) {
          // Match mountChain winding (dirZ = -sin(ang)). No liftY: coil0 already sits at hips.y + 0.02 inside torso,
          // and t ≈ 0.028 lands right at serpCutY = hips.y - 0.045 for a dead-flush seam!
          const dirX = Math.cos(ang);
          const dirZ = -Math.sin(ang);
          const wr = sampleWaistR(Math.atan2(dirZ, dirX));
          if (t < 0.028) {
            const k = THREE.MathUtils.smoothstep(t, 0, 0.028);
            const rScale = THREE.MathUtils.lerp(0.86, 1.002, k);
            return new THREE.Vector3(waistCx + dirX * wr * rScale, 0, waistCz + dirZ * wr * rScale);
          }
          const blend = THREE.MathUtils.smoothstep(t, 0.028, 0.16);
          return new THREE.Vector3(
            THREE.MathUtils.lerp(waistCx + dirX * wr * 1.002, baseX, blend),
            THREE.MathUtils.lerp(0, baseY, blend),
            THREE.MathUtils.lerp(waistCz + dirZ * wr * 1.002, baseZ, blend),
          );
        }
        return new THREE.Vector3(baseX, baseY, baseZ);
      },
      (t, u, out) => {
        const ventralFade = isUncensoredSerp ? THREE.MathUtils.smoothstep(t, 0.07, 0.28) : 1;
        const ventral = Math.max(0, -Math.sin(u * Math.PI * 2)) * ventralFade;
        out
          .copy(shadeCol)
          .lerp(darkCol, 0.35 + 0.15 * Math.cos(t * Math.PI * 36))
          .lerp(bellyCol, ventral ** 3);
        if (isUncensoredSerp && t < 0.24) {
          const blend = THREE.MathUtils.smoothstep(t, 0.04, 0.24);
          out.setRGB(
            THREE.MathUtils.lerp(skinCol.r, out.r, blend),
            THREE.MathUtils.lerp(skinCol.g, out.g, blend),
            THREE.MathUtils.lerp(skinCol.b, out.b, blend),
          );
        }
        return out;
      },
      200,
      12,
      28,
    );
    if (isUncensoredSerp) {
      if (opts.createSkinCoilMaterial) {
        coil.material = trackMat(opts.createSkinCoilMaterial());
      } else {
        const coilMat = trackMat(coatMat.clone());
        coilMat.roughness = 0.66;
        coilMat.metalness = 0.0;
        coilMat.customProgramCacheKey = () => 'species_coat_lamia_matte_v1';
        coil.material = coilMat;
      }
    }
    const uv = coil.geometry.getAttribute('uv');
    for (let i = 0; i < 8; i++) supports.push(stageSupport([coil], (j) => Math.min(7, Math.floor(uv.getY(j) * 8)) === i));
  } else if (bodyPlan.lowerBody === 'arachnid' && hipsBone) {
    // Arachne glossy chitinous abdomen + waist carapace bridge + 8 3-segment spider legs
    const ab0 = bonesByName.abdomen0 ?? hipsBone;
    contactCores.push(
      { id: 'carapace', bone: hipsBone, start: new THREE.Vector3(0, -0.106, -0.04), end: new THREE.Vector3(0, -0.106, -0.27), radius: 0.17 },
      { id: 'arachnid abdomen', bone: ab0, start: new THREE.Vector3(0, 0.04, -0.1), end: new THREE.Vector3(0, 0.04, -0.3), radius: 0.19 },
    );
    // The leg pivots span both sides of the thorax. Flare behind the
    // waistband and rise to meet the front sockets before rounding under.
    const bridgeGeo = trackGeo(
      buildLoft(
        21,
        32,
        (t, u) => {
          const shoulder = THREE.MathUtils.smoothstep(t, 0.09, 0.49);
          // As the ring centre moves rearward, slide the side samples
          // forward along the ellipse to avoid long diagonal cells.
          const phi = u * Math.PI * 2;
          const drift = 0.46 * shoulder * (1 - THREE.MathUtils.smoothstep(t, 0.5, 1));
          const eccentricity = THREE.MathUtils.lerp(0.21, -0.065, shoulder);
          const ang = phi + Math.cos(phi) * drift + Math.sin(2 * phi) * eccentricity;
          const ca = Math.cos(ang),
            sa = Math.sin(ang);
          const arc = (Math.max(0, t - 0.49) * Math.PI) / 1.02;
          const rx = THREE.MathUtils.lerp(0.116 * ev.scaleXZ, 0.211, shoulder);
          const rz = THREE.MathUtils.lerp(0.061 * ev.scaleXZ, 0.287, shoulder);
          const z = -0.151 * shoulder + sa * rz * Math.cos(arc);
          const flank = THREE.MathUtils.smoothstep(-sa, -0.18, 0.52);
          const lift = (0.043 + 0.036 * flank) * Math.sin(Math.PI * THREE.MathUtils.clamp((t - 0.18) / 0.39, 0, 1));
          const drop = 0.035 + Math.min(t / 0.19, 1) * 0.05 + 0.044 * shoulder + 0.093 * Math.sin(arc);
          return [ca * rx * Math.cos(arc), lift - drop, z];
        },
        (t, _u, out) => out.copy(skinCol).lerp(darkCol, 0.6 * t),
      ),
    );
    const bridgeMesh = new THREE.Mesh(bridgeGeo, coatMat);
    bridgeMesh.name = 'species_arachne_waist_bridge';
    enableMarks(bridgeMesh, 230);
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
    enableMarks(abMesh, 231);
    ab0.add(abMesh);
    mountedGroups.push(abMesh);

    for (let leg = 0; leg < 8; leg++) {
      const pair = Math.floor(leg / 2);
      const fanYaw = (1.5 - pair) * 0.63;
      for (const [seg, next, rA, rB, rings] of [
        ['coxa', 'femur', 0.03, 0.023, 8],
        ['femur', 'tibia', 0.022, 0.014, 15],
        ['tibia', null, 0.013, 0.004, 15],
      ] as const) {
        const b = bonesByName[`spiderLeg${leg}_${seg}`];
        if (!b) continue;
        if (seg === 'coxa') animatedLimbBones.push({ bone: b, role: 'spiderCoxa', index: leg });
        // Follow the actual rest vector of each child rather than
        // duplicating the skeleton offsets in a parallel fan.
        const end = next
          ? bonesByName[`spiderLeg${leg}_${next}`]!.position
          : new THREE.Vector3((leg % 2 ? -1 : 1) * 0.06 * Math.cos(fanYaw), -0.34 * ev.scaleY, 0.05 * Math.sin(fanYaw)).multiplyScalar(1.02);
        contactCores.push({ id: 'spider leg ' + (leg + 1) + ' · ' + seg, bone: b, end, radius: (rA + rB) * 0.5 });
        const axis = end.clone().normalize();
        const xAxis = new THREE.Vector3().crossVectors(axis, new THREE.Vector3(0, 0, 1)).normalize();
        const yAxis = new THREE.Vector3().crossVectors(xAxis, axis);
        // Round the articulating ends. The shaft uses successively
        // shorter spans as it tapers to keep the terminal cells compact.
        const profile: [number, number][] = [];
        const root = seg === 'coxa' ? rA * 1.18 : rA;
        const tip = seg === 'coxa' ? rB * 1.24 : rB;
        for (let j = 0; j < 4; ++j) {
          const theta = (j * Math.PI) / 8;
          profile.push([-root * Math.cos(theta), root * Math.sin(theta)]);
        }
        for (let j = 0; j <= rings; ++j) {
          const t = (1 - (rB / rA) ** (j / rings)) / (1 - rB / rA);
          const r =
            THREE.MathUtils.lerp(rA, rB, t) +
            (root - rA) * (1 - THREE.MathUtils.smoothstep(t, 0, 0.26)) +
            (tip - rB) * THREE.MathUtils.smoothstep(t, 0.75, 1);
          profile.push([t * end.length(), r]);
        }
        if (next)
          for (let j = 1; j <= 4; ++j) {
            const theta = (j * Math.PI) / 8;
            profile.push([end.length() + tip * Math.sin(theta), tip * Math.cos(theta)]);
          }
        const segGeo = trackGeo(
          buildLoft(
            profile.length - 1,
            10,
            (t, u) => {
              const [axial, radius] = profile[Math.round(t * (profile.length - 1))]!;
              const ang = u * Math.PI * 2;
              const v = axis
                .clone()
                .multiplyScalar(axial)
                .addScaledVector(xAxis, Math.cos(ang) * radius)
                .addScaledVector(yAxis, Math.sin(ang) * radius);
              return [v.x, v.y, v.z];
            },
            (t, _u, out) => out.copy(darkCol).lerp(skinCol, 0.2 + 0.15 * (1 - t)),
          ),
        );
        const lMesh = new THREE.Mesh(segGeo, coatMat);
        lMesh.name = `species_arachne_leg_${leg}_${seg}`;
        enableMarks(lMesh, 240 + 3 * leg + (seg === 'coxa' ? 0 : seg === 'femur' ? 1 : 2));
        b.add(lMesh);
        mountedGroups.push(lMesh);
        if (seg === 'tibia') {
          supports.push(stageSupport([lMesh]));
          // The tip is the centre of the same terminal ring used by the loft.
          const upper = bonesByName['spiderLeg' + leg + '_coxa']!;
          const lower = bonesByName['spiderLeg' + leg + '_femur']!;
          walking.push({
            upper,
            lower,
            end: b,
            sole: end.clone(),
            phase: ((pair + leg) % 2) * Math.PI,
            pole: lower.position.clone().normalize(),
          });
        }
      }
    }
  } else if (bodyPlan.lowerBody === 'aquatic-fin' && hipsBone) {
    const chain = Array.from({ length: 5 }, (_, i) => bonesByName[`fin${i}`]!);
    chain.forEach((bone, index) => animatedLimbBones.push({ bone, role: 'aquaticFin', index }));
    // Keep the 60 x 16 loft and host ID. Existing surface marks refer to
    // its triangle order. The narrow peduncle spreads into two swept lobes.
    const finEdge = pal.speciesPigment ? new THREE.Color(pal.speciesPigment.accent) : bellyCol.clone().lerp(hairCol, 0.18);
    const finBack = shadeCol.clone().lerp(hairCol, 0.32);
    const finTip = new THREE.Vector3(0, -0.13 * ev.scaleY, -0.16);
    const finWidth = (t: number) => 0.046 + 0.12 * (1 - THREE.MathUtils.smoothstep(t, 0.09, 0.74));
    chainCores('fin', chain, finTip, (t) => finWidth(t) * ev.scaleXZ * 0.91);
    const edge = new THREE.Vector3(0.195 * ev.scaleXZ, -0.13 * ev.scaleY - 0.04, -0.21);
    contactCores.push({ id: 'tail fan', bone: chain.at(-1)!, start: edge.clone().setX(-edge.x), end: edge, radius: 0.038 });
    const fin = mountChain(
      'species_merfolk_fin_0',
      chain,
      finTip,
      (t, ang) => {
        const x = Math.cos(ang);
        const flare = THREE.MathUtils.smoothstep(t, 0.69, 0.98);
        const waist = finWidth(t);
        const thickness = THREE.MathUtils.lerp(waist * 0.74, 0.008, THREE.MathUtils.smoothstep(t, 0.7, 1));
        const inset = 0.036 * (1 - THREE.MathUtils.smoothstep(t, 0, 0.19));
        const drop = -chain[0]!.position.y - chain[1]!.position.y * 5 * t - inset;
        const [rx, rz] = hipSection(drop, waist * ev.scaleXZ, thickness * ev.scaleXZ);
        // The swept trailing edge follows the last segment in profile.
        // Keep the membrane thickness perpendicular to its centreline.
        const sweep = THREE.MathUtils.smoothstep(t, 0.82, 1) * (0.114 * x * x - 0.035);
        const tilt = 0.89 * THREE.MathUtils.smoothstep(t, 0.72, 0.91);
        const depth = Math.sin(ang) * rz;
        return new THREE.Vector3(
          x * (rx + 0.164 * flare * ev.scaleXZ),
          inset - sweep * Math.cos(tilt) - depth * Math.sin(tilt),
          depth * Math.cos(tilt) - sweep * Math.sin(tilt),
        );
      },
      (t, u, out) => {
        const a = u * Math.PI * 2;
        const flank = Math.abs(Math.cos(a));
        const ventral = 0.5 + 0.5 * Math.sin(a);
        const fan = THREE.MathUtils.smoothstep(t, 0.68, 0.96);
        const stripe = 0.5 + 0.5 * Math.cos(8 * a);
        const edge = THREE.MathUtils.smoothstep(t, 0.94, 1);
        out.copy(finBack).lerp(skinCol, 0.26 + 0.58 * ventral);
        out.lerp(bellyCol, 0.38 * ventral ** 4);
        out.lerp(finBack, 0.55 * fan);
        out.lerp(finEdge, (0.36 * stripe + 0.18 * flank) * fan + 0.38 * edge);
        return out.lerp(skinCol, 1 - THREE.MathUtils.smoothstep(t, 0, 0.14));
      },
      201,
    );
    const positions = fin.geometry.getAttribute('position');
    for (const left of [true, false]) supports.push(stageSupport([fin], (i) => positions.getX(i) < 0 === left));
  } else if (bodyPlan.lowerBody === 'cecaelia-tentacles' && hipsBone) {
    const deep = speciesCaps.tentacleStyle === 'abyssal';
    const monster = deep || speciesCaps.tentacleStyle === 'kraken';
    const ink = monster ? new THREE.Color(deep ? '#35235f' : '#0b535b').lerp(hairCol, 0.12) : shadeCol;
    const rim = monster ? new THREE.Color(deep ? '#73e5ee' : '#ffc078').lerp(bellyCol, 0.08) : bellyCol;
    const mid = monster ? new THREE.Color(deep ? '#906aca' : '#24a899').lerp(shadeCol, 0.08) : skinCol;
    // Start within the waistband. The skirt flares over the six roots below the hip sockets.
    const mantleGeo = trackGeo(
      buildLoft(
        20,
        48,
        (t, u) => {
          const a = u * Math.PI * 2;
          const flare = THREE.MathUtils.smoothstep(t, 0, 0.62);
          const lobe = Math.cos(6 * a);
          const fold = THREE.MathUtils.smoothstep(t, 0.62, 1);
          const rx = (0.112 + 0.094 * flare - 0.025 * fold) * ev.scaleXZ;
          const rz = (0.061 + 0.113 * flare - 0.028 * fold) * ev.scaleXZ;
          return [Math.cos(a) * rx, -0.056 - t * 0.16 - fold * lobe * 0.026, Math.sin(a) * rz];
        },
        (t, u, out) =>
          out
            .copy(monster ? ink : skinCol)
            .lerp(mid, 0.55 * t)
            .lerp(rim, Math.exp(-((t - 0.9) ** 2) * 540) * (0.6 + 0.25 * Math.cos(12 * Math.PI * u))),
      ),
    );
    contactCores.push({
      id: 'mantle',
      bone: hipsBone,
      start: new THREE.Vector3(0, -0.09, 0),
      end: new THREE.Vector3(0, -0.18, 0),
      radius: 0.155 * ev.scaleXZ,
    });
    const mantleMesh = new THREE.Mesh(mantleGeo, coatMat);
    mantleMesh.name = 'species_cecaelia_pelvic_mantle';
    enableMarks(mantleMesh, 232);
    hipsBone.add(mantleMesh);
    mountedGroups.push(mantleMesh);

    for (let tc = 0; tc < 6; tc++) {
      const azimuth = (tc * Math.PI) / 3;
      const chain = [0, 1, 2].map((i) => bonesByName['tentacle' + tc + '_' + i]!);
      const curl = azimuth + (deep ? 1.22 : 0.76);
      const tip = new THREE.Vector3(Math.cos(curl) * 0.224, -0.174 * ev.scaleY, Math.sin(curl) * 0.224);
      arms.push({ chain, tip, azimuth });
      chainCores('tentacle ' + (tc + 1), chain, tip, (t) => 0.077 - 0.063 * t);
      // Use a perpendicular section around the changing centreline. Each pair of
      // raised cups is part of the skinned surface, including under tight bends.
      const down = new THREE.Vector3(0, -1, 0);
      const cups = (t: number, angle: number) => {
        const band = Math.sin(10 * Math.PI * t) ** 6;
        const row = Math.cos(angle + Math.PI * 0.5) ** 12;
        return t < 0.1 || t > 0.91 ? 0 : band * row * (Math.sin(angle) < 0 ? 1 : 0);
      };
      const arm = mountChain(
        'species_cecaelia_tentacle_' + tc + '_0',
        chain,
        tip,
        (t, angle, tangent) => {
          const r = (0.077 - 0.063 * t) * Math.sqrt(Math.min(1, (1 - t) * 29)) + 0.003 * cups(t, angle);
          const a = angle + azimuth - Math.PI / 2;
          return new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(down, tangent));
        },
        (t, u, out) => {
          const a = u * Math.PI * 2;
          return out
            .copy(mid)
            .lerp(ink, 0.42 + 0.45 * Math.sin(t * Math.PI))
            .lerp(rim, Math.max(0, -Math.sin(a)) ** 4 * 0.46 + 0.53 * cups(t, a))
            .lerp(rim, THREE.MathUtils.smoothstep(t, 0.87, 1));
        },
        (deep ? 220 : 210) + tc,
        20,
      );
      supports.push(stageSupport([arm]));
    }
  }

  // ── 5b. Clawed hands ──
  // Furred, scaled or feathered anthros grow a claw from every fingernail;
  // the same species with skin (a human or animal-features look) keeps nails.
  const clawSharpness = speciesCaps.clawSharpness;
  if (clawSharpness !== undefined && bodyPlan.surfaceMedium !== 'skin' && opts.torsoGeometry) {
    const clawMat = trackMat(new THREE.MeshStandardMaterial({ color: hornCol.clone().lerp(shadeCol, 0.12), roughness: 0.38 }));
    for (const frame of fingerNailFrames(opts.torsoGeometry)) {
      const claw = new THREE.Mesh(trackGeo(clawGeometry(frame, clawSharpness)), clawMat);
      claw.name = 'species_hand_claw';
      if (mountClaw(claw, frame, opts.skeleton)) mountedGroups.push(claw);
    }
  }

  // ── 6. Digitigrade / Hooved / Taloned Lower-Leg Silhouette ──
  if (digitigrade && !shoesOn) {
    buildSpeciesFeet({
      pal,
      ev,
      bodyPlan,
      activeSpecies,
      footKind: speciesCaps.footKind,
      bonesByName,
      restWorldPositions,
      skeleton: opts.skeleton,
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
    });
  }

  // Fold the fan back onto the floor at rest. The small residual wave
  // keeps the load moving without lifting the whole body on each beat.
  const restCurve = [0, 0.055, 0.14, 0.235, 0.265];
  // Pitch successive links into a shallow curve along the supporting plane.
  const seatedFin = [0.62, 0.52, 0.26, 0.1, 0.02];
  const seatedCoil = [0.38, 0.74, 0.39, -1.51];
  let finRest: number | undefined;
  const finSupport = bodyPlan.lowerBody === 'aquatic-fin' ? createFinSupport() : undefined;
  const lowerSupport = finSupport ?? createFinSupport();
  const finAngles = finSupport ? restCurve.map(() => new THREE.Vector2()) : [];
  const blendLower = createExtensionBlend();
  function poseLower(loopId: string, elapsed: number, intensity: number, dt: number, floor?: THREE.Matrix4, finStep?: number) {
    const goal = floor ? 1 : 0;
    finRest = finRest === undefined || dt <= 0 || finStep !== undefined ? goal : THREE.MathUtils.damp(finRest, goal, 12, dt);
    const mix = blendLower(loopId, dt);
    const settle = mix.seated;
    const beat = (elapsed * Math.PI) / 2;
    for (const [i, arm] of arms.entries()) {
      const wave = i === 1 ? mix['tentacle-wave'] * THREE.MathUtils.smoothstep(-Math.cos(beat), -0.82, 0.42) : 0;
      const fan = mix['tentacle-fan'] * (1 - Math.cos(beat - arm.azimuth * 2)) * 0.5;
      const axis = new THREE.Vector3(-Math.sin(arm.azimuth), 0, Math.cos(arm.azimuth));
      arm.chain.forEach((bone, j) => {
        const sway = Math.sin(elapsed * 2.1 - j * 0.7 + arm.azimuth) * THREE.MathUtils.lerp(0.075, 0.14, mix['tentacle-sway']);
        const lift = wave * (j === 0 ? 0.63 : j === 1 ? 0.89 : 0.64 + 0.45 * Math.sin(4 * beat));
        bone.quaternion.setFromAxisAngle(axis, sway + lift + settle * (j === 0 ? 0.64 : j === 1 ? 0.38 : -0.4) + fan * (j === 2 ? 0.52 : 0.34));
      });
    }
    // Steer serpentine coils away from nearby external actors (prevents tail-to-ankle clipping in pairs,
    // both when physical contact colliders are active AND when staging pairs with contact off).
    let coilCurlSign = 1;
    if (bodyPlan.lowerBody === 'serpentine' && hipsBone) {
      hipsBone.updateMatrixWorld(true);
      const hipsInv = hipsBone.matrixWorld.clone().invert();
      const hipsWorld = new THREE.Vector3().setFromMatrixPosition(hipsBone.matrixWorld);
      const probe = new THREE.Vector3();
      let leftWeight = 0;
      let rightWeight = 0;
      const colliders = opts.getSceneColliders?.();
      if (colliders?.length) {
        for (const c of colliders) {
          if (!c?.matrixWorld) continue;
          probe.setFromMatrixPosition(c.matrixWorld);
          if (probe.distanceToSquared(hipsWorld) > 1.4 * 1.4) continue;
          probe.applyMatrix4(hipsInv);
          if (probe.x < -0.05) leftWeight += 1;
          else if (probe.x > 0.05) rightWeight += 1;
        }
      } else {
        let rigRoot: THREE.Object3D | null = hipsBone;
        while (rigRoot && rigRoot.name !== 'lifesim_universal_human_rig') rigRoot = rigRoot.parent;
        const siblings = rigRoot?.parent?.children;
        if (rigRoot && siblings && siblings.length > 1) {
          for (const sib of siblings) {
            if (sib === rigRoot || sib.name !== 'lifesim_universal_human_rig') continue;
            sib.getWorldPosition(probe);
            if (probe.distanceToSquared(hipsWorld) > 2.0 * 2.0) continue;
            probe.applyMatrix4(hipsInv);
            if (probe.x < -0.05) leftWeight += 1;
            else if (probe.x > 0.05) rightWeight += 1;
          }
        }
      }
      if (leftWeight > rightWeight) coilCurlSign = -1;
    }
    for (const entry of animatedLimbBones) {
      if (entry.role === 'serpentineCoil') {
        const coilAmp = THREE.MathUtils.lerp(0.12, 0.28, mix['serpentine-slither']);
        const curl = entry.index < 3 ? 0 : coilCurlSign * THREE.MathUtils.lerp(0.68, 0.96, mix['serpentine-coil'] + settle);
        entry.bone.rotation.x = (seatedCoil[entry.index] ?? 0) * settle;
        entry.bone.rotation.y = curl + coilCurlSign * Math.sin(elapsed * 2.4 - entry.index * 0.8) * coilAmp;
      } else if (entry.role === 'aquaticFin') {
        // The hips lead the swimming beat. Keep idle buoyancy shallow
        // and let a travelling bend grow toward the flexible distal fin.
        const i = entry.index;
        const swim = loopId === 'aquatic-swim';
        const wave = elapsed * (swim ? 3.2 : 2.1) - i * 0.83;
        const drive = swim ? Math.min(1.45, intensity) : THREE.MathUtils.lerp(0.32, 0.065, finRest);
        // The body pass resets bone rotations, so retain the applied pose separately.
        const angles = finAngles[i]!;
        const pitch = THREE.MathUtils.lerp(restCurve[i]! * finRest, seatedFin[i]!, settle) + Math.sin(wave) * (0.07 + 0.055 * i) * drive;
        const roll = Math.cos(wave) * (0.012 + 0.007 * i) * drive;
        angles.x = THREE.MathUtils.lerp(angles.x, pitch, finStep ?? 1);
        angles.y = THREE.MathUtils.lerp(angles.y, roll, finStep ?? 1);
        entry.bone.rotation.x = angles.x;
        entry.bone.rotation.z = angles.y;
      } else if (entry.role === 'spiderCoxa') {
        if (loopId === 'arachnid-skitter') continue;
        // Fold outward below the coxa so the raised knees clear the shell.
        const femur = bonesByName['spiderLeg' + entry.index + '_femur'];
        if (femur) femur.rotation.z = (entry.index % 2 ? -1 : 1) * 0.63 * settle;
        const stride = loopId === 'walk' || loopId === 'run' ? 0.24 : 0.05;
        const phase = elapsed * 5.5 + (entry.index % 2 === 0 ? 0 : Math.PI) + Math.floor(entry.index / 2) * 1.1;
        entry.bone.rotation.y = Math.sin(phase) * stride;
      }
    }
    if (!hipsBone) return false;
    let target = 0;
    if (floor) {
      hipsBone.updateMatrixWorld(true);
      let low = Infinity;
      for (const surface of supports) low = Math.min(low, surface.lowestY(floor));
      if (!Number.isFinite(low)) return false;
      target = -low;
    }
    const offset = lowerSupport(floor ? target : undefined, finStep);
    if (!floor && !offset) return false;
    hipsBone.position.y += offset;
    return true;
  }
  const contactPoints: THREE.Vector3[] = [];
  const support = hipsBone && walking.length ? createWalkingSupport(hipsBone, walking, bodyPlan.lowerBody === 'arachnid') : undefined;
  let supporting = false;
  const plantExtensions =
    support &&
    ((loop: string, t: number, intensity: number, fold?: number) => {
      supporting = support(loop, t, intensity, fold);
      return supporting;
    });
  if (isGel) {
    for (const rootObj of mountedGroups) {
      rootObj.traverse((o) => {
        if (o instanceof THREE.Mesh) o.renderOrder = 2;
      });
    }
  }
  const tailSpringY = tailSegments.length > 0 ? createSpringChain(tailSegments.length, SPRING_PRESETS.tail) : null;
  const earSpringL = createSpring1D(SPRING_PRESETS.ear);
  const earSpringR = createSpring1D(SPRING_PRESETS.ear);
  const wingSpring = createSpring1D(SPRING_PRESETS.wing);
  let prevHipsY: number | undefined;
  let prevHipsYaw: number | undefined;
  const tailTargetY = new Float64Array(tailSegments.length);
  let disposed = false;
  return {
    poseLower: supports.length && !digitigrade && bodyPlan.lowerBody !== 'quadruped' ? poseLower : undefined,
    plantExtensions,
    contactCores,
    mantleHeight,
    soleHeight:
      digitigrade && supports.length
        ? (toFloor) => {
            let low = Infinity;
            for (const foot of supports) low = Math.min(low, foot.lowestY(toFloor));
            return low;
          }
        : undefined,
    externalJaw,
    stageContacts: supports.length
      ? () => {
          for (let i = 0; i < supports.length; i++) contactPoints[i] = supports[i]!();
          return contactPoints;
        }
      : undefined,
    group,
    activeSpecies,
    activeTail,
    bodyPlan,
    // Reach envelope for a fully extended arm from the hip.
    tentacleRadius: Math.max(0, ...arms.map(({ chain, tip }) => chain.reduce((r, b) => r + b.position.length(), tip.length()))),
    // Solve in hip space. The middle segment follows the chord. The outer
    // two form a triangle with the remaining chord, bending below the palm.
    greet:
      !arms.length || !hipsBone
        ? undefined
        : (goal, weight) => {
            const target = hipsBone.worldToLocal(goal.clone());
            const theta = Math.atan2(target.z, target.x);
            const { chain, tip } = arms[(Math.round((theta * 3) / Math.PI) + 6) % 6]!;
            // Guide the tip through the gap between actors instead of sweeping
            // a fully extended arm through the partner's shin on the way up.
            const rest = hipsBone.worldToLocal(chain[2]!.localToWorld(tip.clone()));
            const approach = rest.lerp(target, weight);
            const axis = approach.sub(chain[0]!.position);
            const reach = axis.length();
            if (reach < 1e-6) return Infinity;
            axis.normalize();
            const lengths = [chain[1]!.position, chain[2]!.position, tip];
            const a = lengths[0]!.length(),
              b = lengths[1]!.length(),
              c = tip.length();
            const chord = THREE.MathUtils.clamp(reach - b, 0.09, a + c);
            const along = (a * a + chord * chord - c * c) / (2 * chord);
            const normal = new THREE.Vector3(0, -1, 0).addScaledVector(axis, axis.y);
            if (normal.lengthSq() < 1e-8) normal.set(1, 0, 0);
            const bend = normal.normalize().multiplyScalar(Math.sqrt(Math.max(0, a * a - along * along)));
            const dirs = [
              axis.clone().multiplyScalar(along).add(bend).normalize(),
              axis,
              axis
                .clone()
                .multiplyScalar(chord - along)
                .sub(bend)
                .normalize(),
            ];
            const parent = new THREE.Quaternion();
            for (let i = 0; i < 3; i++) {
              const local = dirs[i]!.clone().applyQuaternion(parent.clone().invert());
              const rotation = new THREE.Quaternion().setFromUnitVectors(lengths[i]!.clone().normalize(), local);
              chain[i]!.quaternion.slerp(rotation, THREE.MathUtils.smoothstep(weight, 0, 0.35));
              parent.multiply(rotation);
            }
            chain[0]!.updateWorldMatrix(true, true);
            return chain[2]!.localToWorld(tip.clone()).distanceTo(goal) * 1000;
          },
    update(_dt, elapsed, hipsVelocity, loopId, intensity = 1, tailEnergy = 0.55, wingEnergy = 0.25) {
      if (disposed) return;
      const dt = Math.max(0, _dt);
      let hipsVelY = 0;
      let hipsYawVel = 0;
      if (hipsBone) {
        const curY = hipsBone.position.y;
        const curYaw = hipsBone.rotation.y;
        if (dt > 1e-4 && prevHipsY !== undefined && prevHipsYaw !== undefined) {
          hipsVelY = THREE.MathUtils.clamp((curY - prevHipsY) / dt, -3, 3);
          let dyaw = curYaw - prevHipsYaw;
          if (dyaw > Math.PI) dyaw -= Math.PI * 2;
          if (dyaw < -Math.PI) dyaw += Math.PI * 2;
          hipsYawVel = THREE.MathUtils.clamp(dyaw / dt, -6, 6);
        }
        prevHipsY = curY;
        prevHipsYaw = curYaw;
      }
      for (const [i, leaf] of foliage.entries()) {
        leaf.mesh.rotation.z = leaf.rest + 0.034 * Math.sin(1.9 * elapsed + 0.71 * i);
      }
      for (const [i, wisp] of wisps.entries()) {
        wisp.position.y = 6 + Math.sin(2.3 * elapsed + 2 * i) * 12;
        wisp.rotation.z = 0.16 * Math.cos(3 * elapsed + i);
      }
      const speed = hipsVelocity ? Math.hypot(hipsVelocity.x, hipsVelocity.z) : 0;
      const energyGain = THREE.MathUtils.clamp(tailEnergy, 0.1, 1.5);
      const wagSpeed = (1.6 + Math.min(3.5, speed * 1.4)) * THREE.MathUtils.lerp(0.8, 1.25, Math.min(1, energyGain));
      const supine = hipsBone && (bodyPlan.lowerBody === 'biped' || digitigrade) ? THREE.MathUtils.smoothstep(-hipsBone.rotation.x, 0.25, 0.95) : 0;
      const tilted = hipsBone && uprightTail ? THREE.MathUtils.smoothstep(hipsBone.rotation.x, 0.28, Math.PI / 2) : 0;
      const thickReptileTail = activeTail === 'reptilian-thick' || activeTail === 'draconic-ridged';
      const dockPitch =
        hipsBone && bodyPlan.lowerBody === 'quadruped'
          ? -1.05 + 0.64 * THREE.MathUtils.smoothstep(0.83 - hipsBone.position.y, 0, 0.41)
          : thickReptileTail
            ? 0.14 + 0.55 * tilted
            : -0.25;
      for (let i = 0; i < tailSegments.length; i++) {
        const phase = elapsed * wagSpeed - i * 0.65;
        tailTargetY[i] = Math.sin(phase) * (0.14 + 0.05 * i) * THREE.MathUtils.lerp(0.45, 1.15, Math.min(1, energyGain));
      }
      const springY = tailSpringY ? tailSpringY.step(tailTargetY, dt, -hipsYawVel * 0.35) : tailTargetY;
      for (let i = 0; i < tailSegments.length; i++) {
        const seg = tailSegments[i]!;
        const phase = elapsed * wagSpeed - i * 0.65;
        if (seg === hipsBone) continue;
        seg.rotation.y = springY[i]!;
        if (tailSegments.length > 1) {
          seg.rotation.x = THREE.MathUtils.clamp((i === 0 ? dockPitch : thickReptileTail ? 0.05 : 0.08) + Math.cos(phase * 0.5) * 0.06, -1.2, 0.88);
          if (hanging) {
            seg.rotation.x = THREE.MathUtils.lerp(restDrape[i]!, loweredDrape[i]!, tilted) + 0.035 * Math.cos(phase * 0.5);
            seg.rotation.y *= 0.52;
          } else if (plume && tilted && tailSegments.length >= 4) {
            seg.rotation.x -= tilted * (i === 0 ? 0.54 : 0.73 / (tailSegments.length - 1));
          }
          if (activeTail === 'avian-fan' && i === 0) seg.rotation.z = supine * Math.PI * 0.5;
          seg.rotation.y = THREE.MathUtils.lerp(seg.rotation.y, i === 0 ? -1.69 : 0, supine);
          seg.rotation.x = THREE.MathUtils.lerp(seg.rotation.x, i === 0 ? -0.4 : 0, supine);
        }
      }
      if (hasEars) {
        const twitchL = Math.pow(Math.max(0, Math.sin(elapsed * 2.7)), 14) * 0.095;
        const twitchR = Math.pow(Math.max(0, Math.sin(elapsed * 2.15 + 1.9)), 16) * 0.085;
        const perk = (Math.min(1.2, energyGain) - 0.5) * 0.04;
        const bounceL = earSpringL.step(baseEarTiltL - twitchL - perk, dt, hipsVelY * 0.18);
        const bounceR = earSpringR.step(baseEarTiltR + twitchR + perk, dt, -hipsVelY * 0.18);
        earGroupL.rotation.z = bounceL;
        earGroupR.rotation.z = bounceR;
      }
      const flap = loopId === 'avian-wing-flap' ? 1 : 0;
      wingWeight = wingWeight === undefined ? flap : THREE.MathUtils.damp(wingWeight, flap, 4, dt);
      const passiveLift = (0.06 + 0.08 * Math.min(1, wingEnergy)) * Math.sin(elapsed * (1.6 + wingEnergy * 0.5));
      const targetWingFlap = THREE.MathUtils.lerp(passiveLift, 0.48 * intensity * Math.sin(elapsed * 5.2), wingWeight);
      const wingFlap = wingSpring.step(targetWingFlap, dt, -hipsVelY * 0.16);
      const wingAngle = (i: number) =>
        faeWing ? (i % 3 === 0 ? (i < 3 ? 0.17 : -0.21) : 0.015) + wingFlap * 0.13 : 0.14 + wingFlap * (1 + i * 0.25);
      const sweepAngle = (i: number) => (faeWing ? (i % 3 === 0 ? -0.39 - 0.36 * wingFlap : -0.025) : 0.24 + wingFlap * 0.18);
      for (let i = 0; i < wingBonesL.length; i++) {
        wingBonesL[i]!.rotation.z = wingAngle(i);
        wingBonesL[i]!.rotation.y = -sweepAngle(i);
      }
      for (let i = 0; i < wingBonesR.length; i++) {
        wingBonesR[i]!.rotation.z = -wingAngle(i);
        wingBonesR[i]!.rotation.y = sweepAngle(i);
      }
      if (bodyPlan.armPairs > 1) {
        const target = loopId === 'multi-arm-gesture' ? THREE.MathUtils.clamp(intensity, 0, 1.4) : 0;
        gestureWeight = THREE.MathUtils.damp(gestureWeight, target, 12, Math.max(0, _dt));
      }
      for (const entry of animatedLimbBones) {
        if (entry.role === 'taurUpper') {
          if (supporting) continue;
          const trot = speed > 0.1 ? 0.28 : 0.03;
          const diag = entry.index === 0 || entry.index === 3 ? 0 : Math.PI;
          entry.bone.rotation.x = Math.sin(elapsed * 4.8 + diag) * trot;
        } else if (entry.role.startsWith('extraArm')) {
          animateSecondaryArm(entry.bone, entry.role, entry.index, entry.side ?? 1, elapsed, gestureWeight);
        }
      }
      for (const pose of hindquarters) pose();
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
