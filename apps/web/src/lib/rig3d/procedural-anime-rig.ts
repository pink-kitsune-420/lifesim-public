import * as THREE from 'three';
import {
  buildCharacterRamps,
  mixHex,
  resolveArtStyle,
  resolvePhysique,
  rigFeatureFlags,
  type HairBackId,
  type HairBangsId,
  type HairTextureId,
  type RigPalette,
  type SkeletonPose,
  type SkinUndertoneId,
} from '@lifesim/bundled';
import type { ArtStyleRender } from '@lifesim/images';
import { createOutlineMesh } from './anime-toon-material';
import { buildUniversalSkinTextures } from './face-texture-painter';
import { buildUniversalHairSlots, type UniversalHeadHairAnchors } from './hair-builder';
import { createLipPose } from './lip-pose';
import { createOralAnatomyRig, type OralAnimationInput, type OralFrameResult } from './oral-anatomy';
import type { HumanoidJointKey, JointWorldMap, Rig3DInstance } from './rig3d-types';
import { resolveStyleProfile } from './style-profile';
import {
  applyLiveFaceExpressions,
  buildFittedGarmentGeometry,
  buildHeadGeometry,
  buildSubmeshGeometry,
  buildTorsoSkinGeometry,
  evaluateUniversalHuman,
  type EvaluatedUniversalHuman,
  GARMENT_BITS,
} from './universal-human-data';
import {
  createClothingMaterial,
  createEyelashMaterial,
  createFeatheredHairStrandMaterial,
  createPbrEyeMaterial,
  createSkinnedOutlineMaterial,
  createUniversalHairMaterial,
  createUniversalSkinMaterial,
  type ClothingFabricKind,
} from './universal-human-material';

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function resolveExpressionWeights(expr: string, blinkAmt: number, baselineFatigue = 0): Record<string, number> {
  const w: Record<string, number> = {
    expr_blink_l: clamp(blinkAmt + baselineFatigue, 0, 1),
    expr_blink_r: clamp(blinkAmt + baselineFatigue, 0, 1),
    expr_wide_eyes: 0,
    expr_eye_squint: 0,
    expr_smile: 0,
    expr_mouth_open: 0,
    expr_mouth_wide: 0,
    expr_mouth_stretch: 0,
    expr_frown: 0,
    expr_pout: 0,
    expr_brows_up: 0,
    expr_brows_furrow: 0,
    expr_nostril_flare: 0,
    expr_neck_strain: 0,
  };
  switch (expr) {
    case 'happy':
    case 'excited':
      w.expr_smile = 0.68;
      w.expr_eye_squint = expr === 'excited' ? 0.42 : 0.3;
      w.expr_mouth_open = expr === 'excited' ? 0.34 : 0.18;
      w.expr_mouth_stretch = expr === 'excited' ? 0.24 : 0.1;
      w.expr_brows_up = 0.26;
      break;
    case 'warm':
      w.expr_smile = 0.22;
      w.expr_eye_squint = 0.18;
      w.expr_mouth_open = 0.0;
      w.expr_brows_up = 0.1;
      break;
    case 'smirk':
      w.expr_smile = 0.44;
      w.expr_mouth_open = 0.0;
      w.expr_brows_up = 0.12;
      break;
    case 'surprised':
      w.expr_wide_eyes = 0.72;
      w.expr_brows_up = 0.78;
      w.expr_mouth_open = 0.48;
      w.expr_mouth_wide = 0.46;
      w.expr_nostril_flare = 0.32;
      break;
    case 'angry':
    case 'strained':
      w.expr_brows_furrow = expr === 'angry' ? 0.8 : 0.5;
      w.expr_frown = expr === 'angry' ? 0.38 : 0.24;
      w.expr_eye_squint = 0.25;
      w.expr_nostril_flare = 0.25;
      break;
    case 'sad':
    case 'tired':
      w.expr_frown = 0.52;
      w.expr_brows_up = 0.18;
      w.expr_blink_l = Math.max(w.expr_blink_l!, expr === 'tired' ? 0.34 : 0.14);
      w.expr_blink_r = w.expr_blink_l!;
      break;
    case 'wink':
      w.expr_blink_r = 0.92;
      w.expr_smile = 0.52;
      w.expr_eye_squint = 0.22;
      break;
    case 'blush':
    case 'shy':
      w.expr_smile = 0.32;
      w.expr_mouth_open = 0.0;
      break;
    case 'pout':
      w.expr_pout = 0.72;
      break;
    case 'focused':
      w.expr_brows_furrow = 0.26;
      w.expr_eye_squint = 0.14;
      break;
    default:
      w.expr_smile = 0.08;
      w.expr_mouth_open = 0.0;
      break;
  }
  return w;
}

/** Build a smooth high-resolution eyeball sphere with centered front-polar iris UVs. */
function buildSmoothEyeballGeometry(radius: number): THREE.BufferGeometry {
  const r = Math.max(0.011, radius * 1.02);
  const geo = new THREE.SphereGeometry(r, 28, 22);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv.setXY(i, 0.5 + x / (2 * r), 0.5 + y / (2 * r));
  }
  uv.needsUpdate = true;
  return geo;
}

