import * as THREE from 'three';

/** A soft spot on whatever lies under someone in the air, so you can see how high they are and where they'd land. */
export class ShadowsBelow {
  readonly mesh: THREE.InstancedMesh;
  private readonly at = new THREE.Matrix4();

  constructor() {
    const spot = new THREE.CircleGeometry(0.34, 24).rotateX(-Math.PI / 2);
    const look = new THREE.MeshBasicMaterial({ color: '#140e12', transparent: true, opacity: 0.34, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(spot, look, 16);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 2;
    this.mesh.name = 'shadows-below';
  }

  update(people: readonly { x: number; y: number; z: number; floorY?: number; r?: number }[], daylight01 = 1): void {
    let n = 0;
    for (const p of people) {
      if (p.floorY === undefined || p.y - p.floorY < 0.05 || n >= 16) continue;
      const small = (p.r ? p.r / 0.34 : 1) / (1 + (p.y - p.floorY) * (p.r ? 0.012 : 0.05));
      this.at.makeScale(small, 1, small).setPosition(p.x, p.floorY + 0.04, p.z);
      this.mesh.setMatrixAt(n++, this.at);
    }
    if (this.mesh.count || n) this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    (this.mesh.material as THREE.MeshBasicMaterial).opacity = 0.16 + 0.18 * Math.max(0, Math.min(1, daylight01));
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
