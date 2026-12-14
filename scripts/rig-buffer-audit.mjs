// Compare two builds using the same JS runtime, dependencies and synthetic inputs.
// Hash ordered mesh data directly. Exclude UUIDs, clocks, project state and names
// derived from character documents. No reference digests are baked into the tests.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { createHash } from 'node:crypto';
import { profiles, runFixture } from './rig-audit-fixture.mjs';

function snapshot(root) {
  const h = createHash('sha256');
  const tag = (v) => h.update(JSON.stringify(v) + '\n');
  let attributes = 0,
    bytes = 0,
    meshes = 0;
  function attribute(name, a) {
    const { array } = a;
    tag([name, a.itemSize, a.normalized, array.constructor.name, array.length]);
    h.update(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
    bytes += array.byteLength;
    attributes++;
  }
  root.traverse((node) => {
    tag([node.type, node.visible, node.matrixWorld.elements]);
    const g = node.geometry;
    if (!g) return;
    meshes++;
    tag([g.groups, g.drawRange, g.morphTargetsRelative, node.morphTargetInfluences]);
    if (g.index) attribute('index', g.index);
    for (const [key, a] of Object.entries(g.attributes).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) attribute(key, a);
    for (const key of Object.keys(g.morphAttributes).sort()) for (const a of g.morphAttributes[key]) attribute('morph.' + key, a);
    if (node.skeleton) tag(node.skeleton.boneInverses.map((m) => m.elements));
  });
  assert(meshes && attributes && bytes);
  return { meshes, attributes, bytes, sha256: h.digest('hex') };
}

function samples(name) {
  const rows = [];
  runFixture(name, (rig, body) => {
    let marked;
    function press() {
      const g = body.geometry;
      let furthest = g.index.array[0];
      for (const i of g.index.array) if (g.attributes.position.getX(i) > g.attributes.position.getX(furthest)) furthest = i;
      marked = furthest;
      const p = new Vector3().fromBufferAttribute(g.attributes.position, marked);
      const n = new Vector3().fromBufferAttribute(g.attributes.normal, marked).normalize();
      assert(rig.addSkinContact({ id: 'outer', mode: 'press', worldPoint: p, normal: n, radiusMm: 14, depthMm: 3, space: 'model' }));
      const site = rig.resolveSkinSite('belly');
      assert(site);
      assert(
        rig.addSkinContact({
          id: 'probe',
          mode: 'press',
          worldPoint: site.modelPoint,
          normal: site.modelNormal,
          radiusMm: 14,
          depthMm: 7,
          space: 'model',
        }),
      );
    }
    return (pose, step, bind) => {
      const stretch = body.geometry.getAttribute('skinStretch');
      assert.equal(stretch.count, body.geometry.getAttribute('position').count);
      const active = stretch.array.some((x) => x !== 0);
      rows.push({ name, sample: rows.length, pose, step, active, ...snapshot(rig.root) });
      if (bind) press();
      if (rows.length === 2) {
        assert(active && stretch.getY(marked) > 0, 'exposed contact must register intensity');
        assert(rig.removeSkinContact('outer'));
        assert(rig.removeSkinContact('probe'));
      }
    };
  });
  assert.equal(rows.length, 12);
  return rows;
}
const repeat = process.argv.includes('--repeat');
const names = process.argv.slice(2).filter((k) => k !== '--repeat');
for (const name of names.length ? names : Object.keys(profiles)) {
  const rows = samples(name);
  if (repeat) assert.deepEqual(samples(name), rows);
  for (const row of rows) console.log(JSON.stringify(row));
}
