import { BufferAttribute, MathUtils, type SkinnedMesh } from 'three';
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
export function bindBendPanels(body: SkinnedMesh, source: Uint16Array, panels: readonly BendPanel[], rigidKneeY?: number) {
  const data = body.geometry.morphAttributes;
  const index = torsoSourceLookup(source);
  const positionRef = body.geometry.getAttribute('position');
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
        // A rigid femur occupies the hollow behind the knee. Retain the
        // outer cap motion but roll the back panel out over the shaft.
        // Use the shared torso normal so split panels agree at their seam.
        const row = rigidKneeY === undefined ? 0 : positionRef.getY(i) - rigidKneeY;
        const rear = rigidKneeY === undefined ? 0 : MathUtils.smoothstep(-facing, 0, 0.9);
        const backing = rear * MathUtils.smoothstep(row, -0.032, 0.02);
        // Near equal thigh/shin weights, pushing straight back can flatten a
        // whole ring in deep flexion. Let the cloth slide toward the cuff.
        // This knee's existing morph supplies the side and the bend weight.
        const slide = rear * MathUtils.smoothstep(row, -0.15, -0.025) * (1 - MathUtils.smoothstep(row, -0.025, 0.028)) * 0.016;
        const ease = MathUtils.lerp(1 + (facing < 0 ? 0.14 : 0.09) * facing, -0.35, backing);
        const normalEase = MathUtils.lerp(1, -0.35, backing);
        for (let j = 0; j < 3; j++) {
          pos[v * 3 + j] = attr.getComponent(i, j) * ease;
          normal[v * 3 + j] = n.getComponent(i, j) * normalEase;
          if (j === 1 && slide && attr.getZ(i) > 0) pos[v * 3 + j] = pos[v * 3 + j]! - slide;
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
