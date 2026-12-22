import * as THREE from 'three';

const DRAPE_FRONT_LOAD = 1.5;

/** Fitted hair is in head-local rest space. Use the existing skeleton for
 * longer styles. A standalone preview without a rig can use the same cut. */
export function hairBinding(skeleton?: THREE.Skeleton, shoulderFall = 0.15) {
  const rigid = (geometry: THREE.BufferGeometry, material: THREE.Material) => new THREE.Mesh(geometry, material);
  const fixed = { key: '', mesh: rigid };
  if (!skeleton) return fixed;
  const joint = (name: string) => skeleton.bones.findIndex((b) => b.name === name);
  const headId = joint('head'),
    chestId = joint('chest'),
    spineId = joint('spine'),
    hipsId = joint('hips');
  const head = skeleton.bones[headId];
  if (!head || chestId < 0 || spineId < 0 || hipsId < 0) return fixed;
  const bind = skeleton.boneInverses[headId]!.clone().invert();
  const below = (index: number) => bind.elements[13]! - skeleton.boneInverses[index]!.clone().invert().elements[13]!;
  const chest = below(chestId),
    spine = below(spineId),
    hips = below(hipsId);
  // A cache hit can reuse indices and weights across recolours, but
  // changing the spine or bone ordering must invalidate them.
  const key = [headId, chestId, spineId, hipsId, chest, spine, hips].join('/');
  const fall = Math.max(0.01, shoulderFall);
  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, drape = false): THREE.Mesh => {
    if (!geometry.getAttribute('skinIndex')) {
      const p = geometry.getAttribute('position');
      let minY = Infinity;
      for (let i = 0; i < p.count; i++) minY = Math.min(minY, p.getY(i));
      if (minY > -0.022) return rigid(geometry, material);
      const ids = new Uint16Array(p.count * 4);
      const weights = new Float32Array(p.count * 4);
      // A continuous sheet can yield over a longer distance. Keep the
      // side locks and tied ends close as they pass the collar.
      const edge = drape ? 0.145 : 0.2;
      const span = drape ? 1.49 : 1.365;
      const start = drape ? 0.382 : 0.356;
      for (let i = 0; i < p.count; i++) {
        const y = -p.getY(i);
        // Ease into a straight ramp, then ease out again. A short
        // cubic blend stretches the ends of locks during head turns.
        const along = THREE.MathUtils.clamp((y / fall + start) / span, 0, 1);
        // A head turn moves a point in proportion to its distance from the neck, and a sheet's lower band lies
        // about 2.5x farther out than the skull. Spend more of the blend near the skull, so the stretch per
        // millimetre stays even down the band; the band still starts and ends at the same heights.
        const t = drape ? Math.log1p(DRAPE_FRONT_LOAD * along) / Math.log1p(DRAPE_FRONT_LOAD) : along;
        const q = Math.min(t, 1 - t);
        const ramp = (q < edge ? (q * q) / (2 * edge) : q - edge * 0.5) / (1 - edge);
        const body = t < 0.5 ? ramp : 1 - ramp;
        // Over the ribcage the body already shares rotation between
        // chest and spine. Centre the transition near the joint.
        const trunk = THREE.MathUtils.smoothstep(y, fall * 0.81, (chest + spine) * 0.5);
        const pelvis = THREE.MathUtils.smoothstep(y, spine, hips);
        const a = i * 4;
        ids[a] = headId;
        ids[a + 1] = chestId;
        ids[a + 2] = spineId;
        ids[a + 3] = hipsId;
        weights[a] = 1 - body;
        weights[a + 1] = body * (1 - trunk);
        weights[a + 2] = body * trunk * (1 - pelvis);
        weights[a + 3] = body * trunk * pelvis;
      }
      geometry.setAttribute('skinIndex', new THREE.BufferAttribute(ids, 4));
      geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
    }
    const part = new THREE.SkinnedMesh(geometry, material);
    part.bind(skeleton, bind);
    // Match the existing head and clothing meshes. A fixed rest-space
    // sphere does not describe the posed lengths.
    part.frustumCulled = false;
    return part;
  };
  return { key, mesh };
}
