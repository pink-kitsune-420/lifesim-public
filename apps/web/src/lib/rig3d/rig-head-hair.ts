import * as THREE from 'three';
import { FORELOCK, fringeCovers } from './species-crests-builder';
import { rigFeatureFlags, type HairBackId, type HairBangsId, type HairTextureId, type RigPalette } from '@lifesim/bundled';
import { buildEyewear } from './eyewear';
import { buildUniversalHairSlots, type UniversalHeadHairAnchors } from './hair-builder';
import type { RigStyleProfile } from './style-profile';
import type { DecodedHumanAsset, EvaluatedUniversalHuman } from './universal-human-data';

export interface HeadPropsResult {
  straw: THREE.Mesh;
  popsicle: THREE.Group;
  parametricProp: THREE.Group;
  paramBodyMat: THREE.MeshPhysicalMaterial;
  paramBodyMesh: THREE.Mesh;
  paramTipMesh: THREE.Mesh;
  paramHandleMesh: THREE.Mesh;
}

export function buildHeadProps(params: {
  facialGroup: THREE.Group;
  headBone: THREE.Bone;
  ev: EvaluatedUniversalHuman;
  headJoint: THREE.Vector3;
  pal: RigPalette;
  headRx: number;
  lEyePos: THREE.Vector3;
  rEyePos: THREE.Vector3;
  shieldFront?: number;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
}): HeadPropsResult {
  const { facialGroup, headBone, ev, headJoint, pal, headRx, lEyePos, rEyePos, shieldFront, trackGeo, trackMat } = params;

  const strawLength = 0.058;
  const straw = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.01, 0.01, strawLength, 32, 1, true)),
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

  // Unified parametric cylinder/oval prop rig (cylinders, ovals, lollipops, spoons, cups)
  const parametricProp = new THREE.Group();
  parametricProp.name = 'parametric_prop';
  const paramBodyMat = trackMat(new THREE.MeshPhysicalMaterial({ color: '#7ab8c4', roughness: 0.32, clearcoat: 0.35 }));
  const paramBodyMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.01, 32, 1, false)), paramBodyMat);
  paramBodyMesh.name = 'parametric_prop_body';
  paramBodyMesh.rotation.x = Math.PI / 2;
  const paramTipMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.01, 24, 16)), paramBodyMat);
  paramTipMesh.name = 'parametric_prop_tip';
  const paramHandleMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0032, 0.0032, 0.045, 16)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#d9ae76', roughness: 0.72 })),
  );
  paramHandleMesh.name = 'parametric_prop_handle';
  paramHandleMesh.rotation.x = Math.PI / 2;
  parametricProp.add(paramBodyMesh, paramTipMesh, paramHandleMesh);
  parametricProp.visible = false;
  facialGroup.add(parametricProp);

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

  // 4b. Optional 3D Glasses Accessory
  const glassesStyle = pal.glassesStyle ?? (pal.glasses ? 'square' : 'none');
  if (glassesStyle !== 'none') {
    headBone.add(buildEyewear(glassesStyle, lEyePos, rEyePos, headRx, shieldFront, trackGeo, trackMat));
  }

  return { straw, popsicle, parametricProp, paramBodyMat, paramBodyMesh, paramTipMesh, paramHandleMesh };
}

export interface ComputedHeadAnchors {
  hairAnchors: UniversalHeadHairAnchors;
  headRx: number;
  headRz: number;
  headH: number;
  maxHy: number;
  shoulderFall: number;
}

/** How far an ordinary chin is below the eyes, against how far the crown is above them. */
const CHIN_BELOW_EYES = 1.14;

/**
 * Compute head-bone-local cranium bounds strictly above eyes/nose + nose-free skull samples for collision-free hair fitting.
 * Always populates backDepth/frontDepth over the shoulder band so live hair-length swaps work even starting from buzz/cropped.
 */
