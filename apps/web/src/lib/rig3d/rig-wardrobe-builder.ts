import * as THREE from 'three';
import { hemOf, mixHex, type CharacterRamps, type Garb, type RigPalette } from '@lifesim/bundled';
import type { ArtStyleRender } from '@lifesim/images';
import type { BendPanel } from './bend-panels';
import { trunkWaist } from './centaur-waist';
import { createContactReader } from './contact-reader';
import { createFabricMotion } from './fabric-motion';
import { buildFootwear } from './fitted-footwear';
import { createFittedPressure, fittedPaintPoint } from './fitted-pressure';
import { createGarmentAdjustments, type GarmentAdjustments } from './garment-adjustments';
import { cloakGeometry, cutSkirt, garbFrame, heightOf, hoodGeometry, paintGarb, placeGarb } from './garb-3d';
import { createGarmentMotion } from './garment-motion';
import { createJacketDressing, type JacketDressing } from './jacket-dressing';
import { trimResidual } from './mobility';
import { clamp } from './rig-surface-math';
import type { SoftTissueSystem } from './soft-tissue';
import type { RigStyleProfile } from './style-profile';
import {
  buildFittedGarmentGeometry,
  GARMENT_BITS,
  garmentSourceIndices,
  type DecodedHumanAsset,
  type EvaluatedUniversalHuman,
  type GarmentSliceOptions,
} from './universal-human-data';
import { createClothingMaterial, type ClothingFabricKind } from './universal-human-material';
import { attachDqsCpuSkinning } from './dqs-skinning';

export interface ClothingColorSlot {
  pack: { material: THREE.MeshStandardMaterial; map: THREE.Texture };
  fabric: ClothingFabricKind;
  source: 'top' | 'bottom' | 'topAccent';
}

export interface BuildRigWardrobeDeps {
  root: THREE.Group;
  skeleton: THREE.Skeleton;
  bones: THREE.Bone[];
  restWorldPositions: THREE.Vector3[];
  ev: EvaluatedUniversalHuman;
  asset: DecodedHumanAsset;
  torsoGeo: THREE.BufferGeometry;
  torsoMesh: THREE.SkinnedMesh;
  pal: RigPalette;
  ramps: CharacterRamps;
  render: ArtStyleRender;
  profile: RigStyleProfile;
  isUncensoredAdult: boolean;
  isBasewear: boolean;
  wearTop: boolean;
  topOff: boolean;
  bottomOff: boolean;
  stowed: boolean;
  isShorts: boolean;
  isSkirt: boolean;
  isDress: boolean;
  /** Layered clothes in place of a top and bottom. */
  garb?: Garb;
  isHoodieOrBlazer: boolean;
  topStyle: string;
  bottomStyle: string;
  topBit: number;
  adjustable: boolean;
  zipper: boolean;
  shoesOn: boolean;
  path: ReturnType<typeof import('@lifesim/bundled').outerwearPath>;
  hasResidual: boolean;
  equipmentLegs: boolean;
  hideBipedalLegs: boolean;
  lowerBody: import('./body-plan').LowerBodyPlanId;
  outlineWeight: number;
  inkFull: boolean;
  hairAccentPack?: { material: THREE.MeshStandardMaterial; map: THREE.Texture };
  attachSkinnedOutline: (
    name: string,
    geo: THREE.BufferGeometry,
    masked?: boolean,
    visibleIn3D?: boolean,
    sourceMesh?: THREE.Object3D,
  ) => THREE.SkinnedMesh | null;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  trackTex: <T extends THREE.Texture>(t: T) => T;
  getSoftTissue: () => SoftTissueSystem | null;
  restoreElbows: () => void;
  getResumeElbows: () => (() => void) | undefined;
}

