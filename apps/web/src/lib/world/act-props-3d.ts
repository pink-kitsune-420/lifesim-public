import * as THREE from 'three';
import type { JointWorldMap } from '../rig3d/rig3d-types';
import { actProps } from './act-props';
import type { Perch } from './perches';
import type { PlayerAct } from './player-act';
import { buildPartsMesh, disposeParts, type WorldMaterials } from './prop-mesh';
import type { PropPart } from './prop-parts';

/** What the player is holding and working on, in 3D. */
export class ActProps3D {
  readonly group = new THREE.Group();
  private mats: WorldMaterials | null = null;
  private readonly slots = [new THREE.Group(), new THREE.Group()] as const;
  private readonly shown = ['', ''];

  constructor() {
    this.group.name = 'player_act_props';
    this.group.add(...this.slots);
  }

  update(
    act: PlayerAct | null,
    perch: Perch | null,
    body: { x: number; z: number; yawRad: number },
    joints: JointWorldMap | null,
    mats: WorldMaterials,
    seconds: number,
    opts?: { skipWorktop?: boolean },
  ): void {
    if (mats !== this.mats) this.clear();
    this.mats = mats;
    if (!act || !perch || !joints?.lWrist || !joints.rWrist) {
      this.clear();
      return;
    }
    const cos = Math.cos(body.yawRad);
    const sin = Math.sin(body.yawRad);
    const local = (v: THREE.Vector3) => ({
      x: (v.x - body.x) * cos - (v.z - body.z) * sin,
      y: v.y,
      z: (v.x - body.x) * sin + (v.z - body.z) * cos,
    });
    const { held, worktop } = actProps(act, { l: local(joints.lWrist), r: local(joints.rWrist) }, perch, seconds);
    this.fill(0, held, mats);
    this.fill(1, opts?.skipWorktop ? [] : worktop, mats);
    for (const [i, yaw] of [body.yawRad, ((perch.on?.turns ?? 0) * Math.PI) / 2].entries()) {
      this.slots[i]!.position.set(body.x, 0, body.z);
      this.slots[i]!.rotation.y = yaw;
    }
  }

  private fill(i: 0 | 1, parts: PropPart[], mats: WorldMaterials): void {
    const key = parts.map((p) => `${p.c}${[p.x, p.y, p.z, p.w, p.h, p.d].map((v) => Math.round(v * 200)).join()}`).join('|');
    if (key === this.shown[i]) return;
    this.shown[i] = key;
    const slot = this.slots[i]!;
    disposeParts(slot);
    slot.clear();
    if (!parts.length) return;
    const mesh = buildPartsMesh([{ parts, x: 0, y: 0, z: 0 }], mats);
    mesh.traverse((n) => (n.userData.skipFlat2D = true));
    slot.add(mesh);
  }

  clear(): void {
    for (const [i, slot] of this.slots.entries()) {
      disposeParts(slot);
      slot.clear();
      this.shown[i] = '';
    }
  }
}