export function computeHeadHairAnchors(
  headGeo: THREE.BufferGeometry,
  asset: DecodedHumanAsset,
  ev: EvaluatedUniversalHuman,
  headJoint: THREE.Vector3,
  restWorldPositions: readonly THREE.Vector3[],
): ComputedHeadAnchors {
  const craniumMinY = ev.eyeCenterL.y - headJoint.y + 0.016;
  // A brow stands out past the eyes by most of the distance between them and the middle. A horse's nose starts as high
  // as its brow and goes on well past that; hair fitted over it would hang in front of the eyes.
  const browZ = ev.eyeCenterL.z - headJoint.z + Math.abs(ev.eyeCenterL.x) * 1.15;
  let minHx = Infinity,
    maxHx = -Infinity;
  let minHz = Infinity,
    maxHz = -Infinity;
  let maxHy = -Infinity,
    minChinHy = Infinity;
  const skullPts: number[] = [];
  const headPosAttr = headGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < asset.headSrc.length; i++) {
    const source = asset.headSrc[i]! * 3;
    if (ev.cranium && source >= ev.cranium.length) continue;
    const lx = (ev.cranium?.[source] ?? headPosAttr.getX(i)) - headJoint.x;
    const ly = (ev.cranium?.[source + 1] ?? headPosAttr.getY(i)) - headJoint.y;
    const lz = (ev.cranium?.[source + 2] ?? headPosAttr.getZ(i)) - headJoint.z;
    if (ly > maxHy) maxHy = ly;
    if (lz > 0.045 && ly < minChinHy) minChinHy = ly;
    if (ly > craniumMinY && lz > browZ) continue;
    if (ly > craniumMinY) {
      if (lx < minHx) minHx = lx;
      if (lx > maxHx) maxHx = lx;
      if (lz < minHz) minHz = lz;
      if (lz > maxHz) maxHz = lz;
    }
    const isNoseCone = ly < craniumMinY && lz > 0.072 && Math.abs(lx) < 0.036;
    if ((ly > -0.015 || (lz < -0.01 && ly > -0.068)) && !isNoseCone) {
      skullPts.push(lx, ly, lz);
    }
  }
  const headRx = Math.max(0.068, (maxHx - minHx) * 0.5);
  const headRz = Math.max(0.088, (maxHz - minHz) * 0.5);
  // Hair is fitted to the skull. A style with a short chin mustn't pull the whole head of hair up with it.
  const eyesY = ev.eyeCenterL.y - headJoint.y;
  const minBaseY = Number.isFinite(minChinHy) ? Math.min(minChinHy, eyesY - CHIN_BELOW_EYES * (maxHy - eyesY)) : -0.055;
  const headH = Math.max(0.18, maxHy - minBaseY);
  const skullCenterZ = (minHz + maxHz) * 0.5;
  const shoulderFall = headJoint.y - restWorldPositions[6]!.y;
  const backDepth = new Float32Array(12);
  const frontDepth = new Float32Array(12);
  for (let j = 0; j < ev.bodyPos.length; j += 3) {
    if (Math.abs(ev.bodyPos[j]! - headJoint.x) > 0.15) continue;
    const i = Math.floor(((headJoint.y - ev.bodyPos[j + 1]!) / shoulderFall) * 4);
    if (i < 0 || i >= backDepth.length) continue;
    backDepth[i] = Math.max(backDepth[i]!, headJoint.z - ev.bodyPos[j + 2]!);
    if (Math.abs(ev.bodyPos[j]! - headJoint.x) > 0.058) frontDepth[i] = Math.max(frontDepth[i]!, ev.bodyPos[j + 2]! - headJoint.z);
  }
  const hairAnchors: UniversalHeadHairAnchors = {
    shoulderFall,
    backDepth,
    frontDepth,
    headRx,
    headRz,
    headH,
    origin: new THREE.Vector3(0, minBaseY, skullCenterZ),
    skullCenterZ,
    skullSamples: new Float32Array(skullPts),
  };
  return { hairAnchors, headRx, headRz, headH, maxHy, shoulderFall };
}

