import * as THREE from 'three';
import { createContactReader } from './contact-reader';

// Project the top of the drawn lap into actor space. Only index triangles
// influenced by the pelvis or upper legs. Rebuild when a garment cut changes.
export function createLapSurface() {
  const cache = new WeakMap<
    THREE.SkinnedMesh,
    { index: THREE.BufferAttribute | null; ids: number[]; triangles: number[]; points: THREE.Vector3[] }
  >();
  const cells = new Map<number, number[]>();
  const faces: THREE.Vector3[] = [];
  const sample = createContactReader();
  const matrix = new THREE.Matrix4();
  const cell = (n: number) => Math.floor(n / 0.025);
  function prepare(root: THREE.Object3D, inverse: THREE.Matrix4, floorOnly = false) {
    let low = Infinity;
    for (const entries of cells.values()) entries.length = 0;
    faces.length = 0;
    for (const mesh of root.children) {
      if (!(mesh instanceof THREE.SkinnedMesh) || !mesh.visible || !/^(torso_skin|pelvis_bottoms|underwear_bottom|thigh|skirt)$/.test(mesh.name))
        continue;
      const g = mesh.geometry,
        indices = g.index,
        weights = g.attributes.skinIndex;
      if (!weights || !indices) continue;
      let patch = cache.get(mesh);
      if (!patch || patch.index !== indices) {
        const used = new Set<number>(),
          triangles: number[] = [];
        // A full seat hangs from the soft glute bones, as on a chair.
        const leg = mesh.skeleton.bones.map((b) => /^(hips|[lr]Thigh|soft_glute[LR])$/.test(b.name));
        for (let j = 0; j < indices.count; j += 3) {
          const a = indices.getX(j),
            b = indices.getX(j + 1),
            c = indices.getX(j + 2);
          if (!leg[weights.getX(a)] && !leg[weights.getX(b)] && !leg[weights.getX(c)]) continue;
          used.add(a).add(b).add(c);
          triangles.push(a, b, c);
        }
        patch = { index: indices, ids: [...used], triangles, points: [] };
        for (const i of used) patch.points[i] = new THREE.Vector3();
        cache.set(mesh, patch);
      }
      const read = sample(mesh),
        { points, triangles } = patch;
      matrix.multiplyMatrices(inverse, mesh.matrixWorld);
      for (const i of patch.ids) read(i, points[i]!).applyMatrix4(matrix);
      if (floorOnly) {
        for (const i of patch.ids) low = Math.min(low, points[i]!.y);
        continue;
      }
      for (let i = 0; i < triangles.length; i += 3) {
        const a = points[triangles[i]!]!,
          b = points[triangles[i + 1]!]!,
          c = points[triangles[i + 2]!]!;
        if (!Number.isFinite(a.x + a.z + b.x + b.z + c.x + c.z)) continue;
        const id = faces.length;
        faces.push(a, b, c);
        const x1 = cell(Math.max(a.x, b.x, c.x)),
          z1 = cell(Math.max(a.z, b.z, c.z));
        for (let z = cell(Math.min(a.z, b.z, c.z)); z <= z1; z++)
          for (let x = cell(Math.min(a.x, b.x, c.x)); x <= x1; x++) {
            const key = z * 1024 + x;
            let entries = cells.get(key);
            if (!entries) cells.set(key, (entries = []));
            entries.push(id);
          }
      }
    }
    return low;
  }
  function gap(p: THREE.Vector3) {
    const entries = cells.get(cell(p.z) * 1024 + cell(p.x));
    if (!entries) return Infinity;
    let top = -Infinity;
    for (const i of entries) {
      const a = faces[i]!,
        b = faces[i + 1]!,
        c = faces[i + 2]!;
      const x = b.x - a.x,
        z = b.z - a.z,
        u = c.x - a.x,
        v = c.z - a.z,
        det = x * v - z * u;
      if (Math.abs(det) < 1e-10) continue;
      const s = ((p.x - a.x) * v - (p.z - a.z) * u) / det;
      if (s < 0 || s > 1) continue;
      const t = ((p.z - a.z) * x - (p.x - a.x) * z) / det;
      if (t < 0 || s + t > 1) continue;
      top = Math.max(top, a.y + (b.y - a.y) * s + (c.y - a.y) * t);
    }
    return p.y - top;
  }
  return { prepare, gap };
}