export interface RigWardrobeResult {
  hipY: number;
  kneeY: number;
  ankleY: number;
  currentEase: number;
  currentDrape: number;
  setEaseDrape: (ease: number, drape: number) => void;
  previewRefitters: Array<(shape?: EvaluatedUniversalHuman) => void>;
  refitters: Array<(easeChanged: boolean) => void>;
  fabric: ReturnType<typeof createFabricMotion>;
  pressure: ReturnType<typeof createFittedPressure>;
  garments: ReturnType<typeof createGarmentMotion>;
  footwear?: THREE.SkinnedMesh;
  thighs?: THREE.SkinnedMesh;
  cuffs?: THREE.SkinnedMesh;
  skirtPanel?: THREE.SkinnedMesh;
  trunkPanel?: ReturnType<typeof trunkWaist>;
  panelPaint?: ReturnType<typeof fittedPaintPoint>;
  dressing?: JacketDressing;
  adjustments?: GarmentAdjustments;
  bendPanels: BendPanel[];
  armPanels: THREE.SkinnedMesh[];
  garmentGeometries: THREE.BufferGeometry[];
  garmentMeshes: Set<THREE.Object3D>;
  getPosedSoleY: (toFloor?: THREE.Matrix4) => number | undefined;
  updateColors: (nextPal: RigPalette, nextRamps: CharacterRamps) => boolean;
}

