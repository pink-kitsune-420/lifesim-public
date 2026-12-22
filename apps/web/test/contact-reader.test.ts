import { expect, it } from 'vitest';
import * as THREE from 'three';
import { createContactReader } from '../src/lib/rig3d/contact-reader';

it('matches the skinned surface across morphs, joint changes, bind transforms and custom readers', () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0.3, 0.05, 0.18, -0.1, 0.2, 0.36], 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 1, 2, 3, 1, 3, 0, 2], 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute([0.1, 0.25, 0.6, 0.05, 0.7, 0.3, 0, 0], 4));
  g.morphAttributes.position = [new THREE.Float32BufferAttribute([0.03, -0.02, 0.09, 0.01, -0.02, 0.03], 3)];
  g.morphTargetsRelative = true;
  const mesh = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial());
  const bones = Array.from({ length: 4 }, () => new THREE.Bone());
  mesh.add(...bones);
  mesh.position.set(0.7, 0.42, -0.4);
  mesh.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  mesh.bind(skeleton);
  try {
    const start = createContactReader();
    const check = () => {
      mesh.updateMatrixWorld(true);
      const read = start(mesh);
      for (const i of [0, 1, 0]) expect(read(i, new THREE.Vector3()).distanceTo(mesh.getVertexPosition(i, new THREE.Vector3()))).toBeLessThan(1e-12);
    };
    bones[0]!.rotation.z = 0.34;
    check();
    mesh.morphTargetInfluences![0] = 0.78;
    bones[1]!.position.y = -0.19;
    check();
    bones[1]!.rotation.x = 0.35;
    check();
    mesh.getVertexPosition = (i, p) => p.set(i, 0.2, 0.4);
    check();
  } finally {
    skeleton.dispose();
    g.dispose();
    mesh.material.dispose();
  }
});
