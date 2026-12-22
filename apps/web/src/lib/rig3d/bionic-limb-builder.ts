import { limbChoice } from './mobility';
import { fitChassis } from './chassis';
import { paintPlate } from './skin-ink';
import { fittedMark } from './skin-pick';
import { fitLimb, followSkin, type PlateFollower } from './limb-panels';
import * as THREE from 'three';
import type { RigPalette } from '@lifesim/bundled';
import type { EvaluatedUniversalHuman } from './universal-human-data';

export type BionicSlotMaterialId =
  'biological' | 'bionic-chrome' | 'bionic-matte' | 'synth-skin' | 'crystal-prosthetic' | 'slime-gel' | 'chitin-armor' | 'translucent-acrylic';

export interface BionicLimbController {
  readonly group: THREE.Group;
  readonly activeSlots: readonly string[];
  update(elapsedSeconds: number): void;
  dispose(): void;
}

const VALID_SLOT_MATS = new Set<string>([
  'bionic-chrome',
  'bionic-matte',
  'synth-skin',
  'crystal-prosthetic',
  'slime-gel',
  'chitin-armor',
  'translucent-acrylic',
]);

function normalizeSlotMat(val: unknown): BionicSlotMaterialId {
  return typeof val === 'string' && VALID_SLOT_MATS.has(val) ? (val as BionicSlotMaterialId) : 'biological';
}

/**
 * Procedural per-slot bionic limbs, transition socket collars, hands/feet prosthetics,
 * torso chassis, and spinal exoskeletons. Pools materials to keep vertex attributes <= 8.
 */
