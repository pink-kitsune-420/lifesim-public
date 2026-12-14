// Share the exact orientation and shape criteria with the general mesh
// report. Numeric fixtures and the local viewer both read posed geometry.
import { Vector3 } from 'three';
import { getUniversalHumanAsset } from '../apps/web/src/lib/rig3d/universal-human-data.ts';
import { inspectMeshQuality, MESH_QUALITY_DEFAULTS } from '../apps/web/src/lib/rig3d/mesh-quality.ts';
import { posedSurface, partition } from './rig-posed-surface.mjs';

export const panelNames = ['torso_clothing', 'pelvis_bottoms', 'thigh', 'shin'];

function reader(mesh, name, ids) {
  const { dest, pos, update } = posedSurface(mesh, ids);
  dest.setIndex(Array.from(ids));
  function point(index) {
    return new Vector3().fromBufferAttribute(pos, index).applyMatrix4(mesh.matrixWorld);
  }
  return (bind, markers) => {
    update(bind);
    let minAlignment = 1,
      degenerate = 0,
      minArea = Infinity;
    const flagged = [];
    const quality = inspectMeshQuality(dest, {
      visitFace(face, q, dot, area) {
        if (dot !== null) minAlignment = Math.min(minAlignment, dot);
        minArea = Math.min(minArea, area);
        if (area <= 5e-6) degenerate++;
        const fold = dot !== null && dot < 0;
        const thin = q < MESH_QUALITY_DEFAULTS.sliverQuality;
        if (fold || thin) {
          flagged.push(face);
          if (markers) markers.push({ name, face, fold, thin, points: [point(ids[face * 3]), point(ids[face * 3 + 1]), point(ids[face * 3 + 2])] });
        }
      },
    });
    const { triangles, folded, slivers, normalMismatch, worstQuality } = quality;
    if (!triangles || triangles * 3 !== ids.length || !Number.isFinite(minArea)) throw Error('Incomplete sample on ' + name);
    return {
      triangles,
      folded,
      slivers,
      normalMismatch,
      degenerate,
      minAreaMm2: +minArea.toFixed(6),
      minAlignment: +minAlignment.toFixed(5),
      worstQuality,
      flagged,
    };
  };
}

/** Bind the current topology once. Recreate this probe after changing the
 * outfit or replacing the rig. Markers are optional world-space corners. */
export function foldProbe(rig, torso) {
  const groups = partition(torso, getUniversalHumanAsset().torsoTris);
  const readers = new Map([['groin', reader(torso, 'groin', groups.get('groin'))]]);
  for (const name of panelNames) {
    const mesh = rig.root.getObjectByName(name);
    if (mesh?.visible && mesh.isSkinnedMesh && mesh.geometry.index) readers.set(name, reader(mesh, name, mesh.geometry.index.array));
  }
  return (bind = false, markers) => {
    const data = {};
    for (const [name, sample] of readers) data[name] = sample(bind, markers);
    return data;
  };
}
