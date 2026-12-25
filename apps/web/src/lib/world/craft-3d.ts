import * as THREE from 'three';
import { deckBody, sideInTheWay, type Deck } from './decks';
import { buildPartsMesh, disposeParts, type WorldMaterials } from './prop-mesh';

/** How the blades lie when they stand still. */
export const REST_ANGLE = 0.62;
/** Turns a second at full speed: slow enough to see that they turn. */
const ROUND = 2.6;

/** Something with a cabin or with blades, in the pieces that come off or go round. */
export class CraftMesh {
  readonly group = new THREE.Group();
  private readonly roof: THREE.Group | null = null;
  private readonly sides: { nx: number; nz: number; mesh: THREE.Group }[] = [];
  private readonly blades: { about: 'up' | 'ahead' | 'side'; over: boolean; hub: THREE.Group }[] = [];
  /** Parked, the blades rest across it rather than along it. */
  private angle = REST_ANGLE;
  private open = '';

  constructor(
    readonly deck: Deck,
    mats: WorldMaterials,
  ) {
    const build = (parts: Deck['hull']) => {
      const mesh = buildPartsMesh([{ parts, x: 0, y: 0, z: 0 }], mats, { bevel: 0.03 });
      this.group.add(mesh);
      return mesh;
    };
    build(deckBody({ ...deck, cabin: undefined }));
    if (deck.cabin) {
      this.roof = build(deck.cabin.roof);
      for (const { nx, nz, parts } of deck.cabin.sides) this.sides.push({ nx, nz, mesh: build(parts) });
    }
    for (const r of deck.rotors ?? []) {
      const hub = build(r.parts);
      hub.position.set(r.x, r.y, r.z);
      this.blades.push({ about: r.about, over: !!r.over, hub });
    }
    this.group.traverse((n) => (n.userData.skipFlat2D = true));
  }

  /** `lean` and `nose` in radians; `spin` is how fast the blades go, 0 to 1. */
  place(at: { x: number; y: number; z: number; yawRad: number }, nose: number, lean: number, spin: number, dt: number): void {
    this.group.position.set(at.x, at.y, at.z);
    this.group.rotation.set(nose, at.yawRad, lean, 'YXZ');
    if (spin) this.angle = (this.angle + spin * ROUND * Math.PI * 2 * dt) % (Math.PI * 2);
    for (const { about, hub } of this.blades) {
      if (about === 'up') hub.rotation.y = this.angle;
      else if (about === 'side') hub.rotation.x = this.angle * 2;
      else hub.rotation.z = this.angle * 2;
    }
  }

  /** Take off the roof and whatever side stands before `eye`, to look in; null closes it again. Returns whether that changed anything. */
  look(eye: { x: number; z: number } | null): boolean {
    const { x, z } = this.group.position;
    const far = eye ? Math.hypot(eye.x - x, eye.z - z) || 1 : 1;
    const to = eye && { x: (eye.x - x) / far, z: (eye.z - z) / far };
    const off = this.sides.map((s) => !!to && sideInTheWay(s, this.group.rotation.y, to));
    const key = `${!!eye}|${off}`;
    if (key === this.open) return false;
    this.open = key;
    if (this.roof) this.roof.visible = !eye;
    this.sides.forEach((s, i) => (s.mesh.visible = !off[i]));
    for (const b of this.blades) if (b.over) b.hub.visible = !eye;
    return true;
  }

  dispose(): void {
    this.group.removeFromParent();
    disposeParts(this.group);
  }
}
