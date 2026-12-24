import * as THREE from 'three';
import type { Tackle } from './angling';

/** The same rod, line and float in 3D. */
export class Tackle3D {
  readonly group = new THREE.Group();
  private readonly wood = new THREE.MeshBasicMaterial({ color: '#8d6236' });
  private readonly rod: THREE.Mesh[] = [];
  private readonly line: THREE.Line;
  private readonly float: THREE.Mesh;
  private readonly tip: THREE.Mesh;
  private readonly rings: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly stick = new THREE.CylinderGeometry(0.8, 1, 1, 6).translate(0, 0.5, 0);

  constructor() {
    this.group.name = 'fishing_tackle';
    for (let i = 0; i < 3; i++) this.rod.push(new THREE.Mesh(this.stick, this.wood));
    this.line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#f4f4ee', transparent: true, opacity: 0.85 }));
    this.line.geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(27), 3));
    this.line.frustumCulled = false;
    this.float = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshBasicMaterial({ color: '#f4efe4' }));
    this.tip = new THREE.Mesh(
      new THREE.SphereGeometry(0.052, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#d5402f' }),
    );
    this.float.add(this.tip);
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(0.93, 1, 28).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false }),
      );
      this.rings.push(m);
    }
    this.group.add(...this.rod, this.line, this.float, ...this.rings);
    this.group.traverse((n) => (n.userData.skipFlat2D = true));
    this.group.visible = false;
  }

  /** `ground` is the height all of it is measured from. */
  update(t: Tackle | null, ground: number): void {
    this.group.visible = !!t;
    if (!t) return;
    this.group.position.y = ground;
    const up = new THREE.Vector3(0, 1, 0);
    this.rod.forEach((m, i) => {
      const [a, b] = [new THREE.Vector3(...t.rod[i]!), new THREE.Vector3(...t.rod[i + 1]!)];
      const d = b.clone().sub(a);
      const r = 0.014 - i * 0.004;
      m.position.copy(a);
      m.scale.set(r, d.length(), r);
      m.quaternion.setFromUnitVectors(up, d.normalize());
    });
    const pos = this.line.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < 9; i++) pos.setXYZ(i, ...(t.line[i] ?? t.line.at(-1)!));
    pos.needsUpdate = true;
    this.float.visible = !!t.float;
    if (t.float) this.float.position.set(t.float.x, t.float.up, t.float.z);
    this.rings.forEach((m, i) => {
      const r = t.rings[i];
      m.visible = !!r && !!t.float;
      if (!r || !t.float) return;
      m.position.set(t.float.x, 0.03, t.float.z);
      m.scale.setScalar(r.r);
      m.material.opacity = r.a * 0.7;
    });
  }

  dispose(): void {
    this.stick.dispose();
    this.wood.dispose();
    for (const m of [this.line, this.float, this.tip, ...this.rings]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
