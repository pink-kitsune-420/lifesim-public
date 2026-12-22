import { abdominalPlan, respiratoryPlan } from './respiration';
import { airwayGeometry, lungGeometry } from './respiratory-mesh';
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
  setVisibilityState(opts: { connectedTract?: boolean; isolatedLayer?: boolean; xray?: boolean; cutaway?: boolean; isGelatinous?: boolean }): void;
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
  gelSurface?: boolean;
  pelvicDrop: number;
}): InternalOrgansController {
  const { pal, bonesByName, ev, circulatoryFluid, isGelatinous } = opts;
  const group = new THREE.Group();
  group.name = 'internal_organs_root';

  const abdomen = abdominalPlan(pal);
  const processor = abdomen === 'processor';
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

  const { pump, exchange } = respiratoryPlan(pal);
  const isCyberHeart = pump === 'cyber' || pump === 'fusion';
  const isFusionCore = pump === 'fusion' || pump === 'nucleus';
  const isRadiatorLungs = exchange === 'radiator' || exchange === 'bionic';
  const isAlchemical = abdomen === 'alchemical';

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
      color:
        exchange === 'radiator'
          ? '#6697ab'
          : exchange === 'bionic'
            ? '#a2815c'
            : exchange === 'augmented'
              ? '#af7acf'
              : exchange === 'branchial'
                ? '#648baf'
                : exchange === 'foliar'
                  ? '#599965'
                  : '#c97682',
      vertexColors: true,
      roughness: isRadiatorLungs ? 0.28 : 0.52,
      metalness: isRadiatorLungs ? 0.75 : 0.02,
      clearcoat: isRadiatorLungs ? 0.35 : 0.25,
    }),
  );

  const visceraMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: processor ? '#5798b0' : isAlchemical ? '#38e8ff' : '#9c4e56',
      emissive: isAlchemical ? '#22d3ee' : organEmissiveHex,
      emissiveIntensity: isAlchemical ? 0.55 : organEmissiveStr * 0.25,
      roughness: isAlchemical ? 0.12 : 0.42,
      metalness: processor ? 0.7 : isAlchemical ? 0.12 : 0.02,
      transparent: isAlchemical,
      opacity: isAlchemical ? 0.78 : 1.0,
    }),
  );

  // The chest bone lies near the back of the torso. The mediastinal
  // space in front of the descending lumen carries the heart or core.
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
  tagOrgan(heartMesh, 'organ_heart', chestBone, [isFusionCore ? 0 : 0.013 * xz, 0.048 * sy, 0.105 * xz], [0.12, 0, -0.22]);

  heartMesh.userData.variant = pump;
  // 2. Respiratory surfaces sit on the same moving chest frame as the pump.
  const lungs: THREE.Mesh[] = [];
  if (exchange !== 'none' && exchange !== 'diffuse') {
    const ductMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: isRadiatorLungs ? '#92bcc9' : exchange === 'foliar' ? '#8ec977' : '#deb2a4',
        metalness: isRadiatorLungs ? 0.65 : 0.02,
        roughness: 0.52,
      }),
    );
    const airway = new THREE.Mesh(trackGeo(airwayGeometry(xz, sy)), ductMat);
    tagOrgan(airway, 'organ_airway', chestBone, [0, 0, 0]);
    for (const side of [-1, 1]) {
      const lMesh = new THREE.Mesh(trackGeo(lungGeometry(exchange, side, xz, sy)), lungMat);
      lMesh.userData.variant = exchange;
      tagOrgan(lMesh, side < 0 ? 'organ_lung_R' : 'organ_lung_L', chestBone, [side * 0.069 * xz, 0.06 * sy, 0.055 * xz]);
      lungs.push(lMesh);
    }
  }

  // 3. Stomach & Liver
  const stomachMesh = new THREE.Mesh(
    trackGeo(isAlchemical ? new THREE.DodecahedronGeometry(0.034 * xz, 0) : new THREE.SphereGeometry(0.034 * xz, 14, 12)),
    visceraMat,
  );
  stomachMesh.scale.set(1.22, 0.84, 0.88);
  tagOrgan(stomachMesh, 'organ_stomach', spineBone, [0.028 * xz, 0.076 * sy, 0.024 * xz], [0.1, 0, -0.35]);

  const liverMesh = new THREE.Mesh(
    trackGeo(processor ? new THREE.CylinderGeometry(0.031 * xz, 0.034 * xz, 0.072 * sy, 12) : new THREE.SphereGeometry(0.038 * xz, 18, 14)),
    trackMat(new THREE.MeshPhysicalMaterial({ color: processor ? '#7594a4' : '#944d48', metalness: processor ? 0.72 : 0, roughness: 0.45 })),
  );
  liverMesh.userData.variant = abdomen;
  if (processor) {
    // The cartridge lies across the body. Its long axis follows torso width
    // and its transverse section follows the available vertical clearance.
    liverMesh.scale.set(sy / xz, xz / sy, 1);
  } else {
    liverMesh.scale.set(1.48, 0.83, 0.9);
    const p = liverMesh.geometry.attributes.position!;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (1 - p.getX(i) / (0.085 * xz)));
    liverMesh.geometry.computeVertexNormals();
  }
  tagOrgan(liverMesh, 'organ_liver', spineBone, [-0.046 * xz, 0.113 * sy, 0.061 * xz], [0, 0, processor ? 1.45 : 0.2]);

  // Paired retroperitoneal filters follow the spine independently of the stomach.
  const renalMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: processor ? '#91c5cb' : abdomen === 'enhanced' ? '#a271b2' : '#973e52',
      roughness: processor ? 0.3 : 0.56,
      metalness: processor ? 0.7 : 0.04,
    }),
  );
  // The spine pivot is already posterior. Leave space for the back wall
  // behind the convex renal surface, including the cartridge cooling fins.
  const renalDepth = (processor ? -0.006 : -0.010) * xz;
  for (const side of [-1, 1]) {
    const geo = trackGeo(processor ? new THREE.CylinderGeometry(0.019 * xz, 0.019 * xz, 0.076 * sy, 16, 20) : new THREE.SphereGeometry(1, 20, 16));
    const p = geo.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      if (processor) {
        const fin = 1 + 0.1 * Math.cos((16 * Math.PI * y) / (0.076 * sy));
        p.setXYZ(i, x * fin, y, z * fin);
      } else {
        const hilum = Math.max(0, -side * x) * Math.exp(-10 * y * y);
        p.setXYZ(i, (x * 0.023 + side * 0.012 * hilum) * xz, y * 0.041 * sy, z * 0.018 * xz);
      }
    }
    geo.computeVertexNormals();
    const kidney = new THREE.Mesh(geo, renalMat);
    kidney.userData.variant = abdomen;
    tagOrgan(
      kidney,
      side < 0 ? 'organ_kidney_R' : 'organ_kidney_L',
      spineBone,
      [side * 0.053 * xz, (0.048 + side * 0.006) * sy, renalDepth],
      [0, 0, side * 0.14],
    );
  }

  // 4. Bladder & Lower Bowel
  const bladderMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.024 * xz, 12, 10)), visceraMat);
  // Keep the inferior pole seated as the dome expands. A broad build
  // increases the cross section without pushing it through a short pelvis.
  const bladderBase = -Math.min(0.061 * sy, opts.pelvicDrop - 0.016 * xz);
  const sizeBladder = (scale: number) => {
    bladderMesh.scale.set(1.05 * scale, (0.85 * scale * sy) / xz, 0.92 * scale);
    bladderMesh.position.y = bladderBase + 0.024 * xz * bladderMesh.scale.y;
  };
  tagOrgan(bladderMesh, 'organ_bladder', hipsBone, [0, 0, 0.034 * xz]);
  sizeBladder(1);

  const bowelGeo = trackGeo(new THREE.TorusGeometry(0.036 * xz, 0.013 * xz, 10, 22, Math.PI * 1.45));
  const bowelMesh = new THREE.Mesh(bowelGeo, visceraMat);
  tagOrgan(bowelMesh, 'organ_lower_bowel', hipsBone, [0, -0.012 * sy, -0.008 * xz], [0.22, 0, -0.32]);

  const fillState: OrganFillState = {
    stomachFill01: 0.25,
    bladderFill01: 0.22,
    bowelFill01: 0.2,
    ...pal.digestiveFill,
  };

  const visibleThroughSkin = opts.gelSurface ?? isGelatinous;
  let visibleByInspection = visibleThroughSkin;
  let connectedTract = false;
  const applyVis = () => {
    // The connected inspection wall supplies both organs during transit.
    for (const obj of mounted)
      obj.visible =
        visibleByInspection &&
        (abdomen !== 'none' || obj === heartMesh || obj.name === 'organ_airway' || lungs.some((l) => l === obj)) &&
        (obj !== heartMesh || pump !== 'none') &&
        !(connectedTract && (obj === stomachMesh || obj === bowelMesh));
  };
  applyVis();

  let disposed = false;
  return {
    group,
    setVisibilityState(vOpts) {
      if (disposed) return;
      const show = !vOpts.isolatedLayer && !!(vOpts.xray || vOpts.cutaway || vOpts.isGelatinous || visibleThroughSkin);
      if (show !== visibleByInspection || !!vOpts.connectedTract !== connectedTract) {
        connectedTract = !!vOpts.connectedTract;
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
      const br = 1 + breathWave * (isRadiatorLungs ? 0.012 : 0.05);
      for (const l of lungs) {
        l.scale.set(br, isRadiatorLungs ? 1 : 1 + breathWave * 0.032, br);
        l.position.y = (0.06 - (isRadiatorLungs ? 0 : breathWave * 0.0025)) * sy;
      }
      const stScale = 0.82 + fillState.stomachFill01 * 0.56;
      stomachMesh.scale.set(1.22 * stScale, 0.84 * stScale, 0.88 * stScale);
      const blScale = 0.72 + fillState.bladderFill01 * 0.85;
      sizeBladder(blScale);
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