export function createBionicLimbController(opts: {
  pal: RigPalette;
  ev: EvaluatedUniversalHuman;
  hideLegs?: boolean;
  body: THREE.SkinnedMesh;
  skeleton: THREE.Skeleton;
}): BionicLimbController {
  const { pal, ev } = opts;
  const group = new THREE.Group();
  group.name = 'bionic_limb_slots_root';

  const mounted: THREE.Object3D[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials = new Map<string, THREE.MeshPhysicalMaterial>();
  const accentMats: THREE.MeshStandardMaterial[] = [];

  const accentHex =
    typeof pal.customAnatomy?.moduleAccentColor === 'string' && /^#[0-9a-f]{6}$/i.test(pal.customAnatomy.moduleAccentColor)
      ? pal.customAnatomy.moduleAccentColor
      : '#38e8ff';

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  const marks = pal.skinMarks?.filter((m) => m.anchor?.part === 'plate').map((m) => fittedMark(m, ev)) ?? [];
  const getSlotMaterial = (style: BionicSlotMaterialId): THREE.MeshPhysicalMaterial => {
    const existing = materials.get(style);
    if (existing) return existing;
    let m: THREE.MeshPhysicalMaterial;
    if (style === 'bionic-chrome') {
      m = new THREE.MeshPhysicalMaterial({ color: '#cfd7e3', metalness: 0.92, roughness: 0.14, clearcoat: 0.65 });
    } else if (style === 'bionic-matte') {
      m = new THREE.MeshPhysicalMaterial({ color: '#272c36', metalness: 0.52, roughness: 0.42, clearcoat: 0.18 });
    } else if (style === 'synth-skin') {
      m = new THREE.MeshPhysicalMaterial({ color: '#dde2ea', metalness: 0.12, roughness: 0.32, clearcoat: 0.42 });
    } else if (style === 'crystal-prosthetic') {
      m = new THREE.MeshPhysicalMaterial({
        color: '#a8e8ff',
        metalness: 0.15,
        roughness: 0.08,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.72,
      });
    } else if (style === 'slime-gel') {
      m = new THREE.MeshPhysicalMaterial({
        color: pal.skin || '#6fe3ff',
        metalness: 0.02,
        roughness: 0.12,
        clearcoat: 0.92,
        transparent: true,
        opacity: 0.66,
      });
    } else if (style === 'chitin-armor') {
      m = new THREE.MeshPhysicalMaterial({ color: '#2c1f33', metalness: 0.18, roughness: 0.18, clearcoat: 0.94 });
    } else {
      m = new THREE.MeshPhysicalMaterial({
        color: '#eef6ff',
        metalness: 0.05,
        roughness: 0.06,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.54,
      });
    }
    m.name = `bionic_slot_${style}`;
    m.customProgramCacheKey = () => `bionic_limb_pbr_v1_${style}`;
    paintPlate(m, marks, style === 'slime-gel' ? 'translucent-gel' : style === 'synth-skin' ? 'silicone' : 'synth-metal');
    materials.set(style, m);
    return m;
  };

  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 1.05,
    roughness: 0.25,
    metalness: 0.35,
  });
  accentMat.customProgramCacheKey = () => 'bionic_accent_v1';
  paintPlate(accentMat, marks, 'synth-metal');
  accentMats.push(accentMat);

  const activeSlots: string[] = [];
  const leftArmStyle = normalizeSlotMat(pal.leftArmSlot);
  const rightArmStyle = normalizeSlotMat(pal.rightArmSlot);
  const leftLegStyle = opts.hideLegs ? 'biological' : normalizeSlotMat(pal.leftLegSlot);
  const rightLegStyle = opts.hideLegs ? 'biological' : normalizeSlotMat(pal.rightLegSlot);
  const handsStyle = normalizeSlotMat(pal.handsSlot);
  const feetStyle = opts.hideLegs ? 'biological' : normalizeSlotMat(pal.feetSlot);
  const torsoStyle = normalizeSlotMat(pal.torsoChassisSlot);
  const spineStyle = normalizeSlotMat(pal.spineExoskeletonSlot);

  const followers: PlateFollower[] = [];
  const mount = (m: THREE.SkinnedMesh, parent: THREE.Object3D) => {
    trackGeo(m.geometry);
    parent.add(m);
    mounted.push(m);
  };
  for (const [side, arm, style] of [
    ['l', true, leftArmStyle],
    ['r', true, rightArmStyle],
    ['l', false, leftLegStyle],
    ['r', false, rightLegStyle],
  ] as const) {
    if (!arm && opts.hideLegs) continue;
    if (limbChoice(pal, side === 'l' ? 'left' : 'right', arm) === 'residual') continue;
    const end = arm ? handsStyle : feetStyle;
    const finish = end === 'biological' ? style : end;
    if (style === 'biological' && finish === 'biological') continue;
    if (style !== 'biological') activeSlots.push((side === 'l' ? 'left' : 'right') + (arm ? 'Arm' : 'Leg'));
    const slot = arm ? 'hands' : 'feet';
    if (!activeSlots.includes(slot)) activeSlots.push(slot);
    fitLimb(
      ev,
      opts.body.geometry,
      opts.skeleton,
      side,
      arm,
      style === 'biological' ? undefined : getSlotMaterial(style),
      getSlotMaterial(finish),
      accentMat,
      mount,
      followers,
    );
  }

  if (torsoStyle !== 'biological' || spineStyle !== 'biological') {
    if (torsoStyle !== 'biological') activeSlots.push('torsoChassis');
    if (spineStyle !== 'biological') activeSlots.push('spineExoskeleton');
    fitChassis(
      ev,
      opts.body.geometry,
      opts.skeleton,
      torsoStyle === 'biological' ? undefined : getSlotMaterial(torsoStyle),
      spineStyle === 'biological' ? undefined : getSlotMaterial(spineStyle),
      accentMat,
      mount,
    );
  }
  const follow = followSkin(opts.body, ev, followers);
  let disposed = false;
  return {
    group,
    activeSlots,
    update(elapsedSeconds: number) {
      if (disposed) return;
      follow?.();
      accentMat.emissiveIntensity = 0.85 + 0.32 * Math.sin(elapsedSeconds * 3.2);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const obj of mounted) obj.removeFromParent();
      mounted.length = 0;
      for (const g of geometries) g.dispose();
      geometries.length = 0;
      for (const m of materials.values()) m.dispose();
      materials.clear();
      for (const m of accentMats) m.dispose();
      accentMats.length = 0;
    },
  };
}
