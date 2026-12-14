// node --import tsx scripts/rig-swing-audit.mjs [--cycles] [--verify] [profile ...]
// Inspect either hand against the entire other hand, fitted layers and
// original skin. Internal finger folds are covered in rig-hand-audit.
// Broad phase only rejects disjoint posed boxes. All surviving pairs go
// through the same strict triangle test with no cap.
import { Vector3, Mesh, BufferGeometry, Float32BufferAttribute, Box3 } from 'three';
import { garmentSourceIndices, getUniversalHumanAsset } from '../apps/web/src/lib/rig3d/universal-human-data.ts';
import { inspectCrossings } from '../apps/web/src/lib/rig3d/mesh-quality.ts';
import { profiles, runFixture } from './rig-audit-fixture.mjs';
import assert from 'node:assert/strict';
function armSweep(rig, body) {
  const bones = body.skeleton.bones,
    faces = [],
    points = [],
    seen = new Set();
  const read = (i) => bones[i].name;
  const digit = /^([lr])(Hand|Index|Middle|Ring|Pinky|Thumb)/;
  rig.root.traverse((o) => {
    const g = o.geometry;
    if (!o.isSkinnedMesh || !o.visible || seen.has(g) || (o !== body && !garmentSourceIndices(g))) return;
    seen.add(g);
    const idx = o === body ? getUniversalHumanAsset().torsoTris : g.index.array;
    const ids = new Map();
    for (let k = 0; k < idx.length; k += 3) {
      const v = [];
      let side = 0,
        role = '';
      for (let j = 0; j < 3; j++) {
        const i = idx[k + j];
        if (!ids.has(i)) {
          const id = g.attributes.skinIndex.getX(i),
            bone = read(id);
          ids.set(i, { o, i, bone, p: new Vector3() });
          points.push(ids.get(i));
        }
        const pt = ids.get(i);
        v.push(pt.p);
        const s = pt.bone.match(digit);
        if (s) {
          side = s[1] === 'l' ? 1 : -1;
          role = pt.bone;
        }
        if (!role) role = pt.bone;
      }
      faces.push({ side, role, name: o.name, v, k: k / 3, box: new Box3() });
    }
  });
  const group = [-1, 0, 1].map((s) => faces.filter((f) => f.side === s));
  assert(group[0].length > 3000 && group[2].length > 3000);
  const box = [new Box3(), new Box3(), new Box3()];
  const geo = new BufferGeometry(),
    pos = new Float32BufferAttribute(new Float32Array(9 * faces.length), 3);
  const mesh = new Mesh(geo);
  geo.setAttribute('position', pos);
  return (bind) => {
    for (const { o, i, p } of points) {
      if (bind) p.fromBufferAttribute(o.geometry.attributes.position, i);
      else o.getVertexPosition(i, p).applyMatrix4(o.matrixWorld);
      assert(Number.isFinite(p.lengthSq()));
    }
    for (let i = 0; i < 3; i++) {
      const b = box[i];
      b.makeEmpty();
      for (const f of group[i]) b.union(f.box.setFromPoints(f.v));
    }
    const counts = { skin: 0, cloth: 0, hands: 0 },
      parts = {},
      samples = [];
    for (const [i, j] of [
      [0, 1],
      [2, 1],
      [0, 2],
    ]) {
      if (!box[i].intersectsBox(box[j])) continue;
      const rhs = group[j].filter((f) => f.box.intersectsBox(box[i]));
      if (!rhs.length) continue;
      const overlap = new Box3();
      for (const b of rhs) overlap.union(b.box);
      const both = group[i].filter((f) => f.box.intersectsBox(overlap));
      if (!both.length) continue;
      const end = both.length;
      both.push(...rhs);
      let k = 0;
      for (const f of both) for (const p of f.v) pos.setXYZ(k++, p.x, p.y, p.z);
      pos.count = k;
      for (let [a, b] of inspectCrossings(mesh, Infinity).pairs) {
        if (a >= end) [a, b] = [b, a];
        if (a >= end || b < end) continue;
        const A = both[a],
          B = both[b];
        const category = j === 2 ? 'hands' : A.name !== B.name ? 'cloth' : 'skin';
        counts[category]++;
        const key = A.role + '-' + B.name + '-' + B.role;
        parts[key] = (parts[key] || 0) + 1;
        if (samples.length < 2) samples.push([A.name, A.k, B.name, B.k]);
      }
    }
    const armInfo = [6, 10].map((i) => {
      const s = bones[i].getWorldPosition(new Vector3()),
        e = bones[i + 1].getWorldPosition(new Vector3()),
        w = bones[i + 2].getWorldPosition(new Vector3());
      const diff = w.clone().sub(e),
        d = e.clone().sub(s);
      return { elbow: Math.round((d.angleTo(diff) * 180) / Math.PI), hand: w.toArray().map((x) => Math.round(1000 * x)) };
    });
    return { counts, parts, samples, armInfo };
  };
}
const failures = [];
const names = process.argv.slice(2).filter((a) => !a.startsWith('--')),
  full = process.argv.includes('--cycles');
for (const name of names.length ? names : Object.keys(profiles)) {
  runFixture(
    name,
    (rig, body) => {
      const sample = armSweep(rig, body);
      return (pose, frame, bind, cycle = 0) => {
        const row = { name, pose, frame, cycle, ...sample(bind) };
        console.log(JSON.stringify(row));
        const { skin, cloth, hands } = row.counts;
        if (process.argv.includes('--verify') && (skin || cloth || hands)) failures.push(row);
      };
    },
    { everyFrame: full, cycles: full ? 2 : 1 },
  );
}
if (failures.length) {
  console.error(failures.slice(0, 3));
  throw Error(failures.length + ' hand samples with crossings');
}
