import * as THREE from 'three';

/** How far the light of a street lamp reaches over the ground, in metres. The drawn views use the same. */
export const LAMP_REACH = 4.2;
const RINGS = 10;

/**
 * The pool of light under each street lamp after dark. Real lamps would cost every surface a light of its own, and a
 * street has dozens, so this is light laid on the ground: one flat shape, drawn as often as there are lamps.
 */
export class LampLight {
  private readonly shape: THREE.BufferGeometry;
  private readonly look = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    // Haze would be added on top of what is already hazy.
    fog: false,
    toneMapped: false,
  });
  private readonly pools = new Set<THREE.InstancedMesh>();

  constructor() {
    this.shape = new THREE.RingGeometry(0.001, LAMP_REACH, 28, RINGS).rotateX(-Math.PI / 2);
    const at = this.shape.getAttribute('position');
    const warm = new THREE.Color('#ffc987');
    const colours = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i++) {
      const out = Math.min(1, Math.hypot(at.getX(i), at.getZ(i)) / LAMP_REACH);
      const bright = (1 - out) ** 2 * (1 + 2 * out);
      colours.set([warm.r * bright, warm.g * bright, warm.b * bright], i * 3);
    }
    this.shape.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    this.setDaylight(1);
  }

  /** One mesh for all the lamps of a piece of street, or null without any. */
  over(lamps: readonly { x: number; y: number; z: number }[]): THREE.InstancedMesh | null {
    if (!lamps.length) return null;
    const mesh = new THREE.InstancedMesh(this.shape, this.look, lamps.length);
    // Just clear of the pavement, which stands a little above the ground.
    lamps.forEach((l, i) => mesh.setMatrixAt(i, new THREE.Matrix4().setPosition(l.x, l.y + 0.05, l.z)));
    mesh.renderOrder = 1;
    mesh.name = 'lamp-light';
    mesh.visible = this.look.opacity > 0;
    this.pools.add(mesh);
    return mesh;
  }

  setDaylight(daylight01: number): void {
    // They come on at dusk, and by day there is nothing to draw.
    this.look.opacity = Math.max(0, 1 - daylight01 / 0.55) * 0.42;
    for (const p of this.pools) p.visible = this.look.opacity > 0;
  }

  drop(mesh: THREE.InstancedMesh): void {
    this.pools.delete(mesh);
    mesh.dispose();
  }

  dispose(): void {
    for (const p of this.pools) p.dispose();
    this.pools.clear();
    this.shape.dispose();
    this.look.dispose();
  }
}
