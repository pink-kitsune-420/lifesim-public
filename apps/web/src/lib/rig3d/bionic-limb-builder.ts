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

function sleeveRadii(arm: boolean, scale: number) {
  return [(arm ? 0.059 : 0.094) * scale, (arm ? 0.047 : 0.064) * scale, (arm ? 0.033 : 0.044) * scale] as const;
}

/** Keep the continuous skin under each shell, including translucent fittings.
 * Only affect vertices weighted to that limb and blend into the socket and cuff. */
export function fitSkinInsideSleeves(
  geo: THREE.BufferGeometry,
  pal: RigPalette,
  bones: THREE.Bone[],
  rest: THREE.Vector3[],
  scale: number,
  hideLegs: boolean,
) {
  const position = geo.getAttribute('position');
  const indices = geo.getAttribute('skinIndex');
  const weights = geo.getAttribute('skinWeight');
  const point = new THREE.Vector3();
  const delta = new THREE.Vector3();
  const center = new THREE.Vector3();
  for (const [side, arm, slot] of [
    ['l', true, pal.leftArmSlot],
    ['r', true, pal.rightArmSlot],
    ['l', false, pal.leftLegSlot],
    ['r', false, pal.rightLegSlot],
  ] as const) {
    if ((!arm && hideLegs) || normalizeSlotMat(slot) === 'biological') continue;
    const ids = (arm ? ['UpperArm', 'Forearm', 'Hand'] : ['Thigh', 'Shin', 'Foot']).map((name) =>
      bones.findIndex((bone) => bone.name === side + name),
    );
    if (ids.some((id) => id < 0)) continue;
    const radii = sleeveRadii(arm, scale);
    for (let seg = 0; seg < 2; seg++) {
      const start = rest[ids[seg]!]!;
      const axis = rest[ids[seg + 1]!]!.clone().sub(start);
      const lengthSq = axis.lengthSq();
      if (lengthSq < 1e-8) continue;
      for (let i = 0; i < position.count; i++) {
        let weight = 0;
        for (let j = 0; j < 4; j++) {
          const id = indices.getComponent(i, j);
          if (id === ids[0] || id === ids[1]) weight += weights.getComponent(i, j);
        }
        if (weight < 0.15) continue;
        point.fromBufferAttribute(position, i);
        const t = delta.subVectors(point, start).dot(axis) / lengthSq;
        if (t < 0 || t > 1) continue;
        center.copy(start).addScaledVector(axis, t);
        const radius = THREE.MathUtils.lerp(radii[seg]!, radii[seg + 1]!, t) * 0.9;
        const distance = point.distanceTo(center);
        if (distance <= radius) continue;
        const fade = THREE.MathUtils.smoothstep(seg === 0 ? t : 1 - t, 0, 0.12);
        point.lerp(center, fade * THREE.MathUtils.smoothstep(weight, 0.15, 0.65) * (1 - radius / distance));
        position.setXYZ(i, point.x, point.y, point.z);
      }
    }
  }
}

/**
 * Procedural per-slot bionic limbs, transition socket collars, hands/feet prosthetics,
 * torso chassis, and spinal exoskeletons. Pools materials to keep vertex attributes <= 8.
 */
