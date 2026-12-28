import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { linkOutline } from './anime-toon-material';

type Track = <G extends THREE.BufferGeometry>(g: G) => G;
const skeletonOf = (m: THREE.Mesh) => (m instanceof THREE.SkinnedMesh ? m.skeleton : null);
const outlineOf = (m: THREE.Mesh) =>
  (m.userData.siblingOutline ?? m.children.find((c) => c.userData.isOutline)) as THREE.Mesh<THREE.BufferGeometry, THREE.Material> | undefined;

/** What has to be the same for two parts to be drawn as one. */
function sameWork(a: THREE.Mesh, b: THREE.Mesh): boolean {
  const names = (m: THREE.Mesh) => Object.keys(m.geometry.attributes).sort().join();
  return (
    a.material === b.material &&
    a.visible === b.visible &&
    !!a.geometry.index === !!b.geometry.index &&
    skeletonOf(a) === skeletonOf(b) &&
    (!(a instanceof THREE.SkinnedMesh) || !(b instanceof THREE.SkinnedMesh) || a.bindMatrix.equals(b.bindMatrix)) &&
    !!outlineOf(a) === !!outlineOf(b) &&
    names(a) === names(b)
  );
}

/**
 * Draws the parts under `root` that look alike as one mesh, each with its one line round it. For somebody in the street, whose
 * locks of hair are never restyled one at a time. Do it after the ink is worked out: every lock thins towards its own tip.
 */
export function joinParts(root: THREE.Object3D, parts: readonly THREE.Mesh[], trackGeo: Track): THREE.Mesh[] {
  root.updateWorldMatrix(true, true);
  const inRoot = root.matrixWorld.clone().invert();
  const groups: THREE.Mesh[][] = [];
  for (const part of parts) {
    if (Array.isArray(part.material) || Object.keys(part.geometry.morphAttributes).length) continue;
    const group = groups.find((g) => sameWork(g[0]!, part));
    if (group) group.push(part);
    else groups.push([part]);
  }
  const made: THREE.Mesh[] = [];
  for (const group of groups) {
    if (group.length < 2) continue;
    const first = group[0]!;
    const bones = skeletonOf(first);
    // Whatever hangs on bones is already in the body's own space.
    const placed = group.map((m) => {
      const g = m.geometry.clone();
      return bones ? g : g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inRoot, m.matrixWorld));
    });
    const geo = mergeGeometries(placed);
    for (const g of placed) g.dispose();
    if (!geo) continue;
    geo.userData.inkFixed = !!geo.getAttribute('aInk');
    trackGeo(geo);
    const draw = (like: THREE.Mesh): THREE.Mesh => {
      const material = like.material as THREE.Material;
      const mesh = bones ? new THREE.SkinnedMesh(geo, material) : new THREE.Mesh(geo, material);
      if (mesh instanceof THREE.SkinnedMesh) mesh.bind(bones!, (first as THREE.SkinnedMesh).bindMatrix);
      mesh.name = like.name;
      mesh.visible = like.visible;
      mesh.castShadow = like.castShadow;
      mesh.receiveShadow = like.receiveShadow;
      mesh.frustumCulled = like.frustumCulled;
      mesh.renderOrder = like.renderOrder;
      mesh.layers.mask = like.layers.mask;
      return mesh;
    };
    const mesh = draw(first);
    const line = outlineOf(first);
    if (line) {
      const outline = draw(line);
      Object.assign(outline.userData, line.userData);
      linkOutline(outline, mesh);
      if (first.userData.siblingOutline) {
        Object.defineProperty(mesh.userData, 'siblingOutline', { value: outline, configurable: true });
        root.add(outline);
      } else mesh.add(outline);
    }
    for (const m of group) {
      outlineOf(m)?.removeFromParent();
      m.removeFromParent();
      m.geometry.dispose();
    }
    root.add(mesh);
    made.push(mesh);
  }
  return made;
}