export function buildRigWardrobe(deps: BuildRigWardrobeDeps): RigWardrobeResult {
  const {
    root,
    skeleton,
    bones,
    restWorldPositions,
    ev,
    asset,
    torsoGeo,
    torsoMesh,
    pal,
    ramps,
    render,
    profile,
    isUncensoredAdult,
    isBasewear,
    wearTop,
    topOff,
    bottomOff,
    stowed,
    isShorts,
    isSkirt,
    isDress,
    garb,
    isHoodieOrBlazer,
    topStyle,
    bottomStyle,
    topBit,
    adjustable,
    zipper,
    shoesOn,
    path,
    hasResidual,
    equipmentLegs,
    hideBipedalLegs,
    lowerBody,
    outlineWeight,
    inkFull,
    hairAccentPack,
    attachSkinnedOutline,
    trackGeo,
    trackMat,
    trackTex,
    getSoftTissue,
    restoreElbows,
    getResumeElbows,
  } = deps;

  const hipY = restWorldPositions[13]!.y;
  const kneeY = restWorldPositions[14]!.y;
  const ankleY = restWorldPositions[15]!.y;

  let currentEase = pal.garmentEasePct ?? 0;
  let currentDrape = pal.garmentDrapePct ?? 0;
  const easeScale = () => 1 + currentEase * 0.005;
  const previewRefitters: Array<(shape?: EvaluatedUniversalHuman) => void> = [];
  const refitters: Array<(easeChanged: boolean) => void> = [];
  const fitted = (opts: GarmentSliceOptions) => {
    const tension = () => (opts.drapeStrength === undefined ? 0 : clamp(opts.drapeStrength + currentDrape * 0.003, 0, 1));
    const geo = buildFittedGarmentGeometry(ev, opts, {
      ease: easeScale(),
      drapeStrength: tension(),
      register(fit) {
        if (opts.drapeStrength !== undefined) {
          previewRefitters.push((shape) => {
            fit(easeScale(), tension(), shape);
            geo.computeBoundingBox();
          });
        }
        refitters.push((easeChanged) => {
          if (!easeChanged && opts.drapeStrength === undefined) return;
          fit(easeScale(), tension());
          geo.computeBoundingBox();
          getSoftTissue()?.refit(geo);
        });
      },
    });
    return geo;
  };

  let trunkPanel: ReturnType<typeof trunkWaist> | undefined;
  let panelPaint: ReturnType<typeof fittedPaintPoint>;
  const baseBottom = () => {
    const panel = fitted({ bitMask: GARMENT_BITS.UNDERWEAR_BOTTOM, offsetM: 0.0028 });
    if (!hideBipedalLegs) return panel;
    const waist = trunkWaist(panel, restWorldPositions[0]!, ev.scaleXZ, lowerBody);
    trunkPanel = waist;
    panelPaint = fittedPaintPoint(panel, ev.bodyPos);
    refitters.push((easeChanged) => {
      if (easeChanged) {
        waist.refit();
        getSoftTissue()?.refit(waist.geometry);
      }
    });
    return waist.geometry;
  };

  const garmentsRef: { current?: ReturnType<typeof createGarmentMotion> } = {};
  const fabric = createFabricMotion(
    bones,
    ev.scaleXZ ?? 1,
    () => {
      if (garmentsRef.current?.heldPanel) garmentsRef.current.cancel();
    },
    torsoMesh,
  );
  const pressure = createFittedPressure(torsoGeo, asset.torsoSrc);
  const garments = createGarmentMotion(fabric, pressure, restoreElbows);
  garmentsRef.current = garments;

  let footwear: THREE.SkinnedMesh | undefined;
  const soleIndices = new WeakMap<THREE.BufferAttribute | THREE.InterleavedBufferAttribute, number[]>();
  const solePoint = new THREE.Vector3();
  const soleVertices = createContactReader();
  let thighs: THREE.SkinnedMesh | undefined;
  let cuffs: THREE.SkinnedMesh | undefined;
  const footTransform = new THREE.Matrix4();

  function getPosedSoleY(toFloor?: THREE.Matrix4) {
    let lowest = Infinity;
    const measureFoot = (mesh: THREE.SkinnedMesh) => {
      const positions = mesh.geometry.getAttribute('position');
      let indices = soleIndices.get(positions);
      if (!indices) {
        const limit = ankleY + (mesh === cuffs ? 0.11 : 0.042) * ev.scaleY;
        const index = mesh.geometry.index;
        const used = new Set<number>();
        for (let j = 0; j < (index?.count ?? positions.count); j++) {
          const i = index ? index.getX(j) : j;
          if (positions.getY(i) <= limit) used.add(i);
        }
        indices = [...used];
        soleIndices.set(positions, indices);
      }
      const transform = toFloor ? footTransform.multiplyMatrices(toFloor, mesh.matrixWorld) : mesh.matrixWorld;
      const read = soleVertices(mesh);
      for (const i of indices) {
        read(i, solePoint).applyMatrix4(transform);
        lowest = Math.min(lowest, solePoint.y);
      }
    };
    measureFoot(torsoMesh);
    if (footwear?.visible) measureFoot(footwear);
    if (toFloor && cuffs?.visible) measureFoot(cuffs);
    return Number.isFinite(lowest) ? lowest : undefined;
  }

  let dressing: JacketDressing | undefined;
  let adjustments: GarmentAdjustments | undefined;
  const bendPanels: BendPanel[] = [];
  const armPanels: THREE.SkinnedMesh[] = [];
  const garmentGeometries: THREE.BufferGeometry[] = [];
  const garmentMeshes = new Set<THREE.Object3D>();
  let skirtPanel: THREE.SkinnedMesh | undefined;

  const frame = garb && garbFrame(bones, restWorldPositions);
  /** Cloth painted with the garb's layers. The dye comes from the garb, so the material itself is white. */
  const garbCloth = (fabricKind: ClothingFabricKind, paint: Parameters<typeof paintGarb>[1]) => {
    const pack = createClothingMaterial('#ffffff', fabricKind, render, profile);
    paintGarb(pack.material, paint);
    trackMat(pack.material);
    trackTex(pack.map);
    return pack.material;
  };

  const colorSlots: ClothingColorSlot[] = [];
  const trackColorSlot = (
    pack: { material: THREE.MeshStandardMaterial; map: THREE.Texture },
    fabricKind: ClothingFabricKind,
    source: ClothingColorSlot['source'],
  ) => {
    colorSlots.push({ pack, fabric: fabricKind, source });
  };

  if (hairAccentPack) {
    trackColorSlot(hairAccentPack, 'silk', 'topAccent');
  }

  const bindGarment = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, addOutline = false) => {
    geo.computeBoundingBox();
    if (frame && !geo.getAttribute('aGarb')) placeGarb(geo, frame);
    trackGeo(geo);
    if (hasResidual) trimResidual(geo, pal, bones, restWorldPositions, equipmentLegs);
    garmentGeometries.push(geo);
    const mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.bind(skeleton);
    attachDqsCpuSkinning(mesh);
    root.add(mesh);
    garmentMeshes.add(mesh);
    mesh.updateMatrixWorld(true);
    if (garmentSourceIndices(geo)) {
      pressure.register(mesh);
      if (name === 'torso_clothing' || name === 'stowed_jacket' || name === 'jacket_lining' || name === 'underwear_top') armPanels.push(mesh);
    }
    if (!isBasewear && !isUncensoredAdult) {
      if (name === 'torso_clothing' || name === 'stowed_jacket')
        garments.register(mesh, 'lifesim.look.topLayer', {
          grip: new THREE.Vector3(restWorldPositions[9]!.x * 0.75, hipY + (restWorldPositions[2]!.y - hipY) * 0.42, 0.15),
        });
      if (name === 'shoes') garments.register(mesh, 'lifesim.look.shoeLayer', { rigid: true });
      if (name === 'skirt' || name === 'thigh' || name === 'shin' || (name === 'pelvis_bottoms' && !isSkirt))
        garments.register(mesh, isDress ? 'lifesim.look.topLayer' : 'lifesim.look.bottomLayer', {
          travel: name === 'skirt' ? 0.07 : 0.035,
          secondary: name === 'skirt' ? 'tube' : undefined,
        });
      if (name === 'cloak') garments.register(mesh, 'lifesim.look.topLayer', { travel: 0.07, secondary: 'back' });
    }
    const outline = attachSkinnedOutline(name, geo, false, (addOutline && outlineWeight >= 0.45) || inkFull, mesh);
    if (outline) garmentMeshes.add(outline);
    if (name === 'thigh' || name === 'shin' || name === 'pelvis_bottoms') {
      mesh.userData.inkGroup = 'pelvis_bottoms';
      bendPanels.push({ mesh, outline });
    }
    return mesh;
  };

  if (isUncensoredAdult) {
    // Clean unoccluded MakeHuman mannequin torso/pelvis for external 18+ mod attachments.
  } else if (isBasewear) {
    const bwColor = pal.underwearColor || pal.topAccent || '#2d3342';
    const bwPack = createClothingMaterial(bwColor, 'knit', render, profile);
    trackMat(bwPack.material);
    trackTex(bwPack.map);
    trackColorSlot(bwPack, 'knit', 'topAccent');

    if (wearTop && pal.underwearTop !== 'none') {
      bindGarment('underwear_top', fitted({ bitMask: GARMENT_BITS.UNDERWEAR_TOP, offsetM: 0.0028, drapeStrength: 0.45 }), bwPack.material);
    }
    bindGarment('underwear_bottom', baseBottom(), bwPack.material);
  } else {
    const waist = isShorts ? { bitMask: GARMENT_BITS.SHORTS, offsetM: 0.0056 } : { bitMask: GARMENT_BITS.TROUSERS, offsetM: 0.0064 };
    const join = bottomOff || isSkirt ? { bitMask: GARMENT_BITS.UNDERWEAR_BOTTOM, offsetM: 0.0028 } : waist;
    if (topOff && !stowed) {
      const base = createClothingMaterial('#475569', 'knit', render, profile);
      trackMat(base.material);
      trackTex(base.map);
      bindGarment('underwear_top', fitted({ bitMask: GARMENT_BITS.UNDERWEAR_TOP, offsetM: 0.0028, drapeStrength: 0.45, join }), base.material);
    } else {
      const topFabric: ClothingFabricKind = isHoodieOrBlazer ? 'fleece' : 'cotton';
      const topPack = createClothingMaterial(ramps.top.base, topFabric, render, profile);
      trackMat(topPack.material);
      trackTex(topPack.map);
      if (!garb) trackColorSlot(topPack, topFabric, 'top');
      const garbTop = garb && garbCloth('cotton', garb);
      const padded = !!garb?.layers.some((l) => l.cloth === 'quilted');

      if (path) {
        const tee = createClothingMaterial('#e2e8f0', 'cotton', render, profile);
        trackMat(tee.material);
        trackTex(tee.map);
        bindGarment(
          'jacket_lining',
          fitted({ bitMask: GARMENT_BITS.TEE, lining: true, offsetM: 0.0029, drapeStrength: 0.6, join: isSkirt && !bottomOff ? undefined : join }),
          tee.material,
        );
      }
      const shell = bindGarment(
        stowed ? 'stowed_jacket' : 'torso_clothing',
        fitted({
          bitMask: topBit,
          splitFront: !!path,
          join: garb || (isSkirt && !bottomOff) ? undefined : join,
          offsetM: garb ? (padded ? 0.0125 : 0.0085) : isHoodieOrBlazer ? 0.0072 : 0.0056,
          drapeStrength: isHoodieOrBlazer || garb ? 0.88 : 0.68,
        }),
        garbTop || topPack.material,
        true,
      );
      if (adjustable) {
        topPack.material.vertexColors = true;
        const tab = zipper
          ? new THREE.Mesh(
              trackGeo(new THREE.BoxGeometry(0.017, 0.032, 0.009)),
              trackMat(new THREE.MeshStandardMaterial({ color: 0xf0b352, metalness: 0.45, roughness: 0.33 })),
            )
          : undefined;
        if (tab) {
          tab.name = 'zipper_tab';
          root.add(tab);
          garmentMeshes.add(tab);
          garments.register(tab, 'lifesim.look.topLayer', { rigid: true });
        }
        adjustments = createGarmentAdjustments(shell, topStyle, restWorldPositions, tab, garments, () => getResumeElbows()?.());
        adjustments.set(stowed ? pal.stowedJacket!.handles : (pal.garmentAdjustments ?? {}));
        if (path && !pal.handlingHeadwear && !pal.handlingBag)
          dressing = createJacketDressing(root, shell, tab, adjustments, restWorldPositions, stowed, garments.cancel, path);
      }
    }
    if (bottomOff) {
      // On non-biped lowers (centaur, lamia, arachne, merfolk, cecaelia), blend the waist transition
      // with the upper tunic/shirt hem instead of wrapping bright denim shorts over horse/tentacle bases.
      const waistFabric: ClothingFabricKind = hideBipedalLegs && !topOff ? (isHoodieOrBlazer ? 'fleece' : 'cotton') : 'knit';
      const waistHex = hideBipedalLegs ? (topOff && !stowed ? pal.skin || '#efc0a1' : ramps.top.base) : '#334155';
      const base = createClothingMaterial(waistHex, waistFabric, render, profile);
      trackMat(base.material);
      trackTex(base.map);
      if (hideBipedalLegs && !(topOff && !stowed)) trackColorSlot(base, waistFabric, 'top');
      bindGarment('underwear_bottom', baseBottom(), base.material);
    } else {
      const botFabric: ClothingFabricKind =
        bottomStyle === 'denim' || bottomStyle === 'jeans' || bottomStyle === 'chinos' ? 'denim' : bottomStyle === 'pajama-pants' ? 'cotton' : 'knit';
      const botPack = createClothingMaterial(
        isDress || (garb && isSkirt) ? ramps.top.base : ramps.bottom.base,
        isDress ? 'cotton' : botFabric,
        render,
        profile,
      );
      trackMat(botPack.material);
      trackTex(botPack.map);
      trackColorSlot(botPack, isDress ? 'cotton' : botFabric, isDress ? 'top' : 'bottom');

      const hose =
        garb && garbCloth('knit', { layers: [{ id: 'hose', cloth: 'linen', color: garb.legs.color, sleeve: 1, hem: 9 }], legs: garb.legs });
      const hem = garb ? hemOf(garb) : 0;
      if (garb && frame && (isSkirt || hem > 1.12)) {
        const skirt = new THREE.BufferGeometry();
        const pos = Float32Array.from(ev.skirtPos);
        const kept = cutSkirt(pos, asset.skirt.tris, frame, hem);
        skirt.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        skirt.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(asset.skirt.uv), 2));
        skirt.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(new Uint8Array(asset.skirt.skinIdx), 4));
        skirt.setAttribute(
          'skinWeight',
          new THREE.BufferAttribute(
            Float32Array.from(asset.skirt.skinW, (w) => w / 255),
            4,
          ),
        );
        skirt.setIndex(kept);
        skirt.computeVertexNormals();
        skirtPanel = bindGarment('skirt', skirt, garbCloth('cotton', { ...garb, legs: undefined, loose: true }), true);
      }
      // Under a gown there is nothing to see but the ankles, and nothing drawn that could come through it.
      if (garb && frame && isSkirt)
        cuffs = bindGarment(
          'shin',
          fitted({
            digitigrade: lowerBody === 'digitigrade',
            bitMask: GARMENT_BITS.TROUSERS,
            offsetM: 0.0064,
            maxY: heightOf(frame, hem - 0.2),
            freezeMaxYEdge: true,
          }),
          hose!,
        );
      else if (isSkirt) {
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
        skirtPanel = bindGarment('skirt', skGeo, botPack.material, true);

        bindGarment('pelvis_bottoms', fitted({ bitMask: GARMENT_BITS.UNDERWEAR_BOTTOM, offsetM: 0.0028 }), botPack.material);
      } else if (isShorts) {
        bindGarment('pelvis_bottoms', fitted(waist), botPack.material, true);
      } else {
        const splitPelvisY = hipY - 0.04;
        const splitKneeY = kneeY + 0.02;
        bindGarment(
          'pelvis_bottoms',
          fitted({
            ...waist,
            minY: splitPelvisY,
            freezeMinYEdge: true,
          }),
          hose || botPack.material,
        );
        thighs = bindGarment(
          'thigh',
          fitted({
            bitMask: GARMENT_BITS.TROUSERS,
            offsetM: 0.0064,
            minY: splitKneeY,
            maxY: splitPelvisY,
            freezeMinYEdge: true,
            freezeMaxYEdge: true,
          }),
          hose || botPack.material,
        );
        cuffs = bindGarment(
          'shin',
          fitted({
            digitigrade: lowerBody === 'digitigrade',
            bitMask: GARMENT_BITS.TROUSERS,
            offsetM: 0.0064,
            maxY: splitKneeY,
            freezeMaxYEdge: true,
          }),
          hose || botPack.material,
        );
      }
    }
    if (garb?.cloak && frame) {
      const cloak = { id: 'cloak', cloth: 'wool' as const, sleeve: 1, ...garb.cloak };
      bindGarment('cloak', cloakGeometry(frame, bones, garb.cloak.hem), garbCloth('fleece', { layers: [cloak], loose: true }), true);
    }
    if (garb?.head?.kind === 'hood' && frame) {
      const roll = { id: 'hood', cloth: 'wool' as const, color: garb.head.color, sleeve: 1, hem: 9 };
      bindGarment('hood', hoodGeometry(frame, bones), garbCloth('fleece', { layers: [roll] }), true);
    }
    if (shoesOn) {
      const shoeColor = mixHex(ramps.shoes.base, ramps.shoes.deepShade, 0.35);
      const shoePack = createClothingMaterial('#ffffff', 'leather', render, profile);
      shoePack.material.vertexColors = true;
      shoePack.material.roughness = pal.shoeStyle === 'sneakers' ? 0.65 : 0.5;
      trackMat(shoePack.material);
      trackTex(shoePack.map);
      footwear = bindGarment('shoes', buildFootwear(ev, pal.shoeStyle, shoeColor), shoePack.material);
    }
  }

  const updateColors = (nextPal: RigPalette, nextRamps: CharacterRamps): boolean => {
    if (isUncensoredAdult || garb || nextPal.garb) return false;
    if (nextPal.shoes !== pal.shoes) return false;
    for (const slot of colorSlots) {
      const hex =
        slot.source === 'top'
          ? nextRamps.top.base
          : slot.source === 'bottom'
            ? nextRamps.bottom.base
            : isBasewear
              ? nextPal.topAccent || '#2d3342'
              : nextRamps.topAccent.base;
      const fresh = createClothingMaterial(hex, slot.fabric, render, profile);
      const oldMap = slot.pack.map;
      slot.pack.map = fresh.map;
      slot.pack.material.map = fresh.map;
      slot.pack.material.color.copy(fresh.material.color);
      slot.pack.material.needsUpdate = true;
      trackTex(fresh.map);
      oldMap.dispose();
      fresh.material.dispose();
    }
    return true;
  };

  return {
    hipY,
    kneeY,
    ankleY,
    get currentEase() {
      return currentEase;
    },
    get currentDrape() {
      return currentDrape;
    },
    setEaseDrape(ease: number, drape: number) {
      currentEase = ease;
      currentDrape = drape;
    },
    previewRefitters,
    refitters,
    fabric,
    pressure,
    garments,
    footwear,
    thighs,
    cuffs,
    skirtPanel,
    trunkPanel,
    panelPaint,
    dressing,
    adjustments,
    bendPanels,
    armPanels,
    garmentGeometries,
    garmentMeshes,
    getPosedSoleY,
    updateColors,
  };
}