export function createBionicLimbController(opts: {
  pal: RigPalette;
  bonesByName: Record<string, THREE.Bone | undefined>;
  ev: EvaluatedUniversalHuman;
  hideLegs?: boolean;
}): BionicLimbController {
  const { pal, bonesByName, ev } = opts;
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
  accentMats.push(accentMat);

  const attachMesh = (
    parent: THREE.Object3D | undefined,
    name: string,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos?: [number, number, number],
    rot?: [number, number, number],
  ) => {
    if (!parent) return null;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    if (pos) mesh.position.set(pos[0], pos[1], pos[2]);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(mesh);
    mounted.push(mesh);
    return mesh;
  };

  const activeSlots: string[] = [];
  const xz = ev.scaleXZ ?? 1;
  const sy = ev.scaleY ?? 1;

  // Bind along each child's rest offset. The human mesh is authored with bent
  // elbows and splayed legs, so a vertical sleeve drifts off the limb in motion.
  const sleeve = (
    root: THREE.Bone | undefined,
    end: THREE.Bone | undefined,
    name: string,
    mat: THREE.Material,
    startRadius: number,
    endRadius: number,
  ) => {
    if (!root || !end || end.parent !== root) return;
    const length = end.position.length();
    if (length < 1e-5) return;
    const axis = new THREE.Group();
    axis.name = name + '_axis';
    axis.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), end.position.clone().normalize());
    root.add(axis);
    mounted.push(axis);
    const geo = trackGeo(new THREE.CylinderGeometry(startRadius, endRadius, length, 20));
    attachMesh(axis, name, geo, mat, [0, -length / 2, 0]);
    return { axis, length };
  };

  const buildLimb = (side: 'l' | 'r', arm: boolean, style: BionicSlotMaterialId) => {
    if (style === 'biological') return;
    const prefix = 'bionic_' + side + '_';
    const upper = bonesByName[side + (arm ? 'UpperArm' : 'Thigh')];
    const lower = bonesByName[side + (arm ? 'Forearm' : 'Shin')];
    const end = bonesByName[side + (arm ? 'Hand' : 'Foot')];
    const mat = getSlotMaterial(style);
    const [startR, jointR, endR] = sleeveRadii(arm, xz);
    const upperPart = sleeve(upper, lower, prefix + (arm ? 'upper_arm' : 'thigh'), mat, startR, jointR);
    const lowerPart = sleeve(lower, end, prefix + (arm ? 'forearm' : 'shin'), mat, jointR, endR);
    if (!upperPart || !lowerPart) return;
    activeSlots.push((side === 'l' ? 'left' : 'right') + (arm ? 'Arm' : 'Leg'));
    const ring = (axis: THREE.Group, label: string, y: number, r: number, width: number, material: THREE.Material) =>
      attachMesh(axis, prefix + label, trackGeo(new THREE.TorusGeometry(r, width * xz, 10, 24)), material, [0, -y, 0], [Math.PI / 2, 0, 0]);
    const socket = arm ? 'shoulder' : 'hip';
    const joint = arm ? 'elbow' : 'knee';
    ring(upperPart.axis, socket + '_collar', upperPart.length * 0.12, startR, 0.009, mat);
    ring(upperPart.axis, socket + '_glow', upperPart.length * 0.12, startR + 0.008 * xz, 0.0028, accentMat);
    attachMesh(lower, prefix + joint + '_joint', trackGeo(new THREE.SphereGeometry(jointR * 1.09, 18, 12)), mat);
    ring(upperPart.axis, joint + '_cuff', upperPart.length * 0.94, jointR * 1.08, 0.004, accentMat);
    ring(lowerPart.axis, arm ? 'wrist_cuff' : 'ankle_cuff', lowerPart.length * 0.96, endR * 1.06, 0.0055, mat);
  };

  const buildHandSide = (side: 'left' | 'right', style: BionicSlotMaterialId) => {
    if (style === 'biological') return;
    const p = side === 'left' ? 'l' : 'r';
    const hand = bonesByName[`${p}Hand`];
    const mat = getSlotMaterial(style);
    if (!hand) return;
    if (!activeSlots.includes('hands')) activeSlots.push('hands');
    const palmGeo = trackGeo(new THREE.BoxGeometry(0.065 * xz, 0.092 * sy, 0.034 * xz));
    const palm = new THREE.Group();
    const middle = bonesByName[p + 'Middle1'];
    if (middle) palm.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), middle.position.clone().normalize());
    hand.add(palm);
    mounted.push(palm);
    attachMesh(palm, `bionic_${p}_hand_chassis`, palmGeo, mat, [0, -0.046 * sy, 0]);
    const knuckleGeo = trackGeo(new THREE.CylinderGeometry(0.006 * xz, 0.006 * xz, 0.065 * xz, 10));
    knuckleGeo.rotateZ(Math.PI * 0.5);
    attachMesh(palm, `bionic_${p}_hand_knuckle`, knuckleGeo, accentMat, [0, -0.086 * sy, 0.016 * xz]);
  };

  const buildFootSide = (side: 'left' | 'right', style: BionicSlotMaterialId) => {
    if (style === 'biological') return;
    const p = side === 'left' ? 'l' : 'r';
    const foot = bonesByName[`${p}Foot`];
    const mat = getSlotMaterial(style);
    if (!foot) return;
    if (!activeSlots.includes('feet')) activeSlots.push('feet');
    const footGeo = trackGeo(new THREE.BoxGeometry(0.072 * xz, 0.044 * sy, 0.145 * xz));
    attachMesh(foot, `bionic_${p}_foot_chassis`, footGeo, mat, [0, -0.024 * sy, 0.042 * xz]);
    const heelGlowGeo = trackGeo(new THREE.TorusGeometry(0.038 * xz, 0.004 * xz, 8, 18));
    attachMesh(foot, `bionic_${p}_ankle_ring`, heelGlowGeo, accentMat, [0, 0.006 * sy, 0], [Math.PI * 0.5, 0, 0]);
  };

  const leftArmStyle = normalizeSlotMat(pal.leftArmSlot);
  const rightArmStyle = normalizeSlotMat(pal.rightArmSlot);
  const leftLegStyle = opts.hideLegs ? 'biological' : normalizeSlotMat(pal.leftLegSlot);
  const rightLegStyle = opts.hideLegs ? 'biological' : normalizeSlotMat(pal.rightLegSlot);
  const handsStyle = normalizeSlotMat(pal.handsSlot);
  const feetStyle = opts.hideLegs ? 'biological' : normalizeSlotMat(pal.feetSlot);
  const torsoStyle = normalizeSlotMat(pal.torsoChassisSlot);
  const spineStyle = normalizeSlotMat(pal.spineExoskeletonSlot);

  buildLimb('l', true, leftArmStyle);
  buildLimb('r', true, rightArmStyle);
  buildLimb('l', false, leftLegStyle);
  buildLimb('r', false, rightLegStyle);
  buildHandSide('left', handsStyle !== 'biological' ? handsStyle : leftArmStyle);
  buildHandSide('right', handsStyle !== 'biological' ? handsStyle : rightArmStyle);
  buildFootSide('left', feetStyle !== 'biological' ? feetStyle : leftLegStyle);
  buildFootSide('right', feetStyle !== 'biological' ? feetStyle : rightLegStyle);

  // Torso chassis sternum core + ribframe plates
  if (torsoStyle !== 'biological' && bonesByName.chest) {
    activeSlots.push('torsoChassis');
    const mat = getSlotMaterial(torsoStyle);
    const chestBone = bonesByName.chest;
    const coreRingGeo = trackGeo(new THREE.TorusGeometry(0.026 * xz, 0.0045 * xz, 10, 24));
    attachMesh(chestBone, 'bionic_torso_sternum_core', coreRingGeo, accentMat, [0, 0.075 * sy, 0.098 * xz]);
    for (const s of [-1, 1]) {
      const ribGeo = trackGeo(new THREE.BoxGeometry(0.068 * xz, 0.018 * sy, 0.014 * xz));
      attachMesh(
        chestBone,
        `bionic_torso_clavicle_plate_${s < 0 ? 'R' : 'L'}`,
        ribGeo,
        mat,
        [s * 0.068 * xz, 0.125 * sy, 0.072 * xz],
        [0.18, s * -0.22, s * -0.18],
      );
    }
  }

  // Spine exoskeleton vertebral dorsal rails
  if (spineStyle !== 'biological' && bonesByName.spine && bonesByName.chest) {
    activeSlots.push('spineExoskeleton');
    const mat = getSlotMaterial(spineStyle);
    for (let i = 0; i < 6; i++) {
      const targetBone = i < 3 ? bonesByName.spine : bonesByName.chest;
      const localY = (i < 3 ? i * 0.046 : (i - 3) * 0.052 + 0.015) * sy;
      const segGeo = trackGeo(new THREE.CylinderGeometry(0.018 * xz, 0.022 * xz, 0.036 * sy, 10));
      attachMesh(targetBone, `bionic_spine_vertebra_${i}`, segGeo, mat, [0, localY, -0.092 * xz], [0.18, 0, 0]);
      if (i % 2 === 1) {
        const nodeGeo = trackGeo(new THREE.SphereGeometry(0.0075 * xz, 8, 8));
        attachMesh(targetBone, `bionic_spine_node_${i}`, nodeGeo, accentMat, [0, localY, -0.108 * xz]);
      }
    }
  }

  let disposed = false;
  return {
    group,
    activeSlots,
    update(elapsedSeconds: number) {
      if (disposed) return;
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
