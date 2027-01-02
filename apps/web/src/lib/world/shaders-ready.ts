import * as THREE from 'three';
import { animalInk } from './animal-mesh';
import type { WorldMaterials } from './prop-mesh';

/** Longer than this and it may as well be drawn. */
const PATIENCE_MS = 4000;
type Ready = { isReady?: () => boolean };

/**
 * Has the graphics card get the shaders ready for something not drawn before, and waits without holding up the picture.
 * three's own `compileAsync` asks after the material, which others may have had drawn differently, or thrown away, by then.
 */
export async function shadersReady(renderer: THREE.WebGLRenderer, what: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene): Promise<void> {
  const had = new Set<unknown>(renderer.info.programs);
  renderer.compile(what, camera, scene);
  let waiting = ((renderer.info.programs ?? []) as Ready[]).filter((p) => !had.has(p));
  const until = performance.now() + PATIENCE_MS;
  while (waiting.length && performance.now() < until) {
    await new Promise((go) => setTimeout(go, 20));
    waiting = waiting.filter((p) => p.isReady && !p.isReady());
  }
}

/**
 * Things too small to see that need the shaders the street will ask for later: the first animal with a line round it, the
 * first person or bush whose shadow is thrown by both sides of a surface. In the scene from the start, they have those made
 * while the world loads, and not in the middle of a walk.
 */
export class Forerunners {
  readonly group = new THREE.Group();
  private readonly speck = new THREE.BufferGeometry();
  private readonly line = animalInk('#000000');
  /** With a picture on it, which three takes along into its shadow. */
  private readonly painted = animalInk('#000000') as THREE.MeshBasicMaterial;
  private readonly dot = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  private readonly bones: THREE.Skeleton;
  private worldGroup: THREE.Group | null = null;
  private worldMats: WorldMaterials | null = null;
  private worldSpecks: THREE.BufferGeometry[] = [];

  constructor() {
    this.line.shadowSide = THREE.DoubleSide;
    this.group.name = 'forerunners';
    const none = (size: number) => new Float32Array(3 * size);
    this.speck.setAttribute('position', new THREE.BufferAttribute(none(3), 3));
    this.speck.setAttribute('normal', new THREE.BufferAttribute(none(3).fill(1), 3));
    this.speck.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(12), 4));
    this.speck.setAttribute('skinWeight', new THREE.BufferAttribute(none(4).fill(0.25), 4));
    this.speck.setAttribute('uv', new THREE.BufferAttribute(none(2), 2));
    this.painted.shadowSide = THREE.DoubleSide;
    this.painted.map = this.dot;
    this.dot.needsUpdate = true;
    const bone = new THREE.Bone();
    this.bones = new THREE.Skeleton([bone]);
    this.group.add(bone);
    for (const look of [this.line, this.painted]) {
      const bent = new THREE.SkinnedMesh(this.speck, look);
      bent.bind(this.bones);
      for (const mesh of [new THREE.Mesh(this.speck, look), bent]) {
        mesh.castShadow = true;
        mesh.frustumCulled = false;
        this.group.add(mesh);
      }
    }
    this.group.traverse((o) => (o.userData.skipFlat2D = true));
  }

  /** Pre-warm vehicle, glass, leaf (double-sided toon), unshadowed, smoke, and ink shaders before vehicles appear. */
  warmWorld(mats: WorldMaterials): void {
    if (this.worldMats === mats) return;
    this.clearWorld();
    this.worldMats = mats;
    const grp = new THREE.Group();
    grp.name = 'forerunners-world';
    const mkGeo = (withAlpha = false, withPuff = false) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(withAlpha ? 12 : 9).fill(1), withAlpha ? 4 : 3));
      g.setAttribute('aPane', new THREE.BufferAttribute(new Float32Array(3), 1));
      g.setAttribute('aFinish', new THREE.BufferAttribute(new Float32Array(3), 1));
      if (withPuff) g.setAttribute('aPuff', new THREE.BufferAttribute(new Float32Array(9), 3));
      this.worldSpecks.push(g);
      return g;
    };
    const solidGeo = mkGeo(false);
    const glassGeo = mkGeo(true);
    const smokeGeo = mkGeo(false, true);

    const entries: Array<[THREE.BufferGeometry, THREE.Material, boolean]> = [
      [solidGeo, mats.solidLocal, false],
      [solidGeo, mats.solidLocal, true],
      [solidGeo, mats.solid, false],
      [solidGeo, mats.solid, true],
      [solidGeo, mats.ground, false],
      [solidGeo, mats.leaf, false],
      [solidGeo, mats.leaf, true],
      [glassGeo, mats.glass, false],
      [solidGeo, mats.glow, false],
      [smokeGeo, mats.smoke, false],
      [smokeGeo, mats.smokeShade, true],
    ];
    for (const [geo, mat, castShadow] of entries) {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = castShadow;
      m.frustumCulled = false;
      m.userData.skipFlat2D = true;
      grp.add(m);
    }
    const instSmoke = new THREE.InstancedMesh(smokeGeo, mats.smoke, 1);
    instSmoke.count = 1;
    instSmoke.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array([1, 1, 1]), 3);
    instSmoke.frustumCulled = false;
    instSmoke.userData.skipFlat2D = true;
    grp.add(instSmoke);
    if (mats.ink) {
      const lines = new THREE.LineSegments(solidGeo, mats.ink);
      lines.frustumCulled = false;
      lines.userData.skipFlat2D = true;
      grp.add(lines);
    }
    this.worldGroup = grp;
    this.group.add(grp);
  }

  private clearWorld(): void {
    if (this.worldGroup) {
      this.worldGroup.traverse((o) => {
        if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
      });
      this.worldGroup.removeFromParent();
      this.worldGroup = null;
    }
    for (const g of this.worldSpecks) g.dispose();
    this.worldSpecks = [];
    this.worldMats = null;
  }

  dispose(): void {
    this.clearWorld();
    this.group.removeFromParent();
    this.speck.dispose();
    this.line.dispose();
    this.painted.dispose();
    this.dot.dispose();
    this.bones.dispose();
  }
}
