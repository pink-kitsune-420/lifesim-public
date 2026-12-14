// Follow each side of the head split, including separate UV islands.
// Use the unmasked body index as the reference for shared edges.
import { Vector3, Vector4 } from 'three';
import { getUniversalHumanAsset } from '../apps/web/src/lib/rig3d/universal-human-data.ts';

function copies(src) {
  const result = new Map();
  for (const [i, id] of src.entries()) {
    if (!result.has(id)) result.set(id, []);
    result.get(id).push(i);
  }
  return result;
}
function edges(src, index, points) {
  const result = new Set();
  for (let i = 0; i < index.length; i += 3)
    for (let j = 0; j < 3; j++) {
      const a = src[index[i + j]],
        b = src[index[i + ((j + 1) % 3)]];
      if (points.has(a) && points.has(b)) result.add(Math.min(a, b) * 65536 + Math.max(a, b));
    }
  return result;
}
export function neckProbe(rig) {
  const { headSrc, torsoSrc, torsoTris, headTris } = getUniversalHumanAsset();
  const h = rig.root.getObjectByName('head_skin'),
    b = rig.root.getObjectByName('torso_skin');
  const hi = h.geometry.index.array,
    bi = b.geometry.index.array;
  const head = copies(headSrc),
    body = copies(torsoSrc);
  const border = new Set([...head.keys()].filter((s) => body.has(s)));
  const original = edges(torsoSrc, torsoTris, border),
    seam = Array.from(edges(headSrc, headTris, border)).filter((s) => original.has(s));
  const seenHead = edges(headSrc, hi, border),
    seenBody = edges(torsoSrc, bi, border);
  const missing = seam.filter((e) => !seenHead.has(e) || !seenBody.has(e));
  // The lip and its lining intentionally share a position across two materials.
  const oral = new Set();
  for (const g of h.geometry.groups) if (g.materialIndex === 1) for (let i = g.start; i < g.start + g.count; i++) oral.add(hi[i]);
  const pairs = [],
    twins = [],
    lining = [];
  for (const [id, rows] of head) {
    for (const i of rows) for (const j of body.get(id) ?? []) pairs.push([i, j]);
    const first = rows[0];
    for (const k of rows.slice(1)) (oral.has(first) === oral.has(k) ? twins : lining).push([first, k]);
  }
  let weightErrors = 0;
  function same(a, i, b, j) {
    for (const key of ['skinIndex', 'skinWeight']) {
      const left = a.geometry.attributes[key],
        right = b.geometry.attributes[key];
      for (let n = 0; n < 4; n++) if (left.getComponent(i, n) !== right.getComponent(j, n)) return false;
    }
    return true;
  }
  for (const [i, j] of pairs) if (!same(h, i, b, j)) weightErrors++;
  for (const [i, j] of twins) if (!same(h, i, h, j)) weightErrors++;
  const p = new Vector3(),
    q = new Vector3(),
    n = new Vector3(),
    m = new Vector3(),
    v = new Vector4();
  const round = (x) => Math.round(x * 1e5) / 1e5;
  function normal(mesh, i, result) {
    const a = mesh.geometry.attributes.normal;
    v.set(a.getX(i), a.getY(i), a.getZ(i), 0);
    mesh.applyBoneTransform(i, v).applyMatrix4(mesh.matrixWorld);
    if (!Number.isFinite(v.lengthSq()) || v.lengthSq() < 1e-12) throw Error('Invalid skin normal');
    return result.set(v.x, v.y, v.z).normalize();
  }
  function compare(rows, other) {
    let gap = 0,
      angle = 0,
      split = 0;
    for (const [i, j] of rows) {
      h.getVertexPosition(i, p).applyMatrix4(h.matrixWorld);
      other.getVertexPosition(j, q).applyMatrix4(other.matrixWorld);
      const mm = p.distanceTo(q) * 1000;
      if (!Number.isFinite(mm)) throw Error('Invalid seam position');
      gap = Math.max(gap, mm);
      const deg = (normal(h, i, n).angleTo(normal(other, j, m)) * 180) / Math.PI;
      angle = Math.max(angle, deg);
      if (deg > 0.01) split++;
    }
    return { pairs: rows.length, gapMm: round(gap), maxDegrees: round(angle), split };
  }
  return {
    vertices: border.size,
    edges: seam.length,
    missing: missing.length,
    weightErrors,
    lines(onlyMissing = false) {
      const points = [];
      for (const key of onlyMissing ? missing : seam)
        for (const s of [Math.floor(key / 65536), key % 65536]) {
          points.push(h.getVertexPosition(head.get(s)[0], new Vector3()).applyMatrix4(h.matrixWorld));
        }
      return points;
    },
    sample() {
      return { neck: compare(pairs, b), uv: compare(twins, h), lining: compare(lining, h) };
    },
  };
}
