import * as THREE from 'three';
import type { RigPalette } from '@lifesim/bundled';
import type { EvaluatedUniversalHuman } from './universal-human-data';
import type { CirculatoryFluidProfile } from './fluid-system';

export type InternalOrganOverrideId =
  'biological' | 'cyber-pump-heart' | 'synth-fusion-core' | 'alchemical-stomach' | 'slime-nucleus' | 'radiator-lungs';

export interface OrganFillState {
  stomachFill01: number;
  bladderFill01: number;
  bowelFill01: number;
}

export interface InternalOrgansController {
  readonly group: THREE.Group;
  setVisibilityState(opts: { xray?: boolean; cutaway?: boolean; isGelatinous?: boolean }): void;
  setOrganFillState(patch: Partial<OrganFillState>): void;
  getOrganFillState(): OrganFillState;
  update(elapsedSeconds: number, pulseWave01: number, breathWave: number): void;
  dispose(): void;
}

/**
 * Lightweight 3D miniature internal organ rig (heart, lungs, stomach, liver, bladder, lower bowel)
 * with bionic/sci-fi/slime-nucleus replacements. Visible in X-Ray, Cutaway, and translucent Slime forms.
 * Uses pooled PBR materials (<= 8 vertex attributes) for Firefox Mesa WebGL2 compliance.
 */
