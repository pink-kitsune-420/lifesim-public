import * as THREE from 'three';
import type { RigPalette } from '@lifesim/bundled';
import type { EvaluatedUniversalHuman } from './universal-human-data';

export type GeneticHornStyle = 'none' | 'swept-draconic' | 'curved-ram' | 'crystalline-spires' | 'antennae' | 'dorsal-crest';

export interface GeneticModsController {
  readonly group: THREE.Group;
  readonly veinIntensity01: number;
  readonly veinColor: THREE.Color;
  update(elapsedSeconds: number): void;
  dispose(): void;
}

/**
 * Modular genetic & chimera alterations: subdermal vein parameters, horns/antennae/crests,
 * cervical gills, and dorsal fin spines within the shared material & attrib budget.
 */
export function createGeneticModsController(opts: {
  pal: RigPalette;
  bonesByName: Record<string, THREE.Bone | undefined>;
  ev: EvaluatedUniversalHuman;
}): GeneticModsController {
  const { pal, bonesByName, ev } = opts;
  const group = new THREE.Group();
  group.name = 'genetic_mods_root';

  const mounted: THREE.Object3D[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const ca = pal.customAnatomy ?? {};
  const veinPct = Number(ca.bioluminescentVeinsPct ?? ca.geneticVeinsPct ?? (ca.skinDetails === 'bioluminescent-veins' ? 75 : 0));
  const veinIntensity01 = Number.isFinite(veinPct) ? Math.max(0, Math.min(1, veinPct / 100)) : 0;
  const veinHex =
    [ca.geneticVeinColor, ca.moduleAccentColor].find((value): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) ??
    '#38e8ff';
  const veinColor = new THREE.Color(veinHex);

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const rawHorn = typeof ca.geneticHornStyle === 'string' ? ca.geneticHornStyle : 'none';
  const hornStyle: GeneticHornStyle =
    rawHorn === 'swept-draconic' ||
    rawHorn === 'curved-ram' ||
    rawHorn === 'crystalline-spires' ||
    rawHorn === 'antennae' ||
    rawHorn === 'dorsal-crest'
      ? rawHorn
      : 'none';

  const headBone = bonesByName.head;
  const neckBone = bonesByName.neck;
  const chestBone = bonesByName.chest;
  const xz = ev.scaleXZ ?? 1;
  const sy = ev.scaleY ?? 1;

  if (headBone && hornStyle !== 'none') {
    const isCrystal = hornStyle === 'crystalline-spires';
    const hornMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: isCrystal ? veinHex : '#28222a',
        emissive: isCrystal ? veinHex : '#000000',
        emissiveIntensity: isCrystal ? 0.45 : 0,
        roughness: isCrystal ? 0.1 : 0.34,
        metalness: isCrystal ? 0.22 : 0.08,
        clearcoat: isCrystal ? 1.0 : 0.35,
        transparent: isCrystal,
        opacity: isCrystal ? 0.84 : 1.0,
      }),
    );
    hornMat.customProgramCacheKey = () => `genetic_horn_v1_${isCrystal ? 'crys' : 'solid'}`;

    if (hornStyle === 'dorsal-crest') {
      for (let i = 0; i < 4; i++) {
        const finGeo = trackGeo(new THREE.ConeGeometry(0.012 * xz, (0.048 - i * 0.006) * sy, 6));
        const fin = new THREE.Mesh(finGeo, hornMat);
        fin.name = `genetic_crest_fin_${i}`;
        fin.position.set(0, 0.145 * sy - i * 0.025 * sy, 0.02 * xz - i * 0.032 * xz);
        fin.rotation.x = -0.65 - i * 0.18;
        headBone.add(fin);
        mounted.push(fin);
      }
    } else {
      for (const side of [-1, 1]) {
        const baseGeo = trackGeo(
          hornStyle === 'antennae'
            ? new THREE.CylinderGeometry(0.0025 * xz, 0.0055 * xz, 0.13 * sy, 8)
            : hornStyle === 'curved-ram'
              ? new THREE.TorusGeometry(0.046 * xz, 0.015 * xz, 10, 18, Math.PI * 1.25)
              : new THREE.ConeGeometry(isCrystal ? 0.014 * xz : 0.019 * xz, 0.125 * sy, isCrystal ? 5 : 10),
        );
        const hMesh = new THREE.Mesh(baseGeo, hornMat);
        hMesh.name = `genetic_horn_${hornStyle}_${side < 0 ? 'R' : 'L'}`;
        if (hornStyle === 'curved-ram') {
          hMesh.position.set(side * 0.068 * xz, 0.095 * sy, -0.015 * xz);
          hMesh.rotation.set(0.25, side * 0.72, side * 0.12);
        } else if (hornStyle === 'antennae') {
          hMesh.position.set(side * 0.038 * xz, 0.158 * sy, 0.025 * xz);
          hMesh.rotation.set(0.45, 0, side * -0.28);
        } else {
          hMesh.position.set(side * 0.052 * xz, 0.135 * sy, -0.012 * xz);
          hMesh.rotation.set(-0.55, 0, side * -0.34);
        }
        headBone.add(hMesh);
        mounted.push(hMesh);
      }
    }
  }

  // Cervical & lateral gill slits
  const hasGills = ca.geneticGills === true || ca.geneticGills === 'true';
  if (neckBone && hasGills) {
    const gillMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#6b2232',
        emissive: veinIntensity01 > 0.1 ? veinHex : '#000000',
        emissiveIntensity: veinIntensity01 * 0.35,
        roughness: 0.36,
      }),
    );
    gillMat.customProgramCacheKey = () => 'genetic_gill_v1';
    for (const side of [-1, 1]) {
      for (let g = 0; g < 3; g++) {
        const slitGeo = trackGeo(new THREE.BoxGeometry(0.005 * xz, 0.016 * sy, 0.022 * xz));
        const slit = new THREE.Mesh(slitGeo, gillMat);
        slit.name = `genetic_gill_${side < 0 ? 'R' : 'L'}_${g}`;
        slit.position.set(side * 0.052 * xz, (0.025 - g * 0.016) * sy, -0.008 * xz);
        slit.rotation.set(0.12, side * 0.18, 0);
        neckBone.add(slit);
        mounted.push(slit);
      }
    }
  }

  // Optional dorsal scapular crystal / bioluminescent nodes when geneticDorsalNodes is set
  const hasDorsalNodes = ca.geneticDorsalNodes === true || ca.geneticDorsalNodes === 'true';
  if (chestBone && hasDorsalNodes) {
    const nodeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: veinHex,
        emissive: veinHex,
        emissiveIntensity: 0.9,
        roughness: 0.2,
      }),
    );
    nodeMat.customProgramCacheKey = () => 'genetic_dorsal_node_v1';
    for (let i = 0; i < 3; i++) {
      const spGeo = trackGeo(new THREE.OctahedronGeometry(0.012 * xz, 0));
      const sp = new THREE.Mesh(spGeo, nodeMat);
      sp.name = `genetic_dorsal_node_${i}`;
      sp.position.set(0, (0.04 + i * 0.045) * sy, -0.095 * xz);
      chestBone.add(sp);
      mounted.push(sp);
    }
  }

  let disposed = false;
  return {
    group,
    veinIntensity01,
    veinColor,
    update(elapsedSeconds: number) {
      if (disposed || !mounted.length) return;
      if (hornStyle === 'antennae') {
        for (let i = 0; i < mounted.length; i++) {
          const obj = mounted[i]!;
          if (obj.name.startsWith('genetic_horn_antennae')) {
            obj.rotation.x = 0.45 + 0.08 * Math.sin(elapsedSeconds * 3.1 + i * 1.4);
          }
        }
      }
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
