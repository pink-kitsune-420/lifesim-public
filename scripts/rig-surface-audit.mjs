// Run from Base with node --import tsx scripts/rig-surface-audit.mjs [profile ...].
// Numeric, deterministic clothed fixtures only. No user files or editor state.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { getUniversalHumanAsset } from '../apps/web/src/lib/rig3d/universal-human-data.ts';
import { inspectMeshQuality } from '../apps/web/src/lib/rig3d/mesh-quality.ts';
import { profiles, runFixture } from './rig-audit-fixture.mjs';

import { partition, posedSurface } from './rig-posed-surface.mjs';

function probe(mesh, fullSkin = false) {
  const source = mesh.geometry;
  const n = source.attributes.position.count;
  const groups = fullSkin ? partition(mesh, getUniversalHumanAsset().torsoTris) : new Map([[mesh.name, source.index.array]]);
  const { dest, pos, ref, update } = posedSurface(mesh);
  const bounds = new Map();
  function distance(a, i, j) {
    return Math.hypot(a.getX(i) - a.getX(j), a.getY(i) - a.getY(j), a.getZ(i) - a.getZ(j));
  }
  for (const [name, ids] of groups) {
    const edges = new Map();
    for (let i = 0; i < ids.length; i += 3) {
      for (let j = 0; j < 3; j++) {
        const a = ids[i + j],
          b = ids[i + ((j + 1) % 3)],
          key = Math.min(a, b) * n + Math.max(a, b);
        assert(a < n && b < n);
        if (!edges.has(key)) edges.set(key, [a, b, distance(ref, a, b)]);
      }
    }
    bounds.set(name, [...edges.values()]);
  }
  return function read(bind) {
    update(bind);
    const out = {};
    for (const [name, ids] of groups) {
      dest.setIndex(Array.from(ids));
      const quality = inspectMeshQuality(dest);
      assert.equal(quality.triangles, ids.length / 3);
      const area = new Vector3(),
        u = new Vector3(),
        origin = new Vector3();
      let degenerate = 0;
      for (let i = 0; i < ids.length; i += 3) {
        origin.fromBufferAttribute(pos, ids[i]);
        area.fromBufferAttribute(pos, ids[i + 1]).sub(origin);
        u.fromBufferAttribute(pos, ids[i + 2]).sub(origin);
        if (area.cross(u).lengthSq() <= 1e-22) degenerate++;
      }
      // Keep microscopic seams in the quality counts. Report zero-length
      // rest edges separately since a length ratio is undefined there.
      const lengths = [];
      let zeroRest = 0;
      for (const [a, b, len] of bounds.get(name)) {
        if (len === 0) {
          zeroRest++;
          continue;
        }
        lengths.push(distance(pos, a, b) / len);
      }
      lengths.sort((a, b) => a - b);
      const ratio = (p) => +lengths[Math.floor((lengths.length - 1) * p)].toFixed(4);
      out[name] = { ...quality, degenerate, zeroRest, edgeRatio: [ratio(0), ratio(0.01), ratio(0.99), ratio(1)] };
    }
    return out;
  };
}

function makeProbe(rig, torso, name) {
  const readSkin = probe(torso, true);
  const visible = [];
  rig.root.traverse((o) => {
    if (o.isSkinnedMesh && o.visible && !/outline/.test(o.name) && o.geometry.index) visible.push(probe(o));
  });
  let sample = 0;
  const record = (pose, step, bind = false) => {
    const regions = readSkin(bind),
      meshes = Object.assign({}, ...visible.map((f) => f(bind)));
    assert(Object.keys(regions).length >= 14 && meshes.head_skin && meshes.torso_skin);
    console.log(JSON.stringify({ name, sample: sample++, pose, step, regions, meshes }));
  };
  return record;
}
for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(profiles)) runFixture(name, makeProbe);