/** Build a unified skinned full-body CC0 human rig driven by universal MakeHuman morphs & style-themed materials. */
export function buildProceduralAnimeRig(pal: RigPalette, styleRender?: ArtStyleRender): Rig3DInstance {
  const render = styleRender ?? resolveArtStyle().render;
  const profile = resolveStyleProfile(render);
  const phys = pal.physique ?? resolvePhysique({ spec: {}, age: pal.age ?? 26 });
  const ramps = buildCharacterRamps(
    { ...pal, eyeColor: pal.eyeColor ?? '#4f6d9a' },
    (pal.skinUndertone as SkinUndertoneId | undefined) ?? 'neutral',
    render,
    phys.pumpFlush,
  );

  const ev = evaluateUniversalHuman(pal, render, profile);
  const { asset, joints } = ev;

  const root = new THREE.Group();
  root.name = 'lifesim_universal_human_rig';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  // Optional crisp ink outline for soft-anime-cel / anime / illustrated themes (never muddy in realism/painterly)
  const outlineWeight = profile.outlineWeight;
  const outlineColor = render.lineColor || '#231928';
  const outlineThick = 0.0012 + outlineWeight * 0.0014;
  const skinnedOutlineMat = outlineWeight > 0.2 ? trackMat(createSkinnedOutlineMaterial(outlineColor, outlineThick, false)) : null;
  const headOutlineMat = outlineWeight > 0.2 ? trackMat(createSkinnedOutlineMaterial(outlineColor, outlineThick, true)) : null;

  const addTrackedMesh = (mesh: THREE.Mesh, withOutline = false): THREE.Mesh => {
    if (withOutline && outlineWeight > 0.2 && !(mesh instanceof THREE.SkinnedMesh)) {
      const outline = createOutlineMesh(mesh, outlineColor, 0.0014 + outlineWeight * 0.0014);
      if (Array.isArray(outline.material)) materials.push(...outline.material);
      else materials.push(outline.material);
      mesh.add(outline);
    }
    return mesh;
  };

  // 1. Build 19-bone Skeleton from morphed joints
  const bones: THREE.Bone[] = [];
  const restWorldPositions: THREE.Vector3[] = [];
  const restWorldDirs: (THREE.Vector3 | null)[] = [];
  for (let i = 0; i < asset.meta.boneNames.length; i++) {
    const b = new THREE.Bone();
    b.name = asset.meta.boneNames[i]!;
    bones.push(b);
    restWorldPositions.push(new THREE.Vector3(joints[i * 3]!, joints[i * 3 + 1]!, joints[i * 3 + 2]!));
  }
  const parents = asset.meta.parentIndices;
  for (let i = 0; i < bones.length; i++) {
    const p = parents[i]!;
    if (p < 0) {
      bones[i]!.position.copy(restWorldPositions[i]!);
      root.add(bones[i]!);
    } else {
      bones[i]!.position.copy(restWorldPositions[i]!).sub(restWorldPositions[p]!);
      bones[p]!.add(bones[i]!);
    }
  }
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  skeleton.calculateInverses();

  const childTargetMap: Record<number, number> = {
    1: 2,
    2: 3,
    3: 4,
    5: 6,
    6: 7,
    7: 8,
    9: 10,
    10: 11,
    11: 12,
    13: 14,
    14: 15,
    16: 17,
    17: 18,
  };
  for (let i = 0; i < bones.length; i++) {
    const childIdx = childTargetMap[i];
    if (childIdx !== undefined) {
      restWorldDirs[i] = restWorldPositions[childIdx]!.clone().sub(restWorldPositions[i]!).normalize();
    } else {
      restWorldDirs[i] = null;
    }
  }

  // 2. Materials & 1024x1024 Skin Albedo + 512x512 Per-Zone Roughness Map
  const skinTexPack = buildUniversalSkinTextures({ pal, ramps, render, exprOverride: pal.expression ?? 'calm' }, asset.landmarks, profile);
  trackTex(skinTexPack.albedoMap);
  trackTex(skinTexPack.roughnessMap);
  trackTex(skinTexPack.bumpMap);
  const skinMat = trackMat(createUniversalSkinMaterial(skinTexPack.albedoMap, skinTexPack.roughnessMap, ramps, render, profile, skinTexPack.bumpMap));

  const pupilScale = 0.92 + clamp(pal.arousalDilate ?? 0.25, 0, 1) * 0.24;
  const eyePack = createPbrEyeMaterial(ramps, render, profile, pupilScale);
  trackMat(eyePack.material);
  trackTex(eyePack.map);

  const lashPack = createEyelashMaterial(ramps.hair.deepShade, render);
  trackMat(lashPack.material);
  trackTex(lashPack.map);

  const hairCapPack = createUniversalHairMaterial(ramps, render, profile);
  trackMat(hairCapPack.material);
  trackTex(hairCapPack.map);

  const hairStrandPack = createFeatheredHairStrandMaterial(ramps, render, profile);
  trackMat(hairStrandPack.material);
  trackTex(hairStrandPack.map);

  const hairAccentPack = createClothingMaterial(ramps.topAccent.base, 'silk', render, profile);
  trackMat(hairAccentPack.material);
  trackTex(hairAccentPack.map);

  const mouthCavityMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      emissive: new THREE.Color('#22060c'),
      emissiveIntensity: 0.26,
      roughness: 0.34,
      metalness: 0.0,
      envMapIntensity: 0.2,
      vertexColors: true,
      side: THREE.DoubleSide,
    }),
  );

  const attachSkinnedOutline = (name: string, geo: THREE.BufferGeometry) => {
    if (!skinnedOutlineMat) return;
    let material: THREE.Material | THREE.Material[] = skinnedOutlineMat;
    if (name === 'head_skin' && headOutlineMat) {
      const cavityOutlineMat = trackMat(headOutlineMat.clone());
      cavityOutlineMat.visible = false;
      material = [headOutlineMat, cavityOutlineMat];
    }
    const ol = new THREE.SkinnedMesh(geo, material);
    ol.name = `${name}_outline`;
    ol.userData.isOutline = true;
    ol.frustumCulled = false;
    ol.bind(skeleton);
    root.add(ol);
  };

  // 3. Core Skinned Body Meshes (head_skin + torso_skin + eyelashes)
  const headGeo = trackGeo(buildHeadGeometry(ev));
  const headMesh = new THREE.SkinnedMesh(headGeo, [skinMat, mouthCavityMat]);
  headMesh.name = 'head_skin';
  headMesh.frustumCulled = false;
  headMesh.bind(skeleton);
  root.add(headMesh);
  attachSkinnedOutline('head_skin', headGeo);

  const dressState = pal.dressState ?? 'clothed';
  const isBasewear = dressState === 'basewear' || pal.topStyle === 'none';
  const topStyle = pal.topStyle ?? 'tee';
  const isHoodieOrBlazer = topStyle === 'hoodie' || topStyle === 'blazer' || topStyle === 'jacket';
  const isTank = topStyle === 'tank' || topStyle === 'sleeveless';
  const isLongSleeve = topStyle === 'longsleeve' || topStyle === 'sweater' || isHoodieOrBlazer;
  const topBit = isTank ? GARMENT_BITS.TANK : isLongSleeve ? GARMENT_BITS.LONGSLEEVE : GARMENT_BITS.TEE;
  const bottomStyle = pal.bottomStyle ?? 'trousers';
  const isSkirt = bottomStyle === 'skirt' || bottomStyle === 'pleated-skirt';
  const isShorts = bottomStyle === 'shorts';
  const occludedGarmentMask = isBasewear
    ? (pal.chestStyle === 'developed' ? GARMENT_BITS.UNDERWEAR_TOP : 0) | GARMENT_BITS.UNDERWEAR_BOTTOM
    : topBit |
      (isSkirt ? GARMENT_BITS.UNDERWEAR_BOTTOM : isShorts ? GARMENT_BITS.SHORTS : GARMENT_BITS.TROUSERS) |
      (pal.shoeStyle !== 'barefoot' ? GARMENT_BITS.SHOES : 0);

  const torsoGeo = trackGeo(buildTorsoSkinGeometry(ev, occludedGarmentMask));
  const torsoMesh = new THREE.SkinnedMesh(torsoGeo, skinMat);
  torsoMesh.name = 'torso_skin';
  torsoMesh.frustumCulled = false;
  torsoMesh.bind(skeleton);
  root.add(torsoMesh);
  if (outlineWeight >= 0.7) attachSkinnedOutline('torso_skin', torsoGeo);

  const lashGeo = trackGeo(new THREE.BufferGeometry());
  lashGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ev.lashPos), 3));
  lashGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(asset.eyelashes.uv), 2));
  const lashSIdx = new Uint8Array(asset.eyelashes.skinIdx);
  const lashSW = new Float32Array(asset.eyelashes.skinW.length);
  for (let i = 0; i < asset.eyelashes.skinW.length; i++) lashSW[i] = asset.eyelashes.skinW[i]! / 255;
  lashGeo.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(lashSIdx, 4));
  lashGeo.setAttribute('skinWeight', new THREE.BufferAttribute(lashSW, 4));
  lashGeo.setIndex(new THREE.BufferAttribute(new Uint16Array(asset.eyelashes.tris), 1));
  lashGeo.computeVertexNormals();
  const lashMesh = new THREE.SkinnedMesh(lashGeo, lashPack.material);
  lashMesh.name = 'eyelashes';
  lashMesh.frustumCulled = false;
  lashMesh.bind(skeleton);
  root.add(lashMesh);

  // 4. Rigid Head Bone Children (facial_rig, smooth spherical lEyeBall/rEyeBall, painted teeth, tongue, hair_group)
  const headBone = bones[4]!;
  const headJoint = restWorldPositions[4]!;

  const facialGroup = new THREE.Group();
  facialGroup.name = 'facial_rig';
  headBone.add(facialGroup);

  const lEyeGeo = trackGeo(buildSmoothEyeballGeometry(asset.eyeL.radius));
  const rEyeGeo = trackGeo(buildSmoothEyeballGeometry(asset.eyeR.radius));
  const lEyeMesh = new THREE.Mesh(lEyeGeo, eyePack.material);
  lEyeMesh.name = 'lEyeBall';
  lEyeMesh.position.copy(ev.eyeCenterL).sub(headJoint);
  lEyeMesh.scale.setScalar(ev.eyeScale);
  const rEyeMesh = new THREE.Mesh(rEyeGeo, eyePack.material);
  rEyeMesh.name = 'rEyeBall';
  rEyeMesh.position.copy(ev.eyeCenterR).sub(headJoint);
  rEyeMesh.scale.setScalar(ev.eyeScale);
  facialGroup.add(lEyeMesh, rEyeMesh);

  const oralRig = createOralAnatomyRig({ ev, headJoint, pal, ramps, render, profile });
  facialGroup.add(oralRig.group);
  const poseLips = createLipPose(ev, headGeo);
  const contactCenter = new THREE.Vector3();
  const strawLength = 0.058;
  const straw = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1, 1, strawLength, 32, 1, true)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#4a9b98', roughness: 0.48, side: THREE.DoubleSide })),
  );
  straw.name = 'drinking_straw';
  straw.rotation.x = Math.PI / 2;
  straw.scale.set(0.003, 1, 0.003);
  straw.visible = false;
  facialGroup.add(straw);

  const popsicle = new THREE.Group();
  popsicle.name = 'popsicle';
  const popsicleBar = new THREE.Mesh(
    trackGeo(new THREE.CapsuleGeometry(0.0075, 0.027, 6, 16)),
    trackMat(new THREE.MeshPhysicalMaterial({ color: '#ef7c8e', roughness: 0.38, clearcoat: 0.25 })),
  );
  popsicleBar.name = 'popsicle_bar';
  popsicleBar.scale.z = 0.48;
  const popsicleStick = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.006, 0.024, 0.002)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#d9ae76', roughness: 0.82 })),
  );
  popsicleStick.name = 'popsicle_stick';
  popsicleStick.position.y = -0.033;
  popsicle.add(popsicleBar, popsicleStick);
  popsicle.visible = false;
  facialGroup.add(popsicle);

  // 4a. Optional 3D Earrings anchored directly to MakeHuman earlobe landmarks
  const earringKind = rigFeatureFlags(pal).earrings;
  if (earringKind !== 'none') {
    const earGroup = new THREE.Group();
    earGroup.name = 'earrings_group';
    const goldMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#ebc366'),
        metalness: 0.88,
        roughness: 0.22,
        envMapIntensity: 0.8,
      }),
    );
    const lobes = [ev.oralLandmarks.earLobeL.clone().sub(headJoint), ev.oralLandmarks.earLobeR.clone().sub(headJoint)];
    for (let sIdx = 0; sIdx < lobes.length; sIdx++) {
      const lp = lobes[sIdx]!;
      const side = sIdx === 0 ? 1 : -1;
      if (earringKind === 'hoops') {
        const hoopGeo = trackGeo(new THREE.TorusGeometry(0.0072, 0.0011, 10, 22));
        const hoop = new THREE.Mesh(hoopGeo, goldMat);
        hoop.rotation.y = Math.PI * 0.5;
        hoop.position.set(lp.x + side * 0.0012, lp.y - 0.0055, lp.z);
        earGroup.add(hoop);
      } else {
        const studGeo = trackGeo(new THREE.SphereGeometry(0.0022, 12, 10));
        const stud = new THREE.Mesh(studGeo, goldMat);
        stud.position.set(lp.x + side * 0.0015, lp.y + 0.001, lp.z + 0.001);
        earGroup.add(stud);
      }
    }
    facialGroup.add(earGroup);
  }

  // Compute head-bone-local CRANIUM bounds strictly above eyes/nose + nose-free skull samples for collision-free hair fitting
  const craniumMinY = ev.eyeCenterL.y - headJoint.y + 0.016;
  let minHx = Infinity,
    maxHx = -Infinity;
  let minHz = Infinity,
    maxHz = -Infinity;
  let maxHy = -Infinity,
    minChinHy = Infinity;
  const skullPts: number[] = [];
  const headPosAttr = headGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < headPosAttr.count; i++) {
    const lx = headPosAttr.getX(i) - headJoint.x;
    const ly = headPosAttr.getY(i) - headJoint.y;
    const lz = headPosAttr.getZ(i) - headJoint.z;
    if (ly > maxHy) maxHy = ly;
    if (lz > 0.045 && ly < minChinHy) minChinHy = ly;
    if (ly > craniumMinY) {
      if (lx < minHx) minHx = lx;
      if (lx > maxHx) maxHx = lx;
      if (lz < minHz) minHz = lz;
      if (lz > maxHz) maxHz = lz;
    }
    const isNoseCone = ly < craniumMinY && lz > 0.072 && Math.abs(lx) < 0.036;
    if (ly > -0.015 && !isNoseCone) {
      skullPts.push(lx, ly, lz);
    }
  }
  const headRx = Math.max(0.068, (maxHx - minHx) * 0.5);
  const headRz = Math.max(0.088, (maxHz - minHz) * 0.5);
  const minBaseY = Number.isFinite(minChinHy) ? minChinHy : -0.055;
  const headH = Math.max(0.18, maxHy - minBaseY);
  const skullCenterZ = (minHz + maxHz) * 0.5;
  const hairAnchors: UniversalHeadHairAnchors = {
    headRx,
    headRz,
    headH,
    origin: new THREE.Vector3(0, minBaseY, skullCenterZ),
    skullCenterZ,
    skullSamples: new Float32Array(skullPts),
  };

  const bangs: HairBangsId = (pal.hairBangs as HairBangsId | undefined) ?? 'curtain';
  const back: HairBackId =
    (pal.hairBack as HairBackId | undefined) ??
    (pal.hairStyle === 'long' ? 'mid-back' : pal.hairStyle === 'wavy' ? 'shoulder' : pal.hairStyle === 'short' ? 'cropped' : 'chin-bob');
  const hairTex: HairTextureId = (pal.hairTexture as HairTextureId | undefined) ?? 'straight';

  const hairSlots = buildUniversalHairSlots({
    pal,
    anchors: hairAnchors,
    profile,
    bangs,
    back,
    texture: hairTex,
    hairMat: hairCapPack.material,
    strandMat: hairStrandPack.material,
    accentMat: hairAccentPack.material,
    addTrackedMesh,
  });
  for (const g of hairSlots.geometries) trackGeo(g);
  headBone.add(hairSlots.root);

  // 4b. Optional 3D Glasses Accessory
  const glassesStyle = pal.glassesStyle ?? (pal.glasses ? 'square' : 'none');
  if (glassesStyle !== 'none') {
    const glassesGroup = new THREE.Group();
    glassesGroup.name = 'glasses_group';
    const frameMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#272b36'),
        roughness: 0.28,
        metalness: 0.65,
      }),
    );
    const lensMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#e8f2ff'),
        transparent: true,
        opacity: 0.16,
        roughness: 0.05,
        clearcoat: 1.0,
      }),
    );

    const lLocal = ev.eyeCenterL.clone().sub(headJoint);
    const rLocal = ev.eyeCenterR.clone().sub(headJoint);
    const eyeSep = Math.max(0.052, Math.abs(lLocal.x - rLocal.x));
    const midY = (lLocal.y + rLocal.y) * 0.5;
    const frontZ = Math.max(lLocal.z, rLocal.z) + 0.028;
    const lensRad = eyeSep * 0.27;
    const isRound = glassesStyle === 'round';

    for (const side of [-1, 1]) {
      const cx = (side > 0 ? lLocal.x : rLocal.x) + side * 0.002;
      if (isRound) {
        const rim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(lensRad, 0.0018, 10, 28)), frameMat);
        rim.position.set(cx, midY, frontZ);
        glassesGroup.add(rim);
      } else {
        const rim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(lensRad * 1.08, 0.002, 4, 4)), frameMat);
        rim.rotation.z = Math.PI * 0.25;
        rim.scale.set(1.12, 0.84, 1);
        rim.position.set(cx, midY, frontZ);
        glassesGroup.add(rim);
      }
      const lens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(lensRad * 0.94, isRound ? 24 : 4)), lensMat);
      if (!isRound) lens.rotation.z = Math.PI * 0.25;
      lens.position.set(cx, midY, frontZ);
      glassesGroup.add(lens);

      const armGeo = trackGeo(new THREE.CylinderGeometry(0.0014, 0.0012, headRz * 1.05, 8));
      armGeo.rotateX(Math.PI * 0.5);
      const arm = new THREE.Mesh(armGeo, frameMat);
      arm.position.set(cx + side * lensRad * 1.02, midY + 0.002, frontZ - headRz * 0.52);
      glassesGroup.add(arm);
    }

    const bridgeW = Math.max(0.008, eyeSep - lensRad * 1.9);
    const bridgeGeo = trackGeo(new THREE.CylinderGeometry(0.0015, 0.0015, bridgeW, 8));
    bridgeGeo.rotateZ(Math.PI * 0.5);
    const bridge = new THREE.Mesh(bridgeGeo, frameMat);
    bridge.position.set(0, midY + lensRad * 0.16, frontZ + 0.002);
    glassesGroup.add(bridge);
    headBone.add(glassesGroup);
  }

  let maxBodyY = 1.66;
  for (let i = 1; i < ev.bodyPos.length; i += 3) {
    if (ev.bodyPos[i]! > maxBodyY) maxBodyY = ev.bodyPos[i]!;
  }
  root.userData.baseHeight = maxBodyY / ev.scaleY;
  root.userData.headH = headH;

  // 5. Fitted Skinned Wardrobe (or clean anatomical basewear when dressState === 'basewear' / 'none')
  const hipY = restWorldPositions[13]!.y;
  const kneeY = restWorldPositions[14]!.y;
  const ankleY = restWorldPositions[15]!.y;

  const bindGarment = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, addOutline = false) => {
    geo.computeBoundingBox();
    trackGeo(geo);
    const mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.bind(skeleton);
    root.add(mesh);
    mesh.updateMatrixWorld(true);
    if (addOutline && outlineWeight >= 0.45) attachSkinnedOutline(name, geo);
    return mesh;
  };

  if (isBasewear) {
    const bwColor = pal.topAccent || '#2d3342';
    const bwPack = createClothingMaterial(bwColor, 'knit', render, profile);
    trackMat(bwPack.material);
    trackTex(bwPack.map);

    if (pal.chestStyle === 'developed') {
      bindGarment(
        'underwear_top',
        buildFittedGarmentGeometry(ev, { bitMask: GARMENT_BITS.UNDERWEAR_TOP, offsetM: 0.0028, drapeStrength: 0.45 }),
        bwPack.material,
      );
    }
    bindGarment('underwear_bottom', buildFittedGarmentGeometry(ev, { bitMask: GARMENT_BITS.UNDERWEAR_BOTTOM, offsetM: 0.0028 }), bwPack.material);
  } else {
    const topFabric: ClothingFabricKind = isHoodieOrBlazer ? 'fleece' : 'cotton';
    const topPack = createClothingMaterial(ramps.top.base, topFabric, render, profile);
    trackMat(topPack.material);
    trackTex(topPack.map);

    bindGarment(
      'torso_clothing',
      buildFittedGarmentGeometry(ev, {
        bitMask: topBit,
        offsetM: isHoodieOrBlazer ? 0.0072 : 0.0056,
        drapeStrength: isHoodieOrBlazer ? 0.88 : 0.68,
      }),
      topPack.material,
      true,
    );

    const botFabric: ClothingFabricKind = bottomStyle === 'denim' || bottomStyle === 'jeans' || bottomStyle === 'chinos' ? 'denim' : 'knit';
    const botPack = createClothingMaterial(ramps.bottom.base, botFabric, render, profile);
    trackMat(botPack.material);
    trackTex(botPack.map);

    if (isSkirt) {
      const skGeo = trackGeo(new THREE.BufferGeometry());
      const skPos = new Float32Array(ev.skirtPos.length);
      skPos.set(ev.skirtPos);
      const skirtCutY = kneeY - 0.04;
      const trimmedTris: number[] = [];
      for (let i = 0; i < asset.skirt.tris.length; i += 3) {
        const a = asset.skirt.tris[i]!;
        const b = asset.skirt.tris[i + 1]!;
        const c = asset.skirt.tris[i + 2]!;
        const cy = (skPos[a * 3 + 1]! + skPos[b * 3 + 1]! + skPos[c * 3 + 1]!) / 3;
        if (cy >= skirtCutY) trimmedTris.push(a, b, c);
      }
      skGeo.setAttribute('position', new THREE.BufferAttribute(skPos, 3));
      skGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(asset.skirt.uv), 2));
      const skIdx = new Uint8Array(asset.skirt.skinIdx);
      const skW = new Float32Array(asset.skirt.skinW.length);
      for (let i = 0; i < asset.skirt.skinW.length; i++) skW[i] = asset.skirt.skinW[i]! / 255;
      skGeo.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(skIdx, 4));
      skGeo.setAttribute('skinWeight', new THREE.BufferAttribute(skW, 4));
      skGeo.setIndex(trimmedTris);
      skGeo.computeVertexNormals();
      bindGarment('skirt', skGeo, botPack.material, true);

      bindGarment('pelvis_bottoms', buildFittedGarmentGeometry(ev, { bitMask: GARMENT_BITS.UNDERWEAR_BOTTOM, offsetM: 0.0028 }), botPack.material);
    } else if (isShorts) {
      bindGarment('pelvis_bottoms', buildFittedGarmentGeometry(ev, { bitMask: GARMENT_BITS.SHORTS, offsetM: 0.0056 }), botPack.material, true);
    } else {
      const splitPelvisY = hipY - 0.04;
      const splitKneeY = kneeY + 0.02;
      bindGarment(
        'pelvis_bottoms',
        buildFittedGarmentGeometry(ev, {
          bitMask: GARMENT_BITS.TROUSERS,
          offsetM: 0.0064,
          minY: splitPelvisY,
          freezeMinYEdge: true,
        }),
        botPack.material,
      );
      bindGarment(
        'thigh',
        buildFittedGarmentGeometry(ev, {
          bitMask: GARMENT_BITS.TROUSERS,
          offsetM: 0.0064,
          minY: splitKneeY,
          maxY: splitPelvisY,
          freezeMinYEdge: true,
          freezeMaxYEdge: true,
        }),
        botPack.material,
      );
      bindGarment(
        'shin',
        buildFittedGarmentGeometry(ev, {
          bitMask: GARMENT_BITS.TROUSERS,
          offsetM: 0.0064,
          maxY: splitKneeY,
          freezeMaxYEdge: true,
        }),
        botPack.material,
      );
    }

    if (pal.shoeStyle !== 'barefoot') {
      const shoeColor = mixHex(ramps.shoes.base, ramps.shoes.deepShade, 0.35);
      const shoePack = createClothingMaterial(shoeColor, 'leather', render, profile);
      trackMat(shoePack.material);
      trackTex(shoePack.map);
      bindGarment(
        'shoes',
        buildFittedGarmentGeometry(ev, { bitMask: GARMENT_BITS.SHOES, offsetM: 0.006, maxY: ankleY + 0.042 * ev.scaleY }),
        shoePack.material,
      );
    }
  }

  // 6. Live Facial Expression, Oral/Throat/Tongue Animation & Blink Controller
  let activeExpr: string = pal.expression ?? 'calm';
  const baselineFatigue = pal.energyPct !== undefined && pal.energyPct < 35 ? clamp((35 - pal.energyPct) / 140, 0, 0.2) : 0;
  let lastStateSig = '';
  let lastOralVisible = false;
  let lastBlinkAmt = 0;

  const syncExpressions = (blinkAmt: number, dtSeconds = 0, elapsedSeconds = 0) => {
    lastBlinkAmt = blinkAmt;
    const qBlink = Math.round(blinkAmt * 20) / 20;
    const baseWeights = resolveExpressionWeights(activeExpr, qBlink, baselineFatigue);
    const oralRes: OralFrameResult = oralRig.update(dtSeconds, elapsedSeconds, {
      skinnedLiningVisible: headMesh.visible,
      baseJawOpen: baseWeights.expr_mouth_open ?? 0,
      expression: activeExpr,
      exertionPct: pal.exertionPct ?? 15,
      hydrationPct: pal.hydrationPct ?? 78,
      speaking: !!pal.speaking,
    });
    lastOralVisible = oralRig.group.visible;

    baseWeights.expr_mouth_open = clamp(oralRes.effectiveJawOpen, 0, 1);
    baseWeights.expr_mouth_wide = Math.max(baseWeights.expr_mouth_wide ?? 0, clamp((oralRes.effectiveJawOpen - 0.32) / 0.68, 0, 0.85));
    baseWeights.expr_nostril_flare = Math.max(baseWeights.expr_nostril_flare ?? 0, oralRes.nostrilFlare);
    baseWeights.expr_neck_strain = Math.max(baseWeights.expr_neck_strain ?? 0, oralRes.neckStrain);

    baseWeights.expr_pout = Math.max(baseWeights.expr_pout ?? 0, oralRes.lipPurse * 0.72);
    const qJaw = Math.round(baseWeights.expr_mouth_open * 40);
    const qHyoid = Math.round(oralRes.hyoidLift * 20);
    const qFlare = Math.round((baseWeights.expr_nostril_flare ?? 0) * 20);
    const sig = `${activeExpr}|${qBlink}|${qJaw}|${qHyoid}|${qFlare}|${oralRes.lipOpen}|${oralRes.lipPurse}|${oralRes.strawDiameterMm}|${oralRes.popsicleMode}`;
    if (sig === lastStateSig) return;
    lastStateSig = sig;
    applyLiveFaceExpressions(ev, headGeo, lashGeo, baseWeights, undefined, undefined, headJoint, oralRes.hyoidLift, oralRes.lipOpen);
    straw.visible = oralRes.strawDiameterMm > 0;
    popsicle.visible = oralRes.popsicleMode !== 'none';
    if (oralRes.lipOpen >= 0 || popsicle.visible) {
      const lipOpen = oralRes.lipOpen >= 0 ? oralRes.lipOpen : oralRes.popsicleMode === 'lick' ? 0.2 : 0;
      const radius = oralRes.strawDiameterMm > 0 ? oralRes.strawDiameterMm * 0.0005 : oralRes.popsicleMode === 'suck' ? 0.006 : 0;
      poseLips(lipOpen, oralRes.effectiveJawOpen, oralRes.lipPurse, radius, contactCenter);
      if (straw.visible) {
        straw.scale.set(radius, 1, radius);
        straw.position.copy(contactCenter).sub(headJoint);
        straw.position.z += strawLength / 2 - 0.005;
      }
      if (popsicle.visible) {
        popsicle.position.copy(contactCenter).sub(headJoint);
        popsicle.rotation.set(0, 0, oralRes.popsicleMode === 'lick' ? Math.PI / 2 - 0.16 : 0.04);
        if (oralRes.popsicleMode === 'lick') {
          popsicle.position.x += 0.024;
          popsicle.position.y += 0.001;
          popsicle.position.z += 0.012;
        } else {
          popsicle.position.y -= 0.003;
          popsicle.position.z += 0.002;
        }
      }
    }
  };
  syncExpressions(0, 0, 0);

  // 7. A-Pose-Aware Skeleton Pose Retargeting
  const tmpParentQ = new THREE.Quaternion();
  const tmpTargetDir = new THREE.Vector3();
  const tmpLocalDir = new THREE.Vector3();
  const tmpRotQ = new THREE.Quaternion();
  let lastPose: SkeletonPose | null = null;

  const aimBoneToward = (boneIdx: number, worldDir: THREE.Vector3, slerpAlpha = 1.0) => {
    const restDir = restWorldDirs[boneIdx];
    const bone = bones[boneIdx];
    const parentIdx = parents[boneIdx]!;
    if (!restDir || !bone || parentIdx < 0) return;

    bones[parentIdx]!.getWorldQuaternion(tmpParentQ);
    tmpLocalDir.copy(worldDir).normalize().applyQuaternion(tmpParentQ.invert());
    tmpRotQ.setFromUnitVectors(restDir, tmpLocalDir);
    if (slerpAlpha < 0.999) bone.quaternion.slerp(tmpRotQ, slerpAlpha);
    else bone.quaternion.copy(tmpRotQ);
    bone.updateMatrixWorld(true);
  };

  const applyPose = (pose: SkeletonPose) => {
    lastPose = pose;
    for (const b of bones) b.quaternion.identity();
    bones[0]!.position.copy(restWorldPositions[0]!);
    root.updateMatrixWorld(true);

    const midHipY = (pose.rHip.y + pose.lHip.y) * 0.5;
    const midHipX = (pose.rHip.x + pose.lHip.x) * 0.5;
    const midShX = (pose.rShoulder.x + pose.lShoulder.x) * 0.5;

    const spineLeanX = clamp((midShX - midHipX) * 1.6, -0.35, 0.35);
    const hipDrop = clamp((midHipY - 0.508) * 1.4, -0.1, 0.45);
    bones[0]!.position.y = restWorldPositions[0]!.y - hipDrop * 0.45;
    if (hipDrop > 0.04) bones[1]!.rotation.x = hipDrop * 0.35;
    bones[1]!.rotation.z = -spineLeanX;
    root.updateMatrixWorld(true);

    const headYaw = clamp((pose.nose.x - pose.neck.x) * 2.2, -0.42, 0.42);
    const headPitch = clamp((pose.nose.y - (pose.neck.y - 0.072)) * 1.8, -0.28, 0.32);
    bones[4]!.rotation.set(headPitch, headYaw, clamp(-spineLeanX * 0.25, -0.2, 0.2));

    const dir2d = (a: { x: number; y: number }, b: { x: number; y: number }, zBias: number) =>
      tmpTargetDir.set(b.x - a.x, -(b.y - a.y), zBias).normalize();

    aimBoneToward(6, dir2d(pose.lShoulder, pose.lElbow, 0.02), 0.92);
    aimBoneToward(7, dir2d(pose.lElbow, pose.lWrist, 0.06), 0.95);
    aimBoneToward(10, dir2d(pose.rShoulder, pose.rElbow, 0.02), 0.92);
    aimBoneToward(11, dir2d(pose.rElbow, pose.rWrist, 0.06), 0.95);

    const lLegBendZ = clamp(hipDrop * 1.15, 0, 0.95);
    const rLegBendZ = clamp(hipDrop * 1.15, 0, 0.95);
    aimBoneToward(13, dir2d(pose.lHip, pose.lKnee, lLegBendZ), 0.95);
    aimBoneToward(14, dir2d(pose.lKnee, pose.lAnkle, -lLegBendZ * 0.72), 0.95);
    aimBoneToward(16, dir2d(pose.rHip, pose.rKnee, rLegBendZ), 0.95);
    aimBoneToward(17, dir2d(pose.rKnee, pose.rAnkle, -rLegBendZ * 0.72), 0.95);

    root.updateMatrixWorld(true);
  };

  const baseChestScaleY = 1.0;
  const update = (dtSeconds: number, elapsedSeconds: number) => {
    const breath = Math.sin(elapsedSeconds * 1.75) * (0.012 + clamp((pal.exertionPct ?? 15) / 100, 0, 1) * 0.008);
    bones[2]!.scale.set(1 + breath * 0.4, baseChestScaleY, 1 + breath * 0.5);
    bones[5]!.position.y = restWorldPositions[5]!.y - restWorldPositions[2]!.y + breath * 0.25;
    bones[9]!.position.y = restWorldPositions[9]!.y - restWorldPositions[2]!.y + breath * 0.25;

    const blinkPeriod = baselineFatigue > 0.08 ? 3.2 : 4.1;
    const blinkDur = baselineFatigue > 0.08 ? 0.22 : 0.16;
    const blinkCycle = elapsedSeconds % blinkPeriod;
    const blinkAmt = blinkCycle > blinkPeriod - blinkDur ? Math.sin(((blinkCycle - (blinkPeriod - blinkDur)) / blinkDur) * Math.PI) : 0;
    syncExpressions(blinkAmt, dtSeconds, elapsedSeconds);

    const saccadeX = Math.sin(elapsedSeconds * 0.7) * 0.012 + Math.sin(elapsedSeconds * 2.1) * 0.005;
    const saccadeY = Math.cos(elapsedSeconds * 0.55) * 0.008;
    lEyeMesh.rotation.set(saccadeY, saccadeX, 0);
    rEyeMesh.rotation.set(saccadeY, saccadeX, 0);
  };

  const getJointWorldPositions = (): JointWorldMap => {
    root.updateMatrixWorld(true);
    const out: JointWorldMap = {};
    const wp = (boneIdx: number) => bones[boneIdx]!.getWorldPosition(new THREE.Vector3());

    out.neck = wp(3);
    out.head = wp(4);
    out.rShoulder = wp(10);
    out.rElbow = wp(11);
    out.rWrist = wp(12);
    out.lShoulder = wp(6);
    out.lElbow = wp(7);
    out.lWrist = wp(8);
    out.rHip = wp(16);
    out.rKnee = wp(17);
    out.rAnkle = wp(18);
    out.lHip = wp(13);
    out.lKnee = wp(14);
    out.lAnkle = wp(15);

    const wHeadQ = bones[4]!.getWorldQuaternion(new THREE.Quaternion());
    const noseLocal = new THREE.Vector3(0, ev.eyeCenterL.y - headJoint.y - 0.025, 0.112).applyQuaternion(wHeadQ);
    out.nose = out.head.clone().add(noseLocal);
    out.lEye = lEyeMesh.getWorldPosition(new THREE.Vector3());
    out.rEye = rEyeMesh.getWorldPosition(new THREE.Vector3());
    const earOffset = headRx * 0.96;
    out.lEar = out.head.clone().add(new THREE.Vector3(earOffset, ev.eyeCenterL.y - headJoint.y - 0.005, -0.01).applyQuaternion(wHeadQ));
    out.rEar = out.head.clone().add(new THREE.Vector3(-earOffset, ev.eyeCenterR.y - headJoint.y - 0.005, -0.01).applyQuaternion(wHeadQ));

    return out as Partial<Record<HumanoidJointKey, THREE.Vector3>>;
  };

  const getBoundingMetrics = () => {
    root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const minY = 0;
    const crownWorld = new THREE.Vector3(0, maxHy + 0.02, 0).applyMatrix4(headBone.matrixWorld);
    box.expandByObject(headBone);
    const maxY = Math.max(crownWorld.y, box.max.y, 0.5);
    const height = Math.max(0.4, maxY - minY);
    return {
      minY,
      maxY,
      centerY: minY + height * 0.5,
      height,
    };
  };

  const setExpression = (expr: string) => {
    activeExpr = expr;
    lastStateSig = '';
    syncExpressions(0, 0, 0);
    if (lastPose) applyPose(lastPose);
  };

  const setOralState = (state: Partial<OralAnimationInput>) => {
    oralRig.setOralState(state);
    lastStateSig = '';
    syncExpressions(0, 0.05, 0);
  };

  const getOralDebugMetrics = () => oralRig.getDebugMetrics();

  const _visHeadPos = new THREE.Vector3();
  const _visCamPos = new THREE.Vector3();
  const _visHeadQuat = new THREE.Quaternion();
  const _visHeadFwd = new THREE.Vector3();
  const _visToCam = new THREE.Vector3();

  const updateVisibility = (camera?: THREE.Camera) => {
    if (!camera || !headMesh.visible) {
      lEyeMesh.visible = rEyeMesh.visible = lashMesh.visible = true;
      oralRig.group.visible = lastOralVisible;
      return;
    }
    headBone.updateWorldMatrix(true, false);
    headBone.getWorldPosition(_visHeadPos);
    headBone.getWorldQuaternion(_visHeadQuat);
    camera.getWorldPosition(_visCamPos);
    _visHeadFwd.set(0, 0, 1).applyQuaternion(_visHeadQuat).normalize();
    _visToCam.subVectors(_visCamPos, _visHeadPos).normalize();
    const isBackFacing = _visHeadFwd.dot(_visToCam) < -0.65;
    oralRig.group.visible = !isBackFacing && lastOralVisible;
    const eyesVisible = !isBackFacing && lastBlinkAmt < 0.94;
    lEyeMesh.visible = eyesVisible;
    rEyeMesh.visible = eyesVisible;
    lashMesh.visible = !isBackFacing;
  };

  const dispose = () => {
    oralRig.dispose();
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
  };

  return {
    kind: 'procedural',
    root,
    applyPose,
    setExpression,
    setOralState,
    getOralDebugMetrics,
    update,
    updateVisibility,
    getJointWorldPositions,
    getBoundingMetrics,
    dispose,
  };
}
