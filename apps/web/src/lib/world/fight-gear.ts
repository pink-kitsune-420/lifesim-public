import * as THREE from 'three';
import type { JointWorldMap } from '../rig3d/rig3d-types';
import { fist, outOf, SHIELD_COLORS, SHIELD_R, swordColors, type FightBody, type Stance, type V3 } from './fight-body';
import { buildPartsMesh, disposeParts, type WorldMaterials } from './prop-mesh';
import type { PropPart } from './prop-parts';

/** Standing on its pommel, the hand at the origin. */
function swordParts(weapon: Stance['weapon']): PropPart[] {
  const c = swordColors(weapon.look);
  const box = (y: number, w: number, h: number, d: number, col: string): PropPart => ({ s: 'box', x: 0, y, z: 0, w, h, d, c: col });
  const wide = weapon.look === 'wood' ? 0.05 : 0.046;
  return [
    box(-0.07, 0.03, 0.14, 0.03, c.grip),
    { s: 'ball', x: 0, y: -0.12, z: 0, w: 0.055, h: 0.055, d: 0.055, c: c.pommel },
    box(0.07, 0.2, 0.028, 0.035, c.guard),
    box(0.095, wide, weapon.reach - 0.2, 0.018, c.blade),
    box(weapon.reach - 0.105, wide * 0.6, 0.08, 0.016, c.blade),
  ];
}
/** Lying on its back, the hand under the boss. */
const SHIELD_PARTS: PropPart[] = [
  // Boards all round, so its back is there as well.
  { s: 'ball', x: 0, y: 0.015, z: 0, w: SHIELD_R * 1.98, h: 0.05, d: SHIELD_R * 1.98, c: SHIELD_COLORS.rim },
  { s: 'cyl', x: 0, y: 0.03, z: 0, w: SHIELD_R * 2, h: 0.022, d: SHIELD_R * 2, c: SHIELD_COLORS.rim },
  { s: 'cyl', x: 0, y: 0.05, z: 0, w: SHIELD_R * 1.86, h: 0.012, d: SHIELD_R * 1.86, c: SHIELD_COLORS.face, taper: 0.97 },
  { s: 'box', x: 0, y: 0.06, z: 0, w: 0.07, h: 0.008, d: SHIELD_R * 1.8, c: SHIELD_COLORS.band },
  { s: 'ball', x: 0, y: 0.025, z: 0, w: 0.15, h: 0.12, d: 0.15, c: SHIELD_COLORS.boss },
];

export interface Armed {
  id: string;
  at: { x: number; y: number; z: number; yawRad: number };
  stance: Stance;
  body: FightBody;
  joints: JointWorldMap;
}

const UP = new THREE.Vector3(0, 1, 0);

/** Swords and shields in people's hands, in 3D. */
export class FightGear3D {
  readonly group = new THREE.Group();
  private readonly held = new Map<string, { key: string; sword: THREE.Group; shield: THREE.Group }>();
  private mats: WorldMaterials | null = null;
  private readonly dir = new THREE.Vector3();

  constructor() {
    this.group.name = 'fight_gear';
  }

  update(armed: readonly Armed[], mats: WorldMaterials): void {
    if (mats !== this.mats) this.clear();
    this.mats = mats;
    for (const id of [...this.held.keys()]) if (!armed.some((a) => a.id === id)) this.drop(id);
    for (const a of armed) {
      const { rElbow, rWrist, lElbow, lWrist } = a.joints;
      if (!rElbow || !rWrist || !lElbow || !lWrist) continue;
      const key = `${a.stance.weapon.look}|${a.stance.weapon.reach}`;
      let g = this.held.get(a.id);
      if (g && g.key !== key) {
        this.drop(a.id);
        g = undefined;
      }
      if (!g) {
        g = { key, sword: this.make(swordParts(a.stance.weapon)), shield: this.make(SHIELD_PARTS) };
        this.held.set(a.id, g);
      }
      this.put(g.sword, fist(rElbow, rWrist), a.body.blade, a.at.yawRad);
      this.put(g.shield, fist(lElbow, lWrist, 0.05), a.body.face, a.at.yawRad);
      g.shield.visible = a.stance.shield;
    }
  }

  private make(parts: PropPart[]): THREE.Group {
    const mesh = buildPartsMesh([{ parts, x: 0, y: 0, z: 0 }], this.mats!);
    mesh.traverse((n) => (n.userData.skipFlat2D = true));
    this.group.add(mesh);
    return mesh;
  }

  private put(g: THREE.Group, at: V3, along: V3, yawRad: number): void {
    g.position.set(at.x, at.y, at.z);
    const d = outOf(along, { x: 0, y: 0, z: 0, yawRad });
    g.quaternion.setFromUnitVectors(UP, this.dir.set(d.x, d.y, d.z).normalize());
  }

  private drop(id: string): void {
    const g = this.held.get(id);
    if (!g) return;
    for (const n of [g.sword, g.shield]) {
      disposeParts(n);
      this.group.remove(n);
    }
    this.held.delete(id);
  }

  clear(): void {
    for (const id of [...this.held.keys()]) this.drop(id);
  }
}