/** Fold dressed garment front depth into the quarter-shoulder rows used by hair fitting. */
export function foldGarmentDepthIntoHairAnchors(
  hairAnchors: UniversalHeadHairAnchors,
  headJoint: THREE.Vector3,
  shoulderFall: number,
  garmentGeometries: readonly THREE.BufferGeometry[],
): void {
  const front = hairAnchors.frontDepth!;
  for (const geo of garmentGeometries) {
    const pos = geo.getAttribute('position');
    for (let j = 0; j < pos.count; j++) {
      const dx = Math.abs(pos.getX(j) - headJoint.x);
      if (dx > 0.15 || dx <= 0.058) continue;
      const i = Math.floor(((headJoint.y - pos.getY(j)) / shoulderFall) * 4);
      if (i >= 0 && i < front.length) front[i] = Math.max(front[i]!, pos.getZ(j) - headJoint.z);
    }
  }
}

export function resolveHairSlotIds(pal: RigPalette): { bangs: HairBangsId; back: HairBackId; texture: HairTextureId } {
  const bangs: HairBangsId = (pal.hairBangs as HairBangsId | undefined) ?? 'curtain';
  const back: HairBackId =
    (pal.hairBack as HairBackId | undefined) ??
    (pal.hairStyle === 'long' ? 'mid-back' : pal.hairStyle === 'wavy' ? 'shoulder' : pal.hairStyle === 'short' ? 'cropped' : 'chin-bob');
  const texture: HairTextureId = (pal.hairTexture as HairTextureId | undefined) ?? 'straight';
  return { bangs, back, texture };
}

export interface HairController {
  mountGroup: THREE.Group;
  getRoot: () => THREE.Group;
  setVisible: (v: boolean) => void;
  rebuild: (nextPal: RigPalette) => boolean;
  dispose: () => void;
}

/** Owns the mounted hair slot group so hair style/bangs/back/texture edits rebuild only hair meshes. */
export function createHairController(params: {
  headBone: THREE.Bone;
  skeleton: THREE.Skeleton;
  fitScope?: object;
  pal: RigPalette;
  hairAnchors: UniversalHeadHairAnchors;
  profile: RigStyleProfile;
  hairMat: THREE.Material;
  strandMat: THREE.Material;
  accentMat: THREE.Material;
  addTrackedMesh: (mesh: THREE.Mesh, outline?: boolean) => THREE.Mesh;
}): HairController {
  const { headBone, skeleton, fitScope, hairAnchors, profile, hairMat, strandMat, accentMat, addTrackedMesh } = params;
  const mountGroup = new THREE.Group();
  mountGroup.name = 'hair_mount';
  headBone.add(mountGroup);

  let currentSlots = buildUniversalHairSlots({
    skeleton,
    fitScope,
    pal: params.pal,
    anchors: hairAnchors,
    profile,
    ...resolveHairSlotIds(params.pal),
    hairMat,
    strandMat,
    accentMat,
    addTrackedMesh,
  });
  let currentGeos = [...currentSlots.geometries];
  mountGroup.add(currentSlots.root);

  const disposeCurrent = () => {
    currentSlots.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.userData?.isOutline && !(obj as THREE.SkinnedMesh).isSkinnedMesh) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
    mountGroup.remove(currentSlots.root);
    for (const g of new Set(currentGeos)) g.dispose();
    currentGeos = [];
  };

  return {
    mountGroup,
    getRoot: () => currentSlots.root,
    setVisible(v: boolean) {
      mountGroup.visible = v;
      currentSlots.root.visible = v;
    },
    rebuild(nextPal: RigPalette): boolean {
      const wasVisible = mountGroup.visible && currentSlots.root.visible;
      disposeCurrent();
      currentSlots = buildUniversalHairSlots({
        skeleton,
        fitScope,
        pal: nextPal,
        anchors: hairAnchors,
        profile,
        ...resolveHairSlotIds(nextPal),
        hairMat,
        strandMat,
        accentMat,
        addTrackedMesh,
      });
      currentGeos = [...currentSlots.geometries];
      currentSlots.root.visible = wasVisible;
      mountGroup.add(currentSlots.root);
      mountGroup.visible = wasVisible;
      const forelock = headBone.getObjectByName(FORELOCK);
      if (forelock) forelock.visible = !fringeCovers(resolveHairSlotIds(nextPal).bangs);
      return true;
    },
    dispose() {
      disposeCurrent();
      headBone.remove(mountGroup);
    },
  };
}
