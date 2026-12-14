import { BufferAttribute, type SkinnedMesh } from 'three';
import { morphTextureBytes } from './anatomy-detail';
import { garmentSourceIndices, torsoSourceLookup } from './universal-human-data';

export type BendPanel = { mesh: SkinnedMesh; outline: SkinnedMesh | null };

function followsKnee(id: string) {
  return id === 'core.left-knee:compression' || id === 'core.right-knee:compression';
}

/** Upper bound before the torso deltas are baked. An outline shares the panel texture. */
export function bendPanelBytes(panels: readonly BendPanel[], id: string) {
  if (!followsKnee(id)) return 0;
  let bytes = 0;
  for (const { mesh } of panels) bytes += morphTextureBytes(garmentSourceIndices(mesh.geometry)?.length ?? 0, 1, true);
  return bytes;
}

/**
 * Carry the fitted knee around the same arc as the skin, including its
 * normal change. The original vertices survive torso refinement and UV
 * splits. Rebind on a rebuild, then only copy scalar influences per tick.
 */
export function bindBendPanels(body: SkinnedMesh, source: Uint16Array, panels: readonly BendPanel[]) {
  const data = body.geometry.morphAttributes;
  const index = torsoSourceLookup(source);
  const normalRef = body.geometry.getAttribute('normal');
  const bindings: { mesh: SkinnedMesh; targets: number[] }[] = [];
  let bytes = 0;
  for (const { mesh, outline } of panels) {
    const geom = mesh.geometry,
      src = garmentSourceIndices(geom);
    if (!src) continue;
    const positions: BufferAttribute[] = [],
      normals: BufferAttribute[] = [],
      targets: number[] = [];
    for (let k = 0; k < (data.position?.length ?? 0); k++) {
      const attr = data.position![k]!,
        n = data.normal?.[k];
      if (!n || !followsKnee(attr.name)) continue;
      const pos = new Float32Array(src.length * 3),
        normal = new Float32Array(pos.length);
      let active = false;
      for (let v = 0; v < src.length; v++) {
        const i = index.get(src[v]!);
        if (i === undefined) continue;
        // The outer curve travels farther, the lining inside the bend less.
        const facing = normalRef.getZ(i);
        const ease = 1 + (facing < 0 ? 0.14 : 0.09) * facing;
        for (let j = 0; j < 3; j++) {
          pos[v * 3 + j] = attr.getComponent(i, j) * ease;
          normal[v * 3 + j] = n.getComponent(i, j);
          if (pos[v * 3 + j] !== 0) active = true;
        }
      }
      if (!active) continue;
      const a = new BufferAttribute(pos, 3);
      a.name = attr.name;
      positions.push(a);
      normals.push(new BufferAttribute(normal, 3));
      targets.push(k);
    }
    if (geom.morphAttributes.position) geom.dispose();
    geom.morphTargetsRelative = true;
    // Empty arrays still request a morph shader in Three.
    geom.morphAttributes = positions.length ? { position: positions, normal: normals } : {};
    geom.computeBoundingBox();
    geom.boundingSphere = null;
    bytes += morphTextureBytes(src.length, targets.length, true);
    for (const piece of [mesh, outline]) {
      if (!piece) continue;
      if (targets.length) {
        piece.updateMorphTargets();
        bindings.push({ mesh: piece, targets });
      } else {
        piece.morphTargetInfluences = [];
        piece.morphTargetDictionary = {};
      }
    }
  }
  const sync = () => {
    for (const { mesh, targets } of bindings) {
      for (let i = 0; i < targets.length; i++) mesh.morphTargetInfluences![i] = body.morphTargetInfluences?.[targets[i]!] ?? 0;
    }
  };
  sync();
  return { bytes, sync };
}
