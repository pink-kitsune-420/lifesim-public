// Offline checks in one head-local frame. Include the active skinned vertices
// and their shader normals, even for geometry parented directly to the head.
import { BufferGeometry, Float32BufferAttribute, Mesh, Vector3, Vector4, Matrix4 } from 'three';
import { inspectCrossings, inspectMeshQuality } from '../apps/web/src/lib/rig3d/mesh-quality.ts';

function measureHair(mesh, part) {
  const g = mesh.geometry,
    index = g.index;
  const p = g.attributes.position,
    n = g.attributes.normal;
  const sample = mesh.isSkinnedMesh ? g.clone() : g;
  const current = sample.attributes.position;
  const v = new Vector3(),
    w = new Vector3();
  let extension = 0,
    compression = 0;
  try {
    if (mesh.isSkinnedMesh) {
      const normal = new Vector4();
      for (let j = 0; j < p.count; j++) {
        mesh.getVertexPosition(j, v);
        normal.set(n.getX(j), n.getY(j), n.getZ(j), 0);
        mesh.applyBoneTransform(j, normal).normalize();
        if (!(normal.lengthSq() > 0.9)) throw Error('Invalid skinned hair normal');
        current.setXYZ(j, v.x, v.y, v.z);
        sample.attributes.normal.setXYZ(j, normal.x, normal.y, normal.z);
      }
    }
    let area = Infinity;
    const quality = inspectMeshQuality(sample, {
      visitFace(_i, _q, _alignment, mm2) {
        area = Math.min(area, mm2);
      },
    });
    const { folded, slivers, shortEdges, normalMismatch, worstQuality } = quality;
    Object.assign(part, { folded, slivers, shortEdges, normalMismatch, worstQuality: +worstQuality.toFixed(6), areaMm2: +area.toFixed(6) });
    const lock = part.group === 'bangs' || part.group === 'sides';
    const edges = new Map();
    for (let k = 0; k < index.count; k++) {
      const a = index.getX(k),
        b = index.getX(k % 3 === 2 ? k - 2 : k + 1);
      if (lock) {
        const key = Math.min(a, b) * p.count + Math.max(a, b);
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
      if (sample === g) continue;
      const rest = v.fromBufferAttribute(p, a).distanceTo(w.fromBufferAttribute(p, b));
      if (rest === 0) continue; // Degenerate edges are reported by inspectMeshQuality.
      const length = v.fromBufferAttribute(current, a).distanceTo(w.fromBufferAttribute(current, b));
      const ratio = 100 * (length / rest - 1);
      extension = Math.max(extension, ratio);
      compression = Math.min(compression, ratio);
    }
    Object.assign(part, { extension: +extension.toFixed(3), compression: +compression.toFixed(3) });
    if (!lock) return;
    if ((p.count - 2) % 8) throw Error('Expected eight vertices around each section and two poles');
    part.open = Array.from(edges.values()).filter((count) => count !== 2).length;
    part.rings = (p.count - 2) / 8;
    let thickness = Infinity,
      flat = 0;
    for (let i = 0; i < p.count - 2; i += 8) {
      const gap = 1000 * v.fromBufferAttribute(current, i + 2).distanceTo(w.fromBufferAttribute(current, i + 6));
      thickness = Math.min(thickness, gap);
      if (gap < 0.25) flat++;
    }
    Object.assign(part, { flat, thicknessMm: +thickness.toFixed(4) });
  } finally {
    if (sample !== g) sample.dispose();
  }
}

// The rear mesh can contain several disconnected pieces. Classify a
// triangle pair on the same piece separately from a bun or a cord root
// entering the cap. Keep the raw totals too.
function components(indices, size) {
  const parent = Int32Array.from({ length: size }, (_, i) => i);
  function root(i) {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  }
  function bridge(a, b) {
    a = root(a);
    b = root(b);
    parent[Math.max(a, b)] = Math.min(a, b);
  }
  for (let k = 0; k < indices.length; k += 3) {
    bridge(indices[k], indices[k + 1]);
    bridge(indices[k], indices[k + 2]);
  }
  return (face) => root(indices[face * 3]);
}

export function hairProbe(rig, onCrossing) {
  const find = (name) => rig.root.getObjectByName(name);
  rig.root.updateMatrixWorld(true);
  const frame = new Matrix4().copy(find('head').matrixWorld).invert();
  const points = [],
    indices = [],
    parts = [],
    owners = [];
  const v = new Vector3(),
    to = new Matrix4();
  function add(mesh, group, hair = true) {
    const g = mesh.geometry,
      vertices = g.attributes.position.count;
    const start = points.length / 3;
    to.multiplyMatrices(frame, mesh.matrixWorld);
    const part = { group, vertices, faces: g.index.count / 3, firstFace: owners.length, hair, self: 0, attachments: 0 };
    if (hair) measureHair(mesh, part);
    for (let j = 0; j < vertices; j++) {
      mesh.getVertexPosition(j, v).applyMatrix4(to);
      if (!Number.isFinite(v.x + v.y + v.z)) throw Error('Non-finite ' + group + ' position');
      points.push(v.x, v.y, v.z);
    }
    for (let j = 0; j < g.index.count; j += 3) {
      for (let k = 0; k < 3; k++) indices.push(start + g.index.getX(j + k));
      owners.push(part);
    }
    if (hair) parts.push(part);
    return part;
  }
  for (const name of ['bangs', 'sides', 'back']) for (const m of find('hair_' + name).children) add(m, name === 'back' ? 'tie' : name);
  const cap = add(find('hair_cap'), 'cap');
  const component = components(indices, points.length / 3);
  const main = component(cap.firstFace),
    pieces = new Set(),
    attached = new Set();
  for (let f = cap.firstFace; f < owners.length; f++) pieces.add(component(f));
  add(find('head_skin'), 'head', false);
  for (const name of ['torso_skin', 'torso_clothing', 'jacket_lining', 'underwear_top', 'pelvis_bottoms']) {
    const m = find(name);
    if (m?.visible) add(m, name, false);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(points, 3));
  geo.setIndex(indices);
  const mesh = new Mesh(geo);
  const between = {};
  let self = 0,
    roots = 0,
    cords = 0,
    head = 0,
    body = 0,
    fabric = 0;
  try {
    const { pairs } = inspectCrossings(mesh, Infinity);
    for (const [i, j] of pairs) {
      const a = owners[i],
        b = owners[j];
      if (!a.hair && !b.hair) continue;
      if (a === b) {
        a.self++;
        const x = component(i),
          y = component(j);
        if (a !== cap || x === y) self++;
        else if (x === main || y === main) {
          roots++;
          attached.add(x === main ? y : x);
        } else cords++;
      } else {
        const key = [a.group, b.group].sort().join('/');
        between[key] = (between[key] ?? 0) + 1;
        const other = a.hair ? b : a;
        if (!other.hair) {
          if (other.group === 'head') head++;
          else if (other.group === 'torso_skin') body++;
          else fabric++;
        } else if (a === cap || b === cap) {
          const anchor = a === cap ? b : a;
          anchor.attachments++;
        }
      }
      onCrossing?.(mesh, i, j, a.group, b.group);
    }
  } finally {
    geo.dispose();
    mesh.material.dispose();
  }
  const metrics = {
    self,
    roots,
    cords,
    head,
    body,
    fabric,
    detached: pieces.size - 1 - attached.size,
    loose: 0,
    looseTies: 0,
    extension: 0,
    compression: 0,
  };
  for (const part of parts) {
    if (part.group !== 'cap' && !part.attachments) {
      if (part.group === 'tie') metrics.looseTies++;
      else metrics.loose++;
    }
    for (const k of ['folded', 'slivers', 'shortEdges', 'normalMismatch', 'open', 'flat', 'vertices', 'faces', 'rings'])
      metrics[k] = (metrics[k] ?? 0) + (part[k] ?? 0);
    metrics.extension = Math.max(metrics.extension, part.extension);
    metrics.compression = Math.min(metrics.compression, part.compression);
  }
  return { metrics, parts, between };
}