export function createInternalOrgansController(opts: {
  pal: RigPalette;
  bonesByName: Record<string, THREE.Bone | undefined>;
  ev: EvaluatedUniversalHuman;
  circulatoryFluid: CirculatoryFluidProfile;
  isGelatinous: boolean;
}): InternalOrgansController {
  const { pal, bonesByName, ev, circulatoryFluid, isGelatinous } = opts;
  const group = new THREE.Group();
  group.name = 'internal_organs_root';

  const override = (pal.internalOrganOverride as InternalOrganOverrideId | undefined) ?? 'biological';
  const mounted: THREE.Object3D[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.MeshPhysicalMaterial>(m: T): T => {
    m.userData.inspectionRole = 'organ';
    m.customProgramCacheKey = () => `internal_organ_pbr_v1_${m.transparent ? 'tr' : 'op'}`;
    materials.push(m);
    return m;
  };

  const tagOrgan = (
    mesh: THREE.Mesh,
    name: string,
    parent: THREE.Object3D | undefined,
    pos: [number, number, number],
    rot?: [number, number, number],
  ) => {
    if (!parent) return mesh;
    mesh.name = name;
    mesh.userData.inspectionRole = 'organ';
    mesh.renderOrder = 112;
    mesh.position.set(pos[0], pos[1], pos[2]);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(mesh);
    mounted.push(mesh);
    return mesh;
  };

  const xz = ev.scaleXZ ?? 1;
  const sy = ev.scaleY ?? 1;
  const chestBone = bonesByName.chest;
  const spineBone = bonesByName.spine;
  const hipsBone = bonesByName.hips;

  const isCyberHeart = override === 'cyber-pump-heart' || override === 'synth-fusion-core';
  const isFusionCore = override === 'synth-fusion-core' || override === 'slime-nucleus' || (isGelatinous && override === 'biological');
  const isRadiatorLungs = override === 'radiator-lungs' || pal.speciesModel === 'synthetic-android';
  const isAlchemical = override === 'alchemical-stomach';

  const organFluidHex = circulatoryFluid.colorHex || '#a82234';
  const organEmissiveHex = circulatoryFluid.emissiveHex || organFluidHex;
  const organEmissiveStr = circulatoryFluid.emissiveStrength ?? 0;

  const heartMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: isCyberHeart ? '#8ca0b8' : isFusionCore ? organFluidHex : '#a82234',
      emissive: organEmissiveHex,
      emissiveIntensity: organEmissiveStr > 0 ? 0.65 : isFusionCore ? 0.72 : 0.22,
      roughness: isCyberHeart ? 0.2 : isFusionCore ? 0.14 : 0.36,
      metalness: isCyberHeart ? 0.86 : 0.05,
      clearcoat: 0.7,
    }),
  );

  const lungMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: isRadiatorLungs ? '#475569' : '#c97682',
      roughness: isRadiatorLungs ? 0.28 : 0.52,
      metalness: isRadiatorLungs ? 0.75 : 0.02,
      clearcoat: isRadiatorLungs ? 0.35 : 0.25,
    }),
  );

  const visceraMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: isAlchemical ? '#38e8ff' : '#9c4e56',
      emissive: isAlchemical ? '#22d3ee' : organEmissiveHex,
      emissiveIntensity: isAlchemical ? 0.55 : organEmissiveStr * 0.25,
      roughness: isAlchemical ? 0.12 : 0.42,
      metalness: isAlchemical ? 0.12 : 0.02,
      transparent: isAlchemical,
      opacity: isAlchemical ? 0.78 : 1.0,
    }),
  );

  // 1. Heart / Reactor / Slime Nucleus
  const heartMesh = new THREE.Mesh(
    trackGeo(
      isFusionCore
        ? new THREE.OctahedronGeometry(0.032 * xz, 1)
        : isCyberHeart
          ? new THREE.CylinderGeometry(0.024 * xz, 0.028 * xz, 0.062 * sy, 14)
          : new THREE.SphereGeometry(0.03 * xz, 16, 14),
    ),
    heartMat,
  );
  if (isCyberHeart) heartMesh.scale.set(1, 1, 1);
  else if (!isFusionCore) heartMesh.scale.set(0.88, 1.18, 0.82);
  tagOrgan(heartMesh, 'organ_heart', chestBone, [isFusionCore ? 0 : 0.018 * xz, 0.075 * sy, 0.022 * xz], [0.12, 0, -0.22]);

  // 2. Lungs (L/R lobes or radiator fins)
  const lungs: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const lungGeo = trackGeo(
      isRadiatorLungs ? new THREE.BoxGeometry(0.048 * xz, 0.115 * sy, 0.056 * xz) : new THREE.SphereGeometry(0.048 * xz, 14, 12),
    );
    const lMesh = new THREE.Mesh(lungGeo, lungMat);
    if (!isRadiatorLungs) lMesh.scale.set(0.76, 1.48, 0.85);
    tagOrgan(lMesh, `organ_lung_${side < 0 ? 'R' : 'L'}`, chestBone, [side * 0.054 * xz, 0.088 * sy, 0.004 * xz], [0, 0, side * -0.14]);
    lungs.push(lMesh);
  }

  // 3. Stomach & Liver
  const stomachMesh = new THREE.Mesh(
    trackGeo(isAlchemical ? new THREE.DodecahedronGeometry(0.034 * xz, 0) : new THREE.SphereGeometry(0.034 * xz, 14, 12)),
    visceraMat,
  );
  stomachMesh.scale.set(1.22, 0.84, 0.88);
  tagOrgan(stomachMesh, 'organ_stomach', spineBone, [0.028 * xz, 0.076 * sy, 0.024 * xz], [0.1, 0, -0.35]);

  const liverMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.038 * xz, 12, 10)), lungMat);
  liverMesh.scale.set(1.25, 0.72, 0.88);
  tagOrgan(liverMesh, 'organ_liver', spineBone, [-0.034 * xz, 0.084 * sy, 0.026 * xz], [0, 0, 0.25]);

  // 4. Bladder & Lower Bowel
  const bladderMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.024 * xz, 12, 10)), visceraMat);
  bladderMesh.scale.set(1.05, 0.85, 0.92);
  tagOrgan(bladderMesh, 'organ_bladder', hipsBone, [0, -0.042 * sy, 0.034 * xz]);

  const bowelGeo = trackGeo(new THREE.TorusGeometry(0.036 * xz, 0.013 * xz, 10, 22, Math.PI * 1.45));
  const bowelMesh = new THREE.Mesh(bowelGeo, visceraMat);
  tagOrgan(bowelMesh, 'organ_lower_bowel', hipsBone, [0, -0.012 * sy, -0.008 * xz], [0.22, 0, -0.32]);

  const fillState: OrganFillState = {
    stomachFill01: 0.25,
    bladderFill01: 0.22,
    bowelFill01: 0.2,
  };

  let visibleByInspection = isGelatinous;
  const applyVis = () => {
    for (const obj of mounted) obj.visible = visibleByInspection;
  };
  applyVis();

  let disposed = false;
  return {
    group,
    setVisibilityState(vOpts) {
      if (disposed) return;
      const show = !!(vOpts.xray || vOpts.cutaway || vOpts.isGelatinous || isGelatinous);
      if (show !== visibleByInspection) {
        visibleByInspection = show;
        applyVis();
      }
    },
    setOrganFillState(patch) {
      if (patch.stomachFill01 !== undefined && Number.isFinite(patch.stomachFill01)) {
        fillState.stomachFill01 = THREE.MathUtils.clamp(patch.stomachFill01, 0, 1);
      }
      if (patch.bladderFill01 !== undefined && Number.isFinite(patch.bladderFill01)) {
        fillState.bladderFill01 = THREE.MathUtils.clamp(patch.bladderFill01, 0, 1);
      }
      if (patch.bowelFill01 !== undefined && Number.isFinite(patch.bowelFill01)) {
        fillState.bowelFill01 = THREE.MathUtils.clamp(patch.bowelFill01, 0, 1);
      }
    },
    getOrganFillState: () => ({ ...fillState }),
    update(elapsedSeconds, pulseWave01, breathWave) {
      if (disposed || !visibleByInspection) return;
      const hb = 1 + pulseWave01 * 0.14;
      heartMesh.scale.set((isFusionCore ? 1 : 0.88) * hb, (isFusionCore ? 1 : 1.18) * hb, (isFusionCore ? 1 : 0.82) * hb);
      if (isFusionCore) {
        heartMesh.rotation.y = elapsedSeconds * 0.9;
        heartMat.emissiveIntensity = 0.55 + pulseWave01 * 0.45;
      }
      const br = 1 + breathWave * 0.075;
      for (const l of lungs) {
        l.scale.set((isRadiatorLungs ? 1 : 0.76) * br, isRadiatorLungs ? 1 : 1.48 * (1 + breathWave * 0.03), (isRadiatorLungs ? 1 : 0.85) * br);
      }
      const stScale = 0.82 + fillState.stomachFill01 * 0.56;
      stomachMesh.scale.set(1.22 * stScale, 0.84 * stScale, 0.88 * stScale);
      const blScale = 0.72 + fillState.bladderFill01 * 0.85;
      bladderMesh.scale.set(1.05 * blScale, 0.85 * blScale, 0.92 * blScale);
      const bwScale = 0.88 + fillState.bowelFill01 * 0.32;
      bowelMesh.scale.setScalar(bwScale);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const obj of mounted) obj.removeFromParent();
      mounted.length = 0;
      for (const g of geometries) g.dispose();
      geometries.length = 0;
      for (const m of materials) m.dispose();
      materials.length = 0;
    },
  };
}
